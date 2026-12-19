import type { BuddyKind } from "./buddy-assets";
import type { GameFeelLevel } from "./environment-preferences";
import { gameFeelMotionScale } from "./game-feel-settings";
import {
  BUDDY_COMBAT,
  buddyChargeState,
  buddySkillNumbers,
} from "../shared/buddy-combat";

/** 表示専用。旧snapshotでは未定義のまま通常姿勢へ戻す。 */
export interface BuddySkillMotionState {
  /** 自動チャージの周回開始（world time）。 */
  chargeCycleStartedAt?: number;
  skillStartedAt?: number;
  skillImpactAt?: number;
  /** 発動時に解放した段階（1〜3）。 */
  skillStage?: number;
  /** ツギホの巨大化の終わり（権威側で displayUntil と同時に決まる）。 */
  giantUntil?: number;
}
export interface BuddySkillPose {
  casting: boolean;
  charging: boolean;
  clipProgress: number;
  jump: number;
  scaleY: number;
  scaleXZ: number;
  /** 足元を基点にした全体の拡大（ツギホの巨大化）。通常は1。 */
  giant: number;
}
/** 巨大化の戻り（縮小）にかける秒。 */
export const BUDDY_GIANT_SHRINK = 0.25;
export const BUDDY_SKILL_RECOVERY = BUDDY_COMBAT.recoveryDuration;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => n * n * (3 - 2 * n);

/**
 * 加算積分せず、権威時刻から同じ姿勢を直接求める。描画dt・再接続・読込遅延で
 * 跳躍や着地をやり直さず、足元の座標／衝突／ダメージを変更しない。
 */
export function sampleBuddySkillPose(
  kind: BuddyKind,
  state: BuddySkillMotionState | undefined,
  time: number,
  reducedMotion = false,
  squashLevel: GameFeelLevel = "standard",
): BuddySkillPose {
  const pose: BuddySkillPose = {
    casting: false,
    charging: false,
    clipProgress: 0,
    jump: 0,
    scaleY: 1,
    scaleXZ: 1,
    giant: 1,
  };
  if (!state || !Number.isFinite(time)) return pose;
  pose.giant = sampleGiant(kind, state, time);
  // 解放段階1→0、段階3→1。跳躍の高さだけに使う（効果量とは無関係の見た目）。
  const charge = Number.isFinite(state.skillStage)
    ? clamp((state.skillStage! - 1) / (BUDDY_COMBAT.maxStage - 1))
    : 0;
  const start = state.skillStartedAt ?? -1;
  const impact = state.skillImpactAt ?? -1;
  const strength =
    (reducedMotion ? 0.25 : 1) *
    gameFeelMotionScale(squashLevel, reducedMotion);
  if (
    Number.isFinite(start) &&
    Number.isFinite(impact) &&
    start >= 0 &&
    impact > start &&
    time >= start &&
    time < impact + BUDDY_SKILL_RECOVERY
  ) {
    pose.casting = true;
    const windup = clamp((time - start) / (impact - start));
    const recovery = clamp((time - impact) / BUDDY_SKILL_RECOVERY);
    // 採用Displayの大きな動作を着地側へ合わせ、終端は一度だけ再生する。
    pose.clipProgress = time < impact ? windup * 0.65 : 0.65 + recovery * 0.35;
    if (kind === "tatara") {
      if (time >= impact) {
        const settle = 1 - smooth(recovery);
        pose.scaleY -= 0.24 * settle * strength;
        pose.scaleXZ += 0.12 * settle * strength;
      } else if (windup < 0.24) {
        const crouch = Math.sin((windup / 0.24) * Math.PI);
        const held = charge * (1 - windup / 0.24);
        pose.scaleY -= (0.26 * crouch + 0.08 * held) * strength;
        pose.scaleXZ += (0.1 * crouch + 0.03 * held) * strength;
      } else {
        const flight = (windup - 0.24) / 0.76;
        pose.jump =
          4 *
          flight *
          (1 - flight) *
          (1.05 + 0.45 * charge) *
          (reducedMotion ? 0.15 : 1);
        const stretch = Math.sin(flight * Math.PI * 2) * strength;
        pose.scaleY += 0.08 * stretch;
        pose.scaleXZ -= 0.035 * stretch;
      }
    } else {
      const accent = Math.sin(windup * Math.PI) * (1 - recovery) * strength;
      pose.scaleY += 0.04 * accent;
      pose.scaleXZ -= 0.02 * accent;
    }
    return pose;
  }
  // 自動チャージ：段階が1つ以上溜まっている間だけ、段階に応じて少しずつ構える。
  // 段階が上がった瞬間は0.12秒で滑らかに沈み、MAXでは小さく脈打つ。
  const cycle = state.chargeCycleStartedAt;
  if (Number.isFinite(cycle) && time >= cycle!) {
    const { stage } = buddyChargeState(state, time);
    if (stage >= 1) {
      pose.charging = true;
      const since = time - cycle! - stage * BUDDY_COMBAT.stageSeconds;
      const ramp = clamp(since / 0.12);
      const full = stage >= BUDDY_COMBAT.maxStage;
      const pulse =
        full && !reducedMotion
          ? Math.sin(since * Math.PI * 6) * 0.012 * ramp
          : 0;
      const crouch = 0.018 * (stage - 1 + ramp) + pulse;
      pose.scaleY -= crouch * strength;
      pose.scaleXZ += crouch * strength * 0.4;
    }
  }
  return pose;
}

/**
 * ツギホの巨大化。発動〜叩き潰し（skillImpactAt）で段階倍率まで大きくなり、
 * giantUntil の手前 BUDDY_GIANT_SHRINK 秒で元へ戻る。権威時刻から直接求める。
 */
function sampleGiant(
  kind: BuddyKind,
  state: BuddySkillMotionState,
  time: number,
) {
  if (kind !== "tsugiho") return 1;
  const start = state.skillStartedAt ?? -1;
  const impact = state.skillImpactAt ?? -1;
  const until = state.giantUntil ?? 0;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(impact) ||
    !Number.isFinite(until) ||
    start < 0 ||
    impact <= start ||
    time < start ||
    time >= until
  )
    return 1;
  const scale = buddySkillNumbers("tsugiho", state.skillStage ?? 1).scale;
  const grow = smooth(clamp((time - start) / (impact - start)));
  const shrink = smooth(clamp((until - time) / BUDDY_GIANT_SHRINK));
  return 1 + (scale - 1) * Math.min(grow, shrink);
}
