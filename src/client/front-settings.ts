import type { Controls } from "./input";
import type { Sound } from "./audio";
import type { Renderer } from "./render";
import type { Minimap } from "./minimap";
import type { VoiceShopHost } from "./voice-shop";
import { FRONT_SETTINGS_KEY } from "./environment-preferences";
import {
  LAYOUT_KEY,
  defaultLayout,
  parseLayout,
  placeControls,
} from "./layout";
import { openLayoutEditor } from "./layout-editor";
import { menuDialog } from "./menu-ui";
import { readFrontCampaign } from "./front-campaign";
import { currentCampaignUnlock } from "./unlock-wiring";
import { openCloudSettings } from "./continuity-ui";
import { loadProgress } from "./progression-save";
import { createPlaytestPreferences } from "./playtest-preferences";
import { downloadGameSave, mountSettingsPage } from "./settings-page";

export { FRONT_SETTINGS_KEY };
export interface FrontPreferences {
  sensitivity: number;
  fireSensitivity: number;
  gyroEnabled: boolean;
  gyroSensitivity: number;
  volume: number;
  bgmVolume: number;
  seVolume: number;
  quality: 0.65 | 1;
  frameRate: 30 | 60;
}
export const defaultFrontPreferences = (): FrontPreferences => ({
  sensitivity: 1,
  fireSensitivity: 1,
  gyroEnabled: false,
  gyroSensitivity: 1,
  volume: 0.35,
  bgmVolume: 1,
  seVolume: 1,
  quality: 1,
  frameRate: 60,
});
export function parseFrontPreferences(raw: string | null): FrontPreferences {
  if (raw === null) return defaultFrontPreferences();
  const p = JSON.parse(raw);
  for (const key of ["sensitivity", "fireSensitivity", "gyroSensitivity"])
    if (!Number.isFinite(p?.[key]) || p[key] < 0.1 || p[key] > 6)
      throw new Error("操作設定が破損しています。");
  for (const key of ["volume", "bgmVolume", "seVolume"])
    if (!Number.isFinite(p?.[key]) || p[key] < 0 || p[key] > 1)
      throw new Error("音量設定が破損しています。");
  if (
    typeof p.gyroEnabled !== "boolean" ||
    ![0.65, 1].includes(p.quality) ||
    ![30, 60].includes(p.frameRate)
  )
    throw new Error("描画・ジャイロ設定が破損しています。");
  return Object.fromEntries(
    Object.keys(defaultFrontPreferences()).map((key) => [key, p[key]]),
  ) as unknown as FrontPreferences;
}

export class FrontSettings {
  snapshot() {
    return this.preferences.snapshot();
  }
  opened = false;
  layout = defaultLayout();
  private layoutWarning = "";
  private preferences: ReturnType<typeof createPlaytestPreferences>;
  constructor(
    controls: Controls,
    private sound: Sound,
    view: Renderer,
    minimap: Minimap,
    private voiceShop: VoiceShopHost,
    private openVoiceShop: () => void,
  ) {
    this.preferences = createPlaytestPreferences(
      controls,
      sound,
      view,
      minimap,
    );
    try {
      this.layout = parseLayout(localStorage.getItem(LAYOUT_KEY));
    } catch {
      this.layoutWarning =
        "配置を読み込めませんでした。元データを残し、初期配置で動作しています。";
    }
    placeControls(this.layout);
  }

  open(root: HTMLElement, onExit: () => void, menu = false) {
    if (this.opened) return;
    this.opened = true;
    const previous = document.body.dataset.screen;
    if (menu) document.body.dataset.screen = "settings";
    const d = menuDialog("設定・操作", "", "SETTINGS", "shutter");
    const close = d.querySelector<HTMLButtonElement>(".dialog-close")!;
    close.id = "front-settings-back";
    let editing = false;
    const background = root.firstElementChild;
    d.addEventListener(
      "close",
      () => {
        if (editing) return;
        this.opened = false;
        if (root.firstElementChild !== background) return;
        if (previous) document.body.dataset.screen = previous;
        onExit();
      },
      { once: true },
    );
    mountSettingsPage(d, {
      sound: this.sound,
      preferences: this.preferences,
      battle: !menu,
      developer:
        menu &&
        currentCampaignUnlock(readFrontCampaign(localStorage).save, {
          mode: "normal",
        }).entries.settingsDeveloper.open
          ? {
              label: "管理者モード",
              open: async () => {
                const { openDeveloperLogin } =
                  await import("./developer-access");
                if (d.open) openDeveloperLogin("playtest");
              },
            }
          : undefined,
      voiceShop: menu ? this.voiceShop : undefined,
      openVoiceShop: menu ? this.openVoiceShop : undefined,
      exportSave: () =>
        downloadGameSave(
          loadProgress("normal", {
            getItem: (key) => localStorage.getItem(key),
          }),
          "normal",
        ),
      openCloud: menu
        ? () => openCloudSettings(menuDialog, () => d.close())
        : undefined,
      editLayout: () => {
        editing = true;
        d.close();
        document.body.dataset.screen = "layout";
        openLayoutEditor(
          root,
          this.layout,
          (value) => {
            localStorage.setItem(LAYOUT_KEY, JSON.stringify(value));
            this.layout = value;
            placeControls(value);
          },
          () => {
            this.opened = false;
            if (previous) document.body.dataset.screen = previous;
            onExit();
            this.open(root, onExit, menu);
          },
          {
            enabled: false,
            disabledReason: "配置を保存して、戦闘に戻って確認できます。",
          },
        );
      },
    });
    d.querySelector("#pt-layout")!.id = "front-setting-layout";
    d.querySelector(".settings-status")!.id = "front-settings-status";
    if (this.layoutWarning)
      d.querySelector(".settings-status")!.textContent = this.layoutWarning;
  }
}
