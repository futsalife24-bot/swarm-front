import {
  LMF_CONTROL_VOICES,
  LMF_SOLDIER_VOICES,
  LMF_VOICE_NAMES,
  type LmfControlVoiceId,
  type LmfSoldierVoiceId,
} from "./lmf-voices";
import { menuMotion, menuTrace } from "./menu-effects";
import { formatDownloadBytes } from "./asset-download";
import { resourceFrame, shortageNote } from "./resource-frame";
import { VOICE_PREVIEW_OMITTED } from "./voice-frequency-setting";
import { readVoicePurchases, type VoiceStorage } from "./voice-purchases";
import { VOICE_PRICE_COINS, type VoiceShopHost } from "./voice-shop";
import type { VoiceTarget } from "./return-context";
import "./voice-shop-ui.css";

export const VOICE_SHOP_GUIDANCE = "声の変更は 設定 → 音声設定 からできます。";

export type VoiceShopRole = "control" | "soldier";
export type VoiceShopVoice = LmfControlVoiceId | LmfSoldierVoiceId;

export interface VoiceShopRow {
  readonly voice: VoiceShopVoice;
  readonly role: VoiceShopRole;
  readonly roleLabel: string;
  readonly name: string;
  readonly price: number;
  readonly owned: boolean;
  readonly affordable: boolean;
  readonly balanceAfterPurchase: number;
}

export interface VoiceShopView {
  readonly balance: number;
  readonly controlRows: readonly VoiceShopRow[];
  readonly soldierRows: readonly VoiceShopRow[];
}

export interface VoicePurchaseConfirmation {
  readonly name: string;
  readonly price: number;
  readonly currentCoins: number;
  readonly balanceAfterPurchase: number;
  readonly affordable: boolean;
}

export type VoiceShopConfirm = (
  title: string,
  content: string,
  action: () => void,
  confirmLabel?: string,
) => unknown;

function row(
  voice: VoiceShopVoice,
  role: VoiceShopRole,
  roleLabel: string,
  purchased: ReadonlySet<LmfControlVoiceId | LmfSoldierVoiceId>,
  balance: number,
): VoiceShopRow {
  return {
    voice,
    role,
    roleLabel,
    name: LMF_VOICE_NAMES[voice],
    price: VOICE_PRICE_COINS,
    owned: purchased.has(voice),
    affordable: balance >= VOICE_PRICE_COINS,
    balanceAfterPurchase: balance - VOICE_PRICE_COINS,
  };
}

export function buildVoiceShopView(
  purchased: readonly (LmfControlVoiceId | LmfSoldierVoiceId)[],
  balance: number,
): VoiceShopView {
  const owned = new Set(purchased);
  return {
    balance,
    controlRows: LMF_CONTROL_VOICES.map((voice) =>
      row(voice, "control", "管制AI", owned, balance),
    ),
    soldierRows: LMF_SOLDIER_VOICES.map((voice) =>
      row(voice, "soldier", "兵士", owned, balance),
    ),
  };
}

export function buildVoicePurchaseConfirmation(
  name: string,
  currentCoins: number,
): VoicePurchaseConfirmation {
  return {
    name,
    price: VOICE_PRICE_COINS,
    currentCoins,
    balanceAfterPurchase: currentCoins - VOICE_PRICE_COINS,
    affordable: currentCoins >= VOICE_PRICE_COINS,
  };
}

function confirmationMarkup(confirmation: VoicePurchaseConfirmation) {
  return `<p><strong>${confirmation.name}</strong>を購入します。</p><dl class="voice-shop-confirmation"><div><dt>価格</dt><dd>${resourceFrame("coins", confirmation.price, "cost")}</dd></div><div><dt>現在の残高</dt><dd>${resourceFrame("coins", confirmation.currentCoins)}</dd></div><div><dt>購入後の残高</dt><dd>${resourceFrame("coins", confirmation.balanceAfterPurchase)}</dd></div></dl>`;
}

function purchases(shop: VoiceShopHost) {
  if (!shop.voiceStorage) return [];
  try {
    return readVoicePurchases(shop.voiceStorage);
  } catch {
    return [];
  }
}

/** 基地のショップ札の3段目に出す状態（購入済み数／全ボイス数。行は管制AIと兵士を合わせた数）。 */
export function voiceShopOwnedSummary(storage: VoiceStorage | undefined) {
  let list: readonly (LmfControlVoiceId | LmfSoldierVoiceId)[] = [];
  try {
    if (storage) list = readVoicePurchases(storage);
  } catch {
    /* 読めないときはショップ画面と同じく0件として数える */
  }
  const view = buildVoiceShopView(list, 0);
  const rows = [...view.controlRows, ...view.soldierRows];
  return `購入済み ${rows.filter((entry) => entry.owned).length}/${rows.length}`;
}

/** 購入前の試聴ボタン。再生は共通の音声系（設定の試聴と同じ代表台詞）で、標準の再生部品は出さない（R1-4）。 */
function previewButton(
  row: VoiceShopRow,
  shop: VoiceShopHost,
  report: (message: string) => void,
) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.voiceShopAction = "preview";
  button.textContent = "試聴";
  button.setAttribute("aria-label", `${row.name}を試聴`);
  button.title = "購入前に代表台詞を聞けます";
  button.onclick = async () => {
    button.disabled = true;
    try {
      const played = await shop.auditionVoice!(
        row.role,
        row.voice,
        (got, total) =>
          report(
            `${row.name}の試聴用に音声を保存しています（${formatDownloadBytes(total)}）… ${Math.floor((got / total) * 100)}%`,
          ),
      );
      report(
        played === "filtered"
          ? VOICE_PREVIEW_OMITTED
          : played
            ? `${row.name}のサンプルを再生しています。`
            : "試聴できません。音量・保存状態を確認してください。",
      );
    } catch (error) {
      report(
        error instanceof DOMException && error.name === "QuotaExceededError"
          ? "保存容量が足りません。端末の空き容量を確保して再試行してください。"
          : error instanceof TypeError
            ? "通信できませんでした。接続を確認して再試行してください。"
            : (error as Error).message,
      );
    }
    button.disabled = false;
  };
  return button;
}

function shopRow(
  row: VoiceShopRow,
  shop: VoiceShopHost,
  canRecord: boolean,
  report: (message: string) => void,
  confirmPurchase: (
    target: VoiceShopRow,
    confirmation: VoicePurchaseConfirmation,
  ) => void,
) {
  const el = document.createElement("div");
  el.className = "voice-shop-row";
  el.dataset.voice = row.voice;
  el.dataset.role = row.role;
  el.dataset.owned = String(row.owned);

  const identity = document.createElement("div");
  identity.className = "voice-shop-identity";
  // 役割（管制AI／兵士）は節の見出しに出ているので、行では重ねて書かない。
  identity.innerHTML = `<strong>${row.name}</strong>`;
  const price = document.createElement("span");
  price.className = "voice-shop-price";
  price.innerHTML = resourceFrame("coins", row.price, "cost");
  const state = document.createElement("span");
  state.className = "voice-shop-state";
  const short = !row.owned && canRecord && !row.affordable;
  el.dataset.short = String(short);
  // 色を消しても読めるよう、購入済みは「✓」、残高不足は「残高不足」を文字で出す（R1-2）。
  state.textContent = row.owned ? "✓ 購入済み" : short ? "残高不足" : "未購入";
  el.append(identity, price, state);
  if (shop.auditionVoice) el.append(previewButton(row, shop, report));
  if (short) {
    // 残高不足の理由は title ではなく見える文字で示す（R5 無効ボタン）。
    const note = document.createElement("span");
    note.className = "voice-shop-short";
    note.innerHTML = shortageNote("coins", shop.getVoiceCoins(), row.price);
    identity.append(note);
  }

  if (!row.owned) {
    const action = document.createElement("button");
    action.type = "button";
    action.dataset.voiceShopAction = "buy";
    action.textContent = "購入";
    action.setAttribute("aria-label", `${row.name}を購入確認へ進む`);
    action.disabled = !canRecord || !row.affordable;
    action.title = !canRecord
      ? "この端末には購入記録を保存できません"
      : !row.affordable
        ? "攻略コインが足りません"
        : "購入内容を確認します";
    action.onclick = () => {
      const confirmation = buildVoicePurchaseConfirmation(
        row.name,
        shop.getVoiceCoins(),
      );
      if (!confirmation.affordable) return;
      confirmPurchase(row, confirmation);
    };
    el.append(action);
  }
  return el;
}

export function mountVoiceTab(
  root: HTMLElement,
  shop: VoiceShopHost,
  confirm: VoiceShopConfirm,
  refreshBalance: () => void,
  target?: VoiceTarget,
) {
  const status = document.createElement("p");
  status.className = "voice-shop-status";
  status.role = "status";
  status.setAttribute("aria-live", "polite");
  root.innerHTML = `<div class="voice-shop-catalog"><section class="voice-shop-section" data-voice-shop-section="control"><h3>管制AI</h3><div class="voice-shop-list" role="list" aria-label="管制AIボイス"></div></section><section class="voice-shop-section" data-voice-shop-section="soldier"><h3>兵士</h3><div class="voice-shop-list" role="list" aria-label="兵士ボイス"></div></section></div>`;
  root.append(status);
  const controlList = root.querySelector<HTMLElement>(
    '[data-voice-shop-section="control"] .voice-shop-list',
  )!;
  const soldierList = root.querySelector<HTMLElement>(
    '[data-voice-shop-section="soldier"] .voice-shop-list',
  )!;
  const guidance = document.createElement("p");
  guidance.className = "voice-shop-guidance";
  guidance.textContent = VOICE_SHOP_GUIDANCE;
  status.after(guidance);

  function confirmPurchase(
    target: VoiceShopRow,
    confirmation: VoicePurchaseConfirmation,
  ) {
    confirm(
      `${target.name}の購入確認`,
      confirmationMarkup(confirmation),
      () => {
        shop.purchaseVoice(target.voice);
        refreshBalance();
        render(`${target.name}を購入しました。${VOICE_SHOP_GUIDANCE}`);
        markPurchased(target.voice);
      },
      "購入する",
    );
  }

  /** 購入した行だけに、購入済み表示への切替の動きを付ける（R7 E。画面全体は動かさない）。 */
  function markPurchased(voice: VoiceShopVoice) {
    const state = root.querySelector<HTMLElement>(
      `.voice-shop-row[data-voice="${voice}"] .voice-shop-state`,
    );
    if (!state) return;
    menuMotion(
      state,
      [
        { opacity: 0, transform: "translateY(4px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      240,
    );
    menuTrace(state.closest<HTMLElement>(".voice-shop-row"), true);
  }

  /** 試聴の進み具合・結果を、同じ状態表示に出す（購入結果の表示と共用）。 */
  function say(message: string) {
    status.textContent = message;
    guidance.hidden = true;
  }

  function render(message?: string) {
    const canRecord = !!shop.voiceStorage;
    const view = buildVoiceShopView(purchases(shop), shop.getVoiceCoins());
    controlList.replaceChildren(
      ...view.controlRows.map((entry) =>
        shopRow(entry, shop, canRecord, say, confirmPurchase),
      ),
    );
    soldierList.replaceChildren(
      ...view.soldierRows.map((entry) =>
        shopRow(entry, shop, canRecord, say, confirmPurchase),
      ),
    );
    status.textContent =
      message ?? (canRecord ? "" : "この端末には購入記録を保存できません。");
    guidance.hidden = !!message;
  }

  render();
  if (target) showTarget(root, target);
}

/** 案内された役割セクションの該当行を見える位置へ出し、強調してフォーカスする。 */
function showTarget(root: HTMLElement, target: VoiceTarget) {
  const row = root.querySelector<HTMLElement>(
    `[data-voice-shop-section="${target.role}"] .voice-shop-row[data-voice="${target.voice}"]`,
  );
  if (!row) return;
  row.dataset.target = "true";
  const catalog = row.closest<HTMLElement>(".voice-shop-catalog");
  const align = () => {
    if (row.isConnected) row.scrollIntoView({ block: "center" });
  };
  // 画面の組み立て直後はレイアウトが落ち着くまで高さが変わるため、描画後と寸法変化の間だけ位置を合わせ直す。
  requestAnimationFrame(() => {
    align();
    row
      .querySelector<HTMLElement>("button:not(:disabled)")
      ?.focus({ preventScroll: true });
  });
  if (catalog) {
    const watch = new ResizeObserver(align);
    watch.observe(catalog);
    setTimeout(() => watch.disconnect(), 800);
  }
}
