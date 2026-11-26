import { isVoiceRate, VOICE_RATES, type VoiceRate } from "./voice-rate";
/** 設定 → 音声設定: 管制AI・兵士の声の選択・ダウンロード・試聴。 */
import { loadVoiceEnabled } from "./control-voice-enabled";
import { formatDownloadBytes } from "./asset-download";
import {
  CONTROL_VOICES,
  CONTROL_VOICE_NAMES,
  isControlVoiceUnlocked,
  loadControlVoice,
  type ControlVoiceId,
} from "./control-voice";
import {
  controlVoicePacks,
  type ControlVoicePackState,
  type ControlVoicePacks,
} from "./control-voice-packs";
import { closeMenuDialog, markFullHeightDialog, menuDialog } from "./menu-ui";
import {
  mountVoiceFrequency,
  VOICE_PREVIEW_OMITTED,
} from "./voice-frequency-setting";
import { isLmfControlVoice, isLmfSoldierVoice } from "./lmf-voices";
import {
  SOLDIER_VOICE_REGISTRY,
  loadSoldierVoice,
  saveSoldierVoice,
  type SoldierVoiceId,
} from "./soldier-voice";
import { soldierVoicePacks } from "./control-voice-packs";
import { hasVoicePurchase } from "./voice-purchases";
import type { VoiceShopHost } from "./voice-shop";
import type {
  OpenVoiceShop,
  VoiceSettingsReturn,
  VoiceTarget,
} from "./return-context";
import "./control-voice-menu.css";

export interface ControlVoiceHost {
  readonly controlVoiceRate: VoiceRate;
  readonly soldierVoiceRate: VoiceRate;
  setControlVoiceRate(rate: VoiceRate): void;
  setSoldierVoiceRate(rate: VoiceRate): void;
  setControlVoice(voice: ControlVoiceId): void;
  setControlVoiceEnabled(enabled: boolean): void;
  previewControlVoice(voice: ControlVoiceId): Promise<boolean | "filtered">;
  previewSoldierVoice(voice: SoldierVoiceId): Promise<boolean | "filtered">;
  stopControlPreview(): void;
}

const NOTES: Record<ControlVoiceId, string> = {
  hiromi: "既定の声・基礎訓練の音声を含む",
  hiyori: "管制AIの台詞",
  yoko: "管制AIの台詞",
  borus: "管制AI・兵士の両方で使えます",
  burou: "管制AIの台詞",
  kabaru: "管制AI・兵士の両方で使えます",
  ryua: "管制AIの台詞",
  mogu: "管制AIの台詞",
  raseru: "管制AIの台詞",
  monshitto: "管制AIの台詞",
  nikorasu: "管制AI・兵士の両方で使えます",
};
const LOCKED: Record<ControlVoiceId, string> = {
  hiromi: "",
  hiyori: "支給ボックスで受け取ると使えます",
  yoko: "今後の配布で解放",
  borus: NOTES.borus,
  burou: "ショップで購入すると使えます",
  kabaru: NOTES.kabaru,
  ryua: "ショップで購入すると使えます",
  mogu: "ショップで購入すると使えます",
  raseru: "ショップで購入すると使えます",
  monshitto: "ショップで購入すると使えます",
  nikorasu: NOTES.nikorasu,
};
const STATE_LABEL: Record<ControlVoicePackState, string> = {
  missing: "↓ 未ダウンロード",
  downloading: "ダウンロード中",
  ready: "✓ 保存済み",
  outdated: "更新あり",
};

function mountVoiceRate(
  select: HTMLSelectElement,
  rate: VoiceRate,
  onChange: (rate: VoiceRate) => void,
) {
  for (const value of VOICE_RATES)
    select.add(
      new Option(value === 1 ? "通常（1.0倍）" : value + "倍速", String(value)),
    );
  select.value = String(rate);
  select.onchange = () => {
    const value = Number(select.value);
    if (isVoiceRate(value)) onChange(value);
  };
}

export function openControlVoiceMenu(
  owner: HTMLDialogElement | undefined,
  host: ControlVoiceHost,
  packs: ControlVoicePacks = controlVoicePacks,
  shop?: VoiceShopHost,
  openVoiceShop?: OpenVoiceShop,
  resume: VoiceSettingsReturn = {},
) {
  const d = menuDialog(
    "音声設定",
    `<div class="cv-notice"><p>未ダウンロードの声は再生されません。</p></div>
    <section class="cv-section" aria-label="管制AIボイス">
      <h3>管制AI</h3>
      <div class="cv-options"><label>管制AIの再生速度 <select data-cv-rate="control" aria-label="管制AIの再生速度"></select></label></div>
      <div class="cv-list" role="radiogroup" aria-label="使う管制AIの声"></div>
    </section>
    <section class="cv-section" aria-label="兵士ボイス">
      <h3>兵士</h3>
      <div class="cv-options"><label>兵士の再生速度 <select data-cv-rate="soldier" aria-label="兵士の再生速度"></select></label></div>
      <div class="cv-list" data-cv-soldier-list role="radiogroup" aria-label="使う兵士の声"></div>
    </section>
    <small class="cv-note">音声はこのブラウザに保存します。基礎訓練と初回ガイドはヒロミの声です。武器強化案内も、LMFの管制AI声を選択中はヒロミの声で再生します。</small>
    <p class="cv-status" role="status" aria-live="polite"></p>`,
    "SETTINGS / VOICE",
    "shutter",
  );
  d.classList.add("cv-dialog");
  markFullHeightDialog(d);
  const body = d.querySelector<HTMLElement>(".menu-dialog-body")!;
  const notice = d.querySelector<HTMLElement>(".cv-notice")!;
  notice.append(d.querySelector(":scope > .reading-guide")!);
  body.before(notice);
  const list = d.querySelector<HTMLElement>(".cv-list")!;
  const soldierList = d.querySelector<HTMLElement>("[data-cv-soldier-list]")!;
  const status = d.querySelector<HTMLElement>(".cv-status")!;
  body.after(status);
  const controlRate = body.querySelector<HTMLSelectElement>(
    '[data-cv-rate="control"]',
  )!;
  const soldierRate = body.querySelector<HTMLSelectElement>(
    '[data-cv-rate="soldier"]',
  )!;
  mountVoiceRate(controlRate, host.controlVoiceRate, (rate) =>
    host.setControlVoiceRate(rate),
  );
  mountVoiceRate(soldierRate, host.soldierVoiceRate, (rate) =>
    host.setSoldierVoiceRate(rate),
  );
  const stopPreview = () => host.stopControlPreview();
  mountVoiceFrequency(
    controlRate.closest("label")!,
    "control",
    status,
    stopPreview,
  );
  mountVoiceFrequency(
    soldierRate.closest("label")!,
    "soldier",
    status,
    stopPreview,
  );
  const progress = new Map<ControlVoiceId, number>();
  const storage = shop?.voiceStorage;
  let closed = false;
  let drawing = 0;
  let soldierDrawing = 0;
  const ownerClosed = () => closeMenuDialog(d);
  owner?.addEventListener("close", ownerClosed, { once: true });
  const unsubscribe = packs.subscribe(() => void render());
  const unsubscribeSoldier = soldierVoicePacks.subscribe(
    () => void renderSoldiers(),
  );
  d.addEventListener(
    "close",
    () => {
      closed = true;
      host.stopControlPreview();
      unsubscribe();
      unsubscribeSoldier();
      owner?.removeEventListener("close", ownerClosed);
    },
    { once: true },
  );
  function goShop(target: VoiceTarget) {
    if (!openVoiceShop) return;
    const back: VoiceSettingsReturn = {
      via: resume.via,
      scrollTop: body.scrollTop,
      focus: target,
    };
    closeMenuDialog(owner ?? d);
    openVoiceShop(target, back);
  }
  /** 戻ったとき、案内ボタンを押した行へスクロールとフォーカスを返す。 */
  function restoreResume() {
    if (resume.scrollTop !== undefined) body.scrollTop = resume.scrollTop;
    const target = resume.focus;
    if (!target) return;
    const container = target.role === "soldier" ? soldierList : list;
    const row = container.querySelector<HTMLElement>(
      `.cv-row[data-voice="${target.voice}"]`,
    );
    row
      ?.querySelector<HTMLElement>("[data-cv-action=shop]")
      ?.focus({ preventScroll: true });
  }
  async function render() {
    const generation = ++drawing;
    const selected = loadVoiceEnabled() ? loadControlVoice(storage) : "none";
    const states = await Promise.all(
      CONTROL_VOICES.map((voice) => packs.state(voice)),
    );
    if (closed || generation !== drawing) return;
    list.replaceChildren(
      noVoiceRow(selected === "none"),
      ...CONTROL_VOICES.map((voice, index) =>
        row(voice, states[index], selected === voice),
      ),
    );
  }
  function noVoiceRow(selected: boolean) {
    const el = document.createElement("div");
    el.className = "cv-row cv-none";
    el.dataset.voice = "none";
    el.dataset.selected = String(selected);
    el.innerHTML = `<label class="cv-pick"><input type="radio" name="cv-voice" value="none" ${selected ? "checked" : ""}><b>ボイスなし</b></label><span class="cv-state">${selected ? "選択中" : ""}</span>`;
    el.querySelector("input")!.onchange = () => {
      host.setControlVoiceEnabled(false);
      status.textContent = "管制AIボイスをオフにしました。";
      void render();
    };
    return el;
  }
  function row(
    voice: ControlVoiceId,
    state: ControlVoicePackState,
    selected: boolean,
  ) {
    const unlocked = voice !== "yoko" && isControlVoiceUnlocked(voice, storage),
      entry = packs.entry(voice);
    const el = document.createElement("div");
    el.className = "cv-row";
    el.dataset.voice = voice;
    el.dataset.selected = String(selected);
    el.dataset.state = unlocked ? state : "locked";
    const pick = document.createElement("label");
    pick.className = "cv-pick";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "cv-voice";
    radio.value = voice;
    radio.checked = selected;
    radio.disabled = !unlocked;
    radio.onchange = () => {
      host.setControlVoice(voice);
      status.textContent =
        state === "ready"
          ? `${CONTROL_VOICE_NAMES[voice]}の声に切り替えました。`
          : state === "outdated" && entry?.previous
            ? `${CONTROL_VOICE_NAMES[voice]}を選びました。新しい台詞を使うには音声を更新してください。`
            : entry
              ? `${CONTROL_VOICE_NAMES[voice]}を選びました。ダウンロードするまで音声は再生されません。`
              : `${CONTROL_VOICE_NAMES[voice]}を選びました。音声は準備中です。`;
      void render();
    };
    const name = document.createElement("b");
    name.textContent =
      CONTROL_VOICE_NAMES[voice] + (selected ? " · 選択中" : "");
    const note = document.createElement("small");
    note.textContent = unlocked ? NOTES[voice] : LOCKED[voice];
    pick.append(radio, name, note);
    const size = document.createElement("span");
    size.className = "cv-size";
    size.textContent = entry ? formatDownloadBytes(entry.bytes) : "—";
    const label = document.createElement("span");
    label.className = "cv-state";
    const percent = progress.get(voice);
    label.textContent = !unlocked
      ? isLmfControlVoice(voice) && !entry
        ? "音声準備中"
        : "未解放"
      : !entry
        ? "音声準備中"
        : state === "downloading" && percent !== undefined
          ? `${STATE_LABEL[state]} ${percent}%`
          : STATE_LABEL[state];
    el.append(pick, size, label);
    el.append(previewButton(voice, unlocked, state));
    if (!unlocked && isLmfControlVoice(voice))
      el.append(
        shopButton(CONTROL_VOICE_NAMES[voice], { role: "control", voice }),
      );
    if (unlocked && entry && state !== "ready") {
      const action = document.createElement("button");
      action.type = "button";
      action.dataset.cvAction = "download";
      action.textContent = state === "outdated" ? "更新" : "ダウンロード";
      action.disabled = state === "downloading";
      action.setAttribute(
        "aria-label",
        `${CONTROL_VOICE_NAMES[voice]}の音声を${action.textContent}`,
      );
      action.onclick = () => void download(voice);
      el.append(action);
    }
    return el;
  }
  function previewButton(
    voice: ControlVoiceId,
    unlocked: boolean,
    state: ControlVoicePackState,
  ) {
    const preview = document.createElement("button");
    preview.type = "button";
    preview.dataset.cvAction = "preview";
    preview.textContent = "試聴";
    preview.setAttribute("aria-label", `${CONTROL_VOICE_NAMES[voice]}を試聴`);
    preview.disabled = !unlocked || state !== "ready";
    preview.title = !unlocked
      ? "未解放のため試聴できません"
      : state !== "ready"
        ? "ダウンロード後に試聴できます"
        : "代表台詞を再生";
    preview.onclick = async () => {
      preview.disabled = true;
      const played = await host.previewControlVoice(voice);
      if (closed) return;
      if (played === "filtered") status.textContent = VOICE_PREVIEW_OMITTED;
      else
        status.textContent = played
          ? `${CONTROL_VOICE_NAMES[voice]}のサンプルを再生しています。`
          : "試聴できません。音量・保存状態を確認してください。";
      preview.disabled = false;
    };
    return preview;
  }
  function shopButton(name: string, target: VoiceTarget) {
    const action = document.createElement("button");
    action.type = "button";
    action.dataset.cvAction = "shop";
    action.textContent = "ショップで購入";
    action.setAttribute("aria-label", `${name}をショップで確認する`);
    action.disabled = !openVoiceShop;
    action.title = openVoiceShop
      ? "ショップへ移動します"
      : "ショップは基地から開けます";
    action.onclick = () => goShop(target);
    return action;
  }
  async function renderSoldiers(message?: string) {
    const generation = ++soldierDrawing;
    const selected = loadSoldierVoice(storage);
    const states = await Promise.all(
      SOLDIER_VOICE_REGISTRY.map(async ({ id }) =>
        id === "young-soldier" || !isLmfSoldierVoice(id)
          ? ("ready" as const)
          : await soldierVoicePacks.state(id),
      ),
    );
    if (closed || generation !== soldierDrawing) return;
    soldierList.replaceChildren(
      ...SOLDIER_VOICE_REGISTRY.map((entry, index) =>
        soldierRow(entry, states[index], selected === entry.id),
      ),
    );
    if (message) status.textContent = message;
  }
  function soldierRow(
    entry: (typeof SOLDIER_VOICE_REGISTRY)[number],
    state: ControlVoicePackState,
    selected: boolean,
  ) {
    const lmf = isLmfSoldierVoice(entry.id);
    const owned = entry.free || hasVoicePurchase(entry.id, storage);
    const packEntry = lmf ? soldierVoicePacks.entry(entry.id) : undefined;
    const el = document.createElement("div");
    el.className = "cv-row";
    el.dataset.voice = entry.id;
    el.dataset.role = "soldier";
    el.dataset.selected = String(selected);
    el.dataset.state = owned ? state : "locked";
    const pick = document.createElement("label");
    pick.className = "cv-pick";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "cv-soldier-voice";
    radio.value = entry.id;
    radio.checked = selected;
    radio.disabled = !owned;
    radio.onchange = () => {
      if (!saveSoldierVoice(entry.id, storage)) {
        status.textContent = "兵士の声を保存できませんでした。";
        void renderSoldiers();
        return;
      }
      status.textContent = `${entry.name}の兵士ボイスに切り替えました。`;
      void renderSoldiers();
    };
    const name = document.createElement("b");
    name.textContent = entry.name + (selected ? " · 選択中" : "");
    const note = document.createElement("small");
    note.textContent = entry.free
      ? "既定の兵士ボイス"
      : ["borus", "kabaru", "nikorasu"].includes(entry.id)
        ? "管制AI・兵士の両方で使えます"
        : "兵士の台詞";
    pick.append(radio, name, note);
    const size = document.createElement("span");
    size.className = "cv-size";
    size.textContent = packEntry ? formatDownloadBytes(packEntry.bytes) : "—";
    const label = document.createElement("span");
    label.className = "cv-state";
    label.textContent = !owned
      ? packEntry
        ? "未購入"
        : "音声準備中"
      : entry.free
        ? "✓ 同梱"
        : state === "ready"
          ? STATE_LABEL.ready
          : STATE_LABEL[state];
    el.append(pick, size, label);
    const preview = document.createElement("button");
    preview.type = "button";
    preview.dataset.cvAction = "soldier-preview";
    preview.textContent = "試聴";
    preview.setAttribute("aria-label", `${entry.name}の兵士ボイスを試聴`);
    preview.disabled = !owned || (lmf && state !== "ready");
    preview.onclick = async () => {
      preview.disabled = true;
      const played = await host.previewSoldierVoice(entry.id);
      if (closed) return;
      if (played === "filtered") status.textContent = VOICE_PREVIEW_OMITTED;
      else
        status.textContent = played
          ? `${entry.name}の兵士ボイスを再生しています。`
          : "試聴できません。音量・保存状態を確認してください。";
      preview.disabled = false;
    };
    el.append(preview);
    if (!owned && lmf)
      el.append(shopButton(entry.name, { role: "soldier", voice: entry.id }));
    if (owned && lmf && packEntry && state !== "ready") {
      const action = document.createElement("button");
      action.type = "button";
      action.dataset.cvAction = "download";
      action.textContent = state === "outdated" ? "更新" : "ダウンロード";
      action.disabled = state === "downloading";
      action.setAttribute(
        "aria-label",
        `${entry.name}の兵士音声を${action.textContent}`,
      );
      action.onclick = async () => {
        const voice = entry.id;
        if (!isLmfSoldierVoice(voice)) return;
        status.textContent = `${entry.name}の兵士音声をダウンロードしています…`;
        try {
          await soldierVoicePacks.download(voice);
          if (!closed)
            status.textContent = `${entry.name}の兵士音声を保存しました。`;
        } catch (error) {
          if (!closed)
            status.textContent =
              error instanceof DOMException &&
              error.name === "QuotaExceededError"
                ? "保存容量が足りません。端末の空き容量を確保して再試行してください。"
                : error instanceof TypeError
                  ? "通信できませんでした。接続を確認して再試行してください。"
                  : (error as Error).message;
        }
        void renderSoldiers();
      };
      el.append(action);
    }
    return el;
  }
  async function download(voice: ControlVoiceId) {
    status.textContent = `${CONTROL_VOICE_NAMES[voice]}の音声をダウンロードしています…`;
    progress.set(voice, 0);
    try {
      await packs.download(voice, (received, total) => {
        const percent = Math.floor((received / Math.max(1, total)) * 100);
        if (percent === progress.get(voice)) return;
        progress.set(voice, percent);
        const label = list.querySelector(
          `.cv-row[data-voice="${voice}"] .cv-state`,
        );
        if (label) label.textContent = `ダウンロード中 ${percent}%`;
      });
      if (!closed)
        status.textContent = `${CONTROL_VOICE_NAMES[voice]}の音声を保存しました。`;
    } catch (error) {
      if (!closed)
        status.textContent =
          error instanceof DOMException && error.name === "QuotaExceededError"
            ? "保存容量が足りません。端末の空き容量を確保して再試行してください。"
            : error instanceof TypeError
              ? "通信できませんでした。接続を確認して再試行してください。"
              : (error as Error).message;
    } finally {
      progress.delete(voice);
      void render();
    }
  }
  void Promise.all([render(), renderSoldiers()]).then(() => {
    if (!closed) restoreResume();
  });
  return d;
}
