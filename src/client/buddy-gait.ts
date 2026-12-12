import type { BuddyKind } from "./buddy-assets";
import { buddyCruiseSpeed } from "../shared/buddy-roster";
import { buddyUsesGroundMovement } from "../shared/buddy-locomotion";

/**
 * 接地移動の個体の Follow 再生倍率（2026-12-05 試作・ヒトミ先行）。
 * 二層の速度: 巡航速度は権威側（「移」軸）、再生倍率 = 実移動速度 ÷ クリップの宣言地面速度。
 *
 * 宣言地面速度は凍結GLBの Follow から scripts/measure-buddy-ground-speed.mjs で実測する
 * （接地部が接地中に後ろへ流れる速さ）。実測記録:
 * docs/evidence/buddy-ground-hitomi-20261205/hitomi-follow-ground-speed.json
 *
 * ヒトミの Follow は接地部が地面に貼り付いたまま体を揺らす「その場」クリップで歩幅が無く、
 * 実測地面速度は約0（|v| = 0.0012 単位/s = 0.0017 H/s）。この値で割ると巡航時の倍率が
 * 数千倍になり使えないため、実測が usableGroundSpeedH 未満の個体は暫定基準
 * （巡航速度で等倍）で連動させる。歩幅のある移動クリップが入れば実測値へ切り替わる。
 */
export const BUDDY_FOLLOW_RATE = {
  /**
   * 下限: 到着減速で遅くなっても揺れが止まって見えない（0.15単位/s未満は Idle）。
   * 上限: 揺れのクリップを1.5倍より速く回すと痙攣して見える。巡航は等倍なので通常は届かない。
   */
  min: 0.6,
  max: 1.5,
  /** これ未満の実測地面速度（体高あたり/s）は「歩幅なし」とみなす。 */
  usableGroundSpeedH: 0.05,
} as const;

export interface BuddyFollowGait {
  /** 実測地面速度（ワールド単位/s。符号は前方+Z基準、後ろへ流れる向きが正）。 */
  measuredGroundSpeed: number;
  /** 体高（ワールド単位）。 */
  height: number;
}
/** 実測値（記録JSONと一致することを tests/buddy-ground-movement.test.ts で確かめる）。 */
export const BUDDY_FOLLOW_GAIT: Partial<Record<BuddyKind, BuddyFollowGait>> = {
  hitomi: { measuredGroundSpeed: -0.00119, height: 0.6958 },
};

/** 再生倍率の基準（宣言地面速度）。実測が使えない個体は巡航速度（暫定）。 */
export function buddyFollowReferenceSpeed(kind: BuddyKind) {
  const gait = BUDDY_FOLLOW_GAIT[kind];
  if (
    gait &&
    gait.measuredGroundSpeed / gait.height >=
      BUDDY_FOLLOW_RATE.usableGroundSpeedH
  )
    return gait.measuredGroundSpeed;
  return buddyCruiseSpeed(kind);
}
/** クランプ前の倍率（報告用の実測値）。 */
export function buddyFollowRawRate(kind: BuddyKind, speed: number) {
  const reference = buddyFollowReferenceSpeed(kind);
  return Number.isFinite(speed) && reference > 0 ? speed / reference : 1;
}
/** Follow の再生倍率。接地移動を有効化していない個体は従来どおり等倍。 */
export function buddyFollowTimeScale(kind: BuddyKind, speed: number) {
  if (!buddyUsesGroundMovement(kind)) return 1;
  const raw = buddyFollowRawRate(kind, speed);
  return Math.max(BUDDY_FOLLOW_RATE.min, Math.min(BUDDY_FOLLOW_RATE.max, raw));
}
