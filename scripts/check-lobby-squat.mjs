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
assert(Math.abs(squat.duration - 9.4) < 1e-5);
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

// 膝関節から15cm以内の左右の脚メッシュで、内側表面の頂点間距離を測る。
function kneeGap() {
  const [left, right] = sides.map((s, i) => {
    const knee = position("LowerLeg_" + s);
    return [...new Set(triangles[i].flat())]
      .map(vertex)
      .filter((p) => p.distanceTo(knee) < 0.15);
  });
  let gap = Infinity;
  for (const a of left)
    for (const b of right) gap = Math.min(gap, a.distanceTo(b));
  return gap;
}

// 原本は2回目の底で約4cm弾む。骨盤が伸展に戻るまでの最小値を1回と数える。
function bottoms(heights) {
  const result = [];
  let lowest;
  for (const [frame, y] of heights.entries()) {
    if (y < 0.5 && (!lowest || y < lowest.y))
      lowest = { frame, t: frame / 60, y };
    if (lowest && y > 0.85) {
      result.push(lowest);
      lowest = undefined;
    }
  }
  assert(!lowest);
  assert.equal(result.length, 2);
  return result;
}

function inspect(clip, reference) {
  const idle = mixer.clipAction(find("IdleHandHipR"));
  startSoldierAction(mixer, null, idle);
  mixer.update(idle.getClip().duration - 0.005);
  const action = mixer.clipAction(clip);
  startSoldierAction(mixer, clip === original ? null : idle, action);
  const onset = [];
  let previousHead,
    previousVelocity,
    peakHeadAcceleration = 0;
  const heights = [],
    contacts = [],
    gapsDuringSquat = [];
  for (let frame = 0; frame <= Math.round(clip.duration * 60); frame++) {
    const t = frame / 60;
    mixer.update(frame ? 1 / 60 : 0);
    scene.updateMatrixWorld(true);
    const hip = position("Pelvis");
    heights.push(hip.y);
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
    if (t <= 0.35) {
      const weight = Math.min(1, t / 0.32);
      assert(Math.abs(action.getEffectiveWeight() - weight) < 0.001);
      assert(Math.abs(idle.getEffectiveWeight() - (1 - weight)) < 0.001);
    }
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
    const inSquat = t >= 2.2 && t <= 7.2;
    const deepest = reference.bottoms.some((b) => b.frame === frame);
    if (inSquat) assert(Math.abs(hip.y - reference.heights[frame]) < 0.0001);
    if ((frame % 3 === 0 || inSquat) && edge >= 0.54) {
      const gaps = [clearance(0), clearance(1)];
      for (const gap of gaps)
        assert(
          gap >= -0.001 && (!inSquat || gap < 0.003),
          JSON.stringify({ t, gaps }),
        );
      if (inSquat) gapsDuringSquat.push(...gaps);
      if (deepest) {
        const knees = kneeGap();
        assert(knees > 0.04 && knees < 0.052);
        contacts.push({ t, gaps, knees });
      }
      // 両手を膝に置き、腰を引いた前屈はしゃがむ前に確認する。
      if (frame === Math.round(2.2 * 60)) {
        const [left, right] = boots.map((indices) =>
          new T.Box3().setFromPoints(indices.map(vertex)),
        );
        const width = right.min.x - left.max.x;
        assert(
          width > 0 &&
            width < 0.015 &&
            forward > 0.48 &&
            hip.z > 0.18 &&
            hip.y > 0.9 &&
            reach < 0.205,
        );
        console.log({ t, width, gaps, forward, reach });
      }
    }
  }
  const minima = bottoms(heights);
  const interval = minima[1].t - minima[0].t;
  const low = Math.min(...heights);
  assert(low <= 0.4 && minima.every((b) => b.y < 0.44));
  assert(interval > 1.8 && interval < 2.5);
  console.log({ minima, interval, low });
  assert.equal(onset.filter(Number.isFinite).length, 4);
  if (clip === squat) {
    assert.deepEqual(minima, reference.bottoms);
    assert.equal(contacts.length, 2);
    console.log(
      JSON.stringify({
        contacts,
        minGap: Math.min(...gapsDuringSquat),
        maxGap: Math.max(...gapsDuringSquat),
      }),
    );
    console.log({ peakHeadAcceleration });
    assert(peakHeadAcceleration < 8);
  }
  const start = onset.slice(0, 3);
  const spread = Math.max(...start) - Math.min(...start);
  const reachSpread = Math.max(...onset) - Math.min(...onset);
  if (clip === squat) assert(reachSpread < 0.5);
  console.log({ onset, spread, reachSpread, low });
  return { spread, heights, bottoms: minima };
}
const before = inspect(original),
  after = inspect(squat, before);
assert(after.spread < 0.15 && after.spread < before.spread / 2);
const exit = mixer.clipAction(find("IdleLookAround"));
startSoldierAction(mixer, mixer.clipAction(squat), exit);
mixer.update(0.16);
assert(Math.abs(exit.getEffectiveWeight() - 0.5) < 0.001);
mixer.update(0.2);
assert.equal(exit.getEffectiveWeight(), 1);
