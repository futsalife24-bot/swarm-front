// 使い方: node scripts/lobby-buddy-idle/build.mjs [id ...]
// 元のモデル（public/assets/lobby-buddy/*.glb）は読むだけで、書き換えない。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BUDDY_CAST } from "../../src/client/lobby/buddyCast.js";
import { bake, loadModel, toIdleGlb } from "./rig.mjs";
import { crossfadeLow, lowestMeter } from "./measure.mjs";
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
  const file = path.join(out, `${id}-idle.glb`);
  const write = (extras) => {
    const glb = toIdleGlb("Idle", tracks, extras);
    fs.writeFileSync(file, glb);
    return glb;
  };
  let glb = write({ marks: idle.marks });
  // 切り替え中に足が沈む体は、沈みの半分だけ持ち上げる（沈みと浮きを同じくらいに抑える）。
  if (buddy.genre !== "float") {
    const move = gltf.animations.find((clip) => clip.name === buddy.clip);
    const model = await loadModel(path.join(root, "public/assets/lobby-buddy", buddy.file));
    const low = crossfadeLow(model.scene, move, (await loadModel(file)).animations[0],
      buddy.genre, lowestMeter(model.scene, buddy.height));
    if (low < -0.005 * buddy.height)
      glb = write({ marks: idle.marks, lift: +(-low / 2).toFixed(4) });
  }
  total += glb.length;
  console.log(id, `${idle.seconds}秒`, `${tracks.length}本`, `${(glb.length / 1024).toFixed(1)}KB`,
    `足の届かなさ ${((miss / buddy.height) * 100).toFixed(3)}%`);
}
console.log(`合計 ${(total / 1024).toFixed(1)}KB`);
