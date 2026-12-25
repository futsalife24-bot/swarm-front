import { ENEMY_HP_SCALING, ENEMY_HP_SCALING_ENABLED } from "./balance-config";
import { campaignNumber, normalSaveId } from "./campaign";
import type { World } from "./game";

/** 表の値。引数は保存用の面ID（21 = 3-A、27 = 15-A）。 */
export function enemyHpScalingFor(stageId: number) {
  const number = campaignNumber(stageId);
  let multiplier: number = ENEMY_HP_SCALING[0].multiplier;
  for (const row of ENEMY_HP_SCALING)
    if (number >= row.from) multiplier = row.multiplier;
  return multiplier;
}

/** 戦闘で実際に掛ける倍率。進撃だけが対象で、無効の間は常に1。 */
export function activeEnemyHpScaling(
  w: World,
  enabled = ENEMY_HP_SCALING_ENABLED,
) {
  if (
    !enabled ||
    w.front ||
    w.rebuild ||
    w.defense ||
    w.training ||
    w.anomalyTest
  )
    return 1;
  // 協力の stage は面番号、ソロの stage は保存用ID。
  return enemyHpScalingFor(w.solo?.stage ?? normalSaveId(w.stage ?? 1));
}
