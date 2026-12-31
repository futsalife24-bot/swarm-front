import { describe, expect, it, vi } from "vitest";
import { addPlayer, createWorld, start, type World } from "../src/shared/game";
import { initDailyDefense } from "../src/shared/daily-defense";
import { beginDefense, settleDefense } from "../src/shared/daily-rewards";
import { rollWeapon } from "../src/shared/progression";
import { initSolo } from "../src/shared/solo-progression";
import { campaignEntry } from "../src/client/menu-navigation";
import {
  BATTLE_CHECKPOINT_KEY,
  clearBattleCheckpoint,
  readBattleCheckpoint,
  startedAfter,
  writeBattleCheckpoint,
} from "../src/client/battle-checkpoint";
import { judgeRecovery } from "../src/client/save-recovery";
import {
  appendCollected,
  blankLevels,
  chooseReward,
  freshProgress,
  grantResult,
  loadProgress,
  newSaveKey,
  persistProgress,
  prepareChoice,
  type ProgressSave,
} from "../src/client/progression-save";
import {
  HELD_LIMIT,
  heldResults,
  holdResult,
  PENDING_RESULT_KEY,
  pendingJournal,
  settleJournal,
  settlePendingResult,
  stashPendingResult,
  type PendingResult,
} from "../src/client/pending-result";
import { issuedBy, memoryLocal } from "./supply-harness";

const KEY = newSaveKey("normal");
const win = (save: ProgressSave, run: string, powderCollected = 0, stage = 1) =>
  grantResult(
    save,
    {
      run,
      buddyId: null,
      stage,
      difficulty: "normal",
      win: true,
      time: 60,
      kills: 10,
      missions: [true, false, false],
      weapons: [],
      collected: 0,
      powderCollected,
    },
    () => 0.5,
  );
/** 読み込んだ保存から出撃し、戦果を保存できずに控えを作った画面。 */
function screen() {
  const local = memoryLocal(),
    session = memoryLocal();
  persistProgress(freshProgress("normal"), local);
  const base = loadProgress("normal", local)!;
  const issued = issuedBy(local);
  const journal = (run: string, powder = 0): PendingResult => ({
    base,
    pending: win(base, run, powder),
    issued,
  });
  return { local, session, base, journal };
}
/** 端末の保存を、本人が選んだ別の進行に替える。 */
const switchSave = (local: ReturnType<typeof memoryLocal>) =>
  persistProgress(loadProgress("normal", local)!, local, true);
const journals = (local: ReturnType<typeof memoryLocal>) =>
  heldResults(local).map((raw) => JSON.parse(raw).journal as string);

function interrupt(local: ReturnType<typeof memoryLocal>, run: string) {
  const save = loadProgress("normal", local)!;
  const world = createWorld(run, 17, 1);
  initSolo(world, 1, "normal", false, blankLevels());
  addPlayer(world, "solo", save.inventory.slice(0, 2));
  start(world);
  expect(writeBattleCheckpoint(world, save, local)).toBe(true);
  return save;
}

describe("次戦の開始と戦果の復旧", () => {
  it.each([
    ["訓練", true, null],
    ["進撃", false, "previous"],
  ] as const)(
    "%sの中断を読み直せて、次戦の開始記録を区別する",
    (_, training, previous) => {
      const { local, base } = screen();
      persistProgress(win(base, "previous"), local);
      const save = loadProgress("normal", local)!;
      const before = local.getItem(KEY);
      // 中断保存に必要な状態だけを用意し、時間を進めない。
      const world = {
        run: "current",
        training,
        stage: 20,
        solo: { stage: 20, difficulty: "normal", test: false },
        phase: "battle",
        players: [{ id: "solo", hp: 1 }],
        time: 12.5,
        wave: 1,
      } as World;
      expect(writeBattleCheckpoint(world, save, local)).toBe(true);
      expect(startedAfter(local)).toBe(previous);
      const reopened = loadProgress("normal", local)!;
      expect(readBattleCheckpoint(reopened, local)?.world).toMatchObject({
        run: "current",
        training,
        time: 12.5,
      });
      expect(local.getItem(KEY)).toBe(before);
    },
  );

  it.each([
    ["?base=1&menu=supply", { menu: "supply" }],
    ["?base=1&menu=base", { menu: "base" }],
    ["?base=1", { base: true }],
    ["?solo=1", { solo: true }],
  ] as const)("%s からの再起動は有効な中断だけを優先する", (url, route) => {
    const { local } = screen();
    interrupt(local, "sortie");
    const enter = () =>
      campaignEntry(
        url,
        readBattleCheckpoint(loadProgress("normal", local)!, local) ??
          undefined,
      );
    const entry = enter();
    expect(entry.resume).toBe(true);
    expect(entry.menu || entry.base || entry.solo).toBeFalsy();
    clearBattleCheckpoint(local);
    expect(enter()).toMatchObject(route);
  });

  it("前戦の追加分だけを保管し、次戦の中断と受領済みの判定を保つ", () => {
    const { local, session, journal } = screen();
    const first = journal("first");
    const won = first.pending;
    persistProgress(won, local);
    const drop = rollWeapon(
      "first-drop",
      1,
      "normal",
      false,
      won.serial,
      () => 0.5,
      "solo",
    );
    const late = {
      ...first,
      base: won,
      pending: appendCollected(won, [drop], 1),
    };
    persistProgress(
      chooseReward(
        prepareChoice(won, () => 0.5),
        false,
      ),
      local,
    );
    const next = interrupt(local, "next");
    const before = [local.getItem(KEY), local.getItem(BATTLE_CHECKPOINT_KEY)];
    stashPendingResult(late, session, local);
    expect(settlePendingResult(session, local)).toMatchObject({
      kind: "held",
      stored: true,
      reason: expect.stringContaining("次の作戦"),
    });
    expect(journals(local)).toEqual([JSON.stringify(late)]);
    expect(pendingJournal(session)).toBeNull();
    expect(settleJournal(JSON.stringify(first), local).kind).toBe("recovered");
    expect([local.getItem(KEY), local.getItem(BATTLE_CHECKPOINT_KEY)]).toEqual(
      before,
    );
    expect(readBattleCheckpoint(next, local)?.world.run).toBe("next");
    // 旧版から引き継いだ中断には、次戦の開始を示す別項目がまだ無い。
    const previousVersion = memoryLocal();
    previousVersion.setItem(KEY, before[0]!);
    previousVersion.setItem(BATTLE_CHECKPOINT_KEY, before[1]!);
    const legacy = JSON.stringify({ base: won, pending: late.pending });
    expect(settleJournal(legacy, previousVersion)).toMatchObject({
      kind: "held",
      reason: expect.stringContaining("次の作戦"),
    });
    expect(previousVersion.getItem(KEY)).toBe(before[0]);
    clearBattleCheckpoint(previousVersion, next.result?.run);
    expect(settleJournal(legacy, previousVersion).kind).toBe("held");
    clearBattleCheckpoint(local);
    expect(settleJournal(JSON.stringify(late), local).kind).toBe("held");
    expect(local.getItem(KEY)).toBe(before[0]);
  });

  it("防衛は入場時から前戦の追加分を保管し、防衛終了後の進撃は通常どおり復旧する", () => {
    const { local, session, base } = screen();
    const claim = (won: ProgressSave) =>
      chooseReward(prepareChoice(won, () => 0.5), false);
    const st1 = claim(win(base, "st1"));
    const st2 = claim(win(st1, "st2", 0, 2));
    const won = win(st2, "st3", 0, 3);
    persistProgress(claim(won), local);
    const issued = issuedBy(local);
    const late = { base: won, pending: appendCollected(won, [], 1), issued };
    const run = "daily-defense-0001",
      day = "2026-12-29";
    const ready = loadProgress("normal", local)!;
    const world = createWorld(run, 17, 3);
    initSolo(world, 3, "normal", false, blankLevels());
    addPlayer(world, "solo", ready.inventory.slice(0, 2));
    initDailyDefense(world, day);
    expect(writeBattleCheckpoint(world, ready, local)).toBe(false);
    expect(startedAfter(local)).toBeNull();

    const active = beginDefense(ready, day, run, () => 0.5);
    persistProgress(active, local);
    // 入場が保存され、まだ中断処理が走っていない場合も、防衛台帳で判る。
    const admitted = local.getItem(KEY);
    expect(settleJournal(JSON.stringify(late), local)).toMatchObject({
      kind: "held",
      stored: true,
      reason: expect.stringContaining("次の作戦"),
    });
    expect(local.getItem(KEY)).toBe(admitted);
    start(world);
    expect(writeBattleCheckpoint(world, active, local)).toBe(false);
    expect(startedAfter(local)).toBe("st3");
    expect(local.getItem(BATTLE_CHECKPOINT_KEY)).toBeNull();
    const over = settleDefense(active, run, "interrupted", 0, 1, () => 0.5);
    persistProgress(over, local);
    const before = local.getItem(KEY);
    stashPendingResult(late, session, local);
    expect(settlePendingResult(session, local)).toMatchObject({
      kind: "held",
      stored: true,
      reason: expect.stringContaining("次の作戦"),
    });
    expect(journals(local)).toEqual([JSON.stringify(late)]);
    expect(pendingJournal(session)).toBeNull();
    expect(local.getItem(KEY)).toBe(before);
    const next = win(over, "after-defense");
    persistProgress(next, local);
    const extra = { base: next, pending: appendCollected(next, [], 1), issued };
    expect(settleJournal(JSON.stringify(extra), local).kind).toBe("recovered");
    const saved = loadProgress("normal", local)!;
    expect(saved.powder).toBe(next.powder + 1);
    expect(saved.dailyDefense).toEqual(over.dailyDefense);
    expect(saved.inventory).toEqual(over.inventory);
  });

  it("中断を照合できない時も確定した本体は復旧し、追加分だけ保留する", () => {
    const { base, journal } = screen();
    const { issued, pending } = journal("first");
    const history = { issued, epoch: issued!.epoch };
    const uncertain = { ...history, checkpointUnreadable: true };
    const verdict = judgeRecovery(base, pending, base, uncertain);
    expect(verdict.kind).toBe("apply");
    if (verdict.kind !== "apply") throw Error("本体の復旧に失敗");
    const saved = verdict.next;
    expect(saved.powder).toBe(pending.powder);
    expect(judgeRecovery(base, pending, saved, uncertain).kind).toBe("done");
    const extra = journal("first", 1).pending;
    expect(judgeRecovery(base, extra, saved, uncertain).kind).toBe("hold");
    expect(judgeRecovery(base, extra, saved, history).kind).toBe("apply");
    const legacy = { epoch: history.epoch, checkpointUnreadable: true };
    expect(judgeRecovery(base, pending, base, legacy).kind).toBe("hold");
  });

  it("出撃を確認できない旧初戦は端末に控えを残し、新しい進撃に進める", () => {
    const { local, session, base } = screen();
    const legacy = { base, pending: win(base, "old-first") };
    const before = local.getItem(KEY);
    stashPendingResult(legacy, session, local);
    expect(settlePendingResult(session, local)).toMatchObject({
      kind: "held",
      stored: true,
      reason: expect.stringContaining("旧形式"),
    });
    expect(local.getItem(KEY)).toBe(before);
    expect(pendingJournal(session)).toBeNull();
    const save = interrupt(local, "new-first");
    expect(readBattleCheckpoint(save, local)?.world.run).toBe("new-first");
    expect(journals(local)).toEqual([JSON.stringify(legacy)]);
  });

  it("同じ戦闘の中断が残るときは初回分と続く追加分を各1回だけ復旧する", () => {
    const { local, session, journal } = screen();
    interrupt(local, "first");
    for (const powder of [0, 1, 1]) {
      const result = journal("first", powder);
      stashPendingResult(result, session, local);
      expect(settlePendingResult(session, local).kind).toBe("recovered");
      const saved = loadProgress("normal", local)!;
      expect(saved.powder).toBe(result.pending.powder);
      expect(readBattleCheckpoint(saved, local)).toBeNull();
    }
    expect(journals(local)).toEqual([]);
  });

  it("別戦の未受領の本体は控えに残し、中断解決後に再試行できる", () => {
    const { local, session, journal } = screen();
    const result = journal("first");
    const current = interrupt(local, "other");
    stashPendingResult(result, session, local);
    expect(settlePendingResult(session, local).kind).toBe("failed");
    expect(pendingJournal(session)).toBe(JSON.stringify(result));
    expect(journals(local)).toEqual([]);
    expect(readBattleCheckpoint(current, local)?.world.run).toBe("other");
    clearBattleCheckpoint(local);
    expect(settlePendingResult(session, local).kind).toBe("recovered");
    expect(loadProgress("normal", local)!.receipts).toContain("first");
  });

  it("旧形式の初戦は同じ戦闘の中断で確認でき、受領後に再読込しても増えない", () => {
    const local = memoryLocal(),
      session = memoryLocal();
    persistProgress(freshProgress("normal"), local);
    const base = interrupt(local, "old-first");
    expect(base.receipts).toEqual([]);
    const pending = win(base, "old-first");
    const raw = JSON.stringify({ base, pending });
    for (let i = 0; i < 2; i++) {
      session.setItem(PENDING_RESULT_KEY, raw);
      expect(settlePendingResult(session, local).kind).toBe("recovered");
      expect(pendingJournal(session)).toBeNull();
      const saved = loadProgress("normal", local)!;
      expect(saved.coins).toBe(pending.coins);
      expect(saved.receipts.filter((id) => id === "old-first")).toHaveLength(1);
    }
    expect(journals(local)).toEqual([]);
  });
});

describe("適用しなかった控えの保管", () => {
  it("3件まで別々に残し、4件目で古い控えを消さず、同じ控えは重ねない", () => {
    const local = memoryLocal();
    for (let n = 1; n <= HELD_LIMIT; n++)
      expect(holdResult(`控え${n}`, "理由", local)).toBe(true);
    const before = heldResults(local);
    expect(holdResult("控え4", "理由", local)).toBe(false);
    expect(holdResult("控え2", "別の理由", local)).toBe(true);
    expect(heldResults(local)).toEqual(before);
    expect(journals(local)).toEqual(["控え1", "控え2", "控え3"]);
  });

  it("読めない枠も使用中として残す", () => {
    const local = memoryLocal();
    holdResult("控え1", "理由", local);
    const slot = [...local.values.keys()][0];
    local.setItem(slot, "{");
    for (const name of ["控え2", "控え3"]) holdResult(name, "理由", local);
    expect(holdResult("控え4", "理由", local)).toBe(false);
    expect(local.getItem(slot)).toBe("{");
  });

  it("端末に空きが無ければ保管済みとせず、元の控えを残す", () => {
    const { local, session, journal } = screen();
    expect(stashPendingResult(journal("a"), session, local)).toBe(true);
    const kept = pendingJournal(session);
    switchSave(local);
    const raw = local.getItem(KEY);
    const write = local.setItem;
    local.setItem = () => {
      throw Error("QuotaExceededError");
    };
    expect(settlePendingResult(session, local)).toMatchObject({
      kind: "held",
      stored: false,
      journal: kept,
    });
    local.setItem = write;
    expect(pendingJournal(session)).toBe(kept);
    expect(heldResults(local)).toEqual([]);
    expect(local.getItem(KEY)).toBe(raw);
  });
});

describe("新しい競合が起きた時", () => {
  it("R13 前の控えを保管へ移してから、新しい控えを置く", () => {
    const { local, session, journal } = screen();
    stashPendingResult(journal("a"), session, local);
    const first = pendingJournal(session)!;
    expect(stashPendingResult(journal("b"), session, local)).toBe(true);
    expect(journals(local)).toEqual([first]);
    expect(JSON.parse(pendingJournal(session)!).pending.result.run).toBe("b");
  });

  it("R13 保管が満杯なら、前の控えを上書きしない", () => {
    const { local, session, journal } = screen();
    for (let n = 1; n <= HELD_LIMIT; n++) holdResult(`控え${n}`, "理由", local);
    stashPendingResult(journal("a"), session, local);
    const first = pendingJournal(session);
    expect(stashPendingResult(journal("b"), session, local)).toBe(false);
    expect(pendingJournal(session)).toBe(first);
    expect(journals(local)).toEqual(["控え1", "控え2", "控え3"]);
  });

  it("同じ戦果の回収が進んだ控えでも、前の控えを保管へ移してから置く", () => {
    const { local, session, journal } = screen();
    const one = journal("a", 1),
      two = journal("a", 2);
    stashPendingResult(one, session, local);
    // まったく同じ控えなら、保管を使わない。
    expect(stashPendingResult(one, session, local)).toBe(true);
    expect(heldResults(local)).toEqual([]);
    expect(stashPendingResult(two, session, local)).toBe(true);
    expect(journals(local)).toEqual([JSON.stringify(one)]);
    expect(pendingJournal(session)).toBe(JSON.stringify(two));
  });

  it("J1 撃破数だけが違う控えが後から来ても、完全な控えを保管に残す", () => {
    const { local, session, journal } = screen();
    stashPendingResult(journal("a", 2), session, local);
    const whole = pendingJournal(session)!;
    const later = journal("a", 2);
    later.pending.result!.kills = 11;
    expect(stashPendingResult(later, session, local)).toBe(true);
    expect(journals(local)).toEqual([whole]);
    expect(settleJournal(whole, local).kind).toBe("recovered");
    expect(loadProgress("normal", local)!.powder).toBe(5);
  });

  it.each([
    ["回収数", { powderCollected: undefined, powder: undefined }],
    ["達成", { missions: [false, false, false] }],
    ["同行した相棒", { buddyId: "tatara" as const }],
    ["難易度", { difficulty: "medium" as const }],
  ])(
    "V10 同じ戦果でも%sが違う控えでは、完全な控えを上書きしない",
    (_label, change) => {
      const { local, session, journal } = screen();
      stashPendingResult(journal("a", 2), session, local);
      const whole = pendingJournal(session)!;
      const broken = journal("a", 2);
      Object.assign(broken.pending.result!, change);
      expect(stashPendingResult(broken, session, local)).toBe(true);
      expect(journals(local)).toEqual([whole]);
      // 欠けた控えは反映せず、保管に残った完全な控えで全額を受け取れる。
      const raw = local.getItem(KEY);
      expect(settlePendingResult(session, local)).toMatchObject({
        kind: "held",
        stored: true,
      });
      expect(local.getItem(KEY)).toBe(raw);
      expect(settleJournal(whole, local).kind).toBe("recovered");
      expect(loadProgress("normal", local)!.powder).toBe(5);
    },
  );

  it("V10 保管が満杯なら、欠けた控えを置かず、完全な控えを元の場所に残す", () => {
    const { local, session, journal } = screen();
    for (let n = 1; n <= HELD_LIMIT; n++) holdResult(`控え${n}`, "理由", local);
    stashPendingResult(journal("a", 2), session, local);
    const whole = pendingJournal(session);
    const broken = journal("a", 2);
    delete broken.pending.result!.powderCollected;
    delete broken.pending.result!.powder;
    expect(stashPendingResult(broken, session, local)).toBe(false);
    expect(pendingJournal(session)).toBe(whole);
  });

  it("読めない控えも、消さずに保管へ移す", () => {
    const { local, session, journal } = screen();
    session.setItem(PENDING_RESULT_KEY, "{");
    expect(stashPendingResult(journal("a"), session, local)).toBe(true);
    expect(journals(local)).toEqual(["{"]);
  });
});

describe("起動時と再試行の片付け", () => {
  it("控えが無ければ何もしない", () => {
    const { local, session } = screen();
    expect(settlePendingResult(session, local)).toEqual({ kind: "none" });
  });

  it("反映できたら、記録を済ませてから控えを消し、二度付けない", () => {
    const { local, session, journal } = screen();
    stashPendingResult(journal("a"), session, local);
    const raw = pendingJournal(session)!;
    const recovered = vi.fn(() => expect(pendingJournal(session)).toBe(raw));
    expect(settlePendingResult(session, local, recovered).kind).toBe(
      "recovered",
    );
    expect(recovered).toHaveBeenCalledTimes(1);
    expect(pendingJournal(session)).toBeNull();
    const saved = local.getItem(KEY);
    expect(loadProgress("normal", local)!.receipts).toContain("a");
    // 消す前に終わって同じ控えが残っても、増えない。
    expect(settleJournal(raw, local).kind).toBe("recovered");
    expect(local.getItem(KEY)).toBe(saved);
  });

  it.each([
    ["別の進行に替わった", undefined],
    ["読めない", "{"],
    ["中身が無い", "null"],
  ])("%s控えは保管へ移し、起動も次の保存も止めない", (_label, broken) => {
    const { local, session, journal } = screen();
    if (broken) session.setItem(PENDING_RESULT_KEY, broken);
    else {
      stashPendingResult(journal("a"), session, local);
      switchSave(local);
    }
    const kept = pendingJournal(session)!;
    const raw = local.getItem(KEY);
    expect(settlePendingResult(session, local)).toMatchObject({
      kind: "held",
      stored: true,
    });
    expect(local.getItem(KEY)).toBe(raw);
    expect(journals(local)).toEqual([kept]);
    expect(pendingJournal(session)).toBeNull();
    // その後も普通に遊んで保存できる。
    persistProgress(win(loadProgress("normal", local)!, "next"), local);
    expect(loadProgress("normal", local)!.receipts).toEqual(["next"]);
  });

  it("保管が満杯でも、反映できる控えは反映し、反映できない控えは元の場所に残す", () => {
    const { local, session, journal } = screen();
    for (let n = 1; n <= HELD_LIMIT; n++) holdResult(`控え${n}`, "理由", local);
    const full = heldResults(local);
    stashPendingResult(journal("a"), session, local);
    expect(settlePendingResult(session, local).kind).toBe("recovered");
    expect(pendingJournal(session)).toBeNull();

    stashPendingResult(journal("b"), session, local);
    switchSave(local);
    const kept = pendingJournal(session),
      raw = local.getItem(KEY);
    expect(settlePendingResult(session, local)).toMatchObject({
      kind: "held",
      stored: false,
    });
    expect(pendingJournal(session)).toBe(kept);
    expect(local.getItem(KEY)).toBe(raw);
    expect(heldResults(local)).toEqual(full);
  });

  it("端末へ書けなければ控えを残し、書けるようになってから反映する", () => {
    const { local, session, journal } = screen();
    stashPendingResult(journal("a"), session, local);
    const kept = pendingJournal(session);
    const write = local.setItem;
    local.setItem = () => {
      throw Error("QuotaExceededError");
    };
    const outcome = settlePendingResult(session, local);
    expect(outcome).toMatchObject({ kind: "failed" });
    expect((outcome as { reason: string }).reason).toContain(
      "端末へ保存できません",
    );
    expect(pendingJournal(session)).toBe(kept);
    local.setItem = write;
    expect(settlePendingResult(session, local).kind).toBe("recovered");
  });

  /** 判定の後、保存の直前に、別の画面の保存を割り込ませる。 */
  function interrupted(times: number) {
    const page = screen();
    const read = page.local.getItem;
    const raw = JSON.stringify(page.journal("a"));
    let reads = 0,
      left = times;
    page.local.getItem = (key) => {
      // 1回の反映で本体を読むのは、最新の読込・履歴の印・書込み直前の3回。
      if (key === KEY && ++reads % 3 === 0 && left > 0) {
        left--;
        const other = JSON.parse(read(KEY)!) as ProgressSave;
        other.revision!++;
        other.coins += 5;
        page.local.values.set(KEY, JSON.stringify(other));
      }
      return read(key);
    };
    const outcome = settleJournal(raw, page.local);
    page.local.getItem = read;
    return { outcome, save: loadProgress("normal", page.local)!, left };
  }
  it("保存が割り込んだら、最新を読み直してもう一度判定する", () => {
    const { outcome, save, left } = interrupted(2);
    expect(left).toBe(0);
    expect(outcome.kind).toBe("recovered");
    // 別の画面の更新（5コイン×2）も、戦果の100コインも残る。
    expect(save.coins).toBe(110);
    expect(save.receipts).toContain("a");
  });
  it("割り込みが続けば3回で止め、控えを失わず、後で試せる", () => {
    const { outcome, save, left } = interrupted(9);
    expect(left).toBe(6);
    expect(outcome.kind).toBe("failed");
    expect(save.coins).toBe(15);
    expect(save.receipts).toEqual([]);
  });
});
