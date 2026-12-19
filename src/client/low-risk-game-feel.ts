import type { OptionalGameFeelLevel } from "./environment-preferences";

export interface HpTrailState {
  hp: number;
  max: number;
  trail: number;
  at: number;
  damageAt: number;
  key: string;
}

/** A HUD node is replaced frequently; only this plain state survives rewrites. */
export function advanceHpTrail(
  previous: HpTrailState | undefined,
  hp: number,
  max: number,
  at: number,
  key: string,
  level: OptionalGameFeelLevel,
): HpTrailState {
  const safeMax = Math.max(1, max);
  const safeHp = Math.max(0, Math.min(safeMax, hp));
  if (
    !previous ||
    previous.key !== key ||
    previous.max !== safeMax ||
    safeHp <= 0 ||
    safeHp > previous.hp ||
    level === "off" ||
    at < previous.at
  )
    return { hp: safeHp, max: safeMax, trail: safeHp, at, damageAt: at, key };
  const delay = level === "subtle" ? 0.12 : level === "strong" ? 0.3 : 0.2;
  const speed = level === "subtle" ? 3 : level === "strong" ? 1.5 : 2;
  const damageAt =
    safeHp < previous.hp && previous.trail <= previous.hp
      ? at
      : previous.damageAt;
  const elapsed = Math.max(0, (at - previous.at) / 1000);
  const postDelay = Math.max(0, at - damageAt - delay * 1000);
  const trail = Math.max(
    safeHp,
    previous.trail - safeMax * speed * Math.min(elapsed, postDelay / 1000),
  );
  return { hp: safeHp, max: safeMax, trail, at, damageAt, key };
}

/** The body remains visible throughout the cycle. */
export function invincibleOpacity(
  at: number,
  invincible: boolean,
  level: OptionalGameFeelLevel,
  reduced = false,
): number {
  if (!invincible || level === "off" || reduced) return 1;
  const period = level === "subtle" ? 240 : level === "strong" ? 140 : 190;
  const dim = level === "subtle" ? 0.82 : level === "strong" ? 0.62 : 0.72;
  return Math.floor(at / period) % 2 === 0 ? 1 : dim;
}

export interface HitStopState {
  until: number;
  next: number;
}
export const emptyHitStop = (): HitStopState => ({ until: 0, next: 0 });

export const isHitStopEvent = (type: string) => type === "kill";

/** Wall clock controls this local presentation pause; simulation dt is untouched. */
export function triggerHitStop(
  state: HitStopState,
  at: number,
  level: OptionalGameFeelLevel,
  reduced: boolean,
): HitStopState {
  if (level === "off" || reduced || at < state.next) return state;
  const duration = level === "subtle" ? 35 : level === "strong" ? 85 : 60;
  return { until: at + duration, next: at + 260 };
}

export function hitStopTimeScale(
  state: HitStopState,
  at: number,
  level: OptionalGameFeelLevel,
  reduced: boolean,
): number {
  return level !== "off" && !reduced && at < state.until ? 0 : 1;
}
