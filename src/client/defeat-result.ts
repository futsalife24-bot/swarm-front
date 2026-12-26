import type { World } from "../shared/game";
import { defeatReward } from "../shared/defeat-reward";
import { stageFor, waveCount } from "../shared/stages";
import { grantResult, type ProgressSave } from "./progression-save";

/**
 * 進撃ソロの出撃を敗北として進行へ加える。保存は呼び出し側が1回で行う。
 * 同じ出撃（run）は1回だけで、2回目は渡された save をそのまま返す。
 */
export function grantDefeat(
  save: ProgressSave,
  world: World,
  retired: boolean,
  plan?: Parameters<typeof defeatReward>[1],
): ProgressSave {
  const solo = world.solo!;
  const planned = stageFor(world).waves.reduce((n, w) => n + waveCount(w), 0);
  const kills = Math.min(planned, solo.plannedKills);
  const next = grantResult(
    save,
    {
      run: world.run,
      buddyId: world.buddies?.entries.solo?.buddyId ?? null,
      stage: solo.stage,
      difficulty: solo.difficulty,
      win: false,
      time: world.time,
      kills,
      missions: [false, false, false],
      weapons: [],
      collected: 0,
    },
    // 敗北では抽選しない。
    () => 0,
  );
  if (next === save) return save;
  const { coins, powder } = defeatReward(
    { stage: solo.stage, difficulty: solo.difficulty, kills, planned, retired },
    plan,
  );
  next.coins += coins;
  next.result!.coins = coins;
  if (powder) {
    next.powder += powder;
    next.result!.defeatPowder = powder;
  }
  return next;
}
