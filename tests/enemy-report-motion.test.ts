import { it, expect } from "vitest";
import {
  ReportEffects,
  HARROW_REPORT_SEQUENCE,
  reportHarrowMissiles,
  reportPose,
  reportVolleyPositions,
  reportWorm,
} from "../src/client/enemy-report-motion";
import { HARROW, harrowMissilePosition } from "../src/shared/harrow";
import {
  HOUND_VOLLEY_GRAVITY,
  HOUND_VOLLEY_SPREADS,
} from "../src/shared/hound-volley";
import { PLEAT_STRIKE } from "../src/shared/pleat-strike";
import { WORM_BODY_COUNT, WORM_UNIT_COUNT } from "../src/shared/worm";
import { foundryOptic } from "../src/shared/foundry-defs";
import * as T from "three";

it("HARROWの通常降下は接地側で沈み込み、続く待機へ表示だけを戻す", () => {
  const index = HARROW_REPORT_SEQUENCE.findIndex(
    (p) => p.clip === "Land" && (p.from ?? 0) > (p.to ?? 0),
  );
  expect(index).toBeGreaterThan(0);
  const start = HARROW_REPORT_SEQUENCE.slice(0, index).reduce(
    (n, p) => n + p.duration,
    0,
  );
  const landing = reportPose(
    "harrow",
    "attack",
    start + HARROW.landDuration - 0.00001,
  );
  expect(landing.clip).toBe("Land");
  expect(landing.sample).toBeCloseTo(HARROW.landDuration * 0.64, 4);
  expect(landing.height).toBeLessThan(0.001);
  const recovery = reportPose(
    "harrow",
    "attack",
    start + HARROW.landDuration + 0.1,
  );
  expect(recovery.clip).toBe("Idle");
  expect(recovery).toMatchObject({ landingRecovery: true, height: 0 });
  expect(reportPose("harrow", "attack", 1.9, "Lunge")).toMatchObject({
    clip: "Lunge",
    height: 0,
  });
  const ground = reportPose("harrow", "attack", 0.14, "Land");
  expect(ground.sample).toBeCloseTo(HARROW.landDuration * 0.64);
});

it("observes HARROW spin, full threat, dive and staggered fall in one grounded loop", () => {
  let start = 0;
  const seen: string[] = [];
  for (const phase of HARROW_REPORT_SEQUENCE) {
    const pose = reportPose("harrow", "attack", start + 0.01);
    expect(pose.clip).toBe(phase.clip);
    expect(pose.height).toBeGreaterThanOrEqual(0);
    seen.push(pose.clip);
    if (phase.clip === "Threat")
      expect(reportPose("harrow", "attack", start + 3.99).clip).toBe("Threat");
    if (phase.clip === "Dive" || phase.clip === "StaggerFall") {
      expect(
        reportPose("harrow", "attack", start + phase.duration - 0.01).height,
      ).toBeLessThan(pose.height);
    }
    start += phase.duration;
  }
  expect(seen).toEqual(
    expect.arrayContaining([
      "Spin",
      "Dash",
      "Snipe",
      "Threat",
      "AirThreat",
      "BombPass",
      "Takeoff",
      "TakeoffB",
      "TakeoffC",
      "TakeoffD",
      "Flight",
      "Glide",
      "Dive",
      "Land",
      "StaggerFall",
    ]),
  );
  expect(reportPose("harrow", "attack", start + 0.1).clip).toBe("Spin");
  expect(reportPose("harrow", "move", 5)).toMatchObject({
    clip: "Locomotion",
    height: 0,
  });
  expect(reportPose("harrow", "idle", 5)).toMatchObject({
    clip: "Idle",
    height: 0,
  });
});

it("keeps the upright airborne missile phase at combat altitude through release", () => {
  const index = HARROW_REPORT_SEQUENCE.findIndex(
    (phase) => phase.clip === "AirThreat",
  );
  expect(index).toBeGreaterThan(0);
  const start = HARROW_REPORT_SEQUENCE.slice(0, index).reduce(
    (sum, phase) => sum + phase.duration,
    0,
  );
  for (const age of [0.01, 3.5, HARROW.threatDuration - 0.01]) {
    const pose = reportPose("harrow", "attack", start + age);
    expect(pose.clip).toBe("AirThreat");
    expect(pose.sample).toBeCloseTo(age);
    expect(pose.impact).toBe(3.5);
    expect(pose.height * HARROW.scale).toBeCloseTo(HARROW.flightHeight);
  }
  expect(reportPose("harrow", "attack", start - 0.01).clip).toBe("Flight");
  expect(
    reportPose("harrow", "attack", start + HARROW.threatDuration + 0.01),
  ).toMatchObject({
    clip: "BombPass",
    height: HARROW.flightHeight / HARROW.scale,
  });
});

it("renders airborne missiles from the upright wing tips without moving ground markers up with the model", () => {
  const index = HARROW_REPORT_SEQUENCE.findIndex(
    (phase) => phase.clip === "AirThreat",
  );
  const start = HARROW_REPORT_SEQUENCE.slice(0, index).reduce(
    (sum, phase) => sum + phase.duration,
    0,
  );
  const airborne = reportHarrowMissiles(true);
  const ground = reportHarrowMissiles();
  const original = JSON.stringify(airborne);
  expect(airborne).toHaveLength(10);
  expect(airborne.filter((missile) => missile.origin.x > 0)).toHaveLength(5);
  expect(airborne.filter((missile) => missile.origin.x < 0)).toHaveLength(5);
  // First physical warhead tips measured from the current airborne/grounded clips.
  // The report's heading reverses X while retaining the authored Z coordinate.
  expect(airborne[0].origin.x / HARROW.scale).toBeCloseTo(5.19393361, 5);
  expect(
    (airborne[0].origin.y - HARROW.flightHeight) / HARROW.scale,
  ).toBeCloseTo(11.061604433, 5);
  expect(airborne[0].origin.z / HARROW.scale).toBeCloseTo(1.937587254, 5);
  expect(ground[0].origin.y / HARROW.scale).toBeCloseTo(12.035592695, 5);
  expect(ground[0].origin.z / HARROW.scale).toBeCloseTo(1.212735148, 5);
  expect(airborne.map((missile) => missile.target)).toEqual(
    ground.map((missile) => missile.target),
  );
  expect(airborne.every((missile) => missile.launch === 3.5)).toBe(true);

  const effects = new ReportEffects();
  const group = effects.root.children.find(
    (child) => child instanceof T.Group,
  )!;
  const markers = group.children[0] as T.Mesh;
  const bodies = group.children[1] as T.InstancedMesh;
  try {
    effects.update("harrow", false, "attack", start + HARROW.markerLead - 0.01);
    expect(bodies.count).toBe(0);
    expect(group.visible).toBe(true);
    effects.root.updateMatrixWorld(true);
    const marker = new T.Vector3()
      .fromBufferAttribute(markers.geometry.getAttribute("position"), 0)
      .applyMatrix4(markers.matrixWorld);
    expect(marker.y).toBeCloseTo(0.12 / HARROW.scale);

    const time = start + HARROW.markerLead + 0.001;
    effects.update("harrow", false, "attack", time);
    effects.root.updateMatrixWorld(true);
    expect(bodies.count).toBe(10);
    const matrix = new T.Matrix4();
    const actual = new T.Vector3();
    const age = reportPose("harrow", "attack", time).sample;
    airborne.forEach((missile, index) => {
      bodies.getMatrixAt(index, matrix);
      actual.setFromMatrixPosition(matrix.premultiply(bodies.matrixWorld));
      const expected = harrowMissilePosition(missile, age);
      expect(actual.x).toBeCloseTo(expected.x / HARROW.scale, 5);
      expect(actual.y).toBeCloseTo(expected.y / HARROW.scale, 5);
      expect(actual.z).toBeCloseTo(expected.z / HARROW.scale, 5);
      expect(actual.y).toBeGreaterThan(HARROW.flightHeight / HARROW.scale);
    });
    effects.update(
      "harrow",
      false,
      "attack",
      start + airborne[0].impact + 0.01,
    );
    expect(bodies.count).toBe(0);
    effects.update("harrow", false, "idle", time);
    expect(group.visible).toBe(false);
    expect(JSON.stringify(airborne)).toBe(original);
  } finally {
    effects.dispose();
  }
});

it("observes ten upward missiles and clears them when leaving attack playback", () => {
  const missiles = reportHarrowMissiles();
  expect(missiles).toHaveLength(10);
  expect(missiles.filter((m) => m.origin.x > 0)).toHaveLength(5);
  expect(missiles.filter((m) => m.origin.x < 0)).toHaveLength(5);
  const effects = new ReportEffects();
  try {
    const threatIndex = HARROW_REPORT_SEQUENCE.findIndex(
      (phase) => phase.clip === "Threat",
    );
    const start = HARROW_REPORT_SEQUENCE.slice(0, threatIndex).reduce(
      (sum, phase) => sum + phase.duration,
      0,
    );
    effects.update("harrow", false, "attack", start + HARROW.markerLead + 0.1);
    const group = effects.root.children.find(
      (child) => child instanceof T.Group,
    )!;
    expect(group.visible).toBe(true);
    // 2026-10-26採用の立体予告（突進・爆撃専用）は別の子として末尾に加わった。
    // 上向きミサイルでは1本も出さないことを名前で確かめ、従来の並びはそのまま照合する。
    const beacons = group.getObjectByName(
      "harrow-warning-beacons",
    ) as T.InstancedMesh;
    expect(beacons).toBeInstanceOf(T.InstancedMesh);
    const flashes = group.getObjectByName("HARROW launch flashes") as T.InstancedMesh;
    // Without a loaded skeleton no beam may be drawn to an invented wrist.
    expect(flashes.count).toBe(0);
    const counts = () =>
      group.children
        .filter((child) => !(child instanceof T.Group) && child !== beacons)
        .map((child) => (child as T.InstancedMesh).count);
    expect(counts()).toEqual([10, 10, 10, 0, 0, undefined, 0, 0]);
    expect(beacons.count).toBe(0);
    expect(beacons.visible).toBe(false);
    expect(group.getObjectByName("HARROW_SPIN_PRESSURE")?.visible).toBe(false);
    effects.update("harrow", false, "idle", start + 0.1);
    expect(group.visible).toBe(false);
    expect(counts()).toEqual([0, 0, 0, 0, 0, undefined, 0, 0]);
    expect(beacons.count).toBe(0);
  } finally {
    effects.dispose();
  }
});
it("shows straight snipe shots and two bomb rows in the report sequence", () => {
  const snipe = reportHarrowMissiles(false, "snipe");
  const bomb = reportHarrowMissiles(true, "bomb");
  expect(snipe).toHaveLength(10);
  expect(snipe.every((missile) => missile.trajectory === "straight")).toBe(
    true,
  );
  expect(snipe[9].launch).toBeGreaterThan(snipe[0].launch);
  expect(new Set(bomb.map((missile) => missile.target.x))).toEqual(
    new Set([-HARROW.bombSide, HARROW.bombSide]),
  );
  const startOf = (clip: string) =>
    HARROW_REPORT_SEQUENCE.slice(
      0,
      HARROW_REPORT_SEQUENCE.findIndex((phase) => phase.clip === clip),
    ).reduce((sum, phase) => sum + phase.duration, 0);
  const effects = new ReportEffects();
  try {
    for (const [clip, age] of [
      ["Snipe", HARROW.snipeWind + 0.01],
      ["BombPass", bomb[0].launch + 0.01],
    ] as const) {
      effects.update("harrow", false, "attack", startOf(clip) + age);
      const group = effects.root.children.find(
        (child) => child instanceof T.Group,
      )!;
      expect((group.children[1] as T.InstancedMesh).count).toBeGreaterThan(0);
    }
    const lastImpact = Math.max(...bomb.map((missile) => missile.impact));
    effects.update(
      "harrow",
      false,
      "attack",
      startOf("BombPass") + lastImpact - 0.01,
    );
    const group = effects.root.children.find(
      (child) => child instanceof T.Group,
    )!;
    expect((group.children[1] as T.InstancedMesh).count).toBeGreaterThan(0);
  } finally {
    effects.dispose();
  }
});
it("repeats an individually selected HARROW attack without changing the full sequence", () => {
  expect(reportPose("harrow", "attack", 0.1, "Dash").clip).toBe("Dash");
  expect(
    reportPose("harrow", "attack", HARROW.dashDuration + 0.1, "Dash").sample,
  ).toBeCloseTo(0.1);
  expect(reportPose("harrow", "attack", 0.1, "BombPass")).toMatchObject({
    clip: "BombPass",
    height: HARROW.flightHeight / HARROW.scale,
  });
  expect(reportPose("harrow", "attack", 0.1).clip).toBe("Spin");
});
it("keeps report takeoff and bomb flyover on the authoritative root path", () => {
  const takeoff = HARROW_REPORT_SEQUENCE.find(
    (phase) => phase.clip === "Takeoff",
  )!;
  expect(
    reportPose("harrow", "attack", takeoff.duration * 0.2, "Takeoff").height,
  ).toBe(0);
  expect(
    reportPose("harrow", "attack", takeoff.duration, "Takeoff").height,
  ).toBe(0);
  expect(
    reportPose("harrow", "attack", takeoff.duration - 0.01, "Takeoff").height,
  ).toBeCloseTo(HARROW.flightHeight / HARROW.scale, 2);
  const bomb = reportHarrowMissiles(true, "bomb");
  for (const missile of bomb) {
    const pose = reportPose("harrow", "attack", missile.launch, "BombPass");
    expect(pose.z * HARROW.scale).toBeCloseTo(missile.target.z, 5);
    expect(pose.height * HARROW.scale).toBeCloseTo(HARROW.flightHeight, 5);
  }
  expect(
    reportPose("harrow", "attack", HARROW.bombWind, "BombPass").z,
  ).toBeCloseTo(0);
});

it("shows VOLLEY release at its actual wind-up time and keeps PLEAT independent", () => {
  expect(reportPose("ant", "attack", 0.4).sample).toBeCloseTo(0.225);
  expect(reportPose("ant", "attack", 0.8).sample).toBeCloseTo(0.45);
  expect(reportPose("crawler", "attack", 0.45).sample).toBeCloseTo(0.45);
});

it("previews VOLLEY with the shared three-shot spread and gravity arc", () => {
  const positions = reportVolleyPositions(0.2);
  expect(positions).toHaveLength(HOUND_VOLLEY_SPREADS.length);
  positions.forEach((position) => {
    expect(Number.isFinite(position.x)).toBe(true);
    expect(Number.isFinite(position.y)).toBe(true);
    expect(Number.isFinite(position.z)).toBe(true);
  });
  expect(positions[0].x).toBeGreaterThan(0);
  expect(positions[2].x).toBeLessThan(0);
  expect(positions[1].x).toBeCloseTo(0, 5);
  const start = reportVolleyPositions(0);
  const midpoint = reportVolleyPositions(0.275);
  const end = reportVolleyPositions(0.55);
  midpoint.forEach((position, index) => {
    expect(position.y).toBeGreaterThan((start[index].y + end[index].y) / 2);
  });
  const sample = (age: number) => reportVolleyPositions(age)[1].y;
  const step = 0.05;
  expect(sample(0.2) - 2 * sample(0.25) + sample(0.3)).toBeCloseTo(
    -HOUND_VOLLEY_GRAVITY * step * step,
    8,
  );
});

it("moves PLEAT through the shared strike distance", () => {
  expect(reportPose("crawler", "attack", 0.45).z).toBeCloseTo(0, 5);
  expect(reportPose("crawler", "attack", 0.6).z).toBeCloseTo(
    -PLEAT_STRIKE.travel / 2,
    5,
  );
  expect(reportPose("crawler", "attack", 0.75).z).toBeCloseTo(
    -PLEAT_STRIKE.travel,
    5,
  );
  expect(reportPose("crawler", "idle", 0.75).z).toBeCloseTo(0, 5);
});
it("keeps the LEAPER ground/air cycle bounded and stops at a grounded idle pose", () => {
  expect(reportPose("spider", "move", 0.4)).toMatchObject({
    height: 0,
    sample: 0.4,
  });
  expect(reportPose("spider", "move", 0.825).height).toBeCloseTo(0.65);
  expect(reportPose("spider", "move", 1.4)).toMatchObject({
    height: 0,
    sample: 1.4,
  });
  expect(reportPose("spider", "move", 2)).toMatchObject({
    height: 0,
    sample: 0,
  });
  expect(reportPose("spider", "idle", 0)).toMatchObject({
    clip: "Idle",
    height: 0,
    sample: 0,
  });
});
it("builds independent foundry snapshots and resets movement for attack/idle", () => {
  const move = reportWorm("move", 2),
    before = JSON.stringify(move);
  const attack = reportWorm("attack", 0.6);
  expect(move.z).toBeCloseTo(-12.6);
  expect(move.segments![0].z - move.z).toBeCloseTo(4.8);
  expect(attack.z).toBe(0);
  expect(attack.segments).toHaveLength(14);
  expect(attack.pulseAim).toBeDefined();
  expect(reportWorm("idle", 0).pulseAim).toBeUndefined();
  attack.segments![0].x = 100;
  expect(JSON.stringify(move)).toBe(before);
});

it("previews CATENA head-to-tail jump, landing and eight laser mouths", () => {
  const mouths = new Set<number>();
  for (let frame = 0; frame < 150; frame++) {
    const laser = reportWorm("attack", frame / 60);
    [laser, ...laser.segments!].forEach((node, part) => {
      if (node.pulseAim) mouths.add(part);
    });
  }
  const combatMouths = Array.from(
    { length: WORM_UNIT_COUNT },
    (_, part) => part,
  ).filter((part) => foundryOptic(part, WORM_BODY_COUNT) !== undefined);
  expect([...mouths]).toEqual(combatMouths);
  const effects = new ReportEffects();
  try {
    const head = effects.root.getObjectByName("CATENA_OPTIC_0") as T.Mesh;
    effects.update("boss", true, "attack", 0.2);
    expect(head.visible).toBe(false);
    effects.update("boss", true, "attack", 0.6);
    expect(head.visible).toBe(true);
    expect(head.scale.x).toBe(2);
    expect((head.material as T.MeshBasicMaterial).color.getHex()).toBe(
      0xff4054,
    );
    effects.update("boss", true, "attack", 0.9);
    expect(head.scale.x).toBe(0.055);
    expect((head.material as T.MeshBasicMaterial).color.getHex()).toBe(
      0xcaffff,
    );
  } finally {
    effects.dispose();
  }
  const flight = reportWorm("attack", 9.85);
  expect(flight.omega).toBeDefined();
  expect(flight.y).toBeGreaterThan(flight.segments!.at(-1)!.y);
  expect([flight, ...flight.segments!].some((n) => n.pulseAim)).toBe(false);
  const landed = reportWorm("attack", 11.5);
  expect(landed.omega).toBeUndefined();
  expect([landed, ...landed.segments!].every((n) => n.y === 0)).toBe(true);
  expect(reportWorm("attack", 25.85).y).toBeCloseTo(flight.y);
  expect(reportWorm("idle", 9.85).omega).toBeUndefined();
});

it("shows CATENA landing marks only during the warned jump and clears on exit", () => {
  const effects = new ReportEffects();
  try {
    const marks = effects.root.getObjectByName(
      "CATENA_LANDING_WARNING",
    ) as T.InstancedMesh;
    effects.update("boss", true, "attack", 8.2);
    expect(marks.count).toBe(0);
    effects.update("boss", true, "attack", 9);
    expect(marks.visible).toBe(true);
    expect(marks.count).toBe(15);
    effects.update("boss", true, "attack", 11.5);
    expect(marks.visible).toBe(false);
    expect(marks.count).toBe(0);
    effects.update("boss", true, "attack", 9);
    effects.update("boss", true, "idle", 9);
    expect(marks.visible).toBe(false);
  } finally {
    effects.dispose();
  }
});

