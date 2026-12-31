import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { playerVault } from "../server/player-vault";
import { adoptionLosses } from "../src/client/cloud-adoption";
import {
  freshProgress,
  type ProgressSave,
} from "../src/client/progression-save";
import { freshBuddyProgress } from "../src/shared/buddy-progression";

// 端末側の実コードと実際の保管庫の処理をつなぎ、通信と端末保存の失敗だけを差し込む。
const writer = vi.hoisted(() => ({ owned: true }));
vi.mock("../src/client/save-writer", () => ({
  assertSaveWriter: () => {
    if (!writer.owned) throw Error("保存権限がありません");
  },
}));

const LOCAL = "swarm-front-shared-progress-v3";
const LINK = "swarm-front-cloud-link-v1";
const BACKUP = "swarm-front-before-cloud-restore-v1";
const SYNCED_BACKUP = "swarm-front-before-cloud-restore-synced-v1";
const REPLACED = "swarm-front-before-cloud-overwrite-v1";
const now = Date.parse("2026-12-25T00:00:00Z");
const day = "2026-12-25";
const codeFor = (n: string) => `SF1-${n.repeat(32)}-${n.repeat(64)}`;
const idOf = (code: string) => code.split("-")[1];

type Cloud = typeof import("../src/client/cloud-save");
type Progress = typeof import("../src/client/progression-save");
interface Device {
  cloud: Cloud;
  progress: Progress;
  data: Map<string, string>;
  /** 真を返した書込みは容量不足として失敗させる。 */
  refuse: (key: string, value: string) => boolean;
  load(): ProgressSave;
  edit(change: (save: ProgressSave) => void): void;
  /** 負けた1戦。勝敗に関係なくバディの作戦記録が増える。 */
  battle(run: string): void;
  raw(): string | null;
  link(): Record<string, any>;
}

let vaults: Map<string, any>;
let online: boolean;
/** 保管庫が処理した後の応答を1回だけ失わせる。 */
let loseResponse: boolean;
/** 次の読み出しの応答を、処理の後でこの約束が済むまで届けない。 */
let holdRead: Promise<void> | undefined;
/** 作成の応答を、サーバーが作った後でこの約束が済むまで届けない。 */
let holdCreate: Promise<void> | undefined;
/** サーバーが新しく発行する引き継ぎコード。 */
const created = codeFor("d");

function vaultStorage(id: string) {
  return {
    get: async () => structuredClone(vaults.get(id)),
    put: async (_key: string, value: unknown) => {
      vaults.set(id, structuredClone(value));
    },
    deleteAll: async () => {
      vaults.delete(id);
    },
  } as unknown as Parameters<typeof playerVault>[1];
}
async function api(path: string, init: RequestInit = {}) {
  if (!online) throw TypeError("offline");
  if (path === "/api/cloud/create") {
    const snapshot = await createVault(
      created,
      JSON.parse(String(init.body)).save,
    );
    if (holdCreate) {
      const gate = holdCreate;
      holdCreate = undefined;
      await gate;
    }
    return Response.json({ code: created, ...snapshot });
  }
  const [, id, action] = /^\/api\/cloud\/([a-f0-9]{32})\/(\w+)$/.exec(path)!;
  const response = await playerVault(
    new Request(`https://internal/cloud/${action}`, {
      method: init.method,
      headers: init.headers,
      body: init.body,
    }),
    vaultStorage(id),
    false,
    now,
  );
  if (holdRead && init.method === "GET") {
    const gate = holdRead;
    holdRead = undefined;
    await gate;
  }
  if (loseResponse && init.method === "POST") {
    loseResponse = false;
    throw TypeError("response lost");
  }
  return response;
}
async function createVault(code: string, save: ProgressSave) {
  const response = await playerVault(
    new Request("https://internal/cloud/initialize", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + code.split("-")[2],
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ save }),
    }),
    vaultStorage(idOf(code)),
    true,
    now,
  );
  expect(response.status).toBe(200);
  return (await response.json()) as Record<string, unknown>;
}
const vaultSave = (code: string): ProgressSave => vaults.get(idOf(code)).save;

/** 端末の切替。各端末は独立したモジュール状態と端末保存を持つ。 */
function use(device: Device) {
  const storage = {
    getItem: (key: string) => device.data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (device.refuse(key, value)) throw Error("QuotaExceededError");
      device.data.set(key, value);
    },
    removeItem: (key: string) => void device.data.delete(key),
  };
  const target = Object.assign(new EventTarget(), { localStorage: storage });
  vi.stubGlobal("window", target);
  vi.stubGlobal("localStorage", storage);
  return device;
}
async function open(device: Device) {
  vi.resetModules();
  use(device);
  device.cloud = await import("../src/client/cloud-save");
  device.progress = await import("../src/client/progression-save");
}
async function newDevice(): Promise<Device> {
  const device = {
    data: new Map<string, string>(),
    refuse: () => false,
  } as unknown as Device;
  await open(device);
  device.load = () => device.progress.loadProgress("normal")!;
  device.edit = (change) => {
    const save = device.load();
    change(save);
    device.progress.persistProgress(save);
  };
  device.battle = (run) =>
    device.progress.persistProgress(
      device.progress.grantResult(
        device.load(),
        {
          run,
          stage: 1,
          difficulty: "normal",
          win: false,
          time: 20,
          kills: 3,
          missions: [false, false, false],
          weapons: [],
          collected: 0,
        },
        () => 0.5,
      ),
    );
  device.raw = () => device.data.get(LOCAL) ?? null;
  device.link = () => JSON.parse(device.data.get(LINK)!);
  return device;
}
const code = codeFor("a");
/** 同じクラウド保存につながった、進行のそろった2台を用意する。 */
async function pair() {
  const a = await newDevice();
  a.progress.initializeProgress("normal");
  await createVault(code, a.load());
  await adopt(a);
  const b = await newDevice();
  await adopt(b);
  return { a, b };
}
async function adopt(device: Device, target = code) {
  use(device);
  const remote = await device.cloud.inspectCloud(target);
  await device.cloud.restoreCloud(target, remote, device.raw());
}
/** 画面と同じく、消えるものを示された後にもう一度確定する。 */
async function adoptConfirmed(device: Device, target = code) {
  use(device);
  const remote = await device.cloud.inspectCloud(target);
  const losses: string[] = await device.cloud
    .restoreCloud(target, remote, device.raw())
    .then(
      () => [],
      (error) => {
        expect(error.name).toBe("AdoptionLossError");
        return error.losses;
      },
    );
  expect(losses).not.toEqual([]);
  await device.cloud.restoreCloud(target, remote, device.raw(), losses);
  return losses;
}
async function sync(device: Device) {
  use(device);
  await device.cloud.syncCloud();
  return device.cloud.cloudStatus().status;
}
const survive = (save: ProgressSave) => {
  save.survival = {
    bestSeconds: 300,
    bestKills: 200,
    runs: 1,
    weapons: 3,
    highestClearedStage: 1,
  };
};
const win = (save: ProgressSave, ...runs: string[]) => {
  save.receipts.push(...runs);
  save.weeklyPending = [...(save.weeklyPending ?? []), ...runs];
};
/** bが週間報酬を受け取り、その間にaは別の進行を持って競合した状態。 */
async function rewardConflict(change: (save: ProgressSave) => void = survive) {
  const { a, b } = await pair();
  use(b);
  b.edit((save) => win(save, "b-1", "b-2", "b-3"));
  await b.cloud.claimCloudWeekly("campaign-3");
  use(a);
  a.edit(change);
  expect(await sync(a)).toBe("conflict");
  return { a, b, rewarded: structuredClone(vaultSave(code)) };
}

beforeEach(() => {
  vaults = new Map();
  online = true;
  loseResponse = false;
  holdRead = undefined;
  holdCreate = undefined;
  writer.owned = true;
  vi.stubGlobal("fetch", api);
});
afterEach(() => vi.unstubAllGlobals());

it("採用に失敗した後で端末を保存しても、クラウドで受け取った報酬を消さない", async () => {
  const { a, rewarded } = await rewardConflict();
  const local = a.raw(),
    link = a.link();
  const remote = await a.cloud.inspectCloud(code);
  await expect(a.cloud.restoreCloud(code, remote, local)).rejects.toThrow();
  expect(a.raw()).toBe(local);
  expect(a.link()).toEqual(link);
  await expect(a.cloud.keepLocalAfterConflict(remote.version)).rejects.toThrow(
    "報酬を守る",
  );
  expect(vaultSave(code)).toEqual(rewarded);
  expect(a.raw()).toBe(local);
  // 繰り返しても結果は変わらない。
  await expect(a.cloud.keepLocalAfterConflict(remote.version)).rejects.toThrow(
    "報酬を守る",
  );
  expect(vaultSave(code)).toEqual(rewarded);
});

it.each([
  ["端末の進行", LOCAL, 1],
  ["接続情報の仮書込み", LINK, 1],
  ["接続情報の確定", LINK, 2],
  ["採用前の控え", BACKUP, 1],
])(
  "%sを書けず採用に失敗したら、進行・控え・接続情報を元のまま残す",
  async (_label, key, nth) => {
    const { a, rewarded } = await rewardConflict((save) => {
      save.coins += 7;
    });
    a.data.set(BACKUP, "以前の控え");
    const before = new Map(a.data);
    const remote = await a.cloud.inspectCloud(code);
    let writes = 0;
    a.refuse = (target) => target === key && ++writes === nth;
    await expect(a.cloud.restoreCloud(code, remote, a.raw())).rejects.toThrow();
    a.refuse = () => false;
    expect(a.data).toEqual(before);
    await expect(
      a.cloud.keepLocalAfterConflict(remote.version),
    ).rejects.toThrow("報酬を守る");
    expect(vaultSave(code)).toEqual(rewarded);
    // 空きができれば、同じ画面からもう一度採用できる。
    await adopt(a);
    expect(a.load().coins).toBe(rewarded.coins);
    expect(await sync(a)).toBe("saved");
  },
);

it("採用の途中で終了しても、取り込んでいないクラウドを取り込み済みと扱わない", async () => {
  const { a, rewarded } = await rewardConflict((save) => {
    save.coins += 7;
  });
  const remote = await a.cloud.inspectCloud(code);
  // 端末の進行を書く直前から後の書込みがすべて届かない＝その時点で画面が閉じた状態。
  let stopped = false;
  a.refuse = (key) => (stopped ||= key === LOCAL);
  await expect(a.cloud.restoreCloud(code, remote, a.raw())).rejects.toThrow();
  a.refuse = () => false;
  expect(await sync(a)).toBe("conflict");
  await expect(a.cloud.keepLocalAfterConflict(remote.version)).rejects.toThrow(
    "報酬を守る",
  );
  expect(vaultSave(code)).toEqual(rewarded);
});

it("別のコードの採用に失敗しても、自分のコードと接続先を失わない", async () => {
  const { a } = await pair();
  const other = codeFor("c"),
    guest = await newDevice();
  guest.progress.initializeProgress("normal");
  guest.edit((save) => {
    save.coins = 999;
  });
  await createVault(other, guest.load());
  use(a);
  a.edit(survive);
  expect(await sync(a)).toBe("saved");
  const remote = await a.cloud.inspectCloud(other);
  await expect(a.cloud.restoreCloud(other, remote, a.raw())).rejects.toThrow();
  expect(a.cloud.transferCode()).toBe(code);
  expect(await sync(a)).toBe("saved");
  expect(vaultSave(other).coins).toBe(999);
});

it("以前の版が採用失敗で残した接続情報でも、クラウドの報酬を守る", async () => {
  const { a, rewarded } = await rewardConflict();
  const remote = await a.cloud.inspectCloud(code);
  // 修正前の版は、取り込んでいない版番号をそのまま残していた。
  a.data.set(
    LINK,
    JSON.stringify({
      code,
      version: remote.version,
      synced: "",
      blocked: true,
    }),
  );
  await expect(a.cloud.keepLocalAfterConflict(remote.version)).rejects.toThrow(
    "報酬を守る",
  );
  expect(vaultSave(code)).toEqual(rewarded);
});

it("端末をクラウドへ保存するとき、置き換えるクラウドの進行を端末に控える", async () => {
  const { a, b } = await pair();
  use(b);
  b.edit((save) => {
    save.missions["1:normal"] = [true, true, false];
    save.coins += 40;
  });
  expect(await sync(b)).toBe("saved");
  const replaced = structuredClone(vaultSave(code));
  use(a);
  a.edit(survive);
  expect(await sync(a)).toBe("conflict");
  const remote = await a.cloud.inspectCloud(code);
  await expect(a.cloud.restoreCloud(code, remote, a.raw())).rejects.toThrow();
  await a.cloud.keepLocalAfterConflict(remote.version);
  expect(a.cloud.cloudStatus().status).toBe("saved");
  expect(vaultSave(code).survival).toEqual(a.load().survival);
  expect(JSON.parse(a.data.get(REPLACED)!)).toEqual(replaced);
});

it("比較中に端末の新しい進行が同期されたら、古いクラウドを採用しない", async () => {
  const { a } = await pair();
  a.edit((save) => {
    save.coins += 1;
  });
  use(a);
  a.edit((save) => {
    save.coins += 120;
    save.missions["1:normal"] = [true, false, false];
  });
  const stale = await a.cloud.inspectCloud(code),
    compared = a.raw();
  // 比較画面を開いている間に、15秒ごとの自動同期が動く。
  expect(await sync(a)).toBe("saved");
  expect(a.raw()).toBe(compared);
  const before = new Map(a.data);
  await expect(a.cloud.restoreCloud(code, stale, compared)).rejects.toThrow(
    "比較し直して",
  );
  expect(a.data).toEqual(before);
});

it("比較中に別の端末がクラウドを進めたら、古い内容を採用しない", async () => {
  const { a, b } = await pair();
  use(a);
  const stale = await a.cloud.inspectCloud(code),
    compared = a.raw();
  use(b);
  b.edit((save) => {
    save.coins += 30;
  });
  expect(await sync(b)).toBe("saved");
  use(a);
  await expect(a.cloud.restoreCloud(code, stale, compared)).rejects.toThrow(
    "比較し直して",
  );
  expect(a.raw()).toBe(compared);
  await adopt(a);
  expect(a.load().coins).toBe(vaultSave(code).coins);
});

it("クラウドへ送る前の新しい進行を、古いクラウドで置き換えない", async () => {
  const { a } = await pair();
  use(a);
  a.edit((save) => {
    save.coins += 50;
    save.missions["1:normal"] = [true, true, true];
  });
  const before = new Map(a.data);
  await expect(adopt(a)).rejects.toThrow("今すぐ同期");
  expect(a.data).toEqual(before);
  expect(await sync(a)).toBe("saved");
  expect(vaultSave(code).missions["1:normal"]).toEqual([true, true, true]);
});

it("送信の応答だけが失われた後も、自分が送った古い内容へ巻き戻さない", async () => {
  const { a } = await pair();
  use(a);
  a.edit((save) => {
    save.coins += 50;
  });
  loseResponse = true;
  expect(await sync(a)).toBe("offline");
  a.edit((save) => {
    save.coins += 25;
  });
  const coins = a.load().coins;
  await expect(adopt(a)).rejects.toThrow("今すぐ同期");
  expect(a.load().coins).toBe(coins);
  await sync(a);
  expect(await sync(a)).toBe("saved");
  expect(vaultSave(code).coins).toBe(coins);
});

it("採用前の控えを、報酬の受取りや採用のやり直しで上書きしない", async () => {
  const { a, b } = await pair();
  use(b);
  b.edit((save) => win(save, "b-1", "b-2", "b-3"));
  expect(await sync(b)).toBe("saved");
  use(a);
  a.edit((save) => {
    save.coins += 77;
  });
  expect(await sync(a)).toBe("conflict");
  const own = a.raw();
  await adopt(a);
  expect(a.data.get(BACKUP)).toBe(own);
  await a.cloud.claimCloudWeekly("campaign-3");
  expect(a.data.get(BACKUP)).toBe(own);
  await a.cloud.admitDailyDefense("front-cloud-daily-001", day);
  expect(a.data.get(BACKUP)).toBe(own);
  await adopt(a);
  expect(a.data.get(BACKUP)).toBe(own);
});

it("同期済みの端末でも、別の端末が進めたクラウドを採用する前の進行を控える", async () => {
  const { a, b } = await pair();
  use(a);
  a.edit((save) => {
    save.coins += 9;
  });
  expect(await sync(a)).toBe("saved");
  const own = a.raw();
  use(b);
  b.edit((save) => {
    save.coins += 3;
  });
  expect(await sync(b)).toBe("conflict");
  await b.cloud.keepLocalAfterConflict(
    (await b.cloud.inspectCloud(code)).version,
  );
  expect(b.cloud.cloudStatus().status).toBe("saved");
  await adopt(a);
  expect(a.load().coins).toBe(b.load().coins);
  expect(a.data.get(SYNCED_BACKUP)).toBe(own);
});

it("拒否された端末保存では、以前に残したクラウドの控えを差し替えない", async () => {
  const { a } = await rewardConflict();
  a.data.set(REPLACED, "以前の控え");
  const remote = await a.cloud.inspectCloud(code);
  await expect(
    a.cloud.keepLocalAfterConflict(remote.version),
  ).rejects.toThrow();
  expect(a.data.get(REPLACED)).toBe("以前の控え");
});

it("比較後にクラウドが進んだら、端末の保存でも上書きしない", async () => {
  const { a, b } = await rewardConflict((save) => {
    save.coins += 1;
  });
  const remote = await a.cloud.inspectCloud(code);
  use(b);
  b.edit((save) => {
    save.coins += 5;
  });
  expect(await sync(b)).toBe("saved");
  const latest = structuredClone(vaultSave(code));
  use(a);
  await expect(
    a.cloud.keepLocalAfterConflict(remote.version),
  ).rejects.toThrow();
  expect(vaultSave(code)).toEqual(latest);
});

it("通信できない間は採用も端末保存も始めず、どちらの保存も変えない", async () => {
  const { a, rewarded } = await rewardConflict((save) => {
    save.coins += 1;
  });
  const remote = await a.cloud.inspectCloud(code),
    before = new Map(a.data);
  online = false;
  await expect(a.cloud.restoreCloud(code, remote, a.raw())).rejects.toThrow();
  await expect(
    a.cloud.keepLocalAfterConflict(remote.version),
  ).rejects.toThrow();
  expect(a.data).toEqual(before);
  expect(vaultSave(code)).toEqual(rewarded);
});

it.each(["週間報酬", "防衛の開始"])(
  "%sの応答を失った後に1戦しても、報酬を守ったまま同期へ戻れる",
  async (kind) => {
    const { a } = await pair();
    use(a);
    a.edit((save) => win(save, "w-1", "w-2", "w-3"));
    expect(await sync(a)).toBe("saved");
    loseResponse = true;
    await expect(
      kind === "週間報酬"
        ? a.cloud.claimCloudWeekly("campaign-3")
        : a.cloud.admitDailyDefense("front-cloud-daily-002", day),
    ).rejects.toThrow();
    const rewarded = structuredClone(vaultSave(code));
    a.battle("after-lost-response");
    const own = a.raw();
    expect(await sync(a)).toBe("conflict");
    await expect(
      a.cloud.keepLocalAfterConflict(
        (await a.cloud.inspectCloud(code)).version,
      ),
    ).rejects.toThrow("クラウドを採用");
    expect(await adoptConfirmed(a)).toEqual(["出撃 1回分"]);
    expect(await sync(a)).toBe("saved");
    expect(vaultSave(code)).toEqual(rewarded);
    expect(a.load().inventory).toEqual(rewarded.inventory);
    expect(a.load().coins).toBe(rewarded.coins);
    expect(a.data.get(BACKUP)).toBe(own);
  },
);

it("2台がそれぞれ遊んだ競合は、消えるものを確認した後にだけクラウドを採用する", async () => {
  const { a, b } = await pair();
  use(b);
  b.battle("b-1");
  expect(await sync(b)).toBe("saved");
  use(a);
  a.battle("a-1");
  a.battle("a-2");
  a.edit((save) => {
    survive(save);
    save.missions["1:normal"] = [true, false, true];
    save.inventory[0].level = 5;
    save.inventory.push({ ...save.inventory[1], id: "only-on-a" });
    save.buddies!.owned.tatara = { xp: 40, breakthrough: 0 };
    save.buddies!.starterChosen = true;
    save.buddies!.selected = "tatara";
  });
  expect(await sync(a)).toBe("conflict");
  const before = new Map(a.data);
  const remote = await a.cloud.inspectCloud(code);
  const losses = [
    "出撃 2回分",
    "作戦の達成 2個",
    "武器 1丁",
    "武器の強化 1丁",
    "バディの育成 1体",
    "生存戦の記録",
  ];
  await expect(
    a.cloud.restoreCloud(code, remote, a.raw()),
  ).rejects.toMatchObject({ losses });
  // 示した内容と違う確認では進めない。
  await expect(
    a.cloud.restoreCloud(code, remote, a.raw(), ["出撃 1回分"]),
  ).rejects.toMatchObject({ losses });
  expect(a.data).toEqual(before);
  await a.cloud.restoreCloud(code, remote, a.raw(), losses);
  expect(a.data.get(BACKUP)).toBe(before.get(LOCAL));
  a.battle("a-3");
  expect(await sync(a)).toBe("saved");
  expect(vaultSave(code).buddies!.runs).toEqual(["b-1", "a-3"]);
});

it("始めただけの端末は、以前からの保存を確認なしで引き継げる", async () => {
  const old = await newDevice(),
    legacy = old.progress.freshProgress("normal");
  legacy.coins = 5000;
  legacy.armoryMigration = 1;
  expect(legacy.survivalCardVersion).toBeUndefined();
  await createVault(code, legacy);
  const fresh = await newDevice();
  fresh.progress.initializeProgress("normal");
  expect(fresh.load().survivalCardVersion).toBe(1);
  await adopt(fresh);
  expect(fresh.load().coins).toBe(5000);
  expect(await sync(fresh)).toBe("saved");
});

it("端末の進行を書いた直後に終了しても、採用のやり直しで元の進行の控えを失わない", async () => {
  const { a } = await rewardConflict((save) => {
    save.coins += 7;
  });
  const own = a.raw();
  let links = 0,
    stopped = false;
  a.refuse = (key) => (stopped ||= key === LINK && ++links === 2);
  await expect(adopt(a)).rejects.toThrow();
  a.refuse = () => false;
  await open(a);
  expect(await sync(a)).toBe("conflict");
  await adopt(a);
  expect(await sync(a)).toBe("saved");
  expect(a.data.get(BACKUP)).toBe(own);
});

it("端末を持ち替えて採用を繰り返しても、控えは増え続けず、端末だけの進行の控えも残る", async () => {
  const { a, b } = await rewardConflict((save) => {
    save.coins += 7;
  });
  const own = a.raw();
  await adopt(a);
  let keys = 0;
  for (let round = 0; round < 4; round++) {
    use(b);
    b.edit((save) => {
      save.coins += 1;
    });
    expect(await sync(b)).toBe("saved");
    await adopt(a);
    if (round === 0) keys = a.data.size;
  }
  expect(a.data.size).toBe(keys);
  expect(a.data.get(BACKUP)).toBe(own);
});

it("端末の保存が送信前に失敗しても、置き換えるクラウドの控えを残す", async () => {
  const { a, b } = await pair();
  use(b);
  b.edit((save) => {
    save.coins += 40;
  });
  expect(await sync(b)).toBe("saved");
  const replaced = structuredClone(vaultSave(code));
  use(a);
  a.edit((save) => {
    save.coins += 7;
  });
  expect(await sync(a)).toBe("conflict");
  const remote = await a.cloud.inspectCloud(code);
  a.refuse = (key, value) => key === LINK && value.includes('"pending"');
  await a.cloud.keepLocalAfterConflict(remote.version);
  expect(a.cloud.cloudStatus().status).toBe("offline");
  a.refuse = () => false;
  expect(await sync(a)).toBe("saved");
  expect(vaultSave(code).coins).toBe(a.load().coins);
  expect(JSON.parse(a.data.get(REPLACED)!)).toEqual(replaced);
});

it("採用の確認を取り直している間に自動同期が終わったら、古い内容を採用しない", async () => {
  const { a } = await pair();
  use(a);
  a.edit((save) => {
    save.coins += 50;
  });
  const remote = await a.cloud.inspectCloud(code),
    compared = a.raw();
  let release!: () => void;
  holdRead = new Promise<void>((resolve) => (release = resolve));
  const adopting = a.cloud.restoreCloud(code, remote, compared);
  await vi.waitFor(() => expect(holdRead).toBeUndefined());
  expect(await sync(a)).toBe("saved");
  release();
  await expect(adopting).rejects.toThrow("比較し直して");
  expect(a.load().coins).toBe(50);
  expect(vaultSave(code).coins).toBe(50);
});

it("端末保存の確認を取り直している間に接続情報が変わったら、上書きしない", async () => {
  const { a, rewarded } = await rewardConflict((save) => {
    save.coins += 7;
  });
  const remote = await a.cloud.inspectCloud(code);
  let release!: () => void;
  holdRead = new Promise<void>((resolve) => (release = resolve));
  const keeping = a.cloud.keepLocalAfterConflict(remote.version);
  await vi.waitFor(() => expect(holdRead).toBeUndefined());
  await adopt(a);
  release();
  await expect(keeping).rejects.toThrow("比較し直して");
  expect(await sync(a)).toBe("saved");
  expect(vaultSave(code)).toEqual(rewarded);
  expect(a.data.has(REPLACED)).toBe(false);
});

it("比較した後に端末の進行が変わったら採用しない", async () => {
  const { a } = await rewardConflict((save) => {
    save.coins += 1;
  });
  const remote = await a.cloud.inspectCloud(code),
    compared = a.raw();
  a.edit((save) => {
    save.coins += 7;
  });
  const latest = a.raw();
  await expect(a.cloud.restoreCloud(code, remote, compared)).rejects.toThrow(
    "比較し直して",
  );
  expect(a.raw()).toBe(latest);
});

it("別のコードの採用中に終了しても、相手の保存で自分のクラウドを上書きしない", async () => {
  const { a } = await pair();
  const other = codeFor("c"),
    guest = await newDevice();
  guest.progress.initializeProgress("normal");
  guest.edit((save) => {
    save.coins = 999;
  });
  await createVault(other, guest.load());
  use(a);
  a.edit((save) => win(save, "a-1", "a-2", "a-3"));
  await a.cloud.claimCloudWeekly("campaign-3");
  const mine = structuredClone(vaultSave(code));
  let links = 0,
    stopped = false;
  a.refuse = (key) => (stopped ||= key === LINK && ++links === 2);
  await expect(adopt(a, other)).rejects.toThrow();
  a.refuse = () => false;
  await open(a);
  expect(a.load().coins).toBe(999);
  expect(await sync(a)).toBe("conflict");
  await expect(
    a.cloud.keepLocalAfterConflict((await a.cloud.inspectCloud(code)).version),
  ).rejects.toThrow("報酬を守る");
  expect(vaultSave(code)).toEqual(mine);
});

it("控えを書く途中で空きが足りなくなっても、以前のクラウドの控えを失わない", async () => {
  const { a, rewarded } = await rewardConflict((save) => {
    save.coins += 7;
  });
  a.data.set(REPLACED, "1つ前の控え");
  a.data.set(`${REPLACED}-older`, "2つ前の控え");
  const before = new Map(a.data);
  const remote = await a.cloud.inspectCloud(code);
  let writes = 0;
  a.refuse = (key) => key === REPLACED && ++writes === 1;
  await expect(a.cloud.keepLocalAfterConflict(remote.version)).rejects.toThrow(
    "空き容量",
  );
  expect(a.data).toEqual(before);
  expect(vaultSave(code)).toEqual(rewarded);
});

it("採用のたびに、直前の控えを1つ前として残し、失敗したら元へ戻す", async () => {
  const { a } = await rewardConflict((save) => {
    save.coins += 7;
  });
  a.data.set(BACKUP, "1つ前の控え");
  a.data.set(`${BACKUP}-older`, "2つ前の控え");
  const own = a.raw(),
    before = new Map(a.data);
  a.refuse = (key) => key === LOCAL;
  await expect(adopt(a)).rejects.toThrow();
  a.refuse = () => false;
  expect(a.data).toEqual(before);
  await adopt(a);
  expect(a.data.get(BACKUP)).toBe(own);
  expect(a.data.get(`${BACKUP}-older`)).toBe("1つ前の控え");
});

it("端末保存を繰り返すと、置き換えたクラウドの直前の控えも残る", async () => {
  const { a } = await pair();
  a.data.set(REPLACED, "1つ前の控え");
  const b = await newDevice();
  await adopt(b);
  b.edit((save) => {
    save.coins += 40;
  });
  expect(await sync(b)).toBe("saved");
  use(a);
  a.edit((save) => {
    save.coins += 7;
  });
  expect(await sync(a)).toBe("conflict");
  await a.cloud.keepLocalAfterConflict(
    (await a.cloud.inspectCloud(code)).version,
  );
  expect(a.cloud.cloudStatus().status).toBe("saved");
  expect(JSON.parse(a.data.get(REPLACED)!).coins).toBe(40);
  expect(a.data.get(`${REPLACED}-older`)).toBe("1つ前の控え");
});

it("クラウド保存の削除に失敗しても競合扱いにせず、古いクラウドで置き換えない", async () => {
  const { a } = await pair();
  use(a);
  a.edit((save) => {
    save.coins += 7;
  });
  const before = new Map(a.data);
  online = false;
  await expect(a.cloud.deleteCloudSave()).rejects.toThrow();
  online = true;
  expect(a.data).toEqual(before);
  await expect(adopt(a)).rejects.toThrow("今すぐ同期");
  expect(await sync(a)).toBe("saved");
  expect(vaultSave(code).coins).toBe(7);
  await a.cloud.deleteCloudSave();
  expect(a.cloud.transferCode()).toBeNull();
  expect(a.load().coins).toBe(7);
});

it("消える記録を、実際の出撃や武器の数で示す", () => {
  const cloud = freshProgress("normal");
  cloud.buddies = freshBuddyProgress();
  const losses = (change: (local: ProgressSave) => void) => {
    const local = structuredClone(cloud);
    change(local);
    return adoptionLosses(local, cloud);
  };
  expect(losses(() => {})).toEqual([]);
  // 生存戦と協力進撃は、1回の出撃で受領記録を2つ残す。
  expect(
    losses((s) => {
      s.receipts.push("front-survival:r1", "front-survival:r1:weapons");
    }),
  ).toEqual(["出撃 1回分"]);
  expect(
    losses((s) => {
      s.receipts.push("r2", "coop-campaign:r2");
      s.buddies!.runs.push("r2");
    }),
  ).toEqual(["出撃 1回分"]);
  expect(losses((s) => s.buddies!.runs.push("r3"))).toEqual(["出撃 1回分"]);
  expect(
    losses((s) => {
      s.receipts.push("supply:x", 'recovery:["r4"]');
    }),
  ).toEqual(["補給 1回分"]);
  // ギア片の受領記録は、勝った出撃とは別の行で示す。
  expect(
    losses((s) => {
      s.receipts.push("r6", "gear-win:1:r6");
      s.gear = { earned: 1 };
      s.buddies!.runs.push("r6");
    }),
  ).toEqual(["出撃 1回分", "ギア片と出撃セットの記録"]);
  // 名前を付けられない記録でも、確認なしでは進めない。
  expect(
    losses((s) => {
      s.buddies!.starterChosen = true;
    }),
  ).toEqual(["細かな成長の記録"]);
  cloud.buddies.owned.tatara = { xp: 40, breakthrough: 0 };
  expect(
    losses((s) => {
      s.buddies!.owned.tatara!.breakthrough = 1;
    }),
  ).toEqual(["バディの育成 1体"]);
  // クラウド側で受け取り済みの後に解体した武器は、消える武器に数えない。
  cloud.weaponReceipts = { ids: ["dismantled"], runs: [] };
  expect(
    losses((s) => {
      s.inventory.push({ ...s.inventory[0], id: "dismantled" });
      s.buddies!.runs.push("r5");
    }),
  ).toEqual(["出撃 1回分"]);
});

it.each(["応答だけが失われた", "別の端末が行った"])(
  "削除の%s後でも、もう一度削除すれば接続を外して作り直せる",
  async (cause) => {
    const { a, b } = await pair();
    if (cause === "別の端末が行った") {
      use(b);
      await b.cloud.deleteCloudSave();
      use(a);
    } else {
      use(a);
      loseResponse = true;
      await expect(a.cloud.deleteCloudSave()).rejects.toThrow();
      expect(a.cloud.transferCode()).toBe(code);
    }
    expect(vaults.has(idOf(code))).toBe(false);
    a.edit((save) => {
      save.coins += 7;
    });
    const own = a.raw();
    expect(await sync(a)).toBe("offline");
    await a.cloud.deleteCloudSave();
    expect(a.cloud.transferCode()).toBeNull();
    expect(a.cloud.cloudStatus().status).toBe("unlinked");
    expect(a.raw()).toBe(own);
  },
);

it("確認の通信中に保存権限を失ったら、端末の保存に何も書かない", async () => {
  const { a, rewarded } = await rewardConflict((save) => {
    save.coins += 7;
  });
  const remote = await a.cloud.inspectCloud(code),
    before = new Map(a.data);
  for (const action of [
    () => a.cloud.restoreCloud(code, remote, a.raw()),
    () => a.cloud.keepLocalAfterConflict(remote.version),
  ]) {
    let release!: () => void;
    holdRead = new Promise<void>((resolve) => (release = resolve));
    const running = action();
    await vi.waitFor(() => expect(holdRead).toBeUndefined());
    writer.owned = false;
    release();
    await expect(running).rejects.toThrow("保存権限");
    writer.owned = true;
    expect(a.data).toEqual(before);
  }
  expect(vaultSave(code)).toEqual(rewarded);
});

const EPOCH = "swarm-front-save-epoch-v1";
/** 999コインを持つ、別のクラウド保存。 */
async function richVault() {
  const guest = await newDevice();
  guest.progress.initializeProgress("normal");
  guest.edit((save) => {
    save.coins = 999;
  });
  const other = codeFor("c");
  await createVault(other, guest.load());
  return other;
}
/** クラウド保存の作成を始め、サーバーが作った後で応答を止めている端末。 */
async function creating() {
  const other = await richVault();
  const a = await newDevice();
  a.progress.initializeProgress("normal");
  let release!: () => void;
  holdCreate = new Promise<void>((resolve) => (release = resolve));
  const making = a.cloud.createCloudSave();
  // 応答より先に失敗しても、未処理の例外にしない。
  making.catch(() => {});
  await vi.waitFor(() => expect(holdCreate).toBeUndefined());
  return { a, other, making, release };
}
/** 同じ端末保存を使う、別の画面。モジュールの状態は共有しない。 */
async function anotherScreen(device: Device) {
  const screen = await newDevice();
  screen.data = device.data;
  use(screen);
  return screen;
}

it("クラウド保存を作成すると、その保存と接続の対応が記録され、補給に使える", async () => {
  const { a, making, release } = await creating();
  release();
  expect(await making).toBe(created);
  expect(a.cloud.supplyCode()).toBe(created);
  expect(a.link().epoch).toBe(JSON.parse(a.data.get(EPOCH)!).epoch);
  expect(await sync(a)).toBe("saved");
});

it.each([
  ["採用したまま", false],
  ["採用した後に接続を外して", true],
])(
  "C1 作成の応答を待つ間に別の画面が別の保存を%sいたら、応答で接続先も進行も変えない",
  async (_label, unlink) => {
    const { a, other, making, release } = await creating();
    const b = await anotherScreen(a);
    await adopt(b, other);
    if (unlink) await b.cloud.deleteCloudSave();
    const before = new Map(a.data);
    release();
    await expect(making).rejects.toThrow("替わりました");
    expect(a.data).toEqual(before);
    expect(a.load().coins).toBe(999);
    // 補給は、今の進行と対応する接続だけを使う。作られた写しの券は使わない。
    expect(a.cloud.supplyCode()).toBe(unlink ? null : other);
  },
);

it("C1 同じ画面では、作成の応答が届くまで別の保存を採用しない", async () => {
  const { a, other, making, release } = await creating();
  const before = new Map(a.data);
  await expect(adopt(a, other)).rejects.toThrow("作成が終わってから");
  await expect(a.cloud.createCloudSave()).rejects.toThrow("作成しています");
  expect(a.data).toEqual(before);
  release();
  expect(await making).toBe(created);
  await adopt(a, other);
  expect(a.cloud.supplyCode()).toBe(other);
});

it("C2 採用の途中で終了して再起動しても、比較を済ませるまで補給に接続先を渡さない", async () => {
  const other = await richVault();
  const { a } = await pair();
  use(a);
  let links = 0,
    stopped = false;
  a.refuse = (key) => (stopped ||= key === LINK && ++links === 2);
  await expect(adopt(a, other)).rejects.toThrow();
  a.refuse = () => false;
  await open(a);
  // 進行は新しい保存、接続は前の保存のまま残っている。
  expect(a.load().coins).toBe(999);
  expect(a.link()).toMatchObject({ code, blocked: true });
  expect(() => a.cloud.supplyCode()).toThrow("対応を確認中");
  await adopt(a, other);
  expect(a.cloud.supplyCode()).toBe(other);
});

it("端末の進行だけが別のものに替わったら、補給に接続先を渡さない", async () => {
  const { a } = await pair();
  use(a);
  expect(a.cloud.supplyCode()).toBe(code);
  a.progress.persistProgress(a.load(), localStorage, true);
  expect(() => a.cloud.supplyCode()).toThrow("対応を確認中");
});

it("前版の接続には印が無くても補給を止めず、次の同期で印を付ける", async () => {
  const { a } = await pair();
  use(a);
  const { epoch, ...old } = a.link();
  expect(epoch).toBeTruthy();
  a.data.set(LINK, JSON.stringify(old));
  expect(a.cloud.supplyCode()).toBe(code);
  expect(await sync(a)).toBe("saved");
  expect(a.link().epoch).toBe(epoch);
  // 普通に遊んで同期しても、対応は切れない。
  a.battle("after-upgrade");
  expect(a.cloud.supplyCode()).toBe(code);
  expect(await sync(a)).toBe("saved");
  expect(a.cloud.supplyCode()).toBe(code);
});

it("履歴の印が壊れても、クラウドと同じ内容だと確かめた同期で補給へ戻れる", async () => {
  const { a } = await pair();
  use(a);
  a.data.set(EPOCH, "{");
  expect(() => a.cloud.supplyCode()).toThrow("対応を確認中");
  expect(await sync(a)).toBe("saved");
  expect(a.cloud.supplyCode()).toBe(code);
});

/** クラウドに125コインを送った後、端末の保存本文だけを失い、始めからやり直した端末。 */
async function restarted(coins = 0) {
  const { a } = await pair();
  use(a);
  a.edit((save) => {
    save.coins = 125;
  });
  expect(await sync(a)).toBe("saved");
  a.data.delete(LOCAL);
  a.progress.initializeProgress("normal");
  if (coins)
    a.edit((save) => {
      save.coins = coins;
    });
  return { a, ...watchSends() };
}
/** 以後にクラウドへ送った書込みを数える。 */
function watchSends() {
  const sent: string[] = [];
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    if (init?.method === "POST") sent.push(path);
    return api(path, init);
  });
  return { sent };
}

it("C4 保存本文を失って作り直した進行を、再起動しても旧クラウドへ送らない", async () => {
  const { a, sent } = await restarted();
  const cloud = structuredClone(vaults.get(idOf(code))),
    link = a.data.get(LINK);
  expect(await sync(a)).toBe("conflict");
  await open(a);
  expect(await sync(a)).toBe("conflict");
  a.battle("after-restart");
  expect(await sync(a)).toBe("conflict");
  expect(sent).toEqual([]);
  expect(vaults.get(idOf(code))).toEqual(cloud);
  expect(vaultSave(code).coins).toBe(125);
  expect(a.data.get(LINK)).toBe(link);
  expect(() => a.cloud.supplyCode()).toThrow("対応を確認中");
});

it("C5 旧クラウドが空に近くても、別の進行を送らない", async () => {
  const { a } = await pair();
  use(a);
  const { sent } = watchSends();
  a.progress.persistProgress(
    { ...a.load(), coins: 77 },
    localStorage,
    true,
  );
  expect(await sync(a)).toBe("conflict");
  expect(sent).toEqual([]);
  expect(vaultSave(code).coins).toBe(0);
  expect(a.load().coins).toBe(77);
});

it("C5 進行が替わる前の、結果の判らない送信も繰り返さない", async () => {
  const { a } = await pair();
  use(a);
  a.edit((save) => {
    save.coins = 5;
  });
  online = false;
  expect(await sync(a)).toBe("offline");
  online = true;
  const link = a.data.get(LINK);
  expect(JSON.parse(link!).pending).toBeTruthy();
  a.data.delete(LOCAL);
  a.progress.initializeProgress("normal");
  const { sent } = watchSends();
  expect(await sync(a)).toBe("conflict");
  expect(sent).toEqual([]);
  expect(vaultSave(code).coins).toBe(0);
  expect(a.data.get(LINK)).toBe(link);
});

it("C6 進行が替わって止まった後も、比較画面からクラウドを採用できる", async () => {
  const { a } = await restarted(77);
  expect(await sync(a)).toBe("conflict");
  await adopt(a);
  expect(a.load().coins).toBe(125);
  expect(JSON.parse(a.data.get(BACKUP)!).coins).toBe(77);
  expect(a.cloud.supplyCode()).toBe(code);
  a.battle("after-adoption");
  expect(await sync(a)).toBe("saved");
});

it("C6 端末の進行を残す時は、置き換えるクラウドの写しを先に残し、以後は普通に送れる", async () => {
  const { a } = await restarted(77);
  expect(await sync(a)).toBe("conflict");
  await a.cloud.keepLocalAfterConflict(
    (await a.cloud.inspectCloud(code)).version,
  );
  expect(a.cloud.cloudStatus().status).toBe("saved");
  expect(vaultSave(code).coins).toBe(77);
  expect(JSON.parse(a.data.get(REPLACED)!).coins).toBe(125);
  expect(a.cloud.supplyCode()).toBe(code);
  a.battle("after-choice");
  expect(await sync(a)).toBe("saved");
});

it("C6 クラウドに報酬がある時は、別の進行を選んでも消さずに断る", async () => {
  const { a, b } = await pair();
  use(b);
  b.edit((save) => win(save, "b-1", "b-2", "b-3"));
  await b.cloud.claimCloudWeekly("campaign-3");
  // aは報酬の版まで取り込んでから、保存本文を失って作り直した。
  await adopt(a);
  a.data.delete(LOCAL);
  a.progress.initializeProgress("normal");
  a.edit((save) => {
    save.coins = 999;
  });
  const rewarded = structuredClone(vaultSave(code));
  expect(await sync(a)).toBe("conflict");
  await expect(
    a.cloud.keepLocalAfterConflict(
      (await a.cloud.inspectCloud(code)).version,
    ),
  ).rejects.toThrow("報酬を守る");
  expect(vaultSave(code)).toEqual(rewarded);
});

it("報酬のあるクラウドを採用した後は、続きの進行を普通に送れる", async () => {
  const { a } = await rewardConflict();
  await adoptConfirmed(a);
  expect(a.link().basisVersion).toBeUndefined();
  a.battle("after-adoption");
  expect(await sync(a)).toBe("saved");
  expect(vaultSave(code).buddies!.runs).toEqual(["after-adoption"]);
  expect(vaultSave(code).weekly!.claimed).toEqual(["campaign-3"]);
});
