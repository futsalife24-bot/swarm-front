// node scripts/check-lobby-deck-trip.mjs
import assert from "node:assert/strict";
// 描画なしでM1のスキニング後の位置を60Hzで検査する。
import fs from "node:fs";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as T from "three";
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
globalThis.ProgressEvent = class {};
let b = fs.readFileSync(
  new URL("../assets-src/lobby-v20b/m1-standard.glb", import.meta.url),
);
let { scene: g, animations } = await new GLTFLoader().parseAsync(
  b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
  "",
);
let mixer = new T.AnimationMixer(g),
  bone = (n) => g.getObjectByName(n),
  p = (n) => bone(n).getWorldPosition(new T.Vector3());
import { createTrip, journey } from "../src/client/lobby/deckTrip.js";
const parent = new T.Group();
parent.add(g);
let mesh = g.getObjectByName("meshes0"),
  a = mesh.geometry.attributes,
  hand = [],
  butt = [],
  feet = [[], []];
for (let i = 0; i < a.position.count; i++) {
  let n = mesh.skeleton.bones[a.skinIndex.getX(i)].name;
  if (/^(Hand|Thumb|Index|Middle|Ring|Little).*_R/.test(n)) hand.push(i);
  if (/Pelvis|UpperLeg/.test(n)) butt.push(i);
  if (n.startsWith("Foot")) feet[+n.endsWith("R")].push(i);
}
const actions = Object.fromEntries(
  animations.map((a) => [a.name, mixer.clipAction(a)]),
); // 静かな着座は頭・首のみ差し替わる。接触の測定には同尺の原本を使用。
actions.Lobby_SitQuiet = actions.Lobby_SitIdle;
let u = { group: g, actions, mixer },
  home = { x: -0.52, z: 0.05, ry: (-3 * Math.PI) / 4 };
const vec = new T.Vector3(),
  world = (i) => mesh.localToWorld(mesh.getVertexPosition(i, vec));
// 監査と同じく、脚の主ウェイトが0.6を超える頂点だけでできた面を使う。
// 各辺は頂点番号の昇順で一度だけ採り、左右両方向から相手の面を調べる。
const legs = ["L", "R"].map((side) => {
  const vertices = new Map();
  const bones = ["UpperLeg_", "LowerLeg_", "Foot_"].map((name) => name + side);
  for (let i = 0; i < a.position.count; i++) {
    if (
      a.skinWeight.getX(i) > 0.6 &&
      bones.includes(mesh.skeleton.bones[a.skinIndex.getX(i)].name)
    )
      vertices.set(i, new T.Vector3());
  }
  const faces = [],
    edges = [];
  const index = mesh.geometry.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const ids = [index[i], index[i + 1], index[i + 2]];
    if (!ids.every((id) => vertices.has(id))) continue;
    const points = ids.map((id) => vertices.get(id));
    faces.push({ points, box: new T.Box3() });
    for (let j = 0; j < 3; j++) {
      const k = (j + 1) % 3;
      if (ids[j] < ids[k]) edges.push([points[j], points[k]]);
    }
  }
  assert(faces.length && edges.length);
  return { vertices, faces, edges, box: new T.Box3() };
});
const ray = new T.Ray(),
  hit = new T.Vector3(),
  edgeBox = new T.Box3();
function legsIntersect() {
  for (const { vertices, box } of legs) {
    box.makeEmpty();
    for (const [id, v] of vertices) box.expandByPoint(v.copy(world(id)));
  }
  const overlap = legs[0].box.intersect(legs[1].box);
  if (overlap.isEmpty()) return false;
  return legs.some(({ edges }, side) => {
    const candidates = legs[1 - side].faces.filter(({ points, box }) =>
      box.setFromPoints(points).intersectsBox(overlap),
    );
    for (const [p, q] of edges) {
      edgeBox.makeEmpty().expandByPoint(p).expandByPoint(q);
      if (!edgeBox.intersectsBox(overlap)) continue;
      ray.origin.copy(p);
      ray.direction.subVectors(q, p).normalize();
      for (const { points, box } of candidates) {
        if (
          box.intersectsBox(edgeBox) &&
          ray.intersectTriangle(...points, false, hit) &&
          hit.distanceTo(p) <= p.distanceTo(q)
        )
          return true;
      }
    }
    return false;
  });
}
for (let bench of [true, false]) {
  mixer.stopAllAction();
  actions.Lobby_IdleAlive.reset().play();
  mixer.update(0);
  let trip = createTrip(u, home, bench),
    prev,
    peak = {},
    contact = [],
    seat = [],
    min = 1,
    slide = 0,
    ground = 1,
    maxY = 0,
    where;
  let checked = 0;
  const intersections = [];
  for (let i = 0; i <= trip.duration * 60; i++) {
    let t = i / 60,
      s = t - trip.arrival;
    trip.pose(t);
    g.updateMatrixWorld(true);
    // 監査の15Hzの間も含めて60Hzで検査。着座・寄りかかりと復路の予備動作を除く。
    if (s <= 0 || s >= trip.rest + 1.1) {
      checked++;
      if (legsIntersect()) intersections.push(t);
    }
    assert([g.position.x, g.position.z, g.rotation.y].every(Number.isFinite));
    // 足首、右肘、右手、頭、骨盤、膝の順でフレーム間最大移動を記録。
    let now = [
      "Foot_L",
      "Foot_R",
      "LowerArm_R",
      "Hand_R",
      "Head",
      "Pelvis",
      "LowerLeg_L",
      "LowerLeg_R",
    ].map(p);
    if (prev)
      for (let [j, v] of now.entries()) {
        let d = v.distanceTo(prev[j]);
        if (d > (peak[j]?.d || 0))
          peak[j] = { d: +d.toFixed(5), t: +t.toFixed(3) };
      }
    if (s > 0 && s < trip.rest) {
      let h = 1;
      for (let id of hand) {
        let v = world(id);
        if (bench) {
          g.worldToLocal(v);
          if (Math.abs(v.x) < 0.32 && Math.abs(v.z - 0.453) < 0.21)
            h = Math.min(h, v.y - 0.46);
        } else
          h = Math.min(
            h,
            Math.hypot(Math.hypot(v.x, v.z + 0.9) - 5.86, v.y - 0.999) - 0.041,
          );
      }
      min = Math.min(min, h);
      if (
        bench
          ? (s > 1.8 && s < 2.4) || (s > 16.3 && s < 16.7)
          : s > 1.65 && s < 13.35
      )
        contact.push(h);
      if (bench && s > 3.5 && s < 15.5 && i % 5 === 0) {
        let low = 1;
        for (let id of butt) {
          let v = g.worldToLocal(world(id));
          if (Math.abs(v.x) < 0.32 && Math.abs(v.z - 0.453) < 0.21)
            low = Math.min(low, v.y - 0.46);
        }
        seat.push(low);
      }
    } else {
      let heights = feet.map((ids) => {
        let y = 1;
        for (let id of ids) y = Math.min(y, world(id).y);
        return y;
      });
      ground = Math.min(ground, ...heights);
      maxY = Math.max(maxY, Math.min(...heights));
      for (let j = 0; j < 2; j++)
        if (
          prev &&
          heights[j] < 0.002 &&
          Math.abs(now[j].y - prev[j].y) < 0.00001
        ) {
          let d = now[j].distanceTo(prev[j]);
          if (d > slide) {
            slide = d;
            where = t;
          }
        }
    }
    prev = now;
  }
  assert(
    Math.abs(g.position.x - home.x) < 1e-5 &&
      Math.abs(g.position.z - home.z) < 1e-5,
  );
  assert(Math.abs(g.rotation.y - home.ry) < 1e-5);
  assert(min >= -0.00001 && contact.length > 0 && Math.max(...contact) < 0.001);
  if (bench)
    assert(
      seat.length > 0 && Math.min(...seat) >= 0 && Math.max(...seat) < 0.001,
    );
  assert.deepEqual(
    intersections,
    [],
    JSON.stringify({ bench, checked, intersections }),
  );
  assert(ground >= -0.00001 && maxY < 0.002);
  assert(slide < 0.0001);
  assert(peak[4].d < 0.03 && peak[5].d < 0.03);
  // 中間の接地ごとに、支持脚の膝とスキニング後の靴底の長軸を調べる。
  for (const returning of [false, true]) {
    const path = journey(home, bench, returning);
    const start = (returning ? trip.arrival + trip.rest : 0) + 1.1;
    for (let i = 1; i < path.length - 3; i++) {
      const mark = path[i + 1];
      const j = i % 2;
      const side = j ? "R" : "L";
      const local = (v) => v.applyAxisAngle(new T.Vector3(0, 1, 0), -mark.a);
      let planted;
      for (const phase of [0.01, 0.25, 0.5, 0.75, 0.99]) {
        trip.pose(start + (i + phase) * (1.0666666667 / 2));
        g.updateMatrixWorld(true);
        const hip = p("UpperLeg_" + side);
        const foot = p("Foot_" + side);
        planted ??= foot;
        assert(foot.distanceTo(planted) < 0.0001);
        const axis = foot.clone().sub(hip).normalize();
        const knee = p("LowerLeg_" + side).sub(hip);
        knee.addScaledVector(axis, -axis.dot(knee));
        assert(local(knee).x * (j ? 1 : -1) > 0);
      }
      const sole = feet[j]
        .filter((id) => a.skinWeight.getX(id) > 0.85)
        .map((id) => local(world(id).clone().sub(planted)))
        .filter((v) => v.y < -0.045);
      const center = sole
        .reduce((sum, v) => sum.add(v), new T.Vector3())
        .divideScalar(sole.length);
      const offset = mark.w + center.x * (j ? 1 : -1);
      assert(offset > 0.08 && offset < 0.15 + (mark.w - 0.025));
      let cross = 0;
      let diff = 0;
      for (const v of sole) {
        const { x, z } = v.sub(center);
        cross += 2 * x * z;
        diff += z * z - x * x;
      }
      const toe = (Math.atan2(cross, diff) / 2) * (j ? -1 : 1);
      assert(toe >= 0 && toe < Math.PI / 18);
    }
  }
  trip.pose(trip.duration);
  console.log(
    JSON.stringify({
      bench,
      duration: trip.duration,
      checked,
      intersections,
      arrival: trip.arrival,
      min,
      hand: [Math.min(...contact), Math.max(...contact)],
      seat: [Math.min(...seat), Math.max(...seat)],
      peak,
      ground,
      maxY,
      slide,
      where,
    }),
  );
}
