import { isGearReceipt, preservesGearLedger } from "../shared/gear-ledger";
import { preservesGrowthSave } from "../shared/growth-save-guard";
import { allWeapons, type ProgressSave } from "./progression-save";

type Loose = Record<string, unknown>;

/** 採用の前に、消えるものを本人へ見せて確認を取る必要がある。 */
export class AdoptionLossError extends Error {
  constructor(readonly losses: string[]) {
    super(
      `採用すると、この端末にだけある記録が消えます（${losses.join("・")}）。`,
    );
    this.name = "AdoptionLossError";
  }
}

/**
 * What the device alone would lose by adopting the cloud save. Empty when the
 * growth guard has nothing to protect, so an ordinary adoption needs no question.
 */
export function adoptionLosses(local: ProgressSave, cloud: ProgressSave) {
  // This marker only says when a save was created; losing it loses no progress.
  const { survivalCardVersion: _marker, ...own } = local;
  if (preservesGrowthSave(own as Loose, cloud as unknown as Loose)) return [];
  const losses: string[] = [];
  const add = (count: number, text: (n: number) => string) => {
    if (count) losses.push(text(count));
  };
  const missing = (ids: string[], others: string[]) => {
    const known = new Set(others);
    return [...new Set(ids)].filter((id) => !known.has(id));
  };
  const lostReceipts = missing(
    [...local.receipts, ...(local.buddies?.runs ?? [])],
    [...cloud.receipts, ...(cloud.buddies?.runs ?? [])],
  );
  const supply = lostReceipts.filter((id) => id.startsWith("supply:"));
  // One sortie can leave several receipts, e.g. for its coins and its weapons.
  const sorties = lostReceipts
    .filter((id) => !/^(supply|recovery)/.test(id) && !isGearReceipt(id))
    .map((id) =>
      id
        .replace(/^(front-survival|coop-campaign):/, "")
        .replace(/:weapons$/, ""),
    );
  add(new Set(sorties).size, (n) => `出撃 ${n}回分`);
  add(
    Object.entries(local.missions).reduce(
      (sum, [key, done]) =>
        sum + done.filter((v, i) => v && !cloud.missions[key]?.[i]).length,
      0,
    ),
    (n) => `作戦の達成 ${n}個`,
  );
  const cloudWeapons = new Map(allWeapons(cloud).map((w) => [w.id, w]));
  const dismantled = new Set(cloud.weaponReceipts?.ids ?? []);
  add(
    allWeapons(local).filter(
      (w) => !cloudWeapons.has(w.id) && !dismantled.has(w.id),
    ).length,
    (n) => `武器 ${n}丁`,
  );
  add(
    allWeapons(local).filter((w) => {
      const other = cloudWeapons.get(w.id);
      return (
        other &&
        !preservesGrowthSave({ inventory: [w] }, { inventory: [other] })
      );
    }).length,
    (n) => `武器の強化 ${n}丁`,
  );
  add(
    Object.entries(local.buddies?.owned ?? {}).filter(([id, growth]) => {
      const other =
        cloud.buddies?.owned[id as keyof typeof cloud.buddies.owned];
      return (
        !other ||
        other.xp < growth.xp ||
        other.breakthrough < growth.breakthrough
      );
    }).length,
    (n) => `バディの育成 ${n}体`,
  );
  const survival = local.survival;
  if (
    survival &&
    (Object.keys(survival) as (keyof typeof survival)[]).some(
      (key) => survival[key] > (cloud.survival?.[key] ?? 0),
    )
  )
    losses.push("生存戦の記録");
  add(supply.length, (n) => `補給 ${n}回分`);
  if (!preservesGearLedger(own as Loose, cloud as unknown as Loose))
    losses.push("ギア片と出撃セットの記録");
  return losses.length ? losses : ["細かな成長の記録"];
}

/** The same progress, apart from the bookkeeping every local write updates. */
export function sameProgress(a: ProgressSave, b: ProgressSave) {
  const body = ({ revision: _r, weaponReceipts: _w, ...rest }: ProgressSave) =>
    JSON.stringify(rest);
  return body(a) === body(b);
}
