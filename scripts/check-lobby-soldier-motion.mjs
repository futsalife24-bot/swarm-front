// node scripts/check-lobby-soldier-motion.mjs [dist]
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { prepareLobbySoldiers } from "./lobby-soldier-models.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const target = process.argv[2] ?? join(root, "public");
if (!process.argv[2]) prepareLobbySoldiers(root);

for (const [id, expected] of Object.entries({
  m1: "a852a3ae0461a43ee00aa4cd0c995fad3e74f0dd7f598eb30346248179ec6775",
  f1: "2f7cc82c35d2f45d3d54ea6bdff6d11fe82a2db23ef1a4b6cbb2d0a4c46ff77b",
})) {
  const source = readFileSync(join(root, "assets-src/lobby-v20b", id + "-standard.glb"));
  const packed = readFileSync(join(target, "assets/lobby", id + "-v20b.glb.bin"));
  assert(packed.length <= 25 * 1024 * 1024);
  const glb = gunzipSync(packed);
  assert(glb.equals(source), id + " 配信データとGLBの不一致");
  assert.equal(createHash("sha256").update(glb).digest("hex"), expected);
  const doc = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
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
  console.log(id, "配信", packed.length, "展開", glb.length, "SHA-256", expected);
}
