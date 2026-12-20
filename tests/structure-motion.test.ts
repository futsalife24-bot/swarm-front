import { it, expect } from "vitest";
import {
  HARROW_REPORT_SEQUENCE,
  reportPose,
} from "../src/client/enemy-report-motion";
import { HARROW } from "../src/shared/harrow";
import {
  harrowLandingSample,
  harrowWalkTime,
} from "../src/client/harrow-motion-polish";
import {
  addPlayer,
  createWorld,
  neutral,
  spawn,
  start,
  step,
} from "../src/shared/game";
import {
  StructureMotionController,
  harrowTakeoffClip,
  type StructureInput,
} from "../src/client/structure-motion";
import {
  STRUCTURE_TIMING,
  type StructureKind,
} from "../src/shared/structure-timing";
const sample = (changes: Partial<StructureInput> = {}): StructureInput => ({
  id: 7,
  slot: 0,
  moving: false,
  distance: 0,
  wind: 0,
  cool: 0,
  ...changes,
});
it("HARROWの一歩分の実移動は戦闘とレポートで同じ歩行位相になる", () => {
  const distance = 0.12 * 18.75 * 1.95;
  expect(harrowWalkTime(distance)).toBeCloseTo(1.2, 6);
  expect(reportPose("harrow", "move", distance / 1.92).sample).toBeCloseTo(
    1.2,
    6,
  );
});
it("HARROWは通常降下の接地とダイブ後の沈み込みを別の表示時刻にする", () => {
  const normal = harrowLandingSample(1.75, 1.75, true);
  expect(normal).toBeCloseTo(1.12);
  expect(harrowLandingSample(0.8, 1.75, true)).toBeCloseTo(0.512);
  expect(harrowLandingSample(0.14, 1.75, false)).toBeCloseTo(1.12);
  expect(harrowLandingSample(1.75, 1.75, false)).toBe(1.75);
  const c = new StructureMotionController("harrow"),
    poses: unknown[][] = [];
  const b = {
    setPose(...args: unknown[]) {
      poses.push(args);
    },
  };
  const input = sample({
    worldTime: 11.75,
    harrowAirborne: true,
    harrow: {
      kind: "Land",
      started: 10,
      fired: false,
      yaw: 0,
      from: { x: 0, y: 45, z: 0 },
      to: { x: 0, y: 0, z: 0 },
    },
  });
  const before = JSON.stringify(input);
  c.update(b, [input], 0);
  expect(c.states.get(7)?.time).toBeCloseTo(1.12);
  expect(JSON.stringify(input)).toBe(before);
  c.update(b, [sample()], 0.1);
  expect(poses.at(-1)?.[3]).toBe("Land");
  expect(poses.at(-1)?.[4]).toBeCloseTo(1.12);
  expect(poses.at(-1)?.[5]).toBeCloseTo(1 / 3);
  const ground = sample({
    worldTime: 20.14,
    harrow: {
      kind: "Land",
      started: 20,
      fired: false,
      yaw: 0,
      from: { x: 0, y: 0, z: 0 },
      to: { x: 0, y: 0, z: 0 },
    },
  });
  c.update(b, [ground], 0);
  expect(c.states.get(7)?.time).toBeCloseTo(1.12);
  expect(poses.at(-1)?.[5]).toBeGreaterThanOrEqual(1);
});
it("急降下の次の着地は戦闘・レポートとも衝撃姿勢から連続して戻る", () => {
  const controller = new StructureMotionController("harrow");
  const dive = HARROW_REPORT_SEQUENCE.findIndex((p) => p.clip === "Dive");
  const impact = HARROW_REPORT_SEQUENCE.slice(0, dive + 1).reduce(
    (sum, phase) => sum + phase.duration,
    0,
  );
  const update = (kind: "Dive" | "Land", age: number) => {
    let pose: unknown[] = [];
    controller.update(
      {
        setPose(...args) {
          pose = args;
        },
      },
      [
        sample({
          worldTime: age,
          harrow: { kind, started: 0, fired: false, yaw: Math.PI },
        }),
      ],
      1 / 60,
    );
    return pose;
  };
  update("Dive", HARROW.diveDuration - 1 / 60);
  let previous = 0;
  for (let frame = 0; frame <= 36; frame++) {
    const age = frame / 60;
    const [, clip, time, from, fromTime, mix] = update("Land", age);
    expect([clip, from, fromTime]).toEqual([
      "Land",
      "Dive",
      HARROW.diveDuration,
    ]);
    if (!frame) expect(mix).toBe(0);
    expect(mix).toBeGreaterThanOrEqual(previous);
    expect(mix).toBeLessThanOrEqual(previous + 0.055);
    previous = Number(mix);
    const report = reportPose("harrow", "attack", impact + age + 1e-8);
    expect(report.clip).toBe("Land");
    expect(report.sample).toBeCloseTo(Number(time), 6);
    expect(report).toHaveProperty(
      "diveLandingMix",
      expect.closeTo(previous, 6),
    );
  }
  expect(previous).toBe(1);
  expect(reportPose("harrow", "attack", 0, "Land")).not.toHaveProperty(
    "diveLandingMix",
    expect.any(Number),
  );
});
it("LEAPER displays the attack through recovery before restarting travel jumps", () => {
  const world = createWorld("leaper-attack", 11, 1);
  const player = addPlayer(world, "p");
  start(world);
  world.enemies = [];
  world.nextSpawn = 1e9;
  player.x = 0;
  player.z = 0;
  spawn(world, "spider", 0, -2.3);
  const enemy = world.enemies[0];
  enemy.cool = 0;
  enemy.jumpWait = 0.3;
  const controller = new StructureMotionController("spider");
  const advance = () => {
    step(world, { p: neutral() });
    controller.update(
      { setPose() {} },
      [
        sample({
          wind: enemy.wind,
          cool: enemy.cool,
          leap: (enemy.jump ?? 0) > 0 ? enemy.jump! / 0.9 : undefined,
        }),
      ],
      0.05,
    );
    return controller.states.get(7)!;
  };
  const hp = player.hp;
  for (let n = 0; n < 25 && player.hp === hp; n++) {
    const pose = advance();
    if (enemy.wind > 0) expect(pose.clip).toBe("Lunge");
  }
  expect(player.hp).toBeLessThan(hp);
  expect(controller.states.get(7)).toMatchObject({ clip: "Lunge", time: 0.45 });
  for (let n = 0; n < 13; n++) expect(advance().clip).toBe("Lunge");
  expect(enemy.jump ?? 0).toBe(0);
});
it.each([
  ["ant", 2.4, 1.2],
  ["spider", 2.3, 1.2],
  ["ant", 10, 2.7],
] as const)(
  "%s at %sm keeps the release pose with authoritative cooldown %s",
  (kind, distance, cooldown) => {
    const world = createWorld("structure-release", 11, 1);
    const player = addPlayer(world, "p");
    start(world);
    world.enemies = [];
    world.nextSpawn = 1e9;
    player.x = 0;
    player.z = 0;
    spawn(world, kind, 0, -distance);
    const enemy = world.enemies[0];
    enemy.cool = 0;
    if (kind === "spider") enemy.jumpWait = 1;
    const controller = new StructureMotionController(kind);
    let sawWind = false;
    for (let frame = 0; frame < 30; frame++) {
      step(world, { p: neutral() });
      controller.update(
        { setPose() {} },
        [
          sample({
            wind: enemy.wind,
            cool: enemy.cool,
            leap: (enemy.jump ?? 0) > 0 ? enemy.jump! / 0.9 : undefined,
          }),
        ],
        0.05,
      );
      sawWind ||= enemy.wind > 0;
      if (sawWind && enemy.wind <= 0) break;
    }
    expect(sawWind).toBe(true);
    expect(enemy.cool).toBe(cooldown);
    expect(controller.states.get(7)).toMatchObject({
      clip: "Lunge",
      time: 0.45,
    });
  },
);
it("HARROW chooses a stable asymmetric takeoff clip from the authoritative seed", () => {
  expect([0, 0.24, 0.25, 0.5, 0.75, 1].map(harrowTakeoffClip)).toEqual([
    "Takeoff",
    "Takeoff",
    "TakeoffB",
    "TakeoffC",
    "TakeoffD",
    "TakeoffD",
  ]);
  const controller = new StructureMotionController("harrow");
  const poses: unknown[][] = [];
  controller.update(
    {
      setPose(...args: unknown[]) {
        poses.push(args);
      },
    },
    [
      sample({
        worldTime: 11,
        harrow: {
          kind: "Takeoff",
          started: 10,
          fired: false,
          yaw: 0,
          flapSeed: 0.7,
        },
      }),
    ],
    0,
  );
  expect(poses.at(-1)?.slice(0, 3)).toEqual([0, "TakeoffC", 1]);
});
for (const kind of Object.keys(STRUCTURE_TIMING).filter(
  (k) => k !== "calyx" && k !== "harrow",
) as StructureKind[])
  it(`${kind} tracks authoritative impact, skipped snapshots, pause and removal`, () => {
    const c = new StructureMotionController(kind),
      spec = STRUCTURE_TIMING[kind],
      b = { setPose() {} };
    const input = sample({ wind: spec.wind });
    const before = JSON.stringify(input);
    c.update(b, [input], 0.016);
    expect(c.states.get(7)?.time).toBe(0);
    expect(JSON.stringify(input)).toBe(before);
    c.update(b, [sample({ wind: spec.wind / 2 })], 0.016);
    expect(c.states.get(7)?.time).toBeCloseTo(spec.impact / 2);
    c.update(b, [sample({ cool: spec.cooldown })], 0.016);
    expect(c.states.get(7)?.time).toBe(spec.impact);
    c.update(b, [sample({ cool: spec.cooldown })], 0);
    expect(c.states.get(7)?.time).toBe(spec.impact);
    c.update(b, [], 0);
    expect(c.states.size).toBe(0);
    c.update(b, [sample({ cool: 0.1 })], 0.016);
    c.update(b, [sample({ cool: spec.cooldown - 0.1 })], 0.016);
    expect(c.states.get(7)?.time).toBe(spec.impact);
  });
it("HARROW applies snapshot age to spin and fall, completes skipped blends and freezes paused poses", () => {
  const controller = new StructureMotionController("harrow");
  const poses: unknown[][] = [];
  const batch = {
    setPose(...args: unknown[]) {
      poses.push(args);
    },
  };
  controller.update(
    batch,
    [sample({ harrowAirborne: true, worldTime: 10 })],
    0.016,
  );
  expect(controller.states.get(7)?.clip).toBe("Flight");
  const spin = sample({
    worldTime: 12,
    harrow: { kind: "Spin", started: 10, fired: true, yaw: 0 },
  });
  const original = JSON.stringify(spin);
  controller.update(batch, [spin], 0);
  expect(controller.states.get(7)).toMatchObject({
    clip: "Spin",
    time: 2,
    from: "Flight",
  });
  expect(poses.at(-1)![5]).toBeGreaterThanOrEqual(1);
  const paused = { ...controller.states.get(7)! };
  controller.update(batch, [spin], 0);
  expect(controller.states.get(7)).toEqual(paused);
  expect(JSON.stringify(spin)).toBe(original);
  controller.update(
    batch,
    [
      sample({
        worldTime: 14.75,
        harrowAirborne: true,
        harrow: { kind: "StaggerFall", started: 14, fired: false, yaw: 0 },
      }),
    ],
    0,
  );
  expect(controller.states.get(7)).toMatchObject({
    clip: "StaggerFall",
    time: 0.75,
    from: "Spin",
  });
  expect(poses.at(-1)![5]).toBeGreaterThanOrEqual(1);
  controller.update(batch, [], 0);
  expect(controller.states.size).toBe(0);
});
it("cancels aborted wind-up and never interprets spawn cooldown as a hit", () => {
  const c = new StructureMotionController("boss"),
    b = { setPose() {} };
  c.update(b, [sample({ cool: 3 })], 0.016);
  expect(c.states.get(7)?.clip).toBe("Idle");
  c.update(b, [sample({ wind: 2, cool: 0 })], 0.016);
  c.update(b, [sample()], 0.016);
  expect(c.states.get(7)?.clip).toBe("Idle");
});
it.each([1, 1.5, 3])(
  "通常炉は描画倍率%sの歩幅で進み、停止時には待機へ戻る",
  (modelScale) => {
    const controller = new StructureMotionController("boss");
    const batch = { setPose() {} };
    for (let frame = 0; frame < 60; frame++)
      controller.update(
        batch,
        [sample({ moving: true, distance: 1.4 / 60, modelScale })],
        1 / 60,
      );
    const time = controller.states.get(7)!.time;
    expect(time * 0.24 * modelScale).toBeCloseTo(1.4);
    if (modelScale === 3)
      expect(reportPose("boss", "move", 1).sample).toBeCloseTo(time);
    controller.update(batch, [sample({ modelScale })], 1 / 60);
    expect(controller.states.get(7)?.clip).toBe("Idle");
  },
);
it("HARROWは4.2秒で8.064m歩き、停止中は歩行位相を進めない", () => {
  const controller = new StructureMotionController("harrow");
  const batch = { setPose() {} };
  for (let frame = 0; frame < 84; frame++)
    controller.update(
      batch,
      [sample({ moving: true, distance: 1.92 * 0.05 })],
      0.05,
    );
  expect(controller.states.get(7)).toMatchObject({ clip: "Locomotion" });
  expect(controller.states.get(7)?.time).toBeCloseTo(8.064 / (1.95 * 1.875));
  const before = controller.states.get(7)?.time;
  controller.update(batch, [sample({ moving: true, distance: 0 })], 0);
  expect(controller.states.get(7)?.time).toBe(before);
});
it("HARROW keeps airborne and grounded missile poses separate at the authoritative 3.5-second release", () => {
  const controller = new StructureMotionController("harrow");
  const poses: unknown[][] = [];
  const batch = {
    setPose(...args: unknown[]) {
      poses.push(args);
    },
  };
  controller.update(
    batch,
    [sample({ harrowAirborne: true }), sample({ id: 8, slot: 1 })],
    0.1,
  );
  const inputs = [true, false].map((airborne, index) =>
    sample({
      id: 7 + index,
      slot: index,
      harrowAirborne: airborne,
      worldTime: 103.5,
      // Both network snapshots still carry the same authoritative action.
      harrow: { kind: "Threat", started: 100, fired: true, yaw: 0 },
    }),
  );
  const original = JSON.stringify(inputs);
  // A skipped snapshot/pause must seek to the release, not start a fresh clip.
  controller.update(batch, inputs, 0);
  expect(controller.states.get(7)).toMatchObject({
    clip: "AirThreat",
    from: "Flight",
    time: 3.5,
  });
  expect(controller.states.get(8)).toMatchObject({
    clip: "Threat",
    from: "Idle",
    time: 3.5,
  });
  expect(poses.slice(-2).map((pose) => pose.slice(0, 3))).toEqual([
    [0, "AirThreat", 3.5],
    [1, "Threat", 3.5],
  ]);
  expect(poses.slice(-2).every((pose) => Number(pose[5]) >= 1)).toBe(true);
  const paused = [...controller.states.values()].map((state) => ({ ...state }));
  controller.update(batch, inputs, 0);
  expect([...controller.states.values()]).toEqual(paused);
  expect(JSON.stringify(inputs)).toBe(original);

  controller.update(
    batch,
    [sample({ harrowAirborne: true }), sample({ id: 8, slot: 1 })],
    0.016,
  );
  expect(controller.states.get(7)).toMatchObject({
    clip: "Flight",
    from: "AirThreat",
  });
  expect(controller.states.get(8)).toMatchObject({
    clip: "Idle",
    from: "Threat",
  });
});
it("LEAPER has its own model while VOLLEY and both attack timings are preserved", async () => {
  const { STRUCTURE_ASSETS } = await import("../src/client/structure-motion");
  for (const kind of ["ant", "spider"] as const) {
    expect(STRUCTURE_ASSETS[kind]).toBe(kind === "ant" ? "hound" : "leaper");
    const c = new StructureMotionController(kind),
      b = { setPose() {} };
    const wind = 0.8,
      cool = kind === "ant" ? 2.7 : 1.2;
    c.update(b, [sample({ wind })], 0.016);
    expect(c.states.get(7)?.time).toBe(0);
    c.update(b, [sample({ wind: wind / 2 })], 0.016);
    expect(c.states.get(7)?.time).toBeCloseTo(0.225);
    c.update(b, [sample({ cool })], 0.016);
    expect(c.states.get(7)?.time).toBe(0.45);
  }
});
it("LEAPER plays Leap from authoritative jump progress, then resumes ground clips; VOLLEY ignores it", () => {
  const poses: unknown[][] = [];
  const b = {
    setPose(...args: unknown[]) {
      poses.push(args);
    },
  };
  const c = new StructureMotionController("spider");
  c.update(b, [sample()], 0.016);
  expect(c.states.get(7)?.clip).toBe("Idle");
  for (const leap of [0, 0.25, 0.5, 1]) {
    const input = sample({ leap, moving: true, distance: 0.3 });
    const before = JSON.stringify(input);
    c.update(b, [input], 0.016);
    expect(c.states.get(7)).toMatchObject({ clip: "Leap", time: leap * 0.9 });
    expect(JSON.stringify(input)).toBe(before);
  }
  // Snapshot pause keeps the pose; landing hands back to the ground clips.
  const paused = { ...c.states.get(7)! };
  c.update(b, [sample({ leap: 1 })], 0);
  expect(c.states.get(7)).toMatchObject({ clip: "Leap", time: paused.time });
  c.update(b, [sample({ moving: true, distance: 0.36 })], 0.016);
  expect(c.states.get(7)).toMatchObject({ clip: "Locomotion", from: "Leap" });
  expect(c.states.get(7)?.time).toBeCloseTo(0.4);
  c.update(b, [sample({ wind: 0.8 })], 0.016);
  expect(c.states.get(7)).toMatchObject({ clip: "Lunge", time: 0 });
  c.update(b, [sample()], 0.016);
  c.update(b, [sample({ leap: 0.5 }), sample({ id: 8, slot: 1 })], 0.016);
  expect(c.states.get(7)?.clip).toBe("Leap");
  expect(c.states.get(8)?.clip).toBe("Idle");
  c.update(b, [sample({ id: 8, slot: 1 })], 0.016);
  expect(c.states.has(7)).toBe(false);

  const volley = new StructureMotionController("ant");
  volley.update(b, [sample({ leap: 0.5 })], 0.016);
  expect(volley.states.get(7)?.clip).toBe("Idle");
  volley.update(b, [sample({ leap: 0.5, wind: 0.4 })], 0.016);
  expect(volley.states.get(7)).toMatchObject({ clip: "Lunge", time: 0.225 });
});
it("PLEAT keeps distance-driven gait independently of its asset name", () => {
  const c = new StructureMotionController("crawler"),
    poses: unknown[][] = [];
  c.update(
    {
      setPose(...args: unknown[]) {
        poses.push(args);
      },
    },
    [sample({ moving: true, distance: 0.36 })],
    0.016,
  );
  expect(c.states.get(7)?.clip).toBe("Locomotion");
  expect(c.states.get(7)?.time).toBeCloseTo(0.4);
});
