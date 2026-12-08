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
    /** 破片の数（低画質 / 通常）。通常は 4〜5 を撃破ごとに交互に使う。 */
    debrisLow: 3,
    debrisHigh: [4, 5] as readonly number[],
    /** 破片1個の大きさ = 敵の描画半径 × debrisScale（上限 debrisMax）。 */
    debrisScale: 0.22,
    debrisMax: 0.8,
    debrisDuration: 0.5,
    /** 破片の初速（m/s）。水平は半径比、上向きは固定。 */
    debrisSpeed: 2.6,
    debrisLift: 3.2,
    /** 破片にかける重力（m/s²）。 */
    debrisGravity: 9,
    /** 破片の色（灰色の画素絵に掛ける）。橙寄りにして命中の白い火花と区別する。 */
    debrisColor: 0xffb46a,
    /** 同時に表示する撃破演出（impact 単位）の上限。攻撃予告を埋めないための上限。 */
    maxConcurrent: 10,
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
    if (d < bestDistance && d <= 1 + drawnRadius(e)) {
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
      detail < 0.9
        ? v.debrisLow
        : v.debrisHigh[Math.abs(id) % v.debrisHigh.length],
    debrisSize: Math.min(v.debrisMax, r * v.debrisScale),
  };
}
