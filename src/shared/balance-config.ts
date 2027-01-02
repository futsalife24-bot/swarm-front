/**
 * 全体バランス設計（2026-12-23）の調整値。すべて【初期値】で、直す時はここだけを変える。
 * 他モジュールを読み込まない（どこから読んでも循環しない）。
 */

/** 相棒火力の武器連動。敵体力倍率とギア片配布から独立して切り替える。 */
export const BUDDY_LINK_ENABLED: boolean = false;

/** 相棒火力の武器連動の調整値。 */
export const BUDDY_LINK = {
  /** 武器レア度1段ごとの係数（N 1.00 / R 1.32 / SR 1.75 / SSR 2.31 / LR 3.06）。 */
  tierFactor: 1.3225,
  /** 武器Lvが1上がるごとの加算（Lv1で0）。 */
  levelRate: 0.06,
  /** 火力改造1段ごとの加算。 */
  damageModRate: 0.05,
  highWeight: 0.7,
  lowWeight: 0.3,
  min: 1,
  max: 14,
  /** 満額の1発 = 素の1発 × fullMultiplier × 連動。 */
  fullMultiplier: 3,
  /**
   * 上乗せ枠の基準となる毎秒ダメージ。現行の基礎値から、
   * 通常攻撃 12 ÷ 1.2秒 = 10 と、爆発 60 ÷ 段階3まで24秒 = 2.5 の合計。
   */
  baseDps: 12.5,
  /** 枠の上限（満額の上乗せの秒数）。 */
  capSeconds: 10,
  /** 最後の有効打からこの秒数を超えたら枠は0。 */
  expireSeconds: 10,
  /** 持ち主が実際に減らした敵体力1あたりに増える枠。 */
  gainPerDamage: 1,
  /** 味方の最大体力のこの割合を回復するごとに、満額の上乗せ medicSeconds 秒分。 */
  medicHealFraction: 0.05,
  medicSeconds: 1,
  /** 回復由来で減らせる敵体力（全参加者合計）÷ 出撃時の敵体力合計。 */
  medicCapFraction: 0.25,
} as const;

/**
 * 敵体力倍率。表だけを用意し、本番では使わない。
 * 有効化は本人判断のため ENEMY_HP_SCALING_ENABLED を false のままにする。
 */
export const ENEMY_HP_SCALING_ENABLED: boolean = false;
/** from = その倍率が始まる面番号。3-A・15-A は枝分かれ元の面番号で引く。 */
export const ENEMY_HP_SCALING = [
  { from: 1, multiplier: 1 },
  { from: 6, multiplier: 1.05 },
  { from: 11, multiplier: 1.1 },
  { from: 18, multiplier: 1.15 },
] as const;

/** ギア片の付与・交換・支出。配布開始は本人判断のため false のままにする。 */
export const GEAR_PIECES_ENABLED: boolean = false;
/** 仮称。正式名は本人判断。 */
export const GEAR_PIECE_NAME = "ギア片";
export const GEAR_RULES = {
  /** 進撃勝利1回の付与量。ソロ・協力、面・難度によらず同じ。 */
  winPieces: 18,
  maxLevel: 6,
  /** Lv0〜6 までの累計費用。 */
  cumulativeCost: [0, 30, 80, 150, 250, 380, 540],
} as const;

/** 出撃セットの完成条件。 */
export const SORTIE_SET_RULES = {
  /** 記録に残す判定規則の版。 */
  rule: 1,
  buddyLevel: 40,
  buddyBreakthrough: 3,
  gearLevel: 6,
  masteryLevel: 5,
  /** weaponTier の値（3 = SSR、4 = LR）。 */
  weaponTier: 3,
  weaponLevel: 40,
} as const;
