import { SORTIE_SET_RULES } from "./balance-config";
import {
  buddyLevel,
  isKnownBuddyId,
  type KnownBuddyId,
  type BuddyProgress,
} from "./buddy-progression";
import {
  GEAR_KINDS,
  GEAR_SLOTS,
  gearSlotOf,
  isGearKind,
  type GearKind,
  type GearLedger,
  type GearSlot,
} from "./gear-ledger";
import { weaponTier, type StoredWeapon } from "./progression";
import { weaponLevel, type WeaponMods } from "./weapon-growth";

/** 出撃セット（推し1体の完成＋愛用武器2丁）の登録・判定・記録。画面は持たない。 */
export type SetTrigger =
  "win" | "weapon" | "gear" | "breakthrough" | "register" | "migration";
export interface SetWeaponRecord {
  id: string;
  kind: string;
  tier: number;
  format: "new" | "legacy";
  level: number;
  mods: WeaponMods;
}
export interface SetRecord {
  /** set:<バディID>。推し1体につき1件。 */
  id: string;
  rule: number;
  /** 完成を記録した時刻（ms）。 */
  at: number;
  trigger: SetTrigger;
  /** 完成後に後から記録したもの。 */
  backfilled: boolean;
  buddy: {
    id: KnownBuddyId;
    level: number;
    xp: number;
    breakthrough: number;
    masteryWins: number;
  };
  gear: {
    slots: Record<GearSlot, { kind: GearKind; level: number }>;
    /** 記録時に推しへ付いていたギア。未設定の枠は欄なし。 */
    attached: Partial<Record<GearSlot, GearKind>>;
  };
  weapons: [SetWeaponRecord, SetWeaponRecord];
  /** 記録時に装備していた2丁の個体ID。 */
  equipped: string[];
}
export interface GoalProgress {
  buddy?: KnownBuddyId | null;
  /** 愛用武器2丁の個体ID。 */
  weapons?: (string | null)[];
  done?: SetRecord[];
}
/** 熟練はまだ保存項目が無い。欄が無ければ未完成と判定する。 */
export type BuddyMastery = Partial<
  Record<KnownBuddyId, { level: number; wins: number }>
>;
export interface SetSave {
  goal?: GoalProgress;
  buddies?: BuddyProgress;
  gear?: GearLedger;
  mastery?: BuddyMastery;
  inventory: StoredWeapon[];
  pending: StoredWeapon[];
  soldiers: { id: string; equipped: string[] }[];
  selectedSoldier: string;
}

/** 保存の形だけを見る。重複登録や見つからない武器は壊れた保存にしない。 */
export function validGoalProgress(value: unknown): value is GoalProgress {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const g = value as GoalProgress;
  return (
    (g.buddy === undefined || g.buddy === null || isKnownBuddyId(g.buddy)) &&
    (g.weapons === undefined ||
      (Array.isArray(g.weapons) &&
        g.weapons.length <= 2 &&
        g.weapons.every((id) => id === null || typeof id === "string"))) &&
    (g.done === undefined ||
      (Array.isArray(g.done) &&
        g.done.every((r) => !!r && typeof r.id === "string") &&
        new Set(g.done.map((r) => r.id)).size === g.done.length))
  );
}

const findWeapon = (save: SetSave, id: string) =>
  save.inventory.find((w) => w.id === id) ??
  save.pending.find((w) => w.id === id);
/** 有効な登録だけを返す。同じ個体の2枠目・見つからない武器は未設定（null）。 */
export function goalWeapons(
  save: SetSave,
): [StoredWeapon | null, StoredWeapon | null] {
  const [first, second] = [0, 1].map((slot) => {
    const id = save.goal?.weapons?.[slot];
    return (id && findWeapon(save, id)) || null;
  });
  return [first, second && second.id === first?.id ? null : second];
}
/** 登録中は解体不可。 */
export const isGoalWeapon = (save: Pick<SetSave, "goal">, id: string) =>
  !!save.goal?.weapons?.includes(id);

/** id が null なら登録を外す。 */
export function registerGoalWeapon<T extends SetSave>(
  save: T,
  slot: 0 | 1,
  id: string | null,
): T {
  if (slot !== 0 && slot !== 1) throw Error("愛用武器の枠が不正です");
  const current = goalWeapons(save).map((w) => w?.id ?? null);
  if (id !== null) {
    const weapon = findWeapon(save, id);
    if (!weapon || weapon.testData)
      throw Error("登録できる所持武器が見つかりません");
    if (current[1 - slot] === id)
      throw Error("同じ武器を2枠に登録することはできません");
  }
  current[slot] = id;
  return { ...save, goal: { ...save.goal, weapons: current } };
}
export function registerGoalBuddy<T extends SetSave>(
  save: T,
  id: KnownBuddyId | null,
): T {
  if (id !== null && (!isKnownBuddyId(id) || !save.buddies?.owned[id]))
    throw Error("未所持のバディです");
  return { ...save, goal: { ...save.goal, buddy: id } };
}

/** 枠ごとに完成しているギア。同じ枠に複数あれば推しに付けた物、次に種類順。 */
function completeGear(
  save: SetSave,
  attached: Partial<Record<GearSlot, GearKind>>,
) {
  const slots: Partial<SetRecord["gear"]["slots"]> = {};
  for (const slot of GEAR_SLOTS) {
    const ready = GEAR_KINDS.filter(
      (kind) =>
        gearSlotOf(kind) === slot &&
        (save.gear?.levels?.[kind] ?? 0) >= SORTIE_SET_RULES.gearLevel,
    );
    const kind = ready.find((k) => k === attached[slot]) ?? ready[0];
    if (kind) slots[slot] = { kind, level: save.gear!.levels![kind]! };
  }
  return slots;
}
function attachedGear(save: SetSave, id: KnownBuddyId) {
  const preset = save.gear?.presets?.[id];
  return Object.fromEntries(
    GEAR_SLOTS.filter((slot) => isGearKind(preset?.[slot])).map((slot) => [
      slot,
      preset![slot],
    ]),
  ) as Partial<Record<GearSlot, GearKind>>;
}
const completeWeapon = (w: StoredWeapon | null) =>
  !!w &&
  !w.testData &&
  weaponTier(w) >= SORTIE_SET_RULES.weaponTier &&
  weaponLevel(w) >= SORTIE_SET_RULES.weaponLevel;

export type SetMissing =
  | "buddy"
  | "buddy-level"
  | "buddy-breakthrough"
  | `gear-${GearSlot}`
  | "mastery"
  | "weapon-1"
  | "weapon-2";
/** 足りない条件の一覧。空なら完成。装備中の武器は条件に入れない。 */
export function sortieSetMissing(save: SetSave): SetMissing[] {
  const missing: SetMissing[] = [];
  const id = save.goal?.buddy;
  const growth = id ? save.buddies?.owned[id] : undefined;
  if (!id || !growth) missing.push("buddy");
  else {
    // 本来のLv。共通育成などで引き上げた値はここへ渡さない。
    if (buddyLevel(growth) < SORTIE_SET_RULES.buddyLevel)
      missing.push("buddy-level");
    if (growth.breakthrough < SORTIE_SET_RULES.buddyBreakthrough)
      missing.push("buddy-breakthrough");
    if ((save.mastery?.[id]?.level ?? 0) < SORTIE_SET_RULES.masteryLevel)
      missing.push("mastery");
  }
  const gear = completeGear(save, {});
  for (const slot of GEAR_SLOTS) if (!gear[slot]) missing.push(`gear-${slot}`);
  goalWeapons(save).forEach((w, i) => {
    if (!completeWeapon(w)) missing.push(i ? "weapon-2" : "weapon-1");
  });
  return missing;
}

const weaponRecord = (w: StoredWeapon): SetWeaponRecord => ({
  id: w.id,
  kind: w.kind,
  tier: weaponTier(w),
  format: w.format === 2 ? "new" : "legacy",
  level: weaponLevel(w),
  mods: { ...w.mods },
});
/** 完成していて未記録なら、記録を1件加えた保存を返す。それ以外は同じ保存。 */
export function recordSortieSet<T extends SetSave>(
  save: T,
  trigger: SetTrigger,
  at: number,
  backfilled = false,
): T {
  const buddyId = save.goal?.buddy;
  if (!buddyId || sortieSetMissing(save).length) return save;
  const id = `set:${buddyId}`;
  if (save.goal!.done?.some((r) => r.id === id)) return save;
  const growth = save.buddies!.owned[buddyId]!;
  const [first, second] = goalWeapons(save);
  const attached = attachedGear(save, buddyId);
  const record: SetRecord = {
    id,
    rule: SORTIE_SET_RULES.rule,
    at,
    trigger,
    backfilled,
    buddy: {
      id: buddyId,
      level: buddyLevel(growth),
      xp: growth.xp,
      breakthrough: growth.breakthrough,
      masteryWins: save.mastery![buddyId]!.wins,
    },
    gear: {
      slots: completeGear(save, attached) as SetRecord["gear"]["slots"],
      attached,
    },
    weapons: [weaponRecord(first!), weaponRecord(second!)],
    equipped: [
      ...(save.soldiers.find((s) => s.id === save.selectedSoldier)?.equipped ??
        []),
    ],
  };
  return {
    ...save,
    goal: { ...save.goal, done: [...(save.goal!.done ?? []), record] },
  };
}
