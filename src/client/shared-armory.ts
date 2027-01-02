import { queueOrihaCelebration } from "./buddy-care";
import {
  settleBuddyRun,
  freshBuddyProgress,
  type KnownBuddyId,
} from "../shared/buddy-progression";
import { validWeapon, type Weapon } from "../shared/defs";
import { grantGearWin } from "../shared/gear-ledger";
import { recordSortieSet } from "../shared/sortie-set";
import { validNewWeapon, type StoredWeapon } from "../shared/progression";
import { fresh, type Save } from "./save";
import { normalSaveId, CAMPAIGN_COUNT } from "../shared/campaign";
import { victoryCoins } from "../shared/progression";
import {
  SaveConflictError,
  allWeapons,
  coopPreferences,
  initializeProgress,
  loadProgress,
  persistProgress,
  promoteWaiting,
  soldier,
  validateProgress,
  type ProgressSave,
} from "./progression-save";

type StorageAccess = Pick<Storage, "getItem" | "setItem">;
// Baselines survive structuredClone of the projected Save; no stale full-save overwrite.
const baselines = new Map<number, string>();
function project(s: ProgressSave): Save {
  return {
    ...fresh(),
    ...s.coopPreferences,
    sharedArmory: true,
    sharedRevision: s.revision ?? 0,
    inventory: structuredClone(s.inventory),
    pendingWeapons: structuredClone(s.pending),
    equipped: [...soldier(s).equipped],
    favorites: [...s.locks],
    protectedWeapons: [
      ...new Set(
        s.soldiers
          .flatMap((p) => [
            ...p.equipped,
            ...(p.sets ?? []).flatMap((set) => set?.ids ?? []),
          ])
          .concat((s.goal?.weapons ?? []).filter((id) => id !== null)),
      ),
    ],
    powder: s.powder,
    receipts: [...s.receipts],
  };
}
const fingerprint = (s: Save) =>
  JSON.stringify({ ...s, sharedRevision: undefined });

export function loadSharedCoopSave(
  storage: StorageAccess = localStorage,
): Save {
  const s =
    loadProgress("normal", storage) ?? initializeProgress("normal", storage);
  const projected = project(promoteWaiting(s, storage));
  baselines.set(projected.sharedRevision!, fingerprint(projected));
  return projected;
}

export function persistSharedCoopSave(
  next: Save,
  storage: StorageAccess = localStorage,
  campaign?: { run: string; stage: number; buddyId?: KnownBuddyId | null },
): void {
  const s = loadProgress("normal", storage);
  if (!s || !next.sharedArmory || next.sharedRevision === undefined)
    throw new Error("共通武器保存が見つかりません。再読み込みしてください。");
  const current = project(s);
  if (
    next.sharedRevision !== current.sharedRevision &&
    baselines.get(next.sharedRevision) !== fingerprint(current)
  )
    throw new SaveConflictError();
  const known = new Map(allWeapons(s).map((w) => [w.id, w]));
  const store = (w: Weapon): StoredWeapon => {
    if ("format" in w) {
      if (!validNewWeapon(w) || w.testData)
        throw new Error("通常武器の形式が不正です。");
      return structuredClone(w);
    }
    if (!validWeapon(w) || ("testData" in w && w.testData !== false))
      throw new Error("通常武器の形式が不正です。");
    return {
      ...structuredClone(w),
      acquired: known.get(w.id)?.acquired ?? s.serial++,
      testData: false,
    };
  };
  let updated = structuredClone(s);
  updated.inventory = next.inventory.map(store);
  updated.pending = (next.pendingWeapons ?? []).map(store);
  updated.serial = Math.max(
    s.serial,
    ...[...updated.inventory, ...updated.pending].map((w) => w.acquired + 1),
  );
  soldier(updated).equipped = [...next.equipped];
  updated.locks = [...(next.favorites ?? [])];
  updated.powder = next.powder ?? 0;
  updated.receipts = [...new Set([...s.receipts, ...next.receipts])];
  updated.weeklyPending = [
    ...new Set([
      ...(s.weeklyPending ?? []),
      ...next.receipts.filter((id) => !s.receipts.includes(id)),
    ]),
  ].slice(-128);
  updated.coopPreferences = coopPreferences(next);
  if (campaign) {
    if (
      !Number.isInteger(campaign.stage) ||
      campaign.stage < 1 ||
      campaign.stage > CAMPAIGN_COUNT ||
      !updated.receipts.includes(campaign.run)
    )
      throw Error("進撃の確定結果が不正です。");
    const receipt = `coop-campaign:${campaign.run}`;
    if (!s.receipts.includes(receipt)) {
      const key = `${normalSaveId(campaign.stage)}:normal`;
      const flags = updated.missions[key] ?? [false, false, false];
      if (!flags[0]) {
        updated.points = Math.min(120, updated.points + 3);
        if (campaign.stage <= 4) updated.materials++;
      }
      updated.missions[key] = [true, flags[1], flags[2]];
      updated.coins += victoryCoins(normalSaveId(campaign.stage), "normal");
      updated.powder += 2 + campaign.stage;
      updated.buddies = settleBuddyRun(
        updated.buddies ?? freshBuddyProgress(),
        {
          run: campaign.run,
          stage: normalSaveId(campaign.stage),
          win: true,
          buddyId: campaign.buddyId ?? null,
          repeatUnits: 1,
        },
      );
      updated.receipts.push(receipt);
      // next.receipts を経由すると週間ミッションの勝利に数えられるため直接足す。
      updated = recordSortieSet(
        grantGearWin(updated, campaign.run),
        "win",
        Date.now(),
      );
    }
  }
  const finalized = campaign ? queueOrihaCelebration(s, updated) : updated;
  validateProgress(finalized);
  persistProgress(finalized, storage);
  const committed = project(finalized);
  // Publish the complete committed projection after storage succeeds. The caller
  // reuses this object for the result screen and later preference writes.
  Object.assign(next, committed);
  baselines.set(next.sharedRevision!, fingerprint(committed));
}
