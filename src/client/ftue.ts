import { highestClearedStage } from "./front-campaign";
import { hasFirstSupplyTen } from "../shared/supply-contract";
import type { ProgressSave } from "./progression-save";

export type FtueNextStep =
  | { kind: "solo"; label: "solo advance （進撃）"; destination: "solo" }
  | {
      kind: "buddy";
      label: "最初のバディを選ぶ";
      destination: "base → buddy card";
    }
  | {
      kind: "supply";
      label: "初回補給10連";
      destination: "base → supply pod";
    }
  | {
      kind: "supplyBox";
      label: "支給ボックス";
      destination: "supplyBox";
    }
  | { kind: "none"; label: null; destination: null };

export interface FtueContext {
  /** 支給ボックスに、この端末で受け取れる物があるか。 */
  supplyBoxClaimable?: boolean;
}

export function nextFtueStep(
  save: ProgressSave | null,
  context: FtueContext = {},
): FtueNextStep {
  if (!save || highestClearedStage(save) < 1)
    return { kind: "solo", label: "solo advance （進撃）", destination: "solo" };
  if (save.buddies?.starterChosen !== true)
    return {
      kind: "buddy",
      label: "最初のバディを選ぶ",
      destination: "base → buddy card",
    };
  if (!hasFirstSupplyTen(save.receipts))
    return {
      kind: "supply",
      label: "初回補給10連",
      destination: "base → supply pod",
    };
  if (context.supplyBoxClaimable === true)
    return {
      kind: "supplyBox",
      label: "支給ボックス",
      destination: "supplyBox",
    };
  return { kind: "none", label: null, destination: null };
}

export interface FirstVictoryRouteContext {
  normalMode: boolean;
  developerMode: boolean;
  firstVictory: boolean;
  /** 戦果の保存ID。作戦番号に直すと分岐3-A（21）がST3と混ざるため、直さず渡す。 */
  stage: number;
  firstBuddyChosen: boolean;
  /** 次に進める作戦があるか。 */
  hasNextStage: boolean;
  /** 最初の一周ガイドが次に工房を案内しているか。 */
  workshopNext: boolean;
}

export type FirstVictoryRoute = "buddy" | "workshop" | "next" | "none";

/**
 * 通常ST1〜3を通常難易度で初クリアした後に、戦果画面の主ボタンが進む先。
 * ST4以降と分岐（3-A・15）は対象外で、「装備変更・再出撃」のまま変えない。
 * 保存データだけで決め、補給券の残高・クラウド保存・通信の結果は使わない。
 */
export function firstVictoryRoute(context: FirstVictoryRouteContext): FirstVictoryRoute {
  if (!context.normalMode || context.developerMode || !context.firstVictory)
    return "none";
  if (![1, 2, 3].includes(context.stage)) return "none";
  if (!context.firstBuddyChosen) return "buddy";
  if (context.workshopNext) return "workshop";
  return context.hasNextStage ? "next" : "none";
}