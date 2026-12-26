import { japanDay } from "../shared/calendar";
import {
  KNOWN_BUDDY_IDS,
  buddyLevel,
  type BuddyCare,
  type BuddyCareKind,
  type KnownBuddyId,
  type BuddyProgress,
} from "../shared/buddy-progression";
import type { BuddyMotion } from "./buddy-assets";
import type { ProgressSave } from "./progression-save";

export const BUDDY_CARE_ACTIONS = {
  feed: { label: "餌をやる", points: 3 },
  play: { label: "遊ぶ", points: 2 },
  pet: { label: "なでる", points: 1 },
} as const;
const kinds = Object.keys(BUDDY_CARE_ACTIONS) as BuddyCareKind[];
const STAGE_POINTS = [0, 18, 36] as const;
const REPEAT_MS = 30_000;
const noCare: Readonly<BuddyCare> = {
  affinity: 0,
  lastCaredAt: "1970-01-01T00:00:00.000Z",
  lastCareDay: "1970-01-01",
  counts: { feed: 0, play: 0, pet: 0 },
};

const count = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const timestamp = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
    value,
  ) &&
  Number.isFinite(Date.parse(value));
const dateKey = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;

export function readBuddyCare(
  buddies: BuddyProgress | undefined,
  id: KnownBuddyId = "oriha",
): BuddyCare | undefined {
  const care = buddies?.care;
  if (!object(care)) return;
  const value: unknown = care[id];
  if (!object(value)) return;
  const { affinity, lastCaredAt, lastCareDay, counts, lastCareByAction } =
    value;
  if (
    !count(affinity) ||
    !timestamp(lastCaredAt) ||
    !dateKey(lastCareDay) ||
    !object(counts) ||
    !count(counts.feed) ||
    !count(counts.play) ||
    !count(counts.pet)
  )
    return;
  const last: BuddyCare["lastCareByAction"] = {};
  if (object(lastCareByAction)) {
    for (const kind of kinds) {
      const time = lastCareByAction[kind];
      if (timestamp(time)) last[kind] = time;
    }
  }
  return {
    affinity,
    lastCaredAt,
    lastCareDay,
    counts: { feed: counts.feed, play: counts.play, pet: counts.pet },
    ...(Object.keys(last).length ? { lastCareByAction: last } : {}),
    ...(value.celebrationPending === true ? { celebrationPending: true } : {}),
  };
}

export function buddyCareStage(affinity: number) {
  const stage =
    affinity >= STAGE_POINTS[2] ? 2 : affinity >= STAGE_POINTS[1] ? 1 : 0;
  const next = STAGE_POINTS[stage + 1];
  const remaining = next === undefined ? 0 : next - affinity;
  const progress =
    next === undefined
      ? 1
      : (affinity - STAGE_POINTS[stage]) / (next - STAGE_POINTS[stage]);
  return { stage, remaining, progress };
}

export function orihaCareDue(
  buddies: BuddyProgress | undefined,
  now = Date.now(),
) {
  return (
    !!buddies?.owned.oriha &&
    readBuddyCare(buddies)?.lastCareDay !== japanDay(now)
  );
}

function withOrihaCare(save: ProgressSave, entry: BuddyCare): ProgressSave {
  const buddies = save.buddies;
  if (!buddies?.owned.oriha)
    throw Error("オリハを仲間にしてからお世話できます。");
  // 保存には記録がある個体のキーだけを入れる。
  const care: NonNullable<BuddyProgress["care"]> = { oriha: entry };
  for (const id of KNOWN_BUDDY_IDS) {
    if (id === "oriha") continue;
    const previous = readBuddyCare(buddies, id);
    if (previous) care[id] = previous;
  }
  return { ...save, buddies: { ...buddies, care } };
}

export function recordOrihaCare(
  save: ProgressSave,
  kind: BuddyCareKind,
  now = Date.now(),
) {
  const previous = readBuddyCare(save.buddies) ?? noCare;
  const base = BUDDY_CARE_ACTIONS[kind].points;
  const onlyThisKind =
    previous.counts[kind] > 0 &&
    kinds.every((other) => other === kind || previous.counts[other] === 0);
  const last =
    previous.lastCareByAction?.[kind] ??
    (onlyThisKind ? previous.lastCaredAt : "");
  const elapsed = now - Date.parse(last);
  const gain =
    elapsed >= 0 && elapsed < REPEAT_MS ? Math.floor(base / 2) : base;
  const lastCaredAt = new Date(now).toISOString();
  const entry: BuddyCare = {
    ...previous,
    affinity: Math.min(Number.MAX_SAFE_INTEGER, previous.affinity + gain),
    lastCaredAt,
    lastCareDay: japanDay(now),
    counts: {
      ...previous.counts,
      [kind]: Math.min(Number.MAX_SAFE_INTEGER, previous.counts[kind] + 1),
    },
    lastCareByAction: { ...previous.lastCareByAction, [kind]: lastCaredAt },
  };
  return { save: withOrihaCare(save, entry), entry };
}

/** レベルの確定後に、広場で使う演出だけ予約する。 */
export function queueOrihaCelebration(
  previous: ProgressSave,
  next: ProgressSave,
) {
  const old = previous.buddies?.owned.oriha;
  const current = next.buddies?.owned.oriha;
  if (
    !old ||
    !current ||
    (current.breakthrough <= old.breakthrough &&
      buddyLevel(current) <= buddyLevel(old))
  )
    return next;
  return withOrihaCare(next, {
    ...(readBuddyCare(next.buddies) ?? noCare),
    celebrationPending: true,
  });
}

export function takeOrihaCelebration(save: ProgressSave) {
  const entry = readBuddyCare(save.buddies);
  if (!entry?.celebrationPending) return save;
  delete entry.celebrationPending;
  return withOrihaCare(save, entry);
}

export type BuddyCareReaction = BuddyCareKind | "tap" | "celebrate";
const reactions = {
  feed: { motion: "Follow", duration: 1600, dish: true, hops: 0, hearts: 0 },
  play: { motion: "Display", duration: 1250, dish: false, hops: 1, hearts: 0 },
  pet: { motion: "Coil", duration: 1650, dish: false, hops: 0, hearts: 4 },
  tap: { motion: "Display", duration: 720, dish: false, hops: 0, hearts: 0 },
  celebrate: {
    motion: "Display",
    duration: 1400,
    dish: false,
    hops: 0,
    hearts: 0,
  },
} satisfies Record<
  BuddyCareReaction,
  {
    motion: BuddyMotion;
    duration: number;
    dish: boolean;
    hops: number;
    hearts: number;
  }
>;

export function buddyCareReaction(kind: BuddyCareReaction, stage: number) {
  const reaction = reactions[kind];
  return {
    ...reaction,
    hops: kind === "play" && stage === 2 ? 2 : reaction.hops,
    hearts: kind === "pet" && stage === 2 ? 7 : reaction.hearts,
  };
}
