import type { Block } from "./defs";
import type { BuddyId } from "./buddy-progression";
import { buddyCruiseSpeed } from "./buddy-roster";
import { buddyPathClear, type BuddyPoint } from "./buddy-follow";
import { supportHeight } from "./terrain";

/**
 * バディの接地移動（2026-12-05 試作・ヒトミ先行）。
 *
 * 従来（直接代入）: 権威側が毎tick、兵士まわりの立ち位置へ座標を代入する。
 * 接地移動: 立ち位置（またはスキル接近中は敵）を「目標」として、個体別の
 * 巡航速度・加減速・旋回上限で自分の足で歩いて向かう。
 *
 * 有効化は BUDDY_GROUND_MOVEMENT で個体ごとに切り替える。試作ではヒトミのみ。
 * 他の個体（浮遊個体を含む）は従来の直接代入のまま一切変えない。
 */
export const BUDDY_GROUND_MOVEMENT: Record<BuddyId, boolean> = {
  tatara: false,
  yosuga: false,
  tobari: false,
  oriha: false,
  hitomi: true,
  shizuku: false,
  tsugiho: false,
};
export function buddyUsesGroundMovement(id: BuddyId) {
  return BUDDY_GROUND_MOVEMENT[id] === true;
}

export interface BuddyLocomotionParams {
  /** 巡航速度（ワールド単位/s）。性能表の「移」軸から buddy-roster で換算する。 */
  cruiseSpeed: number;
  /** 加速度・減速度（単位/s²）。到着減速は decel から求める。 */
  accel: number;
  decel: number;
  /** 旋回上限（rad/s）。向きと進行方向が90°以上ずれる間は速度0まで絞って向き直る。 */
  turnRate: number;
  /** 停止中、目標がこの半径の内側なら動き出さない（不感帯。足踏み・微振動の防止）。 */
  deadZone: number;
  /** 移動中、目標にこの距離まで近づいたら止まる（不感帯より内側。履歴で行き来しない）。 */
  stopRadius: number;
}

/**
 * 個体の移動パラメータ。巡航速度だけは「移」軸の換算表（1か所）から引き、
 * 加減速・旋回・不感帯は個体の体格・性格の値としてここに置く。
 * 接地移動を有効化していない個体はここを読まない（従来の直接代入）。
 */
const BUDDY_LOCOMOTION_SHAPE: Partial<
  Record<BuddyId, Omit<BuddyLocomotionParams, "cruiseSpeed">>
> = {
  // ヒトミ（体高0.698）: 小柄で機敏。巡航まで約0.4秒、巡航から約0.35秒で止まる。
  hitomi: {
    accel: 12,
    decel: 14,
    turnRate: (540 * Math.PI) / 180,
    deadZone: 0.9,
    stopRadius: 0.25,
  },
};
const DEFAULT_SHAPE: Omit<BuddyLocomotionParams, "cruiseSpeed"> = {
  accel: 10,
  decel: 12,
  turnRate: (360 * Math.PI) / 180,
  deadZone: 1,
  stopRadius: 0.3,
};
export function buddyLocomotion(id: BuddyId): BuddyLocomotionParams {
  return {
    cruiseSpeed: buddyCruiseSpeed(id),
    ...(BUDDY_LOCOMOTION_SHAPE[id] ?? DEFAULT_SHAPE),
  };
}

/**
 * 安全弁（寄せ直し）。画面内での瞬間移動はしない。寄せ直すのは次の場合だけ:
 * - "return": 持ち主のダウン/切断からの復帰、または初回配置（バディが非表示だった）。
 * - "ownerJump": 持ち主が1tickで ownerJump 単位以上動いた（ワープ・復帰地点への移動等、足では追えない）。
 * - "offscreen": 持ち主から leash 単位以上離れ、かつ持ち主カメラの視野外（offscreenAngle より外）。
 * - "stuck": 動きたいのに stuckSeconds 秒間ほとんど進めない（壁・段差への引っかかり）。
 *   スキル接近中の引っかかりは寄せ直さず、その場で発動する（buddy-combat 側）。
 */
export const BUDDY_RELOCATE = {
  ownerJump: 4,
  leash: 12,
  /** カメラ前方からの角度（度）。通常カメラの水平半画角（約50°）より十分広く取る。 */
  offscreenAngle: 80,
  stuckSeconds: 1.5,
  /** 期待移動量に対する実移動量の比がこれ未満のtickを「進めていない」とみなす。 */
  stuckRatio: 0.2,
} as const;
export type BuddyRelocateReason =
  "return" | "ownerJump" | "offscreen" | "stuck";

/** 接地移動の状態（権威側のエントリに載せる。旧snapshotでは未定義）。 */
export interface BuddyGroundState extends BuddyPoint {
  /** 速度（単位/s）。表示側の Idle/Follow 切替と再生倍率に使う。 */
  vx?: number;
  vz?: number;
  /** 進行方向（atan2(dx, dz)）。 */
  heading?: number;
  /** 移動中フラグ（不感帯の履歴）。 */
  moving?: boolean;
  /** 引っかかりの累積秒。 */
  stuckFor?: number;
}

export function buddyGroundSpeed(state: Pick<BuddyGroundState, "vx" | "vz">) {
  const s = Math.hypot(state.vx ?? 0, state.vz ?? 0);
  return Number.isFinite(s) ? s : 0;
}
export function stopBuddyGround(state: BuddyGroundState) {
  state.vx = 0;
  state.vz = 0;
  state.moving = false;
  state.stuckFor = 0;
}

/**
 * 持ち主カメラ（aimCamera と同じ肩越し後方5.2）から見て視野外か。
 * 壁の遮蔽は見ない（保守的: 遮蔽されていても視野内なら画面内扱い）。
 */
export function buddyOffscreen(
  owner: { x: number; z: number; yaw: number },
  buddy: { x: number; z: number },
) {
  const fx = Math.sin(owner.yaw),
    fz = -Math.cos(owner.yaw);
  const camX = owner.x - fx * 5.2 + Math.cos(owner.yaw) * 0.8,
    camZ = owner.z - fz * 5.2 + Math.sin(owner.yaw) * 0.8;
  const dx = buddy.x - camX,
    dz = buddy.z - camZ;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return false;
  const cos = (dx * fx + dz * fz) / len;
  return cos < Math.cos((BUDDY_RELOCATE.offscreenAngle * Math.PI) / 180);
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface BuddyGroundStepOptions {
  /** 目標（立ち位置・接近先）。null は目標なし（その場で減速して止まる）。 */
  target: BuddyPoint | null;
  params: BuddyLocomotionParams;
  /** 足元の衝突半径（素材の全周半径）。 */
  radius: number;
  blocks: Block[];
  dt: number;
  /** 接近中は不感帯・到着減速を使わず、巡航のまま目標へ寄る。 */
  approach?: boolean;
}
export interface BuddyGroundStepResult {
  /** 動きたかったか（目標が不感帯の外）。 */
  wanted: boolean;
  /** このtickの実移動距離。 */
  moved: number;
  /** 引っかかり判定が stuckSeconds を超えた。 */
  stuck: boolean;
}

/**
 * 1tick分の接地移動。座標・速度・向きを state に書き戻す。
 * 衝突は buddyPathClear（従来の追従と同じ壁・足場判定）で確かめ、塞がれたら
 * 軸ごとに滑らせ、それも不可なら止まる。
 */
export function stepBuddyGround(
  state: BuddyGroundState,
  options: BuddyGroundStepOptions,
): BuddyGroundStepResult {
  const { target, params, radius, blocks, approach } = options;
  const dt = Number.isFinite(options.dt) ? Math.max(0, options.dt) : 0;
  let speed = buddyGroundSpeed(state);
  let want = 0,
    desired = Number.isFinite(state.heading)
      ? state.heading!
      : speed > 1e-6
        ? Math.atan2(state.vx!, state.vz!)
        : 0,
    dist = 0;
  if (target) {
    const dx = target.x - state.x,
      dz = target.z - state.z;
    dist = Math.hypot(dx, dz);
    if (dist > 1e-6) desired = Math.atan2(dx, dz);
    if (approach) {
      want = params.cruiseSpeed;
      state.moving = dist > 1e-3;
    } else if (!state.moving) {
      // 停止中: 不感帯の中では動かない。
      if (dist > params.deadZone) state.moving = true;
    } else if (dist <= params.stopRadius) {
      // 停止半径に入ったら止まる（残りの速度は減速度で落とす）。止まった後は
      // 不感帯の外へ目標が出るまで動き直さない（小さな動き直し・足踏みの防止）。
      state.moving = false;
    }
    if (state.moving && !approach)
      // 到着減速: 止まりたい地点までの残りで減速しきれる速さ（v² = 2·decel·残り）。
      want = Math.min(
        params.cruiseSpeed,
        Math.sqrt(2 * params.decel * Math.max(0, dist - params.stopRadius)),
      );
  } else state.moving = false;
  // 初回（向き未定）は目標の方へ向いた状態から始める。
  if (!Number.isFinite(state.heading)) state.heading = desired;
  // 旋回上限。大きくずれている間は速度を絞り、横滑りせず向き直る。
  const diff = wrap(desired - state.heading!);
  const turn = params.turnRate * dt;
  state.heading = wrap(state.heading! + Math.max(-turn, Math.min(turn, diff)));
  const align = Math.max(0, Math.cos(wrap(desired - state.heading)));
  want *= align;
  speed +=
    want > speed
      ? Math.min(want - speed, params.accel * dt)
      : -Math.min(speed - want, params.decel * dt);
  speed = Math.max(0, speed);
  let step = speed * dt;
  // 目標を越えない（接近中も越えない）。
  if (target && step > dist) {
    step = dist;
  }
  const from = { x: state.x, y: state.y, z: state.z };
  let moved = 0;
  if (step > 1e-6) {
    const sx = Math.sin(state.heading) * step,
      sz = Math.cos(state.heading) * step;
    for (const [mx, mz] of [
      [sx, sz],
      [sx, 0],
      [0, sz],
    ]) {
      if (Math.abs(mx) + Math.abs(mz) < 1e-6) continue;
      const x = from.x + mx,
        z = from.z + mz;
      const y = supportHeight(x, z, blocks, from.y + 0.05);
      const next = { x, y, z };
      if (!buddyPathClear(from, next, radius, blocks)) continue;
      Object.assign(state, next);
      moved = Math.hypot(mx, mz);
      break;
    }
  }
  // 速度は実移動から求める（表示の再生倍率が実移動と一致するように。塞がれたら0）。
  state.vx = dt > 0 ? (state.x - from.x) / dt : 0;
  state.vz = dt > 0 ? (state.z - from.z) / dt : 0;
  const wanted = !!target && (approach ? dist > 1e-3 : dist > params.deadZone);
  const expected = Math.max(want, speed) * dt;
  if (wanted && want > 0.5 && moved < expected * BUDDY_RELOCATE.stuckRatio)
    state.stuckFor = (state.stuckFor ?? 0) + dt;
  else state.stuckFor = 0;
  return {
    wanted,
    moved,
    stuck: (state.stuckFor ?? 0) >= BUDDY_RELOCATE.stuckSeconds,
  };
}
