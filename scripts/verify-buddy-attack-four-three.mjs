/**
 * Play the review-only attack clips through the game's own GLB loader and Three.js mixer.
 *   npm run dev -- --port 5190
 *   node scripts/verify-buddy-attack-four-three.mjs http://127.0.0.1:5190 out.json
 * CHROME_PATH picks a browser binary; otherwise the installed Chrome is used.
 */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { BUDDY_CAST } from "../src/client/lobby/buddyCast.js";

const origin = process.argv[2] ?? "http://127.0.0.1:5190";
const output = process.argv[3];
const cases = ["ham", "liger", "nendoro", "shinryu"].map((id) => {
  const { file, clip } = BUDDY_CAST.find((buddy) => buddy.id === id);
  return { id, file, move: clip };
});

const executablePath = process.env.CHROME_PATH;
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : { channel: "chrome" }),
  headless: true,
  args: [
    "--no-sandbox",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--in-process-gpu",
  ],
});
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await page.route("**/__attack_probe__", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>probe</title>",
    }),
  );
  await page.goto(`${origin}/__attack_probe__`);
  // A module served by Vite so that "three" resolves exactly as it does in the game.
  const results = await page.evaluate(async (models) => {
    const { createGltfLoader } = await import("/src/client/gltf-loader.ts");
    const source = await (await fetch("/src/client/gltf-loader.ts")).text();
    const addon = source.match(/"([^"]*GLTFLoader[^"]*)"/)[1];
    const inner = await (await fetch(addon)).text();
    const threeUrl =
      inner.match(/from\s*"([^"]*three[^"]*)"/)?.[1] ??
      "/node_modules/.vite/deps/three.js";
    const THREE = await import(
      new URL(threeUrl, new URL(addon, location.origin)).href
    ).then((m) =>
      m.AnimationMixer ? m : import("/node_modules/.vite/deps/three.js"),
    );
    const loader = createGltfLoader();
    const read = (root) => {
      const rows = [];
      root.traverse((n) =>
        rows.push([
          ...n.position.toArray(),
          ...n.quaternion.toArray(),
          ...n.scale.toArray(),
        ]),
      );
      return rows;
    };
    // q and -q are the same rotation, so compare quaternions with matching signs.
    const gap = (a, b) =>
      Math.max(
        ...a.flatMap((row, i) => {
          const other = b[i];
          const same =
            [3, 4, 5, 6].reduce((sum, j) => sum + row[j] * other[j], 0) < 0
              ? -1
              : 1;
          return row.map((v, j) =>
            Math.abs(v - (j > 2 && j < 7 ? same : 1) * other[j]),
          );
        }),
      );
    const finite = (rows) => rows.every((row) => row.every(Number.isFinite));
    const out = [];
    for (const { id, file, move } of models) {
      const data = await (
        await fetch(`/assets/lobby-buddy/${file}`)
      ).arrayBuffer();
      const gltf = await loader.parseAsync(data, "/assets/lobby-buddy/");
      const attack = gltf.animations.at(-1);
      const extras = gltf.parser.json.animations.at(-1).extras;
      const lobbyClip = gltf.animations.find((clip) => clip.name === move);
      const mixer = new THREE.AnimationMixer(gltf.scene);
      const rest = read(gltf.scene);
      const strike = mixer.clipAction(attack).setLoop(THREE.LoopOnce, 1);
      strike.clampWhenFinished = true;
      strike.play();
      mixer.update(0);
      const start = read(gltf.scene);
      mixer.update(extras.impactTimeSeconds);
      const impact = read(gltf.scene);
      mixer.update(attack.duration - extras.impactTimeSeconds);
      const end = read(gltf.scene);
      mixer.stopAllAction();
      // Move -> attack (0.10 s fade) -> move (0.15 s fade), 60 fps: nothing may jump or break.
      const walk = mixer.clipAction(lobbyClip).reset().play();
      mixer.update(0.2);
      let worst = 0;
      let ok = true;
      let last = read(gltf.scene);
      const tick = () => {
        mixer.update(1 / 60);
        const now = read(gltf.scene);
        ok &&= finite(now);
        worst = Math.max(worst, gap(now, last));
        last = now;
      };
      strike.reset().play();
      walk.crossFadeTo(strike, 0.1, false);
      const frames = Math.round((attack.duration - 0.15) * 60);
      for (let i = 0; i < frames; i++) tick();
      walk.reset().play();
      strike.crossFadeTo(walk, 0.15, false);
      for (let i = 0; i < 20; i++) tick();
      out.push({
        id,
        file,
        three: THREE.REVISION,
        lobbyStillPicks: lobbyClip.name,
        clip: attack.name,
        duration: attack.duration,
        impactSeconds: extras.impactTimeSeconds,
        tracks: attack.tracks.length,
        impactDelta: gap(start, impact),
        returnDelta: gap(start, end),
        startsFromRest: extras.startPose === "bind" ? gap(rest, start) : null,
        finite: finite(start) && finite(impact) && finite(end),
        fadeFinite: ok,
        fadeLargestNodeStep: worst,
      });
      mixer.uncacheRoot(gltf.scene);
    }
    return out;
  }, cases);
  assert.deepEqual(pageErrors, []);
  for (const [i, r] of results.entries()) {
    assert.equal(r.lobbyStillPicks, cases[i].move);
    assert.match(r.clip, /^Attack_.+_Prototype$/);
    assert.ok(r.finite && r.fadeFinite, `${r.file}: non-finite`);
    assert.ok(
      r.fadeLargestNodeStep < 0.3,
      `${r.file}: jump while switching clips`,
    );
    assert.ok(r.impactDelta > 0.05, `${r.file}: no pose change`);
    assert.ok(r.returnDelta < 1e-5, `${r.file}: does not return`);
    assert.ok(
      r.startsFromRest === null || r.startsFromRest < 1e-5,
      `${r.file}: start pose`,
    );
  }
  if (output) writeFileSync(output, `${JSON.stringify(results, null, 2)}\n`);
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
