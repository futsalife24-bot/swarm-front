import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buddyLevel,
  chooseStarterBuddy,
  type BuddyId,
} from "../src/shared/buddy-progression";
import { grantGearWin } from "../src/shared/gear-ledger";
import { makeWeapon } from "../src/shared/progression";
import {
  allWeapons,
  appendCollected,
  chooseReward,
  creditedPowder,
  dismantle,
  freshProgress,
  grantResult,
  loadProgress,
  newSaveKey,
  persistProgress,
  prepareChoice,
  SaveConflictError,
  validateProgress,
  type ProgressSave,
} from "../src/client/progression-save";
import { ensureSaveEpoch, SAVE_EPOCH_KEY } from "../src/client/save-epoch";
import {
  judgeRecovery,
  recoverUnsavedResult,
  RecoveryHeldError,
  type RecoveryIssue,
} from "../src/client/save-recovery";
import { memoryLocal } from "./supply-harness";

const rng = () => 0.5;
const finish = (
  save: ProgressSave,
  run: string,
  stage: number,
  extra: Partial<Parameters<typeof grantResult>[1]> = {},
) =>
  grantResult(
    save,
    {
      run,
      stage,
      difficulty: "normal",
      win: true,
      time: 60,
      kills: 10,
      missions: [true, false, false],
      weapons: [],
      collected: 0,
      buddyId: save.buddies?.selected ?? null,
      ...extra,
    },
    rng,
  );
const settle = (save: ProgressSave) =>
  chooseReward(prepareChoice(save, rng), false);
/** ST1をクリアして相棒を選び、ST2へ出る直前の保存。 */
function beforeStage2(buddy: BuddyId = "tatara") {
  const store = memoryLocal();
  const save = settle(finish(freshProgress("normal"), "st1", 1));
  save.buddies = chooseStarterBuddy(save.buddies!, buddy);
  persistProgress(save, store);
  return { store, base: loadProgress("normal", store)! };
}
/** 別の画面が先に保存する。ロックと所持コインだけが変わる。 */
function saveElsewhere(store: ReturnType<typeof memoryLocal>) {
  const other = loadProgress("normal", store)!;
  other.coins += 50;
  other.locks = [other.inventory[0].id];
  persistProgress(other, store);
  return other;
}
const rewards = (save: ProgressSave) => ({
  coins: save.coins,
  powder: save.powder,
  points: save.points,
  materials: save.materials,
  missions: save.missions,
  weekly: save.weeklyPending,
  gear: save.gear,
  tickets: save.buddies!.tickets,
  fragments: save.buddies!.fragments,
  runs: save.buddies!.runs,
  xp: save.buddies!.owned.tatara?.xp,
});

describe("保存が重なったST2勝利の復旧", () => {
  it("相棒の経験値・募集券・欠片・武装片まで、通常の保存と同じだけ受け取る", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    const normal = rewards(pending);
    expect(normal).toMatchObject({ xp: 120, tickets: 4, fragments: 2, powder: 7 });

    const other = saveElsewhere(store);
    expect(() => persistProgress(pending, store)).toThrow(SaveConflictError);
    const recovered = recoverUnsavedResult(base, pending, store);
    expect(rewards(recovered)).toEqual({ ...normal, coins: normal.coins + 50 });
    expect(buddyLevel(recovered.buddies!.owned.tatara!)).toBe(3);
    // 別の画面の更新は残る。
    expect(recovered.locks).toEqual(other.locks);
    // 同じ控えを何度反映しても増えない。
    expect(recoverUnsavedResult(base, pending, store)).toEqual(recovered);
    expect(loadProgress("normal", store)).toEqual(recovered);
  });

  it("続けて保存が重なっても、追加回収の武装片を1回だけ足す", () => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2);
    persistProgress(won, store);
    const collected = appendCollected(won, [], 1);
    expect(rewards(collected).powder).toBe(8);

    saveElsewhere(store);
    const first = recoverUnsavedResult(won, collected, store);
    expect(rewards(first)).toEqual({
      ...rewards(collected),
      coins: collected.coins + 50,
    });
    expect(first.result).toMatchObject({ powderCollected: 1, powder: 5 });

    // もう一度重なり、確定まで進んだ控え（別の識別）を反映しても増えない。
    saveElsewhere(store);
    const again = recoverUnsavedResult(won, settle(collected), store);
    expect(rewards(again)).toEqual({
      ...rewards(collected),
      coins: collected.coins + 100,
    });
  });

  it("勝利の復旧後に残りの回収が届いても、差の1個だけを足す", () => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2, { powderCollected: 2 });
    saveElsewhere(store);
    expect(recoverUnsavedResult(base, won, store).powder).toBe(9);
    const more = appendCollected(won, [], 1);
    expect(recoverUnsavedResult(base, more, store).powder).toBe(10);
    expect(recoverUnsavedResult(base, more, store).powder).toBe(10);
    // 古い控えへ戻っても減らず、増えない。
    expect(recoverUnsavedResult(base, won, store).powder).toBe(10);
  });

  it("次の戦果に替わった後の追加回収は、足さずに保留し、保存を変えない", () => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2);
    persistProgress(won, store);
    const pending = appendCollected(won, [], 1);
    persistProgress(finish(settle(won), "st1-again", 1), store);
    for (const journal of [pending, settle(pending)])
      expect(expectRefused(store, "hold", won, journal)).toContain(
        "古い受領履歴",
      );
  });

  it("別の画面で済んでいる追加回収は、次の戦果に替わった後でも済とする", () => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2);
    persistProgress(won, store);
    const pending = appendCollected(won, [], 1);
    persistProgress(finish(settle(pending), "st1-again", 1), store);
    const raw = store.getItem(KEY);
    for (const journal of [pending, settle(pending)])
      recoverUnsavedResult(won, journal, store);
    expect(store.getItem(KEY)).toBe(raw);
  });

  it("相棒の分が抜けた旧版の復旧を、残った控えから1回だけ補う", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    // 旧版は受領・コイン・武装片を入れ、相棒だけを入れなかった。
    const old = structuredClone(pending);
    old.buddies = structuredClone(base.buddies);
    old.result!.choice = "normal";
    old.result!.collectionDone = true;
    old.receipts.push('recovery:["st2",[],"pending",false]');
    persistProgress(old, store);
    const recovered = recoverUnsavedResult(base, pending, store);
    expect(rewards(recovered)).toEqual(rewards(pending));
    expect(recoverUnsavedResult(base, pending, store)).toEqual(recovered);
  });

  it("相棒の導入前に作られた控えでも止まらず、募集券は受け取る", () => {
    const { store, base: current } = beforeStage2();
    const base = structuredClone(current);
    delete base.buddies;
    const pending = finish(base, "st2", 2);
    delete pending.buddies;
    delete pending.result!.buddyId;
    delete pending.result!.powderCollected;
    const recovered = recoverUnsavedResult(base, pending, store);
    expect(rewards(recovered)).toMatchObject({ tickets: 4, xp: 0, powder: 7 });
  });

  it("オリハのレベルが上がった時の演出予約も、通常の保存と同じに残す", () => {
    const { store, base } = beforeStage2("oriha");
    const recovered = recoverUnsavedResult(base, finish(base, "st2", 2), store);
    expect(recovered.buddies!.care!.oriha!.celebrationPending).toBe(true);
  });

  it("敗北の復旧では相棒を育てず、出撃の記録だけを1回残す", () => {
    const { store, base } = beforeStage2();
    const lost = finish(base, "lost", 2, {
      win: false,
      missions: [false, false, false],
    });
    saveElsewhere(store);
    recoverUnsavedResult(base, lost, store);
    const recovered = recoverUnsavedResult(base, lost, store);
    expect(rewards(recovered)).toEqual({
      ...rewards(lost),
      coins: lost.coins + 50,
    });
    expect(recovered.buddies!.runs.filter((run) => run === "lost")).toHaveLength(1);
  });
});

type Store = ReturnType<typeof memoryLocal>;
const KEY = newSaveKey("normal");
const weapon = (id: string) =>
  makeWeapon(
    id,
    "rifle",
    2,
    { power: 3, reload: 2, range: 1, rate: 1 },
    false,
    50,
  );
/** 検査を通る保存を、そのまま端末へ置く。旧版や一部欠けた記録の再現に使う。 */
const place = (store: Store, save: ProgressSave) =>
  store.setItem(KEY, JSON.stringify(validateProgress(structuredClone(save))));
/** 適用されず、理由の種類が合い、保存本文が1文字も変わらない。 */
function expectRefused(
  store: Store,
  kind: "hold" | "reject",
  base: ProgressSave,
  pending: ProgressSave,
  issued?: RecoveryIssue,
) {
  const raw = store.getItem(KEY);
  let error: unknown;
  try {
    recoverUnsavedResult(base, pending, store, issued);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(RecoveryHeldError);
  expect((error as RecoveryHeldError).kind).toBe(kind);
  expect(store.getItem(KEY)).toBe(raw);
  return (error as Error).message;
}

describe("受領記録が一部だけ残る保存", () => {
  it("R2 相棒の台帳だけが欠け、旧版の印も無ければ、経験値を足さずに保留する", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    // 経験値120は入っているのに、作戦の記録だけが抜けている。
    const latest = structuredClone(pending);
    latest.buddies!.runs = latest.buddies!.runs.filter((run) => run !== "st2");
    place(store, latest);
    expect(expectRefused(store, "hold", base, pending)).toContain("相棒");
    expect(loadProgress("normal", store)!.buddies!.owned.tatara!.xp).toBe(120);
  });

  it("旧版の印があっても、その後に相棒の記録が動いていれば補わない", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    const latest = structuredClone(pending);
    latest.buddies = structuredClone(base.buddies);
    latest.result!.choice = "normal";
    latest.result!.collectionDone = true;
    latest.receipts.push('recovery:["st2",[],"pending",false]');
    // 印の後の出撃で、相棒が育っている。
    place(store, finish(latest, "st1-again", 1));
    expect(expectRefused(store, "hold", base, pending)).toContain("相棒");
  });

  it("R7 武器の台帳に戦闘が無く、知らない武器を含む控えは、例外なく保留する", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2, { weapons: [weapon("unknown")] });
    const latest = finish(settle(finish(base, "st2", 2)), "later", 1);
    delete latest.weaponReceipts;
    delete latest.result;
    place(store, latest);
    expect(expectRefused(store, "hold", base, pending)).toContain(
      "古い受領履歴",
    );
  });

  it.each([
    [
      "相棒",
      (save: ProgressSave) => {
        save.buddies!.runs.push("st2");
      },
    ],
    [
      "武器の作戦",
      (save: ProgressSave) => {
        save.weaponReceipts!.runs.push("st2");
      },
    ],
    [
      "武器",
      (save: ProgressSave) => {
        save.weaponReceipts!.ids.push("drop");
      },
    ],
    [
      "復旧した武器",
      (save: ProgressSave) => {
        save.receipts.push('recovery-weapon:["st2","drop"]');
      },
    ],
    [
      "武装片",
      (save: ProgressSave) => {
        save.receipts.push("recovery-powder:0:st2");
      },
    ],
    [
      "旧版の復旧",
      (save: ProgressSave) => {
        save.receipts.push('recovery:["st2",["drop"],"pending",false]');
      },
    ],
  ])("R8 未受領なのに%sの台帳にだけある戦果は、付与せず保留する", (_label, mark) => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2, { weapons: [weapon("drop")] });
    const latest = loadProgress("normal", store)!;
    mark(latest);
    place(store, latest);
    expect(expectRefused(store, "hold", base, pending)).toContain("一部だけ");
  });
});

describe("控えの値が欠けている時", () => {
  it("R3 同行した相棒が書かれていない控えを受け取らず、後から来た正しい控えで満額にする", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    const broken = structuredClone(pending);
    delete broken.result!.buddyId;
    expectRefused(store, "reject", base, broken);
    const missing = structuredClone(pending);
    delete missing.buddies;
    expectRefused(store, "reject", base, missing);
    expect(rewards(recoverUnsavedResult(base, pending, store))).toEqual(
      rewards(pending),
    );
  });

  it("R4 合計の表示が欠けていても、回収数どおりの額を付けて同じ数を記録する", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2, { powderCollected: 2 });
    delete pending.result!.powder;
    const recovered = recoverUnsavedResult(base, pending, store);
    expect(recovered.powder).toBe(9);
    expect(creditedPowder(recovered, "st2")).toBe(2);
    expect(recoverUnsavedResult(base, pending, store).powder).toBe(9);
  });

  it("R5 回収数が欠けた控えは途中の額を付けずに拒否し、完全な控えで全額を1回で付ける", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2, { powderCollected: 2 });
    const unknown = structuredClone(pending);
    delete unknown.result!.powderCollected;
    delete unknown.result!.powder;
    expectRefused(store, "reject", base, unknown);
    expect(recoverUnsavedResult(base, pending, store).powder).toBe(9);
    expectRefused(store, "reject", base, unknown);
  });

  it("R6 復旧した後に届いた武器1丁と武装片1個だけを足し、解体した武器を戻さない", () => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2, { weapons: [weapon("first")] });
    recoverUnsavedResult(base, won, store);
    const more = appendCollected(won, [weapon("late")], 1);
    const added = recoverUnsavedResult(base, more, store);
    const count = (save: ProgressSave, id: string) =>
      allWeapons(save).filter((w) => w.id === id).length;
    expect([count(added, "first"), count(added, "late")]).toEqual([1, 1]);
    expect(added.powder).toBe(8);
    expect(added.buddies!.owned.tatara!.xp).toBe(120);
    expect(recoverUnsavedResult(base, more, store)).toEqual(added);
    // 本人が両方を解体した後に、同じ控えがもう一度届いた。
    const left = dismantle(added, ["first", "late"]);
    persistProgress(left, store);
    const again = recoverUnsavedResult(base, more, store);
    expect([count(again, "first"), count(again, "late")]).toEqual([0, 0]);
    expect(again.powder).toBe(left.powder);
  });

  it.each([
    ["難易度の欠落", { difficulty: undefined }],
    ["不明な難易度", { difficulty: "expert" }],
    ["難易度がnull", { difficulty: null }],
    ["難易度が数値", { difficulty: 1 }],
    ["難易度がオブジェクト", { difficulty: {} }],
    ["存在しない面", { stage: 99 }],
    ["文字列の面", { stage: "2" }],
    ["勝敗の欠落", { win: undefined }],
    ["達成の形の違い", { missions: [true] }],
    ["作戦IDの欠落", { run: "" }],
  ])("R11 %sの控えは反映せず、今の保存で遊び続けられる", (_label, broken) => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    Object.assign(pending.result!, broken);
    expectRefused(store, "reject", base, pending);
    const next = finish(loadProgress("normal", store)!, "next", 2);
    persistProgress(next, store);
    expect(loadProgress("normal", store)!.receipts).toContain("next");
  });
});

describe("第6稿: 控えの自己証明と、足してよい根拠", () => {
  const issuedNow = (store: Store): RecoveryIssue => ({
    key: KEY,
    epoch: ensureSaveEpoch(store, KEY),
  });
  const owned = (save: ProgressSave, id: string) =>
    allWeapons(save).filter((w) => w.id === id).length;
  /** 復旧で武装片2個と武器1丁を受け取り、解体し、次の戦闘を終えた保存。 */
  function replaced() {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2);
    recoverUnsavedResult(base, won, store);
    const more = appendCollected(won, [weapon("late")], 2);
    const full = recoverUnsavedResult(base, more, store);
    expect([full.powder, owned(full, "late")]).toEqual([9, 1]);
    persistProgress(dismantle(full, ["late"]), store);
    persistProgress(finish(loadProgress("normal", store)!, "later", 1), store);
    return { store, base, more, latest: loadProgress("normal", store)! };
  }

  it("置換後でも、全部の受領記録が残っていれば済とする", () => {
    const { store, base, more } = replaced();
    const raw = store.getItem(KEY);
    recoverUnsavedResult(base, more, store);
    expect(store.getItem(KEY)).toBe(raw);
  });
  it.each([
    [
      "V1 最新の武装片の累計",
      (s: ProgressSave) => {
        s.receipts = s.receipts.filter((id) => id !== "recovery-powder:2:st2");
        // 古い累計は残っている。これを「まだ0個しか受け取っていない」と読まない。
        expect(s.receipts).toContain("recovery-powder:0:st2");
      },
    ],
    [
      "V2 解体した武器のID",
      (s: ProgressSave) => {
        s.receipts = s.receipts.filter(
          (id) => id !== 'recovery-weapon:["st2","late"]',
        );
        s.weaponReceipts!.ids = s.weaponReceipts!.ids.filter(
          (id) => id !== "late",
        );
      },
    ],
  ])("%sだけが欠け、次の戦果に替わっていれば、足さずに保留する", (_label, lose) => {
    const { store, base, more, latest } = replaced();
    lose(latest);
    place(store, latest);
    expect(expectRefused(store, "hold", base, more)).toContain("古い受領履歴");
    expect(owned(loadProgress("normal", store)!, "late")).toBe(0);
  });

  it("V3 相棒の記入だけがnullの控えは拒否し、完全な控えで経験値120を受け取る", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    const broken = structuredClone(pending);
    broken.result!.buddyId = null;
    expectRefused(store, "reject", base, broken);
    expect(rewards(recoverUnsavedResult(base, pending, store))).toEqual(
      rewards(pending),
    );
  });

  it("V4 3-A初勝利の武器一覧だけが空の控えは拒否し、完全な控えで3丁とも受け取る", () => {
    const store = memoryLocal();
    let save = freshProgress("normal");
    for (const stage of [1, 2, 3]) save = settle(finish(save, `st${stage}`, stage));
    save.branch = true;
    persistProgress(save, store);
    const base = loadProgress("normal", store)!;
    const pending = finish(base, "alt", 21);
    const ids = [0, 1, 2].map((i) => `alt-first-${i}`);
    expect(pending.result!.weapons.map((w) => w.id)).toEqual(ids);
    for (const kept of [0, 2]) {
      const broken = structuredClone(pending);
      broken.result!.weapons = broken.result!.weapons.slice(0, kept);
      expectRefused(store, "reject", base, broken);
    }
    const recovered = recoverUnsavedResult(base, pending, store);
    expect(ids.map((id) => owned(recovered, id))).toEqual([1, 1, 1]);
    expect(recovered.coins).toBe(pending.coins);
    expect(recoverUnsavedResult(base, pending, store)).toEqual(recovered);
  });

  it("別の画面で3-Aの初回クリアが済んでいれば、初回報酬を付けず、繰り返しても済とする", () => {
    const store = memoryLocal();
    let save = freshProgress("normal");
    for (const stage of [1, 2, 3]) save = settle(finish(save, `st${stage}`, stage));
    save.branch = true;
    persistProgress(save, store);
    const base = loadProgress("normal", store)!;
    persistProgress(settle(finish(base, "first", 21)), store);
    const second = finish(base, "alt", 21);
    const recovered = recoverUnsavedResult(base, second, store);
    expect(owned(recovered, "alt-first-0")).toBe(0);
    expect(recoverUnsavedResult(base, second, store)).toEqual(recovered);
  });

  it("V5 旧版の印があっても、募集券と欠片だけが入っていれば補わない", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    const latest = structuredClone(pending);
    latest.buddies = {
      ...structuredClone(base.buddies!),
      tickets: pending.buddies!.tickets,
      fragments: pending.buddies!.fragments,
    };
    latest.result!.choice = "normal";
    latest.result!.collectionDone = true;
    latest.receipts.push('recovery:["st2",[],"pending",false]');
    place(store, latest);
    expect(expectRefused(store, "hold", base, pending)).toContain("相棒");
  });

  it("V6 第4稿の形式の印だけが残っていれば、未受領とは言わずに保留する", () => {
    const { store, base } = beforeStage2();
    const latest = loadProgress("normal", store)!;
    latest.receipts.push('recovery:[2,"st2",[],0]');
    place(store, latest);
    expect(
      expectRefused(store, "hold", base, finish(base, "st2", 2)),
    ).toContain("一部だけ");
  });

  it.each([
    ["null", { epoch: null }],
    ["欠落", {}],
    ["数値", { epoch: 1 }],
    ["空", { epoch: "" }],
  ])("V7 今の形式の控えで履歴の印が%sなら、受領記録がつながっていても保留する", (_label, mark) => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    const issued = { key: KEY, ...mark } as RecoveryIssue;
    expect(expectRefused(store, "hold", base, pending, issued)).toContain(
      "履歴",
    );
    expect(
      recoverUnsavedResult(base, pending, store, issuedNow(store)).receipts,
    ).toContain("st2");
  });

  it.each([
    ["V8 難易度だけが中難易度", { difficulty: "medium" as const }],
    ["V9 勝利なのに達成の1つ目が無い", { missions: [false, false, false] }],
    ["達成が多い", { missions: [true, true, true] }],
    ["面だけが違う", { stage: 1 }],
    ["初回の申告が違う", { first: false }],
    ["コインの申告が違う", { coins: 999 }],
    ["初回コインの申告がある", { firstCoins: 500 }],
    ["回収数の申告が多い", { powderCollected: 5, powder: 9 }],
    ["知らない武器の申告がある", { weapons: [weapon("extra")] }],
    ["敗北になっている", { win: false, coins: 0, powder: 0 }],
  ])("%s控えは、保存の増え方と合わないため拒否する", (_label, change) => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    const broken = structuredClone(pending);
    Object.assign(broken.result!, change);
    expectRefused(store, "reject", base, broken);
    expect(rewards(recoverUnsavedResult(base, pending, store))).toEqual(
      rewards(pending),
    );
  });
  it("残高の側だけを書き換えた控えも拒否する", () => {
    const { store, base } = beforeStage2();
    for (const change of [
      (s: ProgressSave) => (s.coins += 1),
      (s: ProgressSave) => (s.powder += 1),
      (s: ProgressSave) => (s.points += 1),
      (s: ProgressSave) => (s.materials += 1),
      (s: ProgressSave) => (s.branch = true),
      (s: ProgressSave) => (s.buddies!.tickets += 1),
      (s: ProgressSave) => (s.missions["3:normal"] = [true, false, false]),
      (s: ProgressSave) => s.pending.push({ ...weapon("extra"), acquired: 99 }),
    ]) {
      const broken = finish(base, "st2", 2);
      change(broken);
      expectRefused(store, "reject", base, broken);
    }
  });

  it.each([["相棒なし", null], ["タタラ", "tatara"]] as const)(
    "N1 初見の一周（%s）は、保存が毎回重なっても3戦とも全額を受け取る",
    (_label, buddy) => {
      const store = memoryLocal();
      persistProgress(freshProgress("normal"), store);
      const powder: number[] = [],
        xp: number[] = [];
      for (const stage of [1, 2, 3]) {
        const base = loadProgress("normal", store)!;
        const issued = issuedNow(store);
        const pending = finish(base, `run-${stage}`, stage);
        if (stage === 3) pending.branch = true;
        const other = loadProgress("normal", store)!;
        other.coins += 50;
        persistProgress(other, store);
        expect(() => persistProgress(pending, store)).toThrow(SaveConflictError);
        const saved = recoverUnsavedResult(base, pending, store, issued);
        expect(rewards(saved)).toEqual({
          ...rewards(pending),
          coins: pending.coins + 50,
        });
        expect(saved.branch).toBe(stage === 3);
        expect(recoverUnsavedResult(base, pending, store, issued)).toEqual(saved);
        powder.push(saved.powder);
        if (buddy)
          xp.push(
            (saved.buddies!.owned[buddy]?.xp ?? 0) -
              (base.buddies?.owned[buddy]?.xp ?? 0),
          );
        if (buddy && stage === 1) {
          saved.buddies = chooseStarterBuddy(saved.buddies!, buddy);
          persistProgress(saved, store);
        }
      }
      expect(powder).toEqual([3, 7, 12]);
      if (buddy) expect(xp).toEqual([0, 120, 130]);
    },
  );
});

describe("控えと保存の進行の一致", () => {
  const issuedNow = (store: Store): RecoveryIssue => ({
    key: KEY,
    epoch: ensureSaveEpoch(store, KEY),
  });
  /** 初勝利の前に始まった進行。受領記録がまだ1件も無い。 */
  function brandNew() {
    const store = memoryLocal();
    persistProgress(freshProgress("normal"), store);
    const base = loadProgress("normal", store)!;
    return { store, base, pending: finish(base, "st1", 1) };
  }

  it("R9 相棒が別の子に替わった保存には反映しない", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    const other = loadProgress("normal", store)!;
    other.buddies = chooseStarterBuddy(
      finish(freshProgress("normal"), "st1", 1).buddies!,
      "yosuga",
    );
    // 本人がクラウドの別の進行を選んだ後の状態。
    persistProgress(other, store, true);
    expect(expectRefused(store, "reject", base, pending)).toContain(
      "別の進行",
    );
  });

  it("R9 出撃前の受領記録を持たない保存には反映しない", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    const other = freshProgress("normal");
    other.revision = base.revision! + 5;
    place(store, other);
    expect(expectRefused(store, "reject", base, pending)).toContain(
      "別の進行",
    );
  });

  it("R9 中身が続きに見えても、履歴の印が違えば反映しない", () => {
    const { store, base } = beforeStage2();
    const issued = issuedNow(store);
    const pending = finish(base, "st2", 2);
    persistProgress(loadProgress("normal", store)!, store, true);
    expect(expectRefused(store, "reject", base, pending, issued)).toContain(
      "別の進行",
    );
    expectRefused(store, "reject", base, pending, { key: "other", epoch: null });
  });

  it("R9 初勝利の前でも、同じ進行なら反映し、作り直した進行には反映しない", () => {
    const same = brandNew();
    const issued = issuedNow(same.store);
    saveElsewhereCoins(same.store);
    expect(
      recoverUnsavedResult(same.base, same.pending, same.store, issued).receipts,
    ).toContain("st1");

    const other = brandNew();
    const old = issuedNow(other.store);
    other.store.removeItem(KEY);
    persistProgress(freshProgress("normal"), other.store);
    expect(
      expectRefused(other.store, "reject", other.base, other.pending, old),
    ).toContain("別の進行");
  });

  it("初勝利の前で履歴が判らない控えは、付与せず保留する", () => {
    const { store, base, pending } = brandNew();
    expectRefused(store, "hold", base, pending);
    expectRefused(store, "hold", base, pending, { key: KEY, epoch: null });
    // 印が壊れて読めなくなった。
    const issued = issuedNow(store);
    store.setItem(SAVE_EPOCH_KEY, "{");
    expectRefused(store, "hold", base, pending, issued);
  });

  it("R10 履歴の印が無い前版の控えも、受領記録がつながっていれば反映する", () => {
    const { store, base } = beforeStage2();
    saveElsewhere(store);
    const pending = finish(base, "st2", 2);
    expect(recoverUnsavedResult(base, pending, store).receipts).toContain("st2");
  });

  it("端末から保存が消えていれば、作り直さずに保留する", () => {
    const { store, base } = beforeStage2();
    store.removeItem(KEY);
    expect(() =>
      recoverUnsavedResult(base, finish(base, "st2", 2), store),
    ).toThrow("最新の保存が見つかりません");
    expect(store.getItem(KEY)).toBeNull();
  });

  /** 相棒を選ぶ前の保存でも使える、別の画面の更新。 */
  function saveElsewhereCoins(store: Store) {
    const other = loadProgress("normal", store)!;
    other.coins += 50;
    persistProgress(other, store);
  }
});

describe("R12 別の戦果を受け取る途中の保存", () => {
  it("その戦果を残したまま反映し、続きの回収も確定もできる", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    const other = finish(base, "elsewhere", 1);
    expect(other.result).toMatchObject({ choice: "pending", collectionDone: false });
    persistProgress(other, store);
    const recovered = recoverUnsavedResult(base, pending, store);
    expect(recovered.result).toEqual(other.result);
    expect(recovered.receipts).toContain("st2");
    const done = settle(appendCollected(recovered, [], 1));
    persistProgress(done, store);
    expect(loadProgress("normal", store)!.result!.choice).toBe("normal");
  });
  it("競合からの復帰と起動は、回収途中を扱う同じ入口を使い、開けてから案内を閉じる", () => {
    const app = readFileSync("src/client/playtest-app.ts", "utf8");
    const part = (from: string, to: string) =>
      app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));
    const home = part("\nfunction home()", "\nfunction beginProgress()");
    expect(home).toContain("save.result.collectionDone");
    expect(home).toContain("prepareChoice(save");
    const resume = part("const resumeWith =", "const attempt =");
    expect(resume).toContain("home();");
    expect(resume.indexOf("d.close();")).toBeGreaterThan(
      resume.indexOf("home();"),
    );
    expect(part("\nfunction loadMode(", "\nfunction onboard()")).toContain(
      "home();\n    showPendingOutcome(unsaved);",
    );
  });
});

describe("R14 受領台帳の欠け方の総当たり", () => {
  const LEDGERS = ["受領", "相棒", "武器", "武装片"] as const;
  const DROP = "drop";
  const JOURNALS: [string, (pending: ProgressSave) => void][] = [
    ["完全", () => {}],
    [
      "回収数なし",
      (p) => {
        delete p.result!.powderCollected;
        delete p.result!.powder;
      },
    ],
    [
      "合計なし",
      (p) => {
        delete p.result!.powder;
      },
    ],
    [
      "同行した相棒なし",
      (p) => {
        delete p.result!.buddyId;
      },
    ],
    [
      "相棒の記録なし",
      (p) => {
        delete p.buddies;
        delete p.result!.buddyId;
      },
    ],
    [
      "武器なし",
      (p) => {
        p.result!.weapons = [];
      },
    ],
    [
      "同行した相棒がnull",
      (p) => {
        p.result!.buddyId = null;
      },
    ],
    [
      "難易度違い",
      (p) => {
        p.result!.difficulty = "medium";
      },
    ],
    [
      "達成なし",
      (p) => {
        p.result!.missions = [false, false, false];
      },
    ],
  ];
  /** 台帳ごとの状態。「報酬だけ」は、受け取ったのに記録が抜けた保存。 */
  const NONE = 0,
    BOTH = 1,
    REWARD = 2;
  const MARKS: [string, string | null][] = [
    ["旧印なし", null],
    ["旧形式の印", `recovery:${JSON.stringify(["st2", [DROP], "pending", false])}`],
    ["第4稿形式の印", `recovery:${JSON.stringify([2, "st2", [DROP], 2])}`],
  ];
  /** 実際に入っている報酬。dismantled は、受け取って解体した武器の数。 */
  const amounts = (save: ProgressSave, dismantled = 0) => ({
    ...rewards(save),
    missions: undefined,
    weekly: save.weeklyPending?.filter((run) => run === "st2").length ?? 0,
    gear: save.gear?.earned ?? 0,
    runs: save.buddies!.runs.filter((run) => run === "st2").length,
    drops: allWeapons(save).filter((w) => w.id === DROP).length + dismantled,
  });
  /** 状態の組合せどおりの保存。表示中の戦果には、実際に入った分だけを書く。 */
  function build(
    base: ProgressSave,
    full: ProgressSave,
    states: number[],
    mark: string | null,
    shown: boolean,
  ) {
    let next = structuredClone(base);
    const [receipt, buddy, weapons, powder] = states;
    if (receipt !== NONE) {
      next.coins = full.coins;
      next.powder += 4;
      next.points = full.points;
      next.materials = full.materials;
      next.missions = structuredClone(full.missions);
    }
    if (receipt === BOTH) {
      next.receipts.push("st2");
      next.weeklyPending = structuredClone(full.weeklyPending);
      next = grantGearWin(next, "st2");
    }
    if (buddy !== NONE) next.buddies = structuredClone(full.buddies);
    if (buddy === REWARD)
      next.buddies!.runs = next.buddies!.runs.filter((run) => run !== "st2");
    if (weapons === BOTH) {
      next.inventory.push(
        structuredClone(full.inventory.find((w) => w.id === DROP)!),
      );
      next.weaponReceipts = {
        ids: [...next.weaponReceipts!.ids, DROP],
        runs: [...next.weaponReceipts!.runs, "st2"],
      };
    }
    if (powder !== NONE) next.powder += 2;
    if (powder === BOTH) next.receipts.push("recovery-powder:2:st2");
    if (mark) next.receipts.push(mark);
    if (shown)
      next.result = {
        ...structuredClone(full.result!),
        weapons: weapons === NONE ? [] : structuredClone(full.result!.weapons),
        powderCollected: powder === NONE ? 0 : 2,
        powder: powder === NONE ? 4 : 6,
        choice: "normal",
        collectionDone: true,
      };
    return next;
  }
  /** 完全な控えへの結論。根拠は「受領」「表示中の戦果」「痕跡」だけで決まる。 */
  function expected(states: number[], marked: number, shown: boolean) {
    const [receipt, buddy, weapons, powder] = states;
    if (receipt !== BOTH)
      return states.every((s) => s === NONE) && !marked ? "apply" : "hold";
    const buddyMissing = buddy === NONE && marked === 1 && shown;
    if (buddy !== BOTH && !buddyMissing) return "hold";
    if (!shown) return weapons === BOTH && powder === BOTH ? "done" : "hold";
    // 勝利の時からある武器（回収数0の1丁）が、表示中の戦果に無い。正規の受取りでは作れない
    // 欠けた戦果なので、足す根拠にしない（第7稿 K1）。
    if (weapons === NONE) return "hold";
    return buddyMissing || powder === NONE ? "apply" : "done";
  }
  const states = Array.from({ length: 81 }, (_, n) =>
    LEDGERS.map((_, i) => Math.floor(n / 3 ** i) % 3),
  );
  const groups = JOURNALS.flatMap(([journal, change]) =>
    [true, false].map((shown) => ({ journal, change, shown })),
  );

  it.each(groups.map((g) => [g.journal, g.shown ? "表示中" : "置換後", g] as const))(
    "V11 控え=%s／戦果=%s: 4台帳×3状態×旧印3種で、過払い・半端な変更・二重適用・止めすぎが無い",
    (_journal, _shown, { journal, change, shown }) => {
      const { store, base } = beforeStage2();
      const original = store.getItem(KEY)!;
      const full = finish(base, "st2", 2, {
        weapons: [weapon(DROP)],
        powderCollected: 2,
      });
      const pending = structuredClone(full);
      change(pending);
      const limit = amounts(full);
      const whole = journal === "完全" || journal === "合計なし";
      const seen = { apply: 0, done: 0, hold: 0, reject: 0, impossible: 0, blind: 0 };
      for (const state of states)
        for (const [marked, [markName, mark]] of MARKS.entries()) {
          const label = `${LEDGERS.map((name, i) => `${name}${["なし", "あり", "報酬だけ"][state[i]]}`).join("・")}／${markName}`;
          store.setItem(KEY, original);
          try {
            place(store, build(base, full, state, mark, shown));
          } catch {
            // 受領の無い戦果が表示中の保存は、読込みの検査を通らず、生まれない。
            expect(shown && state[0] !== BOTH, label).toBe(true);
            seen.impossible++;
            continue;
          }
          // 記録が1つも無く残高だけがある保存は、端末の保存からは見分けられない（保証の外）。
          if (!shown && !mark && !state.includes(BOTH) && state.includes(REWARD)) {
            seen.blind++;
            continue;
          }
          const raw = store.getItem(KEY);
          const latest = loadProgress("normal", store)!;
          const dismantled = state[2] === REWARD ? 1 : 0;
          const before = amounts(latest, dismantled);
          const { kind } = judgeRecovery(base, pending, latest, { epoch: null });
          seen[kind]++;
          expect(kind, label).toBe(
            whole ? expected(state, marked, shown) : "reject",
          );
          if (kind === "hold" || kind === "reject") {
            expectRefused(store, kind, base, pending);
            continue;
          }
          const after = amounts(
            recoverUnsavedResult(base, pending, store),
            dismantled,
          );
          // 適用でも済でも、合計は正規額ちょうど。済なら1文字も変えない。
          expect(after, label).toEqual(limit);
          if (kind === "done") {
            expect(before, label).toEqual(limit);
            expect(store.getItem(KEY), label).toBe(raw);
          }
          const saved = store.getItem(KEY);
          recoverUnsavedResult(base, pending, store);
          expect(store.getItem(KEY), label).toBe(saved);
        }
      expect(Object.values(seen).reduce((a, b) => a + b)).toBe(243);
      expect(seen.impossible).toBe(shown ? 162 : 0);
      expect(seen.blind).toBe(shown ? 0 : 15);
      if (whole) expect([seen.apply, seen.done]).toEqual(shown ? [12, 12] : [1, 3]);
    },
    30000,
  );
});

describe("第7稿: 表示中の戦果を根拠にする前の検査", () => {
  const owned = (save: ProgressSave, id: string) =>
    allWeapons(save).filter((w) => w.id === id).length;
  const judge = (base: ProgressSave, pending: ProgressSave, latest: ProgressSave) =>
    judgeRecovery(base, pending, latest, { epoch: null }).kind;
  /** 受領記録から、武器IDと復旧の印を取り除く。残高と戦果はそのまま。 */
  const forgetWeapon = (save: ProgressSave, id: string) => {
    save.weaponReceipts!.ids = save.weaponReceipts!.ids.filter((x) => x !== id);
    save.receipts = save.receipts.filter(
      (x) => !(x.startsWith("recovery") && x.includes(`"${id}"`)),
    );
    save.result!.weapons = save.result!.weapons.filter((w) => w.id !== id);
  };
  const INCOMPLETE = "表示中の戦果の一部が欠けている";

  it("W1 週間実績にだけ戦闘が残る保存へは、もう一度付けない", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2);
    // 受け取って同期した後、週間実績の他から戦闘の記録が失われた。報酬は入っている。
    const latest = structuredClone(pending);
    delete latest.result;
    latest.receipts = [...base.receipts];
    latest.weaponReceipts = structuredClone(base.weaponReceipts);
    latest.weeklyPending = [];
    latest.buddies!.runs = [...base.buddies!.runs];
    latest.weekly = {
      week: "2026-12-28",
      campaign: ["st2"],
      defense: [],
      claimed: [],
    };
    place(store, latest);
    expect(expectRefused(store, "hold", base, pending)).toContain("一部だけ");
    const saved = loadProgress("normal", store)!;
    expect([
      saved.coins,
      saved.powder,
      saved.buddies!.owned.tatara!.xp,
    ]).toEqual([220, 7, 120]);
  });

  it("W1* 受け取った保存で戦闘が現れる場所を1か所ずつだけ残しても、付与しない", () => {
    const RUN = "battle-x",
      DROP = `${RUN}-drop`;
    const { base } = beforeStage2();
    const pending = finish(base, RUN, 2, {
      weapons: [weapon(DROP)],
      powderCollected: 2,
    });
    // 版ごとの印と、同期後の週間実績まで、全種類の記録を持つ保存。
    const received = structuredClone(pending);
    // ギア片の印は、設定によって勝利の時に付いていることがある。二重に数えない。
    received.receipts = [
      ...received.receipts.filter((id) => !id.startsWith("gear-")),
      `recovery-powder:2:${RUN}`,
      `recovery-weapon:${JSON.stringify([RUN, DROP])}`,
      `recovery:${JSON.stringify([RUN, [DROP], "pending", false])}`,
      `recovery:${JSON.stringify([2, RUN, [DROP], 2])}`,
      `gear-win:18:${RUN}`,
    ];
    received.gear = { earned: 18 };
    received.weekly = {
      week: "2026-12-28",
      campaign: [RUN],
      defense: [],
      claimed: [],
    };
    const keys = Object.keys(received) as (keyof ProgressSave)[];
    const places = keys.filter((key) =>
      JSON.stringify(received[key])?.includes(RUN),
    );
    // 戦闘IDを持つ項目が増えたら、ここで落ちて traces() の見直しを促す。
    expect([...places].sort()).toEqual([
      "buddies",
      "inventory",
      "receipts",
      "result",
      "weaponReceipts",
      "weekly",
      "weeklyPending",
    ]);
    /** 残高だけが入り、戦闘の記録が1つも無い保存。 */
    const bare = () => ({
      ...structuredClone(base),
      coins: received.coins,
      powder: received.powder,
      points: received.points,
      materials: received.materials,
      missions: structuredClone(received.missions),
    });
    const only: [string, (save: ProgressSave) => void][] = [
      ...places
        .filter((key) => key !== "receipts")
        .map((key): [string, (save: ProgressSave) => void] => [
          key,
          (save) =>
            Object.assign(save, { [key]: structuredClone(received[key]) }),
        ]),
      ...(["ids", "runs"] as const).map(
        (key): [string, (save: ProgressSave) => void] => [
          `weaponReceipts.${key}`,
          (save) => {
            save.weaponReceipts![key] = [...received.weaponReceipts![key]];
          },
        ],
      ),
      ...received.receipts
        .filter((id) => id.includes(RUN))
        .map((id): [string, (save: ProgressSave) => void] => [
          id,
          (save) => {
            save.receipts.push(id);
            if (id.startsWith("gear-")) save.gear = { earned: 18 };
          },
        ]),
    ];
    expect(only).toHaveLength(6 + 2 + 6);
    for (const [label, keep] of only) {
      const latest = bare();
      keep(latest);
      expect(judge(base, pending, latest), label).toBe("hold");
    }
    // 1つも残っていなければ、端末の保存からは見分けられない（保証の外）。
    expect(judge(base, pending, bare())).toBe("apply");
  });

  it("W2 表示2丁・回収3の戦果を根拠に、解体した武器を戻さない", () => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2);
    const more = appendCollected(won, ["a", "b", "c"].map(weapon));
    const latest = dismantle(settle(more), ["c"]);
    forgetWeapon(latest, "c");
    place(store, latest);
    const saved = loadProgress("normal", store)!.result!;
    expect([saved.weapons.length, saved.collected]).toEqual([2, 3]);
    expect(expectRefused(store, "hold", base, more)).toContain(INCOMPLETE);
    expect(owned(loadProgress("normal", store)!, "c")).toBe(0);
  });

  it("K1 保証2丁と回収1丁のうち回収分だけが欠けた戦果も、数の大小に頼らず見分ける", () => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2, { weapons: ["g1", "g2"].map(weapon) });
    const more = appendCollected(won, [weapon("c")]);
    const latest = dismantle(settle(more), ["c"]);
    forgetWeapon(latest, "c");
    place(store, latest);
    const saved = loadProgress("normal", store)!.result!;
    // 武器数2は回収数1より多いため、大小の比較では欠けていないように見える。
    expect([saved.weapons.length, saved.collected]).toEqual([2, 1]);
    expect(expectRefused(store, "hold", base, more)).toContain(INCOMPLETE);
  });

  it("K2 控えを作った画面が見ていた回収分が消えた戦果へは、続きの回収を足さない", () => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2, { weapons: [weapon("g")] });
    const seen = appendCollected(won, [weapon("x")]);
    const more = appendCollected(seen, [weapon("y")]);
    const latest = settle(seen);
    // 武器と回収数がそろって戻ったため、保証分の数だけでは判らない。
    forgetWeapon(latest, "x");
    latest.result!.collected = 0;
    place(store, latest);
    expect(expectRefused(store, "hold", seen, more)).toContain(INCOMPLETE);
  });

  it.each([
    ["回収数", [], ["x", "y", "z"]],
    ["保証分を含む武器の数", ["g"], ["x", "y"]],
  ])("K3 足すと%sが3を超える戦果は、保留する", (_label, first, shown) => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2, { weapons: first.map(weapon) });
    place(store, settle(appendCollected(won, shown.map(weapon))));
    const more = appendCollected(won, [weapon("w")]);
    expect(expectRefused(store, "hold", won, more)).toContain(INCOMPLETE);
  });

  it("W3/K4 武装片の合計が欠け、回収数が0の戦果には、回収分を足し直さない", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2, { powderCollected: 2 });
    const latest = settle(pending);
    delete latest.result!.powder;
    latest.result!.powderCollected = 0;
    place(store, latest);
    expect(expectRefused(store, "hold", base, pending)).toContain(INCOMPLETE);
    expect(loadProgress("normal", store)!.powder).toBe(9);
  });

  it("P3-6/K5 ST4へ進んだ後は、ST3の控えにだけある分岐を反映しない", () => {
    const { store, base } = beforeStage2();
    persistProgress(settle(finish(base, "st2", 2)), store);
    const before = loadProgress("normal", store)!;
    const won = finish(before, "st3", 3);
    const pending = structuredClone(won);
    pending.branch = true;
    const shown = settle(won);
    persistProgress(shown, store);
    const raw = store.getItem(KEY)!;
    persistProgress(finish(loadProgress("normal", store)!, "st4", 4), store);
    expect(expectRefused(store, "hold", before, pending)).toContain("分岐");
    expect(loadProgress("normal", store)!.branch).toBe(false);
    // 表示中の間は、これまでどおり反映する。
    store.setItem(KEY, raw);
    const recovered = recoverUnsavedResult(before, pending, store);
    expect(recovered.branch).toBe(true);
    expect(recovered.powder).toBe(shown.powder);
  });

  it("回収の保存に失敗したまま基地へ戻り、同じ画面で再試行しても、回収分を1回だけ受け取る", () => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2);
    persistProgress(won, store);
    const pending = appendCollected(won, [weapon("late")], 1);
    // 基地へ戻る処理が、回収を締めて確定した。
    persistProgress(settle(won), store);
    const recovered = recoverUnsavedResult(won, pending, store);
    expect([owned(recovered, "late"), recovered.powder]).toEqual([1, 8]);
    expect(recovered.result!.collected).toBe(1);
    expect(recoverUnsavedResult(won, pending, store)).toEqual(recovered);
  });

  it("N2′ 回収2から3への保存が重なっても、武器と武装片を1つずつ1回だけ足す", () => {
    const { store, base } = beforeStage2();
    const two = appendCollected(
      finish(base, "st2", 2),
      ["a", "b"].map(weapon),
      1,
    );
    persistProgress(two, store);
    const three = appendCollected(two, [weapon("c")], 1);
    saveElsewhere(store);
    expect(() => persistProgress(structuredClone(three), store)).toThrow(
      SaveConflictError,
    );
    const recovered = recoverUnsavedResult(two, three, store);
    expect(["a", "b", "c"].map((id) => owned(recovered, id))).toEqual([1, 1, 1]);
    expect(recovered.powder).toBe(two.powder + 1);
    expect(recovered.result).toMatchObject({ collected: 3, powderCollected: 2 });
    expect(recoverUnsavedResult(two, three, store)).toEqual(recovered);
  });
});

describe("第7稿: 発行の前提までの自己証明", () => {
  const owned = (save: ProgressSave) =>
    allWeapons(save).filter((w) => w.id === "drop");
  const laser = () =>
    makeWeapon(
      "drop",
      "laser",
      2,
      { power: 3, reload: 2, range: 1, rate: 1 },
      false,
      50,
    );

  it("W4 同じIDでも、武器庫と戦果で中身が違う控えは拒否し、完全な控えで受け取る", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2, { weapons: [laser()] });
    const broken = structuredClone(pending);
    broken.result!.weapons = [weapon("drop")];
    expectRefused(store, "reject", base, broken);
    const recovered = recoverUnsavedResult(base, pending, store);
    expect(owned(recovered).map((w) => w.kind)).toEqual(["laser"]);
  });
  it("W4 追加回収の武器でも、中身の違いを拒否する", () => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2);
    persistProgress(won, store);
    const pending = appendCollected(won, [laser()]);
    const broken = structuredClone(pending);
    broken.result!.weapons = [weapon("drop")];
    expectRefused(store, "reject", won, broken);
    expect(
      owned(recoverUnsavedResult(won, pending, store)).map((w) => w.kind),
    ).toEqual(["laser"]);
  });
  it("項目の並びと受取り番号だけの違いでは、正規の控えを拒否しない", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "st2", 2, { weapons: [laser()] });
    const [w] = pending.result!.weapons;
    pending.result!.weapons = [
      {
        ...(Object.fromEntries(Object.entries(w).reverse()) as typeof w),
        acquired: w.acquired + 1,
      },
    ];
    expect(owned(recoverUnsavedResult(base, pending, store))).toHaveLength(1);
  });

  it("P3-1 前の戦果を受け取る途中の保存から生まれた勝利は、拒否する", () => {
    const { store, base } = beforeStage2();
    const waiting = finish(base, "st2", 2);
    persistProgress(waiting, store);
    expect(
      expectRefused(store, "reject", waiting, finish(waiting, "next", 1)),
    ).toContain("出撃できません");
  });

  it.each([
    ["締め切った後", (save: ProgressSave) => prepareChoice(save, rng)],
    ["確定した後", settle],
  ])("P3-2 回収を%sの保存からは、追加の回収を認めない", (_label, close) => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2);
    const closed = close(won);
    persistProgress(closed, store);
    for (const more of [
      appendCollected(won, [weapon("late")]),
      appendCollected(won, [], 1),
    ]) {
      const pending = structuredClone(closed);
      pending.inventory = more.inventory;
      pending.powder = more.powder;
      pending.weaponReceipts = more.weaponReceipts;
      Object.assign(pending.result!, {
        weapons: more.result!.weapons,
        collected: more.result!.collected,
        powderCollected: more.result!.powderCollected,
        powder: more.result!.powder,
      });
      expectRefused(store, "reject", closed, pending);
    }
  });
  it("武器だけが増えて回収数が増えていない追加回収は、拒否する", () => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2);
    persistProgress(won, store);
    const pending = appendCollected(won, [weapon("late")]);
    pending.result!.collected = 0;
    expectRefused(store, "reject", won, pending);
  });
  it("P3-3 クリアの記録が無い中難易度の戦果へは、追加の回収を認めない", () => {
    const { store, base } = beforeStage2();
    const won = finish(base, "st2", 2);
    won.result!.difficulty = "medium";
    persistProgress(won, store);
    expect(won.missions["2:medium"]).toBeUndefined();
    expectRefused(store, "reject", won, appendCollected(won, [weapon("late")]));
  });

  const lost = (base: ProgressSave, kills: number, coins: number) => {
    const save = finish(base, "lost", 1, {
      win: false,
      kills,
      missions: [false, false, false],
    });
    save.coins += coins;
    save.result!.coins = coins;
    return save;
  };
  it("P3-4 撃破0の敗北に17コインが付いた控えは、拒否する", () => {
    const { store, base } = beforeStage2();
    expectRefused(store, "reject", base, lost(base, 0, 17));
    expect(loadProgress("normal", store)!.coins).toBe(100);
  });
  it.each([
    [4, 6],
    [11, 17],
    [32, 50],
    [40, 50],
  ])("公開版の敗北は、撃破%iで%iコインの時だけ認める", (kills, coins) => {
    const { store, base } = beforeStage2();
    for (const wrong of [coins - 1, coins + 1])
      expectRefused(store, "reject", base, lost(base, kills, wrong));
    const pending = lost(base, kills, coins);
    expect(recoverUnsavedResult(base, pending, store).coins).toBe(100 + coins);
    expect(recoverUnsavedResult(base, pending, store).coins).toBe(100 + coins);
  });
  it("P3-5 クリアの達成を申告する敗北は、拒否する", () => {
    const { store, base } = beforeStage2();
    const pending = finish(base, "lost", 2, {
      win: false,
      missions: [true, false, false],
    });
    expectRefused(store, "reject", base, pending);
  });
});
