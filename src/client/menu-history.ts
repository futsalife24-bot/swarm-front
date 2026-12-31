/**
 * 前の画面へ戻る操作で、戻り先より後の履歴を捨てる。
 * 出撃準備 → 補給 → 出撃準備 と進んだ後の「戻る」で、補給へ入り直さないために使う。
 * 戻り先が履歴に無い時（基地から補給へ入った時など）は何も捨てない。
 */
export function rewindMenuHistory(
  history: { screen: string }[],
  destination: string,
) {
  for (let i = history.length - 1; i >= 0; i--)
    if (history[i].screen === destination) {
      history.length = i;
      return;
    }
}
/**
 * 画面を移る時の履歴。補給から出撃準備へは「戻る」として扱い、専用ボタン・受領後の自動移動・
 * 共通メニューのどれを通っても、補給と出撃準備の間を往復させない。他の移動は積むだけ。
 */
export function recordMenuHistory<T extends { screen: string }>(
  history: T[],
  from: T,
  next: string,
) {
  if (from.screen === "supply" && next === "gear")
    rewindMenuHistory(history, next);
  else history.push(from);
}
