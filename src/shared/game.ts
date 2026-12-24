import {
  FRONT_TRADEOFFS,
  frontDirectionalArmor,
  frontLongAimDamage,
  frontTradeoffWalkSpeed,
  frontTradeoffMultiplier,
  hasFrontTradeoff,
} from "./front-tradeoffs";
import {
  createBuddyBattleState,
  equipBattleBuddy,
  tickBuddyCombat,
  buddyDamageMultiplier,
  buddyMoveMultiplier,
  buddyEvadeCooldownMultiplier,
  buddyTauntTarget,
  creditAllyHeal,
  creditOwnerDamage,
  openMedicPool,
  resetBuddyBudget,
  type BuddyBattleState,
} from "./buddy-combat";
import { BUDDY_LINK_ENABLED } from "./balance-config";
import { activeEnemyHpScaling } from "./enemy-hp-scaling";
import { buddyFollowTarget } from "./buddy-follow";
import { buddyLevel, type BuddyId } from "./buddy-progression";
import type { Block } from "./map-blocks";
import { cancelOmega } from "./catena-omega";
import {
  beginFrontShot,
  frontManualHit,
  frontShotVisual,
  type FrontShotVisual,
  frontDodgeEnded,
  frontReloadStarted,
  frontCombatTradeoffs,
  tickFrontEffects,
  frontEnemyFrozen,
  recordFrontKill,
  type FrontBattleState,
} from "./front-combat";
import {
  rebuildManualHit,
  recordRebuildKill,
  type RebuildCombatState,
  type RebuildAttribution,
} from "./rebuild-combat";
import { stepCalyx, stepPollen, advancePollen } from "./calyx";
import {
  HOUND_VOLLEY_SPREADS,
  HOUND_VOLLEY_SPEED,
  HOUND_VOLLEY_GRAVITY,
  HOUND_VOLLEY_TARGET_HEIGHT,
} from "./hound-volley";
import {
  BASTION,
  bastionDamage,
  bastionGuard,
  bastionShot,
  bastionSpikes,
  createBastion,
  stepBastion,
} from "./bastion";
import { noteSupportRewardAction } from "./front-support-rewards";
import { raisingAssist, raisingHit, raisingShot } from "./raising-meter";
import {
  HARROW,
  stepHarrow,
  stepHarrowMissiles,
  staggerHarrow,
} from "./harrow";
import { isRock, rockHeight, rockRay } from "./rock";
import {
  enemySize,
  enemyStatSize,
  enemySpeedFactor,
  spawnSize,
} from "./enemy-size";
import {
  defenseTarget,
  defenseSpawn,
  finishDefenseTick,
  type DailyDefense,
} from "./daily-defense";
import {
  settings,
  rollWeapon,
  type Accessory,
  type NewWeapon,
  type Skill,
} from "./progression";
import {
  maxHp,
  recoveryWait,
  switchTime,
  soloBeginWave,
  soloSpawnAndProgress,
  soloDrop,
  collectSolo,
  endSoloTick,
  initSolo,
  type SoloProgression,
} from "./solo-progression";
import {
  groundHeight,
  landingHeight,
  supportHeight,
  terrainProps,
  terrainBlocked,
  terrainRay,
  WALK_STEP,
} from "./terrain";
import { ARENA_X, ARENA_Z, MAP_SCALE } from "./arena";
import { MAX_PITCH } from "./aim";
import {
  queueFoundrySpawn,
  cutPendingFoundrySpawn,
  flushFoundrySpawns,
  pendingFoundryCount,
  type FoundrySpawnBatch,
} from "./foundry-spawning";
import { STRUCTURE_TIMING } from "./structure-timing";
import { FOUNDRY_ATTACKS } from "./foundry-defs";
import {
  cancelFoundryAttack,
  releaseFoundryGroundHit,
  stepFoundryAttack,
  type FoundryAttackState,
} from "./foundry-attacks";
import { insidePleatStrike, pleatStrike } from "./pleat-strike";
import {
  initWorm,
  moveWorm,
  wormNodes,
  WORM_BODY_COUNT,
  placeWormOnGround,
  type WormNode,
} from "./worm";
import {
  CAVE_BLOCKS,
  CAVE_NODES,
  caveBlocked,
  caveRay,
  caveCeiling,
} from "./cave";
import {
  mapFor,
  stageFor,
  validStage,
  troopAt,
  troopCount,
  type BossForm,
  type Wave,
} from "./stages";
import { pursuitDirection, specialMotion } from "./enemy-motion";
import {
  selectStructureTarget,
  clusterPoint,
  foundryPhase,
} from "./structure-ai";
import {
  BLOCKS,
  ENEMIES,
  RAY_MIN_FLIGHT_HEIGHT,
  RAY_MAX_FLIGHT_HEIGHT,
  LIMITS,
  STARTERS,
  WEAPONS,
  POWER,
  ROLL,
  ROLLS,
  LOWER_IS_BETTER,
  LR_QUALITY,
  TIER_QUALITY,
  quality,
  stats,
  EFFECT_POOLS,
  reloadDuration,
  WAVE_INTERVAL,
  MOVE_SPEED,
  EVADE_DURATION,
  WEAPON_SWITCH_DURATION,
  WEAPON_SWITCH_RESUME,
  HEAVY_HIT_DURATION,
  rollRewardKind,
  HEAL_RADIUS,
  type Family,
  type Kind,
  type Weapon,
} from "./defs";
import {
  ENEMY_REPORT_NAMES,
  enemyReportId,
  type EnemyReportId,
} from "./enemy-identity";
import {
  ANOMALY_BOSS_IDS,
  ANOMALY_MAX_BOSS,
  ANOMALY_MAX_TOTAL,
  ANOMALY_SKILLS,
  anomalySkillForReport,
  anomalyStageInternal,
  validAnomalyStage,
  type AnomalySkillId,
  type AnomalyStageId,
  type AnomalyTestAction,
  type AnomalyTestDifficulty,
  type AnomalyTestLoadout,
  type AnomalyTestMode,
  type AnomalyTestStance,
} from "./anomaly-test";
import {
  anomalyTestActiveSkill,
  anomalyTestArmSkill,
  anomalyTestBeginSkill,
  anomalyTestCompleteSkill,
  anomalyTestEnemyId,
  anomalyTestDesiredSkill,
  anomalyTestMoveTarget,
  anomalyTestMovement,
  anomalyTestSkillArmed,
  anomalyTestStance,
  resetAnomalyTestAi,
} from "./anomaly-test-ai";
export type {
  AnomalySkillId,
  AnomalyStageId,
  AnomalyTestAction,
  AnomalyTestDifficulty,
  AnomalyTestLoadout,
  AnomalyTestMode,
  AnomalyTestStance,
} from "./anomaly-test";
export interface Input {
  buddySkill?: boolean;
  buddyCharge?: boolean;
  mx: number;
  mz: number;
  yaw: number;
  pitch: number;
  fire: boolean;
  reload: boolean;
  dodge: boolean;
  jump?: boolean;
  swap: boolean;
  revive: boolean;
  seq: number;
  // New clients send camera angles; omitted on older clients/direct simulation inputs.
  cameraAim?: boolean;
}
export const neutral = (): Input => ({
  mx: 0,
  mz: 0,
  yaw: 0,
  pitch: 0,
  fire: false,
  reload: false,
  dodge: false,
  jump: false,
  swap: false,
  revive: false,
  seq: 0,
});
export interface Player {
  verticalSpeed?: number;
  jumpHeld?: boolean;
  reloadSlots?: number[];
  y?: number; // Authoritative feet altitude; absent legacy snapshots mean zero.
  id: string;
  /** Stable squad colour, assigned by the authority; optional for old snapshots. */
  accentSlot?: number;
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  hp: number;
  down: number;
  revive: number;
  weapons: Weapon[];
  slot: number;
  ammo: number[];
  reload: number;
  cool: number;
  evade: number;
  evadeCd: number;
  swapCd: number;
  /** Solo progression only; animation maps this duration onto the existing clip. */
  swapDuration?: number;
  swapResume?: number;
  heavyHit?: number;
  kills: number;
  connected: boolean;
  ack: number;
  hurt: number;
  safe: number;
}
export interface Enemy extends WormNode {
  omega?: import("./catena-omega").OmegaState;
  omegaReadyAt?: number;
  pleat?: import("./pleat-locomotion").PleatState;
  harrow?: import("./harrow").HarrowAttack;
  harrowAirborne?: boolean;
  harrowSwitchAt?: number;
  harrowAirDamage?: number;
  calyx?: import("./calyx").CalyxAttack;
  bastion?: import("./bastion").BastionState;
  foundry?: FoundryAttackState;
  pollenReadyAt?: number;
  defenseAggroUntil?: number;
  size?: number; // Fixed at spawn and replicated in authoritative snapshots.
  /** バディ由来の弱点露出の期限（world time）。期限内は被ダメ×1.15。 */
  weakUntil?: number;
  /** バディ由来の減速の期限と倍率。期限内は追跡移動の速度へ倍率を掛ける。 */
  slowUntil?: number;
  slowFactor?: number;
  foundryTriggered?: boolean;
  foundrySource?: number;
  targetId?: string;
  navigation?: { until: number; point: { x: number; z: number } };
  lunge?: number;
  lungeWait?: number;
  phase?: 1 | 2 | 3;
  fabrication?: number;
  fractured?: boolean;
  active?: boolean;
  steerUntil?: number;
  steerAngle?: number;
  wallCooldown?: number;
  wallYaw?: number;
  perch?: number;
  jump?: number;
  jumpFrom?: number;
  jumpWait?: number;
  flightUntil?: number;
  flightHeight?: number;
  segments?: WormNode[];
  id: number;
  kind: keyof typeof ENEMIES;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  cool: number;
  wind: number;
  tx: number;
  ty?: number;
  tz: number;
  hurt: number;
}
export interface Projectile {
  frontShot?: number;
  frontSlot?: number;
  style?: "stake" | "laser" | "pollen" | "bastion" | "barrage";
  id: number;
  x: number;
  z: number;
  y: number;
  dx: number;
  dz: number;
  dy: number;
  life: number;
  owner: string;
  damage: number;
  rocket: boolean;
  // Captured when fired, so switching weapons cannot change an airborne rocket.
  chain?: boolean;
  gravity?: number;
  // Absent on rounds from before weapons had their own blast; those read as the
  // original rocket's 6.5m and report as rocket.
  radius?: number;
  family?: Family;
}
export interface Event {
  /** Ordered primary then secondary elements, captured at manual fire time. */
  frontShotVisual?: FrontShotVisual;
  frontWallImpact?: true;
  /** バディの発射点/足元の表示。生存の属性状態とは分離する。 */
  buddyEffect?: "attack" | "fire" | "none" | "ice" | "lightning";
  /** Keep the visual event without a combat sound (ANOMALY arrival cues). */
  silent?: boolean;
  frontEffect?:
    | "ricochet"
    | "interceptor"
    | "mine"
    | "mine-set"
    | "blast"
    | "burn"
    | "freeze"
    | "chain-lightning";
  duration?: number;
  rebuild?: RebuildAttribution;
  id: number;
  type:
    | "shot"
    | "hit"
    | "burst"
    | "kill"
    | "down"
    | "revive"
    | "acid"
    | "heal"
    | "calyxSlam";
  // Damage dealt, on hit and kill events, for the floating numbers.
  amount?: number;
  /** BASTION: rapid resistance or armor strength (1-3). */
  guard?: number;
  guardKind?: "rapid" | "armor" | "open";
  // On a shot: the round ended on a wall or a body rather than running out of
  // range. Carried here because two weapons of the same family can be equipped
  // at once, and the family alone cannot say which one fired.
  stopped?: boolean;
  radius?: number;
  // The family, not the kind: a derivative reuses its family's sound and tracer.
  weapon?: Family;
  // Preserve hit material even when the target dies before the next snapshot.
  enemyKind?: Enemy["kind"];
  x: number;
  z: number;
  y: number;
  tx?: number;
  tz?: number;
  ty?: number;
  owner?: string;
}
export interface Drop {
  type?: "weapon" | "heal" | "powder";
  born?: number;
  fromX?: number;
  fromZ?: number;
  id: string;
  x: number;
  z: number;
  owner: string;
  weapon: Weapon;
}
export interface World {
  buddies?: BuddyBattleState;
  /** Public, temporary P1a combat data only; private offers live outside World. */
  rebuild?: RebuildCombatState;
  front?: FrontBattleState;
  campaignPlan?: import("./stages").StagePlan;
  harrowMissiles?: import("./harrow").HarrowMissile[];
  pollen?: import("./calyx").PollenCloud[];
  defense?: DailyDefense;
  anomalyTest?: AnomalyTestState;
  training?: boolean;
  tutorialStage?: boolean;
  solo?: SoloProgression;
  foundrySpawns?: FoundrySpawnBatch[];
  foundrySpawned?: number;
  stage?: number;
  run: string;
  seed: number;
  time: number;
  phase: "lobby" | "battle" | "victory" | "defeat";
  players: Player[];
  enemies: Enemy[];
  projectiles: Projectile[];
  events: Event[];
  drops: Drop[];
  pending: Record<string, Weapon[]>;
  rewards: Record<string, Weapon[]>;
  wave: number;
  spawned: number;
  waveKills: number;
  nextSpawn: number;
  waveAt: number;
  waveClearAt: number | null;
  serial: number;
  eventSerial: number;
  enemyOrdinal?: number;
  totalKills: number;
  scale: number;
  reason: string;
}
export interface AnomalyTestEnemySetting {
  count: number;
  action: AnomalyTestAction;
  skill?: AnomalySkillId;
  sequence?: AnomalySkillId[];
  stance?: AnomalyTestStance;
  pendingCount?: number;
  pendingAction?: AnomalyTestAction;
  pendingSkill?: AnomalySkillId;
  pendingSequence?: AnomalySkillId[];
  pendingStance?: AnomalyTestStance;
}
export interface AnomalyTestMetrics {
  frameMs: number[];
  damage: number;
  blocked: number;
  kills: number;
  elapsed: number;
}
export interface AnomalyTestResult {
  seed: number;
  mode: AnomalyTestMode;
  stage: AnomalyStageId;
  difficulty: AnomalyTestDifficulty;
  loadout: AnomalyTestLoadout;
  signature: string;
  changed: boolean;
  metrics: AnomalyTestMetrics & { p95: number };
  reason: string;
}
export interface AnomalyTestState {
  buddyId?: BuddyId;
  mode: AnomalyTestMode;
  stage: AnomalyStageId;
  difficulty: AnomalyTestDifficulty;
  loadout: AnomalyTestLoadout;
  seed: number;
  baseSeed: number;
  initialized: boolean;
  enemies: Record<EnemyReportId, AnomalyTestEnemySetting>;
  ai: Record<number, import("./anomaly-test-ai").AnomalyTestAiState>;
  metrics: AnomalyTestMetrics;
  conditionsChanged: boolean;
  weapons?: Weapon[];
  levels?: Record<Skill, number>;
  accessory?: Accessory;
  lastResult?: AnomalyTestResult;
  previousResult?: AnomalyTestResult;
}
export interface AnomalyTestConfig {
  buddyId?: BuddyId;
  mode?: AnomalyTestMode;
  stage?: AnomalyStageId;
  difficulty?: AnomalyTestDifficulty;
  loadout?: AnomalyTestLoadout;
  seed?: number;
  weapons?: Weapon[];
  levels?: Record<Skill, number>;
  accessory?: Accessory;
  enemies?: Partial<Record<EnemyReportId, Partial<AnomalyTestEnemySetting>>>;
}
export const ANOMALY_TEST_LIMIT = ANOMALY_MAX_TOTAL;

function createAnomalyTestMetrics(): AnomalyTestMetrics {
  return { frameMs: [], damage: 0, blocked: 0, kills: 0, elapsed: 0 };
}

function createAnomalyTestSettings(
  config?: AnomalyTestConfig,
): AnomalyTestState["enemies"] {
  const settings = Object.fromEntries(
    (Object.keys(ENEMY_REPORT_NAMES) as EnemyReportId[]).map((id) => [
      id,
      { count: 0, action: "free" as const },
    ]),
  ) as AnomalyTestState["enemies"];
  settings.crawler = { ...settings.crawler, count: 1 };
  for (const [id, override] of Object.entries(config?.enemies ?? {}) as [
    EnemyReportId,
    Partial<AnomalyTestEnemySetting>,
  ][]) {
    const current = settings[id];
    if (!current) throw Error("このANOMALYは現在テスト対象外です");
    settings[id] = { ...current, ...structuredClone(override) };
  }
  return settings;
}

function normalizeAnomalyTestConfig(
  seed: number,
  config: AnomalyTestConfig,
): Required<
  Pick<AnomalyTestConfig, "mode" | "stage" | "difficulty" | "loadout" | "seed">
> {
  const stage = config.stage ?? 1;
  if (!validAnomalyStage(stage))
    throw Error("強さの基準はST1〜25、3-A、15-Aから指定してください");
  const difficulty = config.difficulty ?? "normal";
  if (difficulty !== "normal" && difficulty !== "hard")
    throw Error("難易度は通常またはハードを指定してください");
  const mode = config.mode ?? "observe";
  if (mode !== "observe" && mode !== "live")
    throw Error("モードは観察または実戦を指定してください");
  const loadout = config.loadout ?? "standard";
  if (loadout !== "standard" && loadout !== "armory")
    throw Error("装備は基準装備または開発者兵舎の装備を指定してください");
  return { mode, stage, difficulty, loadout, seed: config.seed ?? seed };
}

export function initAnomalyTest(w: World, config: AnomalyTestConfig = {}) {
  const normalized = normalizeAnomalyTestConfig(w.seed, config);
  const internal = anomalyStageInternal(normalized.stage);
  w.stage = internal.stage;
  initSolo(
    w,
    internal.soloStage,
    normalized.difficulty === "hard" ? "medium" : "normal",
    true,
    config.levels ?? { hp: 0, aim: 0, move: 0, swap: 0 },
    config.accessory,
  );
  w.seed = normalized.seed;
  w.anomalyTest = {
    ...normalized,
    buddyId: config.buddyId,
    baseSeed: normalized.seed,
    initialized: false,
    enemies: createAnomalyTestSettings(config),
    ai: {},
    metrics: createAnomalyTestMetrics(),
    conditionsChanged: false,
    weapons: config.weapons ? structuredClone(config.weapons) : undefined,
    levels: config.levels ? { ...config.levels } : undefined,
    accessory: config.accessory ? { ...config.accessory } : undefined,
  };
  for (const [id, setting] of Object.entries(w.anomalyTest.enemies) as [
    EnemyReportId,
    AnomalyTestEnemySetting,
  ][]) {
    if (setting.pendingCount === undefined)
      setting.pendingCount = setting.count;
    if (setting.action === "repeat" && !setting.skill)
      setting.skill = ANOMALY_SKILLS[id][0]?.id;
    if (setting.action === "sequence" && !setting.sequence)
      setting.sequence = ANOMALY_SKILLS[id].map((entry) => entry.id);
  }
  validateAnomalyTestCounts(w);
}

export function createAnomalyTestWorld(
  seed: number,
  config: AnomalyTestConfig = {},
) {
  const stage = config.stage ?? 1;
  const internal = validAnomalyStage(stage)
    ? anomalyStageInternal(stage)
    : { stage: 1, soloStage: 1 };
  const w = createWorld(crypto.randomUUID(), seed, internal.stage);
  initAnomalyTest(w, { ...config, seed });
  const weapons =
    w.anomalyTest!.loadout === "armory" && w.anomalyTest!.weapons?.length
      ? w.anomalyTest!.weapons
      : STARTERS.slice(0, 2);
  const player = addPlayer(w, "solo", weapons);
  player.x = 0;
  player.z = 8;
  player.y = supportHeight(player.x, player.z, mapFor(w).blocks);
  if (config.buddyId) {
    w.buddies = createBuddyBattleState(w);
    equipBattleBuddy(w.buddies, player, config.buddyId, buddyLevel({ xp: 0, breakthrough: 0 }));
  }
  return w;
}

export function anomalyTestCurrentCount(w: World, id: EnemyReportId): number {
  return w.enemies.filter(
    (e) => e.foundrySource === undefined && enemyReportId(e) === id,
  ).length;
}

export function anomalyTestTotalCount(w: World): number {
  return w.enemies.length;
}

export function anomalyTestBossCount(w: World): number {
  return ANOMALY_BOSS_IDS.reduce(
    (total, id) => total + anomalyTestCurrentCount(w, id),
    0,
  );
}

function validateAnomalyTestCounts(
  w: World,
  overrides?: Partial<Record<EnemyReportId, number>>,
) {
  const test = w.anomalyTest;
  if (!test) throw Error("ANOMALYテストではありません");
  let total = 0;
  let bosses = 0;
  for (const id of Object.keys(ENEMY_REPORT_NAMES) as EnemyReportId[]) {
    const setting = test.enemies[id];
    const count = overrides?.[id] ?? setting.pendingCount ?? setting.count;
    if (!Number.isInteger(count) || count < 0 || count > ANOMALY_MAX_TOTAL)
      throw Error(`体数は0〜${ANOMALY_MAX_TOTAL}の整数で指定してください`);
    total += count;
    if ((ANOMALY_BOSS_IDS as readonly string[]).includes(id)) bosses += count;
  }
  if (total > ANOMALY_MAX_TOTAL)
    throw Error(`合計は${ANOMALY_MAX_TOTAL}体までです。現在${total}体です`);
  if (bosses > ANOMALY_MAX_BOSS)
    throw Error(
      `HARROW・CATENA・FOUNDRY ZEROは合計${ANOMALY_MAX_BOSS}体までです。現在${bosses}体です`,
    );
}

export interface AnomalyTestUpdateOptions {
  action?: AnomalyTestAction;
  skill?: AnomalySkillId;
  sequence?: AnomalySkillId[];
  stance?: AnomalyTestStance;
}

const ANOMALY_ACTIONS: readonly AnomalyTestAction[] = [
  "free",
  "wait",
  "follow",
  "orbit",
  "sequence",
  "repeat",
];

export interface AnomalyTestBatchUpdate {
  id: EnemyReportId;
  count: number;
  action?: AnomalyTestAction | AnomalyTestUpdateOptions;
  options?: AnomalyTestUpdateOptions;
}

function normalizeAnomalyTestUpdate(update: AnomalyTestBatchUpdate) {
  const extra =
    typeof update.action === "string"
      ? (update.options ?? {})
      : (update.action ?? update.options ?? {});
  const action =
    typeof update.action === "string" ? update.action : extra.action;
  return { id: update.id, count: update.count, action, extra };
}

export function requestAnomalyTestUpdates(
  w: World,
  updates: AnomalyTestBatchUpdate[],
) {
  const test = w.anomalyTest;
  if (!test) throw Error("ANOMALYテストではありません");
  const normalized = updates.map(normalizeAnomalyTestUpdate);
  const overrides: Partial<Record<EnemyReportId, number>> = {};
  const seen = new Set<EnemyReportId>();
  for (const update of normalized) {
    if (seen.has(update.id)) throw Error("同じANOMALYを重複して指定できません");
    seen.add(update.id);
    if (!test.enemies[update.id])
      throw Error("このANOMALYは現在テスト対象外です");
    overrides[update.id] = update.count;
    if (update.action !== undefined && !ANOMALY_ACTIONS.includes(update.action))
      throw Error("行動を指定してください");
    if (
      update.extra.skill !== undefined &&
      !anomalySkillForReport(update.id, update.extra.skill)
    )
      throw Error("その種は指定した技を実行できません");
    if (
      update.extra.stance !== undefined &&
      update.extra.stance !== "ground" &&
      update.extra.stance !== "air"
    )
      throw Error("HARROWの姿勢は地上または飛行を指定してください");
    if (update.extra.sequence !== undefined) {
      if (
        !Array.isArray(update.extra.sequence) ||
        update.extra.sequence.length === 0
      )
        throw Error("順番には1つ以上の技を指定してください");
      for (const skillId of update.extra.sequence)
        if (!anomalySkillForReport(update.id, skillId))
          throw Error("その種は指定した技を実行できません");
    }
  }
  validateAnomalyTestCounts(w, overrides);
  for (const update of normalized) {
    const setting = test.enemies[update.id];
    setting.pendingCount = update.count;
    if (update.action !== undefined) setting.pendingAction = update.action;
    if (update.extra.skill !== undefined)
      setting.pendingSkill = update.extra.skill;
    if (update.extra.sequence !== undefined)
      setting.pendingSequence = [...update.extra.sequence];
    if (update.extra.stance !== undefined)
      setting.pendingStance = update.extra.stance;
  }
}

export function requestAnomalyTestUpdate(
  w: World,
  id: EnemyReportId,
  count: number,
  action?: AnomalyTestAction | AnomalyTestUpdateOptions,
  options: AnomalyTestUpdateOptions = {},
) {
  requestAnomalyTestUpdates(w, [{ id, count, action, options }]);
}

function cancelAnomalyTestAttack(w: World, e: Enemy) {
  resetAnomalyTestAi(w, e);
  e.wind = 0;
  if (e.pleat) delete e.pleat.strike;
  if (e.omega) cancelOmega(e);
  e.omegaReadyAt = 0;
  e.pollenReadyAt = 0;
  e.harrowSwitchAt = 0;
  if (e.segments)
    for (const node of wormNodes(e)) {
      node.acidAt = 0;
      node.pulseAim = undefined;
    }
  if (e.harrow) e.harrow = undefined;
  if (e.calyx) e.calyx = undefined;
  if (e.bastion) e.bastion = undefined;
  if (e.foundry) cancelFoundryAttack(w, e);
  e.lunge = 0;
  e.lungeWait = 0;
  e.jump = 0;
  e.jumpWait = 0;
  e.perch = 0;
  e.flightUntil = 0;
  delete e.navigation;
}

function anomalyTestBossTarget(w: World): number {
  const test = w.anomalyTest!;
  return Math.max(
    1,
    ANOMALY_BOSS_IDS.reduce((total, id) => {
      const setting = test.enemies[id];
      return total + (setting.pendingCount ?? setting.count);
    }, 0),
  );
}

const ANOMALY_TEST_BOSS_SPAWNS = [
  { x: 0, z: -35 },
  { x: 0, z: 35 },
  { x: -35, z: 0 },
  { x: 35, z: 0 },
];

function spawnAnomalyTestEnemy(w: World, id: EnemyReportId) {
  const kind = id === "worm" || id === "boss" ? "boss" : id;
  const ordinal = w.enemyOrdinal ?? 0;
  const angle = ordinal * 2.399963229728653;
  const isBoss = (ANOMALY_BOSS_IDS as readonly string[]).includes(id);
  const bossIndex = isBoss
    ? ANOMALY_BOSS_IDS.reduce(
        (total, bossId) => total + anomalyTestCurrentCount(w, bossId),
        0,
      )
    : 0;
  const bossSpawn = isBoss
    ? ANOMALY_TEST_BOSS_SPAWNS[bossIndex % ANOMALY_TEST_BOSS_SPAWNS.length]
    : undefined;
  // FOUNDRY ZERO needs a line of sight inside the test arena's fixed walls.
  const bossSpawnScale = id === "boss" ? 1 : MAP_SCALE;
  const enemy = spawn(
    w,
    kind as Enemy["kind"],
    bossSpawn ? bossSpawn.x * bossSpawnScale : Math.sin(angle) * 34,
    bossSpawn ? bossSpawn.z * bossSpawnScale : Math.cos(angle) * 34,
    id === "worm" ? "worm" : "crown",
  );
  if (enemy && isBoss) {
    const correction = Math.sqrt(anomalyTestBossTarget(w));
    enemy.hp /= correction;
    enemy.maxHp /= correction;
  }
  return enemy;
}

function applyAnomalyTestUpdates(w: World) {
  const test = w.anomalyTest!;
  const initial = !test.initialized;
  const updates = (
    Object.entries(test.enemies) as [EnemyReportId, AnomalyTestEnemySetting][]
  ).filter(([, setting]) => setting.pendingCount !== undefined);
  // 先に全種の減数を済ませる。上限いっぱいの編成でも入力順に左右されない。
  const removed = new Set<Enemy>();
  for (const [id, setting] of updates) {
    const target = setting.pendingCount!;
    if (initial || target >= setting.count) continue;
    const current = w.enemies.filter(
      (e) => e.foundrySource === undefined && enemyReportId(e) === id,
    );
    for (const enemy of current.slice(
      Math.max(0, current.length + target - setting.count),
    )) {
      removed.add(enemy);
      resetAnomalyTestAi(w, enemy);
    }
  }
  if (removed.size) w.enemies = w.enemies.filter((e) => !removed.has(e));
  for (const [id, setting] of updates) {
    const target = setting.pendingCount ?? setting.count;
    const action = setting.pendingAction ?? setting.action;
    const skill =
      action === "repeat" ? (setting.pendingSkill ?? setting.skill) : undefined;
    const sequence =
      action === "sequence"
        ? (setting.pendingSequence ?? setting.sequence)
        : undefined;
    const stance = setting.pendingStance ?? setting.stance;
    const added = initial ? target : target - setting.count;
    for (let i = 0; i < added; i++) spawnAnomalyTestEnemy(w, id);
    const changed =
      action !== setting.action ||
      skill !== setting.skill ||
      stance !== setting.stance ||
      JSON.stringify(sequence) !== JSON.stringify(setting.sequence);
    setting.count = target;
    setting.action = action;
    setting.skill = skill;
    setting.sequence = sequence;
    setting.stance = stance;
    if (!initial && (added !== 0 || changed)) test.conditionsChanged = true;
    if (changed)
      for (const e of w.enemies)
        if (e.foundrySource === undefined && enemyReportId(e) === id)
          cancelAnomalyTestAttack(w, e);
    setting.pendingCount = undefined;
    setting.pendingAction = undefined;
    setting.pendingSkill = undefined;
    setting.pendingSequence = undefined;
    setting.pendingStance = undefined;
  }
  test.initialized = true;
}

function replaceKilledAnomalyTestEnemies(w: World) {
  const test = w.anomalyTest!;
  if (test.mode !== "observe") return;
  for (const [id, setting] of Object.entries(test.enemies) as [
    EnemyReportId,
    AnomalyTestEnemySetting,
  ][])
    for (let i = anomalyTestCurrentCount(w, id); i < setting.count; i++)
      spawnAnomalyTestEnemy(w, id);
}

export function anomalyTestSignature(w: World): string {
  const test = w.anomalyTest;
  if (!test) throw Error("ANOMALYテストではありません");
  return JSON.stringify({
    mode: test.mode,
    buddyId: test.buddyId,
    stage: test.stage,
    difficulty: test.difficulty,
    loadout: test.loadout,
    seed: test.baseSeed,
    enemies: Object.fromEntries(
      (Object.keys(test.enemies) as EnemyReportId[]).map((id) => {
        const setting = test.enemies[id];
        return [
          id,
          {
            count: setting.count,
            action: setting.action,
            skill: setting.skill,
            sequence: setting.sequence,
            stance: setting.stance,
          },
        ];
      }),
    ),
  });
}

export function anomalyTestConditions(w: World) {
  const test = w.anomalyTest;
  if (!test) throw Error("ANOMALYテストではありません");
  return {
    mode: test.mode,
    buddyId: test.buddyId,
    stage: test.stage,
    difficulty: test.difficulty,
    loadout: test.loadout,
    seed: test.baseSeed,
  };
}

export function anomalyTestRecordFrame(w: World, frameMs: number) {
  const test = w.anomalyTest;
  if (!test || !Number.isFinite(frameMs) || frameMs < 0) return;
  test.metrics.frameMs.push(frameMs);
  if (test.metrics.frameMs.length > 10000) test.metrics.frameMs.shift();
}

export function anomalyTestP95(w: World): number {
  const frames = w.anomalyTest?.metrics.frameMs;
  if (!frames?.length) return 0;
  const sorted = [...frames].sort((a, b) => a - b);
  return sorted[
    Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)
  ];
}

export function anomalyTestMetrics(
  w: World,
): AnomalyTestMetrics & { p95: number } {
  const metrics = w.anomalyTest?.metrics ?? createAnomalyTestMetrics();
  return { ...metrics, frameMs: [...metrics.frameMs], p95: anomalyTestP95(w) };
}

function snapshotAnomalyTestSettings(w: World) {
  return Object.fromEntries(
    (Object.keys(ENEMY_REPORT_NAMES) as EnemyReportId[]).map((id) => {
      const setting = w.anomalyTest!.enemies[id];
      return [
        id,
        {
          count: setting.count,
          action: setting.action,
          skill: setting.skill,
          sequence: setting.sequence ? [...setting.sequence] : undefined,
          stance: setting.stance,
        },
      ];
    }),
  ) as AnomalyTestConfig["enemies"];
}

export function anomalyTestConfig(w: World): AnomalyTestConfig {
  const test = w.anomalyTest;
  if (!test) throw Error("ANOMALYテストではありません");
  return {
    mode: test.mode,
    buddyId: test.buddyId,
    stage: test.stage,
    difficulty: test.difficulty,
    loadout: test.loadout,
    seed: test.baseSeed,
    weapons: test.weapons ? structuredClone(test.weapons) : undefined,
    levels: test.levels ? { ...test.levels } : undefined,
    accessory: test.accessory ? { ...test.accessory } : undefined,
    enemies: snapshotAnomalyTestSettings(w),
  };
}

export function restartAnomalyTestWorld(w: World, seed?: number): World {
  const config = anomalyTestConfig(w);
  const next = createAnomalyTestWorld(seed ?? config.seed ?? w.seed, config);
  next.anomalyTest!.lastResult = w.anomalyTest?.lastResult
    ? structuredClone(w.anomalyTest.lastResult)
    : undefined;
  return next;
}

export function finishAnomalyTest(w: World, win: boolean, reason: string) {
  const test = w.anomalyTest;
  if (!test) return;
  const result: AnomalyTestResult = {
    seed: test.baseSeed,
    mode: test.mode,
    stage: test.stage,
    difficulty: test.difficulty,
    loadout: test.loadout,
    signature: anomalyTestSignature(w),
    changed: test.conditionsChanged,
    metrics: anomalyTestMetrics(w),
    reason,
  };
  test.previousResult = test.lastResult;
  test.lastResult = result;
  test.metrics.elapsed = result.metrics.elapsed;
  void win;
}

export function anomalyTestCompare(w: World) {
  const test = w.anomalyTest;
  if (!test) throw Error("ANOMALYテストではありません");
  const previous = anomalyTestResultReady(w)
    ? test.previousResult
    : test.lastResult;
  if (!previous) return null;
  const current = anomalyTestMetrics(w);
  const sameConditions =
    !test.conditionsChanged &&
    !previous.changed &&
    previous.signature === anomalyTestSignature(w);
  return {
    sameConditions,
    changed: !sameConditions,
    previous,
    current: {
      metrics: current,
      signature: anomalyTestSignature(w),
    },
    diff: {
      elapsed: current.elapsed - previous.metrics.elapsed,
      damage: current.damage - previous.metrics.damage,
      kills: current.kills - previous.metrics.kills,
      p95: current.p95 - previous.metrics.p95,
    },
  };
}

export function anomalyTestResultReady(w: World): boolean {
  return Boolean(
    w.anomalyTest && (w.phase === "victory" || w.phase === "defeat"),
  );
}

export function createWorld(run: string, seed = 123, stage = 1): World {
  return {
    stage: validStage(stage) ? stage : 1,
    run,
    seed,
    time: 0,
    phase: "lobby",
    players: [],
    enemies: [],
    projectiles: [],
    events: [],
    drops: [],
    pending: {},
    rewards: {},
    wave: 0,
    spawned: 0,
    waveKills: 0,
    nextSpawn: 0,
    waveAt: 0,
    waveClearAt: null,
    serial: 0,
    eventSerial: 0,
    totalKills: 0,
    scale: 1,
    reason: "",
  };
}
export function addPlayer(
  w: World,
  id: string,
  weapons: Weapon[] = STARTERS.slice(0, 2),
) {
  const p: Player = {
    id,
    accentSlot:
      [0, 1, 2, 3].find(
        (slot) =>
          !w.players.some(
            (other, index) => (other.accentSlot ?? index) === slot,
          ),
      ) ?? 0,
    x: w.players.length * 2 - 1,
    z: mapFor(w).blocks === CAVE_BLOCKS ? 36 * MAP_SCALE : 17 * MAP_SCALE,
    yaw: 0,
    pitch: 0,
    hp: 160,
    down: 0,
    revive: 0,
    // Equipment comes from saved or remote input; the display override is
    // authoritative only after the fusion simulation has derived it.
    weapons: structuredClone(weapons).map(
      ({ appearanceTier, ...weapon }) => weapon,
    ),
    slot: 0,
    ammo: weapons.map((a) => stats(a).mag),
    reload: 0,
    cool: 0,
    evade: 0,
    evadeCd: 0,
    swapCd: 0,
    kills: 0,
    connected: true,
    ack: 0,
    hurt: 0,
    safe: 0,
  };
  p.y = supportHeight(p.x, p.z, mapFor(w).blocks);
  w.players.push(p);
  w.pending[id] = [];
  return p;
}
export function start(w: World) {
  w.phase = "battle";
  // Snapshot once at sortie: co-op keeps a shared-fire advantage without
  // reducing four-player health-per-gun to two thirds of the solo value.
  w.scale = 1 + 0.75 * (w.players.length - 1);
  w.wave = 1;
  w.waveAt = 0;
  if (BUDDY_LINK_ENABLED && w.buddies && !w.solo)
    openMedicPool(w.buddies, plannedEnemyHp(w));
  if (!w.defense && !w.rebuild && !w.front && !w.anomalyTest) beginWave(w);
}
export function random(w: World) {
  w.seed = (Math.imul(w.seed, 1664525) + 1013904223) >>> 0;
  return w.seed / 4294967296;
}
export function loot(w: World): Weapon {
  if (w.solo)
    return rollWeapon(
      `${w.run}-${++w.serial}`,
      w.solo.stage,
      w.solo.difficulty,
      w.solo.test,
      w.solo.acquired++,
      () => random(w),
      "solo",
    );
  // Scale is fixed by start(); disconnects do not change the reward pool.
  const kind = rollRewardKind(
    () => random(w),
    w.scale === 1 ? "solo" : "party",
  );
  // Roll the five figures first; the tier is then a reading of how they landed
  // rather than a bag that was drawn before anything was known.
  const rolls: Partial<Record<(typeof ROLLS)[number], number>> = {};
  let score = 0;
  for (const key of ROLLS) {
    const percentile = random(w) ** stageFor(w).lootExponent;
    const good = LOWER_IS_BETTER.includes(key) ? 1 - percentile : percentile;
    const milli =
      ROLL.min +
      Math.min(
        ROLL.max - ROLL.min,
        Math.floor(good * (ROLL.max - ROLL.min + 1)),
      );
    rolls[key] = milli / ROLL.scale;
    const at = (milli - ROLL.min) / (ROLL.max - ROLL.min);
    score += LOWER_IS_BETTER.includes(key) ? 1 - at : at;
  }
  const grade = score / ROLLS.length;
  const rarity =
    grade >= TIER_QUALITY[2] ? 2 : grade >= TIER_QUALITY[1] ? 1 : 0;
  const pool = EFFECT_POOLS[kind];
  const effectRoll = rarity ? random(w) : 1;
  // Keep the established RNG draw count: rocket previously had no second roll.
  // Conditional on effectRoll < 0.6, effectRoll / 0.6 is uniform in [0, 1).
  const effect: Weapon["effect"] =
    effectRoll < 0.6
      ? pool[
          Math.floor(
            (kind === "rocket" ? effectRoll / 0.6 : random(w)) * pool.length,
          )
        ]
      : "none";
  return {
    id: `${w.run}-${++w.serial}`,
    kind,
    level: 1,
    // LR is never drawn: it is what a top-grade roll becomes when it also
    // carries an effect, so the tier means "this one landed everything".
    rarity: grade >= LR_QUALITY && effect !== "none" ? 3 : rarity,
    // Damage keeps its own scale so old saves and the power cap still line up.
    power:
      (POWER.min +
        Math.round(
          ((POWER.max[2] - POWER.min) *
            (rolls.power! - ROLL.min / ROLL.scale)) /
            ((ROLL.max - ROLL.min) / ROLL.scale),
        )) /
      POWER.scale,
    effect,
    rolls,
  };
}
// Roof height over a point, or 0 in the open. Fliers use it to know how high
// they must climb to cross something instead of going through it.
export function roofHeight(x: number, z: number, r = 0.55, blocks = BLOCKS) {
  let best = supportHeight(x, z, blocks, Infinity, r);
  for (const b of blocks)
    if (
      !isRock(b) &&
      Math.abs(x - b.x) < b.w / 2 + r &&
      Math.abs(z - b.z) < b.d / 2 + r
    )
      best = Math.max(best, b.h);
  return best;
}
// `y` is how high the mover is: a building only stops what is below its roof.
export function blocked(
  x: number,
  z: number,
  r = 0.55,
  y = 0,
  blocks = BLOCKS,
) {
  if (terrainBlocked(x, z, r, y, blocks)) return true;
  if (blocks === CAVE_BLOCKS) return caveBlocked(x, z, r, y);
  return (
    Math.abs(x) > ARENA_X - r ||
    Math.abs(z) > ARENA_Z - r ||
    blocks.some((b) =>
      isRock(b)
        ? rockHeight(b, x, z) > y + 1e-6
        : b.h > y &&
          Math.abs(x - b.x) < b.w / 2 + r &&
          Math.abs(z - b.z) < b.d / 2 + r,
    )
  );
}
export function move(
  p: { x: number; z: number; y?: number },
  dx: number,
  dz: number,
  r = 0.55,
  blocks = BLOCKS,
  airborne = false,
  fallFromEdges = false,
) {
  // Substeps prevent dodge/knockback from tunnelling through narrow props.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
  let y = p.y ?? supportHeight(p.x, p.z, blocks);
  const grounded =
    !airborne && y <= supportHeight(p.x, p.z, blocks, y, r) + WALK_STEP;
  for (let i = 0; i < steps; i++)
    for (const axis of ["x", "z"] as const) {
      const nx = p.x + (axis === "x" ? dx / steps : 0),
        nz = p.z + (axis === "z" ? dz / steps : 0);
      const floor = supportHeight(nx, nz, blocks, y, r);
      const nextY =
        grounded && !(fallFromEdges && y - floor > WALK_STEP) ? floor : y;
      if (
        nextY + 1e-6 >= groundHeight(nx, nz, blocks) &&
        !(
          fallFromEdges &&
          blocks === CAVE_BLOCKS &&
          nextY + 1.8 > caveCeiling(nx, nz)
        ) &&
        (!grounded || floor - y <= WALK_STEP) &&
        !blocked(nx, nz, r, nextY, blocks)
      ) {
        p.x = nx;
        p.z = nz;
        y = nextY;
      }
    }
  p.y = y;
}
// Segment/AABB slab intersection; shared by bullets, explosions, aim assist and camera.
export function wallDistance(
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  max: number,
  blocks = BLOCKS,
) {
  let best = terrainRay(x, y, z, dx, dy, dz, max, blocks);
  if (blocks === CAVE_BLOCKS)
    best = Math.min(best, caveRay(x, y, z, dx, dy, dz, max));
  for (const b of [...blocks, ...terrainProps(blocks)]) {
    if (isRock(b)) {
      best = rockRay(b, x, y, z, dx, dy, dz, best);
      continue;
    }
    let lo = 0,
      hi = best;
    for (const [o, d, min, maxv] of [
      [x, dx, b.x - b.w / 2, b.x + b.w / 2],
      [
        y,
        dy,
        "base" in b ? Number(b.base) : 0,
        b.h + ("base" in b ? Number(b.base) : 0),
      ],
      [z, dz, b.z - b.d / 2, b.z + b.d / 2],
    ]) {
      if (Math.abs(d) < 1e-8) {
        if (o < min || o > maxv) {
          hi = -1;
          break;
        }
      } else {
        const a = (min - o) / d,
          c = (maxv - o) / d;
        lo = Math.max(lo, Math.min(a, c));
        hi = Math.min(hi, Math.max(a, c));
      }
    }
    if (lo <= hi && hi >= 0) best = Math.min(best, lo);
  }
  return best;
}
export function rayVisible(
  e: Enemy,
  p: { x: number; z: number; y?: number },
  blocks = BLOCKS,
) {
  const height = eye(e);
  const length = Math.hypot(p.x - e.x, (p.y ?? 0) + 1.2 - height, p.z - e.z);
  return (
    length < 1e-8 ||
    wallDistance(
      e.x,
      height,
      e.z,
      (p.x - e.x) / length,
      ((p.y ?? 0) + 1.2 - height) / length,
      (p.z - e.z) / length,
      length,
      blocks,
    ) >=
      length - 0.01
  );
}
export function visible(
  a: { x: number; z: number; y?: number },
  b: { x: number; z: number; y?: number },
  blocks = BLOCKS,
) {
  const dy = (b.y ?? 0) - (a.y ?? 0);
  const d = Math.hypot(b.x - a.x, dy, b.z - a.z);
  if (d < 1e-8) return true;
  return (
    wallDistance(
      a.x,
      (a.y ?? 0) + 1.2,
      a.z,
      (b.x - a.x) / d,
      dy / d,
      (b.z - a.z) / d,
      d,
      blocks,
    ) >=
    d - 0.01
  );
}
export function event(w: World, e: Omit<Event, "id">) {
  w.events.push({ ...e, id: ++w.eventSerial });
  // The buffer holds only what has not been delivered yet: the host and the
  // solo loop retire everything their consumers have taken (retireEvents).
  // Overflow therefore means one delivery interval produced more than the
  // buffer holds, and what gives way first is a hit that another hit from the
  // same shooter still covers. That costs one damage number and no sound: the
  // impact sound is keyed per shooter, so the later hit still plays it.
  while (w.events.length > LIMITS.events) {
    let spare = -1;
    const later = new Set<string | undefined>();
    for (let i = w.events.length - 1; i >= 0; i--) {
      const v = w.events[i];
      if (v.type !== "hit") continue;
      if (later.has(v.owner)) spare = i;
      later.add(v.owner);
    }
    // Nothing redundant left: more than LIMITS.events distinct sounds and
    // effects in one interval. The oldest goes, because a payload over the
    // socket limit disconnects the player, which loses everything.
    w.events.splice(spare < 0 ? 0 : spare, 1);
  }
}
/** Drops events every consumer has taken. Without this, delivered events
 * filled the buffer and each new hit was dropped the moment it arrived. */
export function retireEvents(w: World, delivered: number) {
  if (w.events.length && w.events[0].id <= delivered)
    w.events = w.events.filter((e) => e.id > delivered);
}
/** 通常出現の初期高度。HARROWの飛行高はspawn側で後から加算する。 */
export function enemySpawnHeight(
  kind: Enemy["kind"],
  x: number,
  z: number,
  blocks: Block[],
) {
  return Math.min(
    supportHeight(x, z, blocks) + ENEMIES[kind].cruise,
    blocks === CAVE_BLOCKS && kind === "hornet" ? 5 : Infinity,
  );
}

function enemyMaxHp(w: World, kind: Enemy["kind"], size: number) {
  return (
    ENEMIES[kind].hp *
    w.scale *
    stageFor(w).hp *
    size *
    activeEnemyHpScaling(w)
  );
}
/** 協力作戦で出現予定の敵全員の最大体力。ボスの増援は含めない。 */
export function plannedEnemyHp(w: World) {
  let slot = 0,
    total = 0;
  for (const wave of stageFor(w).waves) {
    for (const form of wave.bosses) {
      const kind = form === "harrow" ? "harrow" : "boss";
      total +=
        enemyMaxHp(w, kind, spawnSize(kind, form === "worm", slot++)) /
        Math.sqrt(wave.bosses.length);
    }
    for (let i = 0; i < troopCount(wave); i++) {
      const kind = troopAt(wave, i);
      total += enemyMaxHp(w, kind, spawnSize(kind, false, slot++));
    }
  }
  return total;
}
export function spawn(
  w: World,
  kind: Enemy["kind"],
  x?: number,
  z?: number,
  form: BossForm = "crown",
  sizeSlot?: number,
  ignoreEnemyCap = false,
) {
  if (
    !ignoreEnemyCap &&
    w.enemies.length >=
      (w.anomalyTest
        ? ANOMALY_TEST_LIMIT
        : w.front
          ? (w.front.enemyCap ?? 24) + 1
          : w.solo
            ? settings(w.solo.stage, w.solo.difficulty).enemyCap
            : LIMITS.enemies)
  )
    return;
  if (kind === "boss" && form === "harrow") kind = "harrow";
  const ordinal = w.enemyOrdinal ?? 0;
  const size = spawnSize(kind, form === "worm", sizeSlot ?? ordinal);
  const a = random(w) * Math.PI * 2;
  let ex = x ?? Math.sin(a) * 10,
    ez = z ?? (random(w) < 0.5 ? -46 : 46) * MAP_SCALE;
  if (
    blocked(
      ex,
      ez,
      ENEMIES[kind].radius,
      ENEMIES[kind].cruise,
      mapFor(w).blocks,
    )
  ) {
    ex = 0;
    ez = -43 * MAP_SCALE;
  }
  if (mapFor(w).blocks === CAVE_BLOCKS) {
    const candidates = CAVE_NODES.filter(
      (p) => !caveBlocked(p.x, p.z, ENEMIES[kind].radius, ENEMIES[kind].cruise),
    );
    const point =
      x !== undefined && z !== undefined
        ? candidates.reduce((a, b) =>
            Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b,
          )
        : candidates[Math.floor(random(w) * candidates.length)];
    ex = point.x;
    ez = point.z;
  }
  const hp = enemyMaxHp(w, kind, size);
  const enemy: Enemy = {
    id: ++w.serial,
    size,
    kind,
    x: ex,
    y: enemySpawnHeight(kind, ex, ez, mapFor(w).blocks),
    z: ez,
    hp,
    maxHp: hp,
    cool: 1 + random(w),
    wind: 0,
    tx: 0,
    tz: 0,
    hurt: 0,
    ...(kind === "boss" && form === "worm"
      ? {
          segments: Array.from({ length: WORM_BODY_COUNT }, (_, i) => ({
            x: ex,
            y: 0,
            z:
              mapFor(w).blocks === CAVE_BLOCKS
                ? ez
                : Math.max(
                    -49 * MAP_SCALE,
                    Math.min(49 * MAP_SCALE, ez - (i + 1) * 2),
                  ),
          })),
        }
      : {}),
  };
  if (enemy.segments) placeWormOnGround(w, enemy);
  // 硬化値・タイマーは個体ごとに新規作成し、再生成へ持ち越さない。
  if (kind === "bastion") enemy.bastion = createBastion(w);
  if (kind === "harrow") {
    enemy.y += HARROW.flightHeight;
    enemy.harrowAirborne = true;
    enemy.harrowAirDamage = 0;
    enemy.harrowSwitchAt = w.time + HARROW.airDuration;
  }
  w.enemyOrdinal = ordinal + 1;
  w.enemies.push(enemy);
  return enemy;
}
// Authored slots do not shift when players cause different reinforcement counts.
function waveSizeSlot(w: World, offset: number) {
  return (
    stageFor(w)
      .waves.slice(0, w.wave - 1)
      .reduce((sum, wave) => sum + troopCount(wave) + wave.bosses.length, 0) +
    offset
  );
}
// Separated boss entries and immediate escorts, all counted in this wave.
function beginWave(w: World) {
  w.pollen = [];
  w.projectiles = w.projectiles.filter((q) => q.style !== "pollen");
  if (w.solo) {
    soloBeginWave(w);
    return;
  }
  const wave = stageFor(w).waves[w.wave - 1];
  w.spawned = 0;
  w.nextSpawn = w.time + wave.interval;
  wave.bosses.forEach((form, i) => {
    spawn(w, "boss", 0, [-35, 35, 0][i] * MAP_SCALE, form, waveSizeSlot(w, i));
    const boss = w.enemies[w.enemies.length - 1];
    // More simultaneous threats, without multiplying the bullet-sponge duration.
    boss.hp = boss.maxHp = boss.maxHp / Math.sqrt(wave.bosses.length);
    boss.cool += i * 1.2;
  });
  for (let i = 0; i < Math.min(wave.guards, troopCount(wave)); i++) {
    spawn(
      w,
      troopAt(wave, i),
      (i % 2 ? 1 : -1) * 6 * MAP_SCALE,
      (-38 + Math.floor(i / 2) * 22) * MAP_SCALE,
      "crown",
      waveSizeSlot(w, wave.bosses.length + i),
    );
    w.enemies[w.enemies.length - 1].active = false;
    w.spawned++;
  }
}
export function hurtPlayer(
  w: World,
  p: Player,
  damage: number,
  heavy = false,
  source?: { x: number; z: number },
) {
  if (w.defense && p === w.defense.armory) {
    p.hp = Math.max(0, p.hp - damage * stageFor(w).damage);
    p.hurt = 0.2;
    return;
  }
  if (w.anomalyTest?.mode === "observe" && p === w.players[0]) {
    w.anomalyTest.metrics.blocked += damage * stageFor(w).damage;
    p.hurt = 0.2;
    return;
  }
  if (p.hp <= 0 || p.evade > 0 || (w.solo?.invincible ?? 0) > 0) return;
  const frontArmor = w.front?.players[p.id];
  const reduction =
    frontArmor && w.time < frontArmor.armorUntil
      ? Math.min(0.6, 0.1 * frontArmor.levels["emergency-armor"])
      : 0;
  const hpBefore = p.hp;
  const cards = frontCombatTradeoffs(w, p.id);
  const directional = hasFrontTradeoff(cards, "frontal-armor")
    ? frontDirectionalArmor(p.yaw, source)
    : 1;
  p.hp = Math.max(
    0,
    p.hp -
      damage *
        stageFor(w).damage *
        (1 - reduction) *
        buddyDamageMultiplier(w, w.buddies, p.id) *
        directional *
        frontTradeoffMultiplier(cards, "incoming"),
  );
  if (w.anomalyTest) w.anomalyTest.metrics.damage += hpBefore - p.hp;
  if (heavy) p.heavyHit = HEAVY_HIT_DURATION;
  p.hurt = 0.2;
  p.safe = 0;
  if (!p.hp) {
    p.down = 25;
    resetBuddyBudget(w.buddies, p.id);
    event(w, { type: "down", x: p.x, z: p.z, y: (p.y ?? 0) + 1 });
  }
}
// Fast enemy rounds can cross a player's entire collider between simulation ticks.
// Sweep its remaining travel against walls, ground and the nearest live player.
function advanceFastEnemyProjectile(
  w: World,
  q: Projectile,
  living: Player[],
  dt: number,
) {
  const speed = Math.hypot(q.dx, q.dy, q.dz);
  if (q.life <= 0 || speed <= 0) {
    q.life = -1;
    return;
  }
  const travel = speed * Math.min(dt, q.life);
  const dx = q.dx / speed,
    dy = q.dy / speed,
    dz = q.dz / speed;
  let distance = wallDistance(
    q.x,
    q.y,
    q.z,
    dx,
    dy,
    dz,
    travel,
    mapFor(w).blocks,
  );
  if (dy < 0) distance = Math.min(distance, Math.max(0, -q.y / dy));
  let target: Player | undefined;
  for (const p of living) {
    const x = p.x - q.x,
      y = (p.y ?? 0) + 1.2 - q.y,
      z = p.z - q.z;
    const along = x * dx + y * dy + z * dz;
    const squared = 1 - (x * x + y * y + z * z - along * along);
    if (squared < 0 || along + Math.sqrt(squared) < 0) continue;
    const near = Math.max(0, along - Math.sqrt(squared));
    if (near < distance) {
      distance = near;
      target = p;
    }
  }
  q.x += dx * distance;
  q.y += dy * distance;
  q.z += dz * distance;
  q.life -= dt;
  if (target) hurtPlayer(w, target, q.damage, false, { x: -q.dx, z: -q.dz });
  if (target || distance < travel || q.life <= 0) {
    event(w, { type: "acid", x: q.x, y: Math.max(0, q.y), z: q.z });
    q.life = -1;
  }
}
/** バディの弱点露出（ヒトミ）。倍率は固定。 */
export const ENEMY_WEAK_MULTIPLIER = 1.15;
export function enemySlowFactor(w: World, e: Enemy) {
  const factor = e.slowFactor;
  return w.time < (e.slowUntil ?? 0) &&
    Number.isFinite(factor) &&
    factor! > 0 &&
    factor! < 1
    ? factor!
    : 1;
}
/** 攻撃の由来が相棒であることを示す。無ければ owner 本人の攻撃。 */
export interface BuddyHit {
  /** 上乗せ前の1発。 */
  base: number;
  /** hurtEnemy が書く。素の1発を超えて実際に減らした体力。 */
  excess: number;
}
/** 実際に減った敵体力を返す（倒しすぎた分は含めない）。 */
export function hurtEnemy(
  w: World,
  e: Enemy,
  damage: number,
  owner: string,
  part = 0,
  weapon?: Event["weapon"],
  attribution?: RebuildAttribution,
  visual?: FrontShotVisual,
  buddyHit?: BuddyHit,
): number {
  if (e.hp <= 0) return 0;
  const hpBefore = e.hp,
    requested = damage;
  if (w.defense && (w.front || owner === w.players[0]?.id))
    e.defenseAggroUntil = w.time + 4;
  e.active = true;
  // 全ての武器・爆風・副次効果がここを通る。軽減と硬化の加算は bastion.ts。
  if (e.bastion) damage = bastionDamage(w, e, damage);
  if (w.time < (e.weakUntil ?? 0)) damage *= ENEMY_WEAK_MULTIPLIER;
  const applied = damage;
  let impact = { x: e.x, y: eye(e), z: e.z };
  if (e.segments) {
    initWorm(e);
    const node = wormNodes(e)[part];
    if (!node || !node.partHp || node.partHp <= 0) return 0;
    damage = Math.min(damage, node.partHp);
    if (part === 0 && damage >= node.partHp) queueFoundrySpawn(w, e);
    node.partHp -= damage;
    impact = { x: node.x, y: node.y + (part === 0 ? 3 : 2), z: node.z };
    if (node.partHp <= 0) {
      cancelOmega(e);
      if (part > 0) {
        e.fractured = true;
        cutPendingFoundrySpawn(w, e, part);
      }
      event(w, { type: "burst", radius: 2.2, ...impact, owner });
      const next = wormNodes(e)[part + 1];
      if (next) {
        next.route = undefined;
      }
    }
    e.hp = wormNodes(e).reduce((sum, n) => sum + Math.max(0, n.partHp ?? 0), 0);
  } else e.hp -= damage;
  const dealt = Math.max(0, Math.min(damage, hpBefore));
  if (buddyHit)
    buddyHit.excess =
      requested > 0
        ? Math.max(0, dealt - (buddyHit.base * applied) / requested)
        : 0;
  else if (w.buddies) creditOwnerDamage(w, owner, dealt);
  staggerHarrow(w, e, damage);
  if (damage > 0) noteSupportRewardAction(w, owner);
  e.hurt = 0.15;
  const guard = e.bastion && damage > 0 ? bastionGuard(e.bastion) : 0;
  event(w, {
    type: "hit",
    enemyKind: e.kind,
    weapon,
    ...impact,
    owner,
    ...(guard ? { guard } : {}),
    ...(e.bastion && (guard || e.bastion.guardKind === "open")
      ? { guardKind: e.bastion.guardKind }
      : {}),
    amount: Math.round(damage),
    ...(visual ? { frontShotVisual: visual } : {}),
    ...(attribution ? { rebuild: attribution } : {}),
  });
  if (e.hp <= 0) {
    if (w.solo && !w.anomalyTest && e.foundrySource === undefined)
      w.solo.plannedKills++;
    w.totalKills++;
    if (w.anomalyTest) w.anomalyTest.metrics.kills++;
    w.waveKills++;
    const p = w.players.find((p) => p.id === owner);
    if (p) p.kills++;
    event(w, {
      type: "kill",
      ...impact,
      owner,
      ...(attribution ? { rebuild: attribution } : {}),
    });
    if (w.front) recordFrontKill(w, e, owner);
    else if (w.rebuild) recordRebuildKill(w, e, attribution);
    else if (w.solo && !w.anomalyTest) soloDrop(w, e);
    else if (
      !w.anomalyTest &&
      random(w) < stageFor(w).dropRate &&
      w.drops.length < 24
    )
      for (const p of w.players) {
        if (w.drops.length >= 24) break;
        if (
          (w.pending[p.id]?.length ?? 0) +
            w.drops.filter(
              (d) => d.owner === p.id && (d.type ?? "weapon") === "weapon",
            ).length >=
          3
        )
          continue;
        const weapon = loot(w);
        w.drops.push({
          id: weapon.id,
          x: impact.x,
          z: impact.z,
          owner: p.id,
          weapon,
        });
      }
  }
  return dealt;
}
export function finish(w: World, win: boolean, reason = "") {
  if (w.phase !== "battle") return;
  w.phase = win ? "victory" : "defeat";
  w.reason = reason;
  if (w.anomalyTest) {
    finishAnomalyTest(w, win, reason);
    w.pending = Object.fromEntries(w.players.map((p) => [p.id, []]));
    w.rewards = {};
    w.drops = [];
    return;
  }
  if (w.rebuild || w.front) {
    w.pending = Object.fromEntries(w.players.map((p) => [p.id, []]));
    w.rewards = {};
    w.drops = [];
  } else if (win)
    for (const p of w.players) {
      const pending = w.pending[p.id];
      const uncollected = w.solo
        ? w.drops.filter(
            (d) => d.owner === p.id && (d.type ?? "weapon") === "weapon",
          ).length
        : 0;
      const bonusCount = Math.max(0, 3 - pending.length - uncollected);
      w.rewards[p.id] = [
        ...pending,
        ...Array.from({ length: bonusCount }, () => loot(w)),
      ];
    }
  else {
    w.pending = Object.fromEntries(w.players.map((p) => [p.id, []]));
  }
  w.projectiles = [];
  w.pollen = [];
  w.harrowMissiles = [];
}
// Where a shot has to pass to hit: the unit's own centre, lifted by how high it floats.
export const eye = (e: Enemy) =>
  e.pleat?.body.y ?? e.y + ENEMIES[e.kind].aim * enemySize(e);
export const enemyBodies = (e: Enemy) =>
  [
    {
      x: e.x,
      y: eye(e),
      z: e.z,
      // BASTIONは展開したトゲの根元側まで当たる。
      radius:
        (ENEMIES[e.kind].radius +
          (e.bastion ? BASTION.spikePad * bastionSpikes(e.bastion) : 0)) *
        enemySize(e),
      part: 0,
      partHp: e.partHp,
    },
    ...(e.segments ?? []).map((s, i) => ({
      ...s,
      y: s.y + 2 * enemySize(e),
      radius: 2.2 * enemySize(e),
      part: i + 1,
    })),
  ].filter((b) => b.partHp === undefined || b.partHp > 0);
// Every enemy is slower than a walking player, so backing away while firing was
// free. Distance now costs damage: holding ground is worth something.
export function falloff(kind: Weapon["kind"], distance: number) {
  const profile = WEAPONS[kind].falloff;
  if (profile === "shotgun") return Math.max(0.3, 1 - distance / 35);
  if (profile === "rifle")
    return Math.max(0.45, 1 - Math.max(0, distance - 22) / 55);
  // Bullet hoses trade reach for rate: they start losing damage almost at once.
  if (profile === "smg")
    return Math.max(0.4, 1 - Math.max(0, distance - 12) / 40);
  return 1;
}
// The renderer and authority use the same shoulder camera and sight ray.
export function aimCamera(
  p: { x: number; z: number; y?: number },
  i: { yaw: number; pitch: number },
  blocks = BLOCKS,
) {
  const { yaw, pitch } = i;
  const pivot = { x: p.x, y: (p.y ?? 0) + 1.9, z: p.z };
  const offset = {
    x: -Math.sin(yaw) * 5.2 + Math.cos(yaw) * 0.8,
    y: Math.max(0.35, 2.9 - Math.sin(pitch) * 4) - 1.9,
    z: Math.cos(yaw) * 5.2 + Math.sin(yaw) * 0.8,
  };
  const length = Math.hypot(offset.x, offset.y, offset.z);
  const distance = Math.max(
    0.2,
    wallDistance(
      pivot.x,
      pivot.y,
      pivot.z,
      offset.x / length,
      offset.y / length,
      offset.z / length,
      length,
      blocks,
    ) - 0.25,
  );
  const camera = {
    x: pivot.x + (offset.x * distance) / length,
    y: pivot.y + (offset.y * distance) / length,
    z: pivot.z + (offset.z * distance) / length,
  };
  const ray = {
    x: p.x + Math.sin(yaw) * 30 * Math.cos(pitch) - camera.x,
    y: (p.y ?? 0) + 1.5 + Math.sin(pitch) * 30 - camera.y,
    z: p.z - Math.cos(yaw) * 30 * Math.cos(pitch) - camera.z,
  };
  const rayLength = Math.hypot(ray.x, ray.y, ray.z);
  return {
    camera,
    direction: {
      x: ray.x / rayLength,
      y: ray.y / rayLength,
      z: ray.z / rayLength,
    },
  };
}

export function cameraShot(
  w: World,
  p: Player,
  i: { yaw: number; pitch: number },
) {
  const blocks = mapFor(w).blocks;
  const { camera, direction: d } = aimCamera(p, i, blocks);
  const max =
    stats(p.weapons[p.slot]).range +
    Math.hypot(camera.x - p.x, camera.y - ((p.y ?? 0) + 1.5), camera.z - p.z);
  let distance = wallDistance(
    camera.x,
    camera.y,
    camera.z,
    d.x,
    d.y,
    d.z,
    max,
    blocks,
  );
  if (d.y < -1e-8) distance = Math.min(distance, Math.max(0, -camera.y / d.y));
  for (const e of w.enemies) {
    if (e.hp <= 0) continue;
    for (const body of enemyBodies(e)) {
      const x = body.x - camera.x,
        y = body.y - camera.y,
        z = body.z - camera.z;
      const along = x * d.x + y * d.y + z * d.z;
      const radial = x * x + y * y + z * z - along * along;
      const squared = body.radius * body.radius - radial;
      if (squared < 0 || along <= 0) continue;
      const near = along - Math.sqrt(squared);
      if (near > 0) distance = Math.min(distance, near);
    }
  }
  let target = {
    x: camera.x + d.x * distance,
    y: camera.y + d.y * distance,
    z: camera.z + d.z * distance,
  };
  let dx = target.x - p.x,
    dy = target.y - ((p.y ?? 0) + 1.5),
    dz = target.z - p.z;
  // A surface between shoulder camera and player must never turn a shot backwards.
  if (dx * d.x + dy * d.y + dz * d.z < 0.1) {
    dx = d.x;
    dy = d.y;
    dz = d.z;
    target = { x: p.x + dx, y: (p.y ?? 0) + 1.5 + dy, z: p.z + dz };
  }
  const length = Math.hypot(dx, dy, dz);
  return {
    target,
    yaw: Math.atan2(dx, -dz),
    pitch: Math.atan2(dy, Math.hypot(dx, dz)),
    direction: { x: dx / length, y: dy / length, z: dz / length },
  };
}
// Support fire scans teammates instead of enemies. It always emits an event,
// even when it restores nothing, because a support weapon that connects
// silently is indistinguishable from one that is broken -- the exact fault
// that made revive feel unimplemented.
//
// It fires a spread, and each pellet that lands restores its own share. That is
// what makes the weapon usable: one thin ray cannot be put on a teammate who is
// moving, on a touchscreen, at range. Healing is summed per teammate and
// reported once, so a shot produces one number rather than seven.
function healShot(
  w: World,
  p: Player,
  yaw: number,
  pitch: number,
  def: { damage: number; range: number; pellets: number; spread: number },
  family: Family,
  targets: number,
) {
  const eyeY = (p.y ?? 0) + 1.5,
    cap = maxHp(w),
    restored = new Map<Player, number>();
  for (let j = 0; j < def.pellets; j++) {
    const ya = yaw + (random(w) - 0.5) * def.spread * 2,
      pi = pitch + (random(w) - 0.5) * def.spread;
    const dx = Math.sin(ya) * Math.cos(pi),
      dz = -Math.cos(ya) * Math.cos(pi),
      dy = Math.sin(pi);
    let range = wallDistance(
      p.x,
      eyeY,
      p.z,
      dx,
      dy,
      dz,
      def.range,
      mapFor(w).blocks,
    );
    const hits = w.players
      .filter((a) => a.id !== p.id && a.hp > 0 && a.connected)
      .map((a) => {
        const ay = (a.y ?? 0) + 1.2,
          along = (a.x - p.x) * dx + (a.z - p.z) * dz + (ay - eyeY) * dy;
        return {
          a,
          along,
          distance: Math.hypot(
            a.x - p.x - dx * along,
            a.z - p.z - dz * along,
            ay - eyeY - dy * along,
          ),
        };
      })
      .filter((h) => h.along > 0 && h.along < range && h.distance < HEAL_RADIUS)
      .sort((a, b) => a.along - b.along)
      .slice(0, targets);
    for (const h of hits) {
      const before = h.a.hp;
      h.a.hp = Math.min(cap, h.a.hp + def.damage);
      restored.set(h.a, (restored.get(h.a) ?? 0) + (h.a.hp - before));
    }
    if (hits.length) range = hits[hits.length - 1].along;
    event(w, {
      type: "shot",
      weapon: family,
      x: p.x,
      z: p.z,
      y: eyeY,
      tx: p.x + dx * range,
      tz: p.z + dz * range,
      ty: eyeY + dy * range,
      owner: p.id,
    });
  }
  for (const [a, amount] of restored) {
    if (amount > 0) {
      noteSupportRewardAction(w, p.id);
      creditAllyHeal(w, p.id, amount, cap);
      raisingAssist(w, p.id);
    }
    event(w, {
      type: "heal",
      amount: Math.round(amount),
      x: a.x,
      y: (a.y ?? 0) + 1.4,
      z: a.z,
      owner: p.id,
    });
  }
}
export function fire(w: World, p: Player, i: Input, airborne = false) {
  const weapon = p.weapons[p.slot],
    def = stats(weapon),
    // The unrolled table entry: what the weapon *is*, before any roll scales it.
    shape: {
      family: Family;
      pierce: number;
      speed?: number;
      gravity?: number;
      recoil?: number;
      heal?: boolean;
    } = WEAPONS[weapon.kind],
    family = shape.family;
  if (p.reload > 0 || p.cool > 0 || p.swapCd > 0 || p.ammo[p.slot] <= 0)
    return false;
  const cards = frontCombatTradeoffs(w, p.id);
  const trident = hasFrontTradeoff(cards, "trident")
    ? FRONT_TRADEOFFS.trident
    : undefined;
  const scatter = hasFrontTradeoff(cards, "scatter-bore")
    ? FRONT_TRADEOFFS["scatter-bore"]
    : undefined;
  const directions = Math.min(trident?.rounds ?? 1, p.ammo[p.slot]);
  const partialTrident = trident !== undefined && directions < trident.rounds;
  const maxRange = def.range * (scatter?.range ?? 1);
  const pellets = scatter?.pellets ?? def.pellets;
  const spread =
    (scatter?.spread ?? def.spread) *
    (hasFrontTradeoff(cards, "piercing-spread")
      ? FRONT_TRADEOFFS["piercing-spread"].spread
      : 1);
  p.ammo[p.slot] -= directions;
  raisingShot(w, p, i, family);
  if (w.front?.survivalBuildVersion === 1)
    w.front.players[p.id].lastShotAt = w.time;
  // Accumulated, not assigned: the leftover past this shot carries into the
  // next one, which is what lets a weapon faster than the tick keep its rate.
  p.cool += def.interval * frontTradeoffMultiplier(cards, "interval");
  let yaw = i.yaw,
    pitch = i.pitch;
  if (i.cameraAim) {
    const shot = cameraShot(w, p, i);
    yaw = shot.yaw;
    pitch = shot.pitch;
  }
  if (shape.heal) {
    healShot(
      w,
      p,
      yaw,
      pitch,
      def,
      family,
      shape.pierce > 1 || weapon.effect === "pierce" ? 3 : 1,
    );
    return true;
  }
  // A small cone only bends an explicitly fired shot toward a visible enemy.
  const candidates = (i.cameraAim && !w.solo ? [] : w.enemies)
    .filter((e) => e.hp > 0 && e.partHp !== 0)
    .map((e) => ({
      e,
      a: Math.atan2(e.x - p.x, -(e.z - p.z)),
      d: Math.hypot(e.x - p.x, e.z - p.z),
    }))
    .filter(
      (t) =>
        Math.abs(angle(t.a - yaw)) <
          0.065 * (1 + 0.04 * (w.solo?.levels.aim ?? 0)) &&
        t.d < maxRange &&
        Math.abs(pitch) < 0.18 &&
        // Only nudge towards something roughly at the shooter's own level. Without
        // this the cone snaps a level shot up onto a flier, and altitude stops
        // being something the player has to answer for.
        Math.abs(eye(t.e) - ((p.y ?? 0) + 1.5)) < 2 &&
        visible(p, t.e, mapFor(w).blocks),
    )
    .sort((a, b) => a.d - b.d);
  if (candidates[0]) {
    yaw = candidates[0].a;
    pitch = Math.atan2(
      eye(candidates[0].e) - ((p.y ?? 0) + 1.5),
      candidates[0].d,
    );
  }
  const rebuildShot = w.rebuild ? ++w.rebuild.shotSerial : 0;
  const frontShot = w.front ? beginFrontShot(w, p) : null;
  const visual = frontShotVisual(w, p.id);
  const repelled = new Set<Enemy>();
  for (let j = 0; j < directions * pellets; j++) {
    const offset = trident
      ? [0, -trident.angle, trident.angle][Math.floor(j / pellets)]
      : 0;
    const jitter = !trident || !!scatter;
    const ya = yaw + offset + (jitter ? (random(w) - 0.5) * spread * 2 : 0),
      pi = pitch + (jitter ? (random(w) - 0.5) * spread : 0);
    const dx = Math.sin(ya) * Math.cos(pi),
      dz = -Math.cos(ya) * Math.cos(pi),
      dy = Math.sin(pi);
    if ("speed" in def && def.speed) {
      const speed = def.speed;
      // Accepted player shots have their own cadence, ammo and lifetime bounds.
      // Enemy volleys must not consume their projectile capacity.
      w.projectiles.push({
        id: ++w.serial,
        x: p.x,
        z: p.z,
        y: (p.y ?? 0) + 1.5,
        dx: dx * speed,
        dz: dz * speed,
        dy: dy * speed,
        // An arcing round is pulled down, so it needs longer in the air than
        // its range divided by its speed to reach that range at all.
        life: (def.range / speed) * (shape.gravity ? 2.2 : 1),
        owner: p.id,
        damage:
          def.damage *
          (w.front?.growthVersion === 3 ? (frontShot?.damageFactor ?? 1) : 1),
        rocket: true,
        chain: weapon.effect === "chain",
        radius: def.radius,
        family,
        ...(w.front?.growthVersion === 3 && frontShot
          ? { frontShot: frontShot.id, frontSlot: p.slot }
          : {}),
        ...(shape.gravity ? { gravity: shape.gravity } : {}),
      });
      event(w, {
        type: "shot",
        weapon: family,
        x: p.x,
        y: (p.y ?? 0) + 1.5,
        z: p.z,
        tx: p.x + dx * 2,
        tz: p.z + dz * 2,
        ty: (p.y ?? 0) + 1.5 + dy * 2,
        owner: p.id,
      });
      continue;
    }
    let range = wallDistance(
      p.x,
      (p.y ?? 0) + 1.5,
      p.z,
      dx,
      dy,
      dz,
      maxRange,
      mapFor(w).blocks,
    );
    const wallRange = range;
    if (i.cameraAim && dy < -1e-8)
      range = Math.min(range, -((p.y ?? 0) + 1.5) / dy);
    const hits = w.enemies
      .filter((e) => e.hp > 0)
      .map((e) => {
        const candidates = enemyBodies(e).map((body) => {
          const ey = body.y,
            along =
              (body.x - p.x) * dx +
              (body.z - p.z) * dz +
              (ey - ((p.y ?? 0) + 1.5)) * dy;
          const distance = Math.hypot(
            body.x - p.x - dx * along,
            body.z - p.z - dz * along,
            ey - ((p.y ?? 0) + 1.5) - dy * along,
          );
          return { e, along, distance, radius: body.radius, part: body.part };
        });
        return candidates
          .filter(
            (h) => h.along > 0 && h.along < range && h.distance < h.radius,
          )
          .sort((a, b) => a.along - b.along)[0];
      })
      .filter((h): h is NonNullable<typeof h> => !!h)
      .filter((h) => h.along > 0 && h.along < range && h.distance < h.radius)
      .sort((a, b) => a.along - b.along)
      .slice(
        0,
        (shape.pierce > 1 || weapon.effect === "pierce" ? 3 : 1) +
          (frontShot?.extraPierce ?? 0),
      );
    for (const h of hits) {
      // BASTION の連射耐性は実弾の直撃だけ。爆風・レーザー・副次効果は別の経路。
      const rapid = bastionShot(w, h.e, weapon.kind);
      raisingHit(w, p.id, h.e, family);
      let dealt =
        def.damage * falloff(scatter ? "shotgun" : weapon.kind, h.along);
      if (rapid < 1) dealt = Math.max(1, dealt * rapid);
      if (hasFrontTradeoff(cards, "long-aim"))
        dealt *= frontLongAimDamage(h.along);
      if (frontShot)
        frontManualHit(
          w,
          h.e,
          dealt * frontShot.damageFactor,
          p.id,
          frontShot.id,
          h.part,
          family,
          undefined,
          visual,
        );
      else if (w.rebuild)
        rebuildManualHit(w, h.e, dealt, p.id, rebuildShot, h.part, family);
      else hurtEnemy(w, h.e, dealt, p.id, h.part, family);
      // 撃破済みなどで hurtEnemy まで届かなかった印を、後の爆風へ持ち越さない。
      if (h.e.bastion) h.e.bastion.shot = undefined;
      if (
        EFFECT_POOLS[weapon.kind].includes("repel") &&
        weapon.effect === "repel" &&
        h.e.kind !== "boss" &&
        h.e.kind !== "harrow" &&
        Math.hypot(h.e.x - p.x, eye(h.e) - ((p.y ?? 0) + 1.5), h.e.z - p.z) <= 8
      )
        repelled.add(h.e);
    }
    if (hits.length) range = hits[hits.length - 1].along;
    event(w, {
      type: "shot",
      enemyKind: hits[0]?.e.kind,
      weapon: family,
      stopped: range < maxRange - 0.1,
      ...(visual
        ? {
            frontShotVisual: visual,
            ...(wallRange < maxRange && range === wallRange && !hits.length
              ? { frontWallImpact: true as const }
              : {}),
          }
        : {}),
      x: p.x,
      z: p.z,
      y: (p.y ?? 0) + 1.5,
      tx: p.x + dx * range,
      tz: p.z + dz * range,
      ty: (p.y ?? 0) + 1.5 + dy * range,
      owner: p.id,
    });
  }
  if (shape.recoil)
    move(
      p,
      -Math.sin(yaw) * shape.recoil,
      Math.cos(yaw) * shape.recoil,
      0.55,
      mapFor(w).blocks,
      // The same flags ordinary movement uses, so being blasted off a ledge
      // behaves like walking off one instead of snapping to the floor.
      airborne,
      true,
    );
  // Apply after all pellets, once per enemy per shot; do not push through walls.
  for (const e of repelled) {
    if (e.hp <= 0) continue;
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d < 0.001) continue;
    const dx = ((e.x - p.x) / d) * 0.25,
      dz = ((e.z - p.z) / d) * 0.25;
    for (let n = 0; n < 12; n++)
      move(e, dx, dz, ENEMIES[e.kind].radius * 0.65, mapFor(w).blocks);
  }
  if (partialTrident) {
    p.reload = reloadDuration(weapon, 0) * frontReloadStarted(w, p);
  }
  return true;
}
export function angle(n: number) {
  return Math.atan2(Math.sin(n), Math.cos(n));
}
export function playerVerticalStep(
  p: Player,
  i: Input,
  blocks: typeof BLOCKS,
  dt: number,
) {
  // Older local checkpoints may place feet below newly authored terrain.
  p.y = Math.max(p.y ?? 0, groundHeight(p.x, p.z, blocks));
  if (blocks !== CAVE_BLOCKS && blocked(p.x, p.z, 0.55, p.y, blocks))
    p.y = supportHeight(p.x, p.z, blocks, Infinity, 0.55);
  const feet = p.y;
  const onGround =
    Math.abs(feet - supportHeight(p.x, p.z, blocks, feet, 0.55)) < 0.001;
  // Ground snapping (including a slope reached during descent) ends falling.
  // Otherwise a negative velocity keeps every following move airborne, blocking
  // its uphill axis and making diagonal movement stick after landing.
  if (onGround && (p.verticalSpeed ?? 0) < 0) p.verticalSpeed = 0;
  if (i.jump && !p.jumpHeld && onGround && !(p.verticalSpeed ?? 0))
    p.verticalSpeed = 8;
  p.jumpHeld = !!i.jump;
  const airborne = !!p.verticalSpeed || !onGround;
  if (airborne) {
    const velocity = p.verticalSpeed ?? 0;
    p.verticalSpeed = velocity - 20 * dt;
    let nextY = feet + velocity * dt - 10 * dt * dt;
    if (blocks === CAVE_BLOCKS && nextY > caveCeiling(p.x, p.z) - 1.8) {
      nextY = Math.max(feet, caveCeiling(p.x, p.z) - 1.8);
      p.verticalSpeed = Math.min(0, p.verticalSpeed);
    }
    const landing = landingHeight(p.x, p.z, feet, nextY, blocks);
    if (landing !== undefined) {
      p.y = landing;
      p.verticalSpeed = 0;
      return false;
    } else p.y = nextY;
  }
  return airborne;
}
/** First entry into a body along a player's projectile move, as a tick fraction. */
function projectileSphereEntry(
  q: { x: number; y: number; z: number },
  dx: number,
  dy: number,
  dz: number,
  body: { x: number; y: number; z: number; radius: number },
  covered: number,
) {
  const x = q.x - body.x,
    y = q.y - body.y,
    z = q.z - body.z,
    c = x * x + y * y + z * z - body.radius * body.radius;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy + dz * dz;
  if (a === 0) return undefined;
  const b = x * dx + y * dy + z * dz,
    discriminant = b * b - a * c;
  if (b >= 0 || discriminant < 0) return undefined;
  const entry = (-b - Math.sqrt(discriminant)) / a;
  return entry >= 0 && entry <= covered ? entry : undefined;
}
/** Distance from a point to the part of this tick's move a round covered (it now sits at the end). */
function segmentDistance(
  x: number,
  y: number,
  z: number,
  q: { x: number; y: number; z: number },
  dx: number,
  dy: number,
  dz: number,
  covered: number,
) {
  const f = Math.min(1, covered);
  const sx = dx * f,
    sy = dy * f,
    sz = dz * f;
  const length = sx * sx + sy * sy + sz * sz;
  const t =
    length > 0
      ? Math.max(
          0,
          Math.min(
            1,
            ((x - q.x) * sx + (y - q.y) * sy + (z - q.z) * sz) / length + 1,
          ),
        )
      : 1;
  return Math.hypot(
    q.x - sx * (1 - t) - x,
    q.y - sy * (1 - t) - y,
    q.z - sz * (1 - t) - z,
  );
}

/** 入力の反映と各種タイマーの消化。直前まで回避中だったかを返す。 */
function tickPlayerTimers(p: Player, i: Input, dt: number) {
  p.ack = i.seq;
  p.yaw = i.yaw;
  p.pitch = i.pitch;
  p.hurt = Math.max(0, p.hurt - dt);
  // The authoritative tick is 50ms. Assigning a full interval on every shot
  // quantised every weapon to that tick, so anything faster than 20 shots a
  // second was silently capped and its rate roll did nothing. While the
  // trigger is held the remainder is carried, bounded by one tick so that
  // releasing and re-pressing cannot bank a burst.
  p.cool = i.fire ? Math.max(-dt, p.cool - dt) : Math.max(0, p.cool - dt);
  p.evadeCd = Math.max(0, p.evadeCd - dt);
  const wasEvading = p.evade > 0;
  p.evade = Math.max(0, p.evade - dt);
  p.heavyHit = Math.max(0, (p.heavyHit ?? 0) - dt);
  if (wasEvading && p.evade <= 0 && p.swapCd > 0)
    p.swapResume = WEAPON_SWITCH_RESUME;
  else if ((p.swapResume ?? 0) > 0)
    p.swapResume = Math.max(0, p.swapResume! - dt);
  else if (!wasEvading) p.swapCd = Math.max(0, p.swapCd - dt);
  return wasEvading;
}
/** ダウン中の兵士は入力を受けず、足場まで落下だけする。 */
function fallWhileDowned(w: World, p: Player, dt: number) {
  // A soldier downed in midair still falls to a support surface.
  const blocks = mapFor(w).blocks;
  const from = Math.max(p.y ?? 0, groundHeight(p.x, p.z, blocks));
  const velocity = Math.min(0, p.verticalSpeed ?? 0);
  const to = from + velocity * dt - 10 * dt * dt;
  const landing = landingHeight(p.x, p.z, from, to, blocks);
  p.y = landing ?? to;
  p.verticalSpeed = landing === undefined ? velocity - 20 * dt : 0;
  p.jumpHeld = false;
}
/** 自然回復と装填の完了。 */
function recoverPlayer(w: World, p: Player, dt: number) {
  p.safe += dt;
  const hpCap = w.front?.players[p.id]?.maxHp ?? maxHp(w);
  if (p.safe > recoveryWait(w) && p.hp < hpCap * (w.solo ? 0.5 : 1))
    p.hp = Math.min(hpCap * (w.solo ? 0.5 : 1), p.hp + dt * 3);
  if (w.solo && p.reloadSlots)
    for (let slot = 0; slot < p.weapons.length; slot++)
      if (slot !== p.slot && p.reloadSlots[slot] > 0) {
        p.reloadSlots[slot] = Math.max(0, p.reloadSlots[slot] - dt);
        if (p.reloadSlots[slot] === 0)
          p.ammo[slot] = stats(p.weapons[slot]).mag;
      }
  if (p.reload > 0) {
    p.reload -= dt;
    if (p.reload <= 0) {
      p.ammo[p.slot] = stats(p.weapons[p.slot]).mag;
      const front = w.front?.players[p.id];
      if (
        front &&
        front.levels["opening-shot"] > 0 &&
        !front.openingSlots.includes(p.slot)
      )
        front.openingSlots.push(p.slot);
    }
  }
}
/** 持ち替え・装填開始・回避開始。 */
function applyPlayerActions(w: World, p: Player, i: Input) {
  if (i.swap && p.swapCd <= 0 && p.weapons.length > 1) {
    if (w.solo) {
      p.reloadSlots ??= [0, 0];
      p.reloadSlots[p.slot] = Math.max(0, p.reload);
    }
    p.slot = 1 - p.slot;
    p.reload = w.solo ? (p.reloadSlots?.[p.slot] ?? 0) : 0;
    p.swapCd = w.solo ? switchTime(w) : WEAPON_SWITCH_DURATION;
    if (w.solo) p.swapDuration = p.swapCd;
    p.swapResume = 0;
  }
  if (
    (i.reload || p.ammo[p.slot] === 0) &&
    p.reload <= 0 &&
    p.ammo[p.slot] < stats(p.weapons[p.slot]).mag
  )
    p.reload =
      reloadDuration(p.weapons[p.slot], p.ammo[p.slot]) *
      (w.front ? frontReloadStarted(w, p) : 1);
  if (i.dodge && p.evadeCd <= 0) {
    p.evade = EVADE_DURATION;
    p.evadeCd =
      2.2 *
      buddyEvadeCooldownMultiplier(w, w.buddies, p.id) *
      (1 -
        Math.min(
          0.48,
          0.08 * (w.front?.players[p.id]?.levels["boost-coil"] || 0),
        )) *
      frontTradeoffMultiplier(frontCombatTradeoffs(w, p.id), "dodge");
  }
}
/** 跳躍と水平移動。空中にいるかを返す。 */
function movePlayer(w: World, p: Player, i: Input, dt: number) {
  const airborne = playerVerticalStep(p, i, mapFor(w).blocks, dt);
  const cards = frontCombatTradeoffs(w, p.id);
  const walkSpeed = frontTradeoffWalkSpeed(
    cards,
    w.time - (w.front?.players[p.id]?.lastShotAt ?? -Infinity),
  );
  const norm = Math.max(1, Math.hypot(i.mx, i.mz)),
    speed =
      p.evade > 0
        ? MOVE_SPEED.dodge
        : MOVE_SPEED.walk *
          (1 + 0.03 * (w.solo?.levels.move ?? 0)) *
          buddyMoveMultiplier(w, w.buddies, p.id) *
          walkSpeed;
  move(
    p,
    ((i.mx * Math.cos(i.yaw) + i.mz * Math.sin(i.yaw)) / norm) * speed * dt,
    ((i.mx * Math.sin(i.yaw) - i.mz * Math.cos(i.yaw)) / norm) * speed * dt,
    0.55,
    mapFor(w).blocks,
    airborne,
    true,
  );
  return airborne;
}
/** 射撃と、カメラ照準時の向きの確定。 */
function firePlayer(w: World, p: Player, i: Input, airborne: boolean) {
  if (i.fire)
    // A weapon faster than the tick fires more than once here. The cap is a
    // guard against a pathological interval, not an intended rate limit.
    for (let shots = 0; shots < 8 && p.cool <= 0; shots++) {
      const accepted = fire(w, p, i, airborne);
      // Reload, weapon switch or an empty magazine stopped it. Clear the debt
      // so it cannot be spent as a burst the moment firing becomes possible.
      if (!accepted) {
        p.cool = Math.max(0, p.cool);
        break;
      }
    }
  if (i.cameraAim) {
    const shot = cameraShot(w, p, i);
    p.yaw = shot.yaw;
    p.pitch = shot.pitch;
  }
}
/** 足元の戦利品の回収。 */
function collectDrops(w: World, p: Player) {
  if (w.solo) collectSolo(w, p);
  else
    for (const d of w.drops.filter(
      (d) => d.owner === p.id && Math.hypot(d.x - p.x, d.z - p.z) < 3,
    )) {
      if (w.pending[p.id].length < 3) w.pending[p.id].push(d.weapon);
      w.drops = w.drops.filter((x) => x !== d);
    }
}
/** 兵士1人の1tick。タイマー→回復→操作→移動→射撃→回収の順を変えない。 */
function stepPlayer(w: World, p: Player, i: Input, dt: number) {
  const wasEvading = tickPlayerTimers(p, i, dt);
  if (p.hp <= 0) {
    fallWhileDowned(w, p, dt);
    return;
  }
  recoverPlayer(w, p, dt);
  applyPlayerActions(w, p, i);
  const airborne = movePlayer(w, p, i, dt);
  if (w.front && wasEvading && p.evade <= 0) frontDodgeEnded(w, p);
  firePlayer(w, p, i, airborne);
  collectDrops(w, p);
}
/** ダウンした兵士の救助。 */
function stepRevives(w: World, inputs: Record<string, Input>, dt: number) {
  for (const p of w.players.filter(
    (p) => p.connected && p.hp <= 0 && p.down > 0,
  )) {
    const aid = w.players.find(
      (a) =>
        a.hp > 0 &&
        a.connected &&
        inputs[a.id]?.revive &&
        Math.hypot(a.x - p.x, a.z - p.z) < 3.5 &&
        visible(a, p, mapFor(w).blocks),
    );
    p.revive = aid ? p.revive + dt : 0;
    if (p.revive >= 2.5) {
      p.hp = 90;
      p.down = 0;
      p.revive = 0;
      if (aid) noteSupportRewardAction(w, aid.id);
      if (aid) raisingAssist(w, aid.id);
      event(w, { type: "revive", x: p.x, z: p.z, y: (p.y ?? 0) + 1 });
    }
  }
}
/** 武器庫防衛: 兵士を金庫の外へ押し戻す。 */
function keepOutOfVault(living: Player[]) {
  for (const p of living) {
    const distance = Math.hypot(p.x, p.z);
    // Blender vault including its corners plus the soldier's body clearance.
    if (distance < 1.95) {
      p.x = distance > 0 ? (p.x / distance) * 1.95 : 1.95;
      p.z = distance > 0 ? (p.z / distance) * 1.95 : 0;
    }
  }
}
/** 生存者がいないtickの終了処理。 */
function endWipedTick(w: World) {
  if (w.defense && !w.front) {
    finishDefenseTick(w);
    return;
  }
  if (w.solo) {
    endSoloTick(w);
    return;
  }
  // 前線作戦の全滅判定は、この共通戦闘tickの後に作戦側で行う。
  if (w.front) return;
  finish(w, false, "部隊が全員ダウンしました");
}
/** 通常作戦: 出現予定の1体を出す。 */
function spawnWaveTroop(w: World, wave: Wave) {
  if (
    w.spawned < troopCount(wave) &&
    pendingFoundryCount(w) === 0 &&
    w.enemies.length < LIMITS.enemies &&
    w.time >= w.nextSpawn
  ) {
    const kind = troopAt(wave, w.spawned);
    const factory = w.enemies.find(
      (e) =>
        e.kind === "boss" && !e.segments && e.hp > 0 && foundryPhase(e) >= 2,
    );
    // Existing wave budget only: fabrication relocates the scheduled unit.
    if (factory && kind === "spitter") {
      spawn(
        w,
        kind,
        factory.x + 5,
        factory.z,
        "crown",
        waveSizeSlot(w, wave.bosses.length + w.spawned),
      );
      factory.fabrication = 0.8;
    } else
      spawn(
        w,
        kind,
        undefined,
        undefined,
        "crown",
        waveSizeSlot(w, wave.bosses.length + w.spawned),
      );
    w.spawned++;
    w.nextSpawn = w.time + wave.interval;
  }
}
/** 通常作戦: 波の掃討判定と次の波への移行。作戦が完了したら true。 */
function advanceWave(
  w: World,
  plan: ReturnType<typeof stageFor>,
  wave: Wave,
  living: Player[],
) {
  if (
    w.spawned >= troopCount(wave) &&
    w.enemies.every((e) => e.hp <= 0) &&
    pendingFoundryCount(w) === 0
  ) {
    if (w.wave === plan.waves.length) {
      finish(w, true);
      return true;
    }
    w.waveClearAt ??= w.time;
  } else w.waveClearAt = null;
  if (w.waveClearAt !== null && w.time - w.waveClearAt >= WAVE_INTERVAL) {
    w.wave++;
    w.waveAt = w.time;
    w.waveClearAt = null;
    w.waveKills = 0;
    for (const p of living) p.hp = Math.min(160, p.hp + 45);
    beginWave(w);
  }
  return false;
}
/** 個体差（速度・威力）を反映した、このtickの敵の性能。 */
interface EnemyTuning {
  speed: number;
  damage: number;
  radius: number;
  cruise: number;
}
function liftEnemyToFloor(w: World, e: Enemy) {
  // Repair pre-relief checkpoint heights before targeting or movement.
  // This also covers dormant enemies and segmented chains.
  if (e.foundry?.attack?.phase === "flight") return;
  for (const node of wormNodes(e)) {
    if (e.kind === "crawler" && e.pleat) continue;
    const blocks = mapFor(w).blocks;
    const ground = groundHeight(node.x, node.z, blocks);
    const radius = ENEMIES[e.kind].radius * (ENEMIES[e.kind].cruise ? 1 : 0.65);
    const floor =
      blocks !== CAVE_BLOCKS &&
      blocked(node.x, node.z, radius, Math.max(node.y, ground), blocks)
        ? roofHeight(node.x, node.z, radius, blocks)
        : ground;
    if (node.y < floor) {
      if (node === e && e.jumpFrom !== undefined) e.jumpFrom += floor - node.y;
      node.y = floor;
    }
  }
}
/** 溜めの解放: FOUNDRY ZERO の範囲爆発。 */
function releaseFoundryBurst(
  w: World,
  e: Enemy,
  def: EnemyTuning,
  living: Player[],
) {
  releaseFoundryGroundHit(
    w,
    e,
    { x: e.tx, z: e.tz },
    FOUNDRY_ATTACKS.burst.radius,
    def.damage,
    living,
  );
  e.cool = STRUCTURE_TIMING.boss.cooldown * enemyStatSize(e);
}
/** 溜めの解放: 射撃型の発射。 */
function releaseVolley(w: World, e: Enemy, t: Player, def: EnemyTuning) {
  const dist = Math.hypot(e.tx - e.x, e.tz - e.z);
  for (const spread of e.kind === "ant" ? HOUND_VOLLEY_SPREADS : [0]) {
    const angle = Math.atan2(e.tx - e.x, e.tz - e.z) + spread;
    const speed = e.kind === "hornet" ? 19 : HOUND_VOLLEY_SPEED;
    const height = eye(e);
    const targetY = (e.ty ?? t.y ?? 0) + HOUND_VOLLEY_TARGET_HEIGHT;
    const length = Math.max(1e-8, Math.hypot(dist, targetY - height));
    const flight = Math.max(0.3, dist / speed);
    const gravity = e.kind === "ant" ? HOUND_VOLLEY_GRAVITY : 0;
    if (w.projectiles.length < 100)
      w.projectiles.push({
        id: ++w.serial,
        x: e.x,
        z: e.z,
        y: height,
        dx:
          e.kind === "hornet"
            ? ((e.tx - e.x) / length) * speed
            : Math.sin(angle) * speed,
        dz:
          e.kind === "hornet"
            ? ((e.tz - e.z) / length) * speed
            : Math.cos(angle) * speed,
        // Cross the player's body at the aimed position, then fall to
        // the ground beyond it if they move away. Aiming at y=0 made
        // short/medium-range volleys pass underneath a standing player.
        dy:
          e.kind === "hornet"
            ? ((targetY - height) / length) * speed
            : gravity
              ? (targetY - height) / flight + 0.5 * gravity * flight
              : ((targetY - height) / Math.max(1, dist)) * speed,
        gravity,
        ...(e.kind === "hornet" ? { style: "stake" as const } : {}),
        life: 4,
        owner: "enemy",
        damage: def.damage,
        rocket: false,
      });
  }
  e.cool = 2.7;
}
/** 溜めの解放: PLEAT の突進。進めなければ前方への打撃。 */
function releasePleatStrike(
  w: World,
  e: Enemy,
  def: EnemyTuning,
  living: Player[],
) {
  const area = pleatStrike(e, mapFor(w).blocks);
  if (area.travel > 0 && e.pleat) {
    e.pleat.strike = {
      dx: area.dx,
      dz: area.dz,
      remaining: area.travel,
      hit: [],
      travelled: 0,
    };
    event(w, {
      type: "burst",
      x: e.x + area.dx * 1.25,
      z: e.z + area.dz * 1.25,
      y: e.pleat.body.y,
      radius: 1.25,
    });
    e.cool = 1.2;
    return;
  }
  const ax = e.tx - e.x,
    az = e.tz - e.z;
  const length = Math.max(0.001, Math.hypot(ax, az));
  event(w, {
    type: "burst",
    x: e.x + (ax / length) * 1.25,
    z: e.z + (az / length) * 1.25,
    y: e.pleat?.body.y ?? e.y + 0.3,
    radius: 1.25,
  });
  for (const p of living) {
    const px = p.x - e.x,
      pz = p.z - e.z,
      pd = Math.hypot(px, pz);
    if (
      pd < 2.5 &&
      Math.abs((p.y ?? 0) - e.y) < 2.5 &&
      (px * ax + pz * az) / (Math.max(0.001, pd) * length) >= 0.5 &&
      visible(e, p, mapFor(w).blocks)
    )
      hurtPlayer(w, p, def.damage, false, { x: e.x - p.x, z: e.z - p.z });
  }
  e.cool = 1.2;
}
/** 溜めの解放: 近接攻撃。 */
function releaseMelee(
  w: World,
  e: Enemy,
  t: Player,
  d: number,
  def: EnemyTuning,
) {
  if (d < 2.5 && Math.abs(e.y - (t.y ?? 0)) < 2)
    hurtPlayer(w, t, def.damage, false, { x: e.x - t.x, z: e.z - t.z });
  e.cool = 1.2;
  if (e.kind === "spider") {
    const recovery =
      STRUCTURE_TIMING.crawler.duration - STRUCTURE_TIMING.crawler.impact;
    e.jumpWait = Math.max(e.jumpWait ?? 0, recovery);
    e.wallCooldown = Math.max(e.wallCooldown ?? 0, recovery);
  }
}
/** 攻撃の溜めを進め、終わったtickに種別ごとの攻撃を出す。 */
function stepWindup(
  w: World,
  e: Enemy,
  t: Player,
  d: number,
  def: EnemyTuning,
  living: Player[],
  dt: number,
) {
  if (e.kind === "hornet" && e.wind > 0.4) {
    const locked = living.find((p) => p.id === e.targetId);
    if (locked) {
      e.tx = locked.x;
      e.tz = locked.z;
    }
  }
  e.wind -= dt;
  if (e.kind === "crawler" && e.wind < 1e-9) e.wind = 0;
  if (e.wind <= 0) {
    if (e.kind === "boss") releaseFoundryBurst(w, e, def, living);
    else if (
      e.kind === "spitter" ||
      (e.kind === "ant" && Math.hypot(e.tx - e.x, e.tz - e.z) > 2.5) ||
      e.kind === "hornet"
    )
      releaseVolley(w, e, t, def);
    else if (e.kind === "crawler") releasePleatStrike(w, e, def, living);
    else releaseMelee(w, e, t, d, def);
  }
}
/** 目標への接近・後退・旋回。 */
function advanceEnemy(
  w: World,
  e: Enemy,
  t: Player,
  d: number,
  def: EnemyTuning,
  special: ReturnType<typeof specialMotion>,
  dt: number,
) {
  const stop =
    mapFor(w).blocks === CAVE_BLOCKS && !visible(e, t, mapFor(w).blocks)
      ? 0
      : e.kind === "spitter"
        ? 17
        : e.kind === "boss"
          ? 10
          : 2;
  if ((d > stop || (e.kind === "spitter" && d < 16)) && !special) {
    const direction = pursuitDirection(w, e, t);
    if (e.kind === "spitter" && d < 16) {
      direction.x *= -1;
      direction.z *= -1;
    }
    if (e.kind === "crawler") {
      if (!e.lungeWait && d < 10 && d > 3) {
        e.lunge = 0.35;
        e.lungeWait = 2;
      }
      if ((e.lunge ?? 0) > 0) {
        direction.x *= 2.2;
        direction.z *= 2.2;
      }
    }
    if (e.kind === "hornet" && d < 9) {
      const dx = direction.x;
      direction.x = -direction.z;
      direction.z = dx;
    }
    if (def.cruise) {
      // Straight line, but only into space it has actually climbed above.
      const nx = e.x + direction.x * def.speed * dt,
        nz = e.z + direction.z * def.speed * dt;
      if (!blocked(nx, nz, def.radius, e.y, mapFor(w).blocks)) {
        e.x = nx;
        e.z = nz;
      }
    } else {
      const old = { x: e.x, z: e.z };
      move(
        e,
        direction.x * def.speed * dt,
        direction.z * def.speed * dt,
        def.radius * 0.65,
        mapFor(w).blocks,
      );
      if (Math.hypot(e.x - old.x, e.z - old.z) < 0.01)
        move(
          e,
          Math.sign(-e.x || 1) * def.speed * dt,
          0,
          def.radius * 0.65,
          mapFor(w).blocks,
        );
    }
  }
}
function holdFlightHeight(
  w: World,
  e: Enemy,
  t: Player,
  d: number,
  def: EnemyTuning,
  special: ReturnType<typeof specialMotion>,
  dt: number,
) {
  // Choose flight height independently of target proximity.
  if (def.cruise && !special) {
    // Obstacle clearance takes priority over the chosen flight height.
    const ahead = Math.max(
      roofHeight(e.x, e.z, def.radius, mapFor(w).blocks),
      roofHeight(
        e.x + ((t.x - e.x) / Math.max(0.001, d)) * 3,
        e.z + ((t.z - e.z) / Math.max(0.001, d)) * 3,
        def.radius,
        mapFor(w).blocks,
      ),
    );
    if (w.time >= (e.flightUntil ?? 0)) {
      const cycle = Math.floor(w.time / 3.5);
      let flightSeed =
        Math.imul(e.id + 31, 374761393) ^ Math.imul(cycle + 7, 668265263);
      flightSeed = Math.imul(flightSeed ^ (flightSeed >>> 13), 1274126177);
      const choice = ((flightSeed ^ (flightSeed >>> 16)) >>> 0) / 4294967296;
      e.flightHeight =
        RAY_MIN_FLIGHT_HEIGHT +
        choice * (RAY_MAX_FLIGHT_HEIGHT - RAY_MIN_FLIGHT_HEIGHT);
      e.flightUntil = w.time + 3.5;
    }
    let want = Math.max(ahead ? ahead + 1.5 : 0, e.flightHeight ?? def.cruise);
    if (mapFor(w).blocks === CAVE_BLOCKS) want = Math.min(want, 5);
    const step = 9 * dt;
    e.y += Math.max(-step, Math.min(step, want - e.y));
  }
}
/** 射程と視線の条件がそろったら攻撃の溜めを始める。 */
function beginWindup(
  w: World,
  e: Enemy,
  t: Player,
  target: Player,
  d: number,
  living: Player[],
) {
  const forcedSkill = w.anomalyTest ? anomalyTestDesiredSkill(w, e) : undefined;
  const forcedKind =
    forcedSkill === "pleat-strike"
      ? "crawler"
      : forcedSkill === "volley"
        ? "ant"
        : forcedSkill === "leaper-jump"
          ? "spider"
          : forcedSkill === "prism-shot"
            ? "spitter"
            : forcedSkill === "ray-shot"
              ? "hornet"
              : forcedSkill === "foundry-burst"
                ? "boss"
                : undefined;
  if (
    e.cool <= 0 &&
    (e.kind === "boss"
      ? d <= FOUNDRY_ATTACKS.burst.range
      : d <
        (e.kind === "spitter"
          ? 33
          : e.kind === "ant"
            ? 18
            : e.kind === "hornet"
              ? 24
              : 2.6)) &&
    (e.kind !== "spider" || ((e.jump ?? 0) <= 0 && (e.perch ?? 0) <= 0)) &&
    (e.kind !== "crawler" ||
      (Math.abs((t.y ?? 0) - e.y) < 2.5 &&
        !e.pleat?.transfer &&
        !e.pleat?.settling &&
        !e.pleat?.poseHeld)) &&
    (e.kind === "hornet"
      ? rayVisible(e, t, mapFor(w).blocks)
      : visible(e, t, mapFor(w).blocks)) &&
    (!forcedSkill || (forcedKind === e.kind && anomalyTestArmSkill(w, e)))
  ) {
    e.wind =
      e.kind === "boss"
        ? STRUCTURE_TIMING.boss.wind
        : e.kind === "hornet"
          ? STRUCTURE_TIMING.hornet.wind
          : e.kind === "spitter" || e.kind === "ant"
            ? 0.8
            : STRUCTURE_TIMING.crawler.wind;
    e.tx = t.x;
    e.ty = t.y ?? 0;
    e.tz = t.z;
    if (e.kind === "crawler" && target !== t) {
      e.tx = target.x;
      e.tz = target.z;
      if (pleatStrike(e, mapFor(w).blocks).travel === 0) {
        e.tx = t.x;
        e.tz = t.z;
      }
    }
    if (e.kind === "boss") {
      const point = clusterPoint(living, FOUNDRY_ATTACKS.burst.radius, (p) =>
        visible(e, p, mapFor(w).blocks),
      )!;
      e.tx = point.x;
      e.tz = point.z;
    }
    if (forcedSkill) anomalyTestBeginSkill(w, e, forcedSkill);
  }
}
/** 敵1体の1tick。 */
function stepEnemy(
  w: World,
  e: Enemy,
  living: Player[],
  previousPositions: Map<string, { x: number; z: number }>,
  dt: number,
) {
  if (e.hp <= 0) return;
  liftEnemyToFloor(w, e);
  e.hurt = Math.max(0, e.hurt - dt);
  if (w.training) return;
  if (frontEnemyFrozen(w, e)) return;
  const anomalyId = w.anomalyTest ? anomalyTestEnemyId(w, e) : undefined;
  if (anomalyId && w.anomalyTest!.enemies[anomalyId].action === "wait") return;
  // 巨大化中のツギホの近くにいる敵は、その持ち主を優先して狙う（同行なしでは常に未該当）。
  const t = w.defense
    ? defenseTarget(w, e, w.players)
    : (buddyTauntTarget(w, w.buddies, e, living) ??
      selectStructureTarget(e, living, (p) => visible(e, p, mapFor(w).blocks)));
  // An earlier enemy can down the last target in this same tick.
  if (!t) return;
  if (e.wind <= 0) e.targetId = t.id;
  if (e.kind === "boss" && !e.segments) {
    e.phase = foundryPhase(e);
    e.fabrication = Math.max(0, (e.fabrication ?? 0) - dt);
  }
  const d = Math.hypot(t.x - e.x, t.z - e.z),
    def = {
      ...ENEMIES[e.kind],
      // 減速は追跡移動（advanceEnemy の def.speed）に効く。ワームの経路移動や
      // enemy-motion.ts の特殊移動・跳躍は独自の速度を使うため今回は対象外。
      speed:
        ENEMIES[e.kind].speed * enemySpeedFactor(e) * enemySlowFactor(w, e),
      damage: ENEMIES[e.kind].damage * enemyStatSize(e),
    };
  const movement = anomalyTestMovement(w, e);
  if (movement) {
    e.wind = 0;
    e.cool = Math.max(e.cool, 10);
    if (e.pleat) delete e.pleat.strike;
    const moveTarget = anomalyTestMoveTarget(w, e, t);
    if (e.kind === "harrow") {
      const stance = anomalyTestStance(w, e);
      if (!e.harrow && stance === "air")
        e.harrowSwitchAt = e.harrowAirborne ? w.time + 1000 : w.time;
      else if (!e.harrow && stance === "ground")
        e.harrowSwitchAt = e.harrowAirborne ? w.time : w.time + 1000;
      stepHarrow(w, e, moveTarget, living, dt);
      return;
    }
    if (e.kind === "calyx") {
      e.pollenReadyAt = Infinity;
      stepCalyx(w, e, moveTarget, living, dt);
      return;
    }
    if (e.kind === "bastion") {
      if (e.bastion) {
        e.bastion.phase = "guard";
        e.bastion.armor = 0;
        e.bastion.aim = undefined;
        e.bastion.volley = undefined;
        e.bastion.readyAt = Infinity;
        e.bastion.aimReadyAt = Infinity;
      }
      stepBastion(w, e, moveTarget, dt);
      return;
    }
    if (e.segments) {
      if (e.omega) cancelOmega(e);
      e.omegaReadyAt = Infinity;
      for (const node of wormNodes(e)) {
        node.acidAt = Infinity;
        node.pulseAim = undefined;
      }
      moveWorm(w, e, dt, moveTarget, true);
      return;
    }
    const moveDistance = Math.hypot(moveTarget.x - e.x, moveTarget.z - e.z);
    const moveSpecial = specialMotion(w, e, moveTarget, dt);
    advanceEnemy(w, e, moveTarget, moveDistance, def, moveSpecial, dt);
    holdFlightHeight(w, e, moveTarget, moveDistance, def, moveSpecial, dt);
    return;
  }
  if (e.active === false) {
    if (
      !living.some(
        (p) =>
          Math.hypot(p.x - e.x, p.z - e.z) < 18 &&
          visible(e, p, mapFor(w).blocks),
      )
    )
      return;
    e.active = true;
  }
  if (e.kind === "harrow") {
    stepHarrow(w, e, t, living, dt);
    return;
  }
  if (e.kind === "calyx") {
    stepCalyx(w, e, t, living, dt);
    return;
  }
  if (e.kind === "bastion") {
    stepBastion(w, e, t, dt);
    return;
  }
  if (e.segments) {
    moveWorm(w, e, dt);
    return;
  }
  if (e.kind === "crawler") {
    e.lungeWait = Math.max(0, (e.lungeWait ?? 0) - dt);
    e.lunge = Math.max(0, (e.lunge ?? 0) - dt);
  }
  e.cool -= dt;
  if (e.kind === "boss" && stepFoundryAttack(w, e, t, d, def.damage, living))
    return;
  const previous = previousPositions.get(t.id);
  let target = t;
  if (
    e.kind === "crawler" &&
    previous &&
    dt > 0 &&
    e.pleat &&
    e.pleat.up.y > 0.95 &&
    !e.pleat.transfer &&
    !e.pleat.settling &&
    !e.pleat.poseHeld
  ) {
    const vx = (t.x - previous.x) / dt,
      vz = (t.z - previous.z) / dt;
    const lead = 0.8 * Math.min(1, 8.4 / Math.max(0.001, Math.hypot(vx, vz)));
    target = { ...t, x: t.x + vx * lead, z: t.z + vz * lead };
  }
  const special = specialMotion(w, e, target, dt);
  const strike = e.kind === "crawler" ? e.pleat?.strike : undefined;
  if (strike?.from) {
    const area = {
      ...strike.from,
      dx: strike.dx,
      dz: strike.dz,
      travel: strike.travelled,
    };
    for (const p of living) {
      if (
        !strike.hit.includes(p.id) &&
        insidePleatStrike(area, p) &&
        visible(e, p, mapFor(w).blocks)
      ) {
        strike.hit.push(p.id);
        hurtPlayer(w, p, def.damage, false, { x: e.x - p.x, z: e.z - p.z });
      }
    }
    if (strike.remaining <= 0) {
      delete e.pleat!.strike;
      if (w.anomalyTest) anomalyTestCompleteSkill(w, e, "pleat-strike");
    }
    return;
  }
  if (e.wind > 0) {
    if (
      w.anomalyTest &&
      anomalyTestSkillArmed(w, e) &&
      anomalyTestActiveSkill(w, e) === undefined
    )
      anomalyTestBeginSkill(w, e);
    stepWindup(w, e, t, d, def, living, dt);
    if (
      w.anomalyTest &&
      e.wind <= 0 &&
      anomalyTestActiveSkill(w, e) &&
      !e.pleat?.strike
    )
      anomalyTestCompleteSkill(w, e);
    return;
  }
  advanceEnemy(w, e, t, d, def, special, dt);
  holdFlightHeight(w, e, t, d, def, special, dt);
  beginWindup(w, e, t, target, d, living);
}
/** ロケット弾の爆発と、直撃で撃破した通常敵からの誘爆。 */
function detonateRocket(w: World, q: Projectile, direct: Enemy | undefined) {
  // Rounds fired before weapons carried their own blast read as the
  // original rocket, so its numbers stay exactly what they were.
  const blast = q.radius ?? 6.5,
    blastFamily = q.family ?? "rocket",
    // The original reached zero at 9m for a 6.5m blast; keeping that
    // proportion means a bigger blast never turns damage negative.
    reach = (blast * 9) / 6.5,
    chainBlast = (blast * 3.5) / 6.5;
  event(w, {
    type: "burst",
    radius: blast,
    weapon: blastFamily,
    x: q.x,
    z: q.z,
    y: q.y,
    owner: q.owner,
  });
  for (const e of w.enemies) {
    for (const b of enemyBodies(e).sort(
      (a, b) => Number(a.part === 0) - Number(b.part === 0) || a.part - b.part,
    )) {
      const d = Math.hypot(b.x - q.x, b.z - q.z, b.y - q.y);
      // HARROW and FOUNDRY ZERO can exceed a weapon's entire blast radius.
      // Measure its blast overlap at the same surface used for direct hits.
      // Keep the existing distance curve for every other enemy.
      const blastDistance =
        e.kind === "harrow" || e.kind === "boss"
          ? Math.max(0, d - b.radius)
          : d;
      if (blastDistance >= blast) continue;
      const clear =
        d < 0.01 ||
        wallDistance(
          q.x,
          q.y,
          q.z,
          (b.x - q.x) / d,
          (b.y - q.y) / d,
          (b.z - q.z) / d,
          d,
          mapFor(w).blocks,
        ) >=
          d - 0.01;
      if (clear) raisingHit(w, q.owner, e, blastFamily, q.id);
      if (clear && w.front?.growthVersion === 3 && q.frontShot !== undefined)
        frontManualHit(
          w,
          e,
          q.damage * (1 - blastDistance / reach),
          q.owner,
          q.frontShot,
          b.part,
          blastFamily,
          q.frontSlot,
        );
      else if (clear)
        hurtEnemy(
          w,
          e,
          q.damage * (1 - blastDistance / reach),
          q.owner,
          b.part,
        );
    }
  }
  // Only the directly hit, defeated normal enemy can trigger one burst.
  // Damage from this secondary burst never enters this trigger again.
  if (
    q.chain &&
    direct &&
    direct.hp <= 0 &&
    direct.kind !== "boss" &&
    direct.kind !== "harrow" &&
    w.phase === "battle"
  ) {
    event(w, {
      type: "burst",
      radius: chainBlast,
      weapon: blastFamily,
      x: direct.x,
      z: direct.z,
      y: eye(direct),
      owner: q.owner,
    });
    for (const e of w.enemies) {
      const d = Math.hypot(
        e.x - direct.x,
        e.z - direct.z,
        eye(e) - eye(direct),
      );
      const blastDistance =
        e.kind === "harrow" || e.kind === "boss"
          ? Math.max(0, d - (enemyBodies(e)[0]?.radius ?? 0))
          : d;
      if (
        e.hp > 0 &&
        blastDistance < chainBlast &&
        visible(direct, e, mapFor(w).blocks)
      )
        hurtEnemy(
          w,
          e,
          q.damage * 0.5 * (1 - blastDistance / (chainBlast * 2)),
          q.owner,
        );
    }
  }
}
/** 弾1発の1tick。 */
function stepProjectile(w: World, q: Projectile, living: Player[], dt: number) {
  if (q.style === "pollen") {
    advancePollen(w, q, dt);
    return;
  }
  if (q.style === "laser" || q.style === "barrage") {
    advanceFastEnemyProjectile(w, q, living, dt);
    return;
  }
  const dx = q.dx * dt,
    dz = q.dz * dt,
    dy = q.dy * dt - 0.5 * (q.gravity ?? 0) * dt * dt,
    dist = Math.hypot(dx, dy, dz);
  const blocks = mapFor(w).blocks;
  const wall =
    q.rocket && dist === 0
      ? 0
      : wallDistance(
          q.x,
          q.y,
          q.z,
          dx / dist,
          dy / dist,
          dz / dist,
          dist,
          blocks,
        );
  let covered = q.rocket && dist === 0 ? 0 : Math.min(1, wall / dist);
  let direct: Enemy | undefined;
  let surfaceHit = wall < dist;
  if (q.rocket) {
    // wallDistance already clips terrain rays. Flat ground also stops a round
    // at the crossing, rather than at a later endpoint beneath the floor.
    const underFloor = (fraction: number) =>
      q.y + dy * fraction <=
      groundHeight(q.x + dx * fraction, q.z + dz * fraction, blocks);
    if (underFloor(0)) {
      covered = 0;
      surfaceHit = true;
    } else if (underFloor(covered)) {
      let low = 0,
        high = covered;
      for (let n = 0; n < 20; n++) {
        const middle = (low + high) / 2;
        if (underFloor(middle)) high = middle;
        else low = middle;
      }
      covered = high;
      surfaceHit = true;
    }
    // Scan every body before moving the round. A nearer intersection wins
    // regardless of enemy order; an obstacle wins an exact-distance tie.
    if (q.life > 0)
      for (const e of w.enemies) {
        if (e.hp <= 0) continue;
        for (const body of enemyBodies(e)) {
          const entry = projectileSphereEntry(q, dx, dy, dz, body, covered);
          if (
            entry !== undefined &&
            (entry < covered ||
              (entry === covered && (direct ? e.id < direct.id : !surfaceHit)))
          ) {
            covered = entry;
            direct = e;
          }
        }
      }
  }
  q.x += dx * covered;
  q.z += dz * covered;
  q.y += dy * covered;
  q.dy -= (q.gravity ?? 0) * dt;
  q.life -= dt;
  const floor = groundHeight(q.x, q.z, blocks);
  let hit = surfaceHit || q.y <= floor || q.life <= 0;
  q.y = Math.max(floor, q.y);
  if (q.rocket) {
    hit ||= !!direct;
    if (hit) detonateRocket(w, q, direct);
  } else {
    // BASTION's rounds move over 1m per tick, so they test the whole
    // segment they crossed instead of only the end point.
    const swept = q.style === "bastion";
    for (const p of living)
      if (
        !hit &&
        (swept
          ? segmentDistance(
              p.x,
              (p.y ?? 0) + 1.2,
              p.z,
              q,
              dx,
              dy,
              dz,
              wall / dist,
            )
          : Math.hypot(p.x - q.x, p.z - q.z, (p.y ?? 0) + 1.2 - q.y)) < 1
      ) {
        hurtPlayer(w, p, q.damage, false, { x: -q.dx, z: -q.dz });
        hit = true;
      }
  }
  if (hit) {
    if (!q.rocket) event(w, { type: "acid", x: q.x, y: q.y, z: q.z });
    q.life = -1;
  }
}
export function step(w: World, inputs: Record<string, Input>, dt = 0.05) {
  if (w.phase !== "battle") return;
  if (!w.players.some((p) => p.connected)) return;
  dt = Math.min(0.1, Math.max(0, dt));
  w.time += dt;
  if (w.anomalyTest) w.anomalyTest.metrics.elapsed += dt;
  if (w.buddies)
    tickBuddyCombat(w, w.buddies, inputs, dt, (p, b) =>
      buddyFollowTarget(
        { x: p.x, y: p.y ?? 0, z: p.z, yaw: p.yaw },
        {
          tatara: 0.93,
          yosuga: 0.52,
          tobari: 0.43,
          oriha: 0.88,
          hitomi: 0.35,
          shizuku: 0.45,
          tsugiho: 0.4,
        }[b.buddyId],
        mapFor(w).blocks,
        b.visible ? b : undefined,
      ),
    );
  if (w.front) tickFrontEffects(w);
  if (w.solo) w.solo.invincible = Math.max(0, w.solo.invincible - dt);
  const previousPositions = new Map(
    w.players.map((p) => [p.id, { x: p.x, z: p.z }]),
  );
  for (const p of w.players)
    if (p.connected) stepPlayer(w, p, inputs[p.id] ?? neutral(), dt);
  stepRevives(w, inputs, dt);
  const living = w.players.filter((p) => p.hp > 0 && p.connected);
  if (w.defense) keepOutOfVault(living);
  if (!living.length) {
    endWipedTick(w);
    return;
  }
  const plan = stageFor(w);
  const wave = plan.waves[w.wave - 1];
  if (!wave) return;
  if (w.anomalyTest) applyAnomalyTestUpdates(w);
  if (w.front) {
    /* 改装版の出現予定は front-run が管理する。 */
  } else if (w.defense) defenseSpawn(w);
  else if (w.anomalyTest) {
    /* ANOMALYテストは専用設定の差分だけを applyAnomalyTestUpdates で反映する。 */
  } else if (w.solo && !w.training) soloSpawnAndProgress(w);
  else if (!w.training && !w.rebuild) {
    spawnWaveTroop(w, wave);
    if (advanceWave(w, plan, wave, living)) return;
  }
  if (w.defense) living.push(w.defense.armory);
  for (const e of w.enemies) stepEnemy(w, e, living, previousPositions, dt);
  for (const q of w.projectiles) stepProjectile(w, q, living, dt);
  w.projectiles = w.projectiles.filter((q) => q.life > 0);
  w.enemies = w.enemies.filter((e) => e.hp > 0);
  if (w.anomalyTest) replaceKilledAnomalyTestEnemies(w);
  if (
    w.anomalyTest?.mode === "live" &&
    !w.enemies.length &&
    Object.values(w.anomalyTest.enemies).some((setting) => setting.count > 0) &&
    pendingFoundryCount(w) === 0
  )
    finish(w, true, "ANOMALYをすべて撃破しました");
  stepPollen(w, living, dt);
  stepHarrowMissiles(w, living, dt);
  flushFoundrySpawns(w);
  if (w.front) {
    /* 改装版の任務終了は front-run が管理する。 */
  } else if (w.defense) finishDefenseTick(w);
  else if (w.anomalyTest) {
    /* 観察中の試行は明示的な終了操作まで続ける。 */
  } else if (w.solo && !w.training) endSoloTick(w);
  else if (!w.training && !w.rebuild && w.time > 600)
    finish(w, false, "作戦時間の上限（10分）に達しました");
}
export function validInput(v: unknown): v is Input {
  if (!v || typeof v !== "object") return false;
  const i = v as Input;
  return (
    ["mx", "mz", "yaw", "pitch", "seq"].every((k) =>
      Number.isFinite(i[k as keyof Input]),
    ) &&
    Math.abs(i.mx) <= 1 &&
    Math.abs(i.mz) <= 1 &&
    Math.abs(i.yaw) <= Math.PI &&
    i.pitch >= -0.8 &&
    i.pitch <= MAX_PITCH &&
    (i.cameraAim === undefined || typeof i.cameraAim === "boolean") &&
    (i.jump === undefined || typeof i.jump === "boolean") &&
    (i.buddySkill === undefined || typeof i.buddySkill === "boolean") &&
    (i.buddyCharge === undefined || typeof i.buddyCharge === "boolean") &&
    Number.isSafeInteger(i.seq) &&
    i.seq >= 0 &&
    ["fire", "reload", "dodge", "swap", "revive"].every(
      (k) => typeof i[k as keyof Input] === "boolean",
    )
  );
}
