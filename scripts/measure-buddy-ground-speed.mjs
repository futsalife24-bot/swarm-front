#!/usr/bin/env node
// バディGLBの移動クリップ（既定 Follow）から「宣言地面速度」を実測する。
// 使い方: node scripts/measure-buddy-ground-speed.mjs <GLB> [クリップ名=Follow] [--json]
//
// 考え方（§M3残差）: その場で足踏みする移動クリップでは、接地している部分は
// 接地中に後ろへ流れる。その流れの速さ＝地面速度（再生等倍で足が滑らない移動速度）。
// ヒトミのように脚の骨を持たない素材もあるため、骨ではなくスキニング後の頂点を使う。
//
// 手順:
// 1. GLB を読み、クリップを fps(既定120) で標本化してCPUスキニングし、全頂点のワールド座標を得る。
// 2. 全周期の最下点（床）から contact(既定 体高の1.5%) 以内の頂点を「接地」とみなす。
// 3. 接地が連続している頂点について、その区間の前方軸（素材の前方 +Z）の変位を追う。
//    区間ごとの後退量 / 区間長 が接地中の流れの速さ。頂点数と区間長で重み付けした平均を取る。
// 4. 周期（姿勢が元へ戻る最短の整数分割）を求め、「1周期あたりの進み（歩幅×歩数）」
//    = 地面速度 × 周期長 を出す。歩数は接地部の重心が前へ振り出される回数。
// 体高はレスト姿勢（Idle の0秒）の最高点 - 最低点を使う。
// 結果は H/s（体高あたり）でも出す。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Matrix4, Quaternion, Vector3 } from "three";

export function readGlb(buffer) {
  if (buffer.readUInt32LE(0) !== 0x46546c67) throw Error("GLBではありません");
  const jsonLength = buffer.readUInt32LE(12);
  const gltf = JSON.parse(
    buffer.subarray(20, 20 + jsonLength).toString("utf8"),
  );
  const binStart = 20 + jsonLength + 8;
  const binLength = buffer.readUInt32LE(20 + jsonLength);
  const bin = buffer.subarray(binStart, binStart + binLength);
  return { gltf, bin };
}

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const TYPES = {
  5120: [1, (v, o) => v.getInt8(o), 127],
  5121: [1, (v, o) => v.getUint8(o), 255],
  5122: [2, (v, o) => v.getInt16(o, true), 32767],
  5123: [2, (v, o) => v.getUint16(o, true), 65535],
  5125: [4, (v, o) => v.getUint32(o, true), 4294967295],
  5126: [4, (v, o) => v.getFloat32(o, true), 1],
};
function accessor(gltf, bin, index) {
  const a = gltf.accessors[index];
  const view = gltf.bufferViews[a.bufferView];
  const [size, read, max] = TYPES[a.componentType];
  const n = COMPONENTS[a.type];
  const stride = view.byteStride ?? size * n;
  const base = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const out = new Array(a.count);
  for (let i = 0; i < a.count; i++) {
    const row = new Array(n);
    for (let j = 0; j < n; j++) {
      const raw = read(dv, base + i * stride + j * size);
      row[j] = a.normalized && a.componentType !== 5126 ? raw / max : raw;
    }
    out[i] = row;
  }
  return out;
}

function sampler(gltf, bin, s) {
  const times = accessor(gltf, bin, s.input).map((r) => r[0]);
  let values = accessor(gltf, bin, s.output);
  if (s.interpolation === "CUBICSPLINE")
    values = values.filter((_, i) => i % 3 === 1); // 接線を捨て値だけ使う
  return { times, values, interpolation: s.interpolation ?? "LINEAR" };
}
function sample(track, path, t) {
  const { times, values, interpolation } = track;
  if (t <= times[0]) return values[0];
  if (t >= times[times.length - 1]) return values[values.length - 1];
  let i = 0;
  while (times[i + 1] < t) i++;
  if (interpolation === "STEP") return values[i];
  const u = (t - times[i]) / (times[i + 1] - times[i]);
  if (path === "rotation") {
    const q = new Quaternion(...values[i]).slerp(
      new Quaternion(...values[i + 1]),
      u,
    );
    return [q.x, q.y, q.z, q.w];
  }
  return values[i].map((v, k) => v + (values[i + 1][k] - v) * u);
}

export function makePoser(gltf, bin, clip) {
  const tracks = new Map();
  for (const c of clip?.channels ?? []) {
    if (!["translation", "rotation", "scale"].includes(c.target.path)) continue;
    tracks.set(
      `${c.target.node}:${c.target.path}`,
      sampler(gltf, bin, clip.samplers[c.sampler]),
    );
  }
  const parents = new Map();
  gltf.nodes.forEach((n, i) =>
    (n.children ?? []).forEach((c) => parents.set(c, i)),
  );
  return (t) => {
    const local = gltf.nodes.map((n, i) => {
      const get = (path, fallback) =>
        tracks.has(`${i}:${path}`)
          ? sample(tracks.get(`${i}:${path}`), path, t)
          : (n[path] ?? fallback);
      if (n.matrix) return new Matrix4().fromArray(n.matrix);
      return new Matrix4().compose(
        new Vector3(...get("translation", [0, 0, 0])),
        new Quaternion(...get("rotation", [0, 0, 0, 1])),
        new Vector3(...get("scale", [1, 1, 1])),
      );
    });
    const world = new Array(gltf.nodes.length);
    const resolve = (i) => {
      if (world[i]) return world[i];
      const p = parents.get(i);
      world[i] =
        p === undefined
          ? local[i].clone()
          : resolve(p).clone().multiply(local[i]);
      return world[i];
    };
    gltf.nodes.forEach((_, i) => resolve(i));
    return world;
  };
}

export function skinnedVertices(gltf, bin, clipName, times) {
  const clip = gltf.animations.find((a) => a.name === clipName);
  if (clipName && !clip) throw Error(`クリップがありません: ${clipName}`);
  const pose = makePoser(gltf, bin, clip);
  const meshes = gltf.nodes
    .map((n, i) => ({ n, i }))
    .filter(({ n }) => n.mesh !== undefined);
  const prepared = meshes.flatMap(({ n, i }) =>
    gltf.meshes[n.mesh].primitives.map((p) => ({
      node: i,
      skin: n.skin !== undefined ? gltf.skins[n.skin] : undefined,
      position: accessor(gltf, bin, p.attributes.POSITION),
      joints:
        p.attributes.JOINTS_0 !== undefined
          ? accessor(gltf, bin, p.attributes.JOINTS_0)
          : undefined,
      weights:
        p.attributes.WEIGHTS_0 !== undefined
          ? accessor(gltf, bin, p.attributes.WEIGHTS_0)
          : undefined,
    })),
  );
  for (const p of prepared)
    if (p.skin)
      p.ibm = accessor(gltf, bin, p.skin.inverseBindMatrices).map((m) =>
        new Matrix4().fromArray(m),
      );
  return times.map((t) => {
    const world = pose(t);
    const out = [];
    const v = new Vector3();
    for (const p of prepared) {
      const joint = p.skin?.joints.map((j, k) =>
        world[j].clone().multiply(p.ibm[k]),
      );
      for (let k = 0; k < p.position.length; k++) {
        if (!joint) {
          v.fromArray(p.position[k]).applyMatrix4(world[p.node]);
          out.push(v.x, v.y, v.z);
          continue;
        }
        let x = 0,
          y = 0,
          z = 0;
        for (let m = 0; m < 4; m++) {
          const w = p.weights[k][m];
          if (!w) continue;
          v.fromArray(p.position[k]).applyMatrix4(joint[p.joints[k][m]]);
          x += v.x * w;
          y += v.y * w;
          z += v.z * w;
        }
        out.push(x, y, z);
      }
    }
    return Float64Array.from(out);
  });
}

export function measureGroundSpeed(
  buffer,
  clipName = "Follow",
  fps = 120,
  contact = 0.015,
) {
  const { gltf, bin } = readGlb(buffer);
  const clip = gltf.animations.find((a) => a.name === clipName);
  if (!clip) throw Error(`クリップがありません: ${clipName}`);
  const duration = Math.max(
    ...clip.samplers.map((s) => gltf.accessors[s.input].max[0]),
  );
  // 体高: レスト姿勢（Idle の0秒、なければ素の姿勢）の最高点 - 最低点。
  const rest = skinnedVertices(
    gltf,
    bin,
    gltf.animations.some((a) => a.name === "Idle") ? "Idle" : undefined,
    [0],
  )[0];
  let restMin = Infinity,
    restMax = -Infinity;
  for (let k = 1; k < rest.length; k += 3) {
    restMin = Math.min(restMin, rest[k]);
    restMax = Math.max(restMax, rest[k]);
  }
  const height = restMax - restMin;
  const frames = Math.round(duration * fps);
  const times = Array.from(
    { length: frames + 1 },
    (_, i) => (i / frames) * duration,
  );
  const verts = skinnedVertices(gltf, bin, clipName, times);
  const count = verts[0].length / 3;
  let floor = Infinity;
  for (const f of verts)
    for (let k = 1; k < f.length; k += 3) floor = Math.min(floor, f[k]);
  const eps = contact * height;
  const dt = duration / frames;
  // 区間 = 同じ頂点が連続して接地しているフレーム列。ループ境界は跨がない（端の区間は短く出るだけ）。
  let weighted = 0,
    weight = 0,
    lateral = 0;
  const intervals = [];
  for (let k = 0; k < count; k++) {
    let start = -1;
    for (let f = 0; f <= frames + 1; f++) {
      const down = f <= frames && verts[f][k * 3 + 1] <= floor + eps;
      if (down && start < 0) start = f;
      if (!down && start >= 0) {
        const end = f - 1;
        if (end - start >= 2) {
          const span = (end - start) * dt;
          const dz = verts[end][k * 3 + 2] - verts[start][k * 3 + 2];
          const dx = verts[end][k * 3] - verts[start][k * 3];
          intervals.push({
            vertex: k,
            start: start * dt,
            end: end * dt,
            dz,
            dx,
          });
          // 前方+Z。接地中は後ろ（-Z）へ流れるので、-dz/span が地面速度。
          weighted += -dz;
          weight += span;
          lateral += Math.abs(dx);
        }
        start = -1;
      }
    }
  }
  const speed = weight > 0 ? weighted / weight : 0;
  // 接地している時間帯（いずれかの頂点が接地）の割合と、周期あたりの進み。
  const contactFrames = verts.filter((f) => {
    for (let k = 1; k < f.length; k += 3) if (f[k] <= floor + eps) return true;
    return false;
  }).length;
  // 歩数: 接地頂点群の重心z が後退→前方へ戻る（離地して振り出す）回数。
  const centroidZ = verts.map((f) => {
    let s = 0,
      n = 0;
    for (let k = 0; k < count; k++)
      if (f[k * 3 + 1] <= floor + eps) {
        s += f[k * 3 + 2];
        n++;
      }
    return n ? s / n : NaN;
  });
  let steps = 0;
  for (let f = 1; f < centroidZ.length; f++)
    if (
      Number.isFinite(centroidZ[f]) &&
      Number.isFinite(centroidZ[f - 1]) &&
      centroidZ[f] - centroidZ[f - 1] > eps * 2
    )
      steps++;
  // 周期: 姿勢（最高点と全頂点のz重心）が最初に元へ戻るずれ。クリップ内に何周期あるかを知るため。
  const signature = verts.map((f) => {
    let top = -Infinity,
      z = 0;
    for (let k = 0; k < f.length; k += 3) {
      top = Math.max(top, f[k + 1]);
      z += f[k + 2];
    }
    return [top, (z / count) * 3];
  });
  let cyclePeriod = duration;
  for (let lag = Math.max(1, Math.round(0.1 * fps)); lag < frames; lag++) {
    if (frames % lag) continue; // ループするクリップを整数周期で割り切る
    let err = 0;
    for (let f = 0; f + lag <= frames; f++)
      err = Math.max(
        err,
        Math.abs(signature[f][0] - signature[f + lag][0]),
        Math.abs(signature[f][1] - signature[f + lag][1]),
      );
    if (err < 1e-3 * height) {
      cyclePeriod = lag * dt;
      break;
    }
  }
  const advance = speed * cyclePeriod;
  return {
    clip: clipName,
    duration,
    fps,
    vertices: count,
    height,
    floor,
    contactThreshold: eps,
    contactRatio: contactFrames / (frames + 1),
    intervals: intervals.length,
    meanLateralSlip: intervals.length ? lateral / intervals.length : 0,
    groundSpeed: speed,
    groundSpeedH: speed / height,
    cyclePeriod,
    advancePerCycle: advance,
    stepsPerCycle: Math.round((steps * cyclePeriod) / duration),
    strideLength: steps ? advance / steps : advance,
  };
}

const isMain =
  !!process.argv[1] &&
  resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);
if (isMain) {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const positional = args.filter((a) => !a.startsWith("--"));
  const option = (name, fallback) => {
    const hit = args.find((a) => a.startsWith(`--${name}=`));
    return hit ? Number(hit.split("=")[1]) : fallback;
  };
  const [file, clipName = "Follow"] = positional;
  if (!file) {
    console.error(
      "使い方: node scripts/measure-buddy-ground-speed.mjs <GLB> [クリップ名] [--json] [--fps=120] [--contact=0.015]",
    );
    process.exit(2);
  }
  const FPS = option("fps", 120);
  const CONTACT = option("contact", 0.015); // 体高比
  const result = measureGroundSpeed(readFileSync(file), clipName, FPS, CONTACT);
  if (json) console.log(JSON.stringify(result, null, 2));
  else
    for (const [k, v] of Object.entries(result))
      console.log(`${k}: ${typeof v === "number" ? +v.toFixed(5) : v}`);
}
