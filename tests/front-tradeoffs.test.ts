import { expect, it } from "vitest";
import {
  FRONT_TRADEOFF_IDS,
  FRONT_TRADEOFFS,
  frontDirectionalArmor,
  frontLongAimDamage,
  frontStanceSpeed,
  frontTradeoffMultiplier,
} from "../src/shared/front-tradeoffs";
import {
  FRONT_BALANCE,
  beginFrontShot,
  collectFrontXp,
  frontManualHit,
  frontReloadStarted,
  recordFrontKill,
  tickFrontEffects,
} from "../src/shared/front-combat";
import { createFrontRun } from "../src/shared/front-run";
import { fire, hurtPlayer, neutral, spawn, step } from "../src/shared/game";
import { stats } from "../src/shared/defs";

function combat() {
  const { world } = createFrontRun({
    runId: "tradeoff-combat",
    seed: 5,
    fusion: true,
    survivalBuildVersion: 1,
    players: [{ id: "p" }],
  });
  const player = world.players[0];
  return { world, player, build: world.front!.players.p };
}

it("18枚の単体係数と合成順を保持する", () => {
  expect(FRONT_TRADEOFF_IDS).toHaveLength(18);
  const t = FRONT_TRADEOFFS;
  expect(t.trident).toMatchObject({
    interval: 2,
    angle: Math.PI / 15,
    rounds: 3,
  });
  expect(t.overload).toMatchObject({ interval: 1.75, damage: 2 });
  expect(t["piercing-spread"]).toMatchObject({ spread: 6, pierce: 3 });
  expect(t["ricochet-focus"]).toMatchObject({
    damage: 0.8,
    ricochetDamage: 64,
    hops: 2,
  });
  expect(t["scatter-bore"]).toMatchObject({
    pellets: 5,
    spread: 0.1,
    range: 0.6,
    damage: 0.55,
  });
  expect(t["light-sprint"]).toMatchObject({ hp: 0.75, move: 1.25 });
  expect(t["fast-dodge"]).toMatchObject({ dodge: 0.6, incoming: 1.15 });
  expect(t["heavy-armor"]).toMatchObject({ hp: 1.4, move: 0.88, dodge: 1.25 });
  expect(t["blast-focus"]).toMatchObject({
    damage: 0.8,
    blastDamage: 1.5,
    radius: 1.25,
  });
  expect(t["heavy-magazine"]).toMatchObject({ magazine: 2, reload: 1.8 });
  expect(t["ammo-priority"]).toMatchObject({ damage: 0.85, refund: 2 });
  expect(t["unlock-priority"]).toMatchObject({
    threshold: 1.2,
    treasureLevels: 2,
  });
  expect(t["wide-blast"]).toMatchObject({ blastDamage: 0.7, radius: 1.4 });
  expect(t["parting-mine"]).toMatchObject({
    dodge: 1.3,
    blastDamage: 1.8,
    radius: 1.3,
  });
  expect(t["close-collection"]).toMatchObject({ radius: 0.5, xpPercent: 135 });

  const { world, player, build } = combat();
  build.levels["power-cell"] = 2;
  build.levels["opening-shot"] = 1;
  build.openingSlots = [0];
  build.tradeoffs = ["overload", "scatter-bore"];
  expect(beginFrontShot(world, player).damageFactor).toBeCloseTo(
    1.2 * 1.25 * 2 * 0.55,
  );
  expect(frontTradeoffMultiplier(["trident", "overload"], "interval")).toBe(
    3.5,
  );
  build.tradeoffs = ["heavy-magazine"];
  build.levels["tactical-reload"] = 1;
  build.tacticalReady = true;
  expect(frontReloadStarted(world, player)).toBeCloseTo(0.65 * 1.8);
});

it("距離・非射撃時間・正面90度の境界を扱う", () => {
  expect([19.999, 20, 34.999, 35].map(frontLongAimDamage)).toEqual([
    0.65, 1, 1, 1.5,
  ]);
  expect([0, 0.499, 0.5, 0.999, 1, Infinity].map(frontStanceSpeed)).toEqual([
    0.7, 0.7, 1, 1, 1.3, 1.3,
  ]);
  expect(frontDirectionalArmor(0, { x: 1, z: -1 })).toBe(0.6);
  expect(frontDirectionalArmor(0, { x: 1, z: -0.999 })).toBe(1.25);
  expect(frontDirectionalArmor(0, { x: 0, z: 0 })).toBe(1);
  const { world, player, build } = combat();
  build.tradeoffs = ["frontal-armor", "fast-dodge"];
  player.yaw = 0;
  const damage = (source?: { x: number; z: number }) => {
    const before = player.hp;
    hurtPlayer(world, player, 10, false, source);
    return before - player.hp;
  };
  const undirected = damage();
  expect(damage({ x: 0, z: -1 })).toBeCloseTo(undirected * 0.6);
  expect(damage({ x: 1, z: 0 })).toBeCloseTo(undirected * 1.25);
  expect(damage({ x: 0, z: 1 })).toBeCloseTo(undirected * 1.25);
});

it("近接回収は磁力回収の後で半径を縮め、通常回収だけ端数を繰り越す", () => {
  const { world, player, build } = combat();
  build.tradeoffs = ["close-collection"];
  build.levels.magnet = 2;
  const front = world.front!;
  for (let i = 0; i < 5; i++)
    front.orbs.push({
      id: i,
      x: player.x + (i === 4 ? 8.01 : 8),
      y: 0,
      z: player.z,
      value: 1,
    });
  expect(collectFrontXp(world)).toBe(5);
  expect(front.xpRemainder).toBe(40);
  expect(collectFrontXp(world, true)).toBe(1);
  expect(front.xp).toBe(6);
  expect(front.xpRemainder).toBe(40);
});

it("撃破返却は装填を中断せず弾倉上限で止まる", () => {
  const { world, player, build } = combat();
  build.tradeoffs = ["ammo-priority"];
  const cap = stats(player.weapons[0]).mag;
  const target = spawn(world, "spitter", player.x, player.z)!;
  player.ammo[0] = cap - 1;
  player.reload = 1;
  recordFrontKill(world, target, player.id, true);
  expect(player.ammo[0]).toBe(cap);
  expect(player.reload).toBe(1);
  player.hp = 0;
  player.ammo[0] = 0;
  recordFrontKill(world, target, player.id, true);
  expect(player.ammo[0]).toBe(2);
  player.hp = 160;
  player.reload = 0.01;
  world.enemies = [];
  step(world, {}, 0.05);
  expect(player.reload).toBeLessThanOrEqual(0);
  expect(player.ammo[0]).toBe(cap);
});

it("三叉銃身は正面・左・右の順に残弾を使い、散弾膛の全15弾が属性表示を継承する", () => {
  const { world, player, build } = combat();
  build.tradeoffs = ["trident"];
  build.levels["fire-rounds"] = 2;
  player.ammo[0] = 2;
  const start = world.front!.shotSerial;
  expect(fire(world, player, neutral())).toBe(true);
  expect(player.ammo[0]).toBe(0);
  expect(player.reload).toBeGreaterThan(0);
  const shots = world.events.filter((e) => e.type === "shot");
  expect(shots).toHaveLength(2);
  expect(shots[0].tx).toBeCloseTo(player.x);
  expect(shots[1].tx).toBeLessThan(player.x);
  expect(world.front!.shotSerial).toBe(start + 1);
  build.tradeoffs = ["trident", "scatter-bore"];
  player.ammo[0] = 3;
  player.reload = player.cool = 0;
  const previous = world.events.length;
  expect(fire(world, player, neutral())).toBe(true);
  const combined = world.events
    .slice(previous)
    .filter((e) => e.type === "shot");
  expect(combined).toHaveLength(15);
  for (const shot of combined)
    expect(shot.frontShotVisual).toEqual([{ element: "fire", level: 2 }]);
  expect(world.front!.shotSerial).toBe(start + 2);
});

it("跳弾は2跳で止まり、地雷には爆圧偏重と置き土産を乗算する", () => {
  const { world, player, build } = combat();
  build.tradeoffs = ["ricochet-focus"];
  const [first, ...nearby] = [0, 1, 2, 3].map((offset) => {
    const enemy = spawn(world, "ant", player.x + offset, player.z)!;
    enemy.hp = 1000;
    return enemy;
  });
  for (let i = 0; i < 3; i++)
    frontManualHit(
      world,
      first,
      1,
      player.id,
      beginFrontShot(world, player).id,
    );
  expect(nearby.map((enemy) => enemy.hp)).toEqual([936, 936, 1000]);
  build.tradeoffs = ["blast-focus", "parting-mine"];
  build.levels["afterimage-mine"] = 1;
  world.front!.mines.push({
    id: 1,
    owner: player.id,
    x: first.x,
    y: first.y,
    z: first.z,
    expires: 2,
  });
  const before = first.hp;
  tickFrontEffects(world);
  expect(before - first.hp).toBeCloseTo(65 * 1.5 * 1.8);
  expect(
    world.events.find((e) => e.frontEffect === "mine")?.radius,
  ).toBeCloseTo(5 * 1.25 * 1.3);
});

it("通常爆発の強化後に爆圧偏重と広域爆破を重ねる", () => {
  const { world, player, build } = combat();
  build.tradeoffs = ["blast-focus", "wide-blast"];
  build.levels["compressed-charge"] = 1;
  build.levels["blast-radius"] = 2;
  build.levels["burst-cell"] = 1;
  const target = spawn(world, "ant", player.x, player.z)!;
  target.hp = 1000;
  const bystander = spawn(world, "ant", player.x + 1, player.z)!;
  bystander.hp = 1000;
  for (let i = 0; i < 3; i++)
    frontManualHit(
      world,
      target,
      1,
      player.id,
      beginFrontShot(world, player).id,
    );
  expect(1000 - bystander.hp).toBeCloseTo(42 * 1.08 * 1.5 * 0.7);
  expect(
    world.events.find((e) => e.frontEffect === "blast")?.radius,
  ).toBeCloseTo(7.5 * 1.4 * 1.25 * 1.4);
});

it("代償付きの爆発・跳弾は既存の1tick効果予算で打ち切る", () => {
  const { world, player, build } = combat();
  build.tradeoffs = ["blast-focus", "ricochet-focus"];
  build.levels["compressed-charge"] = 1;
  const target = spawn(world, "ant", player.x, player.z)!;
  target.hp = 1000;
  const near = Array.from({ length: 12 }, (_, i) =>
    spawn(world, "ant", player.x + 1 + i * 0.2, player.z)!,
  );
  const hp = near.map((enemy) => enemy.hp);
  for (let i = 0; i < 2; i++)
    frontManualHit(
      world,
      target,
      1,
      player.id,
      beginFrontShot(world, player).id,
    );
  world.front!.effectsThisTick = FRONT_BALANCE.effectBudget - 1;
  frontManualHit(world, target, 1, player.id, beginFrontShot(world, player).id);
  expect(target.hp).toBe(997);
  expect(near.map((enemy) => enemy.hp)).toEqual(hp);
  expect(world.front!.effectsThisTick).toBe(FRONT_BALANCE.effectBudget);
  expect(world.front!.budgetExhaustions).toBeGreaterThan(0);
});
