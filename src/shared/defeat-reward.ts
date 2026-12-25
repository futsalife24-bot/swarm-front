import { victoryCoins, type Difficulty } from "./progression";
import { campaignNumber } from "./campaign";

/** `share`: 勝利時の量 × 倒した割合 × share。`least`: 倒れた出撃1回の最低量。 */
interface DefeatPlan {
  coins: { share: number; least: number };
  powder: { share: number; least: number };
}
export const DEFEAT_PLANS = {
  /** 公開中の量。コインだけを渡し、1体も倒せなければ0。 */
  current: {
    coins: { share: 0.5, least: 0 },
    powder: { share: 0, least: 0 },
  },
  /** 武装片もコインと同じ割合で渡す。 */
  half: {
    coins: { share: 0.5, least: 0 },
    powder: { share: 0.5, least: 0 },
  },
  /** half に加え、倒れるまで戦った出撃は0にしない。 */
  halfWithFloor: {
    coins: { share: 0.5, least: 10 },
    powder: { share: 0.5, least: 1 },
  },
} as const satisfies Record<string, DefeatPlan>;

/** 敗北で渡す量はここだけで決まる。変更は本人の判断（docs/FIRST-PLAY-REWARDS-20261225.md）。 */
export const DEFEAT_PLAN: keyof typeof DEFEAT_PLANS = "current";

export interface DefeatInput {
  stage: number;
  difficulty: Difficulty;
  kills: number;
  /** 作戦で予定されている敵の数。 */
  planned: number;
  /** 途中でやめた出撃。最低量は付けず、出撃とリタイアの繰り返しで稼げないようにする。 */
  retired: boolean;
}

export function defeatReward(
  input: DefeatInput,
  plan: DefeatPlan = DEFEAT_PLANS[DEFEAT_PLAN],
) {
  const planned = Math.max(1, input.planned);
  const kills = Math.min(planned, Math.max(0, input.kills));
  const amount = (won: number, rule: DefeatPlan["coins"]) =>
    Math.max(
      Math.floor(((won * kills) / planned) * rule.share),
      input.retired ? 0 : rule.least,
    );
  return {
    coins: amount(victoryCoins(input.stage, input.difficulty), plan.coins),
    powder: amount(2 + campaignNumber(input.stage), plan.powder),
  };
}
