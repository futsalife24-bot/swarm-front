import { afterEach, describe, expect, it, vi } from "vitest";
import { playerVault, validCloudSave } from "../server/player-vault";
import { supplyVault, type SupplyStorage } from "../server/supply-vault";
import {
  readBattleCheckpoint,
  writeBattleCheckpoint,
} from "../src/client/battle-checkpoint";
import { recordOrihaCare } from "../src/client/buddy-care";
import { getBuddyUiState } from "../src/client/buddy-presentation";
import { adoptionLosses } from "../src/client/cloud-adoption";
// @ts-expect-error ロビーの名簿は素のJSモジュール
import { BUDDY_CAST } from "../src/client/lobby/buddyCast.js";
import { Network } from "../src/client/network";
import {
  blankLevels,
  freshProgress,
  loadProgress,
  persistProgress,
  type ProgressSave,
} from "../src/client/progression-save";
import { supplyResults } from "../src/client/supply-presentation";
import { applySupplyReceipt } from "../src/client/supply-rewards";
import {
  createBuddyBattleState,
  equipBattleBuddy,
  validBuddyEquipment,
} from "../src/shared/buddy-combat";
import {
  battleBuddy,
  BUDDY_IDS,
  drawBuddy,
  freshBuddyProgress,
  isBuddyId,
  isKnownBuddyId,
  KNOWN_BUDDY_IDS,
  NEXT_BUDDY_IDS,
  settleBuddyRun,
  validBuddyProgress,
  type KnownBuddyId,
} from "../src/shared/buddy-progression";
import { STARTERS } from "../src/shared/defs";
import {
  addPlayer,
  createWorld,
  neutral,
  start,
  step,
} from "../src/shared/game";
import { preservesGrowthSave } from "../src/shared/growth-save-guard";
import { SCREEN_HEADER, SCREEN_VERSION } from "../src/shared/screen-version";
import { initSolo } from "../src/shared/solo-progression";
import { validGoalProgress } from "../src/shared/sortie-set";
import { validSupplyReceipt } from "../src/shared/supply-contract";
import { drawSupply } from "../src/shared/supply-policy";

const RUN = "12345678-1234-4123-8123-123456789abc";
/** 新しい子だけを持ち、連れている保存。段階6より後の画面が書くもの。 */
function nextSave(id: KnownBuddyId = "golem", xp = 2000): ProgressSave {
  const save = freshProgress("normal");
  save.buddies = {
    ...freshBuddyProgress(),
    starterChosen: true,
    owned: { [id]: { xp, breakthrough: 1 } },
    selected: id,
    draws: [
      { requestId: "draw-1", buddyId: id, duplicate: false, guaranteed: false },
    ],
  };
  save.goal = { buddy: id };
  return save;
}
function memory() {
  const values = new Map<string, string>();
  return {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => void values.set(k, v),
    removeItem: (k: string) => void values.delete(k),
  };
}
const copy = structuredClone;

describe("新旧のバディの名前", () => {
  it("ロビーの34体と同じ名前を、今の7体と重ならずに持つ", () => {
    expect([...NEXT_BUDDY_IDS].sort()).toEqual(
      BUDDY_CAST.map((b: { id: string }) => b.id).sort(),
    );
    expect(new Set(KNOWN_BUDDY_IDS).size).toBe(41);
    expect(NEXT_BUDDY_IDS.filter(isBuddyId)).toEqual([]);
    expect(NEXT_BUDDY_IDS.every(isKnownBuddyId)).toBe(true);
    expect(isKnownBuddyId("toString")).toBe(false);
  });
  it("41体のどの名前でも保存として読め、知らない名前は今までどおり断る", () => {
    for (const id of KNOWN_BUDDY_IDS) {
      const save = nextSave(id);
      expect(validBuddyProgress(save.buddies), id).toBe(true);
      expect(validGoalProgress(save.goal), id).toBe(true);
      expect(validCloudSave(save), id).toBe(true);
      expect(validBuddyEquipment({ id, level: 40 }), id).toBe(true);
    }
    const bad = nextSave("unknown" as KnownBuddyId);
    expect(validBuddyProgress(bad.buddies)).toBe(false);
    expect(validCloudSave(bad)).toBe(false);
    expect(validBuddyEquipment({ id: "unknown", level: 1 })).toBe(false);
    expect(validBuddyEquipment({ id: "golem", level: 41 })).toBe(false);
  });
  it("招集と補給の抽選には、今の7体しか出ない", () => {
    const start = freshBuddyProgress();
    start.starterChosen = true;
    start.owned.tatara = { xp: 0, breakthrough: 0 };
    start.tickets = 1;
    for (let i = 0; i < 200; i++) {
      const roll = i / 200;
      const drawn = drawBuddy(start, `r-${i}`, () => roll, {
        allOwnedPity: "reset",
      }).receipt.buddyId;
      expect(BUDDY_IDS).toContain(drawn);
      let n = 0;
      // 最初の乱数でバディの枠を選び、次の乱数で個体を選ぶ。
      const receipt = drawSupply(1, RUN, 1, () => (n++ ? roll : 0.9465));
      expect(receipt.rewards[0].type).toBe("buddy");
      expect(BUDDY_IDS).toContain((receipt.rewards[0] as any).buddyId);
    }
  });
});

describe("端末の保存", () => {
  it("新しい子を持つ保存を読み書きし、育成と選択を失わない", () => {
    const storage = memory();
    const save = nextSave();
    persistProgress(save, storage);
    const loaded = loadProgress("normal", storage)!;
    expect(loaded.buddies).toEqual(save.buddies);
    expect(loaded.goal).toEqual({ buddy: "golem" });
    // この版では戦えないので、一覧と出撃では同行なしに見える。保存は変えない。
    const view = getBuddyUiState(loaded);
    expect(view.selected).toBeNull();
    expect(view.catalog.map((c) => c.id)).toEqual([...BUDDY_IDS]);
    expect(Object.keys(view.owned)).toEqual([]);
    expect(battleBuddy(loaded.buddies)).toBeNull();
    expect(loaded.buddies!.selected).toBe("golem");
  });
  it("連れていく相棒は、今の7体なら今までどおり", () => {
    const save = nextSave("oriha");
    expect(battleBuddy(save.buddies)).toEqual({ id: "oriha", level: 11 });
    save.buddies!.selected = null;
    expect(battleBuddy(save.buddies)).toBeNull();
    expect(battleBuddy(undefined)).toBeNull();
  });
  it("新しい子の育成が消える・戻る上書きを断る", () => {
    const before = nextSave() as any;
    const lost = copy(before);
    lost.buddies.owned = { tatara: { xp: 0, breakthrough: 0 } };
    lost.buddies.selected = "tatara";
    const lowered = copy(before);
    lowered.buddies.owned.golem.xp = 1;
    expect(preservesGrowthSave(before, copy(before))).toBe(true);
    expect(preservesGrowthSave(before, lost)).toBe(false);
    expect(preservesGrowthSave(before, lowered)).toBe(false);
    expect(adoptionLosses(before, lost)).toContain("バディの育成 1体");
  });
  it("新しい子の戦果とお世話の記録を残す", () => {
    const save = nextSave();
    save.buddies!.owned.oriha = { xp: 0, breakthrough: 0 };
    const settled = settleBuddyRun(save.buddies!, {
      run: "run-1",
      stage: 1,
      win: true,
      buddyId: "golem",
      repeatUnits: 1,
    });
    expect(settled.owned.golem!.xp).toBeGreaterThanOrEqual(2000);
    const at = "2026-12-20T00:00:00.000Z";
    save.buddies!.care = {
      golem: {
        affinity: 5,
        lastCaredAt: at,
        lastCareDay: "2026-12-20",
        counts: { feed: 1, play: 1, pet: 0 },
      },
    };
    const cared = recordOrihaCare(save, "pet").save.buddies!.care!;
    expect(cared.golem).toEqual(save.buddies!.care.golem);
    expect(Object.keys(cared).sort()).toEqual(["golem", "oriha"]);
  });
  it("新しい子を連れて止めた出撃は、同行なしで続けられる", () => {
    const storage = memory();
    const progress = freshProgress("normal");
    const world = createWorld("checkpoint-run", 17, 1);
    initSolo(world, 1, "normal", false, blankLevels());
    const actor = addPlayer(world, "solo", STARTERS.slice(0, 2));
    world.buddies = createBuddyBattleState(world);
    equipBattleBuddy(world.buddies, actor, "tatara", 1);
    start(world);
    writeBattleCheckpoint(world, progress, storage);
    expect(
      Object.keys(
        readBattleCheckpoint(progress, storage)!.world.buddies!.entries,
      ),
    ).toEqual(["solo"]);
    (world.buddies.entries.solo as { buddyId: string }).buddyId = "golem";
    writeBattleCheckpoint(world, progress, storage);
    const resumed = readBattleCheckpoint(progress, storage)!.world;
    expect(resumed.buddies!.entries).toEqual({});
    expect(() => step(resumed, { solo: neutral() }, 0.05)).not.toThrow();
  });
});

describe("クラウド保存と補給", () => {
  const token = "a".repeat(64);
  const now = Date.parse("2026-12-25T00:00:00Z");
  function vault() {
    let row: unknown;
    return {
      storage: {
        get: async <T>() => copy(row) as T | undefined,
        put: async (_: string, value: unknown) => void (row = copy(value)),
        deleteAll: async () => void (row = undefined),
      },
      row: () => copy(row) as any,
    };
  }
  const request = (action: string, body: unknown, screen?: number | string) =>
    new Request("https://internal/x/" + action, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        ...(screen === undefined ? {} : { [SCREEN_HEADER]: String(screen) }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const save = (body: ProgressSave, version = 1) => ({
    save: body,
    version,
    basisVersion: version,
    mutation: RUN,
  });

  it("新しい子の入った保存を作成・読込・更新できる", async () => {
    const v = vault();
    const call = (action: string, body?: unknown, init = false) =>
      playerVault(request(action, body, SCREEN_VERSION), v.storage, init, now);
    expect((await call("initialize", { save: nextSave() }, true)).status).toBe(
      200,
    );
    const read = (await (await call("save")).json()) as any;
    expect(read.save.buddies.owned.golem.xp).toBe(2000);
    const grown = nextSave("golem", 3000);
    expect((await call("save", save(grown))).status).toBe(200);
    expect(v.row().save.buddies.owned.golem.xp).toBe(3000);
    // 新しい子を失う保存は、これまでの7体と同じく断る。
    const lost = await call("save", {
      ...save(nextSave("tatara"), 2),
      mutation: RUN.replace("1", "2"),
    });
    expect(lost.status).toBe(409);
  });
  it("古い画面には何も変えずに再読み込みを求め、削除と7体だけの保存は今までどおり", async () => {
    const v = vault();
    const call = (action: string, body?: unknown, screen?: string) =>
      playerVault(request(action, body, screen), v.storage, false, now);
    await playerVault(
      request("initialize", { save: nextSave("tatara") }),
      v.storage,
      true,
      now,
    );
    expect((await call("save")).status).toBe(200);
    expect((await call("save", save(nextSave("tatara", 2100)))).status).toBe(
      200,
    );
    const mixed = nextSave("tatara", 2100);
    mixed.buddies!.owned.golem = { xp: 0, breakthrough: 0 };
    await v.storage.put("vault", { ...v.row(), save: mixed });
    const before = v.row();
    for (const [action, body] of [
      ["save", undefined],
      ["save", save(nextSave("tatara", 2200), 2)],
      ["daily", { run: "a".repeat(20), day: "2026-12-25", version: 2 }],
      ["weekly", { id: "campaign-3", version: 2 }],
    ] as const)
      for (const screen of [undefined, "", "0", "abc"]) {
        const reply = await call(action, body, screen);
        // 409だと、古い画面が「保存の食い違い」として止まったままになる。
        expect(reply.status).toBe(426);
        expect(((await reply.json()) as any).error).toContain("再読み込み");
      }
    expect(v.row()).toEqual(before);
    expect((await call("save", undefined, String(SCREEN_VERSION))).status).toBe(
      200,
    );
    expect((await call("delete", {})).status).toBe(200);
  });
  it("古い画面がどこに新しい名前を持つ保存でも止める", async () => {
    const spots: ((s: ProgressSave) => void)[] = [
      (s) => (s.buddies!.owned.golem = { xp: 0, breakthrough: 0 }),
      (s) =>
        s.buddies!.draws.push({
          requestId: "d2",
          buddyId: "golem",
          duplicate: false,
          guaranteed: false,
        }),
      (s) => (s.goal = { buddy: "golem" }),
    ];
    for (const change of spots) {
      const v = vault();
      const body = nextSave("tatara");
      change(body);
      expect(
        (
          await playerVault(
            request("initialize", { save: body }, 1),
            v.storage,
            true,
            now,
          )
        ).status,
      ).toBe(200);
      const reply = await playerVault(
        request("save", undefined),
        v.storage,
        false,
        now,
      );
      expect(reply.status).toBe(426);
    }
  });
  it("受け取り前の補給に新しい子がいても、読める画面は受け取って次を引ける", async () => {
    const v = vault();
    const storage = v.storage as SupplyStorage;
    const call = async (action: string, body: unknown, screen?: number) => {
      const response = await supplyVault(
        request(action, body, screen),
        storage,
        now,
        () => 0.2,
        { open: async () => ({ grant: true }) },
      );
      return { status: response.status, body: (await response.json()) as any };
    };
    await call("initialize", {}, 1);
    await call("draw", { requestId: RUN, count: 1 }, 1);
    const row = v.row();
    row.pending.rewards = [{ type: "buddy", buddyId: "naga" }];
    await storage.put("supply", row);
    for (const [action, body] of [
      ["status", undefined],
      ["initialize", {}],
      ["daily", {}],
      ["draw", { requestId: RUN, count: 1 }],
      ["ack", { requestId: RUN }],
    ] as const)
      expect((await call(action, body)).status, action).toBe(426);
    expect(v.row()).toEqual(row);

    const { pending } = (await call("status", undefined, 1)).body;
    expect(validSupplyReceipt(pending)).toBe(true);
    const first = applySupplyReceipt(nextSave("tatara"), pending);
    expect(first.buddies!.owned.naga).toEqual({ xp: 0, breakthrough: 0 });
    // すでに持っていれば、今までの7体と同じく突破素材になる。
    const again = applySupplyReceipt(nextSave("naga"), pending);
    expect(again.buddies!.fragments).toBe(5);
    expect(supplyResults(pending.rewards)).toEqual([
      expect.objectContaining({ name: "ナーガ", buddyId: "naga", new: true }),
    ]);
    expect((await call("ack", { requestId: RUN }, 1)).body.pending).toBeNull();
    const next = RUN.replace("1", "2");
    expect((await call("draw", { requestId: next, count: 1 }, 1)).status).toBe(
      200,
    );
  });
});

describe("協力の部屋につないだ画面", () => {
  class Socket {
    static last: Socket;
    readyState = 1;
    bufferedAmount = 0;
    sent: any[] = [];
    onopen?: () => void;
    onmessage?: (e: { data: string }) => void;
    onclose?: (e: { code: number; reason?: string }) => void;
    constructor(_url: string) {
      Socket.last = this;
    }
    send(v: string) {
      this.sent.push(JSON.parse(v));
    }
    close() {
      this.readyState = 3;
    }
    receive(message: unknown) {
      this.onmessage?.({ data: JSON.stringify(message) });
    }
  }
  const nets: Network[] = [];
  afterEach(() => {
    nets.splice(0).forEach((n) => n.close());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  function connect() {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", Socket);
    const net = new Network("http://localhost:8821");
    nets.push(net);
    net.connect("ROOM");
    Socket.last.onopen?.();
    Socket.last.receive({ type: "welcome", id: "me", token: "t" });
    return net;
  }
  const member = (id: string, buddy?: object) => ({
    id,
    connected: true,
    ready: false,
    ...(buddy ? { buddy } : {}),
  });
  const world = (buddies: Record<string, string>) => {
    const w = createWorld("room", 1, 1);
    addPlayer(w, "me", STARTERS.slice(0, 2));
    addPlayer(w, "mate", STARTERS.slice(0, 2));
    w.buddies = createBuddyBattleState(w);
    for (const [owner, id] of Object.entries(buddies)) {
      equipBattleBuddy(
        w.buddies,
        w.players.find((p) => p.id === owner)!,
        "tatara",
      );
      (w.buddies.entries[owner] as { buddyId: string }).buddyId = id;
    }
    start(w);
    return w;
  };

  it("画面の世代を名乗る", () => {
    connect();
    expect(Socket.last.sent[0]).toMatchObject({
      type: "hello",
      screen: SCREEN_VERSION,
    });
  });
  it("戦えない名前を連れた人がいても、部屋と戦闘の表示を止めない", () => {
    const net = connect();
    const lobby = vi.fn();
    net.onLobby = lobby;
    for (const id of ["golem", "not-yet-invented"]) {
      Socket.last.receive({
        type: "lobby",
        stage: 1,
        preparationGeneration: 0,
        members: [
          member("me", { id: "oriha", level: 3 }),
          member("mate", { id, level: 40 }),
        ],
      });
      expect(net.members[0].buddy).toEqual({ id: "oriha", level: 3 });
      expect(net.members[1]).toMatchObject({ id: "mate", connected: true });
      expect(net.members[1].buddy).toBeUndefined();
    }
    expect(lobby).toHaveBeenCalledTimes(2);
    const seen = vi.fn();
    net.onWorld = seen;
    Socket.last.receive({
      type: "state",
      stage: 1,
      preparationGeneration: 0,
      members: [member("me"), member("mate", { id: "golem", level: 1 })],
      world: world({ me: "oriha", mate: "golem" }),
    });
    expect(seen).toHaveBeenCalledTimes(1);
    expect(Object.keys(seen.mock.calls[0][0].buddies.entries)).toEqual(["me"]);
  });
  it("7体の壊れたレベルは、今までどおり受け付けない", () => {
    const net = connect();
    const lobby = vi.fn();
    net.onLobby = lobby;
    Socket.last.receive({
      type: "lobby",
      stage: 1,
      preparationGeneration: 0,
      members: [member("mate", { id: "oriha", level: 41 })],
    });
    expect(lobby).not.toHaveBeenCalled();
  });
  it("画面が古いと切断された時だけ、再読み込みを案内する印が付く", () => {
    for (const [code, outdated] of [
      [4010, true],
      [4000, false],
    ] as const) {
      const net = connect();
      const status = vi.fn();
      net.onStatus = status;
      Socket.last.onclose?.({ code, reason: "再読み込みしてください" });
      expect(net.outdated).toBe(outdated);
      expect(status).toHaveBeenCalledWith("再読み込みしてください", true);
    }
  });
});
