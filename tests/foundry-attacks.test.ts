import { describe, expect, it } from "vitest";
import { anomalyTestActiveSkill } from "../src/shared/anomaly-test-ai";
import { ENEMIES } from "../src/shared/defs";
import { releaseFoundryGroundHit } from "../src/shared/foundry-attacks";
import { foundryGroundClear } from "../src/shared/foundry-navigation";
import {
  addPlayer,
  createAnomalyTestWorld,
  eye,
  requestAnomalyTestUpdate,
  start,
  step,
  visible,
  type AnomalyTestUpdateOptions,
  type World,
} from "../src/shared/game";
import { mapFor, stageFor } from "../src/shared/stages";
import { prepareState } from "../src/shared/state-wire";

const dt = 0.05;
function advance(w: World, seconds = dt) {
  for (let i = 0; i < Math.round(seconds / dt); i++) step(w, {}, dt);
}

function scenario(
  distance: number,
  options: AnomalyTestUpdateOptions = { action: "free" },
) {
  const w = createAnomalyTestWorld(17, {
    enemies: { crawler: { count: 0 }, boss: { count: 1, action: "wait" } },
  });
  start(w);
  advance(w);
  const boss = w.enemies[0];
  const player = w.players[0];
  Object.assign(boss, { x: 0, y: 0, z: 0, cool: 2 });
  Object.assign(player, { x: 0, y: 0, z: distance });
  requestAnomalyTestUpdate(w, "boss", 1, options);
  advance(w);
  Object.assign(boss, { x: 0, y: 0, z: 0, cool: 0 });
  return { w, boss, player };
}

function chosen(boss: World["enemies"][number]) {
  return (
    boss.foundry?.attack?.kind ?? (boss.wind > 0 ? "foundry-burst" : undefined)
  );
}

describe("FOUNDRY ZEROの攻撃", () => {
  it.each([
    [13, "foundry-barrage"],
    [13.01, "foundry-burst"],
    [15.99, "foundry-burst"],
    [16, "foundry-leap"],
    [28, "foundry-leap"],
    [36, "foundry-leap"],
    [36.01, undefined],
  ] as const)("%smで %s を選ぶ", (distance, expected) => {
    const { w, boss } = scenario(distance);
    advance(w);
    expect(chosen(boss)).toBe(expected);
    if (expected === undefined) expect(boss.z).toBeGreaterThan(0);
  });

  it.each([10, 28])("%smで専用の待ち時間中は炉心バーストを選ぶ", (distance) => {
    const { w, boss } = scenario(distance);
    boss.foundry = { leapReadyAt: 100, barrageReadyAt: 100 };
    advance(w);
    expect(boss.wind).toBe(3.1);
    expect(boss.foundry.attack).toBeUndefined();
  });

  it("共通の待ち時間とバーストの溜め中は新技を開始しない", () => {
    const { w, boss } = scenario(10);
    boss.cool = 1;
    advance(w);
    expect(boss.foundry).toBeUndefined();
    boss.cool = 0;
    boss.wind = 1;
    advance(w);
    expect(boss.foundry).toBeUndefined();
    expect(boss.wind).toBeCloseTo(0.95);
  });

  it.each([
    [10, 0.8, "barrageReadyAt", 8],
    [10, 0.3, "barrageReadyAt", 8 * 0.8],
    [20, 0.8, "leapReadyAt", 11],
    [20, 0.3, "leapReadyAt", 11 * 0.8],
  ] as const)(
    "%im、HP割合%sで %s に専用の待ち時間を設定する",
    (distance, hp, key, seconds) => {
      const { w, boss } = scenario(distance);
      boss.size = 1.75;
      boss.hp = hp * boss.maxHp;
      advance(w);
      expect(boss.foundry![key]).toBeCloseTo(w.time + seconds * 1.75);
      const other = key === "leapReadyAt" ? "barrageReadyAt" : "leapReadyAt";
      expect(boss.foundry![other]).toBe(0);
    },
  );

  it("壁越しの掃射を控え、踏みつけは壁越しでも開始できる", () => {
    const { w, boss, player } = scenario(12);
    boss.z = 42;
    player.z = 54;
    expect(visible(boss, player, mapFor(w).blocks)).toBe(false);
    advance(w);
    expect(chosen(boss)).toBeUndefined();
    boss.z = 30;
    advance(w);
    expect(chosen(boss)).toBe("foundry-leap");
  });

  it.each([
    [10, 12],
    [10.99, 11.01],
  ])(
    "予告点を固定して放物線で跳び、半径11mの着地で %sm に一度だけ当たり %sm には当たらない",
    (insideDistance, outsideDistance) => {
      const { w, boss, player } = scenario(36);
      const outside = addPlayer(w, "outside");
      Object.assign(outside, { x: outsideDistance, y: 0, z: 36 });
      const hp = outside.hp;
      const impacts = () =>
        w.events.filter((e) => e.type === "burst" && e.radius === 11);
      advance(w);
      const attack = leapAttack(boss);
      expect(attack.to).toEqual({ x: 0, y: 0, z: 36 });
      player.x = insideDistance;
      advance(w, 0.85);
      expect(attack.phase).toBe("windup");
      expect(boss.z).toBe(0);

      advance(w);
      const takeoff = w.time;
      expect(attack.phase).toBe("flight");
      expect(takeoff - attack.started).toBeCloseTo(0.9);
      advance(w, 0.8);
      expect(attack.phase).toBe("flight");
      expect(boss.z).toBeCloseTo(18);
      expect(boss.y).toBeCloseTo(12);
      expect(eye(boss)).toBeGreaterThan(12);
      advance(w, 0.75);
      expect(attack.phase).toBe("flight");
      expect(impacts()).toHaveLength(0);

      advance(w);
      expect(attack.phase).toBe("recovery");
      expect(w.time - attack.started).toBeCloseTo(2.5);
      expect(w.time - takeoff).toBeCloseTo(1.6);
      expect(impacts()).toHaveLength(1);
      expect([boss.x, boss.y, boss.z]).toEqual([0, 0, 36]);
      expect(w.anomalyTest!.metrics.blocked).toBeCloseTo(
        ENEMIES.boss.damage * boss.size! * stageFor(w).damage,
      );
      expect(player.hurt).toBeGreaterThan(0);
      expect(visible(boss, outside, mapFor(w).blocks)).toBe(true);
      expect(outside.hp).toBe(hp);
      expect(boss.cool).toBe(2.5);
      advance(w, 0.75);
      expect([boss.x, boss.z, attack.phase]).toEqual([0, 36, "recovery"]);
      advance(w);
      expect(boss.foundry?.attack).toBeUndefined();
      expect(impacts()).toHaveLength(1);
    },
  );

  it("壁際のロック点を合法な地面へ寄せ、円内でも視線が遮られた相手には当てない", () => {
    const { w, boss, player } = scenario(46);
    boss.z = 20;
    advance(w);
    const attack = leapAttack(boss);
    const map = mapFor(w);
    expect(foundryGroundClear(map, player)).toBe(false);
    expect(foundryGroundClear(map, attack.to)).toBe(true);
    expect(attack.to.z).toBeCloseTo(42.65);
    player.x = 18;
    advance(w, 2.5);
    expect(boss.z).toBe(attack.to.z);
    expect(w.events).toContainEqual(
      expect.objectContaining({
        type: "burst",
        x: attack.to.x,
        z: attack.to.z,
        radius: 11,
      }),
    );
    const hidden = { ...player, x: 0, y: 0, z: 47.8 };
    expect(Math.hypot(boss.x - hidden.x, boss.z - hidden.z)).toBeLessThan(11);
    expect(visible(boss, hidden, map.blocks)).toBe(false);
    w.solo!.invincible = 0;
    releaseFoundryGroundHit(w, boss, attack.to, 11, 40, [hidden]);
    expect(hidden.hp).toBe(player.hp);
  });

  it("発射開始時の中心を固定し、55m/sで15発を左右16度の往復に収める", () => {
    const { w, boss, player } = scenario(10);
    advance(w);
    const attack = boss.foundry?.attack;
    if (attack?.kind !== "foundry-barrage") throw Error("掃射未開始");
    Object.assign(player, { x: 10, z: 0 });
    advance(w, 0.6);
    expect(attack.phase).toBe("firing");
    expect(attack.yaw).toBeCloseTo(Math.PI / 2);
    expect(w.projectiles).toHaveLength(0);
    Object.assign(player, { x: -14, z: 0 });
    const rounds = new Map<number, World["projectiles"][number]>();
    for (let i = 0; i < 30; i++) {
      advance(w);
      for (const q of w.projectiles)
        if (!rounds.has(q.id)) rounds.set(q.id, { ...q });
      expect([boss.x, boss.z]).toEqual([0, 0]);
      expect(attack.yaw).toBeCloseTo(Math.PI / 2);
    }
    expect(rounds.size).toBe(15);
    const angles = [...rounds.values()].map((q) => {
      expect(q.owner).toBe("enemy");
      expect(q.damage).toBe(3);
      expect(Math.hypot(q.dx, q.dy, q.dz)).toBeCloseTo(55);
      return ((Math.atan2(q.dx, q.dz) - attack.yaw) * 180) / Math.PI;
    });
    expect(Math.max(...angles)).toBeCloseTo(16);
    expect(Math.min(...angles)).toBeCloseTo(-16);
    expect(angles[0]).toBeCloseTo(16);
    expect(angles[7]).toBeCloseTo(-16);
    expect(angles[14]).toBeCloseTo(16);
    expect(boss.cool).toBe(2);
    expect(boss.foundry?.attack).toBeUndefined();
  });

  it.each([
    [10, "foundry-leap"],
    [20, "foundry-barrage"],
  ] as const)("距離%imで指定技 %s を繰り返す", (distance, skill) => {
    const { w, boss } = scenario(distance, { action: "repeat", skill });
    boss.size = 1;
    const starts = new Set<number>();
    let finished = 0;
    let wasActive = false;
    for (let i = 0; i < 300; i++) {
      advance(w);
      const attack = boss.foundry?.attack;
      if (attack) {
        expect(attack.kind).toBe(skill);
        expect(anomalyTestActiveSkill(w, boss)).toBe(skill);
        starts.add(attack.started);
      } else if (wasActive) {
        expect(anomalyTestActiveSkill(w, boss)).toBeUndefined();
        finished++;
      }
      wasActive = !!attack;
    }
    expect(starts.size).toBe(2);
    expect(finished).toBe(2);
  });

  it("指定順で掃射、踏みつけ、炉心バーストを完了して巡回する", () => {
    const sequence = [
      "foundry-barrage",
      "foundry-leap",
      "foundry-burst",
    ] as const;
    const { w, boss } = scenario(10, {
      action: "sequence",
      sequence: [...sequence],
    });
    const visited = [];
    let previous;
    for (let i = 0; i < 450 && visited.length < 4; i++) {
      advance(w);
      const skill = anomalyTestActiveSkill(w, boss);
      if (skill && skill !== previous) visited.push(skill);
      previous = skill;
    }
    expect(visited).toEqual([...sequence, "foundry-barrage"]);
  });

  it("ANOMALYの既定配置で、遠くからでも指定した掃射を開始できる", () => {
    const w = createAnomalyTestWorld(4, {
      enemies: {
        crawler: { count: 0 },
        boss: { count: 1, action: "repeat", skill: "foundry-barrage" },
      },
    });
    start(w);
    advance(w, 2.3);
    const [boss] = w.enemies;
    expect(anomalyTestActiveSkill(w, boss)).toBe("foundry-barrage");
    expect(
      Math.hypot(boss.x - w.players[0].x, boss.z - w.players[0].z),
    ).toBeGreaterThan(13);
  });

  it("協力の状態送信で実行中の技を届け、終了後は既存の圧縮形式へ戻す", () => {
    const { w, boss } = scenario(10);
    const packet = () =>
      JSON.parse(
        prepareState(w, 0, {}).packet("solo", false, 0, undefined, true, true),
      );
    expect(packet().stateEncoding).toBe("tuples-v2");
    advance(w);
    const active = packet();
    expect(active.stateEncoding).toBeUndefined();
    const cue = active.world.enemies[0].foundry.attack;
    expect(cue).toMatchObject({ kind: "foundry-barrage", phase: "windup" });
    expect(cue.started).toBeCloseTo(boss.foundry!.attack!.started);
    advance(w, 2.1);
    expect(packet().stateEncoding).toBe("tuples-v2");
  });
});

function leapAttack(boss: World["enemies"][number]) {
  const attack = boss.foundry?.attack;
  if (attack?.kind !== "foundry-leap") throw Error("踏みつけ未開始");
  return attack;
}
