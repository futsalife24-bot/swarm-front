import type { BuddyId } from "./buddy-progression";

/**
 * バディの能力段階（2026-12-02 試作4体ブリーフ）。定義側は段階だけを持ち、
 * 実数値は下の換算表から1か所で導出する。攻撃間隔・追従は全員共通で触らない。
 */
export type BuddyRank = "S" | "A" | "B" | "C" | "D";
export type BuddyAxis = "attack" | "move" | "range" | "effect";
export type BuddyRanks = Record<BuddyAxis, BuddyRank>;

export const BUDDY_RANK_POINTS: Record<BuddyRank, number> = {
  S: 5,
  A: 4,
  B: 3,
  C: 2,
  D: 1,
};
export const BUDDY_RANK_RULES = { total: 12, maxS: 1 } as const;

/** 換算表。B が現行の共通値（通常攻撃12・反応半径10・各スキルの現行値）。 */
export const BUDDY_RANK_TABLE = {
  /** 通常攻撃の威力（育成係数は従来どおり後から掛ける）。 */
  attackDamage: { S: 16, A: 14, B: 12, C: 10, D: 8 },
  /** 反応半径（通常攻撃の索敵範囲）の倍率。基礎は BUDDY_COMBAT.attackRange。 */
  reactionRange: { S: 1.3, A: 1.15, B: 1, C: 0.9, D: 0.75 },
  /** スキル基礎半径の倍率。 */
  skillRadius: { S: 1.25, A: 1.12, B: 1, C: 0.9, D: 0.8 },
  /** 効果基礎持続の倍率。 */
  effectDuration: { S: 1.3, A: 1.15, B: 1, C: 0.85, D: 0.7 },
} as const satisfies Record<string, Record<BuddyRank, number>>;

/** 配分。ヨスガ・トバリ・オリハは暫定。 */
export const BUDDY_RANKS: Record<BuddyId, BuddyRanks> = {
  tatara: { attack: "A", move: "C", range: "A", effect: "C" },
  yosuga: { attack: "C", move: "A", range: "C", effect: "A" },
  tobari: { attack: "C", move: "B", range: "A", effect: "B" },
  oriha: { attack: "B", move: "S", range: "C", effect: "C" },
  hitomi: { attack: "C", move: "A", range: "C", effect: "A" },
  shizuku: { attack: "D", move: "C", range: "A", effect: "S" },
  tsugiho: { attack: "S", move: "D", range: "B", effect: "B" },
};

/**
 * 武器連動の上乗せだけに掛ける個体係数【初期値】。素の1発には掛けない。
 * 届く距離（連動中の linkedReach）と素の威力の差をならし、10mで戦った時の
 * 「相棒の与ダメージ÷本人の与ダメージ」が全員2割前後にそろうよう模擬戦で決めた
 * （docs/BUDDY-LINK-REDESIGN-20261226.md）。届く距離や素の威力を変えたら測り直す。
 * 配分点（BUDDY_RANKS）とは別の欄なので、追加しても合計12点の規約に触れない。
 */
export const BUDDY_LINK_COEFFICIENTS: Record<BuddyId, number> = {
  tatara: 0.1,
  yosuga: 0.12,
  tobari: 0.16,
  oriha: 0.1,
  hitomi: 0.12,
  shizuku: 0.18,
  tsugiho: 0.1,
};
export const buddyLinkCoefficient = (id: BuddyId) =>
  BUDDY_LINK_COEFFICIENTS[id];

/** 合計12点・Sは1つまで・オールB禁止。違反理由を返し、適合なら null。 */
export function buddyRanksProblem(ranks: BuddyRanks): string | null {
  const values = Object.values(ranks);
  const total = values.reduce((sum, r) => sum + BUDDY_RANK_POINTS[r], 0);
  if (total !== BUDDY_RANK_RULES.total) return `合計${total}点（12点が必要）`;
  if (values.filter((r) => r === "S").length > BUDDY_RANK_RULES.maxS)
    return "Sが2つ以上";
  if (values.every((r) => r === "B")) return "オールB";
  return null;
}
// 読み込み時に検証する。配分を書き換えて規約を外れたら即座に気付けるようにする。
for (const [id, ranks] of Object.entries(BUDDY_RANKS)) {
  const problem = buddyRanksProblem(ranks);
  if (problem) throw Error(`バディ配分が規約外です: ${id} ${problem}`);
}

/**
 * スキルの段階伸び。段階3＝現行スキル1回分。
 * - power: 威力は段階に比例（段階1で1/3）。
 * - radius: 段階倍率 1.0/1.25/1.5 を段階3が基礎半径になるよう正規化。
 * - duration: 持続は段階に比例（効果量そのものは固定）。
 */
export const BUDDY_STAGE = {
  stageSeconds: 8,
  maxStage: 3,
  radiusScale: [0, 1, 1.25, 1.5],
} as const;
export const stagePower = (stage: number) =>
  clampStage(stage) / BUDDY_STAGE.maxStage;
export const stageRadius = (stage: number) =>
  BUDDY_STAGE.radiusScale[clampStage(stage)] /
  BUDDY_STAGE.radiusScale[BUDDY_STAGE.maxStage];
export const stageDuration = stagePower;
function clampStage(stage: number) {
  return Number.isFinite(stage)
    ? Math.max(0, Math.min(BUDDY_STAGE.maxStage, Math.floor(stage)))
    : 0;
}

export function buddyAttackDamage(id: BuddyId) {
  return BUDDY_RANK_TABLE.attackDamage[BUDDY_RANKS[id].attack];
}
export function buddyReactionRange(id: BuddyId, base: number) {
  return base * BUDDY_RANK_TABLE.reactionRange[BUDDY_RANKS[id].move];
}
/** 段階込みのスキル半径（m）。 */
export function buddySkillRadius(id: BuddyId, base: number, stage: number) {
  return (
    base *
    BUDDY_RANK_TABLE.skillRadius[BUDDY_RANKS[id].range] *
    stageRadius(stage)
  );
}
/** 効果軸だけを掛けた持続（段階は掛けない）。 */
export function buddyEffectDuration(id: BuddyId, base: number) {
  return base * BUDDY_RANK_TABLE.effectDuration[BUDDY_RANKS[id].effect];
}
