// 遠距離用の低ポリ側インデックスを、本番の敵 GLB から作る（LOD 用）。
//
//   node scripts/build-enemy-lod.mjs [--check]
//
// 頂点・法線・UV・スキン重み・骨・アニメーションは元の GLB をそのまま共有し、
// 三角形のインデックスだけを meshoptimizer の簡略化で間引く。結果は meshopt の
// インデックス符号化（EXT_meshopt_compression と同じ TRIANGLES 符号）で
// src/client/enemy-lod-data.ts に書き出し、ゲーム側は既に同梱している
// three の MeshoptDecoder で復号する。新しい配信ファイルは増やさない。
// --check は生成物が現在の GLB と設定から再生成した内容と一致するかだけを確かめる。
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { MeshoptEncoder } from "meshoptimizer/encoder";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { parseGlb } from "./inspect-enemy-glb.mjs";

// 対象と段の比率（元の三角形数に対する目標）。決定根拠は計測記録を参照。
// HARROW はモデルの作り直し中で造形が未確定のため対象外（常に元のモデル）。
export const LOD_TARGETS = {
  pleat: [0.3],
  leaper: [0.3],
  hound: [0.4],
};
const OUTPUT = "src/client/enemy-lod-data.ts";
const motionSource = readFileSync("src/client/enemy-motion-assets.ts", "utf8");
const fileOf = (name) => {
  const m = motionSource.match(new RegExp(`\\b${name}:\\s*\\n?\\s*"([^"]+)"`));
  if (!m) throw new Error(`no motion file for ${name}`);
  return m[1];
};

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
function viewBytes(json, bin, index) {
  const view = json.bufferViews[index];
  const ext = view.extensions?.EXT_meshopt_compression;
  if (!ext)
    return bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  const out = new Uint8Array(ext.count * ext.byteStride);
  const source = bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength);
  MeshoptDecoder.decodeGltfBuffer(out, ext.count, ext.byteStride, source, ext.mode, ext.filter ?? "NONE");
  return out;
}
function readAccessor(json, bin, index) {
  const a = json.accessors[index];
  const view = json.bufferViews[a.bufferView];
  const bytes = viewBytes(json, bin, a.bufferView);
  const n = COMPONENTS[a.type];
  const size = SIZE[a.componentType];
  const stride = view.byteStride ?? view.extensions?.EXT_meshopt_compression?.byteStride ?? n * size;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(a.count * n);
  const read = {
    5126: (o) => dv.getFloat32(o, true),
    5125: (o) => dv.getUint32(o, true),
    5123: (o) => dv.getUint16(o, true) / (a.normalized ? 65535 : 1),
    5122: (o) => Math.max(dv.getInt16(o, true) / (a.normalized ? 32767 : 1), -1),
    5121: (o) => dv.getUint8(o) / (a.normalized ? 255 : 1),
    5120: (o) => Math.max(dv.getInt8(o) / (a.normalized ? 127 : 1), -1),
  }[a.componentType];
  for (let i = 0; i < a.count; i++)
    for (let c = 0; c < n; c++) out[i * n + c] = read((a.byteOffset ?? 0) + i * stride + c * size);
  return out;
}

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const assets = {};
const report = [];
for (const [name, ratios] of Object.entries(LOD_TARGETS)) {
  const url = fileOf(name);
  const bytes = readFileSync("public/" + url.split("?")[0]);
  const { json, bin } = parseGlb(bytes);
  const meshes = [];
  // three の GLTFLoader と同じ順（メッシュ定義順・プリミティブ順）で並べ、
  // 実行時は頂点数とインデックス数の組で照合する。
  for (const mesh of json.meshes)
    for (const p of mesh.primitives) {
      if (p.indices === undefined || (p.mode ?? 4) !== 4) throw new Error(`${name}: non-indexed primitive`);
      const positions = readAccessor(json, bin, p.attributes.POSITION);
      const indices = Uint32Array.from(readAccessor(json, bin, p.indices));
      const vertices = positions.length / 3;
      // 法線と UV を形の判定に含め、継ぎ目と陰影の崩れを抑える。
      const normal = p.attributes.NORMAL !== undefined ? readAccessor(json, bin, p.attributes.NORMAL) : null;
      const uv = p.attributes.TEXCOORD_0 !== undefined ? readAccessor(json, bin, p.attributes.TEXCOORD_0) : null;
      const width = (normal ? 3 : 0) + (uv ? 2 : 0);
      const attributes = new Float32Array(vertices * Math.max(1, width));
      for (let v = 0; v < vertices; v++) {
        let k = v * Math.max(1, width);
        if (normal) for (let c = 0; c < 3; c++) attributes[k++] = normal[v * 3 + c];
        if (uv) for (let c = 0; c < 2; c++) attributes[k++] = uv[v * 2 + c];
      }
      const weights = [...(normal ? [0.5, 0.5, 0.5] : []), ...(uv ? [1, 1] : [])];
      const levels = ratios.map((ratio) => {
        const target = Math.max(3, Math.floor((indices.length * ratio) / 3) * 3);
        const [lod, error] = width
          ? MeshoptSimplifier.simplifyWithAttributes(indices, positions, 3, attributes, width, weights, null, target, 0.05, ["Permissive"])
          : MeshoptSimplifier.simplify(indices, positions, 3, target, 0.05);
        const size = vertices > 65535 ? 4 : 2;
        const typed = size === 2 ? Uint16Array.from(lod) : Uint32Array.from(lod);
        const encoded = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(typed.buffer), typed.length, size);
        // 符号化の往復で三角形が変わらないことを確かめる（回転は同一三角形として許容）。
        const back = new Uint8Array(typed.byteLength);
        MeshoptDecoder.decodeGltfBuffer(back, typed.length, size, encoded, "TRIANGLES", "NONE");
        const b = size === 2 ? new Uint16Array(back.buffer) : new Uint32Array(back.buffer);
        for (let t = 0; t < typed.length; t += 3)
          if (![0, 1, 2].some((r) => typed[t] === b[t + r] && typed[t + 1] === b[t + ((r + 1) % 3)] && typed[t + 2] === b[t + ((r + 2) % 3)]))
            throw new Error(`${name}: index round trip mismatch`);
        return { ratio, count: lod.length, size, error: +error.toFixed(4), data: Buffer.from(encoded).toString("base64") };
      });
      // 対称な部品は頂点数が同じなので、座標の合計（実行時と同じ順に倍精度で加算）も照合に使う。
      let sum = 0;
      for (let i = 0; i < positions.length; i++) sum += positions[i];
      meshes.push({ vertices, indices: indices.length, sum: +sum.toFixed(2), levels });
      report.push({ name, mesh: mesh.name ?? "", vertices, triangles: indices.length / 3, lod: levels.map((l) => `${l.count / 3} (${((l.count / indices.length) * 100).toFixed(0)}%, err ${l.error})`) });
    }
  const pairs = meshes.map((m) => `${m.vertices}:${m.indices}:${m.sum}`);
  if (new Set(pairs).size !== pairs.length) throw new Error(`${name}: ambiguous primitive match`);
  assets[name] = {
    file: url,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    ratios,
    meshes: meshes.map((m) => ({ vertices: m.vertices, indices: m.indices, sum: m.sum, levels: m.levels.map(({ count, size, data }) => ({ count, size, data })) })),
  };
}
const text =
  "// 生成ファイル: node scripts/build-enemy-lod.mjs（手で編集しない）。\n" +
  "// 本番の敵 GLB と同じ頂点を使う遠距離用インデックス（meshopt 符号）。\n" +
  "export type EnemyLodLevel = { count: number; size: 2 | 4; data: string };\n" +
  "export type EnemyLodAsset = {\n  file: string;\n  sha256: string;\n  ratios: readonly number[];\n" +
  "  meshes: readonly {\n    vertices: number;\n    indices: number;\n    sum: number;\n    levels: readonly EnemyLodLevel[];\n  }[];\n};\n" +
  "export const ENEMY_LOD_DATA: Partial<Record<string, EnemyLodAsset>> = " +
  JSON.stringify(assets, null, 1) +
  ";\n";
if (process.argv.includes("--check")) {
  const current = readFileSync(OUTPUT, "utf8");
  if (current.replace(/\r\n/g, "\n") !== text) {
    console.error(`${OUTPUT} is stale: run node scripts/build-enemy-lod.mjs`);
    process.exit(1);
  }
  console.log("enemy LOD data is current");
} else {
  writeFileSync(OUTPUT, text);
  console.table(report);
  console.log(`${OUTPUT}: ${text.length} bytes`);
}
