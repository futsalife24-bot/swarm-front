/**
 * 出撃先（保存ID）の決め方。適用するのは「通常起動」と、本人が押した
 * 「次の作戦」だけ。手動選択・敗北後の再出撃・中断再開には使わない。
 * ST21以降は 3-A（保存ID 21）を避けるため、必ず normalSaveId を通す。
 */
import {
  CAMPAIGN_COUNT,
  normalSaveId,
  validSoloStage,
} from "../shared/campaign";
import { missionKey } from "../shared/progression";
import { nextCampaignStage } from "./front-campaign";
import { canSortie, type ProgressSave } from "./progression-save";

/** 通常起動時の出撃先。全作戦クリア済みならロビー表示と同じ最終作戦。 */
export const bootStageId = (save: ProgressSave | null) =>
  normalSaveId(nextCampaignStage(save));

/** 「次の作戦へ」で進む出撃先。全作戦クリア済みなら null。 */
export function nextOpenStageId(save: ProgressSave): number | null {
  const last = missionKey(normalSaveId(CAMPAIGN_COUNT), "normal");
  const next = nextCampaignStage(save);
  return next === CAMPAIGN_COUNT && save.missions[last]?.[0]
    ? null
    : normalSaveId(next);
}

/** 戦果に残った面・難易度が、この版で読める値か。保存は型どおりとは限らない。 */
export const knownOperation = (
  result: Pick<NonNullable<ProgressSave["result"]>, "stage" | "difficulty">,
) =>
  validSoloStage(result.stage) &&
  (result.difficulty === "normal" || result.difficulty === "medium");

/**
 * 戦果の「装備変更・再出撃」で戻る出撃先。戦果に保存された面（保存ID）と難易度を使う。
 * 起動時に次の面が選ばれた後で戦果を復元しても、同じ面へ戻すため。
 * 読めない値と、今の保存では出撃できない組合せは null。保存は書き換えない。
 */
export function resultOperation(
  result: Pick<NonNullable<ProgressSave["result"]>, "stage" | "difficulty">,
  save: ProgressSave,
) {
  const { stage, difficulty } = result;
  return knownOperation(result) &&
    // 受取り前かどうかは出撃先の正しさと関係ない。
    canSortie({ ...save, result: undefined }, stage, difficulty)
    ? { stage, difficulty }
    : null;
}
/** 戦果の作戦へ戻れない時の出撃先。必ず出撃できる次の作戦・通常難易度にする。 */
export const fallbackOperation = (save: ProgressSave) => ({
  stage: bootStageId(save),
  difficulty: "normal" as const,
});
