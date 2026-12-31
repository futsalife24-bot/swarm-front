import { BUDDY_ASSETS } from "./buddy-assets";
import { BUDDY_LINK_ENABLED } from "../shared/balance-config";
import { buddyWeaponLink, linkBonusRatio } from "../shared/buddy-link";
import { buddyLinkCoefficient } from "../shared/buddy-roster";
import type { Weapon } from "../shared/defs";
import type { ProgressSave } from "./progression-save";
import type {
  BuddyCatalogItem,
  BuddySkillView,
  BuddyUiState,
} from "./buddy-ui";
import {
  BUDDY_COMBAT,
  BUDDY_SKILL_KIND,
  buddyChargeState,
  buddyLinkStatus,
  buddyMode,
  buddySealed,
  buddySkillNumbers,
} from "../shared/buddy-combat";
import {
  BUDDY_IDS,
  BUDDY_LEVEL_CAPS,
  BUDDY_BREAKTHROUGH_COSTS,
  BUDDY_RECRUIT_RULES,
  buddyLevel,
  buddyXpForLevel,
  freshBuddyProgress,
  validBuddyProgress,
  isBuddyId,
  type BuddyId,
} from "../shared/buddy-progression";
import type { World } from "../shared/game";
import { maxHp } from "../shared/solo-progression";

const percent = (fraction: number) => Math.round(fraction * 100);

export interface AdvanceBuddyView {
  status: "present" | "none" | "unavailable";
  name?: string;
  level?: number | null;
  elementLabel?: string;
  skillName?: string;
  skillText?: string;
  /** 1段階に要する秒と最大段階（自動チャージ）。 */
  stageSeconds?: number;
  maxStage?: number;
  /** 現在の段階（0〜maxStage）と次の段階までの進み。読めない時は null。 */
  stage?: number | null;
  stageProgress?: number | null;
  activeRemaining?: number | null;
  unavailable?: string | null;
  /** 武器連動の強さと、今かかっているか。連動しない戦闘では null。 */
  link?: { multiplier: number; active: boolean } | null;
}

/** 停止画面は出撃中の実体だけを読む。保存中の選択や育成値へ置換しない。 */
export function getAdvanceBuddyView(
  world: World | null,
  ownerId: string,
): AdvanceBuddyView {
  if (!world || !buddyMode(world)) return { status: "unavailable" };
  const state = world.buddies;
  if (!state) return { status: "none" };
  if (state.run !== world.run || !state.entries)
    return { status: "unavailable" };
  const entry = state.entries[ownerId];
  if (!entry) return { status: "none" };
  if (!isBuddyId(entry.buddyId)) return { status: "unavailable" };
  const owner = world.players.find((p) => p.id === ownerId);
  if (!owner) return { status: "unavailable" };
  const item = catalogItem(entry.buddyId);
  const seconds = (until: number | undefined) =>
    Number.isFinite(until) && Number.isFinite(world.time)
      ? Math.max(0, until! - world.time)
      : null;
  const buff = state.buffs?.[ownerId];
  const kind = BUDDY_SKILL_KIND[entry.buddyId];
  // 敵へのデバフ（弱点・減速）は複数の敵に散るため、持ち主側の効果中表示は出さない。
  // ツギホは引きつけ（巨大化）の残りを効果中として出す。
  const until =
    kind === "heal"
      ? entry.healUntil
      : kind === "guard"
        ? state.buffs
          ? (buff?.guardUntil ?? 0)
          : undefined
        : kind === "boost"
          ? state.buffs
            ? (buff?.boostUntil ?? 0)
            : undefined
          : kind === "smash"
            ? (entry.tauntUntil ?? 0)
            : 0;
  const charge =
    Number.isFinite(entry.chargeCycleStartedAt) && Number.isFinite(world.time)
      ? buddyChargeState(entry, world.time)
      : null;
  return {
    status: "present",
    name: item.name,
    level:
      Number.isSafeInteger(entry.level) && entry.level >= 1 && entry.level <= 40
        ? entry.level
        : null,
    elementLabel: item.elementLabel,
    skillName: item.skillName,
    skillText: item.skillText,
    stageSeconds: item.stageSeconds,
    maxStage: item.maxStage,
    stage: charge?.stage ?? null,
    stageProgress: charge?.progress ?? null,
    link: buddyLinkStatus(state, ownerId, world.time),
    activeRemaining:
      !owner.connected || owner.hp <= 0 ? 0 : until === 0 ? 0 : seconds(until),
    unavailable: !owner.connected
      ? "接続待ち"
      : owner.hp <= 0
        ? "戦闘不能"
        : entry.visible === false
          ? "バディが移動中です"
          : buddySealed(entry, world.time)
            ? "封じられています"
            : entry.buddyId === "yosuga" && owner.hp >= maxHp(world)
              ? "HPが満タンです"
              : null,
  };
}
/** 本人の役割・属性指定。外観色からの推測ではない。ヨスガは2026-12-02に無属性へ。 */
const identity = {
  tatara: { element: "fire", elementLabel: "火炎", role: "範囲攻撃" },
  yosuga: { element: "neutral", elementLabel: "無", role: "自己回復" },
  tobari: { element: "ice", elementLabel: "氷結", role: "防御支援" },
  oriha: { element: "lightning", elementLabel: "電撃", role: "身体強化" },
  hitomi: { element: "lightning", elementLabel: "電撃", role: "弱点露出" },
  shizuku: { element: "ice", elementLabel: "氷結", role: "足止め" },
  tsugiho: { element: "neutral", elementLabel: "無", role: "引きつけ" },
} as const;
/** 試作2体の技名。既存4体は従来どおり役割名をスキル名に使う。 */
const skillNames: Partial<Record<BuddyId, string>> = {
  hitomi: "大目玉の閃光",
  shizuku: "足元凍結",
  tsugiho: "巨大叩き潰し",
};
const meters = (n: number) => `${Math.round(n * 10) / 10}m`;
const secs = (n: number) => `${Math.round(n * 10) / 10}秒`;
function catalogItem(id: BuddyId): BuddyCatalogItem {
  const c = BUDDY_COMBAT;
  // 説明は最大段階（段階3＝従来の1回分）の実数値。段階が低いほど範囲・持続・威力が下がる。
  const n = buddySkillNumbers(id, c.maxStage);
  const skillText = {
    tatara: `バディ中心${meters(n.radius)}の敵へ火炎攻撃。`,
    yosuga: `持ち主だけを${secs(n.duration)}で最大HPの${percent(c.healFraction)}%回復。`,
    tobari: `持ち主と${meters(n.radius)}内の味方を${secs(n.duration)}、被ダメージ${percent(c.guardReduction)}%軽減。`,
    oriha: `持ち主と${meters(n.radius)}内の味方を${secs(n.duration)}、移動速度${percent(c.moveMultiplier - 1)}%増・回避再使用${percent(1 - c.evadeCooldownMultiplier)}%短縮。`,
    hitomi: `バディ中心${meters(n.radius)}の敵を${secs(n.duration)}弱点露出（被ダメージ${percent(c.weakMultiplier - 1)}%増）。`,
    shizuku: `バディ中心${meters(n.radius)}の敵を${secs(n.duration)}減速（移動${percent(1 - c.slowFactor)}%減）し、軽いダメージ。`,
    tsugiho: `${n.scale}倍に巨大化してバディ中心${meters(n.radius)}の敵を叩き潰す。そのまま${secs(n.duration)}その場に残り、${meters(c.tauntRadius)}内の敵の狙いを持ち主へ引きつける。巨大化は段階1で${c.giantScale[1]}倍、段階2で${c.giantScale[2]}倍。`,
  }[id];
  return {
    id,
    name: BUDDY_ASSETS[id].name,
    portrait: `${import.meta.env.BASE_URL}assets/buddy/portraits/${BUDDY_ASSETS[id].portrait}`,
    ...identity[id],
    skillName: skillNames[id] ?? identity[id].role,
    skillText: `${skillText}最大${c.maxStage}段階時。`,
    stageSeconds: c.stageSeconds,
    maxStage: c.maxStage,
  };
}
/** 進撃で選択中の兵士が装備している武器。 */
function sortieWeapons(save: ProgressSave): Weapon[] {
  const ids =
    save.soldiers.find((s) => s.id === save.selectedSoldier)?.equipped ?? [];
  return ids.flatMap((id) => save.inventory.find((w) => w.id === id) ?? []);
}
/**
 * 表示専用。旧保存へ書き込まず、壊れたデータを空の所持に見せない。
 * weapons は出撃に使う2丁。協力は共有武器庫の装備を渡す。
 */
export function getBuddyUiState(
  save: ProgressSave,
  weapons: readonly Weapon[] = sortieWeapons(save),
): BuddyUiState {
  const progress = save.buddies ?? freshBuddyProgress();
  if (!validBuddyProgress(progress)) throw Error("バディ保存を表示できません");
  const missing = BUDDY_IDS.filter((id) => !progress.owned[id]);
  const guaranteedNext =
    missing.length > 0 &&
    progress.pity >= BUDDY_RECRUIT_RULES.pityDuplicateLimit;
  const pool: readonly BuddyId[] = guaranteedNext ? missing : BUDDY_IDS;
  const owned: BuddyUiState["owned"] = {};
  const link = BUDDY_LINK_ENABLED ? buddyWeaponLink(weapons) : null;
  for (const id of BUDDY_IDS) {
    const growth = progress.owned[id];
    if (!growth) continue;
    const level = buddyLevel(growth),
      levelCap = BUDDY_LEVEL_CAPS[growth.breakthrough];
    owned[id] = {
      level,
      levelCap,
      xpIntoLevel: growth.xp - buddyXpForLevel(level),
      xpForNext:
        level >= levelCap
          ? null
          : buddyXpForLevel(level + 1) - buddyXpForLevel(level),
      breakthrough: growth.breakthrough,
      breakthroughMax: BUDDY_BREAKTHROUGH_COSTS.length,
      nextLevelCap: BUDDY_LEVEL_CAPS[growth.breakthrough + 1] ?? null,
      breakthroughCost: BUDDY_BREAKTHROUGH_COSTS[growth.breakthrough] ?? null,
      ...(link === null
        ? {}
        : {
            linkMultiplier: 1 + linkBonusRatio(link, buddyLinkCoefficient(id)),
          }),
    };
  }
  return {
    catalog: BUDDY_IDS.map(catalogItem),
    owned,
    // この版で戦えない子は一覧に無いので、同行なしとして見せる（保存は変えない）。
    selected: isBuddyId(progress.selected) ? progress.selected : null,
    starterChosen: progress.starterChosen,
    tickets: progress.tickets,
    fragments: progress.fragments,
    recruit: {
      ticketCost: BUDDY_RECRUIT_RULES.ticketCost,
      odds: BUDDY_IDS.map((id) => ({
        id,
        percent: pool.includes(id) ? 100 / pool.length : 0,
      })),
      pityCount: missing.length ? progress.pity : 0,
      // Claude側のpityThresholdも連続被り数の上限を表す。
      pityThreshold: BUDDY_RECRUIT_RULES.pityDuplicateLimit,
      guaranteedNext,
      duplicateFragments: BUDDY_RECRUIT_RULES.duplicateFragments,
      firstClearTickets: BUDDY_RECRUIT_RULES.firstClearTickets,
      repeatUnits: progress.repeatUnits,
      repeatUnitsPerTicket: BUDDY_RECRUIT_RULES.repeatUnitsPerTicket,
    },
  };
}
export function getBuddySkillView(
  world: World | null,
  ownerId: string,
  enabled: boolean,
): BuddySkillView | null {
  if (
    !world ||
    !buddyMode(world) ||
    world.phase !== "battle" ||
    world.buddies?.run !== world.run
  )
    return null;
  const entry = world.buddies.entries?.[ownerId];
  const owner = world.players.find((p) => p.id === ownerId);
  if (!entry || !owner || !isBuddyId(entry.buddyId)) return null;
  const item = catalogItem(entry.buddyId);
  const alive = owner.connected && owner.hp > 0;
  const buff = world.buddies.buffs?.[ownerId];
  const kind = BUDDY_SKILL_KIND[entry.buddyId];
  const until =
    kind === "heal"
      ? entry.healUntil
      : kind === "guard"
        ? (buff?.guardUntil ?? 0)
        : kind === "boost"
          ? (buff?.boostUntil ?? 0)
          : kind === "smash"
            ? (entry.tauntUntil ?? 0)
            : 0;
  // Displayは見た目の再生期限であり持続効果ではない。タタラの瞬間攻撃は0。
  const activeRemaining = alive ? Math.max(0, until - world.time) : 0;
  const unavailable = !owner.connected
    ? "接続待ち"
    : owner.hp <= 0
      ? "戦闘不能"
      : !enabled
        ? "操作できません"
        : !entry.visible
          ? "バディが移動中です"
          : buddySealed(entry, world.time)
            ? "封じられています"
            : entry.buddyId === "yosuga" && owner.hp >= maxHp(world)
              ? "HPが満タンです"
              : null;
  // 戦闘不能・封じ中でもチャージ表示は権威の周回から出す（溜まり続ける）。
  const { stage, progress } = buddyChargeState(entry, world.time);
  return {
    id: item.id,
    name: item.name,
    element: item.element,
    skillName: item.skillName,
    stage,
    maxStage: item.maxStage,
    stageProgress: progress,
    activeRemaining,
    unavailable,
    link: buddyLinkStatus(world.buddies, ownerId, world.time),
    casting: !unavailable && entry.skillPending === true,
  };
}
