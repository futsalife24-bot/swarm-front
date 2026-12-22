import { expect, it } from "vitest";
import { STARTERS, stats } from "../src/shared/defs";
import { neutral, step } from "../src/shared/game";
import {
  createFrontRun,
  chooseFrontUpgrade,
  returnFrontRun,
} from "../src/shared/front-run";
import { EquipmentCache } from "../src/shared/state-wire";
import {
  FRONT_BASE_IDS,
  FRONT_FUSION_IDS,
  FRONT_V2_UPGRADE_IDS,
  getEligibleFrontUpgrades,
  grantFrontUpgradeRights,
} from "../src/shared/front-upgrades";
import {
  createFrontSurvivalWeapon,
  isFrontSurvivalWeapon,
} from "../src/shared/front-weapon";

it("専用武器は持込装備と進撃育成に左右されず、カードでのみ強化する", () => {
  const equipment = STARTERS.slice(0, 2).map((weapon) => ({
    ...weapon,
    level: 25,
    mods: { damage: 3, mag: 3, reload: 3 },
  }));
  const before = structuredClone(equipment);
  const run = createFrontRun({
    runId: "dedicated",
    seed: 42,
    fusion: true,
    survivalBuildVersion: 1,
    clearedStage: 25,
    players: [{ id: "player", equipment }],
  });
  const player = run.world.players[0];
  expect(player.weapons).toEqual([
    createFrontSurvivalWeapon("dedicated", "player"),
  ]);
  const offer = run.upgrades.player.offer!;
  expect(
    chooseFrontUpgrade(run, "player", {
      runId: run.world.run,
      requestId: "first",
      offerId: offer.id,
      revision: offer.revision,
      cardId: offer.defaultCardId,
    }),
  ).toBe(true);
  expect(player.weapons).toHaveLength(1);
  expect(isFrontSurvivalWeapon(player.weapons[0])).toBe(true);
  expect(equipment).toEqual(before);
  expect(stats(player.weapons[0]).name).toBe("SVR-0 ヴァリアブル");
});

it("ヴァリアブルの基本連射は0.8倍で、連射強化倍率は従来どおり乗る", () => {
  const variable = createFrontSurvivalWeapon("rate", "player");
  const rifle = STARTERS[0];
  const base = stats(rifle).interval;
  expect(stats(variable).interval).toBeCloseTo(base * 1.25);
  expect(1 / stats(variable).interval).toBeCloseTo((1 / base) * 0.8);
  const boosted = stats({ ...variable, rolls: { rate: 1.25 } }).interval;
  expect(boosted).toBeCloseTo(stats(variable).interval / 1.25);
  expect(stats({ ...rifle, rolls: { rate: 1.25 } }).interval).toBeCloseTo(
    base / 1.25,
  );
});

it.each([1, 4])("%i人のカード選択後も専用連射は一度だけ低下する", (players) => {
  const run = createFrontRun({
    runId: `rate-after-cards-${players}`,
    seed: 42,
    fusion: true,
    survivalBuildVersion: 1,
    players: Array.from({ length: players }, (_, i) => ({ id: `p${i}` })),
  });
  const player = run.world.players[0];
  const interval = () => stats(player.weapons[0]).interval;
  const shotsInTenSeconds = () => {
    const world = structuredClone(run.world);
    const shooter = world.players[0];
    shooter.ammo[0] = 1000;
    shooter.cool = 0;
    for (let i = 0; i < 200; i++)
      step(world, { p0: { ...neutral(), fire: true } }, 0.05);
    return 1000 - shooter.ammo[0];
  };
  const baseShots = () => {
    const original = player.weapons[0];
    player.weapons[0] = STARTERS[0];
    const shots = shotsInTenSeconds();
    player.weapons[0] = original;
    return shots;
  };
  expect(interval()).toBeCloseTo(0.1625);
  expect(shotsInTenSeconds()).toBe(62);
  expect(baseShots()).toBe(77);
  expect(shotsInTenSeconds() / baseShots()).toBeCloseTo(0.8, 1);
  run.upgrades.p0 = grantFrontUpgradeRights(run.upgrades.p0, 3);
  for (let pick = 1; pick <= 3; pick++) {
    const offer = run.upgrades.p0.offer!;
    expect(
      chooseFrontUpgrade(run, "p0", {
        runId: run.world.run,
        requestId: `rate-pick-${pick}`,
        offerId: offer.id,
        revision: offer.revision,
        cardId: offer.defaultCardId,
      }),
    ).toBe(true);
    expect(interval()).toBeCloseTo(0.1625);
    expect(shotsInTenSeconds() / baseShots()).toBeCloseTo(0.8, 1);
  }
  player.weapons[0] = {
    ...player.weapons[0],
    rolls: { ...player.weapons[0].rolls, rate: 1.25 },
  };
  expect(interval()).toBeCloseTo(0.13);
  expect(shotsInTenSeconds()).toBe(77);
  expect(shotsInTenSeconds() / baseShots()).toBeCloseTo(1, 1);
  player.weapons[0] = {
    ...player.weapons[0],
    rolls: { ...player.weapons[0].rolls, rate: 1 },
  };
  run.world.front!.players.p0.tradeoffs = ["overload"];
  expect(interval() * 1.75).toBeCloseTo(0.284375);
  expect(shotsInTenSeconds()).toBe(36);
});

it("新規則は各人の獲得済み候補を保ち、省略時は初期16種で融合は初期には出ない", () => {
  const initialPool = [...FRONT_V2_UPGRADE_IDS];
  const earnedPool = [...initialPool, FRONT_BASE_IDS[initialPool.length]];
  expect(FRONT_BASE_IDS).toHaveLength(22);
  expect(initialPool).toHaveLength(16);
  const run = createFrontRun({
    runId: "personal-pools",
    seed: 1,
    fusion: true,
    survivalBuildVersion: 1,
    clearedStage: 25,
    players: [
      { id: "host", pool: earnedPool },
      { id: "guest", pool: initialPool },
      { id: "default" },
    ],
  });
  for (const [id, pool] of [
    ["host", earnedPool],
    ["guest", initialPool],
    ["default", initialPool],
  ] as const) {
    expect(run.upgrades[id].pool).toEqual(pool);
    expect(getEligibleFrontUpgrades(run.upgrades[id]).sort()).toEqual(
      [...pool].sort(),
    );
    expect(
      getEligibleFrontUpgrades(run.upgrades[id]).some((card) =>
        FRONT_FUSION_IDS.includes(card as (typeof FRONT_FUSION_IDS)[number]),
      ),
    ).toBe(false);
  }
});

it("旧生存戦と防衛戦では指定した候補を保持する", () => {
  const pool = FRONT_BASE_IDS.slice(0, 6);
  for (const mode of ["survival", "defense"] as const) {
    const run = createFrontRun({
      runId: `old-pool-${mode}`,
      seed: 1,
      mode,
      fusion: true,
      players: [{ id: "player", pool, equipment: STARTERS.slice(0, 2) }],
    });
    expect(run.upgrades.player.pool).toEqual(pool);
    expect(getEligibleFrontUpgrades(run.upgrades.player).sort()).toEqual(
      [...pool].sort(),
    );
  }
});

it("旧作戦と防衛戦は2本の装備を保持する", () => {
  for (const mode of ["survival", "defense", "daily"] as const) {
    const run = createFrontRun({
      runId: "legacy",
      seed: 1,
      day: "2026-11-04",
      mode,
      fusion: true,
      players: [{ id: "player", equipment: STARTERS.slice(0, 2) }],
    });
    expect(run.world.players[0].weapons).toEqual(STARTERS.slice(0, 2));
    expect(run.world.front?.survivalBuildVersion).toBeUndefined();
  }
  expect(() =>
    createFrontRun({
      runId: "invalid",
      seed: 1,
      mode: "defense",
      fusion: true,
      survivalBuildVersion: 1,
      players: [{ id: "player" }],
    }),
  ).toThrow();
});

it("専用武器1本を通信キャッシュで復元し、通常モードの欠損は拒否する", () => {
  const run = createFrontRun({
    runId: "cache",
    seed: 1,
    fusion: true,
    survivalBuildVersion: 1,
    players: [{ id: "player" }],
  });
  const cache = new EquipmentCache();
  expect(cache.restore(run.world, false)).toBe(true);
  const snapshot = structuredClone(run.world);
  snapshot.players[0].weapons = [];
  expect(cache.restore(snapshot, true)).toBe(true);
  expect(snapshot.players[0].weapons).toEqual(run.world.players[0].weapons);
  delete snapshot.front?.survivalBuildVersion;
  expect(new EquipmentCache().restore(snapshot, false)).toBe(false);
});

it("帰還報酬に専用武器を保存せず、既存の報酬Lvを維持する", () => {
  const run = createFrontRun({
    runId: "reward",
    seed: 1,
    fusion: true,
    survivalBuildVersion: 1,
    clearedStage: 8,
    players: [{ id: "player" }],
  });
  run.phase = "combat";
  run.world.time = 60;
  run.world.players[0].kills = 1;
  expect(returnFrontRun(run)).toBe(true);
  expect(run.world.rewards.player).toHaveLength(1);
  expect(run.world.rewards.player[0].level).toBe(1);
  expect(run.world.rewards.player.some(isFrontSurvivalWeapon)).toBe(false);
});

it("同じ一射の重複命中は1回、別の敵を含む一射でも連鎖は最大1回", async () => {
  const { beginFrontShot, frontManualHit } =
    await import("../src/shared/front-combat");
  const { spawn } = await import("../src/shared/game");
  const { world } = createFrontRun({
    runId: "multi-hit",
    seed: 7,
    fusion: true,
    survivalBuildVersion: 1,
    players: [{ id: "p" }],
  });
  const player = world.players[0];
  const combat = world.front!.players.p;
  combat.tradeoffs = ["trident", "scatter-bore"];
  combat.levels["chain-lightning"] = 1;
  const enemies = Array.from({ length: 7 }, (_, index) =>
    spawn(world, "ant", player.x + index * 0.5, player.z)!,
  );
  const shot = beginFrontShot(world, player);
  for (let i = 0; i < 4; i++)
    frontManualHit(world, enemies[0], 1, player.id, shot.id);
  expect(combat.manualHits).toBe(1);
  expect(combat.lightningHits).toBe(1);
  for (const enemy of enemies.slice(1, 6))
    frontManualHit(world, enemy, 1, player.id, shot.id);
  expect(combat.manualHits).toBe(6);
  expect(
    world.events.filter((event) => event.frontEffect === "chain-lightning"),
  ).toHaveLength(2);
});
