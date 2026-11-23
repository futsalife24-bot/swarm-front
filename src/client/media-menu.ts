import { backgroundMusic, type MusicTrack } from "./bgm";
import { menuMotion } from "./menu-effects";
import { closeMenuDialog, menuDialog } from "./menu-ui";
import { MediaVolume } from "./media-volume";
import { MediaPlayback, fetchMedia } from "./media-playback";
import "./media-menu.css";
import {
  mountVoiceFrequency,
  VOICE_PREVIEW_OMITTED,
} from "./voice-frequency-setting";
import { shouldPlayVoice } from "./voice-frequency";
import {
  SOLDIER_VOICES,
  SOLDIER_PATH,
  SOLDIER_VOICE_REGISTRY,
  loadSoldierVoice,
  saveSoldierVoice,
  soldierVoiceClip,
  type SoldierClip,
} from "./soldier-voice";
import { openAssetDownloadMenu } from "./asset-download-menu";
import {
  openControlVoiceMenu,
  type ControlVoiceHost,
} from "./control-voice-menu";
import { soldierVoicePacks } from "./control-voice-packs";
import { hasVoicePurchase, type VoiceStorage } from "./voice-purchases";
import { isLmfSoldierVoice } from "./lmf-voices";
import { VOICE_PRICE_COINS, type VoiceShopHost } from "./voice-shop";
import { VoiceClipResolver } from "./voice-clip-resolver";

export const SOUND_TEST_TRACKS: readonly { id: MusicTrack; label: string }[] = [
  { id: "title", label: "タイトル / 戦線の灯" },
  { id: "base", label: "基地 / 帰還した場所" },
  { id: "prepare", label: "出撃準備 / 出撃待機" },
  { id: "lobby", label: "協力ロビー / 集結、次の戦場へ" },
  { id: "report", label: "エネミーレポート / 不完全な模倣" },
  { id: "clear", label: "作戦完了 / 作戦完了" },
  { id: "victory", label: "戦果 / 次の戦場へ" },
  { id: "map-0", label: "灰明の街区 / 灰色の前線" },
  { id: "map-1", label: "薄暮の倉庫地区 / 交差する射線" },
  { id: "map-2", label: "蒼鉄の工業区 / 蒼鉄圧力" },
  { id: "map-3", label: "風渡る草原 / 風を裂く進軍" },
  { id: "map-4", label: "白嶺の雪峡 / 凍てつく戦線" },
  { id: "map-5", label: "晶脈の地底巣 / 晶脈の鼓動" },
];
export const PV_SOURCE = "assets/video/swarm-front-pv-v13.mp4";

/** Both clients share the same settings entries and media lifetime. */
export function mountMediaMenu(
  owner: HTMLDialogElement,
  volume: () => number,
  musicVolume: () => number = volume,
  controlVoice?: ControlVoiceHost,
  shop?: VoiceShopHost,
) {
  const entries = document.createElement("nav");
  entries.className = "settings-media";
  entries.setAttribute("aria-label", "データ保存・音楽・映像");
  entries.innerHTML = `<button type="button" data-download-menu>データを事前ダウンロード</button>${controlVoice ? '<button type="button" data-control-voice>管制AIボイス</button>' : ""}<button type="button" data-sound-test>サウンドテスト</button><button type="button" data-pv>PVを見る</button>`;
  const panel = owner.querySelector("#settings-save");
  const name = panel?.querySelector(".player-name-setting");
  if (name) name.after(entries);
  else (panel ?? owner.querySelector(".menu-dialog-body"))!.append(entries);
  let active: HTMLDialogElement | undefined;
  const voiceButton = entries.querySelector<HTMLButtonElement>(
    "[data-control-voice]",
  );
  if (voiceButton && controlVoice)
    voiceButton.onclick = () => {
      if (active) return;
      active = openControlVoiceMenu(owner, controlVoice, undefined, shop);
      active.addEventListener(
        "close",
        () => {
          active = undefined;
        },
        { once: true },
      );
    };
  entries.querySelector<HTMLButtonElement>("[data-download-menu]")!.onclick =
    () => {
      if (active) return;
      active = openAssetDownloadMenu(owner);
      active.addEventListener(
        "close",
        () => {
          active = undefined;
        },
        { once: true },
      );
    };
  const open = (video: boolean) => {
    if (active) return;
    const d = menuDialog(
      video ? "SWARM FRONT PV" : "サウンドテスト",
      `${video ? '<video controls playsinline preload="none" aria-label="SWARM FRONT PV"></video>' : `<div class="sound-test-soldier"><label>兵士の声 <select data-soldier-voice aria-label="兵士の声"></select></label><button type="button" data-soldier-action hidden></button><span data-soldier-state role="status"></span></div><label class="sound-test-select">BGM / 全${SOUND_TEST_TRACKS.length}曲・兵士ボイス / ${SOLDIER_VOICES.length}台詞<select aria-label="試聴する音声"><optgroup label="BGM">${SOUND_TEST_TRACKS.map((track) => `<option value="${track.id}">${track.label}</option>`).join("")}</optgroup><optgroup label="兵士ボイス">${SOLDIER_VOICES.map((clip) => `<option value="voice:${clip.id}">${clip.label}</option>`).join("")}</optgroup></select></label><audio controls preload="none" aria-label="音声試聴"></audio>`}<div class="media-actions"><button type="button" data-play>再生</button><button type="button" data-pause>一時停止</button><button type="button" data-reload>再読み込み</button><label>試聴音量<input type="range" min="0" max="1" step="any" aria-label="試聴音量"></label></div><p class="media-status" role="status"></p><p class="media-note">音量はこの画面だけに適用されます。閉じるとゲームのBGMに戻ります。</p>`,
      video ? "PROMOTION VIDEO / 30 SEC" : "SOUND PLAYER",
    );
    active = d;
    d.classList.add("media-dialog");
    if (video) d.classList.add("pv-dialog");
    d.querySelector("h2")!.id = "media-dialog-title";
    d.setAttribute("aria-labelledby", "media-dialog-title");
    const release = backgroundMusic().suspend();
    const media = d.querySelector<HTMLMediaElement>("audio,video")!;
    const output = new MediaVolume(media);
    const unlockOutput = () => output.unlock();
    const gestures = ["pointerdown", "touchend", "click", "keydown"];
    for (const event of gestures) media.addEventListener(event, unlockOutput);
    const level = d.querySelector<HTMLInputElement>('input[type="range"]')!;
    level.value = String(video ? volume() : musicVolume());
    const applyVolume = () => {
      output.volume = Number(level.value) * (video ? 1 : 0.55);
      output.unlock();
    };
    level.oninput = applyVolume;
    applyVolume();
    const status = d.querySelector<HTMLElement>(".media-status")!;
    const light = document.createElement("span");
    light.className = "media-playing-light";
    light.innerHTML = "<i></i><i></i><i></i>";
    light.setAttribute("aria-hidden", "true");
    light.hidden = true;
    if (!video) d.querySelector("h2")!.append(light);
    let stopPulse = () => {};
    const stopIndicator = () => {
      stopPulse();
      stopPulse = () => {};
      light.hidden = true;
    };
    const playing = () => {
      stopIndicator();
      if (!video) {
        light.hidden = false;
        // A slow level meter reads as "audio is playing" without a blink.
        const stops = [...light.children].map((bar, i) =>
          menuMotion(
            bar,
            [
              { transform: "scaleY(.45)" },
              { transform: "scaleY(1)", offset: 0.5 },
              { transform: "scaleY(.45)" },
            ],
            [1100, 1500, 1300][i],
            () => {},
            Infinity,
            { delay: i * -400, easing: "ease-in-out" },
          ),
        );
        stopPulse = () => stops.forEach((stop) => stop());
      }
    };
    media.addEventListener("playing", playing);
    for (const event of ["pause", "ended", "waiting", "emptied", "error"])
      media.addEventListener(event, stopIndicator);
    const selection = d.querySelector<HTMLSelectElement>(
      ".sound-test-select select",
    );
    const playback = new MediaPlayback(
      media,
      (message) => {
        status.textContent = message;
      },
      selection
        ? () => {
            const clip = SOLDIER_VOICES.find(
              (v) => selection.value === `voice:${v.id}`,
            );
            if (clip && !shouldPlayVoice("soldier", clip))
              return VOICE_PREVIEW_OMITTED;
          }
        : undefined,
    );
    const resolver = new VoiceClipResolver();
    const load = (autoplay = false) => {
      const track = video ? "pv-v13" : selection!.value;
      media.dataset.track = track;
      const source = track.startsWith("voice:")
        ? soldierSample(
            track.slice(6) as SoldierClip,
            resolver,
            shop?.voiceStorage,
          )
        : `${import.meta.env.BASE_URL}${video ? PV_SOURCE : `assets/audio/bgm-v1/${track}.mp3`}`;
      void playback.load(source, autoplay);
    };
    if (selection) {
      mountVoiceFrequency(selection.closest("label")!, "soldier", status, () => {
        if (selection.value.startsWith("voice:")) load();
      });
      mountSoldierVoiceChoices(d, shop, (autoplay) => {
        if (selection.value.startsWith("voice:")) load(autoplay);
      });
      selection.onchange = () => {
        level.value = String(
          selection.value.startsWith("voice:") ? volume() : musicVolume(),
        );
        applyVolume();
        load(true);
      };
    }
    d.querySelector<HTMLButtonElement>("[data-play]")!.onclick = () => {
      output.unlock();
      playback.play();
    };
    d.querySelector<HTMLButtonElement>("[data-pause]")!.onclick = () =>
      playback.pause();
    d.querySelector<HTMLButtonElement>("[data-reload]")!.onclick = () => load();
    const ownerClosed = () => closeMenuDialog(d);
    owner.addEventListener("close", ownerClosed, { once: true });
    d.addEventListener(
      "close",
      () => {
        owner.removeEventListener("close", ownerClosed);
        stopIndicator();
        media.removeEventListener("playing", playing);
        for (const event of ["pause", "ended", "waiting", "emptied", "error"])
          media.removeEventListener(event, stopIndicator);
        playback.dispose();
        for (const event of gestures)
          media.removeEventListener(event, unlockOutput);
        output.dispose();
        release();
        active = undefined;
      },
      { once: true },
    );
    load();
  };
  entries.querySelector<HTMLButtonElement>("[data-sound-test]")!.onclick = () =>
    open(false);
  entries.querySelector<HTMLButtonElement>("[data-pv]")!.onclick = () =>
    open(true);
}

function soldierSample(
  clip: SoldierClip,
  resolver: VoiceClipResolver,
  storage?: VoiceStorage,
) {
  const bundled = `${import.meta.env.BASE_URL}${SOLDIER_PATH}${clip}.wav`;
  const voice = loadSoldierVoice(storage);
  if (!isLmfSoldierVoice(voice)) return bundled;
  return async (signal: AbortSignal) => {
    const { key, variant } = soldierVoiceClip(voice, clip);
    for (const path of resolver.candidates(key, 0, variant)) {
      const bytes = await soldierVoicePacks.clip(path);
      signal.throwIfAborted();
      if (!bytes) continue;
      resolver.played(key, path);
      return new Blob([bytes], { type: "audio/mpeg" });
    }
    return fetchMedia(bundled, signal);
  };
}

function mountSoldierVoiceChoices(
  dialog: HTMLDialogElement,
  shop: VoiceShopHost | undefined,
  refreshSample: (autoplay?: boolean) => void,
) {
  const select = dialog.querySelector<HTMLSelectElement>(
    "[data-soldier-voice]",
  )!;
  const action = dialog.querySelector<HTMLButtonElement>(
    "[data-soldier-action]",
  )!;
  const status = dialog.querySelector<HTMLElement>("[data-soldier-state]")!;
  const storage = shop?.voiceStorage;
  let current = loadSoldierVoice(storage);
  let busy = false;
  let closed = false;
  let renderId = 0;

  async function render(message?: string) {
    const id = ++renderId;
    action.disabled = true;
    const voice = isLmfSoldierVoice(current) ? current : undefined;
    const state = voice ? await soldierVoicePacks.state(voice) : "ready";
    if (closed || renderId !== id) return;
    select.replaceChildren(
      ...SOLDIER_VOICE_REGISTRY.map(({ id, name, free }) => {
        const bought = free || hasVoicePurchase(id, storage);
        return new Option(
          bought ? name : `${name}（${VOICE_PRICE_COINS}コイン）`,
          id,
        );
      }),
    );
    select.value = current;
    const bought = !!voice && hasVoicePurchase(voice, storage);
    const offered = !!voice && !!soldierVoicePacks.entry(voice);
    const buying = !!voice && !bought && !!shop;
    const downloading = bought && offered && state !== "ready";
    const affordable = (shop?.getVoiceCoins() ?? 0) >= VOICE_PRICE_COINS;
    action.hidden = !buying && !downloading;
    action.disabled =
      busy || (buying && !affordable) || state === "downloading";
    action.dataset.soldierAction = buying ? "buy" : "download";
    action.textContent = buying
      ? `${VOICE_PRICE_COINS}コインで購入`
      : state === "outdated"
        ? "更新"
        : "ダウンロード";
    status.textContent =
      message ??
      (!voice
        ? ""
        : state === "downloading"
          ? "ダウンロード中…"
          : buying && !affordable
            ? "攻略コインが足りません"
            : !offered
              ? "音声準備中"
              : !bought
                ? "未購入"
                : state === "ready"
                  ? "保存済み"
                  : "未ダウンロード（若い兵士の声で再生）");
  }

  select.onchange = () => {
    const choice = SOLDIER_VOICE_REGISTRY.find(({ id }) => id === select.value);
    if (!choice) return;
    current = choice.id;
    if (choice.free || hasVoicePurchase(choice.id, storage)) {
      if (!saveSoldierVoice(choice.id, storage)) {
        current = loadSoldierVoice(storage);
        void render("兵士の声を保存できませんでした。");
        return;
      }
      refreshSample(true);
    }
    void render();
  };
  action.onclick = async () => {
    const voice = current;
    if (busy || !isLmfSoldierVoice(voice)) return;
    busy = action.disabled = true;
    const buy = action.dataset.soldierAction === "buy";
    let message: string | undefined;
    try {
      if (buy) {
        shop!.purchaseVoice(voice);
        if (!closed && current === voice) {
          if (saveSoldierVoice(voice, storage)) refreshSample();
          else message = "購入しました。兵士の声を保存できませんでした。";
        }
      } else {
        await soldierVoicePacks.download(voice);
        if (!closed && voice === loadSoldierVoice(storage)) refreshSample();
      }
    } catch (error) {
      message =
        error instanceof TypeError
          ? "通信できませんでした。接続を確認して再試行してください。"
          : (error as Error).message;
    } finally {
      busy = false;
      if (current === voice) void render(message);
      else void render();
    }
  };
  const unsubscribe = soldierVoicePacks.subscribe(() => void render());
  dialog.addEventListener(
    "close",
    () => {
      closed = true;
      unsubscribe();
    },
    { once: true },
  );
  void render();
}
