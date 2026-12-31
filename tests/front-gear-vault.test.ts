import { beforeEach, describe, expect, it, vi } from "vitest";

// 配布フラグのON・OFFを切り替えて、クラウドの2つの入口（通常保存・初回登録）を確かめる。
const flag = vi.hoisted(() => ({ on: false, released: false }));
vi.mock("../src/shared/balance-config", async (original) => ({
  ...(await original<typeof import("../src/shared/balance-config")>()),
  get GEAR_PIECES_ENABLED() {
    return flag.on;
  },
  get GEAR_PIECES_RELEASED() {
    return flag.released;
  },
}));

import { playerVault, type sqlVaultStorage } from "../server/player-vault";
import {
  freshProgress,
  type ProgressSave,
} from "../src/client/progression-save";
import {
  exchangePowderForGear,
  gearLedgerProblem,
  grantGearWin,
  upgradeGear,
} from "../src/shared/gear-ledger";

let values: Map<string, unknown>;
beforeEach(() => {
  flag.on = false;
  flag.released = false;
  values = new Map();
});
const storage = {
  get: async (k: string) => structuredClone(values.get(k)),
  put: async (k: string, v: unknown) => {
    values.set(k, structuredClone(v));
  },
  deleteAll: async () => values.clear(),
} as unknown as ReturnType<typeof sqlVaultStorage>;
const now = Date.parse("2026-12-23T00:00:00Z");
const request = (action: string, body?: unknown) =>
  new Request("https://internal/cloud/" + action, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: "Bearer " + "a".repeat(64),
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const create = (save: ProgressSave) =>
  playerVault(request("initialize", { save }), storage, true, now);
const stored = () =>
  values.get("vault") as { version: number; save: ProgressSave } | undefined;
const put = (save: ProgressSave) =>
  playerVault(
    request("save", {
      save,
      version: stored()!.version,
      mutation: crypto.randomUUID(),
    }),
    storage,
    false,
    now,
  );
const fresh = () => freshProgress("normal");
const won = (save = fresh(), run = "run") => grantGearWin(save, run, true);
/** 配布ONの間に保存された、勝利・交換・強化・完成記録を持つ保存。 */
const rich = () => {
  let save: ProgressSave = { ...fresh(), powder: 50 };
  for (const run of ["a", "b", "c"]) save = won(save, run);
  save = exchangePowderForGear(save, 20, "op", true);
  save = upgradeGear(save, "move-1", true);
  save.goal = { done: [{ id: "set:oriha", rule: 1 } as never] };
  return save;
};
const withDone = (save = fresh()): ProgressSave => ({
  ...save,
  goal: { done: [{ id: "set:oriha", rule: 1 } as never] },
});
const forged = (patch: Partial<ProgressSave>): ProgressSave => ({
  ...fresh(),
  ...patch,
});
const playerMade: [string, () => ProgressSave][] = [
  ["勝利", () => won()],
  [
    "交換",
    () => exchangePowderForGear({ ...fresh(), powder: 9 }, 9, "op", true),
  ],
  ["完成記録", () => withDone()],
  ["受領IDの無い台帳", () => forged({ gear: { presets: { oriha: {} } } })],
];
const serverMade: [string, () => ProgressSave][] = [
  ...["start", "mod", "late", "migrate", "melt"].flatMap(
    (type): [string, () => ProgressSave][] => [
      [
        `gear-comp:${type}`,
        () =>
          forged({
            receipts: [`gear-comp:${type}:100:all`],
            gear: { compensated: 100 },
          }),
      ],
      [
        `powder-comp:${type}`,
        () => forged({ receipts: [`powder-comp:${type}:100:all`] }),
      ],
    ],
  ),
  ["gear-migration:1", () => forged({ receipts: ["gear-migration:1"] })],
  [
    "受領IDの無い渡し済みギア",
    () => forged({ gear: { granted: 540, levels: { "move-1": 6 } } }),
  ],
  ["受領IDの無い変換記録", () => forged({ gear: { migration: { at: 1 } } })],
];
/** 断られ、保存が何も変わらないこと。渡し済みギアと変換記録は、通常保存では先に消失・変更の検査が断る。 */
async function refuses(response: Promise<Response>, status: number) {
  const before = structuredClone(stored());
  const result = await response;
  expect(result.status).toBe(status);
  expect(((await result.json()) as { error: string }).error).toMatch(
    /受領|クラウドを採用/,
  );
  expect(stored()).toEqual(before);
}

describe.each([false, true])("サーバー専用の記録（配布ON=%s）", (on) => {
  it.each(serverMade)("%s を両方の入口で断る", async (_, make) => {
    flag.on = on;
    expect(gearLedgerProblem(make())).toBeNull();
    await refuses(create(make()), 400);
    expect((await create(fresh())).status).toBe(200);
    await refuses(put(make()), 409);
  });
});

describe("配布OFF", () => {
  it.each(playerMade)("%s の持ち込みを両方の入口で断る", async (_, make) => {
    expect(gearLedgerProblem(make())).toBeNull();
    await refuses(create(make()), 400);
    expect((await create(fresh())).status).toBe(200);
    await refuses(put(make()), 409);
  });
  it("ギア片と関係のない保存と目標の登録は、両方の入口で通る", async () => {
    const save = forged({
      receipts: ["old-run", "supply:x"],
      goal: { buddy: "oriha", weapons: [null, null], done: [] },
    });
    expect((await create(save)).status).toBe(200);
    expect((await put({ ...save, coins: 5 })).status).toBe(200);
    expect(stored()!.save.coins).toBe(5);
  });
  it("保存済みの記録は、読み直しても保存し直しても保たれ、増減だけを断る", async () => {
    flag.on = true;
    expect((await create(rich())).status).toBe(200);
    flag.on = false;
    const read = await playerVault(request("save"), storage, false, now);
    const { save } = (await read.json()) as { save: ProgressSave };
    expect(save.gear).toEqual(rich().gear);
    // キーの並びが変わっただけの台帳は同じとみなす。
    const reordered = Object.fromEntries(
      Object.entries(save.gear!).reverse(),
    ) as ProgressSave["gear"];
    expect((await put({ ...save, gear: reordered, coins: 7 })).status).toBe(
      200,
    );
    expect(stored()!.save).toMatchObject({
      coins: 7,
      gear: rich().gear,
      goal: rich().goal,
      receipts: rich().receipts,
    });
    await refuses(put(won(save, "new")), 409);
    // 受領IDを増やさず、残高だけを使う変更。
    await refuses(put(upgradeGear(save, "skill-1", true)), 409);
    const more = structuredClone(save);
    more.goal!.done!.push({ id: "set:tatara", rule: 1 } as never);
    await refuses(put(more), 409);
    const lost = structuredClone(save);
    delete lost.gear;
    lost.receipts = [];
    expect((await put(lost)).status).toBe(409);
  });
});

describe("配布を始めた後に止めた間（ENABLED=false・RELEASED=true）", () => {
  beforeEach(() => {
    flag.released = true;
  });
  it("止める前に得た未同期の分を保存でき、行き止まりにならない", async () => {
    flag.on = true;
    expect((await create(rich())).status).toBe(200);
    // 同期の後、止まる前に端末だけで得た分。
    const unsynced = won(rich(), "unsynced");
    flag.on = false;
    expect((await put(unsynced)).status).toBe(200);
    expect(stored()!.save.gear).toEqual(unsynced.gear);
    // 止まった後の普通の保存も続けられる。
    expect((await put({ ...unsynced, coins: 9 })).status).toBe(200);
    expect(stored()!.save).toMatchObject({ coins: 9, gear: unsynced.gear });
  });
  it.each(playerMade)("%s を持つ端末の初回登録も通る", async (_, make) => {
    expect((await create(make())).status).toBe(200);
  });
  it("新しい付与・交換・強化は止まったまま", () => {
    const save = rich();
    expect(grantGearWin(save, "after-stop")).toBe(save);
    expect(() => exchangePowderForGear(save, 1, "x")).toThrow("まだ");
    expect(() => upgradeGear(save, "skill-1")).toThrow("まだ");
  });
  it.each(serverMade)("サーバー専用の %s は断る", async (_, make) => {
    await refuses(create(make()), 400);
    expect((await create(fresh())).status).toBe(200);
    await refuses(put(make()), 409);
  });
  it("つじつまの合わない台帳と、記録の消失は断る", async () => {
    const broken = won();
    broken.gear!.earned = 999;
    expect((await create(broken)).status).toBe(400);
    expect((await create(rich())).status).toBe(200);
    expect((await put(fresh())).status).toBe(409);
  });
});

describe("配布ON", () => {
  it.each(playerMade)("%s は両方の入口で受け付ける", async (_, make) => {
    flag.on = true;
    expect((await create(make())).status).toBe(200);
    values.clear();
    expect((await create(fresh())).status).toBe(200);
    expect((await put(make())).status).toBe(200);
    expect(stored()!.save.gear).toEqual(make().gear);
  });
  it("つじつまの合わない台帳は両方の入口で断る", async () => {
    flag.on = true;
    const broken = won();
    broken.gear!.earned = 999;
    expect((await create(broken)).status).toBe(400);
    expect((await create(fresh())).status).toBe(200);
    expect((await put(broken)).status).toBe(400);
  });
});
