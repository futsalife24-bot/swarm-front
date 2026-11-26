import { showModalAfterFullscreen } from "./landscape";
import {
  menuMotion,
  menuNew,
  menuRise,
  menuScreenEntrance,
} from "./menu-effects";
import {
  afterMenuCardTransition,
  prepareScreenDialogShutter,
} from "./screen-transition";

/** A dialog awaiting fullscreen has no native close event until it is open. */
export function closeMenuDialog(dialog: HTMLDialogElement) {
  if (!dialog.isConnected) return;
  if (dialog.open) dialog.close();
  else dialog.dispatchEvent(new Event("close"));
  // menuDialog's close listener removes the node, cancels its queued show,
  // disconnects observers and runs the caller's normal resource cleanup.
}

/** Shared, native modal: Escape, focus containment and return focus are browser managed. */
export function menuDialog(
  title: string,
  content: string,
  eyebrow = "SYSTEM",
  /**
   * "riser"＝確認・一時停止（R7 C：せり上がりだけ。画面全体のシャッターは出さない）。
   * "shutter"＝画面型ダイアログ（R7 B：スプリットシャッターだけ。せり上がりは重ねない）。
   */
  motion: "screen" | "riser" | "shutter" = "screen",
) {
  const trigger = document.activeElement as HTMLElement | null;
  const dialog = document.createElement("dialog");
  dialog.className = "menu-dialog field-panel";
  // 設定から続けて開く補助画面も、開いたまま縦向きに回せるようにする。
  if (document.body.querySelector(":scope > dialog[data-portrait-menu]"))
    dialog.setAttribute("data-portrait-menu", "");
  if (motion !== "screen") dialog.dataset.motion = motion;
  // R7 B: 開く前の画面を撮っておき、開いた時点で明示的に1回だけ再生する。
  const playShutter =
    motion === "shutter" ? prepareScreenDialogShutter() : undefined;
  dialog.setAttribute("aria-labelledby", "menu-dialog-title");
  dialog.innerHTML = `<header class="field-header"><div><div class="eyebrow">${eyebrow}</div><h2 id="menu-dialog-title">${title}</h2></div><button type="button" class="dialog-close" aria-label="閉じる" autofocus>閉じる ×</button></header><div class="menu-dialog-body" tabindex="0">${content}</div>`;
  dialog.querySelector<HTMLButtonElement>(".dialog-close")!.onclick = () =>
    dialog.close();
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  });
  document.body.append(dialog);
  let stopEntrance = () => {};
  const enter = () => {
    if (!dialog.open) return;
    reveal.disconnect();
    if (
      motion === "riser" &&
      afterMenuCardTransition(() => {
        dialog.removeAttribute("data-waiting-card-motion");
        if (dialog.open) stopEntrance = menuRise(dialog);
      })
    ) {
      dialog.setAttribute("data-waiting-card-motion", "");
      return;
    }
    stopEntrance =
      motion === "shutter"
        ? menuScreenEntrance(dialog, playShutter?.() ?? false)
        : motion === "riser"
          ? menuRise(dialog)
          : menuMotion(
              dialog,
              [
                { opacity: 0, transform: "translateY(8px) scale(.985)" },
                { opacity: 1, transform: "translateY(0) scale(1)" },
              ],
              240,
            );
  };
  const reveal = new MutationObserver(enter);
  reveal.observe(dialog, { attributes: true, attributeFilter: ["open"] });
  dialog.addEventListener("close", () => {
    reveal.disconnect();
    stopEntrance();
  });
  // R4-5: 画面型（シャッター）は「画面型」幅、それ以外は既定の「確認」幅。
  if (motion === "shutter") dialog.classList.add("is-screen-dialog");
  if (title === "更新履歴") menuNew(dialog.querySelector(".release-entry h3"));
  showModalAfterFullscreen(dialog);
  enter();
  const guide = document.createElement("div");
  guide.className = "reading-guide";
  guide.textContent = "続きは上下にスクロール ↕";
  dialog.append(guide);
  const body = dialog.querySelector<HTMLElement>(".menu-dialog-body")!;
  const update = () => {
    guide.hidden = body.scrollHeight <= body.clientHeight + 1;
    guide.textContent =
      body.scrollTop + body.clientHeight >= body.scrollHeight - 2
        ? "末尾まで表示しました · 上に戻る ↑"
        : "続きは上下にスクロール ↕";
  };
  let guideFrame = 0;
  const resize = new ResizeObserver(() => {
    // Showing the guide changes the space available to the observed body.
    cancelAnimationFrame(guideFrame);
    guideFrame = requestAnimationFrame(update);
  });
  resize.observe(body);
  const changed = new MutationObserver(update);
  changed.observe(body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden"],
  });
  body.addEventListener("scroll", update, { passive: true });
  dialog.addEventListener("close", () => {
    resize.disconnect();
    cancelAnimationFrame(guideFrame);
    changed.disconnect();
  });
  return dialog;
}

/**
 * 画面型ダイアログ（設定・音声設定・サウンドテスト・作戦選択等）の幅クラス。
 * 幅は R4-5 の2種類だけ：確認＝最大760px（既定）／画面型＝ビューポート幅−32px。
 */
export function markScreenDialog<T extends HTMLElement>(dialog: T): T {
  dialog.classList.add("is-screen-dialog");
  return dialog;
}

export function markFullHeightDialog(dialog: HTMLDialogElement) {
  markScreenDialog(dialog);
  dialog.classList.add("is-full-height-dialog");
  dialog.setAttribute("data-portrait-menu", "");
}

export interface ConfirmActionsOptions {
  /** 結果が分かる名前（例：「購入する」「解体する」）。「確定」だけにしない。 */
  confirmLabel: string;
  cancelLabel?: string;
  confirmId?: string;
  cancelId?: string;
  /** 取り消せない操作（既存の危険操作の色を使う。配置は変えない）。 */
  danger?: boolean;
}

/**
 * R5-1 確認ダイアログの共通の型：「本文 → 下部アクション」。
 * 下部アクションは右から 主操作（確定）／キャンセル。見出しの右上には何も置かない
 * （ヘッダーの「閉じる ×」は確認では出さない。キャンセルが同じ効果を持つ＝R5-2）。
 */
export function mountConfirmActions(
  dialog: HTMLDialogElement,
  options: ConfirmActionsOptions,
) {
  dialog.classList.add("is-confirm-dialog");
  dialog.querySelector(":scope > header > .dialog-close")?.remove();
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "confirm-cancel";
  cancel.textContent = options.cancelLabel ?? "キャンセル";
  cancel.autofocus = true;
  if (options.cancelId) cancel.id = options.cancelId;
  const confirm = document.createElement("button");
  confirm.type = "button";
  confirm.className = options.danger ? "danger" : "primary";
  confirm.textContent = options.confirmLabel;
  if (options.confirmId) confirm.id = options.confirmId;
  const actions = document.createElement("div");
  actions.className = "dialog-actions field-footer confirm-actions";
  actions.append(cancel, confirm);
  const body = dialog.querySelector(":scope > .menu-dialog-body");
  if (body) body.after(actions);
  else dialog.append(actions);
  cancel.onclick = () => dialog.close();
  // 誤操作を避けるため、開いた時の初期フォーカスはキャンセル（従来の「閉じる」と同じ）。
  if (dialog.open) cancel.focus({ preventScroll: true });
  return { cancel, confirm, actions };
}

const paths = {
  sortie:
    '<path d="m5 19 5-9 9-5-5 9-9 5Z"/><path d="m10 10 4 4M3 3h5M3 3v5m18 13h-5m5 0v-5"/>',
  squad:
    '<circle cx="9" cy="8" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3m2-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 4v2"/>',
  armory: '<path d="M4 7h16v13H4zM8 7V4h8v3M4 12h16m-10 0v3h4v-3"/>',
  report: '<path d="M6 3h12v18H6zM9 7h6m-6 4h6m-6 4h3"/>',
  settings:
    '<path d="M4 6h16M4 12h16M4 18h16"/><path d="M8 3v6m8 0v6M9 15v6"/>',
} as const;
export function menuIcon(name: keyof typeof paths) {
  return `<svg class="menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

/** Keep list position and keyboard focus when the same menu updates its DOM. */
export function restoreMenuPosition(
  root: HTMLElement,
  selector: string,
  top: number,
  focus?: string,
) {
  const list = root.querySelector(selector);
  if (list) list.scrollTop = top;
  if (focus)
    root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
}
