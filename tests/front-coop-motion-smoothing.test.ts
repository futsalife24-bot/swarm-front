import { describe, expect, it } from "vitest";
import { FrontEnemyMotion } from "../src/client/front-enemy-motion";
import { EnemyGait, GAIT_STOP_HOLD } from "../src/client/enemy-gait";
import {
  StructureMotionController,
  type StructureInput,
} from "../src/client/structure-motion";
import { trooperWalking } from "../src/client/standard-trooper";
import { addPlayer, createWorld, spawn } from "../src/shared/game";
import { ENEMIES, MOVE_SPEED } from "../src/shared/defs";
import type { HoundClip } from "../src/client/hound-motion";

const FPS = [30, 60, 120, 144] as const;
/** Network delivery patterns of the 10 Hz authority snapshots (ms after send). */
const PATTERNS: Record<string, (i: number) => number | undefined> = {
  regular: () => 30,
  jitter: (i) => [35, 75, 143, 70, 35][i % 5],
  dropped: (i) => (i % 7 === 3 ? undefined : 40),
  bunched: (i) => (i % 4 === 1 ? 140 : 40),
};

/** Drive one remote soldier walking along x and return the drawn x per frame. */
function soldierRun(
  fps: number,
  delivery: (i: number) => number | undefined,
  speed = MOVE_SPEED.walk,
  self = false,
) {
  const world = createWorld("coop-motion", 1);
  world.phase = "battle";
  const p = addPlayer(world, "other");
  const motion = new FrontEnemyMotion();
  const sends = Array.from({ length: 60 }, (_, i) => i)
    .map((i) => ({ i, at: delivery(i) }))
    .filter((s): s is { i: number; at: number } => s.at !== undefined)
    .map((s) => ({ time: s.i / 10, at: s.i * 100 + s.at }))
    .sort((a, b) => a.at - b.at);
  let next = 0;
  const xs: number[] = [];
  let lerped: number | undefined;
  const dt = 1 / fps;
  for (let frame = 0; frame * dt <= 5.5; frame++) {
    const ms = frame * dt * 1000;
    while (next < sends.length && sends[next].at <= ms) {
      const s = sends[next++];
      world.time = s.time;
      p.x = s.time * speed;
      p.z = 0;
      p.yaw = 0;
      motion.receive(world, s.at);
    }
    motion.beginFrame(ms);
    if (!motion.enabled) continue;
    const drawn = self ? motion.sampleSelf(p) : motion.samplePlayer(p);
    // render.ts keeps the short 18/s ease only for the local soldier.
    lerped =
      lerped === undefined
        ? drawn.x
        : self
          ? lerped + (drawn.x - lerped) * (1 - Math.exp(-dt * 18))
          : drawn.x;
    if (ms >= 1000) xs.push(lerped);
  }
  const speeds = xs.slice(1).map((x, i) => (x - xs[i]) / dt);
  return { xs, speeds };
}

/** The pre-fix drawing: chase the newest snapshot at 18/s. */
function legacySpeeds(fps: number) {
  const dt = 1 / fps;
  let x = 0;
  const speeds: number[] = [];
  for (let frame = 0; frame * dt <= 3; frame++) {
    const t = frame * dt;
    const target = (Math.floor(t * 10 + 1e-9) / 10) * MOVE_SPEED.walk;
    const before = x;
    x += (target - x) * (1 - Math.exp(-dt * 18));
    if (t >= 1) speeds.push((x - before) / dt);
  }
  return speeds;
}

describe("他プレイヤーの兵士の表示速度", () => {
  it("変更前の追従表示は秒速7mの兵士を大きく波打たせていた（比較用）", () => {
    for (const fps of [60, 120]) {
      const s = legacySpeeds(fps);
      expect(Math.min(...s)).toBeLessThan(3);
      expect(Math.max(...s)).toBeGreaterThan(12);
    }
  });

  for (const fps of FPS)
    for (const [name, delivery] of Object.entries(PATTERNS))
      it(`${fps}fps・受信${name}でも表示速度が実速度の±15%に収まる`, () => {
        const { speeds } = soldierRun(fps, delivery);
        expect(speeds.length).toBeGreaterThan(fps * 3);
        for (const v of speeds) {
          expect(v).toBeGreaterThan(MOVE_SPEED.walk * 0.85);
          expect(v).toBeLessThan(MOVE_SPEED.walk * 1.15);
        }
      });

  it.each([MOVE_SPEED.walk, 2])(
    "秒速%smの移動で歩きと走りの切り替えがチラつかない",
    (speed) => {
      for (const fps of FPS)
        for (const delivery of Object.values(PATTERNS)) {
          const { xs } = soldierRun(fps, delivery, speed);
          // Others are posed at a 1/30 s cadence (render.ts): measure like that.
          const step = Math.max(1, Math.round(fps / 30));
          let walking = false,
            flips = 0;
          for (let i = step; i < xs.length; i += step) {
            const next = trooperWalking(
              walking,
              (xs[i] - xs[i - step]) / (step / fps),
            );
            if (i > step && next !== walking) flips++;
            walking = next;
          }
          expect(flips).toBe(0);
          expect(walking).toBe(speed < 2.6);
        }
    },
  );

  it("瞬間移動（復帰など）は掃引せず、最新位置へ切り替える", () => {
    const world = createWorld("coop-motion", 1);
    world.phase = "battle";
    const p = addPlayer(world, "other");
    const motion = new FrontEnemyMotion();
    for (const [i, x] of [0, 0.7, 1.4, 40, 40.7].entries()) {
      world.time = i / 10;
      p.x = x;
      motion.receive(world, i * 100);
    }
    motion.beginFrame(400);
    expect(motion.samplePlayer(p).x).toBe(p.x);
  });

  it("権威状態を変更しない", () => {
    const world = createWorld("coop-motion", 1);
    world.phase = "battle";
    const p = addPlayer(world, "other");
    const motion = new FrontEnemyMotion();
    for (let i = 0; i < 4; i++) {
      world.time = i / 10;
      p.x = i;
      motion.receive(world, i * 100);
    }
    const before = JSON.stringify(world);
    motion.beginFrame(320);
    motion.samplePlayer(p);
    motion.sampleSelf(p);
    expect(JSON.stringify(world)).toBe(before);
  });
});

describe("自分の兵士（先読みが切れたとき）", () => {
  for (const fps of FPS)
    it(`${fps}fpsの定間隔受信で表示速度が実速度の±15%に収まる`, () => {
      const { speeds } = soldierRun(
        fps,
        PATTERNS.regular,
        MOVE_SPEED.walk,
        true,
      );
      for (const v of speeds) {
        expect(v).toBeGreaterThan(MOVE_SPEED.walk * 0.85);
        expect(v).toBeLessThan(MOVE_SPEED.walk * 1.15);
      }
    });

  it("表示は最新の権威位置より遅れず、先行も1受信分まで", () => {
    const { xs } = soldierRun(60, PATTERNS.regular, MOVE_SPEED.walk, true);
    // Drawn soldier stays within one snapshot of walking (0.7 m) of authority.
    for (const [i, x] of xs.entries()) {
      const t = 1 + i / 60;
      expect(Math.abs(x - t * MOVE_SPEED.walk)).toBeLessThan(0.75);
    }
  });
});

type Kind = "calyx" | "crawler" | "harrow" | "boss" | "ant" | "spitter";
const SLOW: [Kind, number][] = [
  ["calyx", ENEMIES.calyx.speed],
  ["crawler", ENEMIES.crawler.speed * 0.5],
  ["harrow", ENEMIES.harrow.speed],
  ["boss", ENEMIES.boss.speed],
  ["ant", ENEMIES.ant.speed * 0.5],
  ["spitter", ENEMIES.spitter.speed],
];

/** Walk 0..2 s, stop 2..3.5 s, walk again; return the walk flag per frame. */
function gaitRun(kind: Kind, speed: number, fps: number, network: boolean) {
  const world = createWorld("gait", 1);
  world.phase = "battle";
  const enemy = spawn(world, kind, 0, 0)!;
  const motion = new FrontEnemyMotion();
  const gait = new EnemyGait();
  const dt = 1 / fps;
  const at = (t: number) => speed * (Math.min(t, 2) + Math.max(0, t - 3.5));
  let drawn = 0,
    last = -1;
  const out: { t: number; moving: boolean }[] = [];
  for (let frame = 0; frame * dt <= 5; frame++) {
    const t = frame * dt;
    if (network) {
      const snap = Math.floor(t * 10 + 1e-9);
      if (snap !== last) {
        last = snap;
        world.time = snap / 10;
        enemy.x = at(world.time);
        motion.receive(world, t * 1000);
      }
      motion.beginFrame(t * 1000);
      const previous = drawn;
      drawn = motion.sample(enemy).x;
      gait.beginFrame();
      out.push({ t, moving: gait.update("1", kind, drawn - previous, dt) });
    } else {
      // Solo: the authority steps at 20 Hz, the drawing lerps at 12/s.
      const target = at(Math.floor(t * 20 + 1e-9) / 20);
      const previous = drawn;
      drawn += (target - drawn) * (1 - Math.exp(-dt * 12));
      gait.beginFrame();
      out.push({ t, moving: gait.update("1", kind, drawn - previous, dt) });
    }
  }
  return out;
}

describe("ANOMALYの歩行判定", () => {
  for (const [kind, speed] of SLOW)
    for (const network of [false, true])
      it(`${kind}（秒速${speed.toFixed(2)}m）は${network ? "協力" : "ソロ"}の30〜144fpsで歩行と判定され、停止で待機に戻る`, () => {
        for (const fps of FPS) {
          const run = gaitRun(kind, speed, fps, network);
          for (const { t, moving } of run) {
            if (t > 0.5 && t < 2) expect(moving, `${fps}fps t=${t}`).toBe(true);
            if (t > 3 && t < 3.5)
              expect(moving, `${fps}fps t=${t}`).toBe(false);
            if (t > 4.2) expect(moving, `${fps}fps t=${t}`).toBe(true);
          }
        }
      });

  it("受信が少し遅れて表示が止まっても、猶予の間は歩行のまま", () => {
    const gait = new EnemyGait();
    const dt = 1 / 120;
    for (let i = 0; i < 60; i++) gait.update("1", "calyx", 0.65 * dt, dt);
    // Late snapshot: the cursor holds for up to ~0.1 s.
    for (let i = 0; i < 12; i++)
      expect(gait.update("1", "calyx", 0, dt)).toBe(true);
    for (let i = 0; i < 60; i++) gait.update("1", "calyx", 0.65 * dt, dt);
    let frames = 0;
    while (gait.update("1", "calyx", 0, dt)) frames++;
    expect(frames * dt).toBeGreaterThanOrEqual(GAIT_STOP_HOLD - dt);
    expect(frames * dt).toBeLessThan(GAIT_STOP_HOLD + 2 * dt);
  });

  it("経過時間のないフレームは判定を変えない", () => {
    const gait = new EnemyGait();
    gait.update("1", "boss", 1, 1 / 60);
    expect(gait.update("1", "boss", 0, 0)).toBe(true);
    expect(gait.update("2", "boss", 1, 0)).toBe(false);
  });
});

describe("短い停止で歩行アニメが最初に戻らない", () => {
  const input = (changes: Partial<StructureInput>): StructureInput => ({
    id: 7,
    slot: 0,
    moving: false,
    distance: 0,
    wind: 0,
    cool: 0,
    ...changes,
  });
  it.each(["calyx", "harrow", "crawler", "boss", "spitter"] as const)(
    "%sは0.3秒の停止後に歩行の続きから再開し、長い停止では最初から",
    (kind) => {
      const poses: { clip: HoundClip; time: number }[] = [];
      const batch = {
        setPose: (_: number, clip: HoundClip, time: number) =>
          poses.push({ clip, time }),
      };
      const c = new StructureMotionController(kind);
      const dt = 1 / 60;
      const walk = (frames: number) => {
        for (let i = 0; i < frames; i++)
          c.update(batch, [input({ moving: true, distance: 0.02 })], dt);
      };
      const stand = (frames: number) => {
        for (let i = 0; i < frames; i++) c.update(batch, [input({})], dt);
      };
      walk(60);
      const walked = poses.at(-1)!;
      expect(walked.clip).toBe("Locomotion");
      stand(18);
      expect(poses.at(-1)!.clip).toBe("Idle");
      walk(1);
      const resumed = poses.at(-1)!;
      expect(resumed.clip).toBe("Locomotion");
      expect(resumed.time).toBeGreaterThan(walked.time);
      stand(60);
      walk(1);
      expect(poses.at(-1)!.time).toBeLessThan(walked.time);
    },
  );
});
