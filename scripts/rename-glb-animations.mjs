#!/usr/bin/env node
// GLBのJSONチャンク内のアニメーション名だけを書き換えたコピーを作る。
// 使い方: node scripts/rename-glb-animations.mjs <入力.glb> <出力.glb> idle=Idle move=Follow skill=Display
// JSONチャンクは4バイト境界まで空白(0x20)で埋め直し、ヘッダーの全長とチャンク長を再計算する。
// BINチャンク以降はバイト列をそのまま写す。
import { readFileSync, writeFileSync } from "node:fs";

const [input, output, ...pairs] = process.argv.slice(2);
if (!input || !output || !pairs.length) {
  console.error(
    "使い方: node scripts/rename-glb-animations.mjs <入力.glb> <出力.glb> 旧名=新名 ...",
  );
  process.exit(2);
}
const renames = new Map(
  pairs.map((pair) => {
    const [from, to] = pair.split("=");
    if (!from || !to) throw Error(`改名の指定が不正です: ${pair}`);
    return [from, to];
  }),
);

const MAGIC = 0x46546c67; // "glTF"
const JSON_CHUNK = 0x4e4f534a; // "JSON"
const source = readFileSync(input);
if (source.readUInt32LE(0) !== MAGIC) throw Error("GLBではありません");
if (source.readUInt32LE(4) !== 2) throw Error("glTF 2.0のGLBだけに対応します");
if (source.readUInt32LE(8) !== source.length)
  throw Error("GLBヘッダーの全長が実ファイルと一致しません");
const jsonLength = source.readUInt32LE(12);
if (source.readUInt32LE(16) !== JSON_CHUNK)
  throw Error("先頭チャンクがJSONではありません");
const gltf = JSON.parse(
  source
    .subarray(20, 20 + jsonLength)
    .toString("utf8")
    .trimEnd(),
);
const rest = source.subarray(20 + jsonLength);

const seen = new Set();
for (const animation of gltf.animations ?? []) {
  const next = renames.get(animation.name);
  if (next) {
    seen.add(animation.name);
    animation.name = next;
  }
}
const missing = [...renames.keys()].filter((name) => !seen.has(name));
if (missing.length)
  throw Error(`入力に無いアニメーション名: ${missing.join(", ")}`);
const names = (gltf.animations ?? []).map((a) => a.name);
if (new Set(names).size !== names.length)
  throw Error(`改名後にアニメーション名が重複します: ${names.join(", ")}`);

let json = Buffer.from(JSON.stringify(gltf), "utf8");
const pad = (4 - (json.length % 4)) % 4;
if (pad) json = Buffer.concat([json, Buffer.alloc(pad, 0x20)]);
const header = Buffer.alloc(20);
header.writeUInt32LE(MAGIC, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(20 + json.length + rest.length, 8);
header.writeUInt32LE(json.length, 12);
header.writeUInt32LE(JSON_CHUNK, 16);
writeFileSync(output, Buffer.concat([header, json, rest]));
console.log(`${output}: ${names.join(", ")}`);
