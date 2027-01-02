import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  freshProgress,
  grantResult,
  persistProgress,
  type ProgressSave,
} from "../src/client/progression-save";
import { recoverUnsavedResult } from "../src/client/save-recovery";
import {
  clearTutorialSession,
  ensureTutorialFlags,
  hasSeen,
  markSeen,
  migrateC7Terminal,
} from "../src/client/tutorial-flags";
import {
  confirmUnlockNotice,
  oweRecoveredUnlocks,
  oweUnlockNotice,
  pendingUnlockNotice,
  UNLOCK_NOTICES,
  UNLOCK_NOTICE_MS,
} from "../src/client/unlock-notice";
import { unlockState } from "../src/client/unlock-stage";
import { memoryLocal } from "./supply-harness";

const win = (
  save: ProgressSave,
  stage: number,
  run = `run-${stage}`,
  difficulty: "normal" | "medium" = "normal",
) =>
  grantResult(
    save,
    {
      run,
      stage,
      difficulty,
      win: true,
      time: 60,
      kills: 10,
      missions: [true, false, false],
      weapons: [],
      collected: 0,
    },
    () => 0.5,
  );
const text = (stage: 2 | 3) => ({
  isConnected: true,
  textContent: UNLOCK_NOTICES[stage] as string,
});
let store: ReturnType<typeof memoryLocal>;
beforeEach(() => {
  vi.useFakeTimers();
  clearTutorialSession();
  store = memoryLocal();
  ensureTutorialFlags(false, store);
  migrateC7Terminal(false, false, 0, store);
});
afterEach(() => {
  vi.useRealTimers();
  clearTutorialSession();
});
/** 再起動。起動処理は、最高到達から解放の記録を先に付ける。 */
const reboot = (stage: number) => {
  clearTutorialSession();
  migrateC7Terminal(true, false, stage, store);
};

it("戦果を見る前に再起動しても、ST2の説明は未表示のまま残る", () => {
  const save = win(win(freshProgress("normal"), 1), 2);
  reboot(2);
  expect(hasSeen("ftue:unlock:2", store)).toBe(true); // 解放は起動時に記録される
  expect(oweUnlockNotice(save, store)).toBe(2);
  expect(pendingUnlockNotice(store)).toBe(2);
});

it("別の知らせで出せなかった時も、途中で離れた時も、次に見せるまで残す", () => {
  const save = win(win(freshProgress("normal"), 1), 2);
  oweUnlockNotice(save, store);
  reboot(2);
  expect(pendingUnlockNotice(store)).toBe(2);
  // 読める時間より前に画面を離れた。
  const left = text(2);
  confirmUnlockNotice(left, 2, store);
  vi.advanceTimersByTime(UNLOCK_NOTICE_MS - 1);
  left.isConnected = false;
  vi.advanceTimersByTime(1);
  expect(pendingUnlockNotice(store)).toBe(2);
  // 別の文に置き換わった。
  const replaced = text(2);
  confirmUnlockNotice(replaced, 2, store);
  replaced.textContent = "整理待ち 1丁";
  vi.advanceTimersByTime(UNLOCK_NOTICE_MS);
  expect(pendingUnlockNotice(store)).toBe(2);
  // 出し続けた時だけ表示済みにし、再起動しても繰り返さない。
  confirmUnlockNotice(text(2), 2, store);
  vi.advanceTimersByTime(UNLOCK_NOTICE_MS);
  reboot(2);
  expect(pendingUnlockNotice(store)).toBeNull();
  expect(oweUnlockNotice(save, store)).toBeNull();
});

it("保存の重なりから復旧した初クリアでも説明を予約する", () => {
  const local = memoryLocal();
  const base = win(freshProgress("normal"), 1);
  base.result!.choice = "normal";
  persistProgress(base, local);
  const pending = win(base, 2);
  const other = structuredClone(base);
  other.coins += 1;
  persistProgress(other, local);
  oweRecoveredUnlocks(recoverUnsavedResult(base, pending, local), base, store);
  expect(pendingUnlockNotice(store)).toBe(2);
});

it("復旧した保存に別の戦果が表示中でも、復旧で開いた面の説明を予約する", () => {
  const local = memoryLocal();
  const base = win(freshProgress("normal"), 1);
  base.result!.choice = "normal";
  persistProgress(base, local);
  const pending = win(base, 2);
  // 別の画面で同じ面をもう一度始め、受取り前で止まっている。
  const other = win(base, 1, "elsewhere");
  persistProgress(other, local);
  const recovered = recoverUnsavedResult(base, pending, local);
  expect(recovered.result!.run).toBe("elsewhere");
  // 表示中の戦果だけを見る判断では、ST2の解放を落とす。
  expect(oweUnlockNotice(recovered, store)).toBeNull();
  oweRecoveredUnlocks(recovered, base, store);
  expect(pendingUnlockNotice(store)).toBe(2);
  // 表示済みにした後は、同じ控えを反映し直しても繰り返さない。
  confirmUnlockNotice(text(2), 2, store);
  vi.advanceTimersByTime(UNLOCK_NOTICE_MS);
  oweRecoveredUnlocks(recovered, base, store);
  expect(pendingUnlockNotice(store)).toBeNull();
});

it("復旧の前から開いていた面・中難易度・試験用の保存では予約しない", () => {
  const st2 = win(win(freshProgress("normal"), 1), 2);
  oweRecoveredUnlocks(st2, st2, store);
  oweRecoveredUnlocks(win(st2, 2, "hard", "medium"), st2, store);
  oweRecoveredUnlocks(win(freshProgress("test"), 2), freshProgress("test"), store);
  expect(pendingUnlockNotice(store)).toBeNull();
});

it("途中で別の文に替わったら、元の文へ戻ってから数え直す", () => {
  oweUnlockNotice(win(win(freshProgress("normal"), 1), 2), store);
  const node = text(2);
  confirmUnlockNotice(node, 2, store);
  vi.advanceTimersByTime(500);
  node.textContent = "保存しました";
  vi.advanceTimersByTime(UNLOCK_NOTICE_MS * 2);
  expect(pendingUnlockNotice(store)).toBe(2);
  node.textContent = UNLOCK_NOTICES[2];
  vi.advanceTimersByTime(UNLOCK_NOTICE_MS - 1);
  expect(pendingUnlockNotice(store)).toBe(2);
  // 戻った知らせが無い時は、次の確認（0.1秒以内）で見えた時刻から1.5秒を測る。
  vi.advanceTimersByTime(101);
  expect(pendingUnlockNotice(store)).toBeNull();
});

it("U3 781ミリ秒で見え直したら、そこから1.5秒たつまで表示済みにしない", () => {
  oweUnlockNotice(win(win(freshProgress("normal"), 1), 2), store);
  let visible = true;
  let changed = () => {};
  confirmUnlockNotice(text(2), 2, store, () => visible, (notify) => {
    changed = notify;
    return () => {};
  });
  vi.advanceTimersByTime(650);
  visible = false;
  changed();
  // 途切れている間に、定期の確認（700ミリ秒）を1回はさむ。
  vi.advanceTimersByTime(131);
  visible = true;
  changed();
  vi.advanceTimersByTime(UNLOCK_NOTICE_MS - 1);
  expect(pendingUnlockNotice(store)).toBe(2);
  vi.advanceTimersByTime(20);
  expect(pendingUnlockNotice(store)).toBeNull();
});

it.each(["別の文", "ダイアログ"])(
  "U1 確認の合間に%sで31ミリ秒だけ途切れても、復帰から1.5秒までは表示済みにしない",
  (kind) => {
    oweUnlockNotice(win(win(freshProgress("normal"), 1), 2), store);
    const node = text(2);
    let visible = true;
    let changed = () => {};
    const unwatch = vi.fn();
    confirmUnlockNotice(node, 2, store, () => visible, (notify) => {
      changed = notify;
      return unwatch;
    });
    const interrupt = (on: boolean) => {
      if (kind === "別の文")
        node.textContent = on ? "整理待ち 1丁" : UNLOCK_NOTICES[2];
      else visible = !on;
      changed();
    };
    vi.advanceTimersByTime(642);
    interrupt(true);
    vi.advanceTimersByTime(31);
    interrupt(false);
    vi.advanceTimersByTime(UNLOCK_NOTICE_MS - 1);
    expect(pendingUnlockNotice(store)).toBe(2);
    expect(unwatch).not.toHaveBeenCalled();
    // 確認は0.1秒ごと。1.5秒を過ぎた最初の確認で表示済みになる。
    vi.advanceTimersByTime(101);
    expect(pendingUnlockNotice(store)).toBeNull();
    expect(unwatch).toHaveBeenCalledTimes(1);
  },
);

it("関係のない変化の知らせでは数え直さず、画面を離れたら監視も止める", () => {
  oweUnlockNotice(win(win(freshProgress("normal"), 1), 2), store);
  const node = text(2);
  let changed = () => {};
  const unwatch = vi.fn();
  confirmUnlockNotice(node, 2, store, () => true, (notify) => {
    changed = notify;
    return unwatch;
  });
  vi.advanceTimersByTime(700);
  changed();
  node.isConnected = false;
  vi.advanceTimersByTime(100);
  expect(unwatch).toHaveBeenCalledTimes(1);
  expect(pendingUnlockNotice(store)).toBe(2);

  const kept = text(2);
  confirmUnlockNotice(kept, 2, store, () => true, (notify) => {
    changed = notify;
    return unwatch;
  });
  vi.advanceTimersByTime(700);
  changed();
  vi.advanceTimersByTime(UNLOCK_NOTICE_MS - 700);
  expect(pendingUnlockNotice(store)).toBeNull();
});

it("裏のタブやダイアログに隠れた時間は数えず、見え直してから数え直す", () => {
  oweUnlockNotice(win(win(freshProgress("normal"), 1), 2), store);
  let visible = true;
  confirmUnlockNotice(text(2), 2, store, () => visible);
  vi.advanceTimersByTime(UNLOCK_NOTICE_MS - 100);
  visible = false;
  vi.advanceTimersByTime(UNLOCK_NOTICE_MS * 3);
  expect(pendingUnlockNotice(store)).toBe(2);
  visible = true;
  vi.advanceTimersByTime(UNLOCK_NOTICE_MS - 100);
  expect(pendingUnlockNotice(store)).toBe(2);
  // 見え直したと確かめた時（次の確認）から1.5秒を測る。
  vi.advanceTimersByTime(200);
  expect(pendingUnlockNotice(store)).toBeNull();
});

it("初クリア以外・中難易度・他の面・試験用・既存のプレイヤーには予約しない", () => {
  const st2 = win(win(freshProgress("normal"), 1), 2);
  for (const save of [
    win(freshProgress("normal"), 1),
    win(st2, 2, "again"),
    win(st2, 2, "hard", "medium"),
    win(freshProgress("test"), 2),
    freshProgress("normal"),
  ])
    expect(oweUnlockNotice(save, store)).toBeNull();
  // 解放だけが記録された既存のプレイヤーへ、後から説明を出さない。
  markSeen("ftue:unlock:2", store);
  markSeen("ftue:unlock:3", store);
  expect(pendingUnlockNotice(store)).toBeNull();
});

it("予約と表示済みの記録は、機能の解放条件に影響しない", () => {
  const seen = ["ftue:unlock-owed:2", "ftue:unlock-shown:3"];
  expect(unlockState(null, { seen }).stage).toBe(0);
  expect(unlockState(null, { seen }).entries.weekly.open).toBe(false);
});
