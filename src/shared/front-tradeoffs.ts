export const FRONT_MAX_TRADEOFFS = 2;
export const FRONT_TRADEOFF_INTRO =
  "弱点をひとつ引き受けて、得意な戦い方を強くする。";

export const FRONT_TRADEOFFS = {
  trident: {
    name: "三叉銃身",
    drawback: "連射間隔×2、1射撃で弾薬を最大3発消費",
    benefit: "正面と左右12°に発射",
    interval: 2,
    angle: Math.PI / 15,
    rounds: 3,
  },
  overload: {
    name: "過負荷出力",
    drawback: "連射間隔＋75%",
    benefit: "手動射撃の威力＋100%",
    interval: 1.75,
    damage: 2,
  },
  "piercing-spread": {
    name: "貫通散布",
    drawback: "拡散×6",
    benefit: "貫通対象＋3体",
    spread: 6,
    pierce: 3,
  },
  "ricochet-focus": {
    name: "反射偏重",
    drawback: "手動射撃の威力−20%",
    benefit: "同じ敵に3回命中すると威力64以上の跳弾（最大2跳）",
    damage: 0.8,
    ricochetDamage: 64,
    hops: 2,
  },
  "scatter-bore": {
    name: "散弾膛",
    drawback: "射程−40%、ショットガン型の距離減衰",
    benefit: "1射撃で5ペレット（各威力×0.55）",
    range: 0.6,
    pellets: 5,
    spread: 0.1,
    damage: 0.55,
  },
  "light-sprint": {
    name: "軽装疾走",
    drawback: "最大HP−25%",
    benefit: "移動速度＋25%",
    hp: 0.75,
    move: 1.25,
    excludes: "heavy-armor",
  },
  "fast-dodge": {
    name: "過速回避",
    drawback: "被ダメージ＋15%",
    benefit: "回避の待ち時間−40%",
    incoming: 1.15,
    dodge: 0.6,
    excludes: "parting-mine",
  },
  "heavy-armor": {
    name: "過積装甲",
    drawback: "移動速度−12%、回避の待ち時間＋25%",
    benefit: "最大HP＋40%",
    hp: 1.4,
    move: 0.88,
    dodge: 1.25,
    excludes: "light-sprint",
  },
  "blast-focus": {
    name: "爆圧偏重",
    drawback: "手動射撃の威力−20%",
    benefit: "爆発・地雷の威力＋50%、半径＋25%",
    damage: 0.8,
    blastDamage: 1.5,
    radius: 1.25,
    requires: "explosion",
  },
  "heavy-magazine": {
    name: "過積弾倉",
    drawback: "装填時間＋80%",
    benefit: "弾倉×2",
    reload: 1.8,
    magazine: 2,
  },
  "ammo-priority": {
    name: "弾薬優先",
    drawback: "手動射撃の威力−15%",
    benefit: "敵を倒すと弾薬が2発戻る",
    damage: 0.85,
    refund: 2,
  },
  "unlock-priority": {
    name: "開錠優先",
    drawback: "次の強化に必要な経験値＋20%",
    benefit: "宝箱で最大2段階強化",
    threshold: 1.2,
    treasureLevels: 2,
  },
  "long-aim": {
    name: "遠距離照準",
    drawback: "20m未満への射撃威力−35%",
    benefit: "35m以上への射撃威力＋50%",
    near: 20,
    far: 35,
    nearDamage: 0.65,
    farDamage: 1.5,
  },
  "wide-blast": {
    name: "広域爆破",
    drawback: "爆発の威力−30%",
    benefit: "爆発の半径＋40%",
    blastDamage: 0.7,
    radius: 1.4,
    requires: "explosion",
  },
  "fixed-stance": {
    name: "射撃姿勢固定",
    drawback: "射撃後0.5秒は移動速度−30%",
    benefit: "1秒間撃たずにいると移動速度＋30%",
    slowTime: 0.5,
    fastTime: 1,
    slow: 0.7,
    fast: 1.3,
  },
  "frontal-armor": {
    name: "正面装甲",
    drawback: "横・後ろからの被ダメージ＋25%",
    benefit: "正面90°からの被ダメージ−40%",
    angle: Math.PI / 4,
    front: 0.6,
    rear: 1.25,
  },
  "parting-mine": {
    name: "置き土産",
    drawback: "回避の待ち時間＋30%",
    benefit: "残像地雷の威力＋80%、半径＋30%",
    dodge: 1.3,
    blastDamage: 1.8,
    radius: 1.3,
    requires: "mine",
    excludes: "fast-dodge",
  },
  "close-collection": {
    name: "近接回収",
    drawback: "経験値の回収距離−50%",
    benefit: "自分で拾った経験値＋35%",
    radius: 0.5,
    xpPercent: 135,
  },
} as const;

export type FrontTradeoffId = keyof typeof FRONT_TRADEOFFS;
export const FRONT_TRADEOFF_IDS = Object.keys(
  FRONT_TRADEOFFS,
) as FrontTradeoffId[];

export function hasFrontTradeoff(
  cards: readonly FrontTradeoffId[] | undefined,
  id: FrontTradeoffId,
): boolean {
  return cards?.includes(id) ?? false;
}

/** Apply the selected numeric effects after the ordinary stat calculation. */
export function frontTradeoffMultiplier(
  cards: readonly FrontTradeoffId[] | undefined,
  stat:
    | "interval"
    | "damage"
    | "hp"
    | "move"
    | "dodge"
    | "incoming"
    | "reload"
    | "magazine",
): number {
  let factor = 1;
  for (const id of cards ?? []) {
    const card: Partial<Record<typeof stat, number>> = FRONT_TRADEOFFS[
      id
    ] as Partial<Record<typeof stat, number>>;
    factor *= card[stat] ?? 1;
  }
  return factor;
}

export function frontStanceSpeed(elapsed: number) {
  const rule = FRONT_TRADEOFFS["fixed-stance"];
  return elapsed < rule.slowTime
    ? rule.slow
    : elapsed >= rule.fastTime
      ? rule.fast
      : 1;
}

export function frontLongAimDamage(distance: number) {
  const rule = FRONT_TRADEOFFS["long-aim"];
  return distance < rule.near
    ? rule.nearDamage
    : distance >= rule.far
      ? rule.farDamage
      : 1;
}

export function frontDirectionalArmor(
  yaw: number,
  source?: { x: number; z: number },
) {
  if (!source) return 1;
  const length = Math.hypot(source.x, source.z);
  if (length < 1e-8) return 1;
  const rule = FRONT_TRADEOFFS["frontal-armor"];
  const dot = (Math.sin(yaw) * source.x - Math.cos(yaw) * source.z) / length;
  return dot >= Math.cos(rule.angle) - 1e-12 ? rule.front : rule.rear;
}

export function frontTradeoffWalkSpeed(
  cards: readonly FrontTradeoffId[] | undefined,
  elapsed: number,
) {
  return (
    frontTradeoffMultiplier(cards, "move") *
    (hasFrontTradeoff(cards, "fixed-stance") ? frontStanceSpeed(elapsed) : 1)
  );
}
