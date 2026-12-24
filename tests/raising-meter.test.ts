import { describe, expect, it } from "vitest";
import {
  beginRaisingLog,
  RAISING_LOG_LIMIT,
  readRaisingLog,
  recordRaisingResult,
  setRaisingLogEnabled,
} from "../src/client/raising-log";
import {
  createBuddyBattleState,
  equipBattleBuddy,
} from "../src/shared/buddy-combat";
import { STARTERS, type Kind } from "../src/shared/defs";
import { createFrontRun } from "../src/shared/front-run";
import {
  addPlayer,
  createWorld,
  fire,
  neutral,
  spawn,
  start,
  step,
  type World,
} from "../src/shared/game";
import {
  finishRaisingMeter,
  raisingAssist,
  raisingGain,
  raisingHit,
  raisingTick,
  startRaisingMeter,
} from "../src/shared/raising-meter";

const weapon = (kind: Kind) => ({
  ...STARTERS[0],
  id: `w-${kind}`,
  kind,
  effect: "none" as const,
});

/** 兵士の6m前に敵を1体だけ置く。 */
function arena(kind: Kind = "rifle", survival = false) {
  let w: World;
  if (survival) {
    const run = createFrontRun({
      runId: "raising",
      seed: 7,
      mode: "survival",
      fusion: true,
      players: [{ id: "solo" }],
    });
    run.phase = "combat";
    w = run.world;
    w.phase = "battle";
    w.players[0].weapons = [weapon(kind), weapon(kind)];
    w.players[0].ammo = [50, 50];
  } else {
    w = createWorld("raising", 7);
    addPlayer(w, "solo", [weapon(kind), weapon(kind)]);
    start(w);
  }
  const p = w.players[0];
  w.enemies = [];
  spawn(w, "crawler", p.x, p.z - 6);
  const e = w.enemies[0];
  e.hp = 1e6;
  return { w, p, e };
}
const aimed = (w: World) => {
  const p = w.players[0],
    e = w.enemies[0];
  return {
    ...neutral(),
    fire: true,
    yaw: Math.atan2(e.x - p.x, -(e.z - p.z)),
  };
};
function advance(w: World, seconds: number) {
  for (let n = 0; n < Math.round(seconds / 0.05); n++) {
    w.time += 0.05;
    raisingTick(w);
  }
}
function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("記録の入口", () => {
  it("記録ONでも戦闘状態はOFFと同じ", () => {
    const off = arena();
    const on = arena();
    startRaisingMeter(on.w, "solo");
    for (let tick = 0; tick < 80; tick++) {
      const input = { ...aimed(off.w), mx: tick % 2 };
      step(off.w, { solo: input });
      step(on.w, { solo: input });
      raisingTick(on.w);
      expect(on.w).toEqual(off.w);
    }
    expect(finishRaisingMeter(on.w)).toBeDefined();
  });

  for (const survival of [false, true])
    for (const kind of ["rifle", "shotgun", "rocket"] as const)
      it(`${survival ? "生存" : "進撃"}・${kind} の発射と命中を拾う`, () => {
        const { w } = arena(kind, survival);
        startRaisingMeter(w, "solo");
        const input = { ...aimed(w), mx: 1 };
        expect(fire(w, w.players[0], input)).toBe(true);
        for (let n = 0; n < 60 && w.projectiles.length; n++) step(w, {});
        const m = finishRaisingMeter(w)!;
        const s = Object.values(m.weapons)[0];
        expect(s.shots).toBe(1);
        expect(s.movingShots).toBe(1);
        expect(m.hits).toBe(1);
        expect(s.hitDistance).toBeGreaterThan(0);
      });

  it.each([false, true])(
    "回復銃は味方を助けた行動になる（生存: %s）",
    (survival) => {
      const { w, p } = arena("medic", survival);
      addPlayer(w, "ally");
      const ally = w.players[1];
      ally.x = p.x;
      ally.y = p.y;
      ally.z = p.z - 4;
      ally.hp = 50;
      startRaisingMeter(w, "solo");
      expect(fire(w, p, { ...neutral(), fire: true })).toBe(true);
      const m = finishRaisingMeter(w)!;
      expect(ally.hp).toBeGreaterThan(50);
      expect(m.assists).toBe(1);
      expect(m.hits).toBe(0);
    },
  );

  it("相棒だけが戦っても、交戦0秒・命中0のまま", () => {
    const { w, p, e } = arena();
    w.buddies = createBuddyBattleState(w);
    equipBattleBuddy(w.buddies, p, "tatara", 3);
    startRaisingMeter(w, "solo");
    for (let n = 0; n < 600; n++) {
      p.hp = 160;
      step(w, {});
      raisingTick(w);
    }
    // 相棒が実際に攻撃していなければ、この試験には意味がない。
    expect(e.hp).toBeLessThan(1e6);
    expect(finishRaisingMeter(w)).toMatchObject({ engagedSec: 0, hits: 0 });
  });

  it("開始していなければ何も残らない", () => {
    const { w } = arena();
    fire(w, w.players[0], aimed(w));
    raisingTick(w);
    expect(finishRaisingMeter(w)).toBeUndefined();
  });

  it("ほかの兵士の命中・支援は数えない", () => {
    const { w, e } = arena();
    startRaisingMeter(w, "solo");
    raisingHit(w, "other", e, "rifle");
    raisingAssist(w, "other");
    advance(w, 5);
    expect(finishRaisingMeter(w)).toMatchObject({
      hits: 0,
      assists: 0,
      engagedSec: 0,
    });
  });
});

describe("交戦秒数", () => {
  it("最後の行動から10秒で止まり、時計が止まれば増えない", () => {
    const { w, e } = arena();
    startRaisingMeter(w, "solo");
    advance(w, 5);
    raisingHit(w, "solo", e, "rifle");
    advance(w, 30);
    for (let n = 0; n < 100; n++) raisingTick(w);
    const m = finishRaisingMeter(w)!;
    expect(Math.abs(m.engagedSec - 10)).toBeLessThan(0.11);
  });

  it("ダウン中は増えない", () => {
    const { w, p, e } = arena();
    startRaisingMeter(w, "solo");
    raisingHit(w, "solo", e, "rifle");
    p.hp = 0;
    advance(w, 5);
    expect(finishRaisingMeter(w)!.engagedSec).toBe(0);
  });
});

describe("1戦の数え方", () => {
  it.each([
    [20, 5, true, 180],
    [90, 5, false, 90],
    [60, 5, false, 60],
    [180, 5, false, 180],
    [600, 5, false, 180],
    [0, 0, false, 0],
    [0, 0, true, 0],
  ])("交戦%i秒・命中%i・進撃勝利%s → %i秒", (engagedSec, hits, win, gain) => {
    expect(raisingGain({ engagedSec, hits }, win)).toBe(gain);
  });
});

describe("端末内の記録", () => {
  it("OFFなら記録せず、ONなら1戦1行。二重の確定は無視する", () => {
    const storage = memory();
    const { w, e } = arena();
    beginRaisingLog(w, "solo", false, storage);
    recordRaisingResult(w, { mode: "campaign", outcome: "defeat" }, storage);
    expect(readRaisingLog(storage)).toHaveLength(0);

    setRaisingLogEnabled(true, storage);
    beginRaisingLog(w, "solo", true, storage);
    raisingHit(w, "solo", e, "rifle");
    recordRaisingResult(w, { mode: "survival", outcome: "return" }, storage);
    recordRaisingResult(w, { mode: "survival", outcome: "return" }, storage);
    const log = readRaisingLog(storage);
    expect(log).toHaveLength(1);
    // 生存の帰還は、勝ち扱い（180秒）にしない。
    expect(log[0]).toMatchObject({ resumed: true, gain: 0, hits: 1 });
  });

  it("直近100戦だけ残す", () => {
    const storage = memory();
    setRaisingLogEnabled(true, storage);
    for (let stage = 0; stage < RAISING_LOG_LIMIT + 5; stage++) {
      const w = createWorld(`r${stage}`);
      beginRaisingLog(w, "solo", false, storage);
      recordRaisingResult(
        w,
        { mode: "campaign", outcome: "defeat", stage },
        storage,
      );
    }
    const log = readRaisingLog(storage);
    expect(log).toHaveLength(RAISING_LOG_LIMIT);
    expect(log[0].stage).toBe(5);
  });
});
