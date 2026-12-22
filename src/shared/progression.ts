import {
  WEAPONS,
  rollRewardKind,
  type RewardContext,
  EFFECT_POOLS,
  EFFECTS,
  RARITIES,
  type Kind,
  type Weapon,
  type Roll,
} from "./defs";
import { STAGES, HARROW_BRANCH, troopCount, type StagePlan } from "./stages";
import { BRANCH_15, campaignNumber } from "./campaign";
import {
  applyWeaponGrowth,
  validWeaponGrowth,
  weaponLevel,
} from "./weapon-growth";

export type Difficulty = "normal" | "medium";
export type Skill = "hp" | "aim" | "move" | "swap";
export const SKILLS: Skill[] = ["hp", "aim", "move", "swap"];
export const SKILL_NAMES = {
  hp: "最大HP",
  aim: "AIM",
  move: "移動速度",
  swap: "武器切替速度",
};
export const COSTS = [0, 3, 15, 40, 75, 120];
export const SWAP_TIMES = [1, 0.85, 0.7, 0.55, 0.45, 0.35];
export const GRADES = ["N", "R", "SR", "SSR", "LR"];
export const YIELDS = [1, 2, 3, 10, 30];
export const CAPACITY = { total: 160, perKind: 16 };
export type VarianceKey = "power" | "reload" | "range" | "rate";
export const VARIANCE_KEYS: VarianceKey[] = [
  "power",
  "reload",
  "range",
  "rate",
];
export type Variances = Record<VarianceKey, number>;
export type NewWeapon = Weapon & {
  format: 2;
  variance: Variances;
  testData: boolean;
  acquired: number;
};
/** Original weapons retain their original combat formula and magazine rolls. */
export type StoredWeapon =
  | NewWeapon
  | (Weapon & {
      format?: never;
      acquired: number;
      testData: boolean;
    });
export const weaponGrade = (w: Weapon) =>
  ("format" in w && w.format === 2 ? GRADES : RARITIES)[w.rarity];
export const weaponTier = (w: Weapon) =>
  "format" in w && w.format === 2 ? w.rarity : w.rarity + 1;
/** Fusion projects combat stats into the old format but preserves the visual grade. */
export const weaponVisualTier = (w: Weapon) => {
  if (
    Number.isInteger(w.appearanceTier) &&
    Number(w.appearanceTier) >= 0 &&
    Number(w.appearanceTier) <= 4
  )
    return Number(w.appearanceTier);
  // Older servers do not transmit the override and their fusion projection
  // can make an LR weapon look like legacy tier 5. No such asset exists.
  const tier = weaponTier(w);
  return Number.isInteger(tier) ? Math.max(0, Math.min(4, tier)) : 0;
};
export const REFUND_RATE = 0.75;
export const growthRefund = (w: Weapon) =>
  Math.floor((w.invested ?? 0) * REFUND_RATE);
export const weaponYield = (w: Weapon) =>
  ("format" in w && w.format === 2 ? YIELDS : [1, 3, 10, 30])[w.rarity] +
  weaponLevel(w) +
  growthRefund(w);

/** Strict saved/network format validation; callers decide whether test data is allowed. */
export function validNewWeapon(value: unknown): value is NewWeapon {
  if (!value || typeof value !== "object") return false;
  const w = value as NewWeapon;
  return (
    w.format === 2 &&
    validWeaponGrowth(w) &&
    typeof w.id === "string" &&
    /^[a-zA-Z0-9_-]{1,100}$/.test(w.id) &&
    Object.hasOwn(WEAPONS, w.kind) &&
    Number.isInteger(w.rarity) &&
    w.rarity >= 0 &&
    w.rarity <= 4 &&
    typeof w.testData === "boolean" &&
    Number.isSafeInteger(w.acquired) &&
    w.acquired >= 0 &&
    !!w.variance &&
    typeof w.variance === "object" &&
    Object.keys(w.variance).length === VARIANCE_KEYS.length &&
    VARIANCE_KEYS.every(
      (k) =>
        Number.isInteger(w.variance[k]) &&
        w.variance[k] >= -10 &&
        w.variance[k] <= 20,
    ) &&
    w.power === 1.15 ** w.rarity * (1 + w.variance.power / 100) &&
    w.rolls === undefined &&
    Object.hasOwn(EFFECTS, w.effect) &&
    (w.effect === "none" || w.rarity > 0) &&
    // Pierce stays family-gated so legacy shotgun-pierce saves still load;
    // repel and chain are simply whatever that weapon can actually roll.
    (w.effect !== "pierce" ||
      !["rocket", "grenade"].includes(WEAPONS[w.kind].family)) &&
    (w.effect !== "repel" || EFFECT_POOLS[w.kind].includes("repel")) &&
    (w.effect !== "chain" || EFFECT_POOLS[w.kind].includes("chain"))
  );
}
// Magazine is the one figure a grade raises outright rather than rolling.
export const MAGAZINES: Record<Kind, number[]> = {
  rifle: [32, 36, 40, 44, 48],
  smg: [45, 50, 55, 60, 66],
  shotgun: [7, 8, 9, 10, 11],
  slug: [6, 7, 7, 8, 9],
  rocket: [2, 2, 3, 3, 4],
  heavy: [1, 1, 2, 2, 2],
  sniper: [6, 7, 8, 9, 10],
  grenade: [5, 6, 6, 7, 8],
  sticky: [4, 4, 5, 5, 6],
  laser: [120, 132, 144, 156, 170],
  kick: [3, 3, 4, 4, 5],
  medic: [5, 6, 6, 7, 8],
};
export const ACCESSORY_NAMES = {
  pickup: "回収距離",
  healing: "回復ドロップ量",
  recovery: "自動回復開始",
};
export type AccessoryKind = keyof typeof ACCESSORY_NAMES;
export interface Accessory {
  id: string;
  kind: AccessoryKind;
  rarity: number;
  locked: boolean;
  testData: boolean;
}
export const ACCESSORY_VALUES = {
  pickup: [1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.75],
  healing: [0.2, 0.21, 0.22, 0.23, 0.24, 0.25, 0.3],
  recovery: [5, 4.8, 4.6, 4.4, 4.2, 4, 3],
};
export const BRANCH_POINT = { x: 0, z: -36, radius: 6 };
export const BRANCH_HINT =
  "ST3の北側、街区中央の通りを奥まで調査して生還する。";
// Implementer provisional settings; accepted economy/skill values are above.
export const settings = (
  stage: number,
  difficulty: Difficulty,
  campaignPlan?: StagePlan,
) => {
  const base =
    campaignPlan ??
    (stage === BRANCH_15 ? HARROW_BRANCH : STAGES[campaignNumber(stage) - 1]);
  const troops = base.waves.reduce(
    (n, w) => n + troopCount(w) + w.bosses.length * 28,
    0,
  );
  return {
    timeLimit: Math.ceil(
      (90 + troops * 4) * (difficulty === "medium" ? 1.15 : 1),
    ),
    waveWait: base.waves.map(() => (difficulty === "medium" ? 35 : 45)),
    enemyCap: 120,
    difficultyHp: difficulty === "medium" ? 1.25 : 1,
    difficultyDamage: difficulty === "medium" ? 1.15 : 1,
  };
};
export const missionKey = (stage: number, difficulty: Difficulty) =>
  `${stage}:${difficulty}`;
export const stageLabel = (stage: number) =>
  stage === 21
    ? "3-A"
    : stage === BRANCH_15
      ? "15-A"
      : `ST${campaignNumber(stage)}`;
export const victoryCoins = (stage: number, d: Difficulty) =>
  (100 + 20 * (campaignNumber(stage) - 1)) * (d === "medium" ? 1.5 : 1);
export function rarityWeights(stage: number, d: Difficulty) {
  if (stage === 21)
    return d === "normal" ? [0.75, 0.25, 0, 0, 0] : [0, 0.65, 0.35, 0, 0];
  stage = campaignNumber(stage);
  if (d === "normal")
    return stage <= 5
      ? [(95 - 5 * stage) / 100, (5 + 5 * stage) / 100, 0, 0, 0]
      : stage <= 10
        ? [0, (120 - 5 * stage) / 100, (5 * stage - 20) / 100, 0, 0]
        : [0, 0, (116 - 2 * stage) / 100, (2 * stage - 16) / 100, 0];
  return stage <= 5
    ? [0, (85 - 5 * stage) / 100, (15 + 5 * stage) / 100, 0, 0]
    : stage >= 18
      ? [0, 0, (86 - stage) / 100 - 0.001, (14 + stage) / 100, 0.001]
      : [0, 0, (86 - stage) / 100, (14 + stage) / 100, 0];
}
export function weighted(weights: number[], rng: () => number) {
  const r = rng();
  let sum = 0;
  for (let i = 0; i < weights.length; i++) {
    sum += weights[i];
    if (r < sum) return i;
  }
  return weights.length - 1;
}
export function varianceWeights(stage?: number) {
  const t = stage === undefined ? 0 : (campaignNumber(stage) - 1) / 24;
  return [
    (20 - 10 * t) / 100,
    0.1,
    0.57,
    (10 + 8 * t) / 100,
    (3 + 2 * t) / 100,
  ];
}
export function rollVariance(rng: () => number, stage?: number) {
  const band = weighted(varianceWeights(stage), rng);
  return band === 0
    ? -10 + Math.floor(rng() * 10)
    : band === 1
      ? 0
      : band === 2
        ? 1 + Math.floor(rng() * 9)
        : band === 3
          ? 10 + Math.floor(rng() * 10)
          : 20;
}
export function makeWeapon(
  id: string,
  kind: Kind,
  rarity: number,
  variance: Variances,
  testData: boolean,
  acquired: number,
  effect: Weapon["effect"] = "none",
): NewWeapon {
  if (
    !Object.hasOwn(WEAPONS, kind) ||
    !Number.isInteger(rarity) ||
    rarity < 0 ||
    rarity > 4 ||
    !VARIANCE_KEYS.every(
      (k) =>
        Number.isInteger(variance[k]) &&
        variance[k] >= -10 &&
        variance[k] <= 20,
    )
  )
    throw new Error("武器の指定値が範囲外です");
  return {
    id,
    kind,
    rarity: rarity as Weapon["rarity"],
    power: 1.15 ** rarity * (1 + variance.power / 100),
    effect,
    format: 2,
    variance: { ...variance },
    testData,
    acquired,
  };
}
export function rollWeapon(
  id: string,
  stage: number,
  d: Difficulty,
  testData: boolean,
  acquired: number,
  rng: () => number,
  context: RewardContext = "party",
): NewWeapon {
  // Family first, weapon second: adding a family must not halve how often any
  // existing one is seen, only split that family's own share.
  const kind = rollRewardKind(rng, context);
  const rarity = weighted(rarityWeights(stage, d), rng);
  const variance = Object.fromEntries(
    VARIANCE_KEYS.map((k) => [k, rollVariance(rng, stage)]),
  ) as Variances;
  const effect =
    rarity && rng() < 0.6
      ? EFFECT_POOLS[kind][Math.floor(rng() * EFFECT_POOLS[kind].length)]
      : "none";
  return {
    ...makeWeapon(id, kind, rarity, variance, testData, acquired, effect),
    level: 1,
  };
}
export function newStats(w: NewWeapon) {
  const d = WEAPONS[w.kind],
    scale = 1.15 ** w.rarity;
  return applyWeaponGrowth(w, {
    ...d,
    damage: d.damage * scale * (1 + w.variance.power / 100),
    mag: MAGAZINES[w.kind][w.rarity],
    reload: d.reload / (scale * (1 + w.variance.reload / 100)),
    range: d.range * scale * (1 + w.variance.range / 100),
    interval: d.interval / (scale * (1 + w.variance.rate / 100)),
  });
}
export const varianceClass = (n: number) =>
  n < 0
    ? "low"
    : n === 0
      ? "base"
      : n <= 10
        ? "good"
        : n === 20
          ? "max"
          : "great";
export const varianceMark = (n: number) =>
  n < 0 ? "▼" : n === 0 ? "" : n <= 10 ? "▲" : n === 20 ? "★" : "▲\n▲";

/** Display only: legacy saves keep their combat values and original format. */
export function weaponStatVariance(w: StoredWeapon, key: Roll): number {
  if (w.format === 2) return key === "mag" ? 0 : w.variance[key];
  // Both formats use the current zero-variance baseline for the displayed grade.
  // Legacy rarity indices are offset by one (R starts at 0, rather than N).
  const tier = weaponTier(w),
    scale = 1.15 ** tier;
  const roll = w.rolls?.[key] ?? 1;
  const ratio =
    key === "power"
      ? w.power / scale
      : key === "mag"
        ? Math.max(1, Math.round(WEAPONS[w.kind].mag * roll)) /
          MAGAZINES[w.kind][tier]
        : key === "reload"
          ? 1 / (roll * scale)
          : roll / scale;
  const percent = (ratio - 1) * 100;
  // Remove arithmetic noise only, never round a nearby roll up to a star.
  const integer = Math.round(percent);
  return Math.abs(percent - integer) < 1e-9 ? integer : percent;
}
