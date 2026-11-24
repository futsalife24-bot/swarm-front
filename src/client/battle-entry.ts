import { getMenuReducedMotion } from "./menu-effects";

/** R7-5: 出入りの曲線。 */
const EASE_ENTER = "cubic-bezier(.65,0,.25,1)";
export const BATTLE_ENTRY_CLOSE_MS = 520;
export const BATTLE_ENTRY_HOLD_MS = 120;
export const BATTLE_ENTRY_FADE_MS = 200;

function reducedMotion() {
  return (
    getMenuReducedMotion() ||
    (typeof matchMedia === "function" &&
      matchMedia("(prefers-reduced-motion: reduce)").matches)
  );
}

/**
 * 読み込み画面を、画面中央（照準の位置）のミントの点へ円形に閉じて戦場を見せる。
 * 戦闘の開始処理は呼び出し側が先に確定させる。この演出の終了は待たない（R7-1）。
 * 読み込み画面の複製を最前面へ重ねるだけで、入力は受けない。
 * 動きを減らす設定のときは 200ms のフェードだけ。
 */
export function playBattleEntry(
  source: HTMLElement | null,
  done: () => void = () => {},
) {
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    done();
  };
  if (!source || typeof document.body.animate !== "function") {
    finish();
    return;
  }
  const layer = document.createElement("div");
  layer.className = "battle-entry";
  layer.setAttribute("aria-hidden", "true");
  layer.inert = true;
  const copy = source.cloneNode(true) as HTMLElement;
  copy.querySelector("#pt-enter")?.setAttribute("tabindex", "-1");
  layer.append(copy);
  const reduced = reducedMotion();
  if (!reduced) {
    const dot = document.createElement("i");
    dot.className = "battle-entry-dot";
    layer.append(dot);
  }
  document.body.append(layer);
  const remove = () => {
    layer.remove();
    finish();
  };
  if (reduced) {
    const fade = layer.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: BATTLE_ENTRY_FADE_MS,
      easing: "linear",
      fill: "forwards",
    });
    fade.finished.then(remove, remove);
    return;
  }
  const total = BATTLE_ENTRY_CLOSE_MS + BATTLE_ENTRY_HOLD_MS;
  // 円は 520ms で点へ閉じ、そのあと 120ms 点だけを留める。
  const close = layer.animate(
    [
      {
        clipPath: "circle(150vmax at var(--entry-x) var(--entry-y))",
        offset: 0,
        easing: EASE_ENTER,
      },
      {
        clipPath: "circle(3px at var(--entry-x) var(--entry-y))",
        offset: BATTLE_ENTRY_CLOSE_MS / total,
        easing: "linear",
      },
      { clipPath: "circle(3px at var(--entry-x) var(--entry-y))", offset: 1 },
    ],
    { duration: total, fill: "forwards" },
  );
  close.finished.then(remove, remove);
}
