/** Render all 34 current lobby rigs as visual context for motion design. */

import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const origin = process.argv[2] ?? "http://127.0.0.1:5190";
const output = process.argv[3] ?? "docs/evidence/buddy-attack-prototype-20261225/roster-contact-sheet.png";
const roster = JSON.parse(
  readFileSync("docs/evidence/buddy-attack-prototype-20261225/rig-inventory.json", "utf8"),
);
if (roster.length !== 34) throw new Error("Expected 34 buddy rigs");

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1460, height: 1720 }, deviceScaleFactor: 1 });
  await page.route("**/__buddy_roster__", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Buddy rigs</title>" }),
  );
  await page.goto(`${origin}/__buddy_roster__`);
  await page.evaluate(async () => {
    const THREE = await import("/node_modules/.vite/deps/three.js");
    const { createGltfLoader } = await import("/src/client/gltf-loader.ts");
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(218, 208);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.body.style.cssText = "margin:0;background:#121a27;color:#f3f6fb;font:15px sans-serif";
    const grid = document.createElement("div");
    grid.style.cssText = "display:grid;grid-template-columns:repeat(6,226px);gap:10px;padding:10px";
    document.body.append(grid);
    window.__rigReview = {
      THREE,
      loader: createGltfLoader(),
      renderer,
      grid,
    };
  });
  for (const [index, row] of roster.entries()) {
    await page.evaluate(async (item) => {
      const { THREE, loader, renderer, grid } = window.__rigReview;
      const response = await fetch(`/assets/lobby-buddy/${item.file}`);
      if (!response.ok) throw new Error(`${item.file}: HTTP ${response.status}`);
      const gltf = await loader.parseAsync(await response.arrayBuffer(), "/assets/lobby-buddy/");
      const clip = gltf.animations.find((animation) => animation.name === item.baseClip);
      if (!clip) throw new Error(`${item.file}: missing ${item.baseClip}`);
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x384150);
      scene.add(new THREE.AmbientLight(0xffffff, 2.2));
      const sun = new THREE.DirectionalLight(0xffffff, 2.2);
      sun.position.set(4, 8, 6);
      scene.add(sun);
      scene.add(gltf.scene);
      const mixer = new THREE.AnimationMixer(gltf.scene);
      mixer.clipAction(clip).play();
      mixer.update(clip.duration > 0.25 ? 0.25 : 0);
      const bounds = new THREE.Box3().setFromObject(gltf.scene);
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const radius = Math.max(size.x, size.y, size.z, 0.1);
      const camera = new THREE.PerspectiveCamera(38, 218 / 208, 0.01, radius * 20);
      camera.position.set(center.x + radius * 1.5, center.y + radius * 0.55, center.z + radius * 1.5);
      camera.lookAt(center);
      renderer.render(scene, camera);
      const card = document.createElement("div");
      card.style.cssText = "height:244px;background:#202938;padding:4px";
      const image = document.createElement("img");
      image.src = renderer.domElement.toDataURL("image/png");
      image.width = 218;
      image.height = 208;
      card.append(image);
      const caption = document.createElement("div");
      caption.textContent = `${item.name}　${item.genre}　${item.skins ? "骨" : "非骨"}`;
      card.append(caption);
      grid.append(card);
      mixer.stopAllAction();
      mixer.uncacheRoot(gltf.scene);
      gltf.scene.traverse((node) => {
        if (node.geometry) node.geometry.dispose();
        for (const material of Array.isArray(node.material) ? node.material : node.material ? [node.material] : []) {
          for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
          material.dispose();
        }
      });
    }, row);
    console.log(`${index + 1}/34 ${row.id}`);
  }
  await page.screenshot({ path: output, fullPage: true });
  console.log(output);
} finally {
  await browser.close();
}
