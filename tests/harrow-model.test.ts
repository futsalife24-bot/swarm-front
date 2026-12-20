import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import {
  HARROW,
  harrowDiveClawCircles,
  harrowMissileOrigins,
} from "../src/shared/harrow";
import {
  HARROW_FLIGHT_CYCLE,
  harrowSpinRotation,
} from "../src/shared/harrow-motion";
import {
  HARROW_REPORT_DIRECTION,
  HARROW_POSE_FRAMES,
  harrowMotionFrame,
  harrowProfileDistance,
  projectedBoxDistance,
} from "../src/client/harrow-report-camera";
import { HARROW_REPORT_PROFILE } from "../src/client/harrow-report-camera-profile";
import { HarrowEffects } from "../src/client/harrow-effects";
import {
  prepareHarrowModel,
  harrowWalkTime,
  harrowLandingSample,
} from "../src/client/harrow-motion-polish";
import { HARROW_REPORT_SEQUENCE } from "../src/client/enemy-report-motion";

async function model(adapt = true) {
  const bytes = readFileSync("public/assets/enemies/harrow_motion_v18.glb");
  // CPU geometry/animation checks only: Node has no image decoder. Actual
  // texture decoding and rendering are verified separately in the browser.
  const loader = new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .register(() => ({
      name: "HEADLESS_GEOMETRY_ONLY",
      loadTexture: async () => new T.Texture(),
    }));
  const asset = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  if (adapt) prepareHarrowModel(asset.scene, asset.animations);
  return asset;
}

function play(asset: Awaited<ReturnType<typeof model>>, name: string) {
  const mixer = new T.AnimationMixer(asset.scene);
  const clip = asset.animations.find((c) => c.name === name)!;
  const action = mixer.clipAction(clip).setLoop(T.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  return (time: number) => {
    mixer.setTime(time);
    asset.scene.updateMatrixWorld(true);
  };
}

it("四肢を一周期に一回ずつ運び、実移動中に接地した爪が滑らない", async () => {
  const asset = await model();
  const sample = play(asset, "Locomotion");
  const mesh = asset.scene.getObjectByName(
    "HARROW｜外殻と四肢",
  ) as T.SkinnedMesh;
  const { position, skinIndex } = mesh.geometry.attributes;
  const p = new T.Vector3();
  const distance = 0.12 * 18.75 * HARROW.scale;
  expect(harrowWalkTime(distance)).toBeCloseTo(1.2, 6);
  for (const [bone, start, end, lift] of [
    ["tripo0_Left_Limb_3", 0, 0.65, 2.17],
    ["tripo0_Right_Limb_3", 0.6, 1.2, 2.12],
    ["tripo1_Left_Limb_5", 0.7, 1.18, 1.46],
    ["tripo1_Right_Limb_5", 0, 0.55, 1.49],
  ] as const) {
    const ids = [];
    for (let i = 0; i < position.count; i++)
      if (mesh.skeleton.bones[skinIndex.getX(i)].name === bone) ids.push(i);
    expect(ids.length).toBeGreaterThan(200);
    let peak = 0,
      lifts = 0,
      raised = false,
      vertex: number | undefined,
      anchor: T.Vector3 | undefined;
    for (let i = 0; i <= 72; i++) {
      const travel = (distance * i) / 72;
      const t = harrowWalkTime(travel);
      sample(t);
      let low = Infinity,
        lowest = 0,
        contacts = 0;
      for (const j of ids) {
        mesh
          .getVertexPosition(j, p)
          .applyMatrix4(mesh.matrixWorld)
          .multiplyScalar(HARROW.scale);
        if (p.y < low) {
          low = p.y;
          lowest = j;
        }
        if (p.y < 0.16) contacts++;
      }
      expect(low).toBeGreaterThanOrEqual(0);
      if (!raised && low > 1) lifts++;
      raised = low > 1;
      peak = Math.max(low, peak);
      if (t < start || t > end) continue;
      expect(low).toBeLessThan(0.11);
      expect(contacts).toBeGreaterThan(5);
      vertex ??= lowest;
      mesh
        .getVertexPosition(vertex, p)
        .applyMatrix4(mesh.matrixWorld)
        .multiplyScalar(HARROW.scale);
      p.z -= travel;
      anchor ??= p.clone();
      expect(p.distanceTo(anchor)).toBeLessThan(0.01);
    }
    expect(lifts).toBe(1);
    expect(peak).toBeCloseTo(lift, 1);
  }
});

it("Flightの原版トラックを保ち、両翼が胴の反対側に分かれ、翼端が遅れて動く", async () => {
  const asset = await model(false);
  const digest = () =>
    createHash("sha256")
      .update(
        JSON.stringify(
          asset.animations.map((c) =>
            c.tracks
              .filter((t) => !t.name.startsWith("."))
              .map((t) => [t.name, t.times, t.values]),
          ),
        ),
      )
      .digest("hex");
  const original = digest();
  prepareHarrowModel(asset.scene, asset.animations);
  expect(digest()).toBe(original);
  const sample = play(asset, "Flight");
  const wings: T.SkinnedMesh[] = [];
  asset.scene.traverse((m) => {
    if (m instanceof T.SkinnedMesh && /^[左右]｜/.test(m.name)) wings.push(m);
  });
  expect(wings.filter((m) => m.name.startsWith("左｜翼膜"))).toHaveLength(4);
  expect(wings.filter((m) => m.name.startsWith("右｜鋼刃"))).toHaveLength(
    13 * 3,
  );
  const tips = [
    ["L", "左｜翼膜_03", 1199],
    ["R", "右｜鋼刃_04_2", 60],
  ].map(([side, name, index]) => ({
    upper: asset.scene.getObjectByName("Wing_Upper" + side)!,
    mesh: asset.scene.getObjectByName(String(name)) as T.SkinnedMesh,
    index: Number(index),
    base: [] as number[],
    tip: [] as number[],
    bounds: new T.Box3(),
  }));
  const root = asset.scene.getObjectByName("tripoRoot")!;
  const v = new T.Vector3(),
    inverse = new T.Matrix4();
  let minimum = Infinity;
  for (let frame = 0; frame <= 2016; frame++) {
    sample(frame / 120);
    const a = asset.scene
      .getObjectByName("Wing_BaseL")!
      .getWorldPosition(new T.Vector3());
    const b = asset.scene
      .getObjectByName("Wing_BaseR")!
      .getWorldPosition(new T.Vector3());
    const mid = a.clone().lerp(b, 0.5),
      axis = b.sub(a).normalize();
    inverse.copy(root.matrixWorld).invert();
    for (const mesh of wings) {
      const sign = mesh.name.startsWith("左") ? -1 : 1;
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
        minimum = Math.min(minimum, v.sub(mid).dot(axis) * sign);
      }
    }
    for (const t of tips) {
      t.mesh.getVertexPosition(t.index, v).applyMatrix4(t.mesh.matrixWorld);
      t.bounds.expandByPoint(v);
      t.tip.push(v.applyMatrix4(inverse).y);
      t.base.push(t.upper.getWorldPosition(v).applyMatrix4(inverse).y);
    }
  }
  expect(minimum).toBeGreaterThan(0.2);
  // Compare peaks in the second uninterrupted beat, removing the torso's bank.
  const peak = (ys: number[]) => ys.indexOf(Math.max(...ys.slice(155, 265)));
  for (const t of tips) {
    const lag = (peak(t.tip) - peak(t.base)) / 120;
    expect(lag).toBeGreaterThan(0.19);
    expect(lag).toBeLessThan(0.26);
    expect(t.bounds.getSize(v).y).toBeGreaterThan(14);
    expect(t.tip[2016]).toBeCloseTo(t.tip[0], 5);
  }
}, 60000);

it("matches the shipped HARROW asset and frames both complete motion clips", async () => {
  const bytes = readFileSync("public/assets/enemies/harrow_motion_v18.glb");
  expect(createHash("sha256").update(bytes).digest("hex")).toBe(
    HARROW_REPORT_PROFILE.source.sha256,
  );
  expect(HARROW_REPORT_PROFILE.source.rotationY).toBe(Math.PI / 2);
  expect(
    createHash("sha256")
      .update(readFileSync("src/client/harrow-motion-polish.ts"))
      .digest("hex"),
  ).toBe(HARROW_REPORT_PROFILE.source.adapterSha256);
  expect(HARROW_REPORT_PROFILE.source.samplesPerClip).toBe(13);
  expect(HARROW_REPORT_PROFILE.source.spinWind).toBe(HARROW.spinWind);
  expect(HARROW_REPORT_PROFILE.source.spinTurn).toBe(HARROW.spinTurn);
  const asset = await model();
  asset.scene.rotation.y = HARROW_REPORT_PROFILE.source.rotationY;
  asset.scene.updateMatrixWorld(true);
  const meshes: T.SkinnedMesh[] = [];
  asset.scene.traverse((object) => {
    if (object instanceof T.SkinnedMesh) meshes.push(object);
  });
  for (const [clipName, frame] of [
    ["Idle", HARROW_POSE_FRAMES.idle],
    ["Locomotion", HARROW_POSE_FRAMES.move],
  ] as const) {
    const projections = [
      [949, 240],
      [327, 206],
    ].map(([width, height]) => {
      const center = frame.bounds.getCenter(new T.Vector3());
      const halfSize = frame.bounds
        .getSize(new T.Vector3())
        .multiplyScalar(0.5);
      const aspect = width / height;
      const boxDistance = projectedBoxDistance(
        halfSize,
        HARROW_REPORT_DIRECTION,
        38,
        aspect,
      );
      const distance = harrowProfileDistance(frame, 38, aspect);
      expect(boxDistance).toBeGreaterThan(36);
      expect(boxDistance).toBeLessThan(40);
      expect(distance).toBeGreaterThan(30);
      expect(distance).toBeLessThan(34);
      const camera = new T.PerspectiveCamera(38, aspect, 0.01, 500);
      camera.position
        .copy(HARROW_REPORT_DIRECTION)
        .multiplyScalar(distance)
        .add(center);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      return new T.Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
    });
    const mixer = new T.AnimationMixer(asset.scene);
    const clip = asset.animations.find((c) => c.name === clipName)!;
    mixer.clipAction(clip).play();
    const point = new T.Vector3(),
      projected = new T.Vector3();
    // Check phases between the sampled poses as well as the sampled phases.
    let maxProjected = 0;
    for (let phase = 0; phase < 24; phase++) {
      mixer.setTime((clip.duration * phase) / 24);
      asset.scene.updateMatrixWorld(true);
      for (const mesh of meshes) {
        const count = mesh.geometry.getAttribute("position").count;
        for (let i = 0; i < count; i++) {
          mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
          // Both viewports see the same deformed vertex.
          for (const projection of projections) {
            projected.copy(point).applyMatrix4(projection);
            maxProjected = Math.max(
              maxProjected,
              Math.abs(projected.x),
              Math.abs(projected.y),
            );
          }
        }
      }
    }
    expect(maxProjected).toBeLessThan(1);
    mixer.stopAllAction();
    mixer.uncacheRoot(asset.scene);
  }
});

it("tracks every report clip's actual intermediate skinned poses", async () => {
  const asset = await model();
  asset.scene.rotation.y = HARROW_REPORT_PROFILE.source.rotationY;
  asset.scene.updateMatrixWorld(true);
  const meshes: T.SkinnedMesh[] = [];
  asset.scene.traverse((object) => {
    if (object instanceof T.SkinnedMesh) meshes.push(object);
  });
  const mixer = new T.AnimationMixer(asset.scene);
  const world = new T.Vector3();
  const projected = new T.Vector3();
  const yAxis = new T.Vector3(0, 1, 0);
  let minimum = { occupied: Infinity, clip: "", phase: -1, aspect: 0 };
  const clips = new Set([
    "Idle",
    "Locomotion",
    "Lunge",
    ...HARROW_REPORT_SEQUENCE.map((phase) => phase.clip),
  ]);
  expect(Object.keys(HARROW_REPORT_PROFILE.motion).sort()).toEqual(
    [...clips].sort(),
  );
  for (const clipName of clips) {
    const clip = asset.animations.find((item) => item.name === clipName)!;
    expect(clip, clipName).toBeDefined();
    const steps =
      clipName === "Spin"
        ? HARROW_REPORT_PROFILE.source.spinSamples - 1
        : clipName === "Flight"
          ? HARROW_REPORT_PROFILE.source.flightSamples - 1
          : HARROW_REPORT_PROFILE.source.motionSamples - 1;
    mixer.stopAllAction();
    const action = mixer.clipAction(clip).reset();
    if (!["Idle", "Locomotion", "Flight"].includes(clipName)) {
      action.setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    action.play();
    for (let phase = 0; phase < steps; phase++) {
      const sample = (clip.duration * (phase + 0.5)) / steps;
      mixer.setTime(sample);
      asset.scene.updateMatrixWorld(true);
      const views = [
        [949, 240],
        [327, 206],
        [303, 212],
        [231, 182],
      ].map(([width, height]) => {
        const { center, distance } = harrowMotionFrame(
          clipName,
          sample,
          38,
          width / height,
        );
        const camera = new T.PerspectiveCamera(38, width / height, 0.01, 500);
        camera.position
          .copy(HARROW_REPORT_DIRECTION)
          .multiplyScalar(distance)
          .add(center);
        camera.lookAt(center);
        camera.updateMatrixWorld();
        return {
          camera,
          minX: Infinity,
          maxX: -Infinity,
          minY: Infinity,
          maxY: -Infinity,
        };
      });
      for (const mesh of meshes) {
        const count = mesh.geometry.getAttribute("position").count;
        for (let i = 0; i < count; i++) {
          mesh.getVertexPosition(i, world).applyMatrix4(mesh.matrixWorld);
          if (clipName === "Spin")
            world.applyAxisAngle(yAxis, harrowSpinRotation(sample));
          for (const view of views) {
            projected.copy(world).project(view.camera);
            view.minX = Math.min(view.minX, projected.x);
            view.maxX = Math.max(view.maxX, projected.x);
            view.minY = Math.min(view.minY, projected.y);
            view.maxY = Math.max(view.maxY, projected.y);
          }
        }
      }
      for (const view of views) {
        const max = Math.max(
          Math.abs(view.minX),
          Math.abs(view.maxX),
          Math.abs(view.minY),
          Math.abs(view.maxY),
        );
        const occupied = Math.max(
          (view.maxX - view.minX) / 2,
          (view.maxY - view.minY) / 2,
        );
        if (occupied < minimum.occupied)
          minimum = {
            occupied,
            clip: clipName,
            phase,
            aspect: view.camera.aspect,
          };
        expect(
          max,
          `${clipName} ${phase}/${steps} aspect ${view.camera.aspect}`,
        ).toBeLessThan(1);
        expect(
          occupied,
          `${clipName} ${phase}/${steps} aspect ${view.camera.aspect}`,
        ).toBeGreaterThan(0.4);
      }
    }
  }
  expect(minimum.occupied, JSON.stringify(minimum)).toBeGreaterThan(0.5);
  const spinStart = harrowMotionFrame("Spin", 0, 38, 949 / 240);
  const idleStart = harrowMotionFrame("Idle", 0, 38, 949 / 240);
  expect(spinStart.distance).toBeLessThan(idleStart.distance * 1.25);
  expect(harrowMotionFrame("Spin", -1, 38, 949 / 240).distance).toBeCloseTo(
    spinStart.distance,
  );
  expect(
    harrowMotionFrame(
      "Idle",
      HARROW_REPORT_PROFILE.motion.Idle.duration,
      38,
      949 / 240,
    ).distance,
  ).toBeCloseTo(idleStart.distance);
  mixer.stopAllAction();
  mixer.uncacheRoot(asset.scene);
}, 120_000);

it("the shipped HARROW clips finish at their authoritative attack transitions", async () => {
  const asset = await model();
  const durations = {
    Threat: HARROW.threatDuration,
    AirThreat: HARROW.threatDuration,
    Spin: HARROW.spinDuration,
    Takeoff: HARROW.takeoffDuration,
    Flight: HARROW_FLIGHT_CYCLE,
    Locomotion: 1.2,
    Idle: 3,
    Lunge: 1.8,
    Glide: HARROW.glideDuration,
    Dive: HARROW.diveDuration,
    StaggerFall: HARROW.staggerFallDuration,
    Land: HARROW.landDuration,
    Dash: HARROW.dashDuration,
    Snipe: HARROW.snipeDuration,
    BombPass: HARROW.bombDuration,
    TakeoffB: HARROW.takeoffDuration,
    TakeoffC: HARROW.takeoffDuration,
    TakeoffD: HARROW.takeoffDuration,
  };
  for (const [name, duration] of Object.entries(durations))
    expect(
      asset.animations.find((clip) => clip.name === name)?.duration,
    ).toBeCloseTo(duration, 5);
});

it("離陸・飛行・歩行と復帰の境界で全108骨が連続する", async () => {
  const asset = await model();
  const bones: T.Bone[] = [];
  asset.scene.traverse((o) => {
    if (o instanceof T.Bone) bones.push(o);
  });
  expect(bones).toHaveLength(108);
  const mixer = new T.AnimationMixer(asset.scene);
  function pose(name: string, end = false) {
    mixer.stopAllAction();
    const clip = asset.animations.find((c) => c.name === name)!;
    const action = mixer.clipAction(clip).reset().setLoop(T.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    mixer.setTime(end ? clip.duration : 0);
    asset.scene.updateMatrixWorld(true);
    return bones.flatMap((b) => b.matrixWorld.elements);
  }
  const idle = pose("Idle"),
    flight = pose("Flight");
  for (const name of [
    "Locomotion",
    "Idle",
    "Land",
    "StaggerFall",
    "Spin",
    "Takeoff",
    "TakeoffB",
    "TakeoffC",
    "TakeoffD",
    "Flight",
    "Glide",
    "AirThreat",
    "BombPass",
  ]) {
    for (const end of [false, true]) {
      const air = name.startsWith("Takeoff")
        ? end
        : ["Land", "StaggerFall"].includes(name)
          ? !end
          : ["Flight", "Glide", "AirThreat", "BombPass"].includes(name);
      const reference = air ? flight : idle;
      const difference = Math.max(
        ...pose(name, end).map((x, i) => Math.abs(x - reference[i])),
      );
      expect(difference, name + " " + end).toBeLessThan(0.00002);
    }
  }
});

it("地上回転は戦闘の向きと合わせて一周し、両翼が攻撃中に伸びる", async () => {
  const asset = await model(),
    sample = play(asset, "Spin"),
    v = new T.Vector3();
  const wings: T.SkinnedMesh[] = [];
  asset.scene.traverse((o) => {
    if (o instanceof T.SkinnedMesh && /^[左右]｜/.test(o.name)) wings.push(o);
  });
  let previous = 0,
    turn = 0;
  for (let i = 0; i <= 60; i++) {
    const t = i / 20;
    sample(t);
    const direction = asset.scene
      .getObjectByName("tripoSpine_3")!
      .getWorldPosition(v)
      .sub(
        asset.scene
          .getObjectByName("tripoSpine_0")!
          .getWorldPosition(new T.Vector3()),
      )
      .applyAxisAngle(new T.Vector3(0, 1, 0), harrowSpinRotation(t));
    const angle = Math.atan2(-direction.x, -direction.z);
    turn += Math.atan2(Math.sin(angle - previous), Math.cos(angle - previous));
    previous = angle;
    if (t < HARROW.spinWind || t > HARROW.spinWind + HARROW.spinTurn) continue;
    const radii = [0, 0];
    for (const m of wings) {
      const side = m.name.startsWith("左") ? 0 : 1;
      for (let j = 0; j < m.geometry.attributes.position.count; j++) {
        m.getVertexPosition(j, v).applyMatrix4(m.matrixWorld);
        radii[side] = Math.max(
          radii[side],
          Math.hypot(v.x, v.z) * HARROW.scale,
        );
      }
    }
    expect(Math.min(...radii)).toBeGreaterThan(HARROW.spinTriggerRadius);
    expect(Math.abs(turn - harrowSpinRotation(t))).toBeLessThan(0.25);
  }
  expect(turn).toBeCloseTo(2 * Math.PI, 1);
});

it("急降下の接地直前と衝撃時に左右の前爪が実際の予兆・ダメージ円に入る", async () => {
  const asset = await model();
  const sample = play(asset, "Dive");
  // Heading PI has zero instance rotation. Measure the deformed surface,
  // not a bone pivot or the bounding box of the undeformed mesh.
  const circles = harrowDiveClawCircles({ x: 0, y: 0, z: 0 }, Math.PI);
  const gap = (p: T.Vector3) =>
    Math.min(
      ...circles.map((c) => Math.hypot(p.x - c.x, p.z - c.z) - c.radius),
    );
  for (const t of [0.85, HARROW.diveDuration - 1 / 60, HARROW.diveDuration]) {
    sample(t);
    const u = t / HARROW.diveDuration;
    const height = HARROW.flightHeight * (1 - u * u * (3 - 2 * u));
    const vertices: T.Vector3[] = [];
    asset.scene.traverse((mesh) => {
      if (!(mesh instanceof T.SkinnedMesh)) return;
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        const p = mesh
          .getVertexPosition(i, new T.Vector3())
          .applyMatrix4(mesh.matrixWorld)
          .multiplyScalar(HARROW.scale);
        p.y += height;
        vertices.push(p);
      }
    });
    const lowest = vertices.reduce((a, b) => (a.y < b.y ? a : b));
    expect(lowest.y).toBeGreaterThanOrEqual(0);
    expect(lowest.y).toBeLessThan(t === HARROW.diveDuration ? 0.003 : 0.12);
    expect(gap(lowest)).toBeLessThan(0);
    const contacts = vertices.filter((p) => p.y <= lowest.y + 0.25);
    for (const side of [-1, 1]) {
      const gaps = contacts.filter((p) => side * p.x > 0).map(gap);
      expect(Math.min(...gaps), `t=${t}, side=${side}`).toBeLessThan(-0.4);
    }
  }
});

it("急降下と落下はワールドの移動を足して接地し、着地後に浮き上がらない", async () => {
  for (const name of ["Dive", "StaggerFall", "Land"]) {
    const asset = await model(),
      sample = play(asset, name);
    const duration = asset.animations.find((c) => c.name === name)!.duration;
    const parts: T.SkinnedMesh[] = [];
    asset.scene.traverse((o) => {
      if (o instanceof T.SkinnedMesh) parts.push(o);
    });
    const v = new T.Vector3();
    for (let frame = 0; frame <= 60; frame++) {
      const u = frame / 60;
      sample(
        name === "Land"
          ? harrowLandingSample(u * duration, duration, true)
          : u * duration,
      );
      let low = Infinity;
      for (const m of parts)
        for (let i = 0; i < m.geometry.attributes.position.count; i++) {
          m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
          low = Math.min(low, v.y);
        }
      const height =
        low * HARROW.scale + HARROW.flightHeight * (1 - u * u * (3 - 2 * u));
      expect(height, name + " " + frame).toBeGreaterThanOrEqual(0);
      if (frame === 60) expect(height).toBeLessThan(0.003);
    }
  }
}, 30000);

it.each([false, true])(
  "地上・空中で10発すべての表示開始点が実弾と一致する（空中 %s）",
  (airborne) => {
    const effects = new HarrowEffects();
    try {
      for (const yaw of [0, 0.73]) {
        const source = {
          x: 12,
          y: airborne ? HARROW.flightHeight : 0,
          z: -9,
          harrowAirborne: airborne,
        };
        const origins = harrowMissileOrigins(source, yaw);
        const missiles = origins.map((origin, i) => ({
          id: i + 1,
          owner: 1,
          origin,
          launch: HARROW.threatWind,
          impact: HARROW.threatWind + HARROW.missileFlight,
          target: { x: 0, y: 0, z: 0 },
          damage: 36,
          radius: HARROW.missileRadius,
        }));
        const bodies = effects.root.children[1] as T.InstancedMesh;
        effects.update({
          time: HARROW.threatWind - 0.001,
          harrowMissiles: missiles,
        });
        expect(bodies.count).toBe(0);
        effects.update({ time: HARROW.threatWind, harrowMissiles: missiles });
        expect(bodies.count).toBe(10);
        const matrix = new T.Matrix4();
        for (const [i, origin] of origins.entries()) {
          bodies.getMatrixAt(i, matrix);
          expect(
            new T.Vector3()
              .setFromMatrixPosition(matrix)
              .distanceTo(new T.Vector3(origin.x, origin.y, origin.z)),
          ).toBeLessThan(0.0001);
        }
      }
    } finally {
      effects.dispose();
    }
  },
);
