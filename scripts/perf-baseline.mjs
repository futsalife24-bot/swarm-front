// 定点計測: 実Rendererに毎回同じ密集場面を描かせ、同じ指標を同じ形式で記録し、前回と比較する。
// PCの実Chromeでの相対比較であり、スマホ実機の性能・発熱の保証ではない。ゲーム本体は変更しない。
// 固定の描画ベンチであり、本番の60fps制御（FramePacer の間引き）を再現する計測ではない。
// rAF ごとに固定の 1/60 秒ぶんを描くので、rAF の回数は表示の更新頻度に縛られる。
//
// 実行例:
//   node scripts/perf-baseline.mjs
//   node scripts/perf-baseline.mjs --trials=3 --out=D:/perf-baseline
// 出力: <out>/<UTC時刻>-<HEAD7桁>.json と <out>/history.jsonl（既定 out は dist-validation/perf-baseline、Git管理外）
// history.jsonl に入るのは正式な記録だけ。未コミット差分あり・素材の読み込み不備・実行エラーの回は
// 個別の JSON に理由付きで残し、履歴には入れない。
// 検証用: --fail-asset=<URLの一部> を付けると、その素材だけ 404 を返す（履歴が更新されないことの確認用）。
// 検証用: --replace-asset=<URLの一部>=<ファイル> を付けると、その素材の代わりに別のファイルを 200 で返す
//   （取得は成功するがモデルを組み込めない場合の確認用）。
// 検証用: --stall-asset=<URLの一部> を付けると、その素材の応答を返さない（取得が終わらない場合の確認用）。
// 検証用: --drop-enemy-model=<種類> を付けると、本体の登録からその敵モデルを外した状態で測る
//   （必須の敵種が登録から欠けた場合の確認用）。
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
  DIRTY_REASON,
  exclusionReasons,
  findPrevious,
  FORMAT,
  refreshHz,
  representativeRefreshHz,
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
// 素材の読み込み待ちの上限(ms)。このPCでは数秒で落ち着く（旧方式の記録では 16〜27 秒待っていた）。
const assetWait = integer("asset-wait", 60000, 1000);
const failAsset = options["fail-asset"] || null;
const stallAsset = options["stall-asset"] || null;
const [replaceNeedle, ...replaceRest] = (options["replace-asset"] ?? "").split(
  "=",
);
const replaceAsset = replaceNeedle
  ? { needle: replaceNeedle, file: path.resolve(replaceRest.join("=")) }
  : null;
if (replaceAsset && !fs.existsSync(replaceAsset.file))
  throw new Error("replace-assetのファイルがありません");
// 検証用の指定を付けた実行は、結果がどうであっても正式な記録にしない。
const dropEnemyModel = options["drop-enemy-model"] || null;
const testOptions = [
  "fail-asset",
  "replace-asset",
  "stall-asset",
  "drop-enemy-model",
].filter((name) => options[name]);
const out = path.resolve(options.out ?? "dist-validation/perf-baseline");
fs.mkdirSync(out, { recursive: true });

const SCENARIO = "dense-crawler-97";
// 場面の作り方（配置・演出の出し方・カメラ）を変えたら上げる。上げると過去の記録とは比較しない。
const SCENARIO_VERSION = 1;
const VIEWPORT = [844, 390];
const SEED = 4520;
const ENEMIES = 97;
const EFFECTS_PER_FRAME = 12;
const QUALITY = 1;
// Renderer へ渡す設定値。このベンチは rAF ごとに描くので、60Hz を超える表示では上限として働かない。
const RENDERER_FRAME_RATE = 60;
// 本体（Renderer.structures）に登録されているはずの敵モデルの種類。この場面に出るのはクローラーだけだが、
// 全種が読み込まれて資源数に入る。本体の一覧から作らず、ここに固定で持つ（登録から欠けた種類を検出するため）。
// 敵の種類を減らす・名前を変える場合は、ここを直して SCENARIO_VERSION を上げる。
const REQUIRED_ENEMY_MODELS = [
  "harrow",
  "calyx",
  "crawler",
  "ant",
  "spider",
  "spitter",
  "hornet",
  "boss",
];
// 読み込み中の素材が0件のフレームがこの回数続いたら、読み込み完了とみなす。
const QUIET_FRAMES = 30;

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const head = git("rev-parse", "HEAD");
// 計測対象（src・public）と計測スクリプト自身に未コミットの差分があれば dirty。
const DIRTY_PATHS = [
  "src",
  "public",
  "scripts/perf-baseline.mjs",
  "scripts/perf-baseline-stats.mjs",
];
const dirty = git("status", "--porcelain", "--", ...DIRTY_PATHS).length > 0;

const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
    import * as T from 'three';
    import {Renderer} from './src/client/render';
    import {createFrontRun} from './src/shared/front-run';
    import {spawn} from './src/shared/game';
    import {loadStandardTrooper} from './src/client/standard-trooper';
    import {BASE_WEAPONS,drawableTriangles,modelProblems} from './scripts/perf-baseline-stats.mjs';
    window.measure = async ({warmup,samples,seed,enemies,effectsPerFrame,quality,rendererFrameRate,assetWait,quietFrames,requiredEnemyModels,dropEnemyModel}) => {
      let randomSeed=seed;
      Math.random=()=>{randomSeed=(Math.imul(randomSeed,1664525)+1013904223)>>>0;return randomSeed/4294967296;};
      performance.setResourceTimingBufferSize(4000);
      const raf=()=>new Promise(requestAnimationFrame);
      // 表示の更新頻度: 何も描かずに rAF の間隔を取る（最初の30回は捨てる）。
      const idle=[];let idlePrev=performance.now();
      for(let i=0;i<120;i++){await raf();const now=performance.now();if(i>=30)idle.push(now-idlePrev);idlePrev=now;}
      let pending=0,pendingMax=0,measuring=false;
      const assetErrors=[];
      const track=(loaded,total)=>{pending=total-loaded;if(measuring)pendingMax=Math.max(pendingMax,pending);};
      T.DefaultLoadingManager.onStart=(_u,loaded,total)=>track(loaded,total);
      T.DefaultLoadingManager.onProgress=(_u,loaded,total)=>track(loaded,total);
      T.DefaultLoadingManager.onError=url=>assetErrors.push(String(url));
      const fetched=()=>performance.getEntriesByType('resource').length;
      const view=new Renderer(document.querySelector('canvas'),enemies+23);
      view.quality=quality;view.frameRate=rendererFrameRate;view.mapAssets.setQuality(quality);view.resize();
      // 検証用（--drop-enemy-model）: 本体の登録から敵の種類を1つ外した状態を作る。
      if(dropEnemyModel)view.structures.delete(dropEnemyModel);
      const world=createFrontRun({runId:'perf-baseline',seed,players:[{id:'p0'}]},0).world;
      world.phase='battle';world.enemies=[];world.events=[];
      Object.assign(world.players[0],{x:0,y:0,z:20});
      for(let i=0;i<enemies;i++){const e=spawn(world,'crawler',(i%12)*2-12,Math.floor(i/12)*2-15);if(!e)throw Error('敵数不足');e.active=true;}
      const gl=view.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
      const gpuRenderer=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null;
      // 場面に必要なモデルの状態を、ゲーム本体が持っている値から読む。取得できたこと（HTTP 200）と、
      // モデルを画面に組み込めたことは別なので、取得の監視とは別に確かめる。
      // failed は取り付けに失敗して代替表示が確定したもの。それ以外は準備がまだ終わっていないもの。
      // 「組み込み済み」でも中身が空のモデルがあり得るので、描画できる三角形の数も読む。
      // 判定（modelProblems）は perf-baseline-stats.mjs にあり、ここは場面から事実を集めるだけ。
      // 基本武器は、兵士が作られた後（本体が読み込みを始めた後）に、本体と同じ読み込み結果を受け取って数える。
      // 受け取りは描画のたびに試みる（読み込み待ちを打ち切った回でも、準備フレームの間に受け取れるように）。
      let baseWeapons=null,weaponProbe=null;
      const probeWeapons=()=>{
        if(view.players.size&&!weaponProbe)
          weaponProbe=loadStandardTrooper().then(a=>{baseWeapons=Object.fromEntries(BASE_WEAPONS.map(k=>[k,a.weapons[k]?drawableTriangles(a.weapons[k]):0]));},()=>{});
      };
      const snapshot=()=>{
        const map=view.mapAssets.groups.findIndex(g=>g.visible);
        return {
          soldiers:[...view.players.values()].map(m=>({error:m.userData.trooperError||'',ready:!!m.userData.trooper,heldWeapons:(m.userData.trooper?.weapons??[]).map(w=>drawableTriangles(w))})),
          baseWeapons,
          enemies:[...view.structures].map(([kind,m])=>({kind,error:m.error||'',ready:!!m.batch,triangles:m.batch?drawableTriangles(m.batch.group):0})),
          terrain:map<0?null:{map,state:view.mapAssets.status[map].state,error:view.mapAssets.status[map].error,triangles:drawableTriangles(view.mapAssets.groups[map])},
          distant:map>=0&&view.mapAssets.distantGroups[map].visible?{map,state:view.mapAssets.distantStatus[map].state,error:view.mapAssets.distantStatus[map].error}:null,
        };
      };
      let lastSnapshot=null;
      const models=()=>modelProblems(lastSnapshot=snapshot(),requiredEnemyModels);
      const draw=(frame)=>{
        world.time=frame/60;
        for(let i=0;i<effectsPerFrame;i++)view.combat.add(i%2?'spark':'bullet',(i%6)*3-8,1,(frame%12)-6,.3,.25,0xff9944,new T.Vector3(0,0,-2));
        view.render(world,'p0',1/60,0,-.15,undefined,true,false,false,true);
        probeWeapons();
      };
      // 素材の読み込み待ち。読み込み中が0件で、新しい取得も無く、必須モデルがすべて組み込まれたフレームが
      // quietFrames 回続くまで描き続ける。取り付けに失敗したモデルがあれば待っても直らないので打ち切る。
      const loadStart=performance.now();let frame=0,quiet=0,seen=fetched(),modelState=models();
      while(quiet<quietFrames&&performance.now()-loadStart<assetWait&&!modelState.some(m=>m.failed)){
        await raf();draw(frame++);modelState=models();
        const now=fetched();quiet=pending>0||now!==seen||modelState.length?0:quiet+1;seen=now;
      }
      const loadWaitMs=performance.now()-loadStart,settled=quiet>=quietFrames,stoppedOnModelFailure=!settled&&modelState.some(m=>m.failed);
      const intervals=[],work=[];let previous=performance.now();
      let pendingAtStart=0,fetchedAtStart=0,errorsAtStart=0,trianglesAtStart=0,modelsAtStart=null,modelGeometryAtStart=null;
      for(let i=0;i<warmup+samples;i++){
        await raf();
        if(i===warmup){pendingAtStart=pending;pendingMax=pending;measuring=true;fetchedAtStart=fetched();errorsAtStart=assetErrors.length;modelsAtStart=models();modelGeometryAtStart=lastSnapshot;}
        const now=performance.now();if(i>=warmup)intervals.push(now-previous);previous=now;
        const begin=performance.now();draw(frame++);
        if(i>=warmup)work.push(performance.now()-begin);
        if(i===warmup)trianglesAtStart=view.renderer.info.render.triangles;
      }
      const names=performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname);
      const during=names.slice(fetchedAtStart);
      const modelsAtEnd=models();
      return {intervals,work,idle,gpuRenderer,loadWaitMs,fetchedNames:names.slice(0,fetchedAtStart),
        assets:{settled,stoppedOnModelFailure,pendingAtStart,pendingMax,errors:assetErrors,errorsAtStart,fetchedAtStart,fetchedDuringMeasure:during,trianglesAtStart,modelsAtStart,modelsAtEnd,modelGeometryAtStart,modelGeometryAtEnd:lastSnapshot},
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
  if (stallAsset && req.url.includes(stallAsset)) return;
  if (replaceAsset && req.url.includes(replaceAsset.needle)) {
    res.end(fs.readFileSync(replaceAsset.file));
    return;
  }
  if (
    (failAsset && req.url.includes(failAsset)) ||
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
  rendererFrameRate: RENDERER_FRAME_RATE,
  scenarioVersion: SCENARIO_VERSION,
  seed: SEED,
  enemies: ENEMIES,
  effectsPerFrame: EFFECTS_PER_FRAME,
  // 1フレームぶんとして描画へ渡す時間（秒）。実時間ではなく固定値。
  renderStepSeconds: 1 / 60,
};
const cpuModel = os.cpus()[0]?.model ?? "unknown";
const machineId = createHash("sha256")
  .update(os.hostname() + "|" + cpuModel)
  .digest("hex")
  .slice(0, 12);
const record = {
  format: FORMAT,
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
    // 何も描かない rAF の間隔から見積もった表示の更新頻度（試行間の中央値）。
    refreshHz: null,
  },
  conditions,
  trials: [],
  summary: null,
  // 1回目の試行が計測開始までに取得した素材のパス。
  assetList: [],
  // 正式な記録か。false のときは excluded に理由が入り、history.jsonl には入れない。
  official: false,
  excluded: [],
  previous: null,
  comparison: null,
  delta: null,
  errors: [],
};
const refreshSamples = [];
let failure = null;
try {
  for (let t = 0; t < trialCount; t++) {
    console.log(`定点計測 試行 ${t + 1}/${trialCount}`);
    const page = await browser.newPage({
      viewport: { width: VIEWPORT[0], height: VIEWPORT[1] },
      serviceWorkers: "block",
    });
    page.on("pageerror", (e) => record.errors.push(e.message));
    // 取得に失敗した素材（404 など）は、読み込み管理を通らないものも含めてここで拾う。
    const failedRequests = [];
    // 始まったまま終わっていない取得。読み込み管理を通らない取得も、試行の終わりに残っていれば分かる。
    const inFlight = new Set();
    page.on("request", (r) => inFlight.add(r));
    page.on("requestfinished", (r) => inFlight.delete(r));
    page.on("requestfailed", (r) => {
      inFlight.delete(r);
      failedRequests.push(
        `${new URL(r.url()).pathname} ${r.failure()?.errorText ?? ""}`.trim(),
      );
    });
    page.on("response", (r) => {
      if (r.status() >= 400)
        failedRequests.push(`${new URL(r.url()).pathname} ${r.status()}`);
    });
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
        effectsPerFrame: EFFECTS_PER_FRAME,
        quality: QUALITY,
        rendererFrameRate: RENDERER_FRAME_RATE,
        assetWait,
        quietFrames: QUIET_FRAMES,
        requiredEnemyModels: REQUIRED_ENEMY_MODELS,
        dropEnemyModel,
      }),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`計測が${timeout}ms以内に終わりませんでした`)),
          timeout,
        );
        timer.unref();
      }),
    ]).finally(() => clearTimeout(timer));
    const unfinishedRequests = [...inFlight].map(
      (r) => new URL(r.url()).pathname,
    );
    const metrics = await cdp.send("Performance.getMetrics");
    if (t === 0)
      await page.screenshot({ path: path.join(out, "last-scene.png") });
    record.machine.gpuRenderer ??= value.gpuRenderer;
    refreshSamples.push(refreshHz(value.idle));
    if (t === 0) record.assetList = value.fetchedNames;
    record.trials.push({
      ...summarizeTrial(value.intervals, value.work),
      drawCalls: value.drawCalls,
      triangles: value.triangles,
      geometries: value.geometries,
      textures: value.textures,
      heapBytes:
        metrics.metrics.find((x) => x.name === "JSHeapUsedSize")?.value ?? null,
      enemies: value.enemies,
      effects: value.effects,
      refreshHz: refreshHz(value.idle),
      loadWaitMs: Math.round(value.loadWaitMs),
      assets: {
        // 読み込み待ちが上限までに落ち着いたか。
        settled: value.assets.settled,
        // 必須モデルの取り付け失敗が分かった時点で、読み込み待ちを打ち切ったか。
        stoppedOnModelFailure: value.assets.stoppedOnModelFailure,
        pendingAtStart: value.assets.pendingAtStart,
        pendingMax: value.assets.pendingMax,
        errors: value.assets.errors,
        fetchedAtStart: value.assets.fetchedAtStart,
        fetchedDuringMeasure: value.assets.fetchedDuringMeasure,
        failedRequests,
        unfinishedRequests,
        // 必須モデル（兵士・武器・敵モデル・地形）のうち、計測の開始時と終了時に組み込まれていなかったもの。
        // 空なら全部そろっている。{ asset, reason, failed } の並び。中身が空のモデルと、登録から欠けた敵種も入る。
        modelsAtStart: value.assets.modelsAtStart,
        modelsAtEnd: value.assets.modelsAtEnd,
        // 上の判定に使った、必須モデルごとの状態と描画できる三角形の数（参考。同じ値でも同じ素材とは限らない）。
        modelGeometryAtStart: value.assets.modelGeometryAtStart,
        modelGeometryAtEnd: value.assets.modelGeometryAtEnd,
        // 計測の最初と最後のフレームの三角形数（参考）。演出の増減で数百の幅は毎回揺れるので、
        // 正式かどうかの判定には使わない。モデルが途中で差し替わると桁の違う差になる。
        trianglesAtStart: value.assets.trianglesAtStart,
        trianglesAtEnd: value.triangles,
      },
    });
    await page.close();
  }
  record.summary = summarizeTrials(record.trials);
  record.machine.refreshHz = representativeRefreshHz(refreshSamples);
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
record.excluded = exclusionReasons({
  dirty,
  errors: record.errors,
  trials: record.trials,
  expectedTrials: trialCount,
  testOptions,
});
record.official = !!record.summary && record.excluded.length === 0;
// 素材の不備・実行エラーの回は比較しない。未コミット差分だけの回は、参考として直前の正式記録と比べる。
const measurable =
  !!record.summary &&
  record.excluded.every((reason) => reason === DIRTY_REASON);
const found = measurable
  ? findPrevious(history, {
      conditionsKey: record.conditionsKey,
      machineId,
      gpuRenderer: record.machine.gpuRenderer,
      refreshHz: record.machine.refreshHz,
      browser: record.machine.browser,
    })
  : { row: null, notes: [], skipped: {} };
const previous = found.row;
if (previous) {
  record.previous = {
    recordedAt: previous.recordedAt,
    head: previous.head,
    browser: previous.browser,
    refreshHz: previous.refreshHz,
    summary: previous.summary,
  };
  record.delta = compareSummaries(previous.summary, record.summary);
}
record.comparison = {
  compared: !!previous,
  // true のときは参考比較（今回が正式な記録ではない）。
  reference: !!previous && !record.official,
  notes: found.notes,
  // 条件とマシンは同じだが前回値に使わなかった履歴の、理由ごとの件数。
  skipped: found.skipped,
};
const stamp = record.recordedAt.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
const file = path.join(out, `${stamp}-${head.slice(0, 7)}.json`);
fs.writeFileSync(file, JSON.stringify(record, null, 2));
if (record.official)
  fs.appendFileSync(
    historyFile,
    JSON.stringify({
      format: record.format,
      official: true,
      recordedAt: record.recordedAt,
      head,
      dirty,
      conditionsKey: record.conditionsKey,
      machineId,
      gpuRenderer: record.machine.gpuRenderer,
      refreshHz: record.machine.refreshHz,
      browser: record.machine.browser,
      summary: record.summary,
      file: path.basename(file),
    }) + "\n",
  );
const s = record.summary ?? {};
console.log(`記録: ${file}`);
console.log(
  `rAF回数/秒 平均 ${s.rafFpsAvg} / 下位5% ${s.rafFpsLow5} / 下位1% ${s.rafFpsLow1} · rAF間隔 p95 ${s["rafIntervalMs.p95"]}ms p99 ${s["rafIntervalMs.p99"]}ms · 1フレームの処理 p95 ${s["frameWorkMs.p95"]}ms · drawCalls ${s.drawCalls} · 三角形 ${s.triangles} · ヒープ ${s.heapBytes}（最後の3つは各試行の終了時点の値）`,
);
console.log(
  `表示の更新頻度 約${record.machine.refreshHz}Hz · ${record.machine.gpuRenderer}`,
);
if (record.official) console.log("正式な記録として履歴に追加しました");
else
  console.log(
    `正式な記録ではありません（履歴には追加しません）: ${record.excluded.join(" / ") || "計測が完了していません"}`,
  );
for (const [reason, count] of Object.entries(record.comparison.skipped))
  console.log(`前回値に使わなかった履歴: ${reason} ${count}件`);
if (record.delta) {
  console.log(
    `${record.comparison.reference ? "参考比較 " : ""}前回(${record.previous.recordedAt} ${record.previous.head.slice(0, 7)})との差: ${JSON.stringify(record.delta)}`,
  );
  for (const note of record.comparison.notes) console.log(`注意: ${note}`);
} else if (measurable)
  console.log(
    "比較できる前回の正式な記録なし（同じ条件・マシン・実GPU・更新頻度）",
  );
// 未コミット差分だけの回（参考計測）は成功として終える。素材の不備・実行エラーの回は失敗。
if (failure || record.errors.length || (!record.official && !measurable)) {
  if (record.errors.length) console.error(record.errors.join("\n"));
  process.exit(1);
}
