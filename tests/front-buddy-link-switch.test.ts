import { expect, it } from "vitest";
import {
  readBattleCheckpoint,
  writeBattleCheckpoint,
} from "../src/client/battle-checkpoint";
import { freshProgress } from "../src/client/progression-save";
import { BUDDY_LINK_ENABLED } from "../src/shared/balance-config";
import {
  activateBuddySkill,
  createBuddyBattleState,
  creditAllyHeal,
  equipBattleBuddy,
  tickBuddyCombat,
} from "../src/shared/buddy-combat";
import { STARTERS } from "../src/shared/defs";
import {
  addPlayer,
  createWorld,
  hurtEnemy,
  spawn,
  start,
} from "../src/shared/game";
import { initSolo } from "../src/shared/solo-progression";

const power = { link: 7.73, gearBonus: 0.08 };

it("既定OFFの協力出撃では、連動値を渡しても上乗せ枠を作らない", () => {
  expect(BUDDY_LINK_ENABLED).toBe(false);
  const world = createWorld("link-disabled-coop", 71, 1);
  const player = addPlayer(world, "p0", STARTERS.slice(0, 2));
  const state = (world.buddies = createBuddyBattleState(world));
  equipBattleBuddy(state, player, "tatara", 40, power);
  start(world);
  expect(state.entries.p0).not.toHaveProperty("power");
  expect(state).not.toHaveProperty("medicCap");
  expect(state).not.toHaveProperty("medicSpent");
});

it.each([
  { id: "tatara", attack: 14, skill: 60 },
  { id: "tsugiho", attack: 16, skill: 80 },
] as const)(
  "$id の連動ON時の中断保存をOFFで再開すると従来の威力に戻る",
  ({ id, attack, skill }) => {
    const progress = freshProgress("normal");
    const data = new Map<string, string>();
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
    };
    const world = createWorld("link-enabled-checkpoint", 71, 1);
    initSolo(world, 1, "normal", false, progress.soldiers[0].levels);
    const player = addPlayer(world, "solo", STARTERS.slice(0, 2));
    Object.assign(player, { x: 0, y: 0, z: 0 });
    const state = (world.buddies = createBuddyBattleState(world));
    equipBattleBuddy(state, player, id, 40, power);
    expect(state.entries.solo).not.toHaveProperty("power");
    start(world);
    world.time = 100;
    world.enemies = [];
    const enemy = spawn(world, "crawler", 0, -2)!;
    Object.assign(enemy, { x: 0, y: 0, z: -2, hp: 1000, maxHp: 1000 });
    state.entries.solo.power = {
      ...power,
      linkBudget: 1000,
      medicBudget: 500,
      lastHitAt: world.time - 1,
    };
    Object.assign(state, { medicCap: 500, medicSpent: 0 });
    expect(writeBattleCheckpoint(world, progress, storage)).toBe(true);

    const restored = readBattleCheckpoint(progress, storage)!.world;
    const restoredState = restored.buddies!;
    const buddy = restoredState.entries.solo;
    const target = restored.enemies[0];
    hurtEnemy(restored, target, 20, "solo");
    creditAllyHeal(restored, "solo", 100, 100);
    const beforeAttack = target.hp;
    tickBuddyCombat(restored, restoredState, {}, 0.05);
    expect(beforeAttack - target.hp).toBeCloseTo(attack * 1.195, 8);

    buddy.chargeCycleStartedAt = restored.time - 24;
    buddy.attackReadyAt = restored.time + 10;
    expect(activateBuddySkill(restored, restoredState, "solo")).toBe(true);
    restored.time = buddy.skillImpactAt!;
    const beforeSkill = target.hp;
    tickBuddyCombat(restored, restoredState, {}, 0.05);
    expect(beforeSkill - target.hp).toBeCloseTo(skill * 1.195, 8);
    expect(buddy.power).toEqual(state.entries.solo.power);
    expect(restoredState.medicSpent).toBe(0);
  },
);
