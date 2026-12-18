import {
  event,
  eye,
  hurtEnemy,
  visible,
  type Player,
  type World,
} from "./game";
import { mapFor } from "./stages";
import { maxHp } from "./solo-progression";
import { buddyGrowthFactor, type BuddyId } from "./buddy-progression";
import { isBuddyId } from "./buddy-progression";
import {
  BUDDY_STAGE,
  buddyAttackDamage,
  buddyEffectDuration,
  buddyReactionRange,
  buddySkillRadius,
  stageDuration,
  stagePower,
} from "./buddy-roster";
import { BUDDY_BODY_RADIUS } from "./buddy-follow";
import {
  BUDDY_RELOCATE,
  buddyLocomotion,
  buddyOffscreen,
  buddyUsesGroundMovement,
  stepBuddyGround,
  stopBuddyGround,
  type BuddyGroundState,
  type BuddyRelocateReason,
} from "./buddy-locomotion";

export interface BuddyEquipment {
  id: BuddyId;
  level: number;
}
/** 所持の証明ではなく既存のローカル装備送信と同じ信頼境界での型/範囲検証。 */
export function validBuddyEquipment(value: unknown): value is BuddyEquipment {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<BuddyEquipment>;
  return (
    isBuddyId(v.id) &&
    Number.isSafeInteger(v.level) &&
    v.level! >= 1 &&
    v.level! <= 40
  );
}

/**
 * 育成は攻撃威力だけに反映。回復量・軽減率・移動倍率は初期承認値を維持。
 * 2026-12-02 試作4体: 長押しチャージ＋CDを廃止し、自動チャージ（1段階8秒・3段階）
 * の段階解放へ置き換えた。各値は「段階3＝現行1回分」の基礎値。
 */
export const BUDDY_COMBAT = {
  stageSeconds: BUDDY_STAGE.stageSeconds,
  maxStage: BUDDY_STAGE.maxStage,
  castDuration: {
    tatara: 0.65,
    yosuga: 0.35,
    tobari: 0.35,
    oriha: 0.35,
    hitomi: 0.35,
    shizuku: 0.35,
    /** 巨大化してから叩き潰すまで。描画側はこの間に段階倍率まで大きくなる。 */
    tsugiho: 0.8,
  },
  recoveryDuration: 0.2,
  /** 通常攻撃の基礎（B換算）。個体値は buddy-roster の換算表から。 */
  attackDamage: 12,
  attackInterval: 1.2,
  attackRange: 10,
  blastDamage: 60,
  blastRadius: 4,
  supportRadius: 5,
  supportDuration: 6,
  healDuration: 5,
  healFraction: 0.25,
  guardReduction: 0.3,
  moveMultiplier: 1.2,
  evadeCooldownMultiplier: 0.8,
  weakRadius: 5,
  weakDuration: 6,
  weakMultiplier: 1.15,
  slowRadius: 4.5,
  slowDuration: 4,
  slowDurationCap: 8,
  slowFactor: 0.5,
  slowDamage: 12,
  /** ツギホの叩き潰し。60（タタラと同じ基礎）を攻撃S（16/12）で換算した段階3の威力。 */
  smashDamage: 80,
  smashRadius: 4,
  /** 叩き潰し後も巨大化したまま、その場で敵の狙いを持ち主へ引きつける基礎持続（効果軸B）。 */
  tauntDuration: 4,
  /** 引きつけが届く範囲（ツギホからの水平距離、段階で伸ばさない）。 */
  tauntRadius: 12,
  /** 見た目の巨大化倍率（段階1〜3）。本人の確定仕様。 */
  giantScale: [1, 1.6, 1.8, 2.0],
  /** 封じが解けた後、再封じを受け付けない猶予。 */
  sealGrace: 3,
  /**
   * 接地移動の個体のスキル接近（決定4、2026-12-05 試作）。射程 = 段階込みのスキル半径
   * × reachFraction（着弾までの0.35秒で敵が動いても範囲に収まる余裕）。
   * 接近が approachTimeout 秒を超える／引っかかった時は、その場で発動する（不発にしない）。
   */
  approachReachFraction: 0.75,
  approachTimeout: 10,
} as const;

/**
 * スキルの種類と、段階で伸びる量。将来のバディ追加はここへ1行足す。
 * blast: 威力と半径／heal: 回復総量（持続は効果軸）／support・debuff: 半径と持続。
 */
export type BuddySkillKind =
  "blast" | "heal" | "guard" | "boost" | "weak" | "slow" | "smash";
export const BUDDY_SKILL_KIND: Record<BuddyId, BuddySkillKind> = {
  tatara: "blast",
  yosuga: "heal",
  tobari: "guard",
  oriha: "boost",
  hitomi: "weak",
  shizuku: "slow",
  /** 範囲攻撃（blast系）＋巨大化中の引きつけ。 */
  tsugiho: "smash",
};
/** 段階3での半径と持続（効果軸・範囲軸の換算込み）。表示と効果適用で共用。 */
export function buddySkillNumbers(id: BuddyId, stage: number) {
  const c = BUDDY_COMBAT;
  const kind = BUDDY_SKILL_KIND[id];
  const baseRadius =
    kind === "blast"
      ? c.blastRadius
      : kind === "smash"
        ? c.smashRadius
        : kind === "weak"
          ? c.weakRadius
          : kind === "slow"
            ? c.slowRadius
            : kind === "heal"
              ? 0
              : c.supportRadius;
  const baseDuration =
    kind === "heal"
      ? c.healDuration
      : kind === "weak"
        ? c.weakDuration
        : kind === "slow"
          ? c.slowDuration
          : kind === "smash"
            ? c.tauntDuration
            : kind === "blast"
              ? 0
              : c.supportDuration;
  const effect = buddyEffectDuration(id, baseDuration);
  const duration =
    kind === "heal"
      ? effect
      : kind === "slow"
        ? Math.min(c.slowDurationCap, effect * stageDuration(stage))
        : effect * stageDuration(stage);
  const s = Number.isFinite(stage)
    ? Math.max(0, Math.min(c.maxStage, Math.floor(stage)))
    : 0;
  return {
    kind,
    radius: buddySkillRadius(id, baseRadius, stage),
    duration,
    power: stagePower(stage),
    /** 見た目の巨大化倍率。smash 以外は常に1。 */
    scale: kind === "smash" ? c.giantScale[s] : 1,
  };
}

export interface BuddyPosition {
  x: number;
  y: number;
  z: number;
}
export interface BuddyCombatEntry extends BuddyPosition, BuddyGroundState {
  buddyId: BuddyId;
  level: number;
  attackReadyAt: number;
  skillHeld: boolean;
  /** 現在のチャージ周回の開始（world time）。未設定（欠損・非有限）は次の戦闘tickで開始。 */
  chargeCycleStartedAt?: number;
  skillStartedAt?: number;
  skillImpactAt?: number;
  /** 発動時に解放した段階（1〜3）。 */
  skillStage?: number;
  skillPending?: boolean;
  skillOrigin?: BuddyPosition;
  /** 封じの期限と、復帰後に再封じを受け付けない猶予の期限。 */
  sealedUntil?: number;
  sealGraceUntil?: number;
  /**
   * ツギホの巨大化の終わり（world time）。発動時に displayUntil と同じ値で決め、
   * skillStartedAt〜giantUntil の間は描画で拡大し、その場に留まる。
   */
  giantUntil?: number;
  /** 引きつけの期限。叩き潰しの着弾で始まり giantUntil で終わる。 */
  tauntUntil?: number;
  /**
   * 接地移動の個体だけ: スキル発動を受け付け、最寄りの敵へ歩いて近づいている。
   * 段階は受付時に skillStage へ確定・消費済み。射程に入った tick で発動する。
   */
  skillApproach?: boolean;
  skillApproachSince?: number;
  /** 接地移動の個体だけ: 前tickの持ち主の位置（持ち主の瞬間移動の検出）。 */
  ownerX?: number;
  ownerZ?: number;
  /** 接地移動の個体だけ: 最後に寄せ直した時刻と理由（検証・表示補間の切り替え用）。 */
  relocatedAt?: number;
  relocateReason?: BuddyRelocateReason;
  displayUntil: number;
  lastAttackAt: number;
  lastSkillAt: number;
  healUntil: number;
  healRate: number;
  visible: boolean;
}
export interface BuddyBattleState {
  run: string;
  entries: Record<string, BuddyCombatEntry>;
  buffs: Record<string, { guardUntil: number; boostUntil: number }>;
}
export function createBuddyBattleState(w: World): BuddyBattleState {
  return { run: w.run, entries: {}, buffs: {} };
}
export function buddyMode(w: World) {
  return !w.front && !w.rebuild && !w.defense && !w.training;
}
export function equipBattleBuddy(
  state: BuddyBattleState,
  owner: Player,
  buddyId: BuddyId,
  level = 1,
) {
  // 出撃準備でだけ呼ぶ。再接続では既存stateを保持してチャージをリセットしない。
  state.entries[owner.id] = {
    buddyId,
    level,
    x: owner.x,
    y: owner.y ?? 0,
    z: owner.z,
    attackReadyAt: 0,
    skillHeld: false,
    skillStartedAt: -1,
    skillImpactAt: -1,
    skillStage: 0,
    skillPending: false,
    sealedUntil: 0,
    sealGraceUntil: 0,
    displayUntil: 0,
    lastAttackAt: -1,
    lastSkillAt: -1,
    healUntil: 0,
    healRate: 0,
    visible: true,
  };
}

/** 両側共通の段階計算。progress は次の段階までの進み（MAXでは1）。 */
export function buddyChargeState(
  entry: Pick<BuddyCombatEntry, "chargeCycleStartedAt"> | undefined,
  time: number,
) {
  const start = entry?.chargeCycleStartedAt;
  if (!Number.isFinite(start) || !Number.isFinite(time))
    return { stage: 0, progress: 0 };
  const elapsed = Math.max(0, time - start!) / BUDDY_COMBAT.stageSeconds;
  const stage = Math.min(BUDDY_COMBAT.maxStage, Math.floor(elapsed));
  return {
    stage,
    progress: stage >= BUDDY_COMBAT.maxStage ? 1 : elapsed - stage,
  };
}
export function buddySealed(
  entry: Pick<BuddyCombatEntry, "sealedUntil"> | undefined,
  time: number,
) {
  return !!entry && time < (entry.sealedUntil ?? 0);
}
/**
 * 封じの受け口（発動側のANOMALY技は未実装）。封じ中は通常攻撃もスキル発動も
 * できないが、チャージは止めない。封じ中・復帰後の猶予中は受け付けない。
 */
export function sealBuddy(
  state: BuddyBattleState,
  ownerId: string,
  seconds: number,
  now: number,
) {
  const b = state.entries[ownerId];
  if (
    !b ||
    !Number.isFinite(seconds) ||
    seconds <= 0 ||
    !Number.isFinite(now) ||
    now < (b.sealedUntil ?? 0) ||
    now < (b.sealGraceUntil ?? 0)
  )
    return false;
  b.sealedUntil = now + seconds;
  b.sealGraceUntil = b.sealedUntil + BUDDY_COMBAT.sealGrace;
  return true;
}

const active = (w: World, state: BuddyBattleState) =>
  state.run === w.run && buddyMode(w) && w.phase === "battle";
const alive = (p: Player) => p.connected && p.hp > 0;
const distance = (a: BuddyPosition, b: BuddyPosition) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const feet = (p: Player): BuddyPosition => ({ x: p.x, y: p.y ?? 0, z: p.z });

/** callbackは権威側の追従位置。nullは壁/足場で表示できないため攻撃不可。 */
export function tickBuddyCombat(
  w: World,
  state: BuddyBattleState,
  /** buddyCharge は旧クライアント互換で受け取るだけ（自動チャージでは無視）。 */
  inputs: Record<string, { buddySkill?: boolean; buddyCharge?: boolean }>,
  dt: number,
  resolvePosition?: (p: Player, b: BuddyCombatEntry) => BuddyPosition | null,
) {
  if (!active(w, state)) return;
  const delta = Number.isFinite(dt) ? Math.min(0.1, Math.max(0, dt)) : 0;
  if (!delta) return;
  for (const id of Object.keys(state.entries)) {
    const b = state.entries[id],
      p = w.players.find((player) => player.id === id);
    if (!p) {
      delete state.entries[id];
      delete state.buffs[id];
      continue;
    }
    // 戦闘中は未使用の間ずっと溜まる。開始前の装備・旧snapshotはここで周回を始める。
    if (!Number.isFinite(b.chargeCycleStartedAt))
      b.chargeCycleStartedAt = w.time - delta;
    if (!alive(p)) {
      b.visible = false;
      b.healUntil = 0;
      b.healRate = 0;
      // 切断中の要求を再接続時の押下として使わない。
      b.skillHeld = inputs[id]?.buddySkill === true;
      b.skillPending = false;
      b.skillStartedAt = -1;
      b.skillImpactAt = -1;
      b.giantUntil = 0;
      b.tauntUntil = 0;
      // 接地移動: 接近中のスキルは消費済みのまま取り消す（ダウン時の発動待ちと同じ扱い）。
      if (b.skillApproach) b.skillApproach = false;
      if (buddyUsesGroundMovement(b.buddyId)) stopBuddyGround(b);
      delete state.buffs[id];
      continue;
    }
    // Cast stays at the release point instead of sliding after its owner.
    // 巨大化中のツギホも叩き潰した地点に留まる（引きつけの目印）。
    const casting =
      ((b.skillStartedAt ?? -1) >= 0 &&
        w.time <= (b.skillImpactAt ?? -1) + BUDDY_COMBAT.recoveryDuration) ||
      w.time < (b.giantUntil ?? 0);
    if (buddyUsesGroundMovement(b.buddyId))
      tickGroundBuddy(w, b, p, delta, casting, resolvePosition);
    else {
      // 従来（直接代入）。接地移動を有効化していない個体はここを一切変えない。
      const position = casting
        ? { x: b.x, y: b.y, z: b.z }
        : resolvePosition
          ? resolvePosition(p, b)
          : feet(p);
      b.visible = position !== null;
      if (position) Object.assign(b, position);
    }
    const healTime = Math.max(
      0,
      Math.min(w.time, b.healUntil) - (w.time - delta),
    );
    if (healTime > 0 && b.healRate > 0)
      p.hp = Math.min(maxHp(w), p.hp + b.healRate * healTime);
    // 押した瞬間の1回だけ。押しっぱなしで再発動しない。
    const pressed = inputs[id]?.buddySkill === true;
    if (pressed && !b.skillHeld) activateBuddySkill(w, state, id);
    b.skillHeld = pressed;
    if (b.skillPending && w.time + 1e-8 >= (b.skillImpactAt ?? Infinity)) {
      b.skillPending = false;
      applyBuddySkill(w, state, id);
    }
    if (
      !b.visible ||
      b.skillPending ||
      buddySealed(b, w.time) ||
      w.time < b.attackReadyAt
    )
      continue;
    const origin = { x: b.x, y: b.y, z: b.z };
    const range = buddyReactionRange(b.buddyId, BUDDY_COMBAT.attackRange);
    const target = w.enemies
      .filter((e) => e.hp > 0)
      .filter((e) => distance(origin, { x: e.x, y: eye(e), z: e.z }) <= range)
      .filter((e) =>
        visible(origin, { x: e.x, y: eye(e) - 1.2, z: e.z }, mapFor(w).blocks),
      )
      .sort(
        (a, c) => distance(origin, a) - distance(origin, c) || a.id - c.id,
      )[0];
    if (!target) continue;
    b.attackReadyAt = w.time + BUDDY_COMBAT.attackInterval;
    b.lastAttackAt = w.time;
    b.displayUntil = Math.max(b.displayUntil, w.time + 0.3);
    event(w, {
      type: "shot",
      buddyEffect: "attack",
      silent: true,
      owner: id,
      x: b.x,
      y: b.y + 0.5,
      z: b.z,
      tx: target.x,
      ty: eye(target),
      tz: target.z,
    });
    hurtEnemy(
      w,
      target,
      buddyAttackDamage(b.buddyId) * buddyGrowthFactor(b.level),
      id,
    );
  }
  for (const id of Object.keys(state.buffs)) {
    const buff = state.buffs[id];
    if (
      !w.players.some((p) => p.id === id && alive(p)) ||
      (buff.guardUntil <= w.time && buff.boostUntil <= w.time)
    )
      delete state.buffs[id];
  }
}

/** 寄せ直し（安全弁）。発動条件は buddy-locomotion の BUDDY_RELOCATE を参照。 */
function relocateBuddy(
  w: World,
  b: BuddyCombatEntry,
  to: BuddyPosition,
  reason: BuddyRelocateReason,
) {
  b.x = to.x;
  b.y = to.y;
  b.z = to.z;
  stopBuddyGround(b);
  b.relocatedAt = w.time;
  b.relocateReason = reason;
}
/** 敵へ作用し、効果の中心がバディ位置の技（接近の対象）。 */
function approachesForSkill(b: BuddyCombatEntry) {
  const kind = BUDDY_SKILL_KIND[b.buddyId];
  return (
    buddyUsesGroundMovement(b.buddyId) &&
    (kind === "blast" || kind === "weak" || kind === "slow")
  );
}
/** スキルの射程（段階込みのスキル半径 × approachReachFraction）。 */
export function buddySkillReach(id: BuddyId, stage: number) {
  return (
    buddySkillNumbers(id, stage).radius * BUDDY_COMBAT.approachReachFraction
  );
}
/** 接近の対象: 生存している敵のうち水平距離が最も近いもの（同距離はid順）。 */
function nearestEnemy(w: World, from: BuddyPosition) {
  let best: { e: World["enemies"][number]; d: number } | undefined;
  for (const e of w.enemies) {
    if (e.hp <= 0) continue;
    const d = Math.hypot(e.x - from.x, e.z - from.z);
    if (!best || d < best.d || (d === best.d && e.id < best.e.id))
      best = { e, d };
  }
  return best?.e;
}

/**
 * 接地移動の1tick（有効化した個体だけ）。
 * - 発動中（キャスト〜硬直）・封じ中はその場で停止する。
 * - スキル接近中は最寄りの敵へ巡航速度で歩き、射程に入ったら発動する。
 * - それ以外は兵士まわりの立ち位置（resolvePosition）へ歩いて向かう。
 * - 寄せ直し（瞬間移動）は安全弁の4条件だけ: 非表示からの復帰／持ち主の瞬間移動／
 *   画面外かつ leash 超え／引っかかり（BUDDY_RELOCATE）。
 */
function tickGroundBuddy(
  w: World,
  b: BuddyCombatEntry,
  p: Player,
  delta: number,
  casting: boolean,
  resolvePosition?: (p: Player, b: BuddyCombatEntry) => BuddyPosition | null,
) {
  const owner = feet(p);
  const slot = () => (resolvePosition ? resolvePosition(p, b) : owner);
  const ownerJumped =
    Number.isFinite(b.ownerX) &&
    Number.isFinite(b.ownerZ) &&
    Math.hypot(p.x - b.ownerX!, p.z - b.ownerZ!) > BUDDY_RELOCATE.ownerJump;
  b.ownerX = p.x;
  b.ownerZ = p.z;
  // 安全弁: 持ち主のダウン/切断からの復帰（非表示だった）。足では追えないので寄せる。
  if (!b.visible) {
    b.visible = true;
    relocateBuddy(w, b, slot() ?? owner, "return");
    return;
  }
  if (casting || buddySealed(b, w.time)) {
    // 封じ中はその場で停止（チャージは止めない）。接近中なら保留して解除後に再開し、
    // 封じられていた時間は接近の時間切れに数えない。
    stopBuddyGround(b);
    if (b.skillApproach && !casting)
      b.skillApproachSince = (b.skillApproachSince ?? w.time) + delta;
    return;
  }
  // 安全弁: 持ち主のワープ・復帰地点への移動など、1tickで足では追えない距離。
  // スキル接近中は敵のそばにいるので寄せない。
  if (ownerJumped && !b.skillApproach) {
    relocateBuddy(w, b, slot() ?? owner, "ownerJump");
    return;
  }
  const blocks = mapFor(w).blocks;
  const params = buddyLocomotion(b.buddyId);
  const radius = BUDDY_BODY_RADIUS[b.buddyId];
  if (b.skillApproach) {
    const stage = Math.max(1, b.skillStage ?? 1);
    const reach = buddySkillReach(b.buddyId, stage);
    const enemy = nearestEnemy(w, b);
    if (
      !enemy ||
      enemiesInBlast(w, b, reach).length > 0 ||
      w.time - (b.skillApproachSince ?? w.time) >= BUDDY_COMBAT.approachTimeout
    ) {
      // 射程に入った（または敵が全滅・時間切れ）: ここで発動する。
      stopBuddyGround(b);
      beginBuddyCast(w, b, p, stage);
      return;
    }
    const result = stepBuddyGround(b, {
      target: { x: enemy.x, y: enemy.y, z: enemy.z },
      params,
      radius,
      blocks,
      dt: delta,
      approach: true,
    });
    if (result.stuck || enemiesInBlast(w, b, reach).length > 0) {
      // 引っかかったら寄せ直さず、その場で発動する（不発にしない）。
      stopBuddyGround(b);
      beginBuddyCast(w, b, p, stage);
    }
    return;
  }
  // 安全弁: 持ち主から leash 以上離れ、かつ持ち主カメラの視野外。画面内では寄せない。
  if (
    Math.hypot(b.x - p.x, b.z - p.z) > BUDDY_RELOCATE.leash &&
    buddyOffscreen(p, b)
  ) {
    relocateBuddy(w, b, slot() ?? owner, "offscreen");
    return;
  }
  const target = slot();
  const result = stepBuddyGround(b, {
    target,
    params,
    radius,
    blocks,
    dt: delta,
  });
  // 安全弁: 動きたいのに stuckSeconds 進めない。目標（立ち位置）が無い時は持ち主の足元。
  if (result.stuck) relocateBuddy(w, b, target ?? owner, "stuck");
}

/** 溜まっている段階を全部解放する。段階0・封じ中・発動中・接近中は不可。 */
export function activateBuddySkill(
  w: World,
  state: BuddyBattleState,
  ownerId: string,
) {
  const b = state.entries[ownerId],
    p = w.players.find((player) => player.id === ownerId);
  if (!active(w, state) || !b || !p || !alive(p)) return false;
  const { stage } = buddyChargeState(b, w.time);
  if (
    stage < 1 ||
    !b.visible ||
    b.skillPending ||
    b.skillApproach ||
    buddySealed(b, w.time) ||
    (b.buddyId === "yosuga" && p.hp >= maxHp(w))
  )
    return false;
  if (approachesForSkill(b)) {
    const living = w.enemies.some((e) => e.hp > 0);
    // 敵が1体もいなければ、現行どおりその場で発動する（効果は空振りでよい）。
    // 射程内に敵がいれば即発動。射程外なら段階を確定・消費して最寄りの敵へ歩いて近づく。
    if (
      living &&
      enemiesInBlast(w, b, buddySkillReach(b.buddyId, stage)).length === 0
    ) {
      b.skillStage = stage;
      b.skillApproach = true;
      b.skillApproachSince = w.time;
      // 受付でチャージは0に戻る（接近中も次の周回は溜まる）。
      b.chargeCycleStartedAt = w.time;
      return true;
    }
  }
  beginBuddyCast(w, b, p, stage);
  return true;
}
/** 発動（キャスト開始）。段階の消費・着弾時刻・効果の中心を確定する。 */
function beginBuddyCast(
  w: World,
  b: BuddyCombatEntry,
  p: Player,
  stage: number,
) {
  // 接近を経た発動は受付時にチャージを消費済み。接近中に溜まった分は消さない。
  const approached = b.skillApproach === true;
  if (approached) b.skillApproach = false;
  b.skillStage = stage;
  b.skillStartedAt = w.time;
  b.skillImpactAt = w.time + BUDDY_COMBAT.castDuration[b.buddyId];
  b.skillPending = true;
  const kind = BUDDY_SKILL_KIND[b.buddyId];
  // 敵へ作用する技はバディ位置、味方支援は持ち主の足元（現行仕様）。
  b.skillOrigin =
    kind === "blast" || kind === "weak" || kind === "slow"
      ? { x: b.x, y: b.y, z: b.z }
      : feet(p);
  // 発動でチャージは0に戻り、そこから溜め直す。
  if (!approached) b.chargeCycleStartedAt = w.time;
  b.displayUntil = b.skillImpactAt + BUDDY_COMBAT.recoveryDuration;
  if (kind === "smash") {
    // 巨大化は発動から叩き潰し後の引きつけ終了まで。描画はこの区間で拡大する。
    b.giantUntil =
      b.displayUntil + buddySkillNumbers(b.buddyId, stage).duration;
    b.displayUntil = b.giantUntil;
  }
}
function enemiesInBlast(w: World, origin: BuddyPosition, radius: number) {
  return w.enemies.filter(
    (enemy) =>
      enemy.hp > 0 &&
      distance(origin, enemy) <= radius &&
      visible(
        origin,
        { x: enemy.x, y: eye(enemy) - 1.2, z: enemy.z },
        mapFor(w).blocks,
      ),
  );
}
function applyBuddySkill(w: World, state: BuddyBattleState, ownerId: string) {
  const b = state.entries[ownerId],
    p = w.players.find((player) => player.id === ownerId);
  if (!b || !p || !alive(p) || !b.visible) return;
  const stage = Math.max(1, b.skillStage ?? 1);
  const n = buddySkillNumbers(b.buddyId, stage);
  const center = b.skillOrigin ?? feet(p);
  if (n.kind === "heal") {
    // 満タンでは消費しない。回復は本人のみ、ダウンを蘇生しない。
    if (p.hp >= maxHp(w)) return false;
    b.healUntil = w.time + n.duration;
    b.healRate = (maxHp(w) * BUDDY_COMBAT.healFraction * n.power) / n.duration;
    event(w, {
      type: "heal",
      buddyEffect: "none",
      silent: true,
      owner: ownerId,
      ...center,
      duration: n.duration,
    });
  } else if (n.kind === "blast") {
    for (const enemy of enemiesInBlast(w, center, n.radius))
      hurtEnemy(
        w,
        enemy,
        BUDDY_COMBAT.blastDamage * buddyGrowthFactor(b.level) * n.power,
        ownerId,
      );
    event(w, {
      type: "burst",
      buddyEffect: "fire",
      silent: true,
      owner: ownerId,
      ...center,
      radius: n.radius,
    });
  } else if (n.kind === "smash") {
    for (const enemy of enemiesInBlast(w, center, n.radius))
      hurtEnemy(
        w,
        enemy,
        BUDDY_COMBAT.smashDamage * buddyGrowthFactor(b.level) * n.power,
        ownerId,
      );
    // 着弾から巨大化の終わりまで、周囲の敵の狙いを持ち主へ寄せる。
    b.tauntUntil = b.giantUntil ?? w.time + n.duration;
    event(w, {
      type: "burst",
      buddyEffect: "none",
      silent: true,
      owner: ownerId,
      ...center,
      radius: n.radius,
    });
  } else if (n.kind === "weak" || n.kind === "slow") {
    const until = w.time + n.duration;
    for (const enemy of enemiesInBlast(w, center, n.radius)) {
      // 同種のデバフは倍率を重ねず、有効期限だけ更新する。
      if (n.kind === "weak")
        enemy.weakUntil = Math.max(enemy.weakUntil ?? 0, until);
      else {
        enemy.slowUntil = Math.max(enemy.slowUntil ?? 0, until);
        enemy.slowFactor = BUDDY_COMBAT.slowFactor;
        hurtEnemy(
          w,
          enemy,
          BUDDY_COMBAT.slowDamage * buddyGrowthFactor(b.level) * n.power,
          ownerId,
        );
      }
    }
    event(w, {
      type: "burst",
      buddyEffect: n.kind === "weak" ? "lightning" : "ice",
      silent: true,
      owner: ownerId,
      ...center,
      radius: n.radius,
    });
  } else {
    for (const ally of w.players) {
      if (!alive(ally) || distance(center, feet(ally)) > n.radius) continue;
      const buff = (state.buffs[ally.id] ??= { guardUntil: 0, boostUntil: 0 });
      const key = n.kind === "guard" ? "guardUntil" : "boostUntil";
      // 同種の支援は倍率を重ねず、有効期限だけ更新する。
      buff[key] = Math.max(buff[key], w.time + n.duration);
    }
    event(w, {
      type: "burst",
      buddyEffect: n.kind === "guard" ? "ice" : "lightning",
      silent: true,
      owner: ownerId,
      ...center,
      radius: n.radius,
    });
  }
  b.lastSkillAt = w.time;
}

/**
 * 引きつけ（ツギホ）。巨大化中のバディから tauntRadius 内にいる敵は、その持ち主を
 * 狙う。複数いれば近いバディ、同距離は持ち主IDの若い方。該当なしは undefined で、
 * 呼び出し側は通常の狙い決定を使う。敵の狙いは「プレイヤー」単位のため、
 * バディ本体ではなく持ち主へ寄せる。
 */
export function buddyTauntTarget(
  w: World,
  state: BuddyBattleState | undefined,
  enemy: { x: number; z: number },
  living: readonly Player[],
): Player | undefined {
  if (!state || !active(w, state)) return undefined;
  let best: { owner: Player; d: number } | undefined;
  for (const [id, b] of Object.entries(state.entries)) {
    if (!(w.time < (b.tauntUntil ?? 0)) || !b.visible) continue;
    const owner = living.find((p) => p.id === id);
    if (!owner || !alive(owner)) continue;
    const d = Math.hypot(enemy.x - b.x, enemy.z - b.z);
    if (d > BUDDY_COMBAT.tauntRadius) continue;
    if (!best || d < best.d || (d === best.d && id < best.owner.id))
      best = { owner, d };
  }
  return best?.owner;
}

function buffActive(
  w: World,
  state: BuddyBattleState | undefined,
  id: string,
  key: "guardUntil" | "boostUntil",
) {
  return (
    !!state &&
    active(w, state) &&
    w.players.some((p) => p.id === id && alive(p)) &&
    (state.buffs[id]?.[key] ?? 0) > w.time
  );
}
export function buddyDamageMultiplier(
  w: World,
  state: BuddyBattleState | undefined,
  id: string,
) {
  return buffActive(w, state, id, "guardUntil")
    ? 1 - BUDDY_COMBAT.guardReduction
    : 1;
}
export function buddyMoveMultiplier(
  w: World,
  state: BuddyBattleState | undefined,
  id: string,
) {
  return buffActive(w, state, id, "boostUntil")
    ? BUDDY_COMBAT.moveMultiplier
    : 1;
}
export function buddyEvadeCooldownMultiplier(
  w: World,
  state: BuddyBattleState | undefined,
  id: string,
) {
  return buffActive(w, state, id, "boostUntil")
    ? BUDDY_COMBAT.evadeCooldownMultiplier
    : 1;
}
