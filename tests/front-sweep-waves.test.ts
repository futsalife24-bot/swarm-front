import { expect, it } from "vitest";
import {
  chooseFrontUpgrade,
  createFrontRun,
  stepFrontRun,
} from "../src/shared/front-run";
import { beginFrontShot, frontManualHit } from "../src/shared/front-combat";
import { blocked } from "../src/shared/game";
import { mapFor } from "../src/shared/stages";

function make(seed: number, coop = false) {
  const run = createFrontRun({
    seed,
    runId: "sweep",
    fusion: true,
    mode: "survival",
    survivalBuildVersion: 1,
    players: coop ? [{ id: "one" }, { id: "two" }] : [{ id: "one" }],
  });
  for (const { id } of run.world.players) {
    const offer = run.upgrades[id].offer!;
    expect(
      chooseFrontUpgrade(run, id, {
        runId: run.world.run,
        offerId: offer.id,
        revision: offer.revision,
        requestId: "start-" + id,
        cardId: offer.defaultCardId,
      }),
    ).toBe(true);
  }
  run.nextSpawnAt = 1000;
  run.bastionAt = 1000;
  run.world.time = 120;
  return run;
}

it("2分増援だけでも連鎖雷Lv1の2段伝播を狙え、包囲の隙間は広がりすぎない", () => {
  let strikes = 0,
    tries = 0,
    full = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const run = make(seed);
    stepFrontRun(run, {}, 0.05, 120);
    const points = run.pendingSpawns;
    const p = run.world.players[0];
    const sectors = new Set(
      points.map((s) =>
        Math.floor(
          ((Math.atan2(s.z - p.z, s.x - p.x) + Math.PI) * 4) / Math.PI,
        ),
      ),
    );
    expect(sectors.size).toBeGreaterThanOrEqual(6);
    expect(points.length).toBeLessThanOrEqual(12);
    expect(points.length).toBeGreaterThanOrEqual(8);
    run.world.time = points[0].at + 0.01;
    stepFrontRun(run, {}, 0.01, run.world.time);
    expect(run.world.enemies).toHaveLength(points.length);
    // Try each initial target against a fresh copy of the actual spawned wave.
    for (let i = 0; i < run.world.enemies.length; i++) {
      const w = structuredClone(run.world);
      const r = w.front!.players.one;
      r.levels["chain-lightning"] = 1;
      r.lightningHits = 2;
      const shot = beginFrontShot(w, w.players[0]);
      frontManualHit(w, w.enemies[i], 1, "one", shot.id);
      const arcs = w.events.filter((e) => e.frontEffect === "chain-lightning");
      tries++;
      strikes += arcs.length;
      if (arcs.length === 2) full++;
    }
  }
  expect(strikes).toBeGreaterThan(tries * 0.6);
  expect(full / tries).toBeGreaterThan(0.28);
  expect(full / tries).toBeLessThan(0.85);
});

it("2分と4分の増援直後だけ通常出現をずらす。予告済みや次の通常出現を取り消さない", () => {
  for (const time of [120, 240]) {
    const run = make(1);
    const w = run.world;
    run.survivalWaveIndex = time / 120 - 1;
    run.nextSpawnAt = time;
    w.time = time;
    const notified = {
      at: time + 0.9,
      kinds: ["crawler" as const],
      x: 30,
      z: 0,
    };
    run.pendingSpawns.push(notified);
    stepFrontRun(run, {}, 0.05, time);
    const first = run.pendingSpawns.slice(1);
    expect(run.pendingSpawns[0]).toEqual(notified);
    expect(first).toHaveLength(12);
    expect(first.every((s) => s.kinds.length === 1)).toBe(true);
    if (time === 240) {
      const width = (key: "x" | "z") =>
        Math.max(...first.map((p) => p[key])) -
        Math.min(...first.map((p) => p[key]));
      expect(Math.max(width("x"), width("z"))).toBeLessThanOrEqual(16);
    }
    const due = run.nextSpawnAt;
    expect(due - first[0].at).toBeCloseTo(1.75);
    w.time = due - 0.2;
    stepFrontRun(run, {}, 0.05, w.time);
    expect(run.pendingSpawns).toHaveLength(0);
    w.time = due + 0.01;
    stepFrontRun(run, {}, 0.05, w.time);
    expect(run.pendingSpawns).toHaveLength(1);
    expect(run.pendingSpawns[0].kinds.length).toBe(2);
    expect(run.pendingSpawns[0].at).toBeGreaterThan(w.time);
  }
});

it("出現枠が残り8でも上限を守り、予告後に近づいたプレイヤーの足元に出さない", () => {
  const run = make(1, true);
  const w = run.world;
  w.front!.enemyCap = 8;
  stepFrontRun(run, {}, 0.05, 120);
  expect(run.pendingSpawns).toHaveLength(8);
  const first = run.pendingSpawns[0];
  const player = w.players[1];
  player.x = first.x;
  player.z = first.z;
  w.time = first.at + 0.01;
  stepFrontRun(run, {}, 0.05, w.time);
  expect(w.enemies.length).toBeLessThan(8);
  expect(w.enemies.length).toBeGreaterThan(0);
  for (const e of w.enemies)
    expect(Math.hypot(e.x - player.x, e.z - player.z)).toBeGreaterThan(15);
});

it("壁際の2人には予告と安全距離を保ち、復帰後も出現列が一致する", () => {
  for (let seed = 0; seed < 20; seed++) {
    const run = make(seed, true);
    const w = run.world;
    Object.assign(w.players[0], { x: 38, z: 37 });
    Object.assign(w.players[1], { x: 17, z: 33 });
    const restored = structuredClone(run);
    stepFrontRun(run, {}, 0.05, 120);
    stepFrontRun(restored, {}, 0.05, 120);
    expect(run.pendingSpawns).toEqual(restored.pendingSpawns);
    expect(w.enemies).toHaveLength(0);
    expect(run.pendingSpawns.length).toBeGreaterThanOrEqual(8);
    for (const s of run.pendingSpawns) {
      expect(s.at).toBeGreaterThan(w.time);
      expect(Math.max(Math.abs(s.x), Math.abs(s.z))).toBeLessThan(46);
      expect(blocked(s.x, s.z, 1, 0, mapFor(w).blocks)).toBe(false);
      for (const player of w.players)
        expect(
          Math.hypot(s.x - player.x, s.z - player.z),
        ).toBeGreaterThanOrEqual(16);
    }
  }
});
