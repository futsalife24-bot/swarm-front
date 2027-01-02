// 使い方: node scripts/lobby-buddy-idle/check.mjs [--json 出力先] [id ...]
// 配信する2つのファイル（本体と待機）を実物のThree.jsで重ね、次を測る。
//   骨の一致 / 一周のつなぎ目（姿勢と速さ） / 足の滑り / 床への沈み
//   歩き⇔待機の切り替え中の沈み（癖ごとの入りと出、歩きの8つの位相） / 区切りで姿勢が落ち着いているか
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { BUDDY_CAST } from "../../src/client/lobby/buddyCast.js";
import { crossfadeLow, lowestMeter } from "./measure.mjs";
import { loadModel } from "./rig.mjs";
import { IDLES } from "./motions.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const idleDir = process.env.IDLE_OUT ?? path.join(root, "public/assets/lobby-buddy-idle");
const args = process.argv.slice(2);
const at = args.indexOf("--json");
const json = at >= 0 ? args.splice(at, 2)[1] : null;

/** quick は自動テスト用。見る頂点とコマを減らし、同じ項目を測る。 */
export async function checkIdle(id, { quick = false } = {}) {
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

  // つなぎ目: 終わりと始まりの骨の位置の差と、そこを通る時の速さの跳び（体高%/秒）。
  const bones = [...new Set(idle.tracks.map((t) => t.name.slice(0, t.name.lastIndexOf("."))))]
    .map((name) => scene.getObjectByName(name));
  const probe = new THREE.AnimationMixer(scene);
  probe.clipAction(idle).play();
  // 骨の原点だけでは回転が見えないので、骨から体高の2割離れた点も見る。
  const points = (t) => {
    probe.setTime(((t % idle.duration) + idle.duration) % idle.duration);
    scene.updateMatrixWorld(true);
    return bones.flatMap((o) => [[0, 0, 0], [H * 0.2, 0, 0], [0, H * 0.2, 0]]
      .map((p) => new THREE.Vector3(...p).applyMatrix4(o.matrixWorld)));
  };
  const gap = (a, b) => Math.max(...a.map((p, i) => p.distanceTo(b[i])));
  const e = 1 / 30;
  const jumpAt = (t) => {
    const [p, q, r] = [points(t - e), points(t), points(t + e)];
    return Math.max(...q.map((v, i) =>
      r[i].clone().sub(v).sub(v.clone().sub(p[i])).length() / e));
  };
  const first = points(0);
  probe.setTime(idle.duration - 1e-6);
  scene.updateMatrixWorld(true);
  const seam = gap(first, points(idle.duration - 1e-6));
  const seamJump = jumpAt(0);
  let innerJump = 0;
  for (let t = e; t < idle.duration - e; t += quick ? 0.5 : 0.1) innerJump = Math.max(innerJump, jumpAt(t));
  // 区切り（癖と癖の間）の姿勢が、最初の姿勢からどれだけずれているか。
  const marks = idle.userData.marks;
  const settle = Math.max(...marks.map((m) => gap(first, points(m))));
  probe.stopAllAction();
  probe.uncacheRoot(scene);

  const lowest = lowestMeter(scene, H, quick ? 6 : 2);
  const floorOf = (clip, steps) => {
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(clip).play();
    let low = Infinity;
    for (let i = 0; i < steps; i++) {
      mixer.setTime((clip.duration * i) / steps);
      low = Math.min(low, lowest());
    }
    mixer.stopAllAction();
    return low;
  };
  const feet = [...new Set([
    ...(spec.legs ?? []).map((leg) => leg[2]), ...(spec.pinned ?? []), ...(spec.aims ?? []).map((aim) => aim[1]),
  ])];
  const mixer = new THREE.AnimationMixer(scene);
  mixer.clipAction(idle).play();
  mixer.setTime(0);
  scene.updateMatrixWorld(true);
  const place = (name) => scene.getObjectByName(name).getWorldPosition(new THREE.Vector3());
  const start = new Map(feet.map((name) => [name, place(name)]));
  const slip = new Map(feet.map((name) => [name, 0]));
  const rate = quick ? 10 : 30;
  const frames = Math.round(idle.duration * rate);
  for (let i = 0; i < frames; i++) {
    mixer.setTime(i / rate);
    scene.updateMatrixWorld(true);
    for (const name of feet)
      slip.set(name, Math.max(slip.get(name), place(name).distanceTo(start.get(name))));
  }
  mixer.stopAllAction();
  const movers = spec.movers ?? [];
  const planted = Math.max(0, ...feet.filter((n) => !movers.includes(n)).map((n) => slip.get(n)));
  const idleLow = floorOf(idle, quick ? 12 : 24);
  const moveLow = floorOf(move, 12);

  const blendLow = crossfadeLow(scene, move, idle, buddy.genre, lowest, quick ? 4 : 8);
  const pct = (x) => +((x / H) * 100).toFixed(2);
  return {
    id, seconds: +idle.duration.toFixed(2), tracks: idle.tracks.length,
    bytes: fs.statSync(file).size, unbound, marks,
    seamPct: pct(seam), seamJump: pct(seamJump), innerJump: pct(innerJump), settlePct: pct(settle),
    footSlipPct: pct(planted), movers,
    idleLowPct: pct(idleLow), moveLowPct: pct(moveLow), blendLowPct: pct(blendLow),
  };
}

/** 合格の線。どれも体高に対する割合（%）。ヘンガーのように宙にいる体は沈みを見ない。 */
export function problems(r) {
  const genre = BUDDY_CAST.find((b) => b.id === r.id).genre;
  return [
    r.unbound.length && `骨の不一致 ${r.unbound}`,
    r.seamPct > 0.05 && "一周の終わりと始まりの姿勢が違う",
    r.seamJump > 6 && "一周のつなぎ目で速さが跳ぶ",
    r.settlePct > 12 && "区切りで姿勢が落ち着いていない",
    r.footSlipPct > 0.5 && "足が滑る",
    genre === "walk" && r.idleLowPct < -0.6 && "待機中に床へ沈む",
    genre === "walk" && r.blendLowPct < -2 && "切り替え中に床へ沈む",
  ].filter(Boolean);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ids = args.length ? args : Object.keys(IDLES);
  const rows = [];
  let failed = 0;
  for (const id of ids) {
    const r = await checkIdle(id);
    rows.push(r);
    console.log(id.padEnd(10), `${r.seconds}s`, `${r.bytes}B`, `つなぎ目 差${r.seamPct}% 速さの跳び${r.seamJump}（途中の最大${r.innerJump}）`, `区切りのずれ${r.settlePct}%`,
      `滑り${r.footSlipPct}%`, `最下点 待機${r.idleLowPct}% 移動${r.moveLowPct}% 切替${r.blendLowPct}%`,
      problems(r).length ? `不合格: ${problems(r).join("、")}` : "合格");
    failed += problems(r).length ? 1 : 0;
  }
  if (json) fs.writeFileSync(json, JSON.stringify(rows, null, 1));
  if (failed) process.exitCode = 1;
}
