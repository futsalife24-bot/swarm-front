import { stats } from "../shared/defs";
import {
  VARIANCE_KEYS,
  weaponStatVariance,
  weaponTier,
  type StoredWeapon,
} from "../shared/progression";
import {
  allWeapons,
  weaponProtected,
  type ProgressSave,
} from "./progression-save";

export const isHit = (w: StoredWeapon) =>
  VARIANCE_KEYS.filter((k) => weaponStatVariance(w, k) >= 10).length >= 2;

export const isGrown = (w: StoredWeapon) =>
  (w.level ?? 1) > 1 ||
  Object.values(w.mods ?? {}).some((v) => v > 0) ||
  (w.invested ?? 0) > 0;

export function resultReasons(save: ProgressSave, ids: ReadonlySet<string>) {
  const key = (w: StoredWeapon) => w.kind + ":" + w.effect;
  const bestTier = new Map<string, number>();
  for (const w of allWeapons(save)) {
    if (ids.has(w.id)) continue;
    const k = key(w);
    bestTier.set(k, Math.max(bestTier.get(k) ?? -1, weaponTier(w)));
  }
  return (w: StoredWeapon) => {
    if (weaponProtected(save, w.id)) return "保護";
    if (weaponTier(w) >= 3) return "SSR以上";
    if (isHit(w)) return "当たり";
    const best = bestTier.get(key(w));
    if (best === undefined) return "初めての効果";
    if (weaponTier(w) > best) return "手持ちより上";
    return isGrown(w) ? "育成済み" : "";
  };
}

export function comparisonTarget(w: StoredWeapon, save: ProgressSave) {
  const equipped = save.soldiers.find(
    (p) => p.id === save.selectedSoldier,
  )!.equipped;
  return allWeapons(save)
    .filter((a) => a.kind === w.kind && a.id !== w.id)
    .sort(
      (a, b) =>
        Number(equipped.includes(b.id)) - Number(equipped.includes(a.id)) ||
        weaponTier(b) - weaponTier(a) ||
        stats(b).damage - stats(a).damage,
    )[0];
}
