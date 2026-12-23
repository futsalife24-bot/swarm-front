import { BUDDY_LINK } from "./balance-config";
import type { Weapon } from "./defs";
import { weaponLevel } from "./weapon-growth";

/**
 * 相棒火力の武器連動（式だけ。戦闘状態は buddy-combat.ts）。
 * 武器のぶれ・特殊効果・弾速と装弾数の改造・武器種は入れない。
 */
export function weaponLinkIndex(w: Weapon) {
  const quality =
    "format" in w && w.format === 2
      ? BUDDY_LINK.tierFactor ** w.rarity
      : w.power;
  return (
    (1 + BUDDY_LINK.levelRate * (weaponLevel(w) - 1)) *
    (1 + BUDDY_LINK.damageModRate * (w.mods?.damage ?? 0)) *
    quality
  );
}

/** 出撃時に1回だけ計算する連動値。足りない枠は指数1.00として扱う。 */
export function buddyWeaponLink(weapons: readonly Weapon[]) {
  const [high = 1, low = 1] = weapons
    .map(weaponLinkIndex)
    .sort((a, b) => b - a);
  const raw = BUDDY_LINK.highWeight * high + BUDDY_LINK.lowWeight * low;
  const clamped = Math.min(BUDDY_LINK.max, Math.max(BUDDY_LINK.min, raw));
  return Math.round(clamped * 100) / 100;
}

/** 満額の上乗せ1秒分。 */
export function linkBonusPerSecond(
  growth: number,
  gearBonus: number,
  link: number,
) {
  return (
    BUDDY_LINK.baseDps *
    growth *
    (1 + gearBonus) *
    (BUDDY_LINK.fullMultiplier * link - 1)
  );
}
