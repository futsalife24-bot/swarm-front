// ロビーのバディの待機モーションを、実物のGLBの骨の上で計算して焼き出すための道具。
// 角度は度、軸はモデル空間で固定（正面 +Z、キャラクターの左 +X、上 +Y）。
//   rx+ = 前へ倒す / ry+ = 左を向く / rz+ = キャラクターの右へ傾ける（左腕は外へ開く）
import fs from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
export const FPS = 30;

/** GLBのJSON部とバイナリ部を取り出す。 */
export function readGlb(buffer) {
  const length = buffer.readUInt32LE(12);
  const bin = 20 + length + 8;
  return {
    json: JSON.parse(buffer.toString("utf8", 20, 20 + length)),
    bin: buffer.subarray(bin, bin + buffer.readUInt32LE(20 + length)),
  };
}

export function writeGlb(json, bin) {
  const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const text = pad(Buffer.from(JSON.stringify(json)), 32);
  const data = pad(bin, 0);
  const head = Buffer.alloc(20);
  head.write("glTF", 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + data.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const chunk = Buffer.alloc(8);
  chunk.writeUInt32LE(data.length, 0);
  chunk.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, text, chunk, data]);
}

/** 実物のGLTFLoaderで開く。Nodeに画像の復号器がないため、画像の参照だけを外す。 */
export async function loadModel(file) {
  const { json, bin } = readGlb(fs.readFileSync(file));
  for (const key of ["images", "textures", "samplers"]) delete json[key];
  const strip = (value) => {
    for (const key of Object.keys(value)) {
      if (key.endsWith("Texture")) delete value[key];
      else if (value[key] && typeof value[key] === "object") strip(value[key]);
    }
  };
  (json.materials ?? []).forEach(strip);
  const buffer = writeGlb(json, bin);
  return new GLTFLoader().parseAsync(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length), "");
}

const smoother = (x) => x * x * x * (x * (x * 6 - 15) + 10);

export class Rig {
  constructor(gltf, spec) {
    this.root = gltf.scene;
    this.spec = spec;
    this.L = spec.seconds;
    this.nodes = new Map();
    this.root.traverse((node) => {
      if (node.name && !this.nodes.has(node.name)) this.nodes.set(node.name, node);
    });
    this.rest = this.snapshot();
    this.t = 0;
    if (spec.base) {
      const clip = gltf.animations.find((c) => c.name === spec.base.clip);
      if (!clip) throw new Error(`基準の姿勢がありません: ${spec.base.clip}`);
      const mixer = new THREE.AnimationMixer(this.root);
      mixer.clipAction(clip).play();
      mixer.setTime(spec.base.time ?? 0);
      const base = this.snapshot();
      mixer.stopAllAction();
      if (spec.base.only)
        for (const name of base.keys())
          if (!spec.base.only.test(name)) base.set(name, this.rest.get(name));
      this.restore(base);
    }
    this.capture();
    if (spec.stance) {
      this.feet = new Map();
      this.open = new Map();
      spec.stance(this);
      this.solve();
      this.capture();
    }
  }
  get(name) {
    const node = this.nodes.get(name);
    if (!node) throw new Error(`${this.spec.id}: 骨がありません ${name}`);
    return node;
  }
  snapshot() {
    return new Map([...this.nodes].map(([name, n]) => [name, {
      position: n.position.clone(), quaternion: n.quaternion.clone(), scale: n.scale.clone(),
    }]));
  }
  restore(pose) {
    for (const [name, p] of pose) {
      const n = this.nodes.get(name);
      n.position.copy(p.position);
      n.quaternion.copy(p.quaternion);
      n.scale.copy(p.scale);
    }
  }
  /** いまの姿勢を、以後の動きの基準（足の固定先を含む）にする。 */
  capture() {
    this.root.updateMatrixWorld(true);
    this.base = this.snapshot();
    this.world = new Map([...this.nodes].map(([name, n]) => [name, n.matrixWorld.clone()]));
    this.parentQ = new Map([...this.nodes].map(([name, n]) => {
      const q = new THREE.Quaternion();
      if (n.parent) n.parent.getWorldQuaternion(q);
      return [name, q];
    }));
    this.parentS = new Map([...this.nodes].map(([name, n]) => {
      const s = new THREE.Vector3(1, 1, 1);
      if (n.parent) n.parent.getWorldScale(s);
      return [name, s.x];
    }));
  }

  // ---- 時間の波。どれも L 秒でぴったり一周する ----
  /** L秒の間に n 回揺れる波。delay 秒遅らせると、尾や耳の遅れになる。 */
  sin(n, phase = 0, delay = 0) {
    return Math.sin(TAU * ((n * (this.t - delay)) / this.L + phase));
  }
  /** 吸う方が短く、吐く方が長い呼吸。0〜1。 */
  breath(n, delay = 0, inhale = 0.4) {
    let p = ((((this.t - delay) * n) / this.L) % 1 + 1) % 1;
    p = p < inhale ? (p / inhale) * 0.5 : 0.5 + ((p - inhale) / (1 - inhale)) * 0.5;
    return 0.5 - 0.5 * Math.cos(TAU * p);
  }
  /** [秒, 値] の並びをなめらかにつなぐ。先頭と末尾は同じ値で一周する。 */
  key(points, delay = 0) {
    const t = (((this.t - delay) % this.L) + this.L) % this.L;
    const last = points[points.length - 1];
    if (t <= points[0][0] || t >= last[0]) return last[1];
    for (let i = 1; i < points.length; i++) {
      if (t > points[i][0]) continue;
      const [a, av] = points[i - 1];
      const [b, bv] = points[i];
      return av + (bv - av) * smoother((t - a) / (b - a));
    }
    return last[1];
  }
  /** a から b で 0→1、c まで保ち、d で 0 へ戻る。 */
  hold(a, b, c, d, delay = 0) {
    return this.key([[a, 0], [b, 1], [c, 1], [d, 0]], delay);
  }
  /** start から短い時間だけ 0→1→0 と跳ねる（耳や指のぴくり）。 */
  flick(start, length = 0.28, delay = 0) {
    return this.key([[start, 0], [start + length * 0.35, 1], [start + length, 0]], delay);
  }

  // ---- 姿勢 ----
  rot(name, rx = 0, ry = 0, rz = 0) {
    const n = this.get(name);
    const p = this.parentQ.get(name);
    const d = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(rx * DEG, ry * DEG, rz * DEG, "YXZ"));
    n.quaternion.premultiply(p.clone().invert().multiply(d).multiply(p)).normalize();
    return this;
  }
  move(name, x = 0, y = 0, z = 0) {
    const v = new THREE.Vector3(x, y, z)
      .applyQuaternion(this.parentQ.get(name).clone().invert())
      .divideScalar(this.parentS.get(name));
    this.get(name).position.add(v);
    return this;
  }
  /** 左右の対。左は (rx, ry, rz)、右は鏡写し。 */
  pair(left, right, rx = 0, ry = 0, rz = 0) {
    return this.rot(left, rx, ry, rz).rot(right, rx, -ry, -rz);
  }
  /** 節の並びを、根元から先へ少しずつ遅れて揺らす。 */
  chain(names, fn, lag = 0.12) {
    names.forEach((name, i) => this.rot(name, ...fn(i * lag, i)));
    return this;
  }
  /** 回転の中心が原点にある部品を、指定の点（モデル空間）を中心に動かす。 */
  about(name, pivot, [rx = 0, ry = 0, rz = 0], [x = 0, y = 0, z = 0] = []) {
    const n = this.get(name);
    const inv = this.parentWorld(name).invert();
    const local = new THREE.Vector3(...pivot).applyMatrix4(inv);
    const before = local.clone().applyMatrix4(
      new THREE.Matrix4().compose(n.position, n.quaternion, n.scale).invert());
    this.rot(name, rx, ry, rz);
    const after = before.applyMatrix4(
      new THREE.Matrix4().compose(n.position, n.quaternion, n.scale));
    n.position.add(local.sub(after));
    return this.move(name, x, y, z);
  }
  /** 部品の形の中心（モデル空間）。up を渡すと高さだけその割合の位置にする。 */
  center(name, up) {
    this.centers ??= new Map();
    const key = `${name}:${up}`;
    if (!this.centers.has(key)) {
      const now = this.snapshot();
      this.restore(this.base);
      this.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(this.get(name));
      const c = box.getCenter(new THREE.Vector3());
      if (up !== undefined) c.y = box.min.y + (box.max.y - box.min.y) * up;
      this.centers.set(key, c.toArray());
      this.restore(now);
      this.root.updateMatrixWorld(true);
    }
    return this.centers.get(key);
  }
  /** 基準の姿勢での、親から見た位置。 */
  home(name) {
    return this.base.get(name).position.toArray();
  }
  parentWorld(name) {
    const base = this.world.get(name);
    const p = this.base.get(name);
    return base.clone().multiply(
      new THREE.Matrix4().compose(p.position, p.quaternion, p.scale).invert());
  }
  /** 固定する足・手の行き先を、基準の位置からずらす（蹄で地面をかく、など）。 */
  foot(name, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    this.feet.set(name, { x, y, z, rx, ry, rz });
    return this;
  }

  /** 膝（肘）を、付け根と足を結ぶ軸のまわりに開く。左は正で外、右は負で外。 */
  knee(footName, degrees) {
    this.open.set(footName, degrees);
    return this;
  }

  /** 足（や地面に突いた手・得物）を基準の位置に固定し、膝・肘で吸収する。 */
  solve() {
    this.root.updateMatrixWorld(true);
    this.miss = 0;
    for (const [upperName, lowerName, footName, hinge] of this.spec.legs ?? []) {
      const upper = this.get(upperName);
      const lower = this.get(lowerName);
      const foot = this.get(footName);
      const footBase = this.world.get(footName);
      const off = this.feet.get(footName);
      const goal = new THREE.Vector3().setFromMatrixPosition(footBase);
      const goalQ = new THREE.Quaternion();
      footBase.decompose(new THREE.Vector3(), goalQ, new THREE.Vector3());
      if (off) {
        goal.add(new THREE.Vector3(off.x, off.y, off.z));
        goalQ.premultiply(new THREE.Quaternion().setFromEuler(
          new THREE.Euler(off.rx * DEG, off.ry * DEG, off.rz * DEG, "YXZ")));
      }
      const endLocal = new THREE.Vector3().setFromMatrixPosition(footBase)
        .applyMatrix4(this.world.get(lowerName).clone().invert());
      const A = new THREE.Vector3().setFromMatrixPosition(upper.matrixWorld);
      const K = new THREE.Vector3().setFromMatrixPosition(lower.matrixWorld);
      const C = endLocal.clone().applyMatrix4(lower.matrixWorld);
      const a = K.distanceTo(A);
      const b = C.distanceTo(K);
      const reach = goal.distanceTo(A);
      const d = Math.min((a + b) * 0.99995, Math.max(Math.abs(a - b) * 1.00005, reach));
      this.miss = Math.max(this.miss, Math.abs(reach - d));
      const u = A.clone().sub(K);
      const v = C.clone().sub(K);
      let axis = u.clone().cross(v);
      if (axis.length() < 1e-4 * a * b) axis = new THREE.Vector3(1, 0, 0);
      axis.normalize();
      if (hinge) {
        this.flexForward(upperName, lower, A, K, C, d);
      } else {
        const now = u.angleTo(v);
        const want = Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - d * d) / (2 * a * b))));
        this.turn(lower, new THREE.Quaternion().setFromAxisAngle(axis, want - now));
      }
      const C2 = endLocal.clone().applyMatrix4(lower.matrixWorld);
      this.turn(upper, new THREE.Quaternion().setFromUnitVectors(
        C2.sub(A).normalize(), goal.clone().sub(A).normalize()));
      const open = this.open.get(footName);
      if (open) this.turn(upper, new THREE.Quaternion().setFromAxisAngle(
        A.clone().sub(goal).normalize(), open * DEG));
      if (foot.parent === lower) {
        const q = new THREE.Quaternion();
        lower.getWorldQuaternion(q);
        foot.quaternion.copy(q.invert().multiply(goalQ));
        foot.updateMatrixWorld(true);
      } else if (off) {
        foot.position.copy(goal.clone().applyMatrix4(foot.parent.matrixWorld.clone().invert()));
        const q = new THREE.Quaternion();
        foot.parent.getWorldQuaternion(q);
        foot.quaternion.copy(q.invert().multiply(goalQ));
        foot.updateMatrixWorld(true);
      }
    }
    // 関節が1つだけの脚は、向きだけを足へ合わせる。
    for (const [boneName, footName] of this.spec.aims ?? []) {
      const bone = this.get(boneName);
      const goal = new THREE.Vector3().setFromMatrixPosition(this.world.get(footName));
      const end = goal.clone().applyMatrix4(this.world.get(boneName).clone().invert())
        .applyMatrix4(bone.matrixWorld);
      const A = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
      this.turn(bone, new THREE.Quaternion().setFromUnitVectors(
        end.sub(A).normalize(), goal.sub(A).normalize()));
    }
    // 親を動かしても、基準の場所に残す部品（関節を持たない足など）。
    for (const name of this.spec.pinned ?? []) {
      const n = this.get(name);
      const off = this.feet.get(name);
      const goal = this.world.get(name).clone();
      if (off) goal.premultiply(new THREE.Matrix4().makeTranslation(off.x, off.y, off.z));
      goal.premultiply(n.parent.matrixWorld.clone().invert());
      goal.decompose(n.position, n.quaternion, n.scale);
      n.updateMatrixWorld(true);
    }
  }
  /**
   * 膝を必ず前へ曲げる。ほぼ真っすぐな脚は、素の姿勢から曲がる向きを決めると横へ開くため、
   * 左右の軸のまわりだけで曲げ、付け根から足までの距離が d になる角度を探す。
   */
  flexForward(upperName, lower, A, K, C, d) {
    const now = new THREE.Quaternion();
    this.get(upperName).getWorldQuaternion(now);
    const base = new THREE.Quaternion();
    this.world.get(upperName).decompose(new THREE.Vector3(), base, new THREE.Vector3());
    const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(now.multiply(base.invert()));
    const q = new THREE.Quaternion();
    const reach = (angle) =>
      C.clone().sub(K).applyQuaternion(q.setFromAxisAngle(axis, angle)).add(K).distanceTo(A);
    let low = 0;
    for (let angle = -30; angle <= 30; angle++)
      if (reach(angle * DEG) > reach(low * DEG)) low = angle;
    low *= DEG;
    let high = low + 120 * DEG;
    for (let i = 0; i < 40; i++) {
      const middle = (low + high) / 2;
      if (reach(middle) > d) low = middle;
      else high = middle;
    }
    this.turn(lower, new THREE.Quaternion().setFromAxisAngle(axis, (low + high) / 2));
  }
  turn(node, worldDelta) {
    const p = new THREE.Quaternion();
    node.parent.getWorldQuaternion(p);
    node.quaternion.premultiply(p.clone().invert().multiply(worldDelta).multiply(p)).normalize();
    node.updateMatrixWorld(true);
  }

  pose(t) {
    this.t = t;
    this.feet = new Map();
    this.open = new Map();
    this.restore(this.base);
    this.spec.motion(this, t);
    this.solve();
  }
}

/** 待機を1コマずつ計算し、動く部品だけを {名前, 種類, 値} に集める。 */
export function bake(gltf, spec) {
  const rig = new Rig(gltf, spec);
  const frames = Math.round(spec.seconds * FPS);
  const names = [...rig.nodes.keys()].filter((name) => rig.nodes.get(name) !== rig.root);
  const data = new Map(names.map((name) => [name, { position: [], quaternion: [], scale: [] }]));
  let miss = 0;
  for (let i = 0; i <= frames; i++) {
    rig.pose(i === frames ? 0 : i / FPS);
    miss = Math.max(miss, rig.miss);
    for (const name of names) {
      const n = rig.nodes.get(name);
      const d = data.get(name);
      d.position.push(n.position.toArray());
      d.scale.push(n.scale.toArray());
      const q = n.quaternion.clone();
      const before = d.quaternion.at(-1);
      if (before && q.x * before[0] + q.y * before[1] + q.z * before[2] + q.w * before[3] < 0)
        q.set(-q.x, -q.y, -q.z, -q.w);
      d.quaternion.push(q.toArray());
    }
  }
  const tracks = [];
  const size = spec.size ?? 1;
  for (const name of names) {
    for (const kind of ["position", "quaternion", "scale"]) {
      const values = data.get(name)[kind];
      const rest = rig.rest.get(name)[kind].toArray();
      const limit = kind === "quaternion" ? 2e-5 : kind === "position" ? 2e-5 * size : 1e-5;
      const same = (v, w) => kind === "quaternion"
        ? 1 - Math.abs(v.reduce((s, x, i) => s + x * w[i], 0)) < 1e-9
        : v.every((x, i) => Math.abs(x - w[i]) < limit);
      const still = values.every((v) => same(v, values[0]));
      // 素の姿勢のままの部品は、ミキサーが元の値を使うので書かない。
      if (still && same(values[0], rest)) continue;
      tracks.push({ name, kind, keys: still ? [0] : reduce(values, kind, size), values });
    }
  }
  return { rig, tracks, frames, miss };
}

const lerp = (a, b, x) => a.map((v, i) => v + (b[i] - v) * x);
function error(kind, a, b, x, v) {
  const p = lerp(a, b, x);
  if (kind !== "quaternion") return Math.hypot(...p.map((y, i) => y - v[i]));
  const n = Math.hypot(...p);
  return 2 * Math.sqrt(Math.max(0, 2 - 2 * Math.min(1, Math.abs(
    p.reduce((s, y, i) => s + (y / n) * v[i], 0)))));
}
/** 見た目が変わらない範囲（回転0.06度・位置は体高の0.02%）でコマを間引く。 */
function reduce(values, kind, size) {
  const limit = kind === "quaternion" ? 0.06 * DEG : kind === "position" ? 2e-4 * size : 2e-4;
  const keep = new Set([0, values.length - 1]);
  const stack = [[0, values.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const e = error(kind, values[a], values[b], (i - a) / (b - a), values[i]);
      if (e > worst) [worst, at] = [e, i];
    }
    if (worst > limit) {
      keep.add(at);
      stack.push([a, at], [at, b]);
    }
  }
  return [...keep].sort((x, y) => x - y);
}

/** 骨の名前と動きだけのGLBにする。形・画像は入れない。 */
export function toIdleGlb(clipName, tracks, extras) {
  const names = [...new Set(tracks.map((track) => track.name))];
  const json = {
    asset: { version: "2.0", generator: "scripts/lobby-buddy-idle/build.mjs" },
    scene: 0,
    scenes: [{ nodes: names.map((_, i) => i) }],
    nodes: names.map((name) => ({ name })),
    animations: [{ name: clipName, channels: [], samplers: [], extras }],
    accessors: [],
    bufferViews: [],
    buffers: [],
  };
  const chunks = [];
  let offset = 0;
  const views = new Map();
  const add = (array, accessor) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    const id = accessor.type + accessor.componentType + bytes.toString("latin1");
    if (views.has(id)) return views.get(id);
    json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length });
    json.accessors.push({ bufferView: json.bufferViews.length - 1, ...accessor });
    const padded = Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)]);
    chunks.push(padded);
    offset += padded.length;
    views.set(id, json.accessors.length - 1);
    return json.accessors.length - 1;
  };
  const [animation] = json.animations;
  for (const { name, kind, keys, values } of tracks) {
    const times = Float32Array.from(keys, (k) => k / FPS);
    const input = add(times, {
      componentType: 5126, count: times.length, type: "SCALAR",
      min: [times[0]], max: [times.at(-1)],
    });
    const flat = keys.flatMap((k) => values[k]);
    const output = kind === "quaternion"
      ? add(Int16Array.from(flat, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)), {
          componentType: 5122, normalized: true, count: keys.length, type: "VEC4",
        })
      : add(Float32Array.from(flat), { componentType: 5126, count: keys.length, type: "VEC3" });
    animation.samplers.push({ input, output, interpolation: "LINEAR" });
    animation.channels.push({
      sampler: animation.samplers.length - 1,
      target: {
        node: names.indexOf(name),
        path: { position: "translation", quaternion: "rotation", scale: "scale" }[kind],
      },
    });
  }
  const bin = Buffer.concat(chunks);
  json.buffers.push({ byteLength: bin.length });
  return writeGlb(json, bin);
}
