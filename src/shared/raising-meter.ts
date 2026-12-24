// 段階0: 戦い方の記録だけ。戦闘・報酬・進行の保存には影響しない。
// 記録は World の外（WeakMap）に持つ。World に項目を足すと同値性の試験と
// 中断保存に混ざるため。startRaisingMeter を呼ばない限り、全関数が何もしない。
import type { Enemy, Input, Player, World } from "./game";

export const RAISING_UNIT = 180;
/** 最後の自分の行動から、この秒数までを交戦中とみなす（仮の値）。 */
export const RAISING_ACTION_WINDOW = 10;

export interface RaisingWeaponStats {
  shots: number;
  movingShots: number;
  dodgingShots: number;
  hits: number;
  hitDistance: number;
}
export interface RaisingMeter {
  owner: string;
  resumed: boolean;
  engagedSec: number;
  hits: number;
  assists: number;
  weapons: Record<string, RaisingWeaponStats>;
}
interface MeterState extends RaisingMeter {
  lastTime: number;
  actionAt: number;
  /** 1発で同じ敵を何度も数えないための、直前の弾と当たった敵。 */
  hitSource: string;
  hitTargets: Set<number>;
}

const meters = new WeakMap<World, MeterState>();

export function startRaisingMeter(w: World, owner: string, resumed = false) {
  meters.set(w, {
    owner,
    resumed,
    engagedSec: 0,
    hits: 0,
    assists: 0,
    weapons: {},
    lastTime: w.time,
    actionAt: -Infinity,
    hitSource: "",
    hitTargets: new Set(),
  });
}

const weaponStats = (m: MeterState, family: string) =>
  (m.weapons[family] ??= {
    shots: 0,
    movingShots: 0,
    dodgingShots: 0,
    hits: 0,
    hitDistance: 0,
  });

/** 引き金1回。散弾も三方向も1回と数える。 */
export function raisingShot(w: World, p: Player, i: Input, family: string) {
  const m = meters.get(w);
  if (!m || m.owner !== p.id) return;
  const s = weaponStats(m, family);
  s.shots++;
  if (Math.hypot(i.mx, i.mz) > 0.1) s.movingShots++;
  if (p.evade > 0) s.dodgingShots++;
  m.hitSource = "";
}

/** 自分の弾が敵に当たった。projectile は爆風の時だけ、その弾の番号。 */
export function raisingHit(
  w: World,
  owner: string,
  e: Enemy,
  family: string,
  projectile?: number,
) {
  const m = meters.get(w);
  if (!m || m.owner !== owner || e.hp <= 0) return;
  const p = w.players.find((a) => a.id === owner);
  if (!p) return;
  const source = projectile === undefined ? "direct" : `blast:${projectile}`;
  if (m.hitSource !== source) {
    m.hitSource = source;
    m.hitTargets.clear();
  }
  m.actionAt = w.time;
  if (m.hitTargets.has(e.id)) return;
  m.hitTargets.add(e.id);
  const s = weaponStats(m, family);
  s.hits++;
  s.hitDistance += Math.hypot(e.x - p.x, e.z - p.z);
  m.hits++;
}

/** 味方の回復・蘇生。 */
export function raisingAssist(w: World, owner: string) {
  const m = meters.get(w);
  if (!m || m.owner !== owner) return;
  m.assists++;
  m.actionAt = w.time;
}

/** step の直後に呼ぶ。戦闘の時計が進んだ分だけを足す。 */
export function raisingTick(w: World) {
  const m = meters.get(w);
  if (!m) return;
  const elapsed = Math.min(0.1, Math.max(0, w.time - m.lastTime));
  m.lastTime = w.time;
  const p = w.players.find((a) => a.id === m.owner);
  if (
    p &&
    p.connected &&
    p.hp > 0 &&
    w.time - m.actionAt <= RAISING_ACTION_WINDOW
  )
    m.engagedSec += elapsed;
}

/** 記録を取り出して終える。2回目以降は undefined なので、二重に記録されない。 */
export function finishRaisingMeter(w: World): RaisingMeter | undefined {
  const m = meters.get(w);
  if (!m) return undefined;
  meters.delete(w);
  const { owner, resumed, engagedSec, hits, assists, weapons } = m;
  return { owner, resumed, engagedSec, hits, assists, weapons };
}

/** この出撃で進む秒数。180秒で1戦。勝ち扱いは進撃の勝利だけ。 */
export function raisingGain(
  meter: Pick<RaisingMeter, "engagedSec" | "hits">,
  campaignWin: boolean,
) {
  if (meter.hits === 0) return 0;
  return campaignWin
    ? RAISING_UNIT
    : Math.min(RAISING_UNIT, Math.max(0, meter.engagedSec));
}
