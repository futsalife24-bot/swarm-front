import {
  ENEMY_WEAK_MULTIPLIER,
  event,
  eye,
  hurtEnemy,
  visible,
  type BuddyHit,
  type Enemy,
  type Player,
  type World,
} from "./game";
import { BUDDY_LINK, BUDDY_LINK_ENABLED } from "./balance-config";
import { linkBonusPerSecond, linkBonusRatio, linkedReach } from "./buddy-link";
import { mapFor } from "./stages";
import { maxHp } from "./solo-progression";
import {
  buddyGrowthFactor,
  isBuddyId,
  isKnownBuddyId,
  type BuddyId,
  type KnownBuddyId,
} from "./buddy-progression";
import {
  BUDDY_STAGE,
  buddyAttackDamage,
  buddyEffectDuration,
  buddyLinkCoefficient,
  buddyReactionRange,
  buddySkillRadius,
  stageDuration,
  stagePower,
} from "./buddy-roster";

export interface BuddyEquipment {
  id: KnownBuddyId;
  level: number;
}
/** 所持の証明ではなく既存のローカル装備送信と同じ信頼境界での型/範囲検証。 */
export function validBuddyEquipment(value: unknown): value is BuddyEquipment {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<BuddyEquipment>;
  return (
    isKnownBuddyId(v.id) &&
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
/** 武器連動の戦闘状態。出撃時に作り、link と gearBonus は戦闘中変えない。 */
export interface BuddyLinkState {
  link: number;
  /** ギアによる純増（0.08 = +8%）。 */
  gearBonus: number;
  /** 持ち主自身が減らした敵体力から得た、上乗せの残り。 */
  linkBudget: number;
  /** MD-4 で他の参加者を回復して得た、上乗せの残り。 */
  medicBudget: number;
  /** 持ち主の最後の有効打（world time）。無ければ未命中。 */
  lastHitAt?: number;
}
export interface BuddyCombatEntry extends BuddyPosition {
  /** 未指定なら連動なし（現行と同じ威力）。 */
  power?: BuddyLinkState;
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
  /** 回復由来の上乗せで減らせる敵体力（作戦に1つ、出撃時に確定）。 */
  medicCap?: number;
  /** 全参加者の相棒が回復由来で実際に減らした敵体力。減らない。 */
  medicSpent?: number;
}
export function createBuddyBattleState(w: World): BuddyBattleState {
  return { run: w.run, entries: {}, buffs: {} };
}
/**
 * この版で戦えない相棒を戦闘の状態から外す。新しい版のサーバーや中断保存から届いた時に、
 * 能力・技・モデルが無い名前で画面を止めないため。
 */
export function dropUnplayableBuddies(world: { buddies?: BuddyBattleState }) {
  const entries = world.buddies?.entries;
  for (const [owner, entry] of Object.entries(entries ?? {}))
    if (!isBuddyId(entry?.buddyId)) delete entries![owner];
}
export function buddyMode(w: World) {
  return !w.front && !w.rebuild && !w.defense && !w.training;
}
export function equipBattleBuddy(
  state: BuddyBattleState,
  owner: Player,
  buddyId: BuddyId,
  level = 1,
  /** 渡さなければ連動しない（威力も届く距離も従来のまま）。 */
  power?: { link: number; gearBonus?: number },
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
    ...(BUDDY_LINK_ENABLED && power
      ? {
          power: {
            link: power.link,
            gearBonus: power.gearBonus ?? 0,
            linkBudget: 0,
            medicBudget: 0,
          },
        }
      : {}),
  };
}

/** 協力の出撃時に1回だけ呼ぶ。連動中の相棒がいなければ何もしない。 */
export function openMedicPool(state: BuddyBattleState, enemyHpTotal: number) {
  if (!Object.values(state.entries).some((b) => b.power)) return;
  state.medicCap = enemyHpTotal * BUDDY_LINK.medicCapFraction;
  state.medicSpent = 0;
}
/** 倒れた時・切断時。作戦全体の medicSpent は戻さない。 */
export function resetBuddyBudget(
  state: BuddyBattleState | undefined,
  ownerId: string,
) {
  const power = state?.entries[ownerId]?.power;
  if (!power) return;
  power.linkBudget = 0;
  power.medicBudget = 0;
  delete power.lastHitAt;
}
const budgetExpired = (power: BuddyLinkState, time: number) =>
  power.lastHitAt === undefined ||
  time - power.lastHitAt > BUDDY_LINK.expireSeconds + 1e-8;
function expireBudget(power: BuddyLinkState, time: number) {
  if (budgetExpired(power, time)) {
    power.linkBudget = 0;
    power.medicBudget = 0;
  }
}
/** 今使える回復由来の枠。作戦全体の残りを超えない。 */
function usableMedic(state: BuddyBattleState, power: BuddyLinkState) {
  const left =
    state.medicCap !== undefined && state.medicSpent !== undefined
      ? Math.max(0, state.medicCap - state.medicSpent)
      : 0;
  return Math.min(power.medicBudget, left);
}
/** 上乗せが今かかるか。状態は書き換えない。 */
const linkActive = (
  state: BuddyBattleState,
  power: BuddyLinkState,
  time: number,
) =>
  !budgetExpired(power, time) &&
  power.linkBudget + usableMedic(state, power) > 0;

/** 連動の強さと有無（表示用）。連動していない戦闘とOFFの間は null。 */
export function buddyLinkStatus(
  state: BuddyBattleState,
  ownerId: string,
  time: number,
) {
  const b = state.entries[ownerId];
  const power = BUDDY_LINK_ENABLED ? b?.power : undefined;
  if (!power) return null;
  return {
    /** 素の1発を1とした、満額の1発の倍率。 */
    multiplier: 1 + linkBonusRatio(power.link, buddyLinkCoefficient(b.buddyId)),
    active: linkActive(state, power, time),
  };
}
/** 有効打として時刻を更新し、2種類の合計が上限を超えない範囲で枠を足す。 */
function creditBudget(
  w: World,
  state: BuddyBattleState | undefined,
  ownerId: string,
  kind: "linkBudget" | "medicBudget",
  amount: (bonusPerSecond: number) => number,
) {
  if (!BUDDY_LINK_ENABLED) return;
  const b = state?.entries[ownerId];
  const power = b?.power;
  if (!state || !b || !power || !active(w, state)) return;
  if (!w.players.some((p) => p.id === ownerId && alive(p))) return;
  const perSecond = linkBonusPerSecond(
    buddyGrowthFactor(b.level),
    power.gearBonus,
    power.link,
    buddyLinkCoefficient(b.buddyId),
  );
  const gain = amount(perSecond);
  if (!(gain > 0)) return;
  expireBudget(power, w.time);
  const room =
    BUDDY_LINK.capSeconds * perSecond - power.linkBudget - power.medicBudget;
  power[kind] += Math.max(0, Math.min(room, gain));
  power.lastHitAt = w.time;
}
/** 持ち主本人の攻撃が実際に減らした敵体力。hurtEnemy だけが呼ぶ。 */
export function creditOwnerDamage(w: World, ownerId: string, dealt: number) {
  creditBudget(
    w,
    w.buddies,
    ownerId,
    "linkBudget",
    () => dealt * BUDDY_LINK.gainPerDamage,
  );
}
/** 他の参加者の体力を実際に増やした量。自分・満タンの相手は呼出側で0になる。 */
export function creditAllyHeal(
  w: World,
  ownerId: string,
  restored: number,
  targetMaxHp: number,
) {
  // 出撃時に回復由来の上限を決めていない戦闘では、この枠を使わない。
  if (w.buddies?.medicCap === undefined) return;
  creditBudget(
    w,
    w.buddies,
    ownerId,
    "medicBudget",
    (perSecond) =>
      (restored / (targetMaxHp * BUDDY_LINK.medicHealFraction)) *
      BUDDY_LINK.medicSeconds *
      perSecond,
  );
}
/**
 * 相棒の攻撃はすべてここを通る。current は現行の威力（育成係数・段階込み）。
 * 上乗せ分は自分の枠、次に回復由来の枠から、実際に減らした量だけ払う。
 */
function strike(
  w: World,
  state: BuddyBattleState,
  ownerId: string,
  enemy: Enemy,
  current: number,
) {
  const b = state.entries[ownerId];
  // 中断保存や再接続で連動状態が残っていても、OFFの間は従来の威力を使う。
  const power = BUDDY_LINK_ENABLED ? b.power : undefined;
  if (!power) {
    hurtEnemy(w, enemy, current, ownerId, 0, undefined, undefined, undefined, {
      base: current,
      excess: 0,
    });
    return;
  }
  expireBudget(power, w.time);
  // 個体係数は上乗せだけに掛ける。枠が空でも従来の1発を下回らない。
  const base = current * (1 + power.gearBonus);
  const medic = usableMedic(state, power);
  // 枠は敵体力の量。弱点露出中は増幅後に枠を超えないよう、増幅前へ割り戻す。
  const amplify = w.time < (enemy.weakUntil ?? 0) ? ENEMY_WEAK_MULTIPLIER : 1;
  const bonus = Math.min(
    base * linkBonusRatio(power.link, buddyLinkCoefficient(b.buddyId)),
    (power.linkBudget + medic) / amplify,
  );
  const hit: BuddyHit = { base, excess: 0 };
  hurtEnemy(
    w,
    enemy,
    base + bonus,
    ownerId,
    0,
    undefined,
    undefined,
    undefined,
    hit,
  );
  const fromLink = Math.min(power.linkBudget, hit.excess);
  const fromMedic = Math.min(medic, hit.excess - fromLink);
  power.linkBudget -= fromLink;
  if (fromMedic > 0) {
    power.medicBudget -= fromMedic;
    // 次の攻撃（同じtickの他の相棒を含む）が読む前に確定させる。
    state.medicSpent! += fromMedic;
  }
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
      delete state.buffs[id];
      resetBuddyBudget(state, id);
      continue;
    }
    // Cast stays at the release point instead of sliding after its owner.
    // 巨大化中のツギホも叩き潰した地点に留まる（引きつけの目印）。
    const casting =
      ((b.skillStartedAt ?? -1) >= 0 &&
        w.time <= (b.skillImpactAt ?? -1) + BUDDY_COMBAT.recoveryDuration) ||
      w.time < (b.giantUntil ?? 0);
    const position = casting
      ? { x: b.x, y: b.y, z: b.z }
      : resolvePosition
        ? resolvePosition(p, b)
        : feet(p);
    b.visible = position !== null;
    if (position) Object.assign(b, position);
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
    const reach = buddyReactionRange(b.buddyId, BUDDY_COMBAT.attackRange);
    const power = BUDDY_LINK_ENABLED ? b.power : undefined;
    const range =
      power && linkActive(state, power, w.time) ? linkedReach(reach) : reach;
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
    strike(
      w,
      state,
      id,
      target,
      buddyAttackDamage(b.buddyId) * buddyGrowthFactor(b.level),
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

/** 溜まっている段階を全部解放する。段階0・封じ中・発動中は不可。 */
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
    buddySealed(b, w.time) ||
    (b.buddyId === "yosuga" && p.hp >= maxHp(w))
  )
    return false;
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
  b.chargeCycleStartedAt = w.time;
  b.displayUntil = b.skillImpactAt + BUDDY_COMBAT.recoveryDuration;
  if (kind === "smash") {
    // 巨大化は発動から叩き潰し後の引きつけ終了まで。描画はこの区間で拡大する。
    b.giantUntil =
      b.displayUntil + buddySkillNumbers(b.buddyId, stage).duration;
    b.displayUntil = b.giantUntil;
  }
  return true;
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
      strike(
        w,
        state,
        ownerId,
        enemy,
        BUDDY_COMBAT.blastDamage * buddyGrowthFactor(b.level) * n.power,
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
      strike(
        w,
        state,
        ownerId,
        enemy,
        BUDDY_COMBAT.smashDamage * buddyGrowthFactor(b.level) * n.power,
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
        strike(
          w,
          state,
          ownerId,
          enemy,
          BUDDY_COMBAT.slowDamage * buddyGrowthFactor(b.level) * n.power,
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
