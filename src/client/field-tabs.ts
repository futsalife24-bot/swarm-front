import { menuMotion } from "./menu-effects";

// 共通タブ部品（R0-1 / R7 G）。画面側は role="tablist" に `field-tabs` クラスを付け、
// 中の role="tab" ボタンの選択・矢印キー・indicator・中身のクロスフェードをここに任せる。
// 動きを減らす設定では indicator は即時に移り、クロスフェードは出ない（menuMotion が判定）。
// 処理の確定（画面の状態の変更）は、この動きの終了を待たない。

/** R7 G: tab indicator の移動と中身のクロスフェード。160〜200ms の中央値。 */
export const FIELD_TAB_MS = 180;
/** R7-5: 出入りのイージング。 */
const EASE_ENTER = "cubic-bezier(.65,0,.25,1)";

const tabsOf = (tablist: HTMLElement) =>
  [...tablist.querySelectorAll<HTMLElement>(':scope > [role="tab"]')];

type IndicatorHost = HTMLElement & {
  _fieldTabsWatch?: ResizeObserver;
};

function indicatorOf(tablist: HTMLElement) {
  let bar = tablist.querySelector<HTMLElement>(":scope > .field-tab-indicator");
  if (!bar) {
    bar = document.createElement("i");
    bar.className = "field-tab-indicator";
    bar.setAttribute("aria-hidden", "true");
    tablist.append(bar);
  }
  return bar;
}

/** indicator を選択中のタブの下へ置く。animate=false なら即時。 */
function placeIndicator(
  tablist: HTMLElement,
  target?: HTMLElement,
  animate = false,
) {
  const selected =
    target ??
    tabsOf(tablist).find((tab) => tab.getAttribute("aria-selected") === "true");
  const bar = indicatorOf(tablist);
  if (!selected || !selected.offsetWidth) {
    bar.style.width = "0";
    return;
  }
  bar.classList.toggle("is-instant", !animate);
  bar.style.width = `${selected.offsetWidth}px`;
  bar.style.transform = `translate(${selected.offsetLeft}px, ${selected.offsetTop + selected.offsetHeight - 2}px)`;
}

/**
 * indicator を用意し、表示サイズが変わるたび（ダイアログが開いた時など）に置き直す。
 * from を渡すと、そのタブの位置から選択中のタブへ動く（画面を作り直す画面用）。
 */
export function mountFieldTabs(tablist: HTMLElement, from?: number) {
  const host = tablist as IndicatorHost;
  const start = from === undefined ? undefined : tabsOf(tablist)[from];
  if (start && start.getAttribute("aria-selected") !== "true") {
    placeIndicator(tablist, start, false);
    requestAnimationFrame(() => placeIndicator(tablist, undefined, true));
  } else placeIndicator(tablist, undefined, false);
  if (!host._fieldTabsWatch && typeof ResizeObserver !== "undefined") {
    let lastWidth: number | undefined;
    host._fieldTabsWatch = new ResizeObserver(() => {
      // 観測開始時の最初の通知では、動いている最中の indicator を止めない。
      const first = lastWidth === undefined;
      lastWidth = tablist.offsetWidth;
      const bar = indicatorOf(tablist);
      if (first && bar.style.width && bar.style.width !== "0") return;
      placeIndicator(tablist, undefined, false);
    });
    host._fieldTabsWatch.observe(tablist);
  }
}

/** 選択状態（aria-selected と roving tabindex）を揃え、indicator を動かす。 */
export function selectFieldTab(tablist: HTMLElement, index: number) {
  const tabs = tabsOf(tablist);
  tabs.forEach((tab, i) => {
    tab.setAttribute("aria-selected", String(i === index));
    tab.tabIndex = i === index ? 0 : -1;
  });
  placeIndicator(tablist, tabs[index], true);
}

/** 矢印・Home・End で隣のタブへ。選んだタブをクリックして、画面側の処理に一本化する。 */
export function bindFieldTabKeys(tablist: HTMLElement) {
  tablist.addEventListener("keydown", (event) => {
    const tabs = tabsOf(tablist);
    const current = tabs.indexOf(event.target as HTMLElement);
    if (current < 0) return;
    const next =
      event.key === "ArrowRight"
        ? (current + 1) % tabs.length
        : event.key === "ArrowLeft"
          ? (current + tabs.length - 1) % tabs.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? tabs.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    tabs[next].click();
    tabs[next].focus();
  });
}

/** R7 G: 中身のクロスフェード（新しい中身が 0→1）。動きを減らす設定では何もしない。 */
export function fieldTabCrossfade(panel: Element | null) {
  menuMotion(panel, [{ opacity: 0 }, { opacity: 1 }], FIELD_TAB_MS, () => {}, 1, {
    easing: EASE_ENTER,
  });
}
