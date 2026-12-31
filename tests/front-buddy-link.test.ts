import { describe, expect, it, vi } from "vitest";
import {
  BUDDY_LINK,
  ENEMY_HP_SCALING_ENABLED,
} from "../src/shared/balance-config";
import {
  BUDDY_COMBAT,
  activateBuddySkill,
  buddyDamageMultiplier,
  buddyLinkStatus,
  buddySkillNumbers,
  createBuddyBattleState,
  creditAllyHeal,
  equipBattleBuddy,
  resetBuddyBudget,
  tickBuddyCombat,
} from "../src/shared/buddy-combat";
import {
  buddyWeaponLink,
  linkBonusPerSecond,
  linkBonusRatio,
  linkedReach,
  weaponLinkIndex,
} from "../src/shared/buddy-link";
import { BUDDY_IDS, type BuddyId } from "../src/shared/buddy-progression";
import {
  buddyAttackDamage,
  buddyLinkCoefficient,
  buddyReactionRange,
} from "../src/shared/buddy-roster";
import { SOLO_STAGE_IDS } from "../src/shared/campaign";
import { STARTERS, stats, type Weapon } from "../src/shared/defs";
import {
  activeEnemyHpScaling,
  enemyHpScalingFor,
} from "../src/shared/enemy-hp-scaling";
import {
  ENEMY_WEAK_MULTIPLIER,
  addPlayer,
  createWorld,
  eye,
  fire,
  hurtEnemy,
  neutral,
  plannedEnemyHp,
  spawn,
  start,
  step,
  type Enemy,
  type World,
} from "../src/shared/game";
import { makeWeapon } from "../src/shared/progression";
import { initSolo } from "../src/shared/solo-progression";

vi.mock("../src/shared/balance-config", async (original) => ({
  ...(await original<typeof import("../src/shared/balance-config")>()),
  BUDDY_LINK_ENABLED: true,
}));

const flat = { power: 0, reload: 0, range: 0, rate: 0 };
const weapon = (
  id: string,
  rarity: number,
  level: number,
  mods?: Weapon["mods"],
  kind: Weapon["kind"] = "rifle",
): Weapon => ({
  ...makeWeapon(id, kind, rarity, flat, false, 0),
  level,
  ...(mods ? { mods } : {}),
});
const N1 = () => weapon("n", 0, 1);
const SSR40 = (id = "s") => weapon(id, 3, 40);
/** P6: 本来Lv40、ギア純増8%、SSR40を2丁。 */
const P6 = { level: 40, power: { link: 7.73, gearBonus: 0.08 } };
/** P6 のオリハ。素 12×1.195×1.08、満額は個体係数0.10を上乗せだけに掛けた値。 */
const P6_BASE = 15.4872;
const P6_FULL = P6_BASE * (1 + 0.1 * (3 * 7.73 - 1));
const P6_CAP = 10 * 12.5 * 1.195 * 1.08 * 0.1 * (3 * 7.73 - 1);

function setup(
  ids: BuddyId[] = ["oriha"],
  options: {
    level?: number;
    power?: { link: number; gearBonus?: number };
  } = {},
) {
  const w = createWorld("buddy-link", 71, 1);
  ids.forEach((_, i) => {
    addPlayer(w, `p${i}`, [SSR40("a"), SSR40("b")]);
    Object.assign(w.players[i], { x: i * 0.5, y: 0, z: 0 });
  });
  w.phase = "battle";
  w.time = 100;
  const state = (w.buddies = createBuddyBattleState(w));
  ids.forEach((id, i) =>
    equipBattleBuddy(
      state,
      w.players[i],
      id,
      options.level ?? 1,
      "power" in options ? options.power : { link: 1 },
    ),
  );
  return { w, state };
}
function enemy(w: World, hp = 1e6, x = 0, z = -3): Enemy {
  const e = spawn(w, "crawler", x, z)!;
  Object.assign(e, { x, z, y: 0, hp, maxHp: 1e6 });
  return e;
}
/** 通常攻撃を1回だけ行い、減った体力を返す。 */
function strikeOnce(w: World, target: Enemy) {
  const before = target.hp;
  for (const b of Object.values(w.buddies!.entries)) b.attackReadyAt = 0;
  tickBuddyCombat(w, w.buddies!, {}, 0.05);
  return before - target.hp;
}
function budget(w: World, id = "p0", link = 1000, medic = 0) {
  const p = w.buddies!.entries[id].power!;
  Object.assign(p, { linkBudget: link, medicBudget: medic, lastHitAt: w.time });
  return p;
}
/** p が目標を狙って1発撃つ。 */
function shoot(
  w: World,
  index: number,
  at: { x: number; y: number; z: number },
) {
  const p = w.players[index];
  Object.assign(p, { cool: 0, reload: 0, swapCd: 0 });
  const dx = at.x - p.x,
    dz = at.z - p.z,
    dy = at.y - ((p.y ?? 0) + 1.5);
  return fire(w, p, {
    ...neutral(),
    fire: true,
    yaw: Math.atan2(dx, -dz),
    pitch: Math.atan2(dy, Math.hypot(dx, dz)),
  });
}

describe("武器連動の式", () => {
  it.each([
    ["N1とN1", [N1(), N1()], 1],
    ["SSR40とSSR1", [SSR40(), weapon("b", 3, 1)], 6.1],
    ["SSR40とSSR40", [SSR40("a"), SSR40("b")], 7.73],
    [
      "SSR40+火力10を2丁",
      [weapon("a", 3, 40, { damage: 10 }), weapon("b", 3, 40, { damage: 10 })],
      11.59,
    ],
    [
      "LR50+火力10を2丁",
      [weapon("a", 4, 50, { damage: 10 }), weapon("b", 4, 50, { damage: 10 })],
      14,
    ],
    [
      "旧形式 power1.2・Lv25とN1",
      [
        {
          id: "o",
          kind: "rifle",
          rarity: 2,
          power: 1.2,
          effect: "none",
          level: 25,
        },
        N1(),
      ] as Weapon[],
      2.35,
    ],
  ])("%s", (_, weapons, expected) => {
    expect(buddyWeaponLink(weapons)).toBe(expected);
    expect(buddyWeaponLink([...weapons].reverse())).toBe(expected);
  });
  it("ぶれ・特殊効果・弾速と装弾数の改造・武器種を入れない", () => {
    const base = weaponLinkIndex(SSR40());
    const other = {
      ...makeWeapon(
        "x",
        "rocket",
        3,
        { power: 20, reload: 20, range: -10, rate: 5 },
        false,
        0,
        "chain",
      ),
      level: 40,
      mods: { speed: 10, mag: 4 },
    };
    expect(weaponLinkIndex(other)).toBe(base);
  });
  it("枠の基準12.5は現行の基礎値から求まり、上限は満額の上乗せ10秒分", () => {
    const normal = BUDDY_COMBAT.attackDamage / BUDDY_COMBAT.attackInterval;
    const blast =
      BUDDY_COMBAT.blastDamage /
      (BUDDY_COMBAT.stageSeconds * BUDDY_COMBAT.maxStage);
    expect(normal + blast).toBeCloseTo(BUDDY_LINK.baseDps);
    expect(
      BUDDY_LINK.capSeconds * linkBonusPerSecond(1.195, 0.08, 7.73, 0.1),
    ).toBeCloseTo(358, 0);
  });
  it("上乗せの個体係数を全員分持つ", () => {
    expect(
      Object.fromEntries(BUDDY_IDS.map((id) => [id, buddyLinkCoefficient(id)])),
    ).toEqual({
      tatara: 0.1,
      yosuga: 0.12,
      tobari: 0.16,
      oriha: 0.1,
      hitomi: 0.12,
      shizuku: 0.18,
      tsugiho: 0.1,
    });
  });
});

describe("相棒の1発と上乗せ枠", () => {
  it.each(BUDDY_IDS)(
    "%s は枠が空でも、連動していない時の1発を下回らない",
    (id) => {
      for (const level of [1, 40])
        for (const link of [1, 7.73, 14]) {
          const plain = setup([id], { level, power: undefined });
          const before = strikeOnce(plain.w, enemy(plain.w));
          const { w } = setup([id], { level, power: { link } });
          const e = enemy(w);
          expect(strikeOnce(w, e)).toBe(before);
          budget(w, "p0", 1e5);
          expect(strikeOnce(w, e)).toBeCloseTo(
            before * (1 + linkBonusRatio(link, buddyLinkCoefficient(id))),
            6,
          );
        }
    },
  );
  it("満額の差は、素の威力の差（2倍）より小さい", () => {
    const full = BUDDY_IDS.map(
      (id) =>
        buddyAttackDamage(id) *
        (1 + linkBonusRatio(7.73, buddyLinkCoefficient(id))),
    );
    expect(Math.max(...full) / Math.min(...full)).toBeLessThan(1.5);
  });
  it.each(BUDDY_IDS)(
    "%s は枠がある間だけ遠くまで届き、切れると従来の距離に戻る",
    (id) => {
      const reach = buddyReactionRange(id, BUDDY_COMBAT.attackRange);
      const far = linkedReach(reach);
      expect(far).toBeGreaterThanOrEqual(reach);
      expect(far).toBeLessThanOrEqual(
        Math.max(reach, BUDDY_LINK.reachTarget) + 1e-9,
      );
      expect(far).toBeGreaterThan(11);
      if (id === "oriha") return expect(far).toBe(reach);
      // 従来の距離と連動中の距離の中間に置く。
      const at = () => {
        const { w } = setup([id], { power: { link: 1 } });
        const e = enemy(w);
        const middle = (reach + far) / 2;
        e.z = -Math.sqrt(middle ** 2 - eye(e) ** 2);
        return { w, e };
      };
      const empty = at();
      expect(strikeOnce(empty.w, empty.e)).toBe(0);
      const linked = at();
      budget(linked.w);
      expect(strikeOnce(linked.w, linked.e)).toBeGreaterThan(0);
      const expired = at();
      budget(expired.w).lastHitAt = expired.w.time - 10.1;
      expect(strikeOnce(expired.w, expired.e)).toBe(0);
    },
  );
  it("表示用の強さと有無は、実際の1発と一致し状態を書き換えない", () => {
    const { w, state } = setup(["shizuku"], { power: { link: 7.73 } });
    const e = enemy(w);
    const plain = strikeOnce(w, e);
    expect(buddyLinkStatus(state, "p0", w.time)).toMatchObject({
      active: false,
    });
    budget(w);
    const before = structuredClone(state);
    const status = buddyLinkStatus(state, "p0", w.time)!;
    expect(state).toEqual(before);
    expect(status.active).toBe(true);
    expect(strikeOnce(w, e) / plain).toBeCloseTo(status.multiplier, 6);
    expect(buddyLinkStatus(state, "p0", w.time + 10.1)!.active).toBe(false);
    // 回復由来だけの枠は、作戦全体の残りが無ければ「切れている」。
    budget(w, "p0", 0, 100);
    expect(buddyLinkStatus(state, "p0", w.time)!.active).toBe(false);
    Object.assign(state, { medicCap: 100, medicSpent: 0 });
    expect(buddyLinkStatus(state, "p0", w.time)!.active).toBe(true);
    expect(buddyLinkStatus(state, "nobody", w.time)).toBeNull();
  });
  it("開始時は枠なしで素の12.0、枠ありは係数0.10で14.4", () => {
    const { w } = setup();
    const e = enemy(w);
    expect(strikeOnce(w, e)).toBeCloseTo(12);
    budget(w);
    expect(strikeOnce(w, e)).toBeCloseTo(14.4);
  });
  it.each([
    [0, 1e6, P6_BASE, 0],
    [20, 1e6, P6_BASE + 20, 0],
    [100, 1e6, P6_FULL, 100 - (P6_FULL - P6_BASE)],
    [100, 30, 30, 100 - (30 - P6_BASE)],
  ])("P6 枠%d・敵残り%d → %d減、残り%d", (link, hp, damage, left) => {
    const { w } = setup(["oriha"], P6);
    const e = enemy(w, hp);
    const p = budget(w, "p0", link);
    expect(Math.min(hp, strikeOnce(w, e))).toBeCloseTo(damage, 1);
    expect(p.linkBudget).toBeCloseTo(left, 1);
    if (hp === 30) expect(e.hp).toBeLessThanOrEqual(0);
  });
  it("最後の有効打から10秒を超えると素に戻り、次の1発でその分だけ戻る", () => {
    const { w } = setup(["oriha"], P6);
    const e = enemy(w);
    budget(w).lastHitAt = w.time - 9.9;
    expect(strikeOnce(w, e)).toBeCloseTo(P6_FULL, 1);
    budget(w).lastHitAt = w.time - 10.1;
    expect(strikeOnce(w, e)).toBeCloseTo(15.49, 1);
    const before = e.hp;
    expect(shoot(w, 0, { x: e.x, y: eye(e), z: e.z })).toBe(true);
    expect(before - e.hp).toBeCloseTo(121.9, 1);
    expect(w.buddies!.entries.p0.power!.linkBudget).toBeCloseTo(121.9, 1);
    expect(strikeOnce(w, e)).toBeCloseTo(P6_FULL, 1);
  });
  it("相棒だけが当て続けても枠は増えず、素の威力のまま", () => {
    const { w } = setup(["oriha"], P6);
    const e = enemy(w);
    for (let i = 0; i < 50; i++) {
      w.time += 1.2;
      expect(strikeOnce(w, e)).toBeCloseTo(15.487, 2);
      expect(w.buddies!.entries.p0.power!.linkBudget).toBe(0);
    }
  });
  it("倒しすぎた分は数えず、上限で止まる", () => {
    const { w } = setup(["oriha"], P6);
    const p = w.buddies!.entries.p0.power!;
    expect(hurtEnemy(w, enemy(w, 50), 121.9, "p0")).toBe(50);
    expect(p.linkBudget).toBe(50);
    const dead = w.enemies[0];
    expect(hurtEnemy(w, dead, 10, "p0")).toBe(0);
    hurtEnemy(w, enemy(w), 9e5, "p0");
    expect(p.linkBudget).toBeCloseTo(P6_CAP, 6);
  });
  it("持ち主ごとに独立し、撃っていない参加者の枠は0のまま", () => {
    const { w } = setup(["oriha", "oriha"], P6);
    hurtEnemy(w, enemy(w), 300, "p0");
    expect(w.buddies!.entries.p0.power!.linkBudget).toBe(300);
    expect(w.buddies!.entries.p1.power!.linkBudget).toBe(0);
  });
  it("倒れた時と切断時に枠を失い、復帰しても0から始まる", () => {
    for (const lose of ["down", "disconnect"] as const) {
      const { w } = setup(["oriha"], P6);
      const e = enemy(w);
      budget(w);
      const player = w.players[0];
      if (lose === "down") player.hp = 0;
      else player.connected = false;
      tickBuddyCombat(w, w.buddies!, {}, 0.05);
      Object.assign(player, { hp: 160, connected: true });
      expect(strikeOnce(w, e)).toBeCloseTo(15.487, 2);
    }
  });
  it("tickを挟まない切断でも枠を消す（全員切断で止まった部屋）", () => {
    const { w } = setup(["oriha"], P6);
    budget(w, "p0", 100, 100);
    w.buddies!.medicSpent = 7;
    resetBuddyBudget(w.buddies, "p0");
    expect(w.buddies!.entries.p0.power).toMatchObject({
      linkBudget: 0,
      medicBudget: 0,
    });
    expect(w.buddies!.medicSpent).toBe(7);
  });
  it("範囲技は敵の番号順に、1体ごとに枠を使う", () => {
    const { w, state } = setup(["tatara"], P6);
    const targets = [0, 1, 2].map((x) => enemy(w, 1e6, x, -2));
    expect(targets.map((e) => e.id)).toEqual(
      targets.map((e) => e.id).sort((a, b) => a - b),
    );
    const b = state.entries.p0;
    b.chargeCycleStartedAt = w.time - 24;
    b.attackReadyAt = Infinity;
    expect(activateBuddySkill(w, state, "p0")).toBe(true);
    const base = 60 * 1.195 * 1.08,
      bonus = base * 0.1 * (3 * 7.73 - 1);
    w.time += 0.65;
    budget(w, "p0", bonus * 1.5);
    tickBuddyCombat(w, state, {}, 0.05);
    const lost = targets.map((e) => 1e6 - e.hp);
    expect(lost[0]).toBeCloseTo(base + bonus, 3);
    expect(lost[1]).toBeCloseTo(base + bonus / 2, 3);
    expect(lost[2]).toBeCloseTo(base, 3);
  });
  it("弱点露出の倍率は変えず、増幅した分も枠を超えて使わない", () => {
    const { w } = setup(["oriha"], P6);
    const e = enemy(w);
    e.weakUntil = w.time + 5;
    budget(w, "p0", 0);
    expect(strikeOnce(w, e)).toBeCloseTo(15.487 * ENEMY_WEAK_MULTIPLIER, 2);
    const p = budget(w, "p0", 20);
    expect(strikeOnce(w, e)).toBeCloseTo(
      15.487 * ENEMY_WEAK_MULTIPLIER + 20,
      2,
    );
    expect(p.linkBudget).toBeCloseTo(0);
  });
  it("連動を渡さない呼び出しは現行と同じ威力", () => {
    const { w } = setup(["tsugiho"], { level: 11, power: undefined });
    const e = enemy(w);
    hurtEnemy(w, e, 500, "p0");
    expect(strikeOnce(w, e)).toBeCloseTo(16 * 1.05, 8);
    expect(w.buddies!.entries.p0).not.toHaveProperty("power");
  });
  it("回復・軽減・弱点倍率・足止め時間は連動の有無で変わらない", () => {
    const effects = (power?: { link: number }) => {
      const { w, state } = setup(["yosuga", "tobari", "hitomi", "shizuku"], {
        level: 40,
        power,
      });
      const e = enemy(w, 1e6, 0.5, -1);
      w.players[0].hp = 40;
      for (const id of Object.keys(state.entries)) {
        state.entries[id].chargeCycleStartedAt = w.time - 24;
        budgetIfLinked(w, id);
        expect(activateBuddySkill(w, state, id)).toBe(true);
      }
      for (let i = 0; i < 10; i++) {
        w.time += 0.05;
        tickBuddyCombat(w, state, {}, 0.05);
      }
      return {
        heal: state.entries.p0.healRate,
        guard: buddyDamageMultiplier(w, state, "p0"),
        weak: e.weakUntil,
        slow: [e.slowUntil, e.slowFactor],
        numbers: BUDDY_IDS.map((id) => buddySkillNumbers(id, 3)),
      };
    };
    const budgetIfLinked = (w: World, id: string) => {
      if (w.buddies!.entries[id].power) budget(w, id);
    };
    expect(effects({ link: 14 })).toEqual(effects());
  });
  it("持ち替えと、出撃後の装備変更では連動が変わらない", () => {
    const { w } = setup(["oriha"], P6);
    const e = enemy(w);
    w.players[0].slot = 1;
    w.players[0].weapons = [N1(), N1()];
    budget(w);
    expect(strikeOnce(w, e)).toBeCloseTo(P6_FULL, 1);
  });
  it("武器を強化した後の値が、実際の1発に比例して現れる（kh-cdd98280）", () => {
    const bonus = (weapons: Weapon[]) => {
      const { w } = setup(["oriha"], {
        power: { link: buddyWeaponLink(weapons) },
      });
      budget(w, "p0", 1e5);
      return strikeOnce(w, enemy(w));
    };
    const weak = bonus([weapon("a", 3, 1), weapon("b", 3, 1)]);
    const strong = bonus([
      weapon("a", 3, 40, { damage: 10 }),
      weapon("b", 3, 40, { damage: 10 }),
    ]);
    expect(weak).toBeCloseTo(12 * (1 + 0.1 * (3 * 2.31 - 1)), 5);
    expect(strong).toBeCloseTo(12 * (1 + 0.1 * (3 * 11.59 - 1)), 5);
  });
});

describe("MD-4 と回復由来の共有上限", () => {
  const bonusPerSecond = linkBonusPerSecond(1.195, 0.08, 7.73, 0.1);
  const bonus = P6_FULL - P6_BASE;
  it("実際に増えた体力だけを数え、満タンの相手では増えない", () => {
    const { w } = setup(["oriha", "oriha"], P6);
    w.buddies!.medicCap = 1e9;
    w.buddies!.medicSpent = 0;
    const [medic, ally] = w.players;
    medic.weapons[0] = weapon("m", 3, 1, undefined, "medic");
    medic.ammo[0] = 5;
    Object.assign(ally, { x: 0, z: -4 });
    const p = w.buddies!.entries.p0.power!;
    expect(shoot(w, 0, { x: 0, y: 1.2, z: -4 })).toBe(true);
    expect(p.medicBudget).toBe(0);
    expect(p.lastHitAt).toBeUndefined();
    ally.hp = 100;
    shoot(w, 0, { x: 0, y: 1.2, z: -4 });
    const healed = ally.hp - 100;
    expect(healed).toBeGreaterThan(0);
    expect(p.medicBudget).toBeCloseTo((healed / 8) * bonusPerSecond, 3);
    expect(p.lastHitAt).toBe(w.time);
    expect(p.linkBudget).toBe(0);
  });
  it("ソロでは回復由来の枠が開かず、増えない", () => {
    const w = createWorld("solo-medic", 5, 1);
    initSolo(w, 1, "normal", false, { hp: 0, aim: 0, move: 0, swap: 0 });
    const p = addPlayer(w, "solo", [
      weapon("m", 3, 40, undefined, "medic"),
      SSR40(),
    ]);
    w.buddies = createBuddyBattleState(w);
    equipBattleBuddy(w.buddies, p, "oriha", 40, { link: 7.73 });
    start(w);
    p.hp = 50;
    expect(w.buddies.medicCap).toBeUndefined();
    shoot(w, 0, { x: p.x, y: 1.2, z: p.z - 4 });
    creditAllyHeal(w, "solo", 50, 160);
    expect(p.hp).toBe(50);
    expect(w.buddies.entries.solo.power!.medicBudget).toBe(0);
  });
  it("自分の枠を先に使い、残りだけ回復由来から払う。合計は枠上限を超えない", () => {
    const { w } = setup(["oriha"], P6);
    Object.assign(w.buddies!, { medicCap: 1e6, medicSpent: 0 });
    const p = budget(w, "p0", 10, 100);
    expect(strikeOnce(w, enemy(w))).toBeCloseTo(P6_FULL, 1);
    expect(p.linkBudget).toBeCloseTo(0);
    expect(p.medicBudget).toBeCloseTo(100 - (bonus - 10), 1);
    expect(w.buddies!.medicSpent).toBeCloseTo(bonus - 10, 1);
    creditAllyHeal(w, "p0", 160, 160);
    expect(p.linkBudget + p.medicBudget).toBeCloseTo(10 * bonusPerSecond, 3);
  });
  it("同じtickの4人合計でも medicCap を超えず、処理順を変えても合計は同じ", () => {
    const total = (order: number[], weak: boolean) => {
      const { w, state } = setup(["oriha", "oriha", "oriha", "oriha"], P6);
      const entries = state.entries;
      state.entries = Object.fromEntries(
        order.map((i) => [`p${i}`, entries[`p${i}`]]),
      );
      Object.assign(state, { medicCap: 50, medicSpent: 0 });
      order.forEach((i) => budget(w, `p${i}`, 0, 1000));
      const e = enemy(w);
      if (weak) e.weakUntil = w.time + 9;
      const lost = strikeOnce(w, e);
      const base = 4 * 15.4872 * (weak ? ENEMY_WEAK_MULTIPLIER : 1);
      expect(lost - base).toBeCloseTo(50, 2);
      expect(state.medicSpent).toBeCloseTo(50, 6);
      expect(state.medicSpent).toBeLessThanOrEqual(50 + 1e-9);
      return lost;
    };
    for (const weak of [false, true])
      expect(total([3, 1, 0, 2], weak)).toBeCloseTo(
        total([0, 1, 2, 3], weak),
        6,
      );
  });
  it("保存・復元と切断で medicSpent は戻らず、項目が欠けた戦闘では上乗せ0", () => {
    const { w } = setup(["oriha"], P6);
    Object.assign(w.buddies!, { medicCap: 30, medicSpent: 0 });
    budget(w, "p0", 0, 1000);
    strikeOnce(w, enemy(w));
    const spent = w.buddies!.medicSpent!;
    expect(spent).toBeCloseTo(30, 9);
    const restored = JSON.parse(JSON.stringify(w)) as World;
    restored.players[0].connected = false;
    tickBuddyCombat(restored, restored.buddies!, {}, 0.05);
    restored.players[0].connected = true;
    expect(restored.buddies!.medicSpent).toBe(spent);
    budget(restored, "p0", 0, 1000);
    expect(strikeOnce(restored, restored.enemies[0])).toBeCloseTo(15.487, 2);
    delete restored.buddies!.medicSpent;
    budget(restored, "p0", 0, 1000);
    expect(strikeOnce(restored, restored.enemies[0])).toBeCloseTo(15.487, 2);
  });
  it("出撃時の合計は全25面で実際に出る敵の最大体力と一致し、4分の1が上限になる", () => {
    for (let stage = 1; stage <= 25; stage++) {
      const w = createWorld(`plan-${stage}`, stage, stage);
      for (let i = 0; i < 3; i++) addPlayer(w, `p${i}`, STARTERS.slice(0, 2));
      w.buddies = createBuddyBattleState(w);
      equipBattleBuddy(w.buddies, w.players[0], "oriha", 1, { link: 1 });
      start(w);
      const planned = plannedEnemyHp(w);
      expect(w.scale).toBe(2.5);
      expect(w.buddies.medicCap).toBeCloseTo(planned / 4, 6);
      const seen = new Map<number, number>();
      for (let tick = 0; tick < 3000 && w.phase === "battle"; tick++) {
        for (const e of w.enemies) {
          if (e.foundrySource === undefined) seen.set(e.id, e.maxHp);
          e.hp = 0;
        }
        w.nextSpawn = 0;
        if (w.waveClearAt !== null) w.waveClearAt = -99;
        if (tick === 5) w.players[2].connected = false;
        step(w, {}, 0.05);
      }
      expect(w.phase, `ST${stage}`).toBe("victory");
      const actual = [...seen.values()].reduce((a, b) => a + b, 0);
      expect(actual / planned, `ST${stage}`).toBeCloseTo(1, 9);
      expect(w.buddies.medicCap).toBeCloseTo(planned / 4, 6);
    }
  });
});

describe("敵体力倍率は表だけを持ち、本番では1.00", () => {
  it.each([
    [1, 1],
    [5, 1],
    [6, 1.05],
    [10, 1.05],
    [11, 1.1],
    [17, 1.1],
    [18, 1.15],
    [26, 1.15],
    [21, 1],
    [27, 1.1],
  ])("保存用の面ID %d → %d", (id, multiplier) => {
    expect(enemyHpScalingFor(id)).toBe(multiplier);
  });
  it("本番経路は全面で1で、切り替えた時だけ進撃へ掛かる", () => {
    expect(ENEMY_HP_SCALING_ENABLED).toBe(false);
    for (const id of SOLO_STAGE_IDS) {
      const w = createWorld("hp", 1, 1);
      initSolo(w, id, "normal", false, { hp: 0, aim: 0, move: 0, swap: 0 });
      expect(activeEnemyHpScaling(w)).toBe(1);
      expect(activeEnemyHpScaling(w, true)).toBe(enemyHpScalingFor(id));
    }
    // 協力のstageは面番号。21は3-AではなくST21。
    const coop = createWorld("hp", 1, 21);
    expect(activeEnemyHpScaling(coop)).toBe(1);
    expect(activeEnemyHpScaling(coop, true)).toBe(1.15);
    expect(activeEnemyHpScaling({ ...coop, training: true }, true)).toBe(1);
  });
});

it("連動の対象武器として、実際の戦闘威力も同じ育成後の値になっている", () => {
  expect(stats(SSR40()).damage).toBeCloseTo(121.9, 1);
});
