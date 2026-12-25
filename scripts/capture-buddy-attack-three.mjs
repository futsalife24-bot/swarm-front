/** Render texture-aware review poses without changing lobby playback. */

import { chromium } from "@playwright/test";

const origin = process.argv[2] ?? "http://127.0.0.1:5190";
const output = process.argv[3] ?? "docs/evidence/buddy-attack-prototype-20261225/three-contact-sheet.png";
const cases = [
  ["ゴーレム", "golem-walk.glb", "Attack_HeavyFist_Prototype"],
  ["ヘンガー", "henger-float.glb", "Attack_RadialPulse_Prototype"],
  ["ワーム", "worm-crawl.glb", "Attack_HeadLunge_Prototype"],
];

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1450, height: 900 }, deviceScaleFactor: 1 });
  await page.route("**/__attack_preview__", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Attack preview</title>" }),
  );
  await page.goto(`${origin}/__attack_preview__`);
  await page.evaluate(async (modelCases) => {
    const THREE = await import("/node_modules/.vite/deps/three.js");
    const { createGltfLoader } = await import("/src/client/gltf-loader.ts");
    const loader = createGltfLoader();
    const frames = [["開始", 0], ["溜め", 0.16], ["着弾", 0.3], ["反動", 0.55], ["復帰", 0.86]];
    document.body.style.cssText = "margin:0;background:#121a27;color:#f3f6fb;font:18px sans-serif";
    const grid = document.createElement("div");
    grid.style.cssText = "display:grid;grid-template-columns:120px repeat(5,250px);gap:8px;padding:12px";
    document.body.append(grid);
    grid.append(document.createElement("div"));
    for (const [label] of frames) {
      const heading = document.createElement("div");
      heading.textContent = label;
      heading.style.cssText = "text-align:center;height:30px";
      grid.append(heading);
    }
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(250, 245);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    for (const [name, file, clipName] of modelCases) {
      const response = await fetch(`/assets/lobby-buddy/${file}`);
      if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
      const gltf = await loader.parseAsync(await response.arrayBuffer(), "/assets/lobby-buddy/");
      const clip = gltf.animations.find((animation) => animation.name === clipName);
      if (!clip) throw new Error(`${file}: clip missing`);
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x384150);
      scene.add(new THREE.AmbientLight(0xffffff, 2.2));
      const sun = new THREE.DirectionalLight(0xffffff, 2.2);
      sun.position.set(4, 8, 6);
      scene.add(sun);
      scene.add(gltf.scene);
      const bounds = new THREE.Box3().setFromObject(gltf.scene);
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const radius = Math.max(size.x, size.y, size.z);
      const camera = new THREE.PerspectiveCamera(38, 250 / 245, 0.01, radius * 20);
      camera.position.set(center.x + radius * 1.5, center.y + radius * 0.55, center.z + radius * 1.5);
      camera.lookAt(center);
      const mixer = new THREE.AnimationMixer(gltf.scene);
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      const label = document.createElement("div");
      label.textContent = name;
      label.style.cssText = "display:flex;align-items:center;font-size:19px";
      grid.append(label);
      for (const [, time] of frames) {
        mixer.setTime(time);
        renderer.render(scene, camera);
        const image = document.createElement("img");
        image.src = renderer.domElement.toDataURL("image/png");
        image.width = 250;
        image.height = 245;
        grid.append(image);
      }
      mixer.stopAllAction();
      mixer.uncacheRoot(gltf.scene);
    }
    renderer.dispose();
  }, cases);
  await page.screenshot({ path: output, fullPage: true });
  console.log(output);
} finally {
  await browser.close();
}
