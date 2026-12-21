import { describe, expect, it, vi } from "vitest";
import { fresh, SAVE_KEY } from "../src/client/save";
import {
  ENVIRONMENT_PREFERENCES_KEY,
  FRONT_SETTINGS_KEY,
  PLAYTEST_PREFERENCES_KEY,
  defaultEnvironmentPreferences,
  environmentPreferencesForCoopWrite,
  loadEnvironmentPreferences,
  parseEnvironmentPreferences,
  saveEnvironmentPreferences,
  type GameFeelLevel,
} from "../src/client/environment-preferences";
import { loadSharedCoopSave } from "../src/client/shared-armory";
import {
  applyGameFeelPreferences,
  gameFeelMotionScale,
  killParticleCount,
  hitFlashColor,
  predictionOpacity,
  landingDustValues,
} from "../src/client/game-feel-settings";
import { createPlaytestPreferences } from "../src/client/playtest-preferences";

function memory(initial: Record<string, string> = {}, failWrite = false) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (failWrite) throw new Error("保存不可");
      data.set(key, value);
    },
  };
}

describe("共通環境設定", () => {
  it("矛盾する旧キーはFrontを優先し、両旧キーと進行保存は残す", () => {
    const front = JSON.stringify({
      ...defaultEnvironmentPreferences(),
      quality: 0.65,
      frameRate: 30,
    });
    const base = JSON.stringify({
      ...defaultEnvironmentPreferences(),
      quality: 1,
      frameRate: 60,
      mapRotates: true,
      damageNumbers: "all",
    });
    const progress = JSON.stringify(fresh());
    const storage = memory({
      [FRONT_SETTINGS_KEY]: front,
      [PLAYTEST_PREFERENCES_KEY]: base,
      [SAVE_KEY]: progress,
    });
    expect(loadEnvironmentPreferences(storage).value).toMatchObject({
      quality: 0.65,
      frameRate: 30,
      mapRotates: true,
      damageNumbers: "all",
    });
    expect(storage.getItem(FRONT_SETTINGS_KEY)).toBe(front);
    expect(storage.getItem(PLAYTEST_PREFERENCES_KEY)).toBe(base);
    expect(storage.getItem(SAVE_KEY)).toBe(progress);
  });

  it("共通キーを往復し、旧キーより優先する", () => {
    const storage = memory({
      [FRONT_SETTINGS_KEY]: JSON.stringify(defaultEnvironmentPreferences()),
    });
    saveEnvironmentPreferences(
      { ...defaultEnvironmentPreferences(), quality: 0.65, frameRate: 30 },
      storage,
    );
    expect(loadEnvironmentPreferences(storage).value).toMatchObject({
      quality: 0.65,
      frameRate: 30,
    });
  });

  it("戦闘情報パネルの透過は旧保存で4割、0〜8割を1割刻みで保存する", () => {
    const old = { ...defaultEnvironmentPreferences() } as Record<
      string,
      unknown
    >;
    delete old.hudTransparency;
    expect(
      parseEnvironmentPreferences(JSON.stringify(old)).hudTransparency,
    ).toBe(40);
    const storage = memory({
      [ENVIRONMENT_PREFERENCES_KEY]: JSON.stringify(old),
    });
    const changed = {
      ...loadEnvironmentPreferences(storage).value,
      hudTransparency: 70,
    };
    saveEnvironmentPreferences(changed, storage);
    expect(loadEnvironmentPreferences(storage).value.hudTransparency).toBe(70);
    for (const invalid of [-10, 5, 90, "70"])
      expect(() =>
        parseEnvironmentPreferences(
          JSON.stringify({ ...changed, hudTransparency: invalid }),
        ),
      ).toThrow();
  });

  it("旧基地だけなら移行し、保存失敗でも読んだ値と旧キーを維持する", () => {
    const base = JSON.stringify({ quality: 0.65, frameRate: 30 });
    const storage = memory({ [PLAYTEST_PREFERENCES_KEY]: base }, true);
    const loaded = loadEnvironmentPreferences(storage);
    expect(loaded.value).toMatchObject({ quality: 0.65, frameRate: 30 });
    expect(loaded.warning).toContain("保存できませんでした");
    expect(storage.getItem(PLAYTEST_PREFERENCES_KEY)).toBe(base);
    expect(storage.getItem(ENVIRONMENT_PREFERENCES_KEY)).toBeNull();
    expect(() => saveEnvironmentPreferences(loaded.value, storage)).toThrow();
  });

  it("破損値を拒否し、未知の保存項目は共通キーへ入れない", () => {
    for (const value of [
      { quality: 2 },
      { ...defaultEnvironmentPreferences(), frameRate: 144 },
      { ...defaultEnvironmentPreferences(), volume: -1 },
    ])
      expect(() =>
        parseEnvironmentPreferences(JSON.stringify(value)),
      ).toThrow();
    const storage = memory();
    saveEnvironmentPreferences(
      { ...defaultEnvironmentPreferences(), inventory: ["混入"] } as never,
      storage,
    );
    expect(
      JSON.parse(storage.getItem(ENVIRONMENT_PREFERENCES_KEY)!),
    ).not.toHaveProperty("inventory");
  });

  it("旧JSONでは演出を現行値に補完し、新しい強度は往復できる", () => {
    const legacy = defaultEnvironmentPreferences();
    const old = { ...legacy } as Record<string, unknown>;
    delete old.killParticles;
    delete old.damageMotion;
    delete old.comboMotion;
    delete old.hitFlash;
    delete old.levelUpEffect;
    delete old.buddySquash;
    delete old.landingDust;
    delete old.predictionLine;
    expect(parseEnvironmentPreferences(JSON.stringify(old))).toMatchObject({
      killParticles: "standard",
      damageMotion: "standard",
      comboMotion: "standard",
      hitFlash: "standard",
      levelUpEffect: "standard",
      buddySquash: "standard",
      landingDust: "standard",
      predictionLine: "standard",
    });
    const storage = memory({
      [ENVIRONMENT_PREFERENCES_KEY]: JSON.stringify(old),
    });
    expect(loadEnvironmentPreferences(storage).value.killParticles).toBe(
      "standard",
    );
    const next = {
      ...loadEnvironmentPreferences(storage).value,
      killParticles: "strong" as const,
      damageMotion: "subtle" as const,
      comboMotion: "strong" as const,
      hitFlash: "subtle" as const,
      levelUpEffect: "strong" as const,
      buddySquash: "subtle" as const,
      landingDust: "strong" as const,
      predictionLine: "subtle" as const,
    };
    saveEnvironmentPreferences(next, storage);
    expect(loadEnvironmentPreferences(storage).value).toMatchObject(next);
    for (const key of [
      "killParticles",
      "damageMotion",
      "comboMotion",
      "hitFlash",
      "levelUpEffect",
      "buddySquash",
      "landingDust",
      "predictionLine",
    ])
      expect(() =>
        parseEnvironmentPreferences(
          JSON.stringify({ ...legacy, [key]: "invalid" }),
        ),
      ).toThrow();
  });

  it("協力プレイで進行を読み直して既存設定を変えても、新8項目を保持する", () => {
    const storage = memory();
    loadSharedCoopSave(storage);
    const feel = {
      killParticles: "strong",
      damageMotion: "subtle",
      comboMotion: "strong",
      hitFlash: "subtle",
      levelUpEffect: "strong",
      buddySquash: "subtle",
      landingDust: "strong",
      predictionLine: "subtle",
    } as const;
    saveEnvironmentPreferences(
      { ...defaultEnvironmentPreferences(), ...feel, hudTransparency: 70 },
      storage,
    );
    // Buddy/result callbacks replace the current Save with this projection.
    const reloaded = loadSharedCoopSave(storage);
    expect(reloaded).not.toHaveProperty("killParticles");
    const changed = environmentPreferencesForCoopWrite(
      { ...reloaded, quality: 0.65 },
      storage,
    );
    saveEnvironmentPreferences(changed, storage);
    expect(loadEnvironmentPreferences(storage).value).toMatchObject({
      ...feel,
      quality: 0.65,
      hudTransparency: 70,
    });
  });

  it("協力プレイで共通設定が壊れていても保存でき、壊れた値を直す", () => {
    const storage = memory({ [ENVIRONMENT_PREFERENCES_KEY]: "{broken" });
    const next = {
      ...fresh(),
      quality: 0.65 as const,
      killParticles: "strong" as const,
      hitFlash: "subtle" as const,
    };
    const value = environmentPreferencesForCoopWrite(next, storage);
    saveEnvironmentPreferences(value, storage);
    expect(loadEnvironmentPreferences(storage).value).toMatchObject({
      quality: 0.65,
      killParticles: "strong",
      hitFlash: "subtle",
      damageMotion: "standard",
      comboMotion: "standard",
      levelUpEffect: "standard",
      buddySquash: "standard",
      landingDust: "standard",
      predictionLine: "standard",
    });
  });

  it("追加5項目の描画値は標準で従来値、抑制時は強めでも増幅しない", () => {
    expect(hitFlashColor(0xffffff, "standard").getHex()).toBe(0xffe8b0);
    expect(hitFlashColor(0xc98f6a, "standard").getHex()).toBe(0xffe8b0);
    expect(hitFlashColor(0xffffff, "subtle").getHex()).not.toBe(0xffe8b0);
    for (const normal of [0xffffff, 0x65edff, 0xc98f6a]) {
      const strong = hitFlashColor(normal, "strong");
      expect(strong.getHex()).toBe(0xffe8b0);
      expect(Math.max(strong.r, strong.g, strong.b)).toBeLessThanOrEqual(1);
    }
    expect(predictionOpacity(0.7, "standard")).toBe(0.7);
    expect(predictionOpacity(0.7, "subtle")).toBeLessThan(0.7);
    expect(predictionOpacity(0.7, "strong")).toBeGreaterThan(0.7);
    expect(landingDustValues(1, "standard", false)).toEqual({
      count: 5,
      size: 0.4,
    });
    expect(landingDustValues(0.65, "standard", false)).toEqual({
      count: 3,
      size: 0.4,
    });
    expect(landingDustValues(1, "strong", true)).toEqual(
      landingDustValues(1, "standard", true),
    );
  });

  it("追加5項目を実描画先に渡す", () => {
    const combat = { hitFlash: "standard", landingDust: "standard" };
    const buddies = { squashLevel: "standard" };
    const view = {
      killParticles: "standard",
      damageMotion: "standard",
      comboMotion: "standard",
      combat,
      buddies,
    } as never;
    applyGameFeelPreferences(view, {
      ...defaultEnvironmentPreferences(),
      hitFlash: "strong",
      levelUpEffect: "subtle",
      buddySquash: "strong",
      landingDust: "subtle",
      predictionLine: "strong",
    });
    expect(view).toMatchObject({
      hitFlash: "strong",
      buddySquash: "strong",
      predictionLine: "strong",
      combat: { hitFlash: "strong", landingDust: "subtle" },
      buddies: { squashLevel: "strong" },
    });
  });

  it("演出の保存値を描画プロパティへ渡し、既定で従来の強度を返す", () => {
    const view: Record<
      "killParticles" | "damageMotion" | "comboMotion",
      GameFeelLevel
    > = {
      killParticles: "subtle",
      damageMotion: "subtle",
      comboMotion: "subtle",
    };
    applyGameFeelPreferences(view, defaultEnvironmentPreferences());
    expect(view).toMatchObject({
      killParticles: "standard",
      damageMotion: "standard",
      comboMotion: "standard",
    });
    expect(killParticleCount(view.killParticles, false)).toBe(4);
    expect(gameFeelMotionScale(view.damageMotion, false)).toBe(1);
    expect(gameFeelMotionScale(view.comboMotion, false)).toBe(1);
    applyGameFeelPreferences(view, {
      ...defaultEnvironmentPreferences(),
      killParticles: "strong",
      damageMotion: "strong",
      comboMotion: "subtle",
    });
    expect(killParticleCount(view.killParticles, false)).toBe(6);
    expect(killParticleCount(view.killParticles, true)).toBe(4);
    expect(killParticleCount("subtle", true)).toBe(2);
    expect(gameFeelMotionScale(view.damageMotion, false)).toBe(1.5);
    expect(gameFeelMotionScale(view.damageMotion, true)).toBe(1);
    expect(gameFeelMotionScale(view.comboMotion, false)).toBe(0.5);
  });

  it("保存済みの演出強度を設定の実適用経路からRendererへ渡す", () => {
    const storage = memory();
    saveEnvironmentPreferences(
      {
        ...defaultEnvironmentPreferences(),
        killParticles: "subtle",
        damageMotion: "strong",
        comboMotion: "subtle",
      },
      storage,
    );
    vi.stubGlobal("localStorage", storage);
    const view = {
      mapAssets: { setQuality: vi.fn() },
      resize: vi.fn(),
    };
    try {
      const preferences = createPlaytestPreferences(
        {} as never,
        { setVolumes: vi.fn() } as never,
        view as never,
        {} as never,
      );
      expect(preferences.snapshot()).toMatchObject({
        killParticles: "subtle",
        damageMotion: "strong",
        comboMotion: "subtle",
      });
      expect(view).toMatchObject({
        killParticles: "subtle",
        damageMotion: "strong",
        comboMotion: "subtle",
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
