import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalSaveId } from "../src/shared/campaign";
import {
  battleBuddy,
  chooseStarterBuddy,
  freshBuddyProgress,
} from "../src/shared/buddy-progression";
import {
  canSortie,
  freshProgress,
  grantResult,
  initializeProgress,
  loadProgress,
  newSaveKey,
  persistProgress,
  soldier,
  type ProgressSave,
} from "../src/client/progression-save";
import { ensureSaveEpoch } from "../src/client/save-epoch";
import { unlockState } from "../src/client/unlock-stage";
import {
  createBuddyBattleState,
  equipBattleBuddy,
} from "../src/shared/buddy-combat";
import { buddyWeaponLink } from "../src/shared/buddy-link";
import { stats } from "../src/shared/defs";
import { addPlayer, createWorld } from "../src/shared/game";
import { initSolo } from "../src/shared/solo-progression";
import { weaponLevel } from "../src/shared/weapon-growth";
import {
  bootStageId,
  fallbackOperation,
  nextOpenStageId,
  resultOperation,
} from "../src/client/next-operation";
import {
  recordMenuHistory,
  rewindMenuHistory,
} from "../src/client/menu-history";
import { resultCloudNote } from "../src/client/result-cloud-note";
import {
  finishLoopGuide,
  loopGuideActive,
  loopOption,
  loopStep,
  loopUpgrade,
  markLoopAct,
  markLoopVisit,
  readLoopActs,
  readLoopVisits,
  startLoopGuide,
  toggleLoopGuide,
  type LoopActs,
} from "../src/client/loop-guide";
import {
  clearTutorialSession,
  ensureTutorialFlags,
  migrateC7Terminal,
  resetGuides,
} from "../src/client/tutorial-flags";
import { FIRST_GUIDES } from "../src/client/first-guides";
import { armoryLevelLimit } from "../src/client/weapon-workshop";
import { memoryLocal } from "./supply-harness";

// 強化後の演出だけを外す。保存と通知は実物を通す。
vi.mock("../src/client/weapon-growth-motion", () => ({
  showGrowthResult: () => {},
}));

const cleared = (count: number) => {
  const save = freshProgress("normal");
  for (let n = 1; n <= count; n++)
    save.missions[`${normalSaveId(n)}:normal`] = [true, false, false];
  return save;
};
const withBuddy = (save: ProgressSave) => {
  save.buddies = chooseStarterBuddy(freshBuddyProgress(), "tatara");
  return save;
};
const win = (save: ProgressSave, stage: number, run = `run-${stage}`) =>
  grantResult(
    save,
    {
      run,
      buddyId: save.buddies?.selected ?? null,
      stage,
      difficulty: "normal",
      win: true,
      time: 60,
      kills: 10,
      missions: [true, true, true],
      weapons: [],
      collected: 0,
    } as Parameters<typeof grantResult>[1],
    () => 0.5,
  );

beforeEach(clearTutorialSession);
afterEach(() => {
  vi.unstubAllGlobals();
  clearTutorialSession();
});

describe("次の作戦の保存ID", () => {
  it("ST1→2→3と進み、21面以降は3-Aの保存IDを避ける", () => {
    expect(bootStageId(null)).toBe(1);
    expect([0, 1, 2].map((n) => nextOpenStageId(cleared(n)))).toEqual([
      1, 2, 3,
    ]);
    expect(nextOpenStageId(cleared(20))).toBe(22);
    expect(nextOpenStageId(cleared(24))).toBe(26);
    for (let n = 0; n < 25; n++) {
      const save = cleared(n);
      expect(canSortie(save, nextOpenStageId(save)!, "normal"), `ST${n + 1}`).toBe(
        true,
      );
    }
  });
  it("全作戦クリア後は次が無く、起動時は最終作戦を選ぶ", () => {
    expect(nextOpenStageId(cleared(25))).toBeNull();
    expect(bootStageId(cleared(25))).toBe(26);
  });
  it("出撃先を進める箇所は、起動・新規開始・明示の次作戦だけ", () => {
    const app = readFileSync("src/client/playtest-app.ts", "utf8");
    expect(app.match(/stage = bootStageId\(save\);/g)).toHaveLength(2);
    expect(app.match(/stage = next;/g)).toHaveLength(1);
    const between = (from: string, to: string) =>
      app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));
    expect(between("function gear()", "\nfunction metricValue")).not.toMatch(
      /bootStageId|nextOpenStageId/,
    );
    // 中断再開は中断時の作戦を使う。
    expect(app).toContain("stage = checkpoint.world.solo!.stage;");
    expect(app).toContain("stage = retry.stage;");
  });
});

describe("戦果から次の行動へ", () => {
  it("相棒の選択を補給・クラウド・通信から切り離す", () => {
    const app = readFileSync("src/client/playtest-app.ts", "utf8");
    const from = app.indexOf("\nfunction result()");
    const result = app.slice(from, app.indexOf("\nfunction report()", from));
    expect(result).toContain("firstVictoryRoute(");
    expect(result).not.toMatch(/createSupplyService|\.status\(\)|tickets/);
  });
  it("相棒を連れた勝利は相棒を育て、同じ出撃は二度受け取れない", () => {
    let save = withBuddy(win(cleared(0), 1));
    const before = battleBuddy(save.buddies)!.level;
    for (const stage of [2, 3]) save = win(save, stage);
    expect(battleBuddy(save.buddies)!.level).toBeGreaterThan(before);
    expect(win(save, 3)).toBe(save);
  });
  it.each(["normal", "medium"] as const)(
    "戦果の途中で再起動しても、再出撃は同じ面・難易度（%s）へ戻る",
    (difficulty) => {
      const store = memoryLocal();
      const won = win(initializeProgress("normal", store), 1);
      won.result!.difficulty = difficulty;
      persistProgress(won, store);
      const save = loadProgress("normal", store)!; // 再起動
      expect(save.result!.choice).toBe("pending");
      expect(bootStageId(save)).toBe(2); // 起動時は次の面が選ばれる
      expect(resultOperation(save.result!, save)).toEqual({
        stage: 1,
        difficulty,
      });
    },
  );
  it("分岐の戦果も保存IDのまま戻る", () => {
    const save = cleared(25);
    save.branch = true;
    for (const stage of [3, 21, 22, 27])
      expect(resultOperation({ stage, difficulty: "normal" }, save)?.stage).toBe(
        stage,
      );
  });
  it.each([
    ["不正な難易度", { stage: 1, difficulty: "expert" }],
    ["難易度の欠落", { stage: 1 }],
    ["難易度がnull", { stage: 1, difficulty: null }],
    ["存在しない面", { stage: 99, difficulty: "normal" }],
    ["文字列の面", { stage: "1", difficulty: "normal" }],
    ["面の欠落", { difficulty: "normal" }],
    ["通常を未クリアの中難易度", { stage: 2, difficulty: "medium" }],
    ["未解放の面", { stage: 5, difficulty: "normal" }],
    ["未解放の分岐", { stage: 21, difficulty: "normal" }],
  ])("%sの戦果では出撃できる次の作戦へ替え、保存を書き換えない", (_l, broken) => {
    const store = memoryLocal();
    const won = win(initializeProgress("normal", store), 1);
    Object.assign(won.result!, { stage: undefined, difficulty: undefined });
    Object.assign(won.result!, broken, { choice: "normal" });
    // 壊れた戦果は、武装片の内訳を持たない旧い保存でも現れる。
    delete won.result!.powder;
    const raw = JSON.stringify(won);
    store.setItem("swarm-front-shared-progress-v3", raw);
    const save = loadProgress("normal", store)!;
    expect(resultOperation(save.result!, save)).toBeNull();
    const next = fallbackOperation(save);
    expect(next).toEqual({ stage: 2, difficulty: "normal" });
    expect(canSortie(save, next.stage, next.difficulty)).toBe(true);
    expect(store.getItem("swarm-front-shared-progress-v3")).toBe(raw);
  });
  it("読めない難易度では、試験用の保存でも出撃させない", () => {
    const bad = "expert" as "normal";
    expect(canSortie(cleared(1), 1, bad)).toBe(false);
    expect(canSortie(freshProgress("test"), 1, bad)).toBe(false);
    expect(canSortie(freshProgress("test"), 1, "medium")).toBe(true);
  });
  it("工房を案内する戦果でも同じ面への道を残し、「あとで」だけを記録する", () => {
    const app = readFileSync("src/client/playtest-app.ts", "utf8");
    const from = app.indexOf("\nfunction result()");
    const result = app.slice(from, app.indexOf("\nfunction report()", from));
    // 再出撃の2つのボタンは、どちらも戦果の面へ戻す処理を使う。
    expect(result).toContain('bind("pt-result-retry", retry);');
    expect(result).toContain('bind("pt-result-ftue-original", retry);');
    expect(result).not.toMatch(/bind\("pt-result-[\w-]+", gear\)/);
    const original = result.indexOf('id="pt-result-ftue-original"');
    expect(original).toBeGreaterThan(0);
    expect(original).toBeLessThan(result.indexOf('if (route === "workshop"'));
    expect(result.match(/markLoopAct\(/g)).toHaveLength(1);
    // 分岐3-A（保存ID21）をST3と混ぜない。
    expect(result).toContain("stage: r.stage,");
  });
  it("クラウドの状態を読めなくても、戦果の表示は例外を出さず中身も見せない", () => {
    expect(resultCloudNote(() => null)).toContain("クラウド保存を作る");
    expect(resultCloudNote(() => "SF1-secret")).toBe(
      "クラウド同期後に補給へ反映",
    );
    const broken = resultCloudNote(() => {
      throw Error("Unexpected token, SF1-secret is not valid JSON");
    });
    expect(broken).toContain("確認できません");
    expect(broken).not.toContain("SF1");
  });
  it.each(["SF1-secret-value", "null", "{}", '{"code":"SF1-secret-value"}'])(
    "壊れた接続情報 %s は、中身を含まない理由で止まり、消えない",
    async (raw) => {
      const local = memoryLocal();
      local.setItem("swarm-front-cloud-link-v1", raw);
      vi.stubGlobal("localStorage", local);
      const { transferCode } = await import("../src/client/cloud-save");
      let reason = "";
      try {
        transferCode();
      } catch (error) {
        reason = (error as Error).message;
      }
      expect(reason).not.toBe("");
      expect(reason).not.toMatch(/SF1|secret/);
      expect(resultCloudNote(transferCode)).toContain("確認できません");
      expect(local.getItem("swarm-front-cloud-link-v1")).toBe(raw);
    },
  );
});

describe("補給から戻る履歴", () => {
  const names = (history: { screen: string }[]) => history.map((h) => h.screen);
  it("出撃準備へ戻った後の「戻る」で、補給へ入り直さない", () => {
    const history = ["home", "gear"].map((screen) => ({ screen }));
    rewindMenuHistory(history, "gear");
    expect(names(history)).toEqual(["home"]);
    // 何度往復しても積み上がらない。
    for (let i = 0; i < 3; i++) {
      history.push({ screen: "gear" });
      rewindMenuHistory(history, "gear");
    }
    expect(names(history)).toEqual(["home"]);
  });
  it("基地から入った補給では、基地への戻り道を残す", () => {
    const history = ["home", "base"].map((screen) => ({ screen }));
    rewindMenuHistory(history, "gear");
    expect(names(history)).toEqual(["home", "base"]);
  });
  it("共通メニューで行き来しても、「戻る」は補給と出撃準備を往復しない", () => {
    /** 画面を順に開き、「戻る」で通る画面を最後まで並べる。 */
    const back = (...screens: string[]) => {
      const history: { screen: string }[] = [];
      for (let i = 1; i < screens.length; i++)
        recordMenuHistory(history, { screen: screens[i - 1] }, screens[i]);
      return names(history).reverse();
    };
    expect(back("home", "gear", "supply", "gear")).toEqual(["home"]);
    expect(
      back("home", "gear", "supply", "gear", "supply", "gear", "supply", "gear"),
    ).toEqual(["home"]);
    // 補給を開いている間は、出撃準備へ1回だけ戻れる。
    expect(back("home", "gear", "supply", "gear", "supply")).toEqual([
      "gear",
      "home",
    ]);
    expect(back("home", "base", "supply", "gear")).toEqual(["base", "home"]);
    // 他の画面どうしの履歴は変えない。
    expect(back("home", "gear", "armory", "gear")).toEqual([
      "armory",
      "gear",
      "home",
    ]);
  });
  it("補給の「出撃準備へ」と遅れた受領は、同じ戻り処理と表示中の確認を通る", () => {
    const app = readFileSync("src/client/playtest-app.ts", "utf8");
    // 履歴を積む所は1か所だけ。専用ボタンと共通メニューで規則を分けない。
    expect(app).not.toContain("previousMenus.push(");
    expect(app.match(/recordMenuHistory\(previousMenus,/g)).toHaveLength(1);
    expect(app).toContain("onContinue: returnFromSupply,");
    expect(app).toContain("if (!firstTimeSupply || !showing()) return;");
    expect(app).toContain("if (!showing()) return;");
  });
});

describe("中断した作戦の終了", () => {
  it("消せなかった時は知らせ、報酬の有無と範囲を進撃だけに限って示す", () => {
    const app = readFileSync("src/client/playtest-app.ts", "utf8");
    // 通常の作戦では前戦の追加分を保留し、訓練だけは次戦の開始に数えない。
    expect(app).toMatch(
      /const discarded = discardCheckpoint\(\s*checkpoint\.world\.training === true \? undefined : save\.result\?\.run,?\s*\);/,
    );
    expect(app).toMatch(
      /if \(!discarded\)\s+message\(\s*"中断した作戦を端末から消せませんでした。/,
    );
    const guide = readFileSync("src/client/tutorial-guide.ts", "utf8");
    expect(guide).toContain(
      "ソロの進撃では、敗北・リタイア・中断した作戦の終了でコインと武装片は入りません。",
    );
    expect(guide).toContain("生存は別のルールで、生存時間に応じた報酬があります。");
  });
});

describe("最初の一周ガイド", () => {
  it("進撃を主線に、次の行動を1つずつ示し、最後に完了を出す", () => {
    const later = { "workshop-later": true, "survival-later": true };
    const steps = [
      loopStep(cleared(0), {}),
      loopStep(cleared(1), {}),
      loopStep(withBuddy(cleared(1)), {}),
      loopStep(withBuddy(cleared(2)), {}),
      loopStep(withBuddy(cleared(3)), {}),
      loopStep(withBuddy(cleared(3)), { upgraded: true }),
      loopStep(withBuddy(cleared(3)), later),
    ].map((step) => step.kind);
    expect(steps).toEqual([
      "sortie",
      "buddy",
      "sortie",
      "sortie",
      "workshop",
      "survival",
      "complete",
    ]);
    // ST4をクリアした人へは、工房・生存を残していても続けない。
    expect(loopStep(withBuddy(cleared(4)), {}).kind).toBe("done");
  });
  it("完了では、実際に行ったことと「あとで」を分けて示す", () => {
    const save = withBuddy(cleared(3));
    const note = (acts: LoopActs) => {
      const step = loopStep(save, acts);
      return step.kind === "complete" ? step.note : step.kind;
    };
    expect(note({ "workshop-later": true, "survival-later": true })).toBe(
      "あとで：強化・生存",
    );
    expect(note({ upgraded: true, "survival-later": true })).toBe("あとで：生存");
    save.survival = {
      bestSeconds: 10,
      bestKills: 1,
      runs: 1,
      weapons: 0,
      highestClearedStage: 0,
    };
    // 補給・育成・装備変更は確かめていないため、「すべて」とは書かない。
    expect(note({ upgraded: true })).toBe("強化・生存も実施");
    expect(note({ "workshop-later": true })).toBe("あとで：強化");
    const app = readFileSync("src/client/playtest-app.ts", "utf8");
    expect(app).toContain('"一周の案内を完了"');
    expect(app).not.toMatch(/すべて体験済み|育成・週間ミッションが開きました/);
  });
  it("強化できる武器が無い時は、後回しとも実施済みとも書かない", () => {
    const save = withBuddy(cleared(3));
    // 所持武器がすべて今の上限Lv。
    for (const w of save.inventory)
      (w as { level?: number }).level = armoryLevelLimit(w);
    expect(loopUpgrade(save)).toBeNull();
    const note = (acts: LoopActs) => {
      const step = loopStep(save, acts);
      return step.kind === "complete" ? step.note : step.kind;
    };
    expect(note({})).toBe("survival");
    expect(note({ "survival-later": true })).toBe("強化対象なし／あとで：生存");
    save.survival = {
      bestSeconds: 10,
      bestKills: 1,
      runs: 1,
      weapons: 0,
      highestClearedStage: 0,
    };
    expect(note({})).toBe("強化対象なし");
    // 実際に強化した結果、対象が無くなった場合は実施として示す。
    expect(note({ upgraded: true })).toBe("強化・生存も実施");
  });
  it("保存を切り替えると、前の進行の強化と「あとで」を引き継がない", () => {
    const store = memoryLocal();
    ensureTutorialFlags(false, store);
    startLoopGuide(store);
    const first = win(cleared(3), 1, "first-save");
    const second = win(cleared(3), 1, "second-save");
    markLoopAct("upgraded", first, store);
    markLoopAct("survival-later", first, store);
    clearTutorialSession(); // 再起動
    expect(readLoopActs(first, store)).toMatchObject({
      upgraded: true,
      "survival-later": true,
    });
    expect(readLoopActs(second, store)).toEqual({
      upgraded: false,
      "workshop-later": false,
      "survival-later": false,
    });
    // 同じ進行なら、出撃を重ねても記録は続く。
    expect(readLoopActs(win(first, 2), store).upgraded).toBe(true);
  });
  it("同じ進行の古い保存へ戻した時も、戻す前の強化と「あとで」を引き継がない", () => {
    const store = memoryLocal();
    ensureTutorialFlags(false, store);
    startLoopGuide(store);
    const save = withBuddy(win(cleared(3), 1, "same-line"));
    persistProgress(save, store);
    ensureSaveEpoch(store, newSaveKey("normal"));
    const old = structuredClone(save);
    markLoopAct("upgraded", save, store);
    markLoopAct("survival-later", save, store);
    // 通常の保存を重ねても、記録は続く。
    save.coins += 1;
    persistProgress(save, store);
    clearTutorialSession(); // 再起動
    expect(readLoopActs(save, store)).toMatchObject({
      upgraded: true,
      "survival-later": true,
    });
    // クラウドの強化前の保存を選んだ。最初の受領記録は同じ。
    old.revision = save.revision;
    persistProgress(old, store, true);
    clearTutorialSession();
    expect(old.receipts[0]).toBe(save.receipts[0]);
    const acts = readLoopActs(old, store);
    expect(acts).toEqual({
      upgraded: false,
      "workshop-later": false,
      "survival-later": false,
    });
    expect(loopStep(old, acts).kind).toBe("workshop");
  });
  it("切り替えた先の保存に実際の強化があれば、もう一度は勧めない", () => {
    const save = withBuddy(cleared(3));
    Object.assign(save.inventory[0], { level: 2, invested: 4 });
    expect(readLoopActs(save, memoryLocal()).upgraded).toBe(true);
    // 拾った時から高いLvの武器は、本人の強化ではない。
    Object.assign(save.inventory[0], { level: 2, invested: 0 });
    expect(readLoopActs(save, memoryLocal()).upgraded).toBe(false);
  });
  it("任意の準備は、ST1の後は補給、ST2の後は育成から1個ずつ示す", () => {
    const open = (save: ProgressSave) => unlockState(save, { seen: [] });
    const first = withBuddy(win(cleared(0), 1));
    expect(loopOption(first, 1, {}, open(first))).toMatchObject({
      kind: "next",
      stage: 2,
    });
    // ST1の報酬3ptで基地の育成は既に開くが（既存の挙動）、案内はST2の後に出す。
    expect(open(first).entries.growth.open).toBe(true);
    expect(loopOption(first, 2, {}, open(first))?.kind).toBe("supply");
    expect(loopOption(first, 2, { supply: true }, open(first))).toBeNull();

    const second = win(first, 2);
    expect(loopOption(second, 3, {}, open(second))).toEqual({
      kind: "growth",
      label: "育成 6pt（任意）",
    });
    const grown = { growth: true };
    expect(loopOption(second, 3, grown, open(second))?.kind).toBe("supply");
    second.receipts.push("supply:123e4567-e89b-42d3-a456-426614174000:1");
    expect(loopOption(second, 3, grown, open(second))).toBeNull();
    expect(loopOption(cleared(0), 1, {}, open(cleared(0)))).toBeNull();
    // 基地で閉じている入口は、条件を満たしていても出さない。
    const closed = open(cleared(0));
    expect(closed.entries.growth.open || closed.entries.supply.open).toBe(false);
    expect(loopOption(win(first, 2), 3, {}, closed)).toBeNull();
  });
  it("拾い物が無くても、ST3までの武装片12で装備中の武器を強化できる", () => {
    let save = withBuddy(win(cleared(0), 1));
    for (const stage of [2, 3]) save = win(save, stage);
    expect(save.powder).toBe(12);
    expect(loopUpgrade(save)).toEqual({
      id: soldier(save).equipped[0],
      cost: 4,
      short: 0,
    });
  });
  it("武装片が足りない時は不足を示し、「あとで」で先へ進める", () => {
    const save = withBuddy(cleared(3));
    save.powder = 1;
    expect(loopStep(save, {})).toMatchObject({
      kind: "workshop",
      note: "あと武装片3",
    });
    expect(loopStep(save, { "workshop-later": true }).kind).toBe("survival");
    const app = readFileSync("src/client/playtest-app.ts", "utf8");
    expect(app).toContain(
      'guideStep?.kind === "workshop" && !guideStep.upgrade.short',
    );
  });
  it("画面を開いただけでは進まず、実際の強化と「あとで」は別に記録する", () => {
    const store = memoryLocal();
    ensureTutorialFlags(false, store);
    startLoopGuide(store);
    const save = withBuddy(cleared(3));
    markLoopVisit("workshop", store);
    markLoopVisit("survival", store);
    expect(readLoopActs(save, store)).toEqual({
      upgraded: false,
      "workshop-later": false,
      "survival-later": false,
    });
    expect(loopStep(save, readLoopActs(save, store)).kind).toBe("workshop");
    markLoopAct("workshop-later", save, store);
    clearTutorialSession(); // 再起動
    expect(readLoopActs(save, store)).toMatchObject({
      upgraded: false,
      "workshop-later": true,
    });
    markLoopAct("upgraded", save, store);
    toggleLoopGuide(save, store);
    toggleLoopGuide(save, store);
    // 再開で「あとで」は外れ、実際の強化の記録は残る。
    expect(readLoopActs(save, store)).toMatchObject({
      upgraded: true,
      "workshop-later": false,
    });
  });
  it("新規だけで始まり、再起動・停止・再開を記録する", () => {
    const store = memoryLocal();
    ensureTutorialFlags(false, store);
    migrateC7Terminal(false, false, 0, store);
    startLoopGuide(store);
    markLoopVisit("workshop", store);
    clearTutorialSession(); // 再起動
    expect(loopGuideActive(store)).toBe(true);
    expect(readLoopVisits(store).workshop).toBe(true);
    // 各画面ガイドの再表示では、一周の記録を戻さない。
    resetGuides(store);
    expect(readLoopVisits(store).workshop).toBe(true);
    const save = cleared(0);
    expect(toggleLoopGuide(save, store)).toBe(false);
    clearTutorialSession();
    expect(loopGuideActive(store)).toBe(false);
    startLoopGuide(store); // 止めた人には自動で戻さない
    expect(loopGuideActive(store)).toBe(false);
    expect(toggleLoopGuide(save, store)).toBe(true);
    clearTutorialSession();
    expect(loopGuideActive(store)).toBe(true);
    finishLoopGuide(store);
    expect(loopGuideActive(store)).toBe(false);
  });
  it("案内の完了は端末で1回とし、別の保存や古い保存へ替えても自動では出し直さない", () => {
    const store = memoryLocal();
    ensureTutorialFlags(false, store);
    startLoopGuide(store);
    const save = withBuddy(win(cleared(3), 1, "finished"));
    persistProgress(save, store);
    ensureSaveEpoch(store, newSaveKey("normal"));
    finishLoopGuide(store);
    // 一周の途中の、別の保存を選んだ。
    const other = withBuddy(win(cleared(0), 1, "other"));
    other.revision = save.revision;
    persistProgress(other, store, true);
    clearTutorialSession(); // 再起動
    startLoopGuide(store);
    expect(loopGuideActive(store)).toBe(false);
    // 本人がチュートリアル画面で選べば、もう一度出せる。
    expect(toggleLoopGuide(other, store)).toBe(true);
    expect(loopGuideActive(store)).toBe(true);
  });
  it("既存のプレイヤーには自動で始めず、本人が選んだ時だけ出す", () => {
    const store = memoryLocal();
    ensureTutorialFlags(true, store);
    migrateC7Terminal(true, false, 1, store);
    startLoopGuide(store);
    expect(loopGuideActive(store)).toBe(false);
    markLoopVisit("workshop", store);
    expect(readLoopVisits(store).workshop).toBe(false);
    const save = cleared(1);
    markLoopAct("upgraded", save, store);
    expect(readLoopActs(save, store).upgraded).toBe(false);
    expect(toggleLoopGuide(save, store)).toBe(true);
  });
});

describe("工房での実際の強化", () => {
  /** 工房画面の操作だけを受ける最小のDOM。 */
  const openWorkshop = async (store: ReturnType<typeof memoryLocal>) => {
    const nodes = new Map<string, Record<string, unknown>>();
    const root = {
      innerHTML: "",
      querySelector: (selector: string) => {
        if (!nodes.has(selector)) nodes.set(selector, {});
        return nodes.get(selector);
      },
      querySelectorAll: () => [],
    };
    const onLevelUp = vi.fn();
    const { openWeaponWorkshop } = await import(
      "../src/client/weapon-workshop-ui"
    );
    const save = loadProgress("normal", store)!;
    openWeaponWorkshop(
      root as unknown as HTMLElement,
      store,
      () => {},
      loopUpgrade(save)!.id,
      onLevelUp,
    );
    return {
      root,
      onLevelUp,
      press: () => (nodes.get("#workshop-level")!.onclick as () => void)(),
      status: () => nodes.get("#workshop-status")?.textContent,
    };
  };
  const afterStage3 = () => {
    const store = memoryLocal();
    let save = withBuddy(win(initializeProgress("normal", store), 1));
    for (const stage of [2, 3]) save = win(save, stage);
    persistProgress(save, store);
    return store;
  };

  it("武装片の消費・Lv増加・保存が揃った時だけ知らせ、再起動後の出撃に出る", async () => {
    const store = afterStage3();
    const before = loadProgress("normal", store)!;
    const { id } = loopUpgrade(before)!;
    const workshop = await openWorkshop(store);
    expect(workshop.onLevelUp).not.toHaveBeenCalled();
    expect(loadProgress("normal", store)!.powder).toBe(12);
    workshop.press();
    expect(workshop.onLevelUp).toHaveBeenCalledTimes(1);

    const after = loadProgress("normal", store)!; // 再起動
    const weapon = after.inventory.find((w) => w.id === id)!;
    expect(after.powder).toBe(8);
    expect(weaponLevel(weapon)).toBe(2);
    // 進撃ソロの出撃と同じ手順で、装備中の武器と相棒を戦場へ入れる。
    const world = createWorld("after-upgrade", 1, 4);
    initSolo(world, 4, "normal", false, soldier(after).levels);
    const actor = addPlayer(
      world,
      "solo",
      soldier(after).equipped.map((w) => after.inventory.find((i) => i.id === w)!),
    );
    const used = actor.weapons.find((w) => w.id === id)!;
    expect(stats(used).damage).toBeGreaterThan(
      stats(before.inventory.find((w) => w.id === id)!).damage,
    );
  });
  it("保存直後の連打では続けて消費せず、間を置けば次の強化ができる", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    try {
      const store = afterStage3();
      const workshop = await openWorkshop(store);
      const { LEVEL_REPEAT_MS } = await import(
        "../src/client/weapon-workshop-ui"
      );
      const powder = () => loadProgress("normal", store)!.powder;
      workshop.press();
      workshop.press();
      now.mockReturnValue(1_000_000 + LEVEL_REPEAT_MS - 1);
      workshop.press();
      expect(powder()).toBe(8);
      expect(workshop.onLevelUp).toHaveBeenCalledTimes(1);
      now.mockReturnValue(1_000_000 + LEVEL_REPEAT_MS);
      workshop.press();
      expect(powder()).toBe(2); // Lv2→3 は6個
      expect(workshop.onLevelUp).toHaveBeenCalledTimes(2);
    } finally {
      now.mockRestore();
    }
  });
  it("保存に失敗した強化は、実施に数えず武装片も減らさない", async () => {
    const store = afterStage3();
    const workshop = await openWorkshop(store);
    const write = store.setItem;
    store.setItem = () => {
      throw Error("保存できません");
    };
    workshop.press();
    store.setItem = write;
    expect(workshop.onLevelUp).not.toHaveBeenCalled();
    expect(workshop.status()).toBeTruthy();
    expect(loadProgress("normal", store)!.powder).toBe(12);
  });
});

describe("相棒を選んだ直後の再起動", () => {
  it("補給もクラウドも無しで、ST2が選ばれ同じ相棒が戦闘に入る", () => {
    const store = memoryLocal();
    persistProgress(
      withBuddy(win(initializeProgress("normal", store), 1)),
      store,
    );
    const save = loadProgress("normal", store)!; // 再起動
    expect(save.receipts.some((r) => r.startsWith("supply:"))).toBe(false);
    expect(bootStageId(save)).toBe(2);
    const ally = battleBuddy(save.buddies)!;
    expect(ally.id).toBe("tatara");
    const world = createWorld("st2", 1, 2);
    initSolo(world, 2, "normal", false, soldier(save).levels);
    const actor = addPlayer(world, "solo");
    world.buddies = createBuddyBattleState(world);
    equipBattleBuddy(world.buddies, actor, ally.id, ally.level, {
      link: buddyWeaponLink(actor.weapons),
    });
    expect(JSON.stringify(world.buddies)).toContain('"tatara"');
  });
});

describe("試遊の表示", () => {
  it("バディスキルの案内は実装どおりタップだけを伝える", () => {
    expect(FIRST_GUIDES["buddy-battle"].text).toContain("タップで発動");
    expect(FIRST_GUIDES["buddy-battle"].text).not.toContain("長押し");
  });
  it("ロビーの34体は展示、協力は試遊対象外と示す", () => {
    const lobby = readFileSync("lobby.html", "utf8");
    expect(lobby).toContain("ロビー展示・出撃不可");
    expect(lobby).toContain('id="buddy-sortie"');
    expect(lobby.match(/調整中・試遊対象外/g)).toHaveLength(2);
    expect(readFileSync("src/client/operation-picker.ts", "utf8")).toContain(
      "協力は調整中・試遊対象外です。",
    );
  });
});

describe("補給から進撃へ戻る", () => {
  it.each([
    ["クラウド未作成", null],
    ["認証失敗", 401],
    ["上限", 429],
    ["サーバー停止", 503],
  ])("%sでも「出撃準備へ」を押せる", async (_label, status) => {
    vi.stubGlobal("document", {
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    const local = memoryLocal();
    if (status !== null)
      local.setItem(
        "swarm-front-cloud-link-v1",
        JSON.stringify({
          code: `SF1-${"a".repeat(32)}-${"b".repeat(64)}`,
          version: 1,
          synced: "",
        }),
      );
    vi.stubGlobal("localStorage", local);
    const request = vi.fn(async () =>
      Response.json({ error: "失敗" }, { status: status ?? 500 }),
    );
    vi.stubGlobal("fetch", request);
    const { mountSupplyMenu } = await import("../src/client/supply-menu");
    const nodes = new Map<string, Record<string, unknown>>();
    const host = {
      innerHTML: "",
      querySelector: (selector: string) => {
        if (!nodes.has(selector))
          nodes.set(selector, { dataset: {}, disabled: false, onclick: null });
        return nodes.get(selector);
      },
      querySelectorAll: () => [],
    };
    const onContinue = vi.fn();
    const menu = mountSupplyMenu(
      host as unknown as HTMLElement,
      () => withBuddy(cleared(1)),
      () => {},
      () => {},
      () => 1,
      { onContinue },
    );
    await vi.waitFor(() =>
      expect(nodes.get("[data-supply-refresh]")?.disabled).toBe(false),
    );
    // 未作成なら通信せず、作成済みなら実際に失敗応答を受けた後の画面を見る。
    expect(request.mock.calls.length > 0).toBe(status !== null);
    expect(host.innerHTML).toContain("data-supply-continue>出撃準備へ");
    const button = nodes.get("[data-supply-continue]")!;
    expect(button.disabled).toBe(false);
    (button.onclick as () => void)();
    expect(onContinue).toHaveBeenCalledTimes(1);
    menu.destroy();
  });
});
