import { describe, expect, it } from "vitest";
import * as T from "three";
import { STARTERS } from "../src/shared/defs";
import { soldierAccent } from "../src/client/soldier-accent";
import { StandardTrooper } from "../src/client/standard-trooper";
import { WeaponRarityGlow } from "../src/client/weapon-rarity-glow";
import {
  advanceHpTrail,
  emptyHitStop,
  hitStopTimeScale,
  invincibleOpacity,
  isHitStopEvent,
  triggerHitStop,
} from "../src/client/low-risk-game-feel";
import {
  defaultEnvironmentPreferences,
  parseEnvironmentPreferences,
  saveEnvironmentPreferences,
  loadEnvironmentPreferences,
} from "../src/client/environment-preferences";
import { applyGameFeelPreferences } from "../src/client/game-feel-settings";

describe("低リスク表示演出", () => {
  it("HP影はHUD再構築をまたいで追いつき、回復・最大値・死亡・復帰で消える", () => {
    let state = advanceHpTrail(undefined, 100, 100, 0, "run:self", "standard");
    state = advanceHpTrail(state, 60, 100, 100, "run:self", "standard");
    expect(state.trail).toBe(100);
    state = advanceHpTrail(state, 60, 100, 200, "run:self", "standard");
    expect(state.trail).toBe(100);
    state = advanceHpTrail(state, 60, 100, 400, "run:self", "standard");
    expect(state.trail).toBeLessThan(100);
    state = advanceHpTrail(state, 60, 100, 800, "run:self", "standard");
    expect(state.trail).toBe(60);
    state = advanceHpTrail(state, 80, 100, 900, "run:self", "standard");
    expect(state.trail).toBe(80);
    state = advanceHpTrail(state, 40, 120, 1000, "run:self", "standard");
    expect(state.trail).toBe(40);
    state = advanceHpTrail(state, 0, 120, 1100, "run:self", "standard");
    expect(state.trail).toBe(0);
    state = advanceHpTrail(state, 120, 120, 1200, "new:self", "standard");
    expect(state.trail).toBe(120);
    let repeated = advanceHpTrail(
      undefined,
      100,
      100,
      0,
      "run:self",
      "standard",
    );
    repeated = advanceHpTrail(repeated, 90, 100, 100, "run:self", "standard");
    repeated = advanceHpTrail(repeated, 80, 100, 200, "run:self", "standard");
    repeated = advanceHpTrail(repeated, 70, 100, 350, "run:self", "standard");
    expect(repeated.trail).toBeLessThan(100);
  });

  it("無敵点滅は周期的で、自機は完全透明にならない", () => {
    expect(invincibleOpacity(0, true, "standard")).toBe(1);
    expect(invincibleOpacity(190, true, "standard")).toBe(0.72);
    expect(invincibleOpacity(380, true, "standard")).toBe(1);
    expect(invincibleOpacity(190, false, "standard")).toBe(1);
    expect(invincibleOpacity(190, true, "standard", true)).toBe(1);
    expect(invincibleOpacity(140, true, "strong")).toBeGreaterThan(0);
    expect(invincibleOpacity(190, true, "off")).toBe(1);
  });

  it("点滅後も自機色シェーダーと武器発光の周期更新を維持する", () => {
    const skin = new T.MeshStandardMaterial();
    soldierAccent(skin);
    const accent = skin.onBeforeCompile;
    const key = skin.customProgramCacheKey();
    const weapon = new T.Group();
    const glow = new WeaponRarityGlow(weapon, STARTERS[0]);
    const trooper = Object.assign(Object.create(StandardTrooper.prototype), {
      skinMaterials: new Map([[new T.MeshStandardMaterial(), skin]]),
      weaponGlows: [glow],
    }) as StandardTrooper;
    const halo = (weapon.getObjectByName("WeaponNeonHalo") as T.Mesh)
      .material as T.MeshBasicMaterial;
    trooper.setBlinkOpacity(0.62);
    expect(skin.onBeforeCompile).toBe(accent);
    expect(skin.customProgramCacheKey()).toBe(key);
    expect(skin.opacity).toBe(0.62);
    glow.update(0);
    const first = halo.opacity;
    glow.update(1);
    expect(halo.opacity).toBeGreaterThan(first);
    expect(halo.opacity).toBeLessThan(0.18);
    trooper.setBlinkOpacity(1);
    glow.update(2);
    expect(skin.transparent).toBe(false);
    expect(halo.opacity).toBeGreaterThan(first);
    glow.dispose();
    skin.dispose();
  });

  it("撃破時だけ壁時計で止まり、連射と動き抑制で発火しない", () => {
    expect(isHitStopEvent("hit")).toBe(false);
    expect(isHitStopEvent("kill")).toBe(true);
    const first = triggerHitStop(emptyHitStop(), 100, "standard", false);
    expect(hitStopTimeScale(first, 120, "standard", false)).toBe(0);
    expect(hitStopTimeScale(first, 160, "standard", false)).toBe(1);
    expect(triggerHitStop(first, 200, "standard", false)).toBe(first);
    expect(triggerHitStop(first, 360, "standard", false).until).toBe(420);
    expect(triggerHitStop(first, 400, "standard", true)).toBe(first);
    expect(hitStopTimeScale(first, 120, "standard", true)).toBe(1);
  });

  it("旧設定は3件ともオフで読み、選択値を検証する", () => {
    const legacy = defaultEnvironmentPreferences();
    const { delayedHp, invincibleBlink, hitStop, ...old } = legacy;
    expect(parseEnvironmentPreferences(JSON.stringify(old))).toMatchObject({
      delayedHp: "off",
      invincibleBlink: "off",
      hitStop: "off",
    });
    expect(
      parseEnvironmentPreferences(
        JSON.stringify({ ...old, delayedHp: "strong" }),
      ).delayedHp,
    ).toBe("strong");
    expect(() =>
      parseEnvironmentPreferences(
        JSON.stringify({ ...old, hitStop: "invalid" }),
      ),
    ).toThrow();
  });

  it("保存値を読み戻し、実際の描画設定経路へ渡す", () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
    };
    saveEnvironmentPreferences(
      {
        ...defaultEnvironmentPreferences(),
        delayedHp: "subtle",
        invincibleBlink: "standard",
        hitStop: "strong",
      },
      storage,
    );
    const view = {
      killParticles: "standard",
      damageMotion: "standard",
      comboMotion: "standard",
    } as never;
    applyGameFeelPreferences(view, loadEnvironmentPreferences(storage).value);
    expect(view).toMatchObject({
      delayedHp: "subtle",
      invincibleBlink: "standard",
      hitStop: "strong",
    });
  });
});
