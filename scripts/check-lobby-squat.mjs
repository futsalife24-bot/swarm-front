// node scripts/check-lobby-squat.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  flowingSquatClip,
  startSoldierAction,
} from "../src/client/lobby/squat.js";

globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
globalThis.ProgressEvent = class {};
const bytes = gunzipSync(
  readFileSync(
    new URL("../public/assets/lobby/m1-v20b.glb.bin", import.meta.url),
  ),
);
const { scene, animations } = await new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  "",
);
const mixer = new T.AnimationMixer(scene);
const find = (name) => animations.find((c) => c.name === "Lobby_" + name);
const original = find("Squat");
const squat = flowingSquatClip(original);
assert.equal(squat.duration, original.duration);
const position = (n) =>
  scene.getObjectByName(n).getWorldPosition(new T.Vector3());
const sides = ["L", "R"];
const mesh = scene.getObjectByName("meshes0");
const skin = mesh.geometry.attributes.skinIndex;
const ids = Array.from({ length: skin.count }, (_, i) => i);
const bone = (i) => mesh.skeleton.bones[skin.getX(i)].name;
const vertex = (i) =>
  mesh.localToWorld(mesh.getVertexPosition(i, new T.Vector3()));
const gloves = sides.map((s) =>
  ids.filter(
    (i) =>
      /^(Hand|Middle|Index|Ring|Little|Thumb)/.test(bone(i)) &&
      bone(i).endsWith("_" + s),
  ),
);
const boots = sides.map((s) => ids.filter((i) => bone(i) === "Foot_" + s));
const triangles = sides.map((s) => {
  const idx = mesh.geometry.index.array,
    faces = [];
  for (let i = 0; i < idx.length; i += 3) {
    const face = [idx[i], idx[i + 1], idx[i + 2]];
    if (face.every((j) => bone(j).endsWith("Leg_" + s))) faces.push(face);
  }
  return faces;
});

// 正面(-Z)から各手袋頂点を通るレイを飛ばす。負値は脚の表面より奥。
function clearance(side) {
  const hand = gloves[side].map(vertex);
  const cache = new Map();
  function point(i) {
    if (!cache.has(i)) cache.set(i, vertex(i));
    return cache.get(i);
  }
  const ray = new T.Ray(new T.Vector3(), new T.Vector3(0, 0, 1)),
    hit = new T.Vector3();
  let gap = Infinity;
  for (const face of triangles[side]) {
    const [a, b, c] = face.map(point);
    const minY = Math.min(a.y, b.y, c.y),
      maxY = Math.max(a.y, b.y, c.y);
    for (const h of hand) {
      if (h.y < minY || h.y > maxY) continue;
      ray.origin.set(h.x, h.y, -1);
      if (ray.intersectTriangle(a, b, c, false, hit))
        gap = Math.min(gap, hit.z - h.z);
    }
  }
  return gap;
}

function inspect(clip) {
  const idle = mixer.clipAction(find("IdleHandHipR"));
  startSoldierAction(mixer, null, idle);
  mixer.update(idle.getClip().duration - 0.005);
  const action = mixer.clipAction(clip);
  startSoldierAction(mixer, clip === original ? null : idle, action);
  const onset = [];
  let previousHead,
    previousVelocity,
    peakHeadAcceleration = 0;
  let low = Infinity,
    checks = 0;
  for (let frame = 0; frame <= Math.round(clip.duration * 60); frame++) {
    const t = frame / 60;
    mixer.update(frame ? 1 / 60 : 0);
    scene.updateMatrixWorld(true);
    const hip = position("Pelvis");
    low = Math.min(low, hip.y);
    // 踏み替えの左右揺れを除くため、両手と同側の膝の平均距離で測る。
    const reach =
      sides.reduce(
        (sum, s) =>
          sum + position("Hand_" + s).distanceTo(position("LowerLeg_" + s)),
        0,
      ) / 2;
    const closed = position("Foot_R").x - position("Foot_L").x;
    const head = position("Head");
    const forward = hip.z - head.z;
    const swing = hip.z - (position("Hand_L").z + position("Hand_R").z) / 2;
    [closed < 0.26, swing > 0.1, forward > 0.05, reach < 0.38].forEach(
      (yes, i) => {
        if (yes) onset[i] ??= t;
      },
    );
    if (clip === original) continue;
    if (frame === 10)
      assert(Math.abs(action.getEffectiveWeight() - t / 0.32) < 0.001);
    const edge = Math.min(t, clip.duration - t);
    // 踏み替えが終わる前後の頭の速度変化を、入りと戻りの両方で測る。
    const velocity =
      previousHead && head.clone().sub(previousHead).multiplyScalar(60);
    if (previousVelocity && edge >= 0.96 && edge <= 1.15)
      peakHeadAcceleration = Math.max(
        peakHeadAcceleration,
        velocity.distanceTo(previousVelocity) * 60,
      );
    previousHead = head;
    previousVelocity = velocity;
    // 20Hzで接触を追い、2回の最深部は最寄りの60Hzフレームでも検査する。
    const deepest =
      frame === Math.round(3.175 * 60) ||
      frame === Math.round((clip.duration - 3.175) * 60);
    if ((frame % 3 === 0 || deepest) && edge >= 0.54) {
      const gaps = [clearance(0), clearance(1)];
      for (const gap of gaps)
        assert(
          gap >= -0.001 && (edge < 1.55 || gap < 0.003),
          JSON.stringify({ t, gaps }),
        );
      if (deepest) {
        checks++;
        const gaze = new T.Vector3(0, 0, -1).applyQuaternion(
          scene.getObjectByName("Head").getWorldQuaternion(new T.Quaternion()),
        );
        assert(gaze.y < -0.55);
        assert(hip.y < 0.856 && hip.y > 0.84);
        const [left, right] = boots.map((indices) =>
          new T.Box3().setFromPoints(indices.map(vertex)),
        );
        const width = right.min.x - left.max.x;
        assert(
          width > 0 &&
            width < 0.015 &&
            forward > 0.48 &&
            hip.z > 0.18 &&
            reach < 0.205,
        );
        console.log({ t, width, gaps, forward, reach });
      }
    }
  }
  assert.equal(onset.filter(Number.isFinite).length, 4);
  if (clip === squat) {
    assert.equal(checks, 2);
    console.log({ peakHeadAcceleration });
    assert(peakHeadAcceleration < 8);
    assert(low > 0.84 && low < 0.86);
  }
  const start = onset.slice(0, 3);
  const spread = Math.max(...start) - Math.min(...start);
  const reachSpread = Math.max(...onset) - Math.min(...onset);
  if (clip === squat) assert(reachSpread < 0.5);
  console.log({ onset, spread, reachSpread, low });
  return spread;
}
const before = inspect(original),
  after = inspect(squat);
assert(after < 0.15 && after < before / 2);
const exit = mixer.clipAction(find("IdleLookAround"));
startSoldierAction(mixer, mixer.clipAction(squat), exit);
mixer.update(0.16);
assert(Math.abs(exit.getEffectiveWeight() - 0.5) < 0.001);
mixer.update(0.2);
assert.equal(exit.getEffectiveWeight(), 1);
