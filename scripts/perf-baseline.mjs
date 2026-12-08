// 定点計測: 実Rendererに毎回同じ密集場面を描かせ、同じ指標を同じ形式で記録し、前回と比較する。
// PCの実Chromeでの相対比較であり、スマホ実機の性能・発熱の保証ではない。ゲーム本体は変更しない。
//
// 実行例:
//   node scripts/perf-baseline.mjs
//   node scripts/perf-baseline.mjs --trials=3 --out=D:/perf-baseline
// 出力: <out>/<UTC時刻>-<HEAD7桁>.json と <out>/history.jsonl（既定 out は dist-validation/perf-baseline、Git管理外）
import { build } from "esbuild";
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import {
  compareSummaries,
  conditionsKey,
  findPrevious,
  summarizeTrial,
  summarizeTrials,
} from "./perf-baseline-stats.mjs";

const options = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [k, ...v] = arg.replace(/^--/, "").split("=");
    return [k, v.join("=")];
  }),
);
const integer = (name, fallback, min) => {
  const value = Number(options[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < min)
    throw new Error(`${name}の値が不正です`);
  return value;
};
// GPUは実機のGPUのみ。swiftshader(CPU描画)はこの場面(約138万三角形)で240秒以内に終わらなかったため対象外。
const gpu = "native";
if (options.gpu && options.gpu !== gpu)
  throw new Error("gpuはnativeのみ対応です");
const warmup = integer("warmup", 180, 0);
const samples = integer("samples", 600, 10);
const trialCount = integer("trials", 3, 1);
const timeout = integer("timeout", 240000, 1000);
const out = path.resolve(options.out ?? "dist-validation/perf-baseline");
fs.mkdirSync(out, { recursive: true });

const SCENARIO = "dense-crawler-97";
const VIEWPORT = [844, 390];
const SEED = 4520;
const ENEMIES = 97;
const QUALITY = 1;
const FRAME_RATE = 60;

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const head = git("rev-parse", "HEAD");
const dirty = git("status", "--porcelain", "--", "src", "public").length > 0;

const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
    import * as T from 'three';
    import {Renderer} from './src/client/render';
    import {createFrontRun} from './src/shared/front-run';
    import {spawn} from './src/shared/game';
    window.measure = async ({warmup,samples,seed,enemies,quality,frameRate}) => {
      let randomSeed=seed;
      Math.random=()=>{randomSeed=(Math.imul(randomSeed,1664525)+1013904223)>>>0;return randomSeed/4294967296;};
      let pendingAssets=0;
      const assetErrors=[];
      T.DefaultLoadingManager.onStart=(_u,loaded,total)=>{pendingAssets=total-loaded;};
      T.DefaultLoadingManager.onProgress=(_u,loaded,total)=>{pendingAssets=total-loaded;};
      T.DefaultLoadingManager.onError=url=>assetErrors.push(url);
      const view=new Renderer(document.querySelector('canvas'),enemies+23);
      view.quality=quality;view.frameRate=frameRate;view.mapAssets.setQuality(quality);view.resize();
      const world=createFrontRun({runId:'perf-baseline',seed,players:[{id:'p0'}]},0).world;
      world.phase='battle';world.enemies=[];world.events=[];
      Object.assign(world.players[0],{x:0,y:0,z:20});
      for(let i=0;i<enemies;i++){const e=spawn(world,'crawler',(i%12)*2-12,Math.floor(i/12)*2-15);if(!e)throw Error('敵数不足');e.active=true;}
      const gl=view.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
      const gpuRenderer=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null;
      const draw=(frame)=>{
        world.time=frame/60;
        for(let i=0;i<12;i++)view.combat.add(i%2?'spark':'bullet',(i%6)*3-8,1,(frame%12)-6,.3,.25,0xff9944,new T.Vector3(0,0,-2));
        view.render(world,'p0',1/60,0,-.15,undefined,true,false,false,true);
      };
      // 素材の読込待ち（最大30秒）。待ち切れなければ記録に残す。
      const loadStart=performance.now();let frame=0;
      while(pendingAssets>0&&performance.now()-loadStart<30000){await new Promise(requestAnimationFrame);draw(frame++);}
      const frames=[],cpu=[];let previous=performance.now();
      for(let i=0;i<warmup+samples;i++){
        await new Promise(requestAnimationFrame);
        const now=performance.now();if(i>=warmup)frames.push(now-previous);previous=now;
        const begin=performance.now();draw(frame++);
        if(i>=warmup)cpu.push(performance.now()-begin);
      }
      return {frames,cpu,gpuRenderer,pendingAssets,assetErrors,loadWaitMs:performance.now()-loadStart,
        drawCalls:view.renderer.info.render.calls,triangles:view.renderer.info.render.triangles,
        geometries:view.renderer.info.memory.geometries,textures:view.renderer.info.memory.textures,
        enemies:world.enemies.length,effects:view.combat.items.length};
    };`,
  },
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  outfile: "perf-baseline.js",
  loader: { ".png": "dataurl", ".svg": "dataurl", ".webp": "dataurl" },
  define: {
    "import.meta.env": JSON.stringify({ DEV: false, BASE_URL: "/" }),
    __SWARM_BUILD__: JSON.stringify(head),
  },
});

const root = path.resolve("public");
const server = createServer((req, res) => {
  if (req.url === "/") {
    res.setHeader("content-type", "text/html");
    res.end(
      '<style>body{margin:0}canvas{display:block}</style><canvas></canvas><div id="damage"></div>',
    );
    return;
  }
  const file = path.resolve(
    root,
    "." + decodeURIComponent(new URL(req.url, "http://localhost").pathname),
  );
  if (
    !file.startsWith(root + path.sep) ||
    !fs.existsSync(file) ||
    !fs.statSync(file).isFile()
  ) {
    res.statusCode = 404;
    res.end();
    return;
  }
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));

const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
  ],
});
const conditions = {
  scenario: SCENARIO,
  viewport: VIEWPORT,
  warmup,
  samples,
  trials: trialCount,
  gpu,
  quality: QUALITY,
  frameRate: FRAME_RATE,
  seed: SEED,
  enemies: ENEMIES,
};
const cpuModel = os.cpus()[0]?.model ?? "unknown";
const machineId = createHash("sha256")
  .update(os.hostname() + "|" + cpuModel)
  .digest("hex")
  .slice(0, 12);
const record = {
  format: "swarm-perf-baseline/1",
  scenario: SCENARIO,
  conditionsKey: conditionsKey(conditions),
  recordedAt: new Date().toISOString(),
  git: { head, dirty },
  machineId,
  machine: {
    platform: `${os.platform()} ${os.release()}`,
    cpu: cpuModel,
    cores: os.cpus().length,
    memoryGB: Math.round(os.totalmem() / 2 ** 30),
    node: process.version,
    browser: browser.version(),
    gpuRenderer: null,
  },
  conditions,
  trials: [],
  summary: null,
  previous: null,
  delta: null,
  errors: [],
};
let failure = null;
try {
  for (let t = 0; t < trialCount; t++) {
    console.log(`定点計測 試行 ${t + 1}/${trialCount}`);
    const page = await browser.newPage({
      viewport: { width: VIEWPORT[0], height: VIEWPORT[1] },
      serviceWorkers: "block",
    });
    page.on("pageerror", (e) => record.errors.push(e.message));
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.addScriptTag({
      content: bundle.outputFiles.find((f) => f.path.endsWith(".js")).text,
    });
    const css = bundle.outputFiles.find((f) => f.path.endsWith(".css"));
    if (css) await page.addStyleTag({ content: css.text });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    let timer;
    const value = await Promise.race([
      page.evaluate((s) => window.measure(s), {
        warmup,
        samples,
        seed: SEED,
        enemies: ENEMIES,
        quality: QUALITY,
        frameRate: FRAME_RATE,
      }),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`計測が${timeout}ms以内に終わりませんでした`)),
          timeout,
        );
        timer.unref();
      }),
    ]).finally(() => clearTimeout(timer));
    const metrics = await cdp.send("Performance.getMetrics");
    if (t === 0)
      await page.screenshot({ path: path.join(out, "last-scene.png") });
    record.machine.gpuRenderer ??= value.gpuRenderer;
    record.trials.push({
      ...summarizeTrial(value.frames, value.cpu),
      drawCalls: value.drawCalls,
      triangles: value.triangles,
      geometries: value.geometries,
      textures: value.textures,
      heapBytes:
        metrics.metrics.find((x) => x.name === "JSHeapUsedSize")?.value ?? null,
      enemies: value.enemies,
      effects: value.effects,
      pendingAssets: value.pendingAssets,
      assetErrors: value.assetErrors.length,
      loadWaitMs: Math.round(value.loadWaitMs),
    });
    await page.close();
  }
  record.summary = summarizeTrials(record.trials);
} catch (error) {
  failure = error;
  record.errors.push(String(error?.stack ?? error));
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}

const historyFile = path.join(out, "history.jsonl");
const history = fs.existsSync(historyFile)
  ? fs.readFileSync(historyFile, "utf8").split("\n").filter(Boolean)
  : [];
const previous = findPrevious(history, record.conditionsKey, machineId);
if (previous && record.summary) {
  record.previous = {
    recordedAt: previous.recordedAt,
    head: previous.head,
    summary: previous.summary,
  };
  record.delta = compareSummaries(previous.summary, record.summary);
}
const stamp = record.recordedAt.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
const file = path.join(out, `${stamp}-${head.slice(0, 7)}.json`);
fs.writeFileSync(file, JSON.stringify(record, null, 2));
if (record.summary && !record.errors.length)
  fs.appendFileSync(
    historyFile,
    JSON.stringify({
      recordedAt: record.recordedAt,
      head,
      dirty,
      conditionsKey: record.conditionsKey,
      machineId,
      gpuRenderer: record.machine.gpuRenderer,
      summary: record.summary,
      file: path.basename(file),
    }) + "\n",
  );

const s = record.summary ?? {};
console.log(`記録: ${file}`);
console.log(
  `fps平均 ${s.fpsAvg} / 下位5% ${s.fpsLow5} / 下位1% ${s.fpsLow1} · フレームp95 ${s["frameMs.p95"]}ms p99 ${s["frameMs.p99"]}ms · CPU p95 ${s["cpuMs.p95"]}ms · drawCalls ${s.drawCalls} · 三角形 ${s.triangles} · ヒープ ${s.heapBytes}`,
);
if (record.delta)
  console.log(
    `前回(${record.previous.recordedAt} ${record.previous.head.slice(0, 7)})との差: ${JSON.stringify(record.delta)}`,
  );
else console.log("同条件・同マシンの前回記録なし（今回が基準）");
if (failure || record.errors.length) {
  console.error(record.errors.join("\n"));
  process.exit(1);
}
