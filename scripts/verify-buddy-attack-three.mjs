/** Exercise prototype attack clips with the game's Three.js loader in Chrome. */

import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const origin = process.argv[2] ?? "http://127.0.0.1:5190";
const cases = [
  ["golem-walk.glb", "Attack_HeavyFist_Prototype"],
  ["henger-float.glb", "Attack_RadialPulse_Prototype"],
  ["worm-crawl.glb", "Attack_HeadLunge_Prototype"],
];

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await page.route("**/__attack_probe__", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>Attack clip probe</title>",
    }),
  );
  await page.goto(`${origin}/__attack_probe__`);
  const results = await page.evaluate(async (modelCases) => {
    const THREE = await import("/node_modules/.vite/deps/three.js");
    const { createGltfLoader } = await import("/src/client/gltf-loader.ts");
    const loader = createGltfLoader();
    const snapshot = (root) => {
      const poses = [];
      root.traverse((node) =>
        poses.push([
          ...node.position.toArray(),
          ...node.quaternion.toArray(),
          ...node.scale.toArray(),
        ]),
      );
      return poses;
    };
    const distance = (a, b) =>
      Math.max(...a.flatMap((pose, i) => pose.map((value, j) => Math.abs(value - b[i][j]))));
    const result = [];
    for (const [file, clipName] of modelCases) {
      const response = await fetch(`/assets/lobby-buddy/${file}`);
      if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
      const gltf = await loader.parseAsync(await response.arrayBuffer(), "/assets/lobby-buddy/");
      const clip = gltf.animations.find((animation) => animation.name === clipName);
      if (!clip) throw new Error(`${file}: missing ${clipName}`);
      const mixer = new THREE.AnimationMixer(gltf.scene);
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      mixer.update(0);
      const start = snapshot(gltf.scene);
      mixer.update(0.3);
      const impact = snapshot(gltf.scene);
      mixer.update(0.56);
      const end = snapshot(gltf.scene);
      result.push({
        file,
        clip: clip.name,
        duration: clip.duration,
        tracks: clip.tracks.length,
        objects: start.length,
        impactDelta: distance(start, impact),
        returnDelta: distance(start, end),
        finite: [...start, ...impact, ...end].every((pose) => pose.every(Number.isFinite)),
      });
      mixer.stopAllAction();
      mixer.uncacheRoot(gltf.scene);
    }
    return result;
  }, cases);
  assert.deepEqual(pageErrors, []);
  assert.equal(results.length, cases.length);
  for (const result of results) {
    assert.ok(result.finite, `${result.file}: non-finite transform`);
    assert.ok(Math.abs(result.duration - 0.86) < 1e-4, `${result.file}: duration`);
    assert.ok(result.impactDelta > 0.01, `${result.file}: no pose change`);
    assert.ok(result.returnDelta < 1e-3, `${result.file}: does not return to start`);
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
