// 使い方: node scripts/lobby-buddy-idle/build.mjs [id ...]
// 元のモデル（public/assets/lobby-buddy/*.glb）は読むだけで、書き換えない。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BUDDY_CAST } from "../../src/client/lobby/buddyCast.js";
import { bake, loadModel, toIdleGlb } from "./rig.mjs";
import { IDLES } from "./motions.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = process.env.IDLE_OUT ?? path.join(root, "public/assets/lobby-buddy-idle");
fs.mkdirSync(out, { recursive: true });
const wanted = process.argv.slice(2);
let total = 0;
for (const [id, idle] of Object.entries(IDLES)) {
  if (wanted.length && !wanted.includes(id)) continue;
  const buddy = BUDDY_CAST.find((entry) => entry.id === id);
  const gltf = await loadModel(path.join(root, "public/assets/lobby-buddy", buddy.file));
  const { tracks, miss } = bake(gltf, { id, size: buddy.height, ...idle });
  const glb = toIdleGlb("Idle", tracks);
  fs.writeFileSync(path.join(out, `${id}-idle.glb`), glb);
  total += glb.length;
  console.log(id, `${idle.seconds}秒`, `${tracks.length}本`, `${(glb.length / 1024).toFixed(1)}KB`,
    `足の届かなさ ${((miss / buddy.height) * 100).toFixed(3)}%`);
}
console.log(`合計 ${(total / 1024).toFixed(1)}KB`);
