import {
  FRONT_TRADEOFFS,
  frontTradeoffMultiplier,
  hasFrontTradeoff,
  type FrontTradeoffId,
} from "./front-tradeoffs";
import { frontAutomaticRequestId } from "./front-request-id";
import { createFrontSurvivalWeapon } from "./front-weapon";
import { scheduleSurvivalBoss } from "./front-survival-boss";
import { weaponVisualTier } from "./progression";
import * as legacy from "./front-legacy-run";
/** 改装版の権威状態。候補・乱数・要求履歴は World に載せない。 */
import {
  STARTERS,
  WEAPONS,
  FRONT_SURVIVAL_INTERVAL_FACTOR,
  isFrontSurvivalWeapon,
  stats,
  validBattleWeapon,
  ENEMIES,
  type Weapon,
} from "./defs";
import {
  addPlayer,
  blocked,
  createWorld,
  event,
  finish,
  spawn,
  start,
  step,
  type World,
  type Input,
  type Enemy,
} from "./game";
import { mapFor, stageFor } from "./stages";
import { BASTION, bastionSurvivalCap } from "./bastion";
import {
  bindSupportRewards,
  createSupportRewards,
  sampleSupportRewards,
  supportRewardAllocation,
  type FrontSupportRewards,
} from "./front-support-rewards";
import {
  finalizeFrontSurvivalRewards,
  frontSurvivalDifficulty,
  frontDedicatedSurvivalScale,
  frontSurvivalRewardCount,
  frontSurvivalTimeScale,
  frontSurvivalWeaponLevel,
  validFrontClearedStage,
} from "./front-survival";
import { supportHeight } from "./terrain";
import {
  createFrontBattleState,
  addFrontCombatPlayer,
  collectFrontXp,
  FRONT_BALANCE,
} from "./front-combat";
import {
  createFrontUpgradeState,
  acceptFrontTradeoff,
  getEligibleFrontTradeoffs,
  grantFrontUpgradeRights,
  openFrontUpgradeOffer,
  selectFrontUpgrade,
  rerollFrontUpgrade,
  canRerollFrontUpgrade,
  getEligibleFrontUpgrades,
  awardFrontTreasureLevel,
  drawFrontTreasureFallback,
  FRONT_INITIAL_CARDS,
  FRONT_MAX_PICKS,
  FRONT_BASE_IDS,
  FRONT_ELEMENT_IDS,
  FRONT_V2_UPGRADE_IDS,
  frontPickLimit,
  frontEffectiveLevels,
  type FrontUpgradeState,
  type FrontUpgradeId,
  type FrontUpgradeSelection,
  type FrontUpgradeRequest,
} from "./front-upgrades";

export type FrontWeaponKind = "rifle" | "shotgun" | "smg";
export type FrontMode = "survival" | "defense" | "daily";
export const FRONT_RUN_CONFIG = {
  selectionBoundaries: [345] as readonly number[],
  xpThresholds: [
    12, 36, 80, 150, 240, 360, 510, 690, 900, 1140, 1410,
  ] as readonly number[],
  finalResupply: 345,
  hardTimeout: 540,
  timeoutWarning: 480,
  enemyCap: FRONT_BALANCE.enemyCap,
  spawnMultiplier: 4,
  normalHpMultiplier: 1 / 2,
  bossHp: 7200,
  spawnWarning: 1.5,
  minSpawnDistance: 16,
  selectionSeconds: 15,
  levelUpSeconds: 0.8,
  treasureSeconds: 2.4,
  treasureChoiceSeconds: 20,
  resumeSeconds: 0.2,
} as const;
export type FrontTreasureReward =
  | { kind: "upgrade"; cardId: FrontUpgradeId; from: number; to: number }
  | { kind: "heal"; amount: number }
  | { kind: "coins"; amount: number };
export interface FrontRunOptions {
  /** 対応する参加者だけで新規の協力支援報酬を開始する。 */
  supportRewards?: boolean;
  runId: string;
  seed: number;
  mode?: FrontMode;
  day?: string;
  fusion?: boolean;
  catalogVersion?: 1 | 2 | 3;
  survivalBuildVersion?: 1;
  /** Campaign progress captured at sortie, authoritative host value in co-op. */
  clearedStage?: number;
  /** 協力部屋の掃除より前に帰還するサーバー時刻（秒）。 */
  returnAt?: number;
  players: {
    id: string;
    weapons?: readonly FrontWeaponKind[];
    initialCards?: readonly FrontUpgradeId[];
    pool?: readonly FrontUpgradeId[];
    rerolls?: number;
    equipment?: readonly Weapon[];
  }[];
}
interface FrontTradeoffOffer {
  id: string;
  source: { kind: "treasure"; id: number };
  playerId: string;
  cardId: FrontTradeoffId;
  introductory?: boolean;
  result?: "accepted" | "declined" | "ineligible";
}

export interface FrontTradeoffDecision {
  runId: string;
  offerId: string;
  accept: boolean;
}

export type FrontTreasureBranch = "random" | "tradeoff";
export type FrontTreasureBranchState = "pending" | FrontTreasureBranch;
export interface FrontTreasureBranchDecision {
  runId: string;
  treasureId: number;
  branch: FrontTreasureBranch;
}

/** 宝箱のランダム強化を、状態へ反映せずに先に確定させた計画。見せた中身と実際の付与を一致させるため、選択時はこの計画をそのまま確定する。 */
export interface FrontTreasureRewardPlan {
  /** 計画を作った時点の state.revision。ずれたら計画を使わず引き直す。 */
  baseRevision: number;
  state: FrontUpgradeState;
  reward: FrontTreasureReward | null;
  additional?: FrontTreasureReward;
  healAmount: number;
  coinsAmount: number;
  buildChanged: boolean;
}

/** 宝箱を開けた時点で確定させた両方の候補。pending のプレイヤーにだけ存在する。 */
export interface FrontTreasurePreview {
  tradeoffCardId: FrontTradeoffId | null;
  introductory: boolean;
  random: FrontTreasureRewardPlan | null;
}

export interface FrontRun {
  supportRewards?: FrontSupportRewards;
  world: World;
  fusion?: true;
  returnAt?: number;
  originalEquipment?: Record<string, Weapon[]>;
  clearedStage?: number;
  rewardEligible?: Record<string, boolean>;
  tradeoffOffers?: FrontTradeoffOffer[];
  collectedChestIds?: number[];
  treasureCoins?: Record<string, number>;
  treasure?: {
    id: number;
    endsAt: number;
    collectedAt?: number;
    rewards: Record<string, FrontTreasureReward | null>;
    additionalRewards?: Record<string, FrontTreasureReward>;
    branch?: Record<string, FrontTreasureBranchState>;
    previews?: Record<string, FrontTreasurePreview>;
    tradeoffRewards?: Record<string, FrontTradeoffId>;
  };
  /** 代償カードの初回説明を既に見たプレイヤー。 */
  tradeoffIntroShown?: Record<string, true>;
  levelUpAt?: Record<string, number>;
  upgrades: Record<string, FrontUpgradeState>;
  phase: "selection" | "combat" | "boss" | "treasure" | "victory" | "defeat";
  mode: FrontMode;
  day: string;
  boundaryIndex: number;
  finalResupplyDone: boolean;
  bossId: number | null;
  selectionDeadline: number | null;
  resumeUntil: number;
  nextSpawnAt: number;
  spawnIndex: number;
  /** Independent, persistent spawn randomness; combat and loot keep their own sequence. */
  survivalSpawnSeed?: number;
  survivalWaveIndex?: number;
  survivalWaveRetryAt?: number;
  survivalBossIndex?: number;
  pendingSpawns: { x: number; z: number; at: number; kinds: Enemy["kind"][] }[];
  pendingBoss: { x: number; z: number; at: number } | null;
  /** 生存戦で次の BASTION を予告できる最短の戦闘時刻。 */
  bastionAt?: number;
  metrics: {
    thresholdReachedAt: (number | null)[];
    selectedAt: {
      playerId: string;
      cardId: FrontUpgradeId;
      combatTime: number;
      automatic: boolean;
    }[];
    endedAt: number | null;
    maxEnemies: number;
    xpAtFinalResupply: number | null;
  };
}
export function frontDailySeed(day: string): number {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    new Date(day).toISOString().slice(0, 10) !== day
  )
    throw new RangeError("日付が不正です");
  return [...day].reduce(
    (n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0,
    2166136261,
  );
}
export function frontTemporaryWeapons(
  runId: string,
  owner: string,
  kinds: readonly FrontWeaponKind[] = ["rifle", "shotgun"],
): Weapon[] {
  if (
    kinds.length !== 2 ||
    kinds.some((kind) => !["rifle", "shotgun", "smg"].includes(kind)) ||
    kinds[0] === kinds[1]
  )
    throw new RangeError("異なる支給武器を2つ選んでください");
  return kinds.map((kind, slot) => ({
    ...STARTERS[0],
    kind,
    id: `${runId}-${owner}-${slot}`,
    rolls: undefined,
  }));
}
export function createFrontRun(options: FrontRunOptions, now = 0): FrontRun {
  const dedicatedWeapon =
    options.survivalBuildVersion === 1 &&
    options.fusion === true &&
    (options.mode ?? "survival") === "survival";
  if (
    !Number.isFinite(now) ||
    !Number.isInteger(options.seed) ||
    (options.clearedStage !== undefined &&
      !validFrontClearedStage(options.clearedStage)) ||
    options.seed < 0 ||
    options.seed > 0xffffffff ||
    options.players.length < 1 ||
    options.players.length > 4 ||
    new Set(options.players.map((p) => p.id)).size !== options.players.length ||
    (options.survivalBuildVersion !== undefined && !dedicatedWeapon) ||
    (options.players.some((p) =>
      p.pool?.some((id) => FRONT_ELEMENT_IDS.includes(id)),
    ) &&
      (!dedicatedWeapon ||
        (options.catalogVersion !== undefined &&
          options.catalogVersion < 3))) ||
    (options.fusion &&
      !dedicatedWeapon &&
      options.players.some(
        (p) =>
          p.equipment &&
          (p.equipment.length !== 2 ||
            !p.equipment.every(validBattleWeapon) ||
            p.equipment[0].id === p.equipment[1].id),
      )) ||
    options.players.some(
      (p) =>
        !p.id ||
        p.id.length > 80 ||
        ["__proto__", "constructor", "prototype"].includes(p.id),
    ) ||
    (dedicatedWeapon &&
      options.players.some(
        (p) =>
          p.rerolls !== undefined &&
          (!Number.isSafeInteger(p.rerolls) || p.rerolls < 0 || p.rerolls > 5),
      ))
  )
    throw new RangeError("作戦設定が不正です");
  const mode = options.mode ?? "survival",
    day = options.day ?? new Date().toISOString().slice(0, 10);
  if (!["survival", "defense", "daily"].includes(mode))
    throw new RangeError("作戦の種類が不正です");
  const seed = mode === "daily" ? frontDailySeed(day) : options.seed;
  const world = createWorld(
    options.runId,
    seed,
    mode === "daily" ? (seed % 3) + 1 : 1,
  );
  world.front = createFrontBattleState();
  if (dedicatedWeapon) {
    world.front.survivalBuildVersion = 1;
    world.front.enemyCap = 48;
  }
  if (options.fusion) {
    world.front.growthVersion = 3;
    if (options.catalogVersion !== 1)
      world.front.catalogVersion =
        options.catalogVersion ?? (dedicatedWeapon ? 3 : 2);
    if (mode === "survival")
      world.campaignPlan = {
        ...stageFor(world),
        damage: survivalDamage(world, options.clearedStage ?? 0),
      };
  }
  const upgrades: Record<string, FrontUpgradeState> = {};
  options.players.forEach((member, index) => {
    const p = addPlayer(
      world,
      member.id,
      dedicatedWeapon
        ? [createFrontSurvivalWeapon(options.runId, member.id)]
        : options.fusion && member.equipment
          ? structuredClone([...member.equipment])
          : frontTemporaryWeapons(options.runId, member.id, member.weapons),
    );
    Object.assign(p, { x: (index - 1.5) * 2, z: 8, y: 0 });
    addFrontCombatPlayer(world, p.id);
    upgrades[p.id] = createFrontUpgradeState(
      options.runId,
      (seed ^ Math.imul(index + 1, 0x51f15e)) >>> 0,
      mode === "daily" && !options.fusion
        ? FRONT_INITIAL_CARDS
        : (member.initialCards ?? FRONT_INITIAL_CARDS),
      dedicatedWeapon
        ? (member.pool ?? FRONT_V2_UPGRADE_IDS)
        : options.fusion
          ? (member.pool ?? FRONT_BASE_IDS)
          : undefined,
      dedicatedWeapon ? (member.rerolls ?? 1) : undefined,
      dedicatedWeapon,
    );
  });
  if (mode !== "survival") {
    const holder = { ...world, players: [], pending: {}, rewards: {} };
    const armory = addPlayer(holder, "front-armory", []);
    Object.assign(armory, { x: 0, z: 0, y: 0, hp: 2000 });
    world.defense = { day, armory, maxHp: 2000, duration: 540, nextSpawn: 0 };
  }
  start(world);
  const supportRewards =
    options.supportRewards &&
    options.fusion &&
    mode === "survival" &&
    options.players.length > 1
      ? createSupportRewards(
          options.players.map((p) => p.id),
          world.time,
        )
      : undefined;
  bindSupportRewards(world, supportRewards);
  return {
    world,
    ...(supportRewards ? { supportRewards } : {}),
    ...(options.fusion &&
    mode === "survival" &&
    Number.isFinite(options.returnAt)
      ? { returnAt: options.returnAt }
      : {}),
    ...(options.fusion
      ? {
          fusion: true as const,
          ...(mode === "survival"
            ? {
                clearedStage: options.clearedStage ?? 0,
                rewardEligible: Object.fromEntries(
                  options.players.map((p) => [p.id, true]),
                ),
              }
            : {}),
          originalEquipment: Object.fromEntries(
            world.players.map((p) => [p.id, structuredClone(p.weapons)]),
          ),
        }
      : {}),
    upgrades,
    phase: "selection",
    mode,
    day,
    boundaryIndex: 0,
    finalResupplyDone: false,
    bossId: null,
    selectionDeadline: options.players.length > 1 ? now + 15 : null,
    resumeUntil: 0,
    nextSpawnAt: 0,
    spawnIndex: 0,
    ...(options.fusion && mode === "survival"
      ? {
          survivalSpawnSeed: (seed ^ 0x8b8b8b8b) >>> 0,
          survivalWaveIndex: 0,
          survivalBossIndex: 0,
        }
      : {}),
    pendingSpawns: [],
    pendingBoss: null,
    metrics: {
      thresholdReachedAt: FRONT_RUN_CONFIG.xpThresholds.map(() => null),
      selectedAt: [],
      endedAt: null,
      maxEnemies: 0,
      xpAtFinalResupply: null,
    },
  };
}
function applyBuild(run: FrontRun, id: string) {
  const w = run.world,
    r = w.front!.players[id],
    p = w.players.find((p) => p.id === id)!;
  const previous = r.maxHp;
  if (w.front?.survivalBuildVersion === 1 && run.upgrades[id].tradeoffs)
    r.tradeoffs = run.upgrades[id].tradeoffs;
  else delete r.tradeoffs;
  const elementOrder = run.upgrades[id].elementOrder;
  if (elementOrder) r.elementOrder = elementOrder;
  else delete r.elementOrder;
  r.levels = run.fusion
    ? frontEffectiveLevels(run.upgrades[id].levels)
    : { ...run.upgrades[id].levels };
  if (run.fusion)
    r.evolved = (["explosion", "piercing", "interception"] as const).filter(
      (_, i) =>
        run.upgrades[id].levels[
          (["fusion-collapse", "fusion-skewer", "fusion-counter"] as const)[i]
        ] > 0,
    );
  // 進化は精鋭撃破時に戦闘状態へ確定する。取得だけでは発動しない。
  r.maxHp =
    160 *
    (1 + 0.05 * r.levels.armor) *
    frontTradeoffMultiplier(r.tradeoffs, "hp");
  if (p.hp > 0)
    p.hp = Math.min(r.maxHp, p.hp + Math.max(0, r.maxHp - previous));
  const equipment =
    run.originalEquipment?.[id] ??
    (w.front?.survivalBuildVersion === 1
      ? [createFrontSurvivalWeapon(w.run, id)]
      : p.weapons);
  p.weapons = equipment.map((weapon) => {
    if (!run.fusion)
      return {
        ...weapon,
        rolls: {
          ...weapon.rolls,
          mag:
            (WEAPONS[weapon.kind].mag +
              Math.max(1, Math.ceil(WEAPONS[weapon.kind].mag * 0.1)) *
                r.levels.magazine) /
            WEAPONS[weapon.kind].mag,
          reload: 1 - 0.05 * r.levels.reload,
        },
      };
    const base = run.fusion ? stats(weapon) : WEAPONS[weapon.kind];
    const magazine =
      (base.mag + Math.max(1, Math.ceil(base.mag * 0.1)) * r.levels.magazine) *
      frontTradeoffMultiplier(r.tradeoffs, "magazine");
    return {
      id: weapon.id,
      kind: weapon.kind,
      rarity: weapon.rarity,
      // A restored run can lack originalEquipment, so retain an existing
      // projection's visual grade and prevent an out-of-range model URL.
      appearanceTier: Math.min(4, weaponVisualTier(weapon)) as
        0 | 1 | 2 | 3 | 4,
      power: base.damage / WEAPONS[weapon.kind].damage,
      effect: weapon.effect,
      // Damage/magazine growth is already baked into this run-local projection.
      // Speed has no legacy roll, so keep only that modification here.
      ...(weapon.mods ? { mods: { speed: weapon.mods.speed ?? 0 } } : {}),
      rolls: {
        mag: magazine / WEAPONS[weapon.kind].mag,
        reload:
          ((base.reload / WEAPONS[weapon.kind].reload) *
            (1 - 0.05 * r.levels.reload)) /
          (weapon.effect === "quick" ? 0.8 : 1),
        range: base.range / WEAPONS[weapon.kind].range,
        // stats applies the dedicated interval after the roll. Include it in
        // this numerator so rebuilding a weapon cannot apply it twice.
        rate:
          (WEAPONS[weapon.kind].interval *
            (isFrontSurvivalWeapon(weapon)
              ? FRONT_SURVIVAL_INTERVAL_FACTOR
              : 1)) /
          base.interval,
      },
    };
  });
  p.ammo = p.ammo.map((ammo, slot) =>
    Math.min(ammo, stats(p.weapons[slot]).mag),
  );
}
function openOwed(run: FrontRun, id: string) {
  const s = run.upgrades[id];
  if (
    s.offer ||
    s.rightsSpent >= s.rightsGranted ||
    s.picks >= frontPickLimit(s)
  )
    return;
  const result = openFrontUpgradeOffer(s);
  if (result.ok) run.upgrades[id] = result.state;
}
function resume(run: FrontRun, now: number) {
  run.phase = run.finalResupplyDone ? "boss" : "combat";
  run.selectionDeadline = null;
  run.resumeUntil = now + FRONT_RUN_CONFIG.resumeSeconds;
  run.levelUpAt = undefined;
}
export function chooseFrontUpgrade(
  run: FrontRun,
  id: string,
  request: FrontUpgradeSelection,
  now = 0,
  automatic = false,
): boolean {
  if (!run.world.front?.growthVersion)
    return legacy.chooseFrontUpgrade(
      run as unknown as legacy.FrontRun,
      id,
      request as Parameters<typeof legacy.chooseFrontUpgrade>[2],
      now,
      automatic,
    );
  if (
    run.phase !== "selection" ||
    !run.upgrades[id] ||
    !Number.isFinite(now) ||
    (!automatic &&
      run.selectionDeadline !== null &&
      now >= run.selectionDeadline)
  )
    return false;
  const result = selectFrontUpgrade(run.upgrades[id], request);
  if (!result.ok) return false;
  run.upgrades[id] = result.state;
  applyBuild(run, id);
  run.metrics.selectedAt.push({
    playerId: id,
    cardId: request.cardId,
    combatTime: run.world.time,
    automatic,
  });
  openOwed(run, id);
  if (run.upgrades[id].offer && run.world.front?.survivalBuildVersion === 1) {
    (run.levelUpAt ??= {})[id] = now;
    if (run.selectionDeadline !== null)
      run.selectionDeadline =
        now +
        FRONT_RUN_CONFIG.selectionSeconds +
        FRONT_RUN_CONFIG.levelUpSeconds;
  }
  if (Object.values(run.upgrades).every((s) => s.offer === null))
    resume(run, now);
  return true;
}
export function rerollFrontRunOffer(
  run: FrontRun,
  id: string,
  request: FrontUpgradeRequest,
  now = 0,
): boolean {
  if (!run.world.front?.growthVersion)
    return legacy.rerollFrontRunOffer(
      run as unknown as legacy.FrontRun,
      id,
      request,
      now,
    );
  if (
    run.phase !== "selection" ||
    !run.upgrades[id] ||
    !Number.isFinite(now) ||
    (run.selectionDeadline !== null && now >= run.selectionDeadline)
  )
    return false;
  const result = rerollFrontUpgrade(run.upgrades[id], request);
  if (!result.ok) return false;
  run.upgrades[id] = result.state;
  return true;
}
export const frontSurvivalThreshold = (n: number) => 12 + n * 24 + n * n * 8;
export const frontDedicatedSurvivalThreshold = (n: number) =>
  12 + n * 19 + n * n * 6;
function playerXpThreshold(
  run: FrontRun,
  state: FrontUpgradeState,
  index: number,
) {
  if (!run.fusion) return FRONT_RUN_CONFIG.xpThresholds[index] ?? null;
  if (index >= 119) return null;
  if (run.world.front?.survivalBuildVersion !== 1)
    return frontSurvivalThreshold(index);
  const threshold = frontDedicatedSurvivalThreshold(index);
  if (!hasFrontTradeoff(state.tradeoffs, "unlock-priority")) return threshold;
  return (
    Math.round(threshold * FRONT_TRADEOFFS["unlock-priority"].threshold * 10) /
    10
  );
}

function updateRights(run: FrontRun) {
  for (const [id, state] of Object.entries(run.upgrades)) {
    let count = state.rightsGranted;
    for (; ; count++) {
      const threshold = playerXpThreshold(run, state, count);
      if (threshold === null || run.world.front!.xp < threshold) break;
      run.metrics.thresholdReachedAt[count] ??= run.world.time;
    }
    run.upgrades[id] = grantFrontUpgradeRights(state, count);
  }
}

function drawTradeoff(
  state: FrontUpgradeState,
  source: FrontTradeoffOffer["source"],
  id: string,
  candidates: readonly FrontTradeoffId[],
) {
  // Independent of the normal-offer draw, even if a deferred offer needs a redraw.
  let draw = state.rngState ^ source.id;
  for (const c of id) draw = Math.imul(draw ^ c.charCodeAt(0), 16777619);
  return candidates[(draw >>> 0) % candidates.length];
}

/** 代償オファーを1プレイヤー分だけ発行する。既に同じ提示元で発行済みなら再発行しない。 */
function issueTradeoffOffer(
  run: FrontRun,
  source: FrontTradeoffOffer["source"],
  playerId: string,
): boolean {
  const state = run.upgrades[playerId];
  if (!state || run.rewardEligible?.[playerId] === false) return false;
  const candidates = getEligibleFrontTradeoffs(state);
  if (!candidates.length) return false;
  const id = `${source.kind}:${source.id}:${playerId}`;
  if (run.tradeoffOffers?.some((offer) => offer.id === id)) return true;
  (run.tradeoffOffers ??= []).push({
    id,
    source,
    playerId,
    cardId: drawTradeoff(state, source, id, candidates),
  });
  return true;
}

function availableTradeoffOffer(run: FrontRun, id: string) {
  if (
    (run.phase !== "combat" && run.phase !== "boss") ||
    run.world.phase !== "battle" ||
    run.upgrades[id]?.offer ||
    !run.world.players.some((p) => p.id === id && p.connected && p.hp > 0)
  )
    return undefined;
  return run.tradeoffOffers?.find(
    (offer) => offer.playerId === id && !offer.result,
  );
}

export function frontTradeoffPending(run: FrontRun) {
  return Object.keys(run.upgrades).some(
    (id) => availableTradeoffOffer(run, id)?.introductory !== undefined,
  );
}

function activateTradeoffOffers(run: FrontRun) {
  let active = false;
  for (const id of Object.keys(run.upgrades)) {
    const offer = availableTradeoffOffer(run, id);
    if (!offer) continue;
    const state = run.upgrades[id];
    const candidates = getEligibleFrontTradeoffs(state);
    if (!candidates.includes(offer.cardId)) {
      if (!candidates.length || offer.introductory !== undefined) {
        offer.result = "ineligible";
        continue;
      }
      offer.cardId = drawTradeoff(state, offer.source, offer.id, candidates);
    }
    offer.introductory ??= !run.tradeoffOffers?.some(
      (other) => other.playerId === id && other.introductory,
    );
    active = true;
  }
  return active;
}

export function chooseFrontTradeoff(
  run: FrontRun,
  id: string,
  request: FrontTradeoffDecision,
) {
  if (
    run.world.front?.survivalBuildVersion !== 1 ||
    request.runId !== run.world.run ||
    typeof request.accept !== "boolean" ||
    run.rewardEligible?.[id] === false
  )
    return false;
  const offer = availableTradeoffOffer(run, id);
  if (
    !offer ||
    offer.introductory === undefined ||
    offer.id !== request.offerId
  )
    return false;
  if (request.accept) {
    const next = acceptFrontTradeoff(run.upgrades[id], offer.cardId);
    if (!next) return false;
    run.upgrades[id] = next;
    applyBuild(run, id);
  }
  offer.result = request.accept ? "accepted" : "declined";
  return true;
}
function resupply(run: FrontRun, at: number, now: number) {
  collectFrontXp(run.world, true);
  updateRights(run);
  run.boundaryIndex++;
  if (at === 345) {
    run.metrics.xpAtFinalResupply = run.world.front!.xp;
    run.finalResupplyDone = true;
    run.pendingSpawns = [];
  }
  Object.keys(run.upgrades).forEach((id) => openOwed(run, id));
  if (Object.values(run.upgrades).some((s) => s.offer)) {
    run.phase = "selection";
    if (run.world.front?.survivalBuildVersion === 1)
      run.levelUpAt = Object.fromEntries(
        Object.entries(run.upgrades)
          .filter(([, state]) => state.offer?.kind === "additional")
          .map(([id]) => [id, now]),
      );
    run.selectionDeadline =
      run.world.players.length > 1
        ? now +
          FRONT_RUN_CONFIG.selectionSeconds +
          (run.world.front?.survivalBuildVersion === 1
            ? FRONT_RUN_CONFIG.levelUpSeconds
            : 0)
        : null;
  } else if (run.finalResupplyDone) resume(run, now);
}
const INGRESS = [
  { x: -34, z: -34 },
  { x: 34, z: -34 },
  { x: -34, z: 34 },
  { x: 34, z: 34 },
  { x: 0, z: -38 },
  { x: 0, z: 38 },
];
function safePoint(w: World, kind: Enemy["kind"], x: number, z: number) {
  const blocks = mapFor(w).blocks,
    { radius, cruise } = ENEMIES[kind];
  return (
    w.players
      .filter((p) => p.hp > 0 && p.connected)
      .every((p) => Math.hypot(x - p.x, z - p.z) >= 16) &&
    !blocked(x, z, radius, cruise, blocks) &&
    !blocked(x, z, radius, supportHeight(x, z, blocks) + cruise, blocks)
  );
}
const SURVIVAL_WAVE_INTERVAL = 120;
const SURVIVAL_WAVE_SIZE = 24;
const SURVIVAL_WAVE_RESERVE_SECONDS = 12;
const SURVIVAL_WAVE_GRACE = 15;
// 8方位のうち対面2か所を一辺4mの三角形にする。残り8枠でも6方向と1組を残す。
// 各要素は方位と接線方向のずれ。障害物で置けない分は従来の円周上で再試行する。
const SURVIVAL_RING = [
  [0, 0],
  [1, 0],
  [3, 0],
  [4, 0],
  [5, 0],
  [7, 0],
  [0, -2],
  [0, 2],
  [2, 0],
  [6, 0],
  [4, -2],
  [4, 2],
] as const;

function survivalSpawnRandom(run: FrontRun) {
  const seed = run.survivalSpawnSeed ?? (run.world.seed ^ 0x8b8b8b8b) >>> 0;
  run.survivalSpawnSeed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return run.survivalSpawnSeed / 4294967296;
}

// Survival uses the walled defense yard. Do not place enemies outside the
// perimeter or within the existing safety distance of any living player.
function survivalSpawnPoint(
  run: FrontRun,
  kinds: Enemy["kind"][],
  avoid: readonly { x: number; z: number }[] = [],
) {
  const players = run.world.players.filter((p) => p.hp > 0 && p.connected);
  if (!players.length) return undefined;
  for (let attempt = 0; attempt < 48; attempt++) {
    const player =
      players[Math.floor(survivalSpawnRandom(run) * players.length)];
    const angle = survivalSpawnRandom(run) * Math.PI * 2;
    const distance = 23 + survivalSpawnRandom(run) * 20;
    const point = {
      x: player.x + Math.cos(angle) * distance,
      z: player.z + Math.sin(angle) * distance,
    };
    if (
      avoid.every(
        (other) => Math.hypot(point.x - other.x, point.z - other.z) >= 8,
      ) &&
      kinds.every((kind, index) => {
        const x = point.x + index * 2.7;
        return (
          Math.abs(x) < 46 &&
          Math.abs(point.z) < 46 &&
          safePoint(run.world, kind, x, point.z)
        );
      })
    )
      return point;
  }
  return undefined;
}

function queueSurvivalWave(run: FrontRun) {
  if (!run.fusion || run.mode !== "survival") return;
  const w = run.world;
  const dedicated = w.front?.survivalBuildVersion === 1;
  const waveSize = dedicated ? SURVIVAL_RING.length : SURVIVAL_WAVE_SIZE;
  // Older saved runs start with the next future wave, rather than replaying
  // every event they missed before this feature was added.
  const index = (run.survivalWaveIndex ??= Math.floor(
    w.time / SURVIVAL_WAVE_INTERVAL,
  ));
  const at = (index + 1) * SURVIVAL_WAVE_INTERVAL;
  if (w.time < at) return;
  if (w.time > at + SURVIVAL_WAVE_GRACE) {
    run.survivalWaveIndex = Math.floor(w.time / SURVIVAL_WAVE_INTERVAL);
    return;
  }
  if (w.time < (run.survivalWaveRetryAt ?? 0)) return;
  const pending = run.pendingSpawns.reduce((sum, p) => sum + p.kinds.length, 0);
  const available = (w.front!.enemyCap ?? 24) - w.enemies.length - pending;
  if (available < 8) {
    run.survivalWaveRetryAt = w.time + 1;
    return;
  }
  const players = w.players.filter((p) => p.hp > 0 && p.connected);
  if (!players.length) return;
  const player = players[Math.floor(survivalSpawnRandom(run) * players.length)];
  const rotation = survivalSpawnRandom(run) * Math.PI * 2;
  const ring = index % 2 === 0;
  const radius = 24 + survivalSpawnRandom(run) * 4;
  const center = ring
    ? player
    : {
        x: player.x + Math.cos(rotation) * radius,
        z: player.z + Math.sin(rotation) * radius,
      };
  const points: { x: number; z: number; kind: Enemy["kind"] }[] = [];
  for (
    let i = 0;
    i < waveSize * 5 && points.length < Math.min(waveSize, available);
    i++
  ) {
    const slot = ring && dedicated ? SURVIVAL_RING[i] : undefined;
    const side = slot?.[1] ?? 0;
    const angle = slot
      ? rotation + (slot[0] * Math.PI) / 4
      : ring
        ? rotation + ((i % waveSize) * Math.PI * 2) / waveSize
        : survivalSpawnRandom(run) * Math.PI * 2;
    const distance = side
      ? radius + 2 * Math.sqrt(3)
      : ring
        ? radius + Math.floor(i / waveSize) * 1.5
        : Math.sqrt(survivalSpawnRandom(run)) * 8;
    const point = {
      x: center.x + Math.cos(angle) * distance - Math.sin(angle) * side,
      z: center.z + Math.sin(angle) * distance + Math.cos(angle) * side,
    };
    const kind: Enemy["kind"] = points.length % 6 === 5 ? "spitter" : "crawler";
    if (
      Math.abs(point.x) >= 46 ||
      Math.abs(point.z) >= 46 ||
      !safePoint(w, kind, point.x, point.z) ||
      points.some((p) => Math.hypot(p.x - point.x, p.z - point.z) < 2.4)
    )
      continue;
    points.push({ ...point, kind });
  }
  if (points.length < 8 && w.time < at + SURVIVAL_WAVE_GRACE) {
    run.survivalWaveRetryAt = w.time + 1;
    return;
  }
  run.survivalWaveRetryAt = undefined;
  run.survivalWaveIndex = index + 1;
  if (points.length && dedicated) {
    // 予告済みの敵と特殊な増援は維持し、次の通常出現だけに間を置く。
    run.nextSpawnAt = Math.max(
      run.nextSpawnAt,
      w.time + FRONT_RUN_CONFIG.spawnWarning + 1.75,
    );
  }
  for (const point of points) {
    run.pendingSpawns.push({
      x: point.x,
      z: point.z,
      at: w.time + FRONT_RUN_CONFIG.spawnWarning,
      kinds: [point.kind],
    });
    event(w, {
      type: "burst",
      silent: true,
      radius: 2,
      x: point.x,
      y: 0.1,
      z: point.z,
    });
  }
}
/** 生存戦の敵の攻撃力。進度で決まる倍率に、経過時間の上乗せを重ねる。 */
function survivalDamage(w: World, clearedStage: number) {
  return (
    stageFor({ stage: w.stage }).damage *
    (w.front?.survivalBuildVersion === 1
      ? frontDedicatedSurvivalScale(w.time).damage
      : frontSurvivalDifficulty(clearedStage).damageScale *
        frontSurvivalTimeScale(w.time).damage)
  );
}
function schedule(run: FrontRun) {
  const w = run.world;
  const enemyCap = w.front!.enemyCap ?? 24;
  const survival = !!run.fusion && run.mode === "survival";
  const waveSize =
    w.front?.survivalBuildVersion === 1
      ? SURVIVAL_RING.length
      : SURVIVAL_WAVE_SIZE;
  if (survival && w.campaignPlan)
    w.campaignPlan.damage = survivalDamage(w, run.clearedStage ?? 0);
  run.pendingSpawns = run.pendingSpawns.filter((pending) => {
    if (pending.at > w.time) return true;
    pending.kinds.forEach((kind, index) => {
      const x = pending.x + index * 2.7;
      if (w.enemies.length >= enemyCap || !safePoint(w, kind, x, pending.z))
        return;
      const e = spawn(w, kind, x, pending.z, "crown", run.spawnIndex++);
      if (e) {
        e.hp *=
          (kind === "bastion" ? 1 : FRONT_RUN_CONFIG.normalHpMultiplier) *
          (survival
            ? w.front?.survivalBuildVersion === 1
              ? frontDedicatedSurvivalScale(w.time).hp
              : frontSurvivalTimeScale(w.time).hp *
                frontSurvivalDifficulty(run.clearedStage ?? 0).hpScale
            : run.fusion
              ? 1 + Math.floor(w.time / 180) * 0.35
              : 1);
        e.maxHp = e.hp;
        e.active = true;
        w.spawned++;
      }
    });
    return false;
  });
  const nextWave =
    ((run.survivalWaveIndex ?? Math.floor(w.time / SURVIVAL_WAVE_INTERVAL)) +
      1) *
    SURVIVAL_WAVE_INTERVAL;
  const normalCap =
    survival &&
    w.time >= nextWave - SURVIVAL_WAVE_RESERVE_SECONDS &&
    w.time <= nextWave + SURVIVAL_WAVE_GRACE
      ? enemyCap - Math.min(waveSize, Math.floor(enemyCap / 3))
      : enemyCap;
  if (
    w.time < run.nextSpawnAt ||
    w.enemies.length +
      run.pendingSpawns.reduce((sum, p) => sum + p.kinds.length, 0) >=
      normalCap
  )
    return;
  run.nextSpawnAt =
    w.time +
    (run.finalResupplyDone ? 7 : w.time < 90 ? 4 : w.time < 210 ? 3.5 : 3) /
      (FRONT_RUN_CONFIG.spawnMultiplier *
        (survival
          ? w.front?.survivalBuildVersion === 1
            ? frontDedicatedSurvivalScale(w.time).spawn
            : frontSurvivalDifficulty(run.clearedStage ?? 0).spawnScale
          : 1));
  // 生存戦は射撃型・飛行型が早く多く混ざり、5分以降は1回に3体ずつ来る。
  const [spitterAt, spitterEvery, hornetAt, hornetEvery] = survival
    ? [60, 4, 150, 5]
    : [120, 6, 210, 8];
  const kinds: Enemy["kind"][] = [
    "crawler",
    w.time >= spitterAt && run.spawnIndex % spitterEvery === 0
      ? "spitter"
      : w.time >= hornetAt && run.spawnIndex % hornetEvery === 0
        ? "hornet"
        : "crawler",
    ...(survival && w.time >= 300 ? (["crawler"] as const) : []),
  ];
  const ingress =
    run.mode === "daily"
      ? [INGRESS[frontDailySeed(run.day) % INGRESS.length]]
      : INGRESS;
  const candidates = survival
    ? []
    : ingress.filter((point) =>
        kinds.every((kind, index) =>
          safePoint(w, kind, point.x + index * 2.7, point.z),
        ),
      );
  const point = survival
    ? survivalSpawnPoint(run, kinds)
    : candidates[run.spawnIndex % candidates.length];
  if (!point) return;
  run.pendingSpawns.push({ ...point, at: w.time + 1.5, kinds });
  kinds.forEach((_, index) =>
    event(w, {
      type: "burst",
      silent: true,
      radius: 2,
      x: point.x + index * 2.7,
      y: 0.1,
      z: point.z,
    }),
  );
}
/** 生存戦だけ BASTION を時間に応じた同時数まで予告・出現させる。防衛・デイリーには出さない。 */
function scheduleBastion(run: FrontRun) {
  const w = run.world,
    { from, every } = BASTION.survival;
  if (
    !run.fusion ||
    run.mode !== "survival" ||
    w.time < (run.bastionAt ?? from)
  )
    return;
  const alive = w.enemies.filter((e) => e.kind === "bastion" && e.hp > 0),
    pending = run.pendingSpawns.filter((p) => p.kinds.includes("bastion"));
  if (
    alive.length + pending.length >= bastionSurvivalCap(w.time) ||
    w.enemies.length +
      run.pendingSpawns.reduce((sum, p) => sum + p.kinds.length, 0) >=
      (w.front!.enemyCap ?? 24)
  )
    return;
  // 生存中・予告中の個体には重ねない。
  const point = survivalSpawnPoint(run, ["bastion"], [...alive, ...pending]);
  if (!point) {
    run.bastionAt = w.time + 1;
    return;
  }
  run.pendingSpawns.push({
    ...point,
    at: w.time + FRONT_RUN_CONFIG.spawnWarning,
    kinds: ["bastion"],
  });
  run.bastionAt = w.time + every;
  event(w, {
    type: "burst",
    silent: true,
    radius: 2,
    x: point.x,
    y: 0.1,
    z: point.z,
  });
}
function spawnBoss(run: FrontRun) {
  if (run.bossId !== null) return;
  if (!run.pendingBoss) {
    const point = INGRESS.find((p) => safePoint(run.world, "boss", p.x, p.z));
    if (!point) return;
    run.pendingBoss = { ...point, at: run.world.time + 1.5 };
    return;
  }
  if (run.world.time < run.pendingBoss.at) return;
  const point = run.pendingBoss;
  if (!safePoint(run.world, "boss", point.x, point.z)) {
    run.pendingBoss = null;
    return;
  }
  const boss = spawn(run.world, "boss", point.x, point.z, "crown", 0);
  if (!boss) return;
  boss.hp = boss.maxHp = 7200 * run.world.scale;
  boss.active = true;
  run.bossId = boss.id;
  run.pendingBoss = null;
  event(run.world, {
    type: "burst",
    silent: true,
    radius: 8,
    x: boss.x,
    y: boss.y + 2,
    z: boss.z,
  });
}
function collectFrontTreasure(run: FrontRun, now: number): boolean {
  const w = run.world;
  if (w.front?.survivalBuildVersion !== 1 || !w.front.chests?.length)
    return false;
  w.front.chests = w.front.chests.filter(
    (item) => !run.collectedChestIds?.includes(item.id),
  );
  const chest = w.front.chests.find((item) =>
    w.players.some(
      (p) =>
        p.connected &&
        p.hp > 0 &&
        Math.hypot(p.x - item.x, p.z - item.z) <= 2.5,
    ),
  );
  if (!chest) return false;
  w.front.chests = w.front.chests.filter((item) => item.id !== chest.id);
  (run.collectedChestIds ??= []).push(chest.id);
  const rewards: Record<string, FrontTreasureReward | null> = {};
  const additionalRewards: Record<string, FrontTreasureReward> = {};
  const branch: Record<string, FrontTreasureBranchState> = {};
  const previews: Record<string, FrontTreasurePreview> = {};
  for (const p of w.players) {
    if (p.hp <= 0 || !run.upgrades[p.id]) continue;
    // 報酬対象で代償の候補が引けるプレイヤーは、両方の中身を先に確定させて見せ、選ばせる（付与は保留）。
    const candidates =
      run.rewardEligible?.[p.id] !== false
        ? getEligibleFrontTradeoffs(run.upgrades[p.id])
        : [];
    if (candidates.length > 0) {
      previews[p.id] = {
        tradeoffCardId: drawTradeoff(
          run.upgrades[p.id],
          { kind: "treasure", id: chest.id },
          `treasure:${chest.id}:${p.id}`,
          candidates,
        ),
        introductory: run.tradeoffIntroShown?.[p.id] !== true,
        random: planFrontTreasureReward(run, p.id, chest.id),
      };
      branch[p.id] = "pending";
      continue;
    }
    const result = awardFrontTreasureReward(run, p.id, chest.id);
    if (result.reward) rewards[p.id] = result.reward;
    if (result.additional) additionalRewards[p.id] = result.additional;
  }
  run.treasure = {
    id: chest.id,
    endsAt: now + FRONT_RUN_CONFIG.treasureSeconds,
    collectedAt: now,
    rewards,
    additionalRewards,
    ...(Object.keys(branch).length ? { branch } : {}),
    ...(Object.keys(previews).length ? { previews } : {}),
  };
  run.phase = "treasure";
  return true;
}

/** 宝箱報酬（ランダム強化。開錠優先の2段階目と代替抽選を含む）の結果を、状態へ反映せずに確定させる。 */
function planFrontTreasureReward(
  run: FrontRun,
  playerId: string,
  chestId: number,
): FrontTreasureRewardPlan | null {
  const w = run.world;
  const p = w.players.find((player) => player.id === playerId);
  if (!p || p.hp <= 0 || !run.upgrades[playerId]) return null;
  const baseRevision = run.upgrades[playerId].revision;
  const awarded = awardFrontTreasureLevel(run.upgrades[playerId], chestId);
  if (awarded) {
    const reward: FrontTreasureReward = {
      kind: "upgrade",
      cardId: awarded.cardId,
      from: awarded.from,
      to: awarded.to,
    };
    const second = awardFrontTreasureLevel(awarded.state, chestId, 2);
    if (second)
      return {
        baseRevision,
        state: second.state,
        reward,
        additional: {
          kind: "upgrade",
          cardId: second.cardId,
          from: second.from,
          to: second.to,
        },
        healAmount: 0,
        coinsAmount: 0,
        buildChanged: true,
      };
    return {
      baseRevision,
      state: awarded.state,
      reward,
      healAmount: 0,
      coinsAmount: 0,
      buildChanged: true,
    };
  }
  const draw = drawFrontTreasureFallback(run.upgrades[playerId]);
  if (draw.heal && p.hp < w.front!.players[playerId].maxHp) {
    const amount = Math.min(
      w.front!.players[playerId].maxHp - p.hp,
      Math.ceil(w.front!.players[playerId].maxHp * 0.25),
    );
    return {
      baseRevision,
      state: draw.state,
      reward: { kind: "heal", amount },
      healAmount: amount,
      coinsAmount: 0,
      buildChanged: false,
    };
  }
  const amount = Math.min(10, 10000 - (run.treasureCoins?.[playerId] ?? 0));
  return {
    baseRevision,
    state: draw.state,
    reward: { kind: "coins", amount },
    healAmount: 0,
    coinsAmount: amount,
    buildChanged: false,
  };
}

/** 先に確定させた宝箱報酬の計画を、状態へそのまま反映する。 */
function commitFrontTreasureReward(
  run: FrontRun,
  playerId: string,
  plan: FrontTreasureRewardPlan,
) {
  run.upgrades[playerId] = plan.state;
  if (plan.healAmount > 0) {
    const p = run.world.players.find((player) => player.id === playerId);
    if (p) p.hp += plan.healAmount;
  }
  if (plan.coinsAmount > 0)
    (run.treasureCoins ??= {})[playerId] =
      (run.treasureCoins?.[playerId] ?? 0) + plan.coinsAmount;
  if (plan.buildChanged) applyBuild(run, playerId);
}

/** 従来の宝箱報酬（ランダム強化。開錠優先の2段階目と代替抽選を含む）を1プレイヤー分付与する。 */
function awardFrontTreasureReward(
  run: FrontRun,
  playerId: string,
  chestId: number,
): {
  reward: FrontTreasureReward | null;
  additional?: FrontTreasureReward;
} {
  const plan = planFrontTreasureReward(run, playerId, chestId);
  if (!plan) return { reward: null };
  commitFrontTreasureReward(run, playerId, plan);
  return plan.additional
    ? { reward: plan.reward, additional: plan.additional }
    : { reward: plan.reward };
}

/** 選択画面で初回説明が表示されたことを記録する（どちらの候補を選んでも次回から出さない）。 */
function markTreasureIntroShown(
  run: FrontRun,
  playerId: string,
  preview: FrontTreasurePreview | undefined,
) {
  if (preview?.introductory)
    (run.tradeoffIntroShown ??= {})[playerId] = true;
}

function resolveFrontTreasureBranchRandom(run: FrontRun, playerId: string) {
  const treasure = run.treasure;
  if (!treasure) return;
  const preview = treasure.previews?.[playerId];
  markTreasureIntroShown(run, playerId, preview);
  // 見せた中身どおりに付与する。状態が計画時点から動いていたら引き直す。
  if (
    preview?.random &&
    run.upgrades[playerId]?.revision === preview.random.baseRevision
  ) {
    commitFrontTreasureReward(run, playerId, preview.random);
    if (preview.random.reward)
      treasure.rewards[playerId] = preview.random.reward;
    if (preview.random.additional)
      (treasure.additionalRewards ??= {})[playerId] =
        preview.random.additional;
  } else {
    const result = awardFrontTreasureReward(run, playerId, treasure.id);
    if (result.reward) treasure.rewards[playerId] = result.reward;
    if (result.additional)
      (treasure.additionalRewards ??= {})[playerId] = result.additional;
  }
  if (treasure.branch) treasure.branch[playerId] = "random";
}

/** 未選択のまま宝箱フェーズが終わるプレイヤーは、デフォルトでランダム強化を付与する。 */
function resolvePendingTreasureBranches(run: FrontRun) {
  if (!run.treasure?.branch) return;
  for (const [playerId, state] of Object.entries(run.treasure.branch))
    if (state === "pending") resolveFrontTreasureBranchRandom(run, playerId);
}

export function chooseFrontTreasureBranch(
  run: FrontRun,
  id: string,
  request: FrontTreasureBranchDecision,
): boolean {
  if (
    run.world.front?.survivalBuildVersion !== 1 ||
    request.runId !== run.world.run ||
    (request.branch !== "random" && request.branch !== "tradeoff") ||
    run.phase !== "treasure" ||
    !run.treasure ||
    run.treasure.id !== request.treasureId ||
    run.treasure.branch?.[id] !== "pending" ||
    run.rewardEligible?.[id] === false ||
    !run.world.players.some((p) => p.id === id && p.connected && p.hp > 0)
  )
    return false;
  if (request.branch === "tradeoff") {
    // 中身は開封時点で確定済み。選ぶ＝そのまま取得する。
    // 候補が引けなくなっていたら、空振り防止としてランダム強化で解決する。
    const preview = run.treasure.previews?.[id];
    markTreasureIntroShown(run, id, preview);
    const cardId = preview?.tradeoffCardId ?? null;
    const next = cardId
      ? acceptFrontTradeoff(run.upgrades[id], cardId)
      : null;
    if (!next || !cardId) {
      resolveFrontTreasureBranchRandom(run, id);
      return true;
    }
    run.upgrades[id] = next;
    applyBuild(run, id);
    (run.tradeoffOffers ??= []).push({
      id: `treasure:${run.treasure.id}:${id}`,
      source: { kind: "treasure", id: run.treasure.id },
      playerId: id,
      cardId,
      introductory: preview?.introductory ?? false,
      result: "accepted",
    });
    (run.treasure.tradeoffRewards ??= {})[id] = cardId;
    run.treasure.branch[id] = "tradeoff";
    return true;
  }
  resolveFrontTreasureBranchRandom(run, id);
  return true;
}
function conclude(run: FrontRun, win: boolean, reason: string) {
  const allowed = Object.keys(run.rewardEligible ?? {}).filter(
    (id) => run.rewardEligible?.[id],
  );
  const allocation = run.supportRewards
    ? supportRewardAllocation(run.world, run.supportRewards, allowed)
    : undefined;
  if (run.supportRewards && allocation) run.supportRewards.settled = allocation;
  resolvePendingTreasureBranches(run);
  run.treasure = undefined;
  for (const offer of run.tradeoffOffers ?? []) offer.result ??= "ineligible";
  if (run.world.front?.survivalBuildVersion === 1) run.world.front.chests = [];
  finish(run.world, win, reason);
  if (run.fusion && run.mode === "survival")
    finalizeFrontSurvivalRewards(
      run.world,
      run.clearedStage ?? 0,
      allowed,
      allocation?.counts,
    );
  run.phase = win ? "victory" : "defeat";
  run.metrics.endedAt = run.world.time;
}
/** Explicit room exit forfeits this sortie; socket loss does not. */
export function forfeitFrontRunPlayer(run: FrontRun, id: string) {
  if (run.fusion && run.mode === "survival" && run.rewardEligible)
    run.rewardEligible[id] = false;
  for (const offer of run.tradeoffOffers ?? [])
    if (offer.playerId === id) offer.result ??= "ineligible";
}
/** ソロの生存戦だけ、1分以降に任意帰還できる。協力戦は全滅まで継続。 */
export function returnFrontRun(run: FrontRun): boolean {
  if (
    !run.fusion ||
    run.mode !== "survival" ||
    run.world.players.length !== 1 ||
    run.world.time < 60 ||
    (run.phase !== "combat" && run.phase !== "boss" && run.phase !== "treasure")
  )
    return false;
  conclude(run, true, "生存作戦から帰還しました");
  return true;
}
function openFrontRunSelections(run: FrontRun, now: number) {
  const w = run.world;
  if (run.phase === "combat" || run.phase === "boss") {
    Object.keys(run.upgrades).forEach((id) => openOwed(run, id));
    if (Object.values(run.upgrades).some((s) => s.offer)) {
      run.phase = "selection";
      if (w.front?.survivalBuildVersion === 1)
        run.levelUpAt = Object.fromEntries(
          Object.entries(run.upgrades)
            .filter(([, state]) => state.offer?.kind === "additional")
            .map(([id]) => [id, now]),
        );
      run.selectionDeadline =
        w.players.length > 1
          ? now +
            FRONT_RUN_CONFIG.selectionSeconds +
            (w.front?.survivalBuildVersion === 1
              ? FRONT_RUN_CONFIG.levelUpSeconds
              : 0)
          : null;
    }
  }
}

/** now は単調な秒。協力では切断・停止後も同じ期限を保持する。 */
export function stepFrontRun(
  run: FrontRun,
  inputs: Record<string, Input> = {},
  dt = 0.05,
  now = 0,
): FrontRun {
  if (!run.world.front?.growthVersion)
    return legacy.stepFrontRun(
      run as unknown as legacy.FrontRun,
      inputs,
      dt,
      now,
    ) as unknown as FrontRun;
  if (
    !Number.isFinite(dt) ||
    dt <= 0 ||
    !Number.isFinite(now) ||
    run.phase === "victory" ||
    run.phase === "defeat"
  )
    return run;
  if (
    run.fusion &&
    run.mode === "survival" &&
    run.returnAt !== undefined &&
    now >= run.returnAt
  ) {
    conclude(run, true, "出撃から60分が経過したため、生存作戦から帰還しました");
    return run;
  }
  if (run.phase === "treasure") {
    if (run.treasure) {
      const pending = Object.values(run.treasure.branch ?? {}).includes(
        "pending",
      );
      const collectedAt =
        run.treasure.collectedAt ??
        run.treasure.endsAt - FRONT_RUN_CONFIG.treasureSeconds;
      const limit = pending
        ? Math.max(
            run.treasure.endsAt,
            collectedAt + FRONT_RUN_CONFIG.treasureChoiceSeconds,
          )
        : run.treasure.endsAt;
      if (now < limit) return run;
      resolvePendingTreasureBranches(run);
    }
    run.treasure = undefined;
    run.phase = run.finalResupplyDone ? "boss" : "combat";
    collectFrontXp(run.world);
    updateRights(run);
    openFrontRunSelections(run, now);
  }
  if (run.phase === "selection") {
    if (run.selectionDeadline !== null && now >= run.selectionDeadline) {
      for (const id of Object.keys(run.upgrades))
        for (let count = 0; count < frontPickLimit(run.upgrades[id]); count++) {
          const offer = run.upgrades[id].offer;
          if (!offer) break;
          chooseFrontUpgrade(
            run,
            id,
            {
              runId: run.world.run,
              offerId: offer.id,
              revision: offer.revision,
              requestId: frontAutomaticRequestId(
                run.upgrades[id].processedRequestIds,
              ),
              cardId: offer.defaultCardId,
            },
            now,
            true,
          );
        }
    }
    return run;
  }
  if (now < run.resumeUntil) return run;
  const w = run.world,
    boundary =
      run.fusion && run.mode === "survival"
        ? undefined
        : FRONT_RUN_CONFIG.selectionBoundaries[run.boundaryIndex];
  const timeout = run.fusion && run.mode === "survival" ? 3600 : 540;
  if (w.time >= timeout - 1e-8) {
    w.time = timeout;
    conclude(
      run,
      !!run.fusion && run.mode === "survival",
      "制限時間に到達しました",
    );
    return run;
  }
  if (boundary !== undefined && w.time >= boundary - 1e-8) {
    w.time = boundary;
    resupply(run, boundary, now);
    return run;
  }
  if (activateTradeoffOffers(run)) return run;
  if (run.finalResupplyDone) spawnBoss(run);
  queueSurvivalWave(run);
  schedule(run);
  scheduleBastion(run);
  bindSupportRewards(w, run.supportRewards);
  const previousTime = w.time;
  step(
    w,
    inputs,
    Math.min(0.1, dt, (boundary ?? Infinity) - w.time, timeout - w.time),
  );
  scheduleSurvivalBoss(run, previousTime);
  if (run.supportRewards) sampleSupportRewards(w, run.supportRewards);
  if (w.phase === "battle" && collectFrontTreasure(run, now)) return run;
  collectFrontXp(w);
  updateRights(run);
  run.metrics.maxEnemies = Math.max(run.metrics.maxEnemies, w.enemies.length);
  if (
    w.phase === "defeat" ||
    !w.players.some(
      (p) =>
        p.hp > 0 &&
        (run.fusion && run.mode === "survival" ? true : p.connected),
    )
  )
    conclude(run, false, "全員が倒れました");
  else if (w.defense && w.defense.armory.hp <= 0)
    conclude(run, false, "防衛対象が破壊されました");
  else if (
    run.bossId !== null &&
    !w.enemies.some((e) => e.id === run.bossId && e.hp > 0)
  )
    conclude(run, true, "最終大型撃破");
  else if (boundary !== undefined && w.time >= boundary - 1e-8) {
    w.time = boundary;
    resupply(run, boundary, now);
  }
  openFrontRunSelections(run, now);
  if (run.phase === "combat" || run.phase === "boss")
    activateTradeoffOffers(run);
  return run;
}
/** 各クライアントへの情報は自身の候補だけ。内部乱数・他人の候補を渡さない。 */
export function getFrontRunView(run: FrontRun, id: string) {
  if (!run.world.front?.growthVersion) {
    const old = legacy.getFrontRunView(run as unknown as legacy.FrontRun, id);
    return {
      ...old,
      clearedStage: 0,
      weaponLevel: 1,
      rewardCount: 0,
      rewardEligible: false,
      supportRewardEligible: false,
      rewardPolicy: "individual-v1" as const,
      maxPicks: 7,
      growthVersion: 1,
      returnAt: null as number | null,
      treasure: null as {
        id: number;
        endsAt: number;
        reward: FrontTreasureReward | null;
        additionalReward?: FrontTreasureReward;
        tradeoffCardId?: FrontTradeoffId | null;
      } | null,
      treasureBranch: null as FrontTreasureBranchState | null,
      treasureChoice: null as {
        tradeoffCardId: FrontTradeoffId | null;
        randomReward: FrontTreasureReward | null;
        randomAdditional?: FrontTreasureReward;
        introductory: boolean;
      } | null,
      tradeoffPending: false,
      tradeoffs: undefined as readonly FrontTradeoffId[] | undefined,
      tradeoffOffer: null as {
        id: string;
        cardId: FrontTradeoffId;
        introductory: boolean;
      } | null,
      treasureCoins: 0,
      levelUpAt: null as number | null,
      levels: { ...createFrontUpgradeState("view", 0).levels, ...old.levels },
    };
  }
  const s = run.upgrades[id],
    r = run.world.front!.players[id];
  if (!s || !r) throw new RangeError("参加者が見つかりません");
  const offer = s.offer;
  const tradeoff = availableTradeoffOffer(run, id);
  const allocation = run.supportRewards
    ? supportRewardAllocation(
        run.world,
        run.supportRewards,
        Object.keys(run.rewardEligible ?? {}).filter(
          (owner) => run.rewardEligible?.[owner],
        ),
      )
    : undefined;
  return {
    phase: run.phase,
    clearedStage: run.clearedStage ?? 0,
    weaponLevel: frontSurvivalWeaponLevel(run.clearedStage ?? 0),
    rewardCount: allocation
      ? (allocation.counts[id] ?? 0)
      : frontSurvivalRewardCount(
          run.world.time,
          run.world.players.find((p) => p.id === id)?.kills ?? 0,
        ),
    // コインと宝箱分の既存受領条件は変更しない。新しい資格は武器枠だけに適用する。
    rewardEligible: run.rewardEligible?.[id] ?? false,
    supportRewardEligible:
      (run.rewardEligible?.[id] ?? false) &&
      (!allocation || !!allocation.eligible[id]),
    rewardPolicy: run.supportRewards
      ? ("team-v1" as const)
      : ("individual-v1" as const),
    maxPicks: frontPickLimit(s),
    growthVersion: run.fusion ? 3 : 2,
    returnAt: run.returnAt ?? null,
    treasure: run.treasure
      ? {
          id: run.treasure.id,
          endsAt: run.treasure.endsAt,
          reward: run.treasure.rewards[id] ?? null,
          additionalReward: run.treasure.additionalRewards?.[id],
          tradeoffCardId: run.treasure.tradeoffRewards?.[id] ?? null,
        }
      : null,
    treasureBranch: run.treasure?.branch?.[id] ?? null,
    treasureChoice:
      run.treasure?.branch?.[id] === "pending" &&
      run.treasure.previews?.[id]
        ? {
            tradeoffCardId: run.treasure.previews[id].tradeoffCardId,
            randomReward: run.treasure.previews[id].random?.reward ?? null,
            randomAdditional: run.treasure.previews[id].random?.additional,
            introductory: run.treasure.previews[id].introductory,
          }
        : null,
    tradeoffPending: frontTradeoffPending(run),
    tradeoffs: s.tradeoffs,
    tradeoffOffer:
      tradeoff?.introductory !== undefined &&
      getEligibleFrontTradeoffs(s).includes(tradeoff.cardId)
        ? {
            id: tradeoff.id,
            cardId: tradeoff.cardId,
            introductory: tradeoff.introductory,
          }
        : null,
    treasureCoins: run.treasureCoins?.[id] ?? 0,
    levelUpAt:
      offer?.kind === "additional" ? (run.levelUpAt?.[id] ?? null) : null,
    mode: run.mode,
    day: run.day,
    combatTime: run.world.time,
    xp: run.world.front!.xp,
    nextXpThreshold:
      s.picks >= frontPickLimit(s) ||
      (run.fusion && !getEligibleFrontUpgrades(s).length)
        ? null
        : playerXpThreshold(run, s, s.rightsGranted),
    picks: s.picks,
    levels: { ...s.levels },
    ...(s.elementOrder ? { elementOrder: s.elementOrder } : {}),
    evolved: [...r.evolved],
    maxHp: r.maxHp,
    maxChain: r.maxChain,
    rightsPending:
      run.fusion && !getEligibleFrontUpgrades(s).length
        ? 0
        : s.rightsGranted - s.rightsSpent,
    rerollsRemaining: s.rerollsRemaining,
    canReroll: canRerollFrontUpgrade(s),
    selectionDeadline: run.selectionDeadline,
    resumeUntil: run.resumeUntil,
    bossId: run.bossId,
    spawnWarnings: [
      ...run.pendingSpawns.flatMap((pending) =>
        pending.kinds.map((_, index) => ({
          x: pending.x + index * 2.7,
          z: pending.z,
          at: pending.at,
          radius: 2,
        })),
      ),
      ...(run.pendingBoss ? [{ ...run.pendingBoss, radius: 6 }] : []),
    ],
    offer: offer
      ? {
          id: offer.id,
          revision: offer.revision,
          kind: offer.kind,
          cardIds: [...offer.cardIds],
          defaultCardId: offer.defaultCardId,
        }
      : null,
  };
}
export type FrontRunView = ReturnType<typeof getFrontRunView>;
