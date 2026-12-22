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
import { createTrip } from "../src/client/lobby/deckTrip.js";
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
  for (let i = 0; i <= trip.duration * 60; i++) {
    let t = i / 60,
      s = t - trip.arrival;
    trip.pose(t);
    g.updateMatrixWorld(true);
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
  assert(ground >= -0.00001 && maxY < 0.002);
  assert(slide < 0.0001);
  assert(peak[4].d < 0.03 && peak[5].d < 0.03);
  console.log(
    JSON.stringify({
      bench,
      duration: trip.duration,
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
