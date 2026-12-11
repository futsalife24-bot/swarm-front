import { ENEMIES } from "../shared/defs";
import { enemySize } from "../shared/enemy-size";
import type { Enemy, World } from "../shared/game";

/**
 * D-9 第1弾「撃破の瞬間」の調整値。表示と音だけに使い、戦闘・報酬・通信には触れない。
 * 数値は仮置き。本人の耳と目で決め直すときはここだけを変える。
 */
export const KILL_FEEL = {
  audio: {
    /** 距離減衰の基準距離（m）。1 / (1 + (d / falloff)^2)。 */
    falloff: 13,
    /** 自分の命中音・撃破音だけに付ける距離減衰の下限（倍率）。他人の分には付けない。 */
    selfFloor: 0.5,
    /** 同時撃破で鳴らす kill.wav の数。[n体以上, 音数] を上から順に照合する。 */
    voicesByKills: [
      [4, 3],
      [2, 2],
      [1, 1],
    ] as readonly (readonly [number, number])[],
    /** 通常時の音数上限。重ねて濁るなら 2 に下げる。 */
    maxVoices: 3,
    /** 生存戦の音数上限。撃破数が多い分、上限を下げられる。 */
    survivalMaxVoices: 2,
    /** 重ねる2音目以降の発音遅れ（秒）。同位相で1音に潰れないよう少しずらす。 */
    voiceStagger: 0.035,
    /** 重ねる音の音量倍率（2音目以降）。 */
    extraVoiceGain: 0.8,
    /**
     * 自分の撃破を1回分として数える時間（秒）。この間に届いた自分の撃破を合算して音数を決める。
     * 更新が分かれて届いても、合計の音数は voicesByKills と上限を超えない。効果音の合流（45ms）と同じ長さ。
     */
    mergeWindow: 0.045,
    /**
     * 同時に持つ自分の撃破音の上限。共通の32音の枠とは別に数える。
     * kill.wav は約0.4秒。毎秒30体を倒し続けても重なるのは13音ほどなので届かない。
     * 届いたときは、鳴り始めている一番古い自分の撃破音を止める（鳴る前の音は止めない）。
     */
    ownVoicePool: 16,
  },
  visual: {
    /**
     * 撃破の impact 一枚の大きさ（板の半幅）= 敵の描画半径 × impactScale。
     * PixelFX の impact 画像は枠の約半分しか絵が無いので、見かけの閃光が敵の約1.5倍に
     * なるよう 1.5 / 0.5 = 3 とする（実画面の比較で確認）。命中の impact は固定 0.9。
     */
    impactScale: 3,
    /** impact の大きさの上限（板の半幅 m）。大型で画面を覆わないため。 */
    impactMax: 6,
    impactDuration: 0.28,
    /** 敵を特定できない撃破に使う描画半径（CRAWLER 標準 1.25 × 1.5 相当）。 */
    fallbackRadius: 1.875,
    /** blast を小さく重ねる大型の種類。 */
    largeKinds: ["harrow", "boss"] as readonly Enemy["kind"][],
    /** 大型の blast の大きさ = 敵の描画半径 × blastScale（上限 blastMax）。ロケット爆風は半径6.5×0.9。 */
    blastScale: 0.55,
    blastMax: 4,
    blastDuration: 0.5,
    /** 敵を探す範囲の余裕（m）。撃破位置から「描画半径 + この値」以内の個体だけを採用する。 */
    targetSlack: 1,
    /** これ未満の画質倍率を低画質として破片を減らす。爆発の煙と Renderer の予算切り替え（0.9）と同じ境目。 */
    lowDetail: 0.9,
    /** 破片の数（低画質 / 通常）。通常は 4〜5 を撃破ごとに交互に使う。 */
    debrisLow: 3,
    debrisHigh: [4, 5] as readonly number[],
    /** 破片1個の大きさ = 敵の描画半径 × debrisScale（上限 debrisMax）。 */
    debrisScale: 0.22,
    debrisMax: 0.8,
    debrisDuration: 0.5,
    /** 破片の初速（m/s）。水平 debrisSpeed、上向き debrisLift に、下のばらつき倍率を掛ける。 */
    debrisSpeed: 2.6,
    debrisLift: 3.2,
    /** 水平の速さのばらつき。倍率 = base + step × (0〜steps-1)。既定は 0.75〜1.23 倍。 */
    debrisSpeedSpread: { base: 0.75, step: 0.12, steps: 5 },
    /** 上向きの速さのばらつき。倍率 = base + step × (0〜steps-1)。既定は 0.7〜1.0 倍。 */
    debrisLiftSpread: { base: 0.7, step: 0.15, steps: 3 },
    /** 撃破ごとに破片の飛ぶ向きをずらす角度（ラジアン、撃破イベント番号に掛ける）。 */
    debrisTwist: 0.7,
    /** 破片にかける重力（m/s²）。 */
    debrisGravity: 9,
    /** 破片の色（灰色の画素絵に掛ける）。橙寄りにして命中の白い火花と区別する。 */
    debrisColor: 0xffb46a,
    /**
     * 同時に表示する撃破の閃光（impact）の枚数の上限。攻撃予告を埋めないための上限。
     * 数えるのは閃光だけ。破片と大型の blast は閃光より長く残るので、閃光が消えた後の撃破の分と重なる
     * （既定値では破片は最大2回分＝100個。全体はエフェクト予算の非優先枠で止まる）。
     */
    maxImpacts: 10,
  },
} as const;

/** 1つの音の距離減衰。自分の命中・撃破だけ下限を付ける。 */
export function combatCueGain(
  type: string,
  distance: number,
  mine: boolean,
  impact: boolean,
) {
  const { falloff, selfFloor } = KILL_FEEL.audio;
  const fall = 1 / (1 + (distance / falloff) ** 2);
  if (!mine) return fall;
  if (impact || type === "kill") return Math.max(selfFloor, fall);
  if (type === "burst" || type === "rocketBurst") return fall;
  return 1;
}

/** 生存戦（新規）は撃破数が多いので音数上限を下げる。 */
export function killVoiceCap(w: Pick<World, "front"> | null | undefined) {
  return w?.front?.survivalBuildVersion !== undefined
    ? KILL_FEEL.audio.survivalMaxVoices
    : KILL_FEEL.audio.maxVoices;
}

/** 同時撃破数から鳴らす kill.wav の数。 */
export function killVoiceCount(kills: number, cap: number) {
  if (kills <= 0 || cap <= 0) return 0;
  const row = KILL_FEEL.audio.voicesByKills.find(([min]) => kills >= min);
  return Math.min(cap, row?.[1] ?? 1);
}

/** 描画上の半径（個体差・種類別の拡大を含む）。 */
export function drawnRadius(enemy: { kind: Enemy["kind"]; size?: number }) {
  return ENEMIES[enemy.kind].radius * enemySize(enemy);
}

/**
 * 撃破イベントは敵を持たないので、直前フレームの敵一覧から撃破位置に最も近い個体を探す。
 * 見つからなければ直前の命中の種類（標準の大きさ）、それも無ければ undefined。
 */
export interface KillTarget {
  radius: number;
  kind?: Enemy["kind"];
}
export function killTarget(
  previous: readonly Pick<Enemy, "kind" | "size" | "x" | "z">[] | undefined,
  at: { x: number; z: number },
  hitKind?: Enemy["kind"],
): KillTarget | undefined {
  let best: (typeof previous & {})[number] | undefined;
  let bestDistance = Infinity;
  for (const e of previous ?? []) {
    if (hitKind && e.kind !== hitKind) continue;
    const d = Math.hypot(e.x - at.x, e.z - at.z);
    if (
      d < bestDistance &&
      d <= KILL_FEEL.visual.targetSlack + drawnRadius(e)
    ) {
      best = e;
      bestDistance = d;
    }
  }
  if (best) return { radius: drawnRadius(best), kind: best.kind };
  return hitKind
    ? { radius: drawnRadius({ kind: hitKind }), kind: hitKind }
    : undefined;
}

/** 撃破演出の大きさ。敵が分からなければ小型敵として扱う。 */
export function killBurstShape(
  target: KillTarget | undefined,
  id: number,
  detail: number,
) {
  const v = KILL_FEEL.visual;
  const r = target && target.radius > 0 ? target.radius : v.fallbackRadius;
  const large = !!target?.kind && v.largeKinds.includes(target.kind);
  return {
    radius: r,
    large,
    impactSize: Math.min(v.impactMax, r * v.impactScale),
    blastSize: large ? Math.min(v.blastMax, r * v.blastScale) : 0,
    debris:
      detail < v.lowDetail
        ? v.debrisLow
        : v.debrisHigh[Math.abs(id) % v.debrisHigh.length],
    debrisSize: Math.min(v.debrisMax, r * v.debrisScale),
  };
}

/**
 * 破片 index 番目（全 count 個）の初速。撃破イベント番号から決まり、乱数は使わない。
 * 水平は等間隔の向きに撃破ごとのずれを足し、速さは KILL_FEEL のばらつき倍率の範囲に収める。
 */
export function killDebrisVelocity(id: number, index: number, count: number) {
  const v = KILL_FEEL.visual;
  const angle = id * v.debrisTwist + (index * Math.PI * 2) / Math.max(1, count);
  const pick = (
    spread: { base: number; step: number; steps: number },
    n: number,
  ) => spread.base + (Math.abs(n) % spread.steps) * spread.step;
  // 37 は隣り合う破片の速さを散らすための掛け数（調整値ではない）。
  const speed = v.debrisSpeed * pick(v.debrisSpeedSpread, index * 37 + id);
  return {
    x: Math.cos(angle) * speed,
    y: v.debrisLift * pick(v.debrisLiftSpread, index),
    z: Math.sin(angle) * speed,
  };
}
