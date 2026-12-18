import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import * as T from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { addPlayer, createWorld, spawn, type World } from "../src/shared/game";
import { STARTERS } from "../src/shared/defs";
import { mapFor } from "../src/shared/stages";
import {
  activateBuddySkill,
  BUDDY_COMBAT,
  buddySkillReach,
  createBuddyBattleState,
  equipBattleBuddy,
  sealBuddy,
  tickBuddyCombat,
  type BuddyBattleState,
  type BuddyCombatEntry,
} from "../src/shared/buddy-combat";
import {
  BUDDY_GROUND_MOVEMENT,
  BUDDY_RELOCATE,
  buddyGroundSpeed,
  buddyLocomotion,
  buddyOffscreen,
  buddyUsesGroundMovement,
  stepBuddyGround,
  type BuddyGroundState,
} from "../src/shared/buddy-locomotion";
import {
  BUDDY_BODY_RADIUS,
  buddyFollowTarget,
} from "../src/shared/buddy-follow";
import {
  BUDDY_RANK_TABLE,
  BUDDY_RANKS,
  buddyCruiseSpeed,
} from "../src/shared/buddy-roster";
import { BUDDY_IDS, type BuddyId } from "../src/shared/buddy-progression";
import {
  BUDDY_FOLLOW_GAIT,
  BUDDY_FOLLOW_RATE,
  buddyFollowRawRate,
  buddyFollowReferenceSpeed,
  buddyFollowTimeScale,
} from "../src/client/buddy-gait";
import { BuddyVisuals } from "../src/client/buddy-visuals";
import { BUDDY_ASSETS } from "../src/client/buddy-assets";
// @ts-expect-error 測定スクリプト（.mjs、型なし）
import { measureGroundSpeed } from "../scripts/measure-buddy-ground-speed.mjs";

const DT = 0.05;
const hitomi = buddyLocomotion("hitomi");

/** game.ts の step と同じ追従目標（接地個体は直線到達性で絞らない）。 */
const resolver =
  (w: World) => (p: World["players"][number], b: BuddyCombatEntry) =>
    buddyFollowTarget(
      { x: p.x, y: p.y ?? 0, z: p.z, yaw: p.yaw },
      BUDDY_BODY_RADIUS[b.buddyId],
      mapFor(w).blocks,
      b.visible && !buddyUsesGroundMovement(b.buddyId) ? b : undefined,
    );

function setup(id: BuddyId = "hitomi") {
  const w = createWorld("buddy-ground", 71, 1);
  addPlayer(w, "p0", STARTERS);
  Object.assign(w.players[0], { x: 0, y: 0, z: 0, yaw: 0 });
  w.phase = "battle";
  const state = createBuddyBattleState(w);
  equipBattleBuddy(state, w.players[0], id);
  state.entries.p0.chargeCycleStartedAt = -BUDDY_COMBAT.stageSeconds * 3;
  w.buddies = state; // 表示側は World の権威状態を読む
  return { w, state, b: state.entries.p0, p: w.players[0] };
}
function tick(
  f: { w: World; state: BuddyBattleState },
  inputs: Record<string, { buddySkill?: boolean }> = {},
) {
  f.w.time += DT;
  tickBuddyCombat(f.w, f.state, inputs, DT, resolver(f.w));
}
function ground(x = 0, z = 0): BuddyGroundState {
  return { x, y: 0, z };
}

describe("接地移動の基盤（権威側）", () => {
  it("有効化はヒトミだけ。浮遊個体を含む他6体は従来の直接代入", () => {
    expect(
      Object.entries(BUDDY_GROUND_MOVEMENT)
        .filter(([, on]) => on)
        .map(([id]) => id),
    ).toEqual(["hitomi"]);
    for (const id of BUDDY_IDS)
      expect(buddyUsesGroundMovement(id)).toBe(id === "hitomi");
  });
  it("巡航速度は「移」軸の換算表1か所から（ヒトミ=移A=5.6）", () => {
    expect(BUDDY_RANK_TABLE.cruiseSpeed).toEqual({
      S: 6.3,
      A: 5.6,
      B: 4.9,
      C: 4.2,
      D: 3.5,
    });
    for (const id of BUDDY_IDS)
      expect(buddyCruiseSpeed(id)).toBe(
        BUDDY_RANK_TABLE.cruiseSpeed[BUDDY_RANKS[id].move],
      );
    expect(hitomi.cruiseSpeed).toBe(5.6);
  });
  it("速度上限: 加速して巡航に達し、巡航を超えない", () => {
    const s = ground();
    const speeds: number[] = [];
    for (let i = 0; i < 40; i++) {
      stepBuddyGround(s, {
        target: { x: 0, y: 0, z: 40 },
        params: hitomi,
        radius: 0.35,
        blocks: [],
        dt: DT,
      });
      speeds.push(buddyGroundSpeed(s));
    }
    expect(Math.max(...speeds)).toBeLessThanOrEqual(hitomi.cruiseSpeed + 1e-9);
    expect(speeds.at(-1)).toBeCloseTo(hitomi.cruiseSpeed, 6);
    // 加速度の上限（1tickで accel·dt まで）。
    expect(speeds[0]).toBeCloseTo(hitomi.accel * DT, 6);
    for (let i = 1; i < speeds.length; i++)
      expect(speeds[i] - speeds[i - 1]).toBeLessThanOrEqual(
        hitomi.accel * DT + 1e-9,
      );
  });
  it("到着減速: 近づくと減速し、目標を越えず停止半径の内側で止まる", () => {
    const s = ground();
    const target = { x: 0, y: 0, z: 10 };
    const trace: { z: number; v: number }[] = [];
    for (let i = 0; i < 120; i++) {
      stepBuddyGround(s, {
        target,
        params: hitomi,
        radius: 0.35,
        blocks: [],
        dt: DT,
      });
      trace.push({ z: s.z, v: buddyGroundSpeed(s) });
    }
    expect(Math.max(...trace.map((t) => t.z))).toBeLessThanOrEqual(10 + 1e-9);
    expect(10 - s.z).toBeLessThanOrEqual(hitomi.stopRadius + 1e-6);
    expect(buddyGroundSpeed(s)).toBe(0);
    expect(s.moving).toBe(false);
    // 残り距離が巡航の制動距離（v²/2·decel ≒ 1.12）を切ってからは単調に減速する。
    const braking = trace.filter((t) => 10 - t.z < 1.0 && t.v > 0);
    expect(braking.length).toBeGreaterThan(2);
    for (let i = 1; i < braking.length; i++)
      expect(braking[i].v).toBeLessThanOrEqual(braking[i - 1].v + 1e-9);
  });
  it("不感帯: 停止中は不感帯の内側の目標で動かず、外側で動き出す", () => {
    const s = ground();
    for (let i = 0; i < 20; i++)
      stepBuddyGround(s, {
        target: { x: 0, y: 0, z: hitomi.deadZone - 0.05 },
        params: hitomi,
        radius: 0.35,
        blocks: [],
        dt: DT,
      });
    expect(s.z).toBe(0);
    expect(buddyGroundSpeed(s)).toBe(0);
    // 不感帯の内側で目標が揺れても足踏みしない。
    for (let i = 0; i < 20; i++)
      stepBuddyGround(s, {
        target: {
          x: Math.sin(i) * 0.4,
          y: 0,
          z: 0.4 * Math.cos(i * 1.7),
        },
        params: hitomi,
        radius: 0.35,
        blocks: [],
        dt: DT,
      });
    expect([s.x, s.z]).toEqual([0, 0]);
    stepBuddyGround(s, {
      target: { x: 0, y: 0, z: hitomi.deadZone + 0.2 },
      params: hitomi,
      radius: 0.35,
      blocks: [],
      dt: DT,
    });
    expect(s.z).toBeGreaterThan(0);
  });
  it("旋回上限: 1tickの向きの変化は turnRate·dt まで、真後ろの目標へは速度を絞って向き直る", () => {
    const s = ground();
    for (let i = 0; i < 20; i++)
      stepBuddyGround(s, {
        target: { x: 0, y: 0, z: 40 },
        params: hitomi,
        radius: 0.35,
        blocks: [],
        dt: DT,
      });
    const z = s.z;
    let heading = s.heading!;
    const speeds: number[] = [];
    const zs: number[] = [];
    for (let i = 0; i < 10; i++) {
      stepBuddyGround(s, {
        target: { x: 0, y: 0, z: -40 },
        params: hitomi,
        radius: 0.35,
        blocks: [],
        dt: DT,
      });
      const turned = Math.abs(
        Math.atan2(
          Math.sin(s.heading! - heading),
          Math.cos(s.heading! - heading),
        ),
      );
      expect(turned).toBeLessThanOrEqual(hitomi.turnRate * DT + 1e-9);
      heading = s.heading!;
      speeds.push(buddyGroundSpeed(s));
      zs.push(s.z);
    }
    // 向きが大きくずれている間は速度を絞る（小さな弧で向き直る）。
    expect(Math.min(...speeds)).toBeLessThan(hitomi.cruiseSpeed * 0.6);
    // 真後ろへ瞬時に反転しない（最初の数tickは慣性で前へ進み続ける）。
    expect(zs[0]).toBeGreaterThan(z);
    expect(zs[2]).toBeGreaterThan(z);
  });
  it("壁に正面から塞がれると進めず、stuckSeconds で引っかかりと判定する", () => {
    const wall = [{ x: 0, z: 2, w: 20, d: 1, h: 3 }];
    const s = ground();
    let stuckAt = -1;
    for (let i = 0; i < 60 && stuckAt < 0; i++) {
      const r = stepBuddyGround(s, {
        target: { x: 0, y: 0, z: 6 },
        params: hitomi,
        radius: 0.35,
        blocks: wall,
        dt: DT,
      });
      if (r.stuck) stuckAt = (i + 1) * DT;
    }
    expect(s.z).toBeLessThan(2 - 0.5);
    expect(stuckAt).toBeGreaterThanOrEqual(BUDDY_RELOCATE.stuckSeconds);
    expect(stuckAt).toBeLessThan(BUDDY_RELOCATE.stuckSeconds + 1);
  });
  it("画面外判定: 持ち主カメラの前方は画面内、真後ろ・真横の遠方は画面外", () => {
    const owner = { x: 0, z: 0, yaw: 0 }; // 前方は -Z
    expect(buddyOffscreen(owner, { x: 0, z: -15 })).toBe(false);
    expect(buddyOffscreen(owner, { x: 3, z: -1 })).toBe(false);
    expect(buddyOffscreen(owner, { x: 0, z: 15 })).toBe(true);
    expect(buddyOffscreen(owner, { x: 30, z: 3 })).toBe(true);
  });
});

describe("ヒトミの接地追従（tickBuddyCombat）", () => {
  it("兵士の巡航（7）について歩き、1tickで巡航×dtを超えて動かない（吸着・瞬間移動しない）", () => {
    const f = setup();
    let last = { x: f.b.x, z: f.b.z };
    let maxStep = 0;
    let maxGap = 0;
    for (let i = 0; i < 80; i++) {
      f.p.z -= 7 * DT; // 前方（-Z）へ巡航
      tick(f);
      maxStep = Math.max(maxStep, Math.hypot(f.b.x - last.x, f.b.z - last.z));
      maxGap = Math.max(maxGap, Math.hypot(f.b.x - f.p.x, f.b.z - f.p.z));
      last = { x: f.b.x, z: f.b.z };
    }
    expect(f.b.relocatedAt).toBeUndefined();
    expect(maxStep).toBeLessThanOrEqual(hitomi.cruiseSpeed * DT + 1e-6);
    // 遅れも個性: 兵士より遅いので置いていかれる（ただし leash 内なら寄せない）。
    expect(maxGap).toBeGreaterThan(3);
    // 兵士が止まると追いつき、立ち位置の不感帯の中で止まる。
    for (let i = 0; i < 200; i++) tick(f);
    const slot = resolver(f.w)(f.p, f.b)!;
    expect(Math.hypot(f.b.x - slot.x, f.b.z - slot.z)).toBeLessThanOrEqual(
      hitomi.deadZone,
    );
    expect(buddyGroundSpeed(f.b)).toBe(0);
    expect(f.b.visible).toBe(true);
  });
  it("安全弁: 持ち主の瞬間移動（1tickで ownerJump 超）だけで寄せ直す", () => {
    const f = setup();
    for (let i = 0; i < 20; i++) tick(f);
    f.p.x += BUDDY_RELOCATE.ownerJump - 0.5; // 足で追える範囲では寄せない
    tick(f);
    expect(f.b.relocatedAt).toBeUndefined();
    f.p.x += BUDDY_RELOCATE.ownerJump + 6;
    tick(f);
    expect(f.b.relocateReason).toBe("ownerJump");
    const slot = resolver(f.w)(f.p, f.b)!;
    expect([f.b.x, f.b.z]).toEqual([slot.x, slot.z]);
  });
  it("安全弁: leash 超えでも画面内（前方）なら寄せず歩き、画面外（後方）なら寄せる", () => {
    const f = setup();
    tick(f);
    Object.assign(f.b, { x: 0, z: -(BUDDY_RELOCATE.leash + 3) }); // 前方の遠く
    f.b.ownerX = f.p.x;
    f.b.ownerZ = f.p.z;
    for (let i = 0; i < 10; i++) tick(f); // 向き直ってから歩き出す
    expect(f.b.relocatedAt).toBeUndefined();
    expect(buddyGroundSpeed(f.b)).toBeGreaterThan(0);
    expect(f.b.z).toBeGreaterThan(-(BUDDY_RELOCATE.leash + 3));
    Object.assign(f.b, { x: 0, z: BUDDY_RELOCATE.leash + 3 }); // 後方の遠く
    tick(f);
    expect(f.b.relocateReason).toBe("offscreen");
  });
  it("安全弁: 持ち主のダウンからの復帰で寄せ直す", () => {
    const f = setup();
    for (let i = 0; i < 10; i++) tick(f);
    f.p.hp = 0;
    tick(f);
    expect(f.b.visible).toBe(false);
    f.p.hp = 100;
    Object.assign(f.p, { x: 5, z: 5 });
    tick(f);
    expect(f.b.visible).toBe(true);
    expect(f.b.relocateReason).toBe("return");
  });
  it("安全弁: 引っかかり（壁越しの立ち位置へ stuckSeconds 進めない）で寄せ直す", () => {
    const f = setup();
    // 立ち位置との間に壁を置く（このテスト用のブロックを差し込む）。
    const blocks = mapFor(f.w).blocks;
    const wall = { x: 0, z: 30, w: 30, d: 1, h: 4 };
    blocks.push(wall);
    try {
      Object.assign(f.p, { x: 0, z: 34, yaw: 0 });
      f.b.ownerX = f.p.x;
      f.b.ownerZ = f.p.z;
      Object.assign(f.b, { x: 0, y: 0, z: 27 });
      let reason: string | undefined;
      for (let i = 0; i < 80 && !reason; i++) {
        tick(f);
        reason = f.b.relocateReason;
      }
      expect(reason).toBe("stuck");
    } finally {
      blocks.splice(blocks.indexOf(wall), 1);
    }
  });
  it("封じ中はその場で停止し、チャージは溜まり続け、回復後3秒は再封じを受けない", () => {
    const f = setup();
    for (let i = 0; i < 5; i++) tick(f);
    const cycle = f.b.chargeCycleStartedAt;
    expect(sealBuddy(f.state, "p0", 2, f.w.time)).toBe(true);
    const at = { x: f.b.x, z: f.b.z };
    for (let i = 0; i < 60; i++) {
      if (i < 10) f.p.z -= 7 * DT; // 封じ中に兵士が少し離れる
      tick(f);
      if (f.w.time < f.b.sealedUntil!) {
        expect([f.b.x, f.b.z]).toEqual([at.x, at.z]);
        expect(buddyGroundSpeed(f.b)).toBe(0);
      }
    }
    expect(f.b.chargeCycleStartedAt).toBe(cycle);
    // 解除後は歩いて追う（寄せ直さない）。
    expect(Math.hypot(f.b.x - at.x, f.b.z - at.z)).toBeGreaterThan(0);
    expect(f.b.relocatedAt).toBeUndefined();
    expect(sealBuddy(f.state, "p0", 2, f.b.sealedUntil! + 2.9)).toBe(false);
    expect(sealBuddy(f.state, "p0", 2, f.b.sealedUntil! + 3.01)).toBe(true);
  });
});

describe("ヒトミのスキル: 近づいてから発動（決定4）", () => {
  function enemyAt(w: World, x: number, z: number) {
    const e = spawn(w, "hornet", x, z)!;
    Object.assign(e, { x, y: 0, z, hp: 10000 });
    return e;
  }
  it("射程外なら最寄りの敵へ歩いて近づき、射程に入ったtickで発動して弱点露出を付ける", () => {
    const f = setup();
    for (let i = 0; i < 20; i++) tick(f);
    const far = enemyAt(f.w, 30, -20);
    const near = enemyAt(f.w, 0, -14);
    f.b.attackReadyAt = 1e9; // 通常攻撃で敵を倒さない
    const reach = buddySkillReach("hitomi", 3);
    expect(reach).toBeCloseTo(5 * 0.9 * 0.75);
    expect(activateBuddySkill(f.w, f.state, "p0")).toBe(true);
    expect(f.b.skillApproach).toBe(true);
    expect(f.b.skillPending).toBe(false);
    expect(f.b.skillStage).toBe(3);
    const startedAt = f.w.time;
    let last = { x: f.b.x, z: f.b.z };
    let castAt = -1;
    for (let i = 0; i < 200 && castAt < 0; i++) {
      tick(f);
      expect(Math.hypot(f.b.x - last.x, f.b.z - last.z)).toBeLessThanOrEqual(
        hitomi.cruiseSpeed * DT + 1e-6,
      );
      last = { x: f.b.x, z: f.b.z };
      if (f.b.skillPending) castAt = f.w.time;
    }
    expect(castAt).toBeGreaterThan(startedAt);
    expect(f.b.relocatedAt).toBeUndefined();
    // 発動位置は最寄りの敵の射程内。
    const d = Math.hypot(
      f.b.skillOrigin!.x - near.x,
      f.b.skillOrigin!.z - near.z,
    );
    expect(d).toBeLessThanOrEqual(reach + 1e-6);
    // 到達時間: 約11.6単位を巡航5.6で歩く（加速込みで2.5秒以内）。
    expect(castAt - startedAt).toBeLessThan(2.5);
    for (let i = 0; i < 10; i++) tick(f);
    expect(near.weakUntil ?? 0).toBeGreaterThan(f.w.time);
    expect(far.weakUntil ?? 0).toBe(0);
  });
  it("射程内に敵がいれば即発動、敵が1体もいなければその場で発動（空振り）", () => {
    const f = setup();
    for (let i = 0; i < 20; i++) tick(f);
    expect(activateBuddySkill(f.w, f.state, "p0")).toBe(true);
    expect(f.b.skillPending).toBe(true);
    expect(f.b.skillApproach).not.toBe(true);
    expect(f.b.skillOrigin).toEqual({ x: f.b.x, y: f.b.y, z: f.b.z });
    const g = setup();
    for (let i = 0; i < 20; i++) tick(g);
    enemyAt(g.w, g.b.x + 1, g.b.z - 1);
    expect(activateBuddySkill(g.w, g.state, "p0")).toBe(true);
    expect(g.b.skillPending).toBe(true);
  });
  it("接近中に封じられたら停止して発動せず、解除後に接近を再開して発動する", () => {
    const f = setup();
    for (let i = 0; i < 20; i++) tick(f);
    enemyAt(f.w, 0, -16);
    f.b.attackReadyAt = 1e9;
    expect(activateBuddySkill(f.w, f.state, "p0")).toBe(true);
    for (let i = 0; i < 4; i++) tick(f);
    const cycle = f.b.chargeCycleStartedAt;
    expect(sealBuddy(f.state, "p0", 1.5, f.w.time)).toBe(true);
    const at = { x: f.b.x, z: f.b.z };
    while (f.w.time < f.b.sealedUntil! - 1e-9) {
      tick(f);
      expect([f.b.x, f.b.z]).toEqual([at.x, at.z]);
      expect(f.b.skillPending).toBe(false);
      expect(f.b.skillApproach).toBe(true);
    }
    // 押し直しは受け付けない（接近中・封じ中）。
    expect(activateBuddySkill(f.w, f.state, "p0")).toBe(false);
    let cast = false;
    for (let i = 0; i < 200 && !cast; i++) {
      tick(f);
      cast = !!f.b.skillPending;
    }
    expect(cast).toBe(true);
    // 受付で消費した後のチャージ周回は、封じ・接近・発動を通して途切れない。
    expect(f.b.chargeCycleStartedAt).toBe(cycle);
  });
  it("接近中に持ち主がダウンしたら取り消す", () => {
    const f = setup();
    for (let i = 0; i < 20; i++) tick(f);
    enemyAt(f.w, 0, -16);
    activateBuddySkill(f.w, f.state, "p0");
    tick(f);
    f.p.hp = 0;
    tick(f);
    expect(f.b.skillApproach).toBe(false);
    expect(f.b.skillPending).toBe(false);
  });
});

describe("他6体は従来どおり（直接代入）", () => {
  const others = BUDDY_IDS.filter((id) => id !== "hitomi");
  it.each(others)(
    "%s: 毎tick立ち位置へ代入され、接地移動の状態を持たない",
    (id) => {
      const f = setup(id);
      for (let i = 0; i < 60; i++) {
        f.p.z -= 7 * DT;
        if (i === 30) f.p.x += 10; // 瞬間移動でも従来どおり
        // 従来の結果: previous は表示中の現在地。
        const expected = buddyFollowTarget(
          { x: f.p.x, y: f.p.y ?? 0, z: f.p.z, yaw: f.p.yaw },
          BUDDY_BODY_RADIUS[id],
          mapFor(f.w).blocks,
          f.b.visible ? { x: f.b.x, y: f.b.y, z: f.b.z } : undefined,
        );
        tick(f);
        expect(f.b.visible).toBe(expected !== null);
        if (expected)
          expect([f.b.x, f.b.y, f.b.z]).toEqual([
            expected.x,
            expected.y,
            expected.z,
          ]);
      }
      for (const key of [
        "vx",
        "vz",
        "heading",
        "moving",
        "stuckFor",
        "ownerX",
        "relocatedAt",
        "skillApproach",
      ] as const)
        expect(f.b[key]).toBeUndefined();
    },
  );
  it.each(others)("%s: スキルは接近せず押した場所で発動（従来）", (id) => {
    const f = setup(id);
    f.p.hp = 50; // ヨスガは満タンでは発動しない
    tick(f);
    const e = spawn(f.w, "hornet", 0, -20)!;
    Object.assign(e, { x: 0, y: 0, z: -20, hp: 10000 });
    expect(activateBuddySkill(f.w, f.state, "p0")).toBe(true);
    expect(f.b.skillPending).toBe(true);
    expect(f.b.skillApproach).toBeUndefined();
  });
  it("表示 GLB 半径と権威側の衝突半径が一致する", () => {
    for (const id of BUDDY_IDS)
      expect(BUDDY_BODY_RADIUS[id]).toBe(BUDDY_ASSETS[id].radius);
  });
});

describe("Follow の再生倍率（二層の速度）", () => {
  it("実測記録とコード上の宣言値が一致し、ヒトミは歩幅なし（約0）として暫定基準を使う", () => {
    const record = JSON.parse(
      readFileSync(
        "docs/evidence/buddy-ground-hitomi-20261205/hitomi-follow-ground-speed.json",
        "utf8",
      ),
    );
    expect(BUDDY_FOLLOW_GAIT.hitomi!.measuredGroundSpeed).toBeCloseTo(
      record.groundSpeed,
      5,
    );
    expect(BUDDY_FOLLOW_GAIT.hitomi!.height).toBeCloseTo(record.height, 4);
    expect(Math.abs(record.groundSpeed / record.height)).toBeLessThan(
      BUDDY_FOLLOW_RATE.usableGroundSpeedH,
    );
    expect(buddyFollowReferenceSpeed("hitomi")).toBe(
      buddyCruiseSpeed("hitomi"),
    );
  });
  it("測定スクリプトを凍結GLBへ再実行しても同じ結論（地面速度≒0・体高0.698）", () => {
    const r = measureGroundSpeed(
      readFileSync("public/assets/buddy/hitomi.glb"),
      "Follow",
      30,
    );
    expect(r.height).toBeCloseTo(0.698, 2);
    expect(Math.abs(r.groundSpeed)).toBeLessThan(0.02);
    expect(r.cyclePeriod).toBeCloseTo(1, 5);
  });
  it("倍率 = 実移動速度 ÷ 基準、下限0.6・上限1.5でクランプ、他個体は等倍", () => {
    expect(buddyFollowTimeScale("hitomi", 5.6)).toBeCloseTo(1);
    expect(buddyFollowTimeScale("hitomi", 4.2)).toBeCloseTo(0.75);
    expect(buddyFollowTimeScale("hitomi", 1)).toBe(BUDDY_FOLLOW_RATE.min);
    expect(buddyFollowRawRate("hitomi", 1)).toBeCloseTo(1 / 5.6);
    expect(buddyFollowTimeScale("hitomi", 50)).toBe(BUDDY_FOLLOW_RATE.max);
    for (const id of BUDDY_IDS.filter((id) => id !== "hitomi"))
      expect(buddyFollowTimeScale(id, 5)).toBe(1);
  });
  it("表示: 権威側の速度で Idle/Follow を切り替え、Follow の再生倍率を連動させる", async () => {
    const scene = new T.Group();
    scene.add(new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()));
    const gltf = {
      scene,
      animations: ["Idle", "Follow", "Display"].map(
        (name) => new T.AnimationClip(name, 1, []),
      ),
    } as unknown as GLTF;
    const v = new BuddyVisuals(
      new T.Scene(),
      vi.fn(async () => gltf),
      () => false,
    );
    const f = setup();
    f.b.lastAttackAt = -10;
    const appearances = [{ key: "p0", owner: "p0", kind: "hitomi" as const }];
    v.update(f.w, appearances, DT, new Map());
    await new Promise<void>((r) => queueMicrotask(r));
    for (let i = 0; i < 30; i++) {
      f.p.z -= 7 * DT;
      tick(f);
      v.update(f.w, appearances, DT, new Map());
    }
    const e = v.entries.get("p0")!;
    expect(e.motion).toBe("Follow");
    const speed = buddyGroundSpeed(f.b);
    expect(e.speed).toBeCloseTo(speed);
    expect(e.actions!.get("Follow")!.getEffectiveTimeScale()).toBeCloseTo(
      buddyFollowTimeScale("hitomi", speed),
    );
    // 表示位置は権威位置から通信補正の範囲（1tickの移動量程度）しか遅れない。
    expect(
      Math.hypot(e.position!.x - f.b.x, e.position!.z - f.b.z),
    ).toBeLessThan(hitomi.cruiseSpeed * DT * 1.5);
    for (let i = 0; i < 200; i++) {
      tick(f);
      v.update(f.w, appearances, DT, new Map());
    }
    expect(e.motion).toBe("Idle");
    v.dispose();
  });
});
