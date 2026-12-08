import { build } from "esbuild";
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import path from "node:path";
import fs from "node:fs";

// D-9 第1弾「撃破の瞬間」の実画面比較。実Rendererと実敵モデルに、権威側と同じ形の
// hit/kill/burst イベントを直接渡す（AI・通信は対象外）。変更前は origin/main の
// checkout で同じスクリプトを実行し、--label=before で出力を分ける。
//   node scripts/check-kill-feel.mjs --label=after --out=<dir> [--gpu=swiftshader|native]
const options = Object.fromEntries(
  process.argv.slice(2).map((arg) => arg.replace(/^--/, "").split("=")),
);
const label = options.label ?? "after";
const gpu = options.gpu ?? "swiftshader";
const out = path.resolve(options.out ?? "dist-validation/kill-feel/" + label);
const viewports = (options.viewports ?? "844x390,1280x720")
  .split(",")
  .map((v) => v.split("x").map(Number));
const denseSamples = Number(options.samples ?? 360);
fs.mkdirSync(out, { recursive: true });

const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
    import * as T from 'three';
    import {Renderer} from './src/client/render';
    import {createFrontRun} from './src/shared/front-run';
    import {spawn, eye} from './src/shared/game';
    let seed=4520;
    Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    let view, world, eventId=0, frame=0;
    // overlap 場面だけ、予告を出す敵を固定する（ほかの場面は従来どおり4体に1体）。
    let warners=null;
    const windUp=()=>{for(const [k,e] of world.enemies.entries())if(warners?warners.has(e):k%4===0)e.wind=0.3;};
    const errors=[];
    window.addEventListener('error',e=>errors.push(String(e.message)));
    const push=(e)=>world.events.push({id:++eventId,...e});
    const killEnemy=(e,weapon='rifle')=>{
      const at={x:e.x,y:eye(e),z:e.z};
      push({type:'hit',enemyKind:e.kind,weapon,owner:'p0',amount:120,...at});
      push({type:'kill',owner:'p0',...at});
      world.enemies=world.enemies.filter(x=>x!==e);
    };
    window.kf={
      setup(scene){
        seed=4520;eventId=0;frame=0;warners=null;
        if(!view){view=new Renderer(document.querySelector('canvas'),120);view.quality=1;view.mapAssets.setQuality(1);}
        view.resize();
        world=createFrontRun({runId:'kill-feel-'+scene+'-'+Math.random(),seed:4520,players:[{id:'p0'}]},0).world;
        world.phase='battle';world.enemies=[];world.events=[];
        const p=world.players[0];Object.assign(p,{x:0,y:0,z:20});
        const add=(kind,x,z)=>{const e=spawn(world,kind,x,z);if(!e)throw Error('spawn失敗 '+kind);e.active=true;return e;};
        if(scene==='single30'||scene==='hit30')add('crawler',0,-10);
        if(scene==='rocket5')for(const [x,z] of [[0,4],[-1.6,5],[1.6,5],[-0.8,6.6],[0.8,6.6]])add('crawler',x,z);
        if(scene==='large'){const e=add('harrow',0,0);e.x=0;e.z=-4;}
        if(scene==='largeboss'){const e=add('boss',0,0);e.x=0;e.z=-4;}
        if(scene==='overlap'){
          // 赤い予告線の上、カメラの手前で撃破が重なる場面。奥の PRISM 2体が予告を出し、
          // 1本は自分へ向かう線（その線上の手前 10m と 5m の敵を倒す）、もう1本は横の比較用。
          const a=add('spitter',0,-6);Object.assign(a,{tx:p.x,tz:p.z});
          const b=add('spitter',-7,-6);Object.assign(b,{tx:-5,tz:p.z});
          warners=new Set([a,b]);
          add('crawler',0,10);add('crawler',0.6,15);
        }
        if(scene==='dense'){for(let i=0;i<97;i++){const e=add(i%4===0?'spitter':'crawler',(i%12)*2-12,Math.floor(i/12)*2-15);}}
        return world.enemies.length;
      },
      async frames(n){
        const t=[];
        for(let i=0;i<n;i++){
          await new Promise(requestAnimationFrame);
          const b=performance.now();
          world.time=frame/60;frame++;
          // 赤い攻撃予告を出し続ける（4体に1体）。
          windUp();
          view.render(world,'p0',1/60,0,-.15,undefined,true,false,false,true);
          t.push(performance.now()-b);
        }
        return t;
      },
      act(scene){
        if(scene==='hit30'){const e=world.enemies[0];push({type:'hit',enemyKind:e.kind,weapon:'rifle',owner:'p0',amount:40,x:e.x,y:eye(e),z:e.z});}
        if(scene==='single30'||scene==='large'||scene==='largeboss')killEnemy(world.enemies[0]);
        if(scene==='overlap')for(const e of world.enemies.filter(e=>!warners.has(e)))killEnemy(e);
        if(scene==='rocket5'){
          push({type:'burst',weapon:'rocket',owner:'p0',radius:6.5,x:0,y:0.4,z:5.4});
          for(const e of [...world.enemies])killEnemy(e,'rocket');
        }
      },
      async dense(samples){
        const frames=[],cpu=[];let prev=performance.now();
        for(let i=0;i<120+samples;i++){
          await new Promise(requestAnimationFrame);
          const now=performance.now();if(i>=120)frames.push(now-prev);prev=now;
          const b=performance.now();
          if(i%6===0){
            // 手前から3体倒し、奥に補充して数を保つ（毎秒30体の撃破）。
            const near=[...world.enemies].sort((a,b)=>b.z-a.z).slice(0,3);
            for(const e of near){killEnemy(e);const n=spawn(world,e.kind,e.x,-17);if(n)n.active=true;}
          }
          world.time=frame/60;frame++;
          windUp();
          view.render(world,'p0',1/60,0,-.15,undefined,true,false,false,true);
          if(i>=120)cpu.push(performance.now()-b);
          if(i===120+Math.floor(samples/2))window.kfMid=true;
        }
        const pct=(a,p)=>[...a].sort((x,y)=>x-y)[Math.floor(a.length*p)];
        return {frames:frames.length,p50:pct(frames,.5),p95:pct(frames,.95),max:Math.max(...frames),cpuP50:pct(cpu,.5),cpuP95:pct(cpu,.95),cpuMax:Math.max(...cpu),effects:view.combat.items.length,enemies:world.enemies.length,calls:view.renderer.info.render.calls};
      },
      errors:()=>errors,
      effects:()=>view.combat.items.map(e=>e.kind).reduce((m,k)=>(m[k]=(m[k]??0)+1,m),{}),
    };`,
  },
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  outfile: "kill-feel.js",
  // PixelFX の画素アトラスは src 内の画像を import する。
  loader: { ".png": "dataurl", ".webp": "dataurl", ".jpg": "dataurl" },
  define: { "import.meta.env": JSON.stringify({ DEV: false, BASE_URL: "/" }) },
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
    ...(gpu === "swiftshader"
      ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
      : []),
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
  ],
});
const results = {
  label,
  gpu,
  browser: browser.version(),
  runs: [],
  pageErrors: [],
};
const shots = [2, 6, 12, 20];
// 予告線との重なりは、閃光（0.28秒）と破片（0.5秒）が消えるまで細かく撮る。
const overlapShots = [1, 2, 4, 8, 12, 16, 18, 24, 32];
try {
  for (const [width, height] of viewports) {
    const page = await browser.newPage({
      viewport: { width, height },
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(120000);
    page.on("pageerror", (e) =>
      results.pageErrors.push(`${width}x${height} ${e.message}`),
    );
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.addScriptTag({
      content: bundle.outputFiles.find((f) => f.path.endsWith(".js")).text,
    });
    const css = bundle.outputFiles.find((f) => f.path.endsWith(".css"));
    if (css) await page.addStyleTag({ content: css.text });
    const size = `${width}x${height}`;
    for (const scene of (
      options.scenes ?? "hit30,single30,rocket5,large"
    ).split(",")) {
      const enemies = await page.evaluate((s) => kf.setup(s), scene);
      await page.evaluate(() => kf.frames(90)); // モデル読込と待機姿勢
      await page.screenshot({ path: `${out}/${size}-${scene}-0before.png` });
      await page.evaluate((s) => kf.act(s), scene);
      let done = 0;
      const record = { size, scene, enemies, effects: {} };
      for (const at of scene === "overlap" ? overlapShots : shots) {
        await page.evaluate((n) => kf.frames(n), at - done);
        done = at;
        record.effects[at] = await page.evaluate(() => kf.effects());
        await page.screenshot({
          path: `${out}/${size}-${scene}-f${String(at).padStart(2, "0")}.png`,
        });
      }
      results.runs.push(record);
      console.log(JSON.stringify(record));
    }
    if (options.dense !== "false") {
      await page.evaluate(() => kf.setup("dense"));
      await page.evaluate(() => kf.frames(60));
      const densePromise = page.evaluate((n) => kf.dense(n), denseSamples);
      await page.waitForFunction(() => window.kfMid === true, null, {
        timeout: 600000,
      });
      await page.screenshot({ path: `${out}/${size}-dense-mid.png` });
      const dense = await densePromise;
      await page.evaluate(() => (window.kfMid = false));
      results.runs.push({ size, scene: "dense", ...dense });
      console.log(JSON.stringify({ size, scene: "dense", ...dense }));
    }
    results.pageErrors.push(
      ...(await page.evaluate(() => kf.errors())).map((m) => size + " " + m),
    );
    await page.close();
  }
} finally {
  fs.writeFileSync(out + "/results.json", JSON.stringify(results, null, 2));
  await browser.close();
  await new Promise((r) => server.close(r));
}
console.log("pageErrors=" + results.pageErrors.length);
