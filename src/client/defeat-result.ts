import type { World } from "../shared/game";
import { stageFor, waveCount } from "../shared/stages";
import { grantResult, type ProgressSave } from "./progression-save";

/**
 * 進撃ソロの敗北・リタイアを進行へ加える。コイン・武装片・武器は渡さない。
 * 保存は呼び出し側が1回で行う。同じ出撃（run）は1回だけで、2回目は渡された
 * save をそのまま返す。
 */
export function grantDefeat(save: ProgressSave, world: World): ProgressSave {
  const solo = world.solo!;
  const planned = stageFor(world).waves.reduce((n, w) => n + waveCount(w), 0);
  return grantResult(
    save,
    {
      run: world.run,
      buddyId: world.buddies?.entries.solo?.buddyId ?? null,
      stage: solo.stage,
      difficulty: solo.difficulty,
      win: false,
      time: world.time,
      kills: Math.min(planned, solo.plannedKills),
      missions: [false, false, false],
      weapons: [],
      collected: 0,
    },
    // 敗北では抽選しない。
    () => 0,
  );
}
