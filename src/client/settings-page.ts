import type { ProgressSave, SaveMode } from "./progression-save";
import type { Sound } from "./audio";
import type { createPlaytestPreferences } from "./playtest-preferences";
import type { OpenVoiceShop, VoiceSettingsReturn } from "./return-context";
import type { VoiceShopHost } from "./voice-shop";
import { markFullHeightDialog } from "./menu-ui";
import { mountMediaMenu } from "./media-menu";
import { addPlayerNameSetting } from "./player-profile";
import {
  diagnosticBuild,
  networkDiagnosticsEnabled,
  setNetworkDiagnostics,
} from "./diagnostic-export";

interface SettingsPage {
  preferences: ReturnType<typeof createPlaytestPreferences>;
  sound: Sound;
  battle?: boolean;
  editLayout: () => void;
  exportSave: () => void;
  openCloud?: () => void;
  developer?: { label: string; open: () => void };
  voiceShop?: VoiceShopHost;
  openVoiceShop?: OpenVoiceShop;
  resume?: VoiceSettingsReturn;
}

export function downloadGameSave(
  save: ProgressSave | null | undefined,
  mode: SaveMode,
) {
  if (!save) throw new Error("書き出せる進行がありません。");
  const file = new Blob([JSON.stringify(save, null, 2)]);
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = `swarm-front-${mode}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function mountSettingsPage(d: HTMLDialogElement, options: SettingsPage) {
  markFullHeightDialog(d);
  d.querySelector("h2")!.id = "settings-page-title";
  d.setAttribute("aria-labelledby", "settings-page-title");
  const body = d.querySelector<HTMLElement>(".menu-dialog-body")!;
  addPlayerNameSetting(body);
  options.preferences.mount(d, options.editLayout);
  const panel = d.querySelector<HTMLElement>("#settings-save")!;
  mountMediaMenu(
    d,
    () => options.sound.volume,
    () => options.sound.musicVolume,
    options.sound,
    options.voiceShop,
    options.openVoiceShop,
    options.resume,
  );
  const save = document.createElement("button");
  save.id = "pt-save-export";
  save.textContent = "現在の保存を書き出す";
  save.onclick = () => {
    try {
      options.exportSave();
    } catch (error) {
      d.querySelector(".settings-status")!.textContent =
        error instanceof Error ? error.message : "保存を書き出せませんでした。";
    }
  };
  panel.append(save);
  if (options.openCloud || options.battle) {
    const cloud = document.createElement("button");
    cloud.id = "pt-cloud-settings";
    cloud.textContent = options.battle
      ? "クラウド引き継ぎ（帰還後）"
      : "クラウド引き継ぎ";
    cloud.disabled = !options.openCloud;
    cloud.onclick = options.openCloud ?? null;
    panel.append(cloud);
  }
  if (options.developer) {
    const button = document.createElement("button");
    button.id = "pt-developer-entry";
    button.className = "settings-developer-entry";
    button.textContent = options.developer.label;
    button.onclick = options.developer.open;
    d.querySelector(".settings-columns")!.append(button);
  }
  if (options.battle) {
    const download = panel.querySelector<HTMLButtonElement>(
      "[data-download-menu]",
    )!;
    download.disabled = true;
    download.textContent = "データを事前ダウンロード（帰還後）";
    return;
  }
  const trace = document.createElement("button");
  trace.id = "front-setting-network-trace";
  trace.setAttribute("role", "switch");
  trace.setAttribute("aria-label", "通信の詳細診断");
  const status = d.querySelector<HTMLElement>(".settings-status")!;
  const render = () => {
    const enabled = networkDiagnosticsEnabled();
    trace.textContent = "通信の詳細診断 " + (enabled ? "オン" : "オフ");
    trace.setAttribute("aria-checked", String(enabled));
  };
  render();
  trace.onclick = () => {
    try {
      setNetworkDiagnostics(!networkDiagnosticsEnabled());
      render();
      status.textContent = `次の接続から適用。版 ${diagnosticBuild.slice(0, 7)}`;
    } catch {
      status.textContent = "診断設定を保存できませんでした。";
    }
  };
  panel.append(trace);
}
