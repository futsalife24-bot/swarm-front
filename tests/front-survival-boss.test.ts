import { describe, expect, it } from "vitest";
import { createFrontRun, stepFrontRun } from "../src/shared/front-run";
import {
  createFrontRun as createLegacyFrontRun,
  stepFrontRun as stepLegacyFrontRun,
} from "../src/shared/front-legacy-run";
import { spawn } from "../src/shared/game";

function make(
  players = 1,
  mode: "survival" | "defense" | "daily" = "survival",
) {
  const run = createFrontRun({
    runId: "milestone-boss",
    seed: 42,
    mode,
    fusion: true,
    ...(mode === "survival" ? { survivalBuildVersion: 1 as const } : {}),
    players: Array.from({ length: players }, (_, i) => ({ id: `p${i}` })),
  });
  run.phase = "combat";
  run.nextSpawnAt = Infinity;
  run.bastionAt = Infinity;
  return run;
}

function tick(run: ReturnType<typeof make>, time: number) {
  // Time is advanced directly here; a real selection would pause battle time.
  run.phase = "combat";
  run.world.time = time;
  stepFrontRun(run, {}, 0.05, time + 10);
}

const bosses = (run: ReturnType<typeof make>) =>
  run.world.enemies.filter((enemy) => enemy.kind === "boss");

describe("survival boss milestones", () => {
  it.each([1, 4])("spawns once at 5:00 for %i players", (players) => {
    const run = make(players);
    tick(run, 299.9);
    expect(bosses(run)).toHaveLength(0);
    tick(run, 299.95);
    expect(bosses(run)).toHaveLength(1);
    expect(run.survivalBossIndex).toBe(1);
    tick(run, 300);
    expect(bosses(run)).toHaveLength(1);
  });

  it("catches up every crossed milestone even while earlier bosses survive", () => {
    const run = make();
    tick(run, 900);
    expect(run.survivalBossIndex).toBe(3);
    expect(bosses(run)).toHaveLength(3);
    tick(run, 900.1);
    expect(bosses(run)).toHaveLength(3);
    tick(run, 1200);
    expect(bosses(run)).toHaveLength(4);
  });

  it("uses a dedicated boss slot when the normal enemy cap is full", () => {
    const run = make();
    for (let i = 0; i < run.world.front!.enemyCap! + 1; i++)
      expect(spawn(run.world, "crawler", -34, -34)).toBeDefined();
    tick(run, 300);
    expect(bosses(run)).toHaveLength(1);
    expect(run.survivalBossIndex).toBe(1);
  });

  it("keeps old saved runs from replaying past milestones", () => {
    const run = make();
    delete run.survivalBossIndex;
    tick(run, 601);
    expect(bosses(run)).toHaveLength(0);
    tick(run, 900);
    expect(bosses(run)).toHaveLength(1);
  });

  it("spawns the crossed milestone on the first tick of an old saved run", () => {
    for (const players of [1, 4]) {
      const run = make(players);
      delete run.survivalBossIndex;
      tick(run, 299.97);
      expect(bosses(run)).toHaveLength(1);
      expect(run.survivalBossIndex).toBe(1);
      tick(run, 300.02);
      expect(bosses(run)).toHaveLength(1);
    }
  });

  it("does not repeat a milestone after a saved run resumes", () => {
    const run = make();
    tick(run, 300);
    const restored = JSON.parse(JSON.stringify(run)) as typeof run;
    restored.nextSpawnAt = Infinity;
    restored.bastionAt = Infinity;
    tick(restored, 300.1);
    expect(bosses(restored)).toHaveLength(1);
    expect(restored.survivalBossIndex).toBe(1);
  });

  it("also covers the legacy survival path", () => {
    const run = createLegacyFrontRun({
      runId: "legacy-milestone",
      seed: 42,
      mode: "survival",
      players: [{ id: "p0" }],
    });
    run.phase = "combat";
    run.nextSpawnAt = Infinity;
    run.boundaryIndex = 6;
    run.world.time = 300;
    stepLegacyFrontRun(run, {}, 0.05, 310);
    expect(
      run.world.enemies.filter((enemy) => enemy.kind === "boss"),
    ).toHaveLength(1);
    expect(run.survivalBossIndex).toBe(1);
  });

  it.each(["defense", "daily"] as const)("does not alter %s", (mode) => {
    const run = make(1, mode);
    tick(run, 299);
    tick(run, 300);
    expect(bosses(run)).toHaveLength(0);
  });
});
