// The original v6 launcher inspection is preserved at scripts/check-harrow-v6-launchers.mjs.
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { build } from "esbuild";

const source = "public/assets/enemies/harrow_motion_v18.glb";
const bytes = readFileSync(source);
const loader = new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .register(() => ({
    name: "HEADLESS_GEOMETRY_ONLY",
    loadTexture: async () => new T.Texture(),
  }));
const { scene, animations } = await loader.parseAsync(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  "",
);
// v18 has no rigid Launcher meshes. Measure the wing clearance separately from
// the exact simulation-to-renderer launch positions; never move a live shot.
mkdirSync("dist-validation/harrow", { recursive: true });
const file = "dist-validation/harrow/launcher-check.mjs";
await build({
  stdin: {
    contents: [
      'export * from "./src/client/harrow-motion-polish.ts";',
      'export * from "./src/client/harrow-effects.ts";',
      'export * from "./src/client/enemy-report-motion.ts";',
      'export * from "./src/shared/harrow.ts";',
    ].join("\n"),
    resolveDir: process.cwd(),
  },
  outfile: file,
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
});
const {
  prepareHarrowModel,
  HarrowEffects,
  reportHarrowMissiles,
  HARROW,
  harrowMissileOrigins,
  harrowBombOrigins,
  harrowSnipeOrigins,
} = await import(pathToFileURL(path.resolve(file)).href);
prepareHarrowModel(scene, animations);
const wings = [];
scene.traverse((m) => {
  if (m.isSkinnedMesh && /^[左右]｜/.test(m.name)) wings.push(m);
});
assert.equal(wings.length, 50);
const mixer = new T.AnimationMixer(scene),
  effects = new HarrowEffects();
const bodies = effects.root.children[1],
  matrix = new T.Matrix4(),
  v = new T.Vector3();
const report = {};
for (const [name, air, variant] of [
  ["Threat", false, "arc"],
  ["AirThreat", true, "arc"],
  ["Snipe", false, "snipe"],
  ["BombPass", true, "bomb"],
]) {
  mixer.stopAllAction();
  const clip = animations.find((c) => c.name === name);
  mixer.clipAction(clip).play();
  const shots = reportHarrowMissiles(air, variant);
  assert.equal(shots.length, 10);
  const rows = shots.map((shot, i) => {
    const row = Math.floor(i / 2),
      bomb = variant === "bomb";
    const actor = {
      x: 0,
      y: air ? HARROW.flightHeight : 0,
      z: bomb ? -(8 + row * HARROW.bombSpacing) : 0,
      harrowAirborne: air,
    };
    const expected = bomb
      ? harrowBombOrigins(actor, Math.PI)[row + (i % 2) * 5]
      : variant === "snipe"
        ? harrowSnipeOrigins(actor, Math.PI)[i]
        : harrowMissileOrigins(actor, Math.PI)[i];
    const time = bomb
      ? HARROW.bombWind - (actor.z / 40) * HARROW.bombTravel
      : variant === "snipe"
        ? HARROW.snipeWind + i * HARROW.snipeInterval
        : HARROW.threatWind;
    assert.ok(Math.abs(shot.launch - time) < 1e-6 && time <= clip.duration);
    effects.update({ time: shot.launch - 0.001, harrowMissiles: [shot] });
    assert.equal(bodies.count, 0);
    effects.update({ time: shot.launch, harrowMissiles: [shot] });
    assert.equal(bodies.count, 1);
    bodies.getMatrixAt(0, matrix);
    const p = new T.Vector3().setFromMatrixPosition(matrix);
    const error = p.distanceTo(
      new T.Vector3(expected.x, expected.y, expected.z),
    );
    assert.ok(error < 0.0001, name + " origin " + i);
    mixer.setTime(time);
    scene.updateMatrixWorld(true);
    let nearest = Infinity;
    p.sub(new T.Vector3(actor.x, actor.y, actor.z));
    for (const mesh of wings)
      for (let j = 0; j < mesh.geometry.attributes.position.count; j++) {
        mesh
          .getVertexPosition(j, v)
          .applyMatrix4(mesh.matrixWorld)
          .multiplyScalar(HARROW.scale);
        nearest = Math.min(nearest, p.distanceTo(v));
      }
    const maxGap = {
      Threat: 12.41,
      AirThreat: 12.04,
      Snipe: 3.53,
      BombPass: 11.15,
    };
    assert.ok(nearest < maxGap[name], name + " wing clearance " + i);
    // Isolate the release frame in a one-row palette, then compare both ends
    // of the drawn flash to independently evaluated world-space joints/shots.
    const skeleton = wings[0].skeleton;
    skeleton.update();
    const batch = {
      asset: {
        meshes: wings,
        bones: skeleton.bones.length,
        atlas: { image: { data: skeleton.boneMatrices } },
      },
      poseB: new T.InstancedBufferAttribute(new Float32Array(3), 3),
      matrixAt(_, m) {
        m.makeScale(HARROW.scale, HARROW.scale, HARROW.scale).setPosition(
          actor.x,
          actor.y,
          actor.z,
        );
      },
    };
    effects.update({ time: shot.launch, harrowMissiles: [shot] }, batch);
    const flashes = effects.root.getObjectByName("HARROW launch flashes");
    assert.equal(flashes.count, 1);
    flashes.getMatrixAt(0, matrix);
    const from = new T.Vector3(0, -0.5, 0).applyMatrix4(matrix);
    const to = new T.Vector3(0, 0.5, 0).applyMatrix4(matrix);
    const wrists = ["Wing_WristL", "Wing_WristR"].map((n) =>
      scene
        .getObjectByName(n)
        .getWorldPosition(new T.Vector3())
        .multiplyScalar(HARROW.scale)
        .add(new T.Vector3(actor.x, actor.y, actor.z)),
    );
    assert.ok(Math.min(...wrists.map((w) => from.distanceTo(w))) < 0.0001);
    assert.ok(
      to.distanceTo(new T.Vector3(expected.x, expected.y, expected.z)) < 0.0001,
    );
    effects.update(
      { time: shot.launch + 0.121, harrowMissiles: [shot] },
      batch,
    );
    assert.equal(flashes.count, 0);
    return { time, origin: expected, error, nearestWingVertex: nearest };
  });
  report[name] = rows;
  console.log(
    name,
    "max launch error",
    Math.max(...rows.map((r) => r.error)),
    "nearest wing vertex range",
    Math.min(...rows.map((r) => r.nearestWingVertex)),
    Math.max(...rows.map((r) => r.nearestWingVertex)),
  );
}
effects.dispose();
writeFileSync(
  "dist-validation/harrow/v18-launchers.json",
  JSON.stringify(report, null, 2),
);
