// 使い方: node scripts/lobby-buddy-idle/check.mjs [--json 出力先] [id ...]
// 配信する2つのファイル（本体と待機）を実物のThree.jsで重ね、次を測る。
//   骨の一致 / 一周のつなぎ目 / 足の滑り / 床への沈み / 歩き⇔待機の切り替え中の沈み
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { BUDDY_CAST } from "../../src/client/lobby/buddyCast.js";
import { createBuddyIdle } from "../../src/client/lobby/buddyIdle.js";
import { loadModel } from "./rig.mjs";
import { IDLES } from "./motions.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const idleDir = process.env.IDLE_OUT ?? path.join(root, "public/assets/lobby-buddy-idle");
const args = process.argv.slice(2);
const at = args.indexOf("--json");
const json = at >= 0 ? args.splice(at, 2)[1] : null;

/** 皮膚変形後の最下点。足裏は細かいので、低い位置の頂点は全部見る。 */
function lowest(scene, step = 3) {
  scene.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let low = Infinity;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.isSkinnedMesh) o.skeleton.update();
    const count = o.geometry.attributes.position.count;
    for (let i = 0; i < count; i += step) {
      o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
      if (v.y < low) low = v.y;
    }
  });
  return low;
}

export async function checkIdle(id) {
  const buddy = BUDDY_CAST.find((b) => b.id === id);
  const spec = IDLES[id];
  const H = buddy.height;
  const gltf = await loadModel(path.join(root, "public/assets/lobby-buddy", buddy.file));
  const file = path.join(idleDir, buddy.idle);
  const idle = (await loadModel(file)).animations[0];
  const move = gltf.animations.find((c) => c.name === buddy.clip);
  const scene = gltf.scene;
  const unbound = idle.tracks.filter((t) => {
    const found = [];
    scene.traverse((o) => { if (o.name === t.name.slice(0, t.name.lastIndexOf("."))) found.push(o); });
    return found.length !== 1;
  }).map((t) => t.name);

  // つなぎ目: 終わりと始まりの値の差と、その前後の動きの速さの差。
  let seam = 0;
  for (const t of idle.tracks) {
    const n = t.getValueSize();
    for (let k = 0; k < n; k++)
      seam = Math.max(seam, Math.abs(t.values[k] - t.values[t.values.length - n + k]));
  }

  const floorOf = (clip, steps) => {
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(clip).play();
    let low = Infinity;
    for (let i = 0; i < steps; i++) {
      mixer.setTime((clip.duration * i) / steps);
      low = Math.min(low, lowest(scene));
    }
    mixer.stopAllAction();
    return low;
  };
  const feet = [...new Set([
    ...(spec.legs ?? []).map((leg) => leg[2]), ...(spec.pinned ?? []),
  ])];
  const mixer = new THREE.AnimationMixer(scene);
  mixer.clipAction(idle).play();
  mixer.setTime(0);
  scene.updateMatrixWorld(true);
  const place = (name) => scene.getObjectByName(name).getWorldPosition(new THREE.Vector3());
  const start = new Map(feet.map((name) => [name, place(name)]));
  const slip = new Map(feet.map((name) => [name, 0]));
  const frames = Math.round(idle.duration * 30);
  for (let i = 0; i < frames; i++) {
    mixer.setTime(i / 30);
    scene.updateMatrixWorld(true);
    for (const name of feet)
      slip.set(name, Math.max(slip.get(name), place(name).distanceTo(start.get(name))));
  }
  mixer.stopAllAction();
  const movers = spec.movers ?? [];
  const planted = Math.max(0, ...feet.filter((n) => !movers.includes(n)).map((n) => slip.get(n)));
  const idleLow = floorOf(idle, 24);
  const moveLow = floorOf(move, 12);

  // 切り替え: 歩きのどの位相で止まっても、混ざった姿勢が床へ沈まないか。
  let blendLow = Infinity;
  for (let phase = 0; phase < 4; phase++) {
    const m = new THREE.AnimationMixer(scene);
    const action = m.clipAction(move);
    action.play();
    action.time = (move.duration * phase) / 4;
    const control = createBuddyIdle(m, action, idle);
    control.step(Infinity, false);
    action.timeScale = 0;
    for (let i = 0; i < 4; i++) {
      control.step(0.0875, true);
      m.update(0);
      blendLow = Math.min(blendLow, lowest(scene, 5));
    }
    m.stopAllAction();
    m.uncacheRoot(scene);
  }
  const pct = (x) => +((x / H) * 100).toFixed(2);
  return {
    id, seconds: +idle.duration.toFixed(2), tracks: idle.tracks.length,
    bytes: fs.statSync(file).size, unbound, seam: +seam.toFixed(6),
    footSlipPct: pct(planted), movers,
    idleLowPct: pct(idleLow), moveLowPct: pct(moveLow), blendLowPct: pct(blendLow),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ids = args.length ? args : Object.keys(IDLES);
  const rows = [];
  for (const id of ids) {
    const r = await checkIdle(id);
    rows.push(r);
    console.log(id.padEnd(10), `${r.seconds}s`, `${r.bytes}B`, `つなぎ目${r.seam}`,
      `滑り${r.footSlipPct}%`, `最下点 待機${r.idleLowPct}% 移動${r.moveLowPct}% 切替${r.blendLowPct}%`,
      r.unbound.length ? `不一致 ${r.unbound}` : "");
  }
  if (json) fs.writeFileSync(json, JSON.stringify(rows, null, 1));
}
