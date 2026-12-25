import { KNOWN_BUDDY_IDS, validBuddyProgress } from "./buddy-progression";
import { preservesGearLedger } from "./gear-ledger";

/** Reject older-client overwrites which strip the additive growth fields. */
export function preservesGrowthSave(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
) {
  if (!preservesGearLedger(previous, next)) return false;
  if (previous.buddies !== undefined) {
    const a = previous.buddies;
    const b = next.buddies;
    if (!validBuddyProgress(a) || !validBuddyProgress(b)) return false;
    if (a.starterChosen && !b.starterChosen) return false;
    if (
      KNOWN_BUDDY_IDS.some((id) => {
        const old = a.owned[id],
          current = b.owned[id];
        return (
          old &&
          (!current ||
            current.xp < old.xp ||
            current.breakthrough < old.breakthrough)
        );
      })
    )
      return false;
    if (
      a.runs.some((id) => !b.runs.includes(id)) ||
      a.clearedStages.some((id) => !b.clearedStages.includes(id)) ||
      a.draws.some(
        (r) =>
          !b.draws.some(
            (q) =>
              q.requestId === r.requestId &&
              q.buddyId === r.buddyId &&
              q.duplicate === r.duplicate &&
              q.guaranteed === r.guaranteed,
          ),
      )
    )
      return false;
  }
  if (previous.survivalCardVersion === 1 && next.survivalCardVersion !== 1)
    return false;
  const oldSoldiers = (previous.soldiers ?? []) as Record<string, unknown>[];
  const newSoldiers = (next.soldiers ?? []) as Record<string, unknown>[];
  for (const p of oldSoldiers) {
    const current = newSoldiers.find((s) => s.id === p.id);
    if (
      current &&
      ["survivalTraining", "survivalExcluded"].some(
        (key) => p[key] !== undefined && current[key] === undefined,
      )
    )
      return false;
  }
  const a = previous.survival as Record<string, number> | undefined;
  const b = next.survival as Record<string, number> | undefined;
  if (
    a &&
    (!b || Object.keys(a).some((k) => !Number.isFinite(b[k]) || b[k] < a[k]))
  )
    return false;
  const oldReceipts = previous.receipts as string[] | undefined;
  const newReceipts = next.receipts as string[] | undefined;
  if (
    ![...(oldReceipts ?? []), ...(newReceipts ?? [])].every(
      (id) => typeof id === "string",
    )
  )
    return false;
  if (
    oldReceipts?.some(
      (id) =>
        (id.startsWith("front-survival:") || id.startsWith("supply:")) &&
        !newReceipts?.includes(id),
    )
  )
    return false;
  const weapons = (s: Record<string, unknown>) => [
    ...((s.inventory as Record<string, unknown>[]) ?? []),
    ...((s.pending as Record<string, unknown>[]) ?? []),
  ];
  if (
    ![...weapons(previous), ...weapons(next)].every(
      (w) => w && typeof w === "object" && typeof w.id === "string",
    )
  )
    return false;
  const oldWeapons = new Map(weapons(previous).map((w) => [w.id, w]));
  for (const w of weapons(next)) {
    const old = oldWeapons.get(w.id);
    if (!old) continue;
    if (
      old.invested !== undefined &&
      (w.invested === undefined || Number(w.invested) < Number(old.invested))
    )
      return false;
    if (old.level !== undefined && Number(w.level ?? 1) < Number(old.level))
      return false;
    const mods = old.mods as Record<string, number> | undefined;
    const nextMods = w.mods as Record<string, number> | undefined;
    if (
      mods &&
      Object.keys(mods).some((k) => Number(nextMods?.[k] ?? 0) < mods[k])
    )
      return false;
  }
  return true;
}
