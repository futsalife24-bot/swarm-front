/** Render the selected four attack clips and compare Liger A with its PR starting point.
 *
 * npm run dev -- --port 5190
 * node scripts/record-buddy-attack-selected.mjs http://127.0.0.1:5190 \
 *   docs/evidence/buddy-attack-four-20261225 81f91f784d3f6289b11c847e592db6a0b7064094
 */
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const origin = process.argv[2];
const outputDir = process.argv[3];
const beforeRef = process.argv[4];
if (!origin || !outputDir || !beforeRef) {
  throw new Error(
    "origin, output directory, and Liger-before revision are required",
  );
}
mkdirSync(outputDir, { recursive: true });
const before = execFileSync(
  "git",
  ["show", `${beforeRef}:public/assets/lobby-buddy/liger-walk.glb`],
  { maxBuffer: 16 * 1024 * 1024 },
);

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--no-sandbox",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
let sheet;
let frames;
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.route("**/__attack_preview__", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>attack preview</title>",
    }),
  );
  await page.route("**/__before_liger.glb", (route) =>
    route.fulfill({
      status: 200,
      contentType: "model/gltf-binary",
      body: before,
    }),
  );
  await page.goto(`${origin}/__attack_preview__`);
  ({ sheet, frames } = await page.evaluate(async () => {
    const { createGltfLoader } = await import("/src/client/gltf-loader.ts");
    const source = await (await fetch("/src/client/gltf-loader.ts")).text();
    const addon = source.match(/"([^"]*GLTFLoader[^"]*)"/)[1];
    const inner = await (await fetch(addon)).text();
    const threeUrl =
      inner.match(/from\s*"([^"]*three[^"]*)"/)?.[1] ??
      "/node_modules/.vite/deps/three.js";
    const THREE = await import(
      new URL(threeUrl, new URL(addon, location.origin)).href
    ).then((module) =>
      module.AnimationMixer
        ? module
        : import("/node_modules/.vite/deps/three.js"),
    );
    const loader = createGltfLoader();

    async function model(id, url, side = false) {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      const gltf = await loader.parseAsync(
        await response.arrayBuffer(),
        location.origin + "/assets/lobby-buddy/",
      );
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x121c29);
      scene.add(new THREE.AmbientLight(0xffffff, 1.5));
      const sun = new THREE.DirectionalLight(0xffffff, 2.1);
      sun.position.set(3, 8, 5);
      scene.add(sun);
      const fill = new THREE.DirectionalLight(0x7fdaff, 0.7);
      fill.position.set(-4, 3, -2);
      scene.add(fill);
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(20, 20),
        new THREE.MeshStandardMaterial({ color: 0x697586, roughness: 1 }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.008;
      scene.add(floor);
      const grid = new THREE.GridHelper(20, 40, 0x9eabbc, 0x8392a6);
      grid.position.y = -0.005;
      grid.material.transparent = true;
      grid.material.opacity = 0.18;
      scene.add(grid);
      scene.add(gltf.scene);
      const attack = gltf.animations.at(-1);
      const extras = gltf.parser.json.animations.at(-1).extras;
      const mixer = new THREE.AnimationMixer(gltf.scene);
      mixer.clipAction(attack).setLoop(THREE.LoopOnce, 1).play();
      const bounds = new THREE.Box3();
      for (const time of [
        0,
        extras.anticipationEndSeconds,
        extras.impactTimeSeconds,
        attack.duration,
      ]) {
        mixer.setTime(Math.min(time, attack.duration - 1e-5));
        gltf.scene.updateMatrixWorld(true);
        bounds.union(new THREE.Box3().setFromObject(gltf.scene, true));
      }
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
      });
      renderer.setPixelRatio(1);
      renderer.setSize(400, 290, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
      const aim = side
        ? new THREE.Vector3(1, 0.24, 0.04)
        : new THREE.Vector3(1, 0.32, 0.72);
      return {
        id,
        scene,
        attack,
        extras,
        mixer,
        bounds,
        renderer,
        camera,
        aim,
      };
    }

    const selected = [
      await model("ハムA", "/assets/lobby-buddy/ham-walk.glb"),
      await model("ライガーA", "/assets/lobby-buddy/liger-walk.glb", true),
      await model("ネンドロ", "/assets/lobby-buddy/nendoro-crawl.glb"),
      await model("シンリュウB", "/assets/lobby-buddy/shinryu-float.glb"),
    ];
    const oldLiger = await model("旧ライガーA", "/__before_liger.glb", true);
    const newLiger = selected[1];
    const compareBounds = oldLiger.bounds.clone().union(newLiger.bounds);

    function view(item, bounds = item.bounds, width = 400, height = 290) {
      const center = bounds.getCenter(new THREE.Vector3());
      const aspect = width / height;
      item.camera.position
        .copy(center)
        .add(item.aim.clone().normalize().multiplyScalar(8));
      item.camera.lookAt(center);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(
        item.camera.quaternion,
      );
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(
        item.camera.quaternion,
      );
      let halfWidth = 0;
      let halfHeight = 0;
      for (const x of [bounds.min.x, bounds.max.x])
        for (const y of [bounds.min.y, bounds.max.y])
          for (const z of [bounds.min.z, bounds.max.z]) {
            const corner = new THREE.Vector3(x, y, z).sub(center);
            halfWidth = Math.max(halfWidth, Math.abs(corner.dot(right)));
            halfHeight = Math.max(halfHeight, Math.abs(corner.dot(up)));
          }
      const span = Math.max(halfHeight * 2, (halfWidth * 2) / aspect) * 1.18;
      item.camera.left = (-span * aspect) / 2;
      item.camera.right = (span * aspect) / 2;
      item.camera.top = span / 2;
      item.camera.bottom = -span / 2;
      item.camera.updateProjectionMatrix();
      item.renderer.setSize(width, height, false);
    }
    for (const item of selected) view(item);

    function draw(item, time) {
      item.mixer.setTime(Math.min(time, item.attack.duration - 1e-5));
      item.renderer.render(item.scene, item.camera);
      return item.renderer.domElement;
    }
    const sheetCanvas = document.createElement("canvas");
    sheetCanvas.width = 1600;
    sheetCanvas.height = 1510;
    const sc = sheetCanvas.getContext("2d");
    sc.fillStyle = "#0b1420";
    sc.fillRect(0, 0, sheetCanvas.width, sheetCanvas.height);
    sc.font = "bold 32px sans-serif";
    sc.fillStyle = "#f2f8ff";
    sc.fillText("PR #611 採用した4体の攻撃モーション", 24, 42);
    for (let row = 0; row < selected.length; row++) {
      const item = selected[row];
      const times = [
        0,
        item.extras.anticipationEndSeconds,
        item.extras.impactTimeSeconds,
        Math.min(item.attack.duration, item.extras.holdEndSeconds + 0.11),
      ];
      for (let column = 0; column < 4; column++) {
        const x = column * 400;
        const y = 70 + row * 360;
        sc.drawImage(draw(item, times[column]), x, y, 400, 290);
        sc.fillStyle = "#26384b";
        sc.fillRect(x, y + 290, 400, 62);
        sc.fillStyle = "#f2f8ff";
        sc.font = "bold 23px sans-serif";
        sc.fillText(
          `${item.id}　${["構え", "溜め", "着弾", "余韻"][column]}`,
          x + 12,
          y + 319,
        );
        sc.font = "18px sans-serif";
        sc.fillText(`${times[column].toFixed(2)} 秒`, x + 12, y + 344);
      }
    }
    const sheet = sheetCanvas.toDataURL("image/jpeg", 0.92);

    view(oldLiger, compareBounds, 640, 430);
    view(newLiger, compareBounds, 640, 430);

    const videoCanvas = document.createElement("canvas");
    videoCanvas.width = 1280;
    videoCanvas.height = 500;
    const vc = videoCanvas.getContext("2d");
    const fps = 24;
    const normalFrames = Math.ceil(newLiger.attack.duration * fps);
    const totalFrames = normalFrames * 3;
    const frames = [];
    for (let i = 0; i < totalFrames; i++) {
      const slow = i >= normalFrames;
      const time = slow ? (i - normalFrames) / fps / 2 : i / fps;
      vc.fillStyle = "#0b1420";
      vc.fillRect(0, 0, 1280, 500);
      vc.drawImage(draw(oldLiger, time), 0, 54, 640, 430);
      vc.drawImage(draw(newLiger, time), 640, 54, 640, 430);
      vc.fillStyle = "#f2f8ff";
      vc.font = "bold 25px sans-serif";
      vc.fillText("旧A：右前足の爪", 16, 36);
      vc.fillText("採用A：助走 → 飛びかかり → 右爪", 654, 36);
      vc.font = "17px sans-serif";
      vc.fillText(
        `${slow ? "1/2速" : "通常速度"}　${time.toFixed(2)} 秒`,
        16,
        498,
      );
      frames.push(videoCanvas.toDataURL("image/jpeg", 0.88));
    }
    return { sheet, frames };
  }));
  if (errors.length) throw new Error(errors.join("\n"));
} finally {
  await browser.close();
}

const decode = (dataUrl) => Buffer.from(dataUrl.split(",", 2)[1], "base64");
const sheetPath = join(outputDir, "attack-four-selected.jpg");
writeFileSync(sheetPath, decode(sheet));
const moviePath = join(outputDir, "liger-A-before-after.mp4");
const ffmpeg = spawn("ffmpeg", [
  "-y",
  "-loglevel",
  "error",
  "-f",
  "image2pipe",
  "-framerate",
  "24",
  "-vcodec",
  "mjpeg",
  "-i",
  "pipe:0",
  "-an",
  "-c:v",
  "libx264",
  "-pix_fmt",
  "yuv420p",
  "-crf",
  "20",
  "-movflags",
  "+faststart",
  moviePath,
]);
let stderr = "";
ffmpeg.stderr.on("data", (chunk) => {
  stderr += chunk;
});
for (const frame of frames) {
  if (!ffmpeg.stdin.write(decode(frame))) await once(ffmpeg.stdin, "drain");
}
ffmpeg.stdin.end();
const [code] = await once(ffmpeg, "close");
if (code !== 0) throw new Error(`ffmpeg exited ${code}: ${stderr}`);
console.log(`${sheetPath}\n${moviePath}\n${frames.length} frames`);
