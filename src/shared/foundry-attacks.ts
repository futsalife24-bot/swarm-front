import {
  anomalyTestBeginSkill,
  anomalyTestCompleteSkill,
  anomalyTestDesiredSkill,
} from "./anomaly-test-ai";
import { enemyStatSize } from "./enemy-size";
import {
  FOUNDRY_ATTACKS,
  FOUNDRY_TARGET_HEIGHT,
  foundryBarrageOffset,
  foundryLeapHeight,
} from "./foundry-defs";
import { foundrySafePoint } from "./foundry-navigation";
import {
  event,
  eye,
  hurtPlayer,
  visible,
  type Enemy,
  type Player,
  type World,
} from "./game";
import { mapFor } from "./stages";
import { groundHeight } from "./terrain";

type Position = { x: number; y: number; z: number };
type AttackStart = { started: number; yaw: number };
type Leap = AttackStart & {
  kind: "foundry-leap";
  phase: "windup" | "flight" | "recovery";
  from: Position;
  to: Position;
};
type Barrage = AttackStart & {
  kind: "foundry-barrage";
  phase: "windup" | "firing";
  pitch: number;
  fired: number;
};

export interface FoundryAttackState {
  leapReadyAt: number;
  barrageReadyAt: number;
  attack?: Leap | Barrage;
}

const { leap, barrage, phaseThreeCooldownFactor } = FOUNDRY_ATTACKS;
const tickEpsilon = 1e-8;

function groundPoint(w: World, point: { x: number; z: number }): Position {
  const map = mapFor(w);
  const { x, z } = foundrySafePoint(map, point);
  return { x, y: groundHeight(x, z, map.blocks), z };
}

function facing(e: Enemy, point: { x: number; z: number }, fallback = 0) {
  return point.x === e.x && point.z === e.z
    ? fallback
    : Math.atan2(point.x - e.x, point.z - e.z);
}

export function releaseFoundryGroundHit(
  w: World,
  e: Enemy,
  { x, z }: { x: number; z: number },
  radius: number,
  damage: number,
  living: Player[],
) {
  const blocks = mapFor(w).blocks;
  event(w, {
    type: "burst",
    x,
    z,
    y: groundHeight(x, z, blocks) + 0.1,
    radius,
  });
  for (const p of living)
    if (Math.hypot(p.x - x, p.z - z) < radius && visible(e, p, blocks))
      hurtPlayer(w, p, damage, true);
}

function completeAttack(
  w: World,
  e: Enemy,
  state: FoundryAttackState,
  attack: Leap | Barrage,
) {
  delete state.attack;
  if (w.anomalyTest) anomalyTestCompleteSkill(w, e, attack.kind);
}

function stepLeap(
  w: World,
  e: Enemy,
  state: FoundryAttackState,
  attack: Leap,
  damage: number,
  living: Player[],
) {
  const age = w.time - attack.started;
  if (age + tickEpsilon < leap.wind) return;
  if (age + tickEpsilon < leap.impact) {
    attack.phase = "flight";
    const progress = Math.max(0, age - leap.wind) / (leap.impact - leap.wind);
    const dx = attack.to.x - attack.from.x;
    const dz = attack.to.z - attack.from.z;
    e.x = attack.from.x + dx * progress;
    e.z = attack.from.z + dz * progress;
    e.y =
      attack.from.y +
      (attack.to.y - attack.from.y) * progress +
      foundryLeapHeight(Math.hypot(dx, dz), progress);
    return;
  }
  if (attack.phase !== "recovery") {
    attack.phase = "recovery";
    Object.assign(e, attack.to);
    releaseFoundryGroundHit(w, e, attack.to, leap.radius, damage, living);
    e.cool = leap.sharedCooldown;
  }
  if (age + tickEpsilon >= leap.duration) completeAttack(w, e, state, attack);
}

function stepBarrage(
  w: World,
  e: Enemy,
  target: Player,
  state: FoundryAttackState,
  attack: Barrage,
) {
  const age = w.time - attack.started;
  if (attack.phase === "windup") {
    attack.yaw = facing(e, target, attack.yaw);
    if (age + tickEpsilon < barrage.wind) return;
    attack.phase = "firing";
    attack.pitch = Math.atan2(
      (target.y ?? 0) + FOUNDRY_TARGET_HEIGHT - eye(e),
      Math.hypot(target.x - e.x, target.z - e.z),
    );
  }
  const due = Math.min(
    barrage.shots,
    Math.floor((age - barrage.wind) / barrage.shotInterval + tickEpsilon),
  );
  for (; attack.fired < due; attack.fired++) {
    const yaw = attack.yaw + foundryBarrageOffset(attack.fired);
    const horizontal = barrage.speed * Math.cos(attack.pitch);
    w.projectiles.push({
      id: ++w.serial,
      x: e.x,
      y: eye(e),
      z: e.z,
      dx: horizontal * Math.sin(yaw),
      dy: barrage.speed * Math.sin(attack.pitch),
      dz: horizontal * Math.cos(yaw),
      life: 4,
      owner: "enemy",
      style: "barrage",
      damage: barrage.damage,
      rocket: false,
    });
  }
  if (attack.fired === barrage.shots) {
    e.cool = barrage.sharedCooldown;
    completeAttack(w, e, state, attack);
  }
}

/** Returns true when an attack owns this tick's movement. */
export function stepFoundryAttack(
  w: World,
  e: Enemy,
  target: Player,
  distance: number,
  damage: number,
  living: Player[],
) {
  const state = e.foundry;
  const attack = state?.attack;
  if (state && attack) {
    if (attack.kind === "foundry-leap")
      stepLeap(w, e, state, attack, damage, living);
    else stepBarrage(w, e, target, state, attack);
    return true;
  }
  if (e.cool > 0 || e.wind > 0) return false;
  const wanted = w.anomalyTest ? anomalyTestDesiredSkill(w, e) : undefined;
  const cooldownFactor =
    enemyStatSize(e) * (e.phase === 3 ? phaseThreeCooldownFactor : 1);
  if (
    w.time >= (state?.barrageReadyAt ?? 0) &&
    (wanted ? wanted === "foundry-barrage" : distance <= barrage.range) &&
    visible(e, target, mapFor(w).blocks)
  ) {
    e.foundry = {
      leapReadyAt: state?.leapReadyAt ?? 0,
      barrageReadyAt: w.time + barrage.cooldown * cooldownFactor,
      attack: {
        kind: "foundry-barrage",
        started: w.time,
        yaw: facing(e, target),
        phase: "windup",
        pitch: 0,
        fired: 0,
      },
    };
  } else if (
    w.time >= (state?.leapReadyAt ?? 0) &&
    (wanted
      ? wanted === "foundry-leap"
      : distance >= leap.minRange && distance <= leap.range)
  ) {
    const to = groundPoint(w, target);
    e.foundry = {
      leapReadyAt: w.time + leap.cooldown * cooldownFactor,
      barrageReadyAt: state?.barrageReadyAt ?? 0,
      attack: {
        kind: "foundry-leap",
        started: w.time,
        yaw: facing(e, to),
        phase: "windup",
        from: { x: e.x, y: e.y, z: e.z },
        to,
      },
    };
  } else return false;
  if (wanted) anomalyTestBeginSkill(w, e, wanted);
  return true;
}

export function cancelFoundryAttack(w: World, e: Enemy) {
  const attack = e.foundry?.attack;
  if (attack?.kind === "foundry-leap" && attack.phase === "flight")
    Object.assign(e, groundPoint(w, e));
  delete e.foundry;
}
