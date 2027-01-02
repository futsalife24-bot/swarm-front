import { expect, it } from "vitest";
import type { World } from "../src/shared/game";
import {
  BATTLE_CHECKPOINT_KEY,
  clearBattleCheckpoint,
  readBattleCheckpoint,
  startedAfter,
  writeBattleCheckpoint,
} from "../src/client/battle-checkpoint";
import {
  heldResults,
  pendingJournal,
  settlePendingResult,
  stashPendingResult,
} from "../src/client/pending-result";
import {
  loadProgress,
  newSaveKey,
  type ProgressSave,
} from "../src/client/progression-save";
import { SAVE_EPOCH_KEY } from "../src/client/save-epoch";
import normal from "./fixtures/training-recovery-normal.json?raw";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  };
}

it.each([
  ["X01", null],
  ["X02", "audit-older"],
] as const)("%s 訓練の中断と前回の追加分を両方残し、後で一度だけ反映する", (_, mark) => {
  // V10監査と同じ合成保存。既に受領した本体と、同じ履歴の差額2個の控え。
  const key = newSaveKey("normal");
  const epoch = "audit-same-history";
  const device = () => {
    const local = memory();
    local.setItem(key, normal);
    local.setItem(SAVE_EPOCH_KEY, JSON.stringify({ epoch }));
    if (mark) local.setItem("swarm-front-battle-started-after-v1", mark);
    return local;
  };
  const local = device(), tab = memory();
  const saved = loadProgress("normal", local)!;
  const base: ProgressSave = JSON.parse(normal);
  Object.assign(base.result!, { collectionDone: false, choice: "pending", bonus: [] });
  const pending = structuredClone(base);
  pending.powder += 2;
  Object.assign(pending.result!, { powder: 5, powderCollected: 2 });
  const journal = { base, pending, issued: { key, epoch } };
  expect(stashPendingResult(journal, tab, local)).toBe(true);

  const training = {
    run: "audit-current",
    training: true,
    stage: 20,
    solo: { stage: 20, difficulty: "normal", test: false },
    phase: "battle",
    players: [{ id: "solo", hp: 1 }],
    time: 9.125,
    wave: 1,
  } as World;
  expect(writeBattleCheckpoint(training, saved, local)).toBe(true);
  const checkpoint = local.getItem(BATTLE_CHECKPOINT_KEY);
  for (let i = 0; i < 2; i++) {
    expect(settlePendingResult(tab, local)).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("再試行"),
    });
    expect(pendingJournal(tab)).toBe(JSON.stringify(journal));
    expect(heldResults(local)).toEqual([]);
    expect(startedAfter(local)).toBe(mark);
    expect(local.getItem(key)).toBe(normal);
    expect(local.getItem(BATTLE_CHECKPOINT_KEY)).toBe(checkpoint);
    expect(readBattleCheckpoint(loadProgress("normal", local)!, local)?.world)
      .toMatchObject({ run: training.run, training: true, time: 9.125 });
  }

  // 訓練を終了しても前戦の追加分を封じない。過去にある次戦の印も残す。
  clearBattleCheckpoint(local);
  expect(local.getItem(BATTLE_CHECKPOINT_KEY)).toBeNull();
  expect(startedAfter(local)).toBe(mark);
  expect(local.getItem(key)).toBe(normal);
  const retryTab = memory();
  expect(stashPendingResult(journal, retryTab, local)).toBe(true);
  expect(settlePendingResult(retryTab, local).kind).toBe("recovered");
  expect(loadProgress("normal", local)!.powder).toBe(saved.powder + 2);

  // 中断が競合しない同じ保存を用意し、元のタブに残った控えを渡す。
  const ready = device();
  expect(settlePendingResult(tab, ready).kind).toBe("recovered");
  expect(pendingJournal(tab)).toBeNull();
  const once = ready.getItem(key);
  const after = loadProgress("normal", ready)!;
  expect(after.powder).toBe(saved.powder + 2);
  expect(after.coins).toBe(saved.coins);
  expect(after.receipts.filter((id) => id === saved.result!.run)).toHaveLength(1);
  expect(stashPendingResult(journal, tab, ready)).toBe(true);
  expect(settlePendingResult(tab, ready).kind).toBe("recovered");
  expect(ready.getItem(key)).toBe(once);
  expect(heldResults(ready)).toEqual([]);
});
