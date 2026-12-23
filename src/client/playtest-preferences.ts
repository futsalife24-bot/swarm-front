import { mountControlVoiceVolume } from "./control-voice-volume";
import {
  defaultEnvironmentPreferences,
  loadEnvironmentPreferences,
  saveEnvironmentPreferences,
  type EnvironmentPreferences,
} from "./environment-preferences";
import {
  getMenuReducedMotion,
  menuTrace,
  setMenuReducedMotion,
} from "./menu-effects";
import type { Controls } from "./input";
import type { Sound } from "./audio";
import type { Renderer } from "./render";
import type { Minimap } from "./minimap";
import { applyGameFeelPreferences } from "./game-feel-settings";

type Preferences = EnvironmentPreferences;
export function createPlaytestPreferences(
  controls: Controls,
  sound: Sound,
  view: Renderer,
  minimap: Minimap,
) {
  let value = defaultEnvironmentPreferences(),
    loadError = "";
  try {
    const loaded = loadEnvironmentPreferences();
    value = loaded.value;
    loadError = loaded.warning;
  } catch {
    loadError = "保存済みの設定を読めなかったため、初期設定で表示しています。";
  }
  const apply = () => {
    controls.sensitivity = value.sensitivity;
    controls.fireSensitivity = value.fireSensitivity ?? value.sensitivity;
    controls.gyroEnabled = value.gyroEnabled === true;
    controls.gyroSensitivity = value.gyroSensitivity ?? 1;
    sound.setVolumes(value.volume, value.bgmVolume, value.seVolume);
    view.quality = value.quality;
    view.frameRate = value.frameRate ?? 60;
    view.mapAssets.setQuality(value.quality);
    view.damageNumbers = value.damageNumbers ?? "self";
    applyGameFeelPreferences(view, value);
    minimap.rotates = value.mapRotates === true;
    if (typeof document !== "undefined")
      document.documentElement.style.setProperty(
        "--c4-panel-opacity",
        String((100 - value.hudTransparency) / 100),
      );
    view.resize();
  };
  apply();
  return {
    snapshot: () => ({ ...value }),
    mount(d: HTMLDialogElement, editLayout: () => void) {
      const body = d.querySelector(".menu-dialog-body")!;
      const existing = [...body.children];
      const displayValue = (key: keyof Preferences, level: unknown) =>
        ["volume", "bgmVolume", "seVolume"].includes(key)
          ? `${Math.round(Number(level) * 100)}%`
          : key === "hudTransparency"
            ? `${level}%`
            : String(level);
      const range = (
        key: keyof Preferences,
        label: string,
        min = 0.1,
        max = 6,
        step = 0.1,
      ) =>
        `<label class="setting-row"><span class="setting-name">${label}</span><span class="setting-control"><input data-preference="${key}" aria-label="${label}" type="range" min="${min}" max="${max}" step="${step}" value="${value[key]}"><output>${displayValue(key, value[key])}</output></span></label>`;
      const feel = (
        key:
          | "killParticles"
          | "damageMotion"
          | "comboMotion"
          | "hitFlash"
          | "levelUpEffect"
          | "buddySquash"
          | "landingDust"
          | "predictionLine",
        label: string,
      ) =>
        `<label class="setting-row"><span class="setting-name">${label}</span><span class="setting-control"><select data-preference="${key}" aria-label="${label}"><option value="subtle">控えめ</option><option value="standard">標準</option><option value="strong">強め</option></select></span></label>`;
      const optionalFeel = (
        key: "delayedHp" | "invincibleBlink" | "hitStop",
        label: string,
      ) =>
        `<label class="setting-row"><span class="setting-name">${label}</span><span class="setting-control"><select data-preference="${key}" aria-label="${label}"><option value="off">オフ</option><option value="subtle">控えめ</option><option value="standard">標準</option><option value="strong">強め</option></select></span></label>`;
      body.innerHTML = `<p class="settings-status" role="status"></p><div class="settings-content settings-columns"><section id="settings-preferences" aria-labelledby="preferences-heading"><h3 id="preferences-heading">環境設定</h3>${range("sensitivity", "視点感度")}${range("fireSensitivity", "射撃ボタンの視点感度")}<label class="setting-row"><span class="setting-name">ジャイロ</span><span class="setting-control"><button id="pt-gyro" role="switch" aria-checked="${value.gyroEnabled}">${value.gyroEnabled ? "オン" : "オフ"}</button></span></label>${range("gyroSensitivity", "ジャイロ感度")}${range("volume", "全体音量", 0, 1, 0.05)}${range("bgmVolume", "BGM音量", 0, 1, 0.05)}${range("seVolume", "SE音量", 0, 1, 0.05)}<label class="setting-row"><span class="setting-name">描画品質</span><span class="setting-control"><select data-preference="quality"><option value="1">標準</option><option value="0.65">軽量</option></select></span></label><label class="setting-row"><span class="setting-name">描画上限</span><span class="setting-control"><select data-preference="frameRate" aria-label="描画上限"><option value="60">60fps（なめらか）</option><option value="30">30fps（省電力）</option></select></span></label><label class="setting-row"><span class="setting-name">動きを抑える</span><span class="setting-control"><button id="pt-reduced-motion" role="switch" aria-label="動きを抑える" aria-checked="${getMenuReducedMotion()}">${getMenuReducedMotion() ? "オン" : "オフ"}</button></span></label>${range("hudTransparency", "戦闘情報パネルの透過", 0, 80, 10)}<label class="setting-row"><span class="setting-name">ミニマップ</span><span class="setting-control"><select data-preference="mapRotates"><option value="false">北を上に固定</option><option value="true">視点に合わせて回す</option></select></span></label><label class="setting-row"><span class="setting-name">ダメージ表示</span><span class="setting-control"><select data-preference="damageNumbers"><option value="self">自分のみ</option><option value="all">味方も表示</option><option value="off">表示しない</option></select></span></label><div class="game-feel-grid" role="group" aria-label="演出の強さ">${feel("killParticles", "飛散片")}${feel("damageMotion", "数字の動き")}${feel("comboMotion", "連続撃破")}${feel("hitFlash", "ヒットフラッシュ")}${feel("levelUpEffect", "レベルアップ")}${feel("buddySquash", "バディ変形")}${feel("landingDust", "着地の煙")}${feel("predictionLine", "敵予告線")}${optionalFeel("delayedHp", "HP影")}${optionalFeel("invincibleBlink", "無敵点滅")}${optionalFeel("hitStop", "撃破時の間")}</div><button id="pt-layout">操作ボタンの配置</button></section><section id="settings-save" aria-labelledby="save-heading"><h3 id="save-heading">メニュー</h3></section></div>`;
      const status = d.querySelector<HTMLElement>(".settings-status")!;
      status.textContent = loadError || "変更はこの端末に自動保存されます。";
      const audioRow = document.createElement("div");
      audioRow.className = "setting-row";
      audioRow.innerHTML = '<span class="setting-name">音の確認</span><span class="setting-control"><button id="pt-audio-test" type="button">試聴する</button><small id="pt-audio-state" role="status"></small></span>';
      d.querySelector('[data-preference="seVolume"]')!.closest("label")!.after(audioRow);
      const audioState = audioRow.querySelector<HTMLElement>("#pt-audio-state")!;
      const showAudioState = () => {
        audioState.textContent = value.volume === 0 || value.seVolume === 0
          ? "音量が0です。全体音量とSE音量を上げてください。"
          : sound.context?.state === "running"
            ? "音声は使用できます。聞こえなければ端末の消音も確認してください。"
            : "音声は停止中です。試聴をタップして有効にしてください。";
      };
      showAudioState();
      audioRow.querySelector<HTMLButtonElement>("button")!.onclick = async () => {
        sound.unlock();
        const context = sound.context;
        if (context?.state === "suspended")
          await context.resume().catch(() => {});
        showAudioState();
        if (value.volume > 0 && value.seVolume > 0 && context?.state === "running") {
          const tone = context.createOscillator();
          const level = context.createGain();
          tone.type = "sine";
          tone.frequency.value = 660;
          level.gain.value = Math.min(0.12, value.volume * value.seVolume * 0.12);
          tone.connect(level).connect(context.destination);
          tone.start();
          tone.stop(context.currentTime + 0.28);
          tone.onended = () => { tone.disconnect(); level.disconnect(); };
          audioState.textContent = "テスト音を再生しました。聞こえなければ端末の消音を確認してください。";
        }
      };
      mountControlVoiceVolume(
        d.querySelector('[data-preference="seVolume"]')!.closest("label")!,
        sound,
        status,
      );
      const savePanel = d.querySelector("#settings-save")!;
      // Keep the player's name editor and its event handler.
      savePanel.append(...existing);
      const update = (next: Preferences) => {
        try {
          value = saveEnvironmentPreferences(next);
          apply();
          status.textContent = "設定を保存しました。";
          menuTrace(status, true);
          return true;
        } catch {
          status.textContent =
            "設定を保存できませんでした。変更前の設定を維持しています。";
          return false;
        }
      };
      d.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
        "[data-preference]",
      ).forEach((el) => {
        const key = el.dataset.preference as keyof Preferences;
        el.id = "front-setting-" + key;
        el.value = String(value[key]);
        el.addEventListener(el.tagName === "INPUT" ? "input" : "change", () => {
          const next =
            key === "mapRotates"
              ? el.value === "true"
              : [
                    "damageNumbers",
                    "killParticles",
                    "damageMotion",
                    "comboMotion",
                    "hitFlash",
                    "levelUpEffect",
                    "buddySquash",
                    "landingDust",
                    "predictionLine",
                    "delayedHp",
                    "invincibleBlink",
                    "hitStop",
                  ].includes(key)
                ? (el.value as Preferences[typeof key])
                : Number(el.value);
          if (!update({ ...value, [key]: next })) el.value = String(value[key]);
          const output = el.parentElement?.querySelector("output");
          if (output) output.textContent = displayValue(key, el.value);
          if (key === "volume" || key === "seVolume") showAudioState();
        });
      });
      const gyro = d.querySelector<HTMLButtonElement>("#pt-gyro")!;
      const motion = d.querySelector<HTMLButtonElement>("#pt-reduced-motion")!;
      motion.onclick = () => {
        const enabled = !getMenuReducedMotion();
        setMenuReducedMotion(enabled);
        motion.setAttribute("aria-checked", String(enabled));
        motion.textContent = enabled ? "オン" : "オフ";
        status.textContent = "画面演出の設定を保存しました。";
      };
      gyro.onclick = async () => {
        try {
          if (!value.gyroEnabled) await controls.requestGyro();
          update({ ...value, gyroEnabled: !value.gyroEnabled });
        } catch (e) {
          status.textContent = (e as Error).message;
        }
        gyro.setAttribute("aria-checked", String(value.gyroEnabled));
        gyro.textContent = value.gyroEnabled ? "オン" : "オフ";
      };
      d.querySelector<HTMLButtonElement>("#pt-layout")!.onclick = editLayout;
    },
  };
}
