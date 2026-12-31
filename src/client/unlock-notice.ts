/**
 * ST2・ST3の初クリアで開いた機能の説明を、見せ終わるまで覚えておく。
 * 解放そのものの記録（ftue:unlock:N）は起動時にも付くため、説明を見せたかの判断には使わない。
 * 予約（owed）は戦果を確認した時、表示済み（shown）は画面に出し続けた後にだけ付ける。
 */
import { missionKey } from "../shared/progression";
import type { ProgressSave } from "./progression-save";
import {
  defaultStore,
  hasSeen,
  markSeen,
  type TutorialFlag,
} from "./tutorial-flags";

type Store = ReturnType<typeof defaultStore>;
type NoticeStage = 2 | 3;
const STAGES: readonly NoticeStage[] = [2, 3];
export const UNLOCK_NOTICES: Record<NoticeStage, string> = {
  // 育成の入口はST1の報酬ポイントで既に開いているため、「開いた」とは書かない。
  2: "週間ミッションが開きました。育成ポイントも使えます",
  3: "アクセサリ・工房・日替わり防衛・生存カードが開きました",
};
/** これだけ表示し続けたら、読めたものとする。 */
export const UNLOCK_NOTICE_MS = 1500;
const owed = (stage: NoticeStage): TutorialFlag => `ftue:unlock-owed:${stage}`;
const shown = (stage: NoticeStage): TutorialFlag =>
  `ftue:unlock-shown:${stage}`;

/** 通常難易度の初クリアなら説明を予約する。未表示の時だけ、その面を返す。 */
export function oweUnlockNotice(
  save: Pick<ProgressSave, "mode" | "result">,
  store: Store = defaultStore(),
): NoticeStage | null {
  const r = save.result;
  if (save.mode !== "normal" || !r?.win || !r.first) return null;
  if (r.difficulty !== "normal") return null;
  const stage = STAGES.find((n) => n === r.stage);
  if (!stage || hasSeen(shown(stage), store)) return null;
  markSeen(owed(stage), store);
  return stage;
}
/**
 * 復旧で新しくクリアになった面の説明を予約する。復旧は戦果画面を通らず、別の戦果の受取り中なら
 * save.result にも現れないため、復旧前との差で判断する。何度呼んでも表示済みは繰り返さない。
 */
export function oweRecoveredUnlocks(
  save: Pick<ProgressSave, "mode" | "missions">,
  before: Pick<ProgressSave, "missions">,
  store: Store = defaultStore(),
) {
  if (save.mode !== "normal") return;
  for (const stage of STAGES) {
    const key = missionKey(stage, "normal");
    if (
      save.missions[key]?.[0] &&
      !before.missions[key]?.[0] &&
      !hasSeen(shown(stage), store)
    )
      markSeen(owed(stage), store);
  }
}
/** まだ見せ終わっていない説明。古い順に1つ。 */
export const pendingUnlockNotice = (store: Store = defaultStore()) =>
  STAGES.find(
    (stage) => hasSeen(owed(stage), store) && !hasSeen(shown(stage), store),
  ) ?? null;

const CHECK_MS = 100;
/** 前面のタブで、別のダイアログに覆われず、画面に描かれている。 */
function noticeVisible(node: object) {
  if (typeof document === "undefined") return true;
  if (document.visibilityState === "hidden") return false;
  const target = node as Node;
  const element = target instanceof Element ? target : target.parentElement;
  return (
    !!element?.getClientRects().length &&
    ![...document.querySelectorAll("dialog[open]")].some(
      (dialog) => !dialog.contains(target),
    )
  );
}
/** 文の変化、ダイアログの開閉、裏への切替を、起きた時に知らせる。戻り値で止める。 */
function watchNotice(node: object, changed: () => void) {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined")
    return () => {};
  const observer = new MutationObserver(changed);
  observer.observe(node as Node, {
    characterData: true,
    childList: true,
    subtree: true,
  });
  observer.observe(document, {
    attributes: true,
    attributeFilter: ["open", "hidden"],
    subtree: true,
  });
  document.addEventListener("visibilitychange", changed);
  return () => {
    observer.disconnect();
    document.removeEventListener("visibilitychange", changed);
  };
}
/**
 * 同じ文が見えたまま続いた時だけ、表示済みにする。別の文になる・覆われる・裏へ回ると、
 * 数え直す。定期の確認だけでは、その間に収まる短い中断を続きと数えるため、変化の
 * 知らせでも確かめる。長さは確かめた回数ではなく、見えていると確かめた時刻から測る
 * （回数では、途切れてからの半端な時間まで数えてしまう）。画面を離れたら止め、
 * 予約のまま次の機会へ残す。
 */
export function confirmUnlockNotice(
  node: Pick<Node, "isConnected" | "textContent">,
  stage: NoticeStage,
  store: Store = defaultStore(),
  visible: () => boolean = () => noticeVisible(node),
  watch: (changed: () => void) => () => void = (changed) =>
    watchNotice(node, changed),
  now: () => number = () => performance.now(),
) {
  /** 途切れずに見えている間の、最初に確かめた時刻。見えていなければ無い。 */
  let since: number | undefined;
  const check = () => {
    since =
      node.textContent === UNLOCK_NOTICES[stage] && visible()
        ? (since ?? now())
        : undefined;
  };
  check();
  const unwatch = watch(check);
  const stop = () => {
    clearInterval(timer);
    unwatch();
  };
  const timer = setInterval(() => {
    if (!node.isConnected) return stop();
    check();
    if (since === undefined || now() - since < UNLOCK_NOTICE_MS) return;
    stop();
    markSeen(shown(stage), store);
  }, CHECK_MS);
}
