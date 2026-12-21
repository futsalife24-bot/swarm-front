// node scripts/check-lobby-soldier-motion.mjs [dist]
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { prepareLobbySoldier } from "./lobby-soldier-models.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const target = process.argv[2] ?? join(root, "public");
if (!process.argv[2]) prepareLobbySoldier(root);

const lobby = join(target, "assets/lobby");
assert.deepEqual(readdirSync(lobby).filter((name) => name.endsWith(".glb.bin")), [
  "m1-v20b.glb.bin",
]);
const source = readFileSync(join(root, "assets-src/lobby-v20b/m1-standard.glb"));
const packed = readFileSync(join(lobby, "m1-v20b.glb.bin"));
assert(packed.length <= 25 * 1024 * 1024);
const glb = gunzipSync(packed);
assert(glb.equals(source), "M1 配信データとGLBの不一致");
const hash = createHash("sha256").update(glb).digest("hex");
assert.equal(hash, "9de1a9db62458469fa0428845f6ce824d3c86b84cb91d37302db172acae2b9ff");
const doc = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
const morphs = doc.meshes.flatMap((mesh) => mesh.primitives.map((p) => p.targets.length));
assert.deepEqual(morphs, [53, 53]);
assert.equal(doc.animations.length, 47);
assert.equal(doc.skins[0].joints.length, 61);
for (const name of ["Squat", "SitDown", "StandUp"]) {
  const clip = doc.animations.find((a) => a.name === "Lobby_" + name);
  assert(clip.extras.anticipationSec > 0);
  assert(clip.channels.some((ch) => ch.target.path === "weights"));
  if (name !== "Squat") {
    assert.deepEqual(clip.extras.seatTop, [0, 0.46, 0.453]);
    assert.deepEqual(clip.extras.seatSizeXZ, [0.64, 0.42]);
  }
}
console.log("M1 配信", packed.length, "展開", glb.length, "SHA-256", hash);
console.log("クリップ", doc.animations.length, "関節", doc.skins[0].joints.length, "モーフ", morphs);
