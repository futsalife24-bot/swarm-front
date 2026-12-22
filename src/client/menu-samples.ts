import { KINDS, EFFECT_POOLS } from "../shared/defs";
import { makeWeapon, CAPACITY, type Variances } from "../shared/progression";
import { freshProgress, validateProgress } from "./progression-save";

/** Disposable in-memory menu data; never reads or writes player progression. */
export function menuSamples() {
  const save = freshProgress("normal");
  const values = [-10, 0, 5, 10, 15, 20] as const;
  const per = Math.ceil(
    (CAPACITY.total - save.inventory.length) / KINDS.length,
  );
  for (const kind of KINDS) {
    for (let i = 0; i < per; i++) {
      if (save.inventory.length >= CAPACITY.total) break;
      const rarity = i % 5;
      const variance = Object.fromEntries(
        ["power", "reload", "range", "rate"].map((key, column) => [
          key,
          values[(i + column + Math.floor(i / 5)) % values.length],
        ]),
      ) as Variances;
      const weapon = makeWeapon(
        `menu-sample-${kind}-${i}`,
        kind,
        rarity,
        variance,
        false,
        save.serial++,
        // The second entry of each pool is that family's own special effect.
        rarity === 0 ? "none" : EFFECT_POOLS[kind][1],
      );
      save.inventory.push(weapon);
      if (i % 4 === 0) save.locks.push(weapon.id);
    }
  }
  save.soldiers[0].name = `サンプル${save.inventory.length}丁 · 再読み込みでリセット`;
  return validateProgress(save);
}
