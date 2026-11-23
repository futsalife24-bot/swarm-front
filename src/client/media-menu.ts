import { backgroundMusic, type MusicTrack } from "./bgm";
import { menuMotion } from "./menu-effects";
import { closeMenuDialog, menuDialog } from "./menu-ui";
import { MediaVolume } from "./media-volume";
import { MediaPlayback } from "./media-playback";
import "./media-menu.css";
import { openAssetDownloadMenu } from "./asset-download-menu";
import {
  openControlVoiceMenu,
  type ControlVoiceHost,
} from "./control-voice-menu";
import type { VoiceShopHost } from "./voice-shop";
import type { OpenVoiceShop, VoiceSettingsReturn } from "./return-context";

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
  openVoiceShop?: OpenVoiceShop,
  /** ショップから戻ったとき、音声設定（とサウンドテスト）を元の状態で開き直す。 */
  resume?: VoiceSettingsReturn,
) {
  const entries = document.createElement("nav");
  entries.className = "settings-media";
  entries.setAttribute("aria-label", "データ保存・音楽・映像");
  entries.innerHTML = `<button type="button" data-download-menu>データを事前ダウンロード</button>${controlVoice ? '<button type="button" data-control-voice>音声設定</button>' : ""}<button type="button" data-sound-test>サウンドテスト</button><button type="button" data-pv>PVを見る</button>`;
  const panel = owner.querySelector("#settings-save");
  const name = panel?.querySelector(".player-name-setting");
  if (name) name.after(entries);
  else (panel ?? owner.querySelector(".menu-dialog-body"))!.append(entries);
  let active: HTMLDialogElement | undefined;
  const voiceButton = entries.querySelector<HTMLButtonElement>(
    "[data-control-voice]",
  );
  /** 音声設定を開く。サウンドテスト経由なら、閉じたときにその曲のサウンドテストへ戻る。 */
  const openVoice = (entry: VoiceSettingsReturn = {}) => {
    if (!controlVoice) return;
    const via = entry.via;
    const voice = openControlVoiceMenu(
      owner,
      controlVoice,
      undefined,
      shop,
      openVoiceShop,
      entry,
    );
    active = voice;
    voice.addEventListener(
      "close",
      () => {
        active = undefined;
        if (via && owner.open) {
          const test = open(false, via.track);
          requestAnimationFrame(() =>
            test
              ?.querySelector<HTMLElement>("[data-sound-voice-settings]")
              ?.focus({ preventScroll: true }),
          );
        }
      },
      { once: true },
    );
  };
  if (voiceButton && controlVoice)
    voiceButton.onclick = () => {
      if (active) return;
      openVoice();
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
  const open = (video: boolean, track?: string) => {
    if (active) return;
    const d = menuDialog(
      video ? "SWARM FRONT PV" : "サウンドテスト",
      `${video ? '<video controls playsinline preload="none" aria-label="SWARM FRONT PV"></video>' : `<div class="sound-test-voice-guide"><p>兵士ボイスの変更は 設定・操作 → 音声設定 からできます。</p><button type="button" data-sound-voice-settings>音声設定へ</button></div><label class="sound-test-select">BGM / 全${SOUND_TEST_TRACKS.length}曲<select aria-label="試聴する音声">${SOUND_TEST_TRACKS.map((track) => `<option value="${track.id}">${track.label}</option>`).join("")}</select></label><audio preload="none" aria-label="音声試聴"></audio><div class="sound-seek"><output class="sound-seek-time" data-seek-now>0:00</output><input type="range" min="0" max="0" step="any" value="0" aria-label="再生位置" data-seek disabled><output class="sound-seek-time" data-seek-total>0:00</output></div>`}<div class="media-actions"><button type="button" data-play>再生</button><button type="button" data-pause>一時停止</button><button type="button" data-reload>再読み込み</button><label>試聴音量<input type="range" min="0" max="1" step="any" aria-label="試聴音量"></label></div><p class="media-status" role="status"></p><p class="media-note">音量はこの画面だけに適用されます。閉じるとゲームのBGMに戻ります。</p>`,
      video ? "PROMOTION VIDEO / 30 SEC" : "SOUND PLAYER",
      "shutter",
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
    const level = d.querySelector<HTMLInputElement>(
      'input[aria-label="試聴音量"]',
    )!;
    level.value = String(video ? volume() : musicVolume());
    const applyVolume = () => {
      output.volume = Number(level.value) * (video ? 1 : 0.55);
      output.unlock();
    };
    level.oninput = applyVolume;
    applyVolume();
    const seek = d.querySelector<HTMLInputElement>("[data-seek]");
    if (seek) {
      const now = d.querySelector<HTMLElement>("[data-seek-now]")!;
      const total = d.querySelector<HTMLElement>("[data-seek-total]")!;
      const clock = (s: number) =>
        `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
      let dragging = false;
      const sync = () => {
        const length = Number.isFinite(media.duration) ? media.duration : 0;
        seek.max = String(length);
        seek.disabled = length <= 0;
        if (!dragging) seek.value = String(media.currentTime);
        now.textContent = clock(Number(seek.value));
        total.textContent = clock(length);
      };
      seek.addEventListener("input", () => {
        dragging = true;
        now.textContent = clock(Number(seek.value));
      });
      seek.addEventListener("change", () => {
        dragging = false;
        media.currentTime = Number(seek.value);
        sync();
      });
      for (const event of [
        "timeupdate",
        "durationchange",
        "loadedmetadata",
        "emptied",
        "seeked",
      ])
        media.addEventListener(event, sync);
      sync();
    }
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
    const playback = new MediaPlayback(media, (message) => {
      status.textContent = message;
    });
    if (selection && track && SOUND_TEST_TRACKS.some((t) => t.id === track))
      selection.value = track;
    const load = (autoplay = false) => {
      const track = video ? "pv-v13" : selection!.value;
      media.dataset.track = track;
      const source = `${import.meta.env.BASE_URL}${video ? PV_SOURCE : `assets/audio/bgm-v1/${track}.mp3`}`;
      void playback.load(source, autoplay);
    };
    if (selection)
      selection.onchange = () => {
        level.value = String(musicVolume());
        applyVolume();
        load(true);
      };
    const voiceSettings = d.querySelector<HTMLButtonElement>(
      "[data-sound-voice-settings]",
    );
    if (voiceSettings && controlVoice)
      voiceSettings.onclick = () => {
        const via = { track: selection!.value };
        d.close();
        openVoice({ via });
      };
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
    return d;
  };
  entries.querySelector<HTMLButtonElement>("[data-sound-test]")!.onclick = () =>
    open(false);
  entries.querySelector<HTMLButtonElement>("[data-pv]")!.onclick = () =>
    open(true);
  if (resume) openVoice(resume);
}
