/**
 * 最初の一周ガイド。次の行動を1つだけ返す。
 * 主線は 進撃ST1 → バディ加入 → 進撃ST2 → 進撃ST3 → 工房（あとで可） → 生存（任意） → 完了。
 * 装備と補給はST1の後、育成はST2の後に、出撃準備の任意ボタン1個で示す。進行の条件にしない。
 * 通信・補給券・クラウド保存の状態は見ない。記録は tutorial-flags だけを使う。
 */
import { nextCampaignStage } from "./front-campaign";
import {
  newSaveKey,
  soldier,
  spent,
  type ProgressSave,
} from "./progression-save";
import { currentSaveEpoch } from "./save-epoch";
import {
  defaultStore,
  forgetSeen,
  hasSeen,
  markSeen,
  type TutorialFlag,
} from "./tutorial-flags";
import { STAGE_REQUIREMENTS, type UnlockState } from "./unlock-stage";
import { armoryLevelLimit, levelUpCost } from "./weapon-workshop";
import { weaponLevel } from "../shared/weapon-growth";

/** 画面を開いた記録。実施や完了には数えない。 */
export type LoopVisit = "workshop" | "survival" | "supply" | "growth";
export type LoopVisits = Readonly<Partial<Record<LoopVisit, boolean>>>;
/** 本人の操作の記録。upgraded は武器レベルの強化を保存できた時、later は「あとで」を選んだ時だけ付く。 */
export type LoopAct = "upgraded" | "workshop-later" | "survival-later";
export type LoopActs = Readonly<Partial<Record<LoopAct, boolean>>>;

export type LoopStep =
  | { kind: "sortie"; stage: 1 | 2 | 3; label: string; note: string }
  | { kind: "buddy" | "survival" | "complete"; label: string; note: string }
  | { kind: "workshop"; label: string; note: string; upgrade: LoopUpgrade }
  | { kind: "done" };

const OPEN = "タップで開く";

export interface LoopUpgrade {
  id: string;
  /** 次のLvに必要な武装片。 */
  cost: number;
  /** 足りない武装片。0なら今すぐ強化できる。 */
  short: number;
}
/** 案内する強化対象。今の武装片で上げられる装備中の武器を優先する。 */
export function loopUpgrade(save: ProgressSave): LoopUpgrade | null {
  const equipped = soldier(save).equipped;
  const costs = save.inventory
    .filter((w) => weaponLevel(w) < armoryLevelLimit(w))
    .map((w) => ({
      id: w.id,
      cost: levelUpCost(w),
      equipped: equipped.includes(w.id),
    }))
    .sort((a, b) => a.cost - b.cost);
  const affordable = costs.filter((w) => w.cost <= save.powder);
  const pick = affordable.find((w) => w.equipped) ?? affordable[0] ?? costs[0];
  return pick
    ? {
        id: pick.id,
        cost: pick.cost,
        short: Math.max(0, pick.cost - save.powder),
      }
    : null;
}

export function loopStep(save: ProgressSave, acts: LoopActs): LoopStep {
  const next = nextCampaignStage(save);
  // ST4をクリアした人には、残りの案内を続けない。
  if (next > 4) return { kind: "done" };
  if (next > 1 && save.buddies?.starterChosen !== true)
    return { kind: "buddy", label: "バディを選ぶ", note: OPEN };
  if (next <= 3)
    return {
      kind: "sortie",
      stage: next as 1 | 2 | 3,
      label: `進撃 ST${next}`,
      note: OPEN,
    };
  const upgrade = loopUpgrade(save);
  if (upgrade && !acts.upgraded && !acts["workshop-later"])
    return {
      kind: "workshop",
      label: "工房で武器強化",
      note: upgrade.short ? `あと武装片${upgrade.short}` : `武装片${upgrade.cost}`,
      upgrade,
    };
  const survived = (save.survival?.runs ?? 0) > 0;
  if (!survived && !acts["survival-later"])
    return { kind: "survival", label: "生存に挑戦", note: "任意" };
  return {
    kind: "complete",
    label: "進撃 ST4へ",
    note: completeNote(
      acts.upgraded ? "done" : acts["workshop-later"] ? "later" : "none",
      survived ? "done" : "later",
    ),
  };
}
/**
 * 「あとで」と、強化できる武器が無くて案内しなかった場合を、実施済みと見せない。
 * 補給・育成・装備変更は確かめていないため、記録のある2つだけを書く。
 */
function completeNote(
  upgrade: "done" | "later" | "none",
  survival: "done" | "later",
) {
  if (upgrade === "done" && survival === "done") return "強化・生存も実施";
  const later = [
    ...(upgrade === "later" ? ["強化"] : []),
    ...(survival === "later" ? ["生存"] : []),
  ];
  return [
    ...(upgrade === "none" ? ["強化対象なし"] : []),
    ...(later.length ? [`あとで：${later.join("・")}`] : []),
  ].join("／");
}

export type LoopOption =
  | { kind: "next"; stage: number; label: string }
  | { kind: "buddy" | "growth" | "supply"; label: string };

/** 出撃準備に添える任意ボタン。常に0か1個で、基地で閉じている入口は出さない。 */
export function loopOption(
  save: ProgressSave,
  stage: number,
  visits: LoopVisits,
  unlock: UnlockState,
): LoopOption | null {
  const step = loopStep(save, {});
  if (step.kind === "buddy") return { kind: "buddy", label: step.label };
  if (step.kind !== "sortie" || step.stage === 1) return null;
  if (step.stage !== stage)
    return { kind: "next", stage: step.stage, label: `次の作戦 ST${step.stage}` };
  const points = save.points - spent(soldier(save).levels);
  if (
    // 育成ポイントがあると入口は早く開くが、案内は解放表の順番（ST2クリア後）に揃える。
    step.stage > STAGE_REQUIREMENTS.growth &&
    unlock.entries.growth.open &&
    points > 0 &&
    !visits.growth
  )
    return { kind: "growth", label: `育成 ${points}pt（任意）` };
  if (
    unlock.entries.supply.open &&
    !visits.supply &&
    !save.receipts.some((receipt) => receipt.startsWith("supply:"))
  )
    return { kind: "supply", label: "補給（任意）" };
  return null;
}

type Store = ReturnType<typeof defaultStore>;
const STARTED: TutorialFlag = "ftue:loop";
const STOPPED: TutorialFlag = "ftue:loop-off";
const DONE: TutorialFlag = "ftue:loop-done";
const visitFlag = (visit: LoopVisit): TutorialFlag => `ftue:loop-${visit}`;
/**
 * 強化と「あとで」は、その進行で本人がしたこと。端末の記録に残るため、最初の受領記録で
 * どの進行のものかを区別し、保存を切り替えた後に前の進行の実施を引き継がない。
 * 同じ進行の古い保存へ戻した時は受領記録が同じになるため、保存の履歴の印も添える。
 */
type Progress = Pick<ProgressSave, "receipts"> &
  Partial<Pick<ProgressSave, "inventory">>;
function actFlag(act: LoopAct, save: Progress, store: Store): TutorialFlag {
  let epoch: string | null = null;
  try {
    if (store) epoch = currentSaveEpoch(store, newSaveKey("normal"));
  } catch {
    /* 端末の記録を読めない時は、この画面の間だけの記録になる。 */
  }
  return `ftue:loop-act-${act}:${save.receipts[0] ?? "new"}${epoch ? `:${epoch}` : ""}`;
}

/** 新しい進行を始めた時だけ呼ぶ。既存のプレイヤーには自動で始めない。 */
export function startLoopGuide(store: Store = defaultStore()) {
  if (hasSeen("ftue:unlock:all", store) || hasSeen(STARTED, store)) return;
  markSeen(STARTED, store);
}
export const loopGuideActive = (store: Store = defaultStore()) =>
  hasSeen(STARTED, store) && !hasSeen(STOPPED, store) && !hasSeen(DONE, store);
export function finishLoopGuide(store: Store = defaultStore()) {
  markSeen(DONE, store);
}
/** チュートリアル画面から本人が止める・再開する。戻り値は切替後の状態。 */
export function toggleLoopGuide(
  save: Progress,
  store: Store = defaultStore(),
) {
  if (loopGuideActive(store)) {
    markSeen(STOPPED, store);
    return false;
  }
  // 再開では「あとで」を外してもう一度案内する。実際に強化した記録は消さない。
  forgetSeen(
    [
      STOPPED,
      DONE,
      actFlag("workshop-later", save, store),
      actFlag("survival-later", save, store),
    ],
    store,
  );
  markSeen(STARTED, store);
  return true;
}
export function readLoopVisits(store: Store = defaultStore()): LoopVisits {
  return {
    workshop: hasSeen(visitFlag("workshop"), store),
    survival: hasSeen(visitFlag("survival"), store),
    supply: hasSeen(visitFlag("supply"), store),
    growth: hasSeen(visitFlag("growth"), store),
  };
}
/** 案内中に開いた画面だけを記録する。 */
export function markLoopVisit(
  visit: LoopVisit,
  store: Store = defaultStore(),
) {
  if (loopGuideActive(store)) markSeen(visitFlag(visit), store);
}
export function readLoopActs(
  save: Progress,
  store: Store = defaultStore(),
): LoopActs {
  const did = (act: LoopAct) => hasSeen(actFlag(act, save, store), store);
  return {
    // 強化は保存そのものに残る。切り替えた先の保存で済んでいれば、もう一度は勧めない。
    upgraded:
      did("upgraded") ||
      !!save.inventory?.some((w) => weaponLevel(w) > 1 && (w.invested ?? 0) > 0),
    "workshop-later": did("workshop-later"),
    "survival-later": did("survival-later"),
  };
}
/** 案内中の操作だけを記録する。 */
export function markLoopAct(
  act: LoopAct,
  save: Progress,
  store: Store = defaultStore(),
) {
  if (loopGuideActive(store)) markSeen(actFlag(act, save, store), store);
}
