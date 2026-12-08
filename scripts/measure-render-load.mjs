// 描画負荷の場面別計測（LOD の対象決定と前後比較用）。
// 実 Renderer・実 prepareBattle・実 GLB を使う固定戦場。敵は動かさず（step なし）、
// アニメーションだけ進めて、同じ場面・同じカメラで draw call・三角形・描画時間を測る。
// 描画時間は render() 後に 1px readPixels で GPU を同期させた壁時計（GPU 時間の近似）。
// 使い方: npm run dev を起動した状態で
//   node scripts/measure-render-load.mjs [--out=dir] [--lod=off|on|both] [--shots]
import { chromium } from "@playwright/test";
import fs from "node:fs";

const arg = (name, fallback) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ??
  fallback;
const origin = process.env.ORIGIN ?? "http://127.0.0.1:5186";
const out = arg("out", "dist-validation/render-load");
const lodModes = { off: [false], on: [true], both: [false, true] }[
  arg("lod", "off")
];
const shots = process.argv.includes("--shots");
fs.mkdirSync(out, { recursive: true });

// 場面: 敵の種類と、隊員から前方への距離（m）。横は等間隔に並べる。
const ring = (kind, count, near, far) =>
  Array.from({ length: count }, (_, i) => ({
    kind,
    d: near + ((far - near) * i) / Math.max(1, count - 1),
    lane: (i % 7) - 3,
  }));
const SCENES = {
  // 戦闘画面のロビー相当: 隊員4名・敵なし（マップと隊員だけの描画）。
  lobby: [],
  // 通常戦闘: 雑魚の混成12体。
  normal: [
    ...ring("crawler", 4, 12, 45),
    ...ring("ant", 4, 15, 50),
    ...ring("spider", 2, 20, 40),
    ...ring("spitter", 1, 30, 30),
    ...ring("hornet", 1, 25, 25),
  ],
  // 敵が多い場面: 混成40体（spawn の同時数上限 40）。
  heavy: [
    ...ring("crawler", 14, 8, 95),
    ...ring("ant", 12, 10, 95),
    ...ring("spider", 6, 14, 90),
    ...ring("spitter", 4, 20, 90),
    ...ring("hornet", 4, 20, 90),
  ],
  // 最悪ケース: 三角形の多い PLEAT だけで上限 40 体。
  pleat40: ring("crawler", 40, 8, 100),
  // 大型: HARROW・CALYX・FOUNDRY（雑魚少数を伴う）。
  bosses: [
    { kind: "harrow", d: 30, lane: -2 },
    { kind: "calyx", d: 22, lane: 2 },
    { kind: "boss", d: 45, lane: 0 },
    ...ring("crawler", 6, 15, 40),
  ],
  // 遠景の HARROW 複数（大型を遠くに置いた時の負荷）。
  harrowFar: [
    { kind: "harrow", d: 40, lane: -3 },
    { kind: "harrow", d: 60, lane: 0 },
    { kind: "harrow", d: 80, lane: 3 },
  ],
};
// 見た目比較: 種類ごとに 1 列を同じ距離に置く。
const LOOK_KINDS = ["crawler", "ant", "spider", "spitter", "hornet"];
const LOOK_DISTANCES = [8, 16, 25, 35, 45, 60];

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({
  viewport: { width: 844, height: 390 },
  deviceScaleFactor: 2,
  serviceWorkers: "block",
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const results = { origin, gpu: "", scenes: [], looks: [] };
try {
  await page.route("**/render-load-fixture", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<html><body style="margin:0;overflow:hidden"><canvas id="world"></canvas></body></html>',
    }),
  );
  await page.goto(origin + "/render-load-fixture");
  results.gpu = await page.evaluate(async () => {
    const [
      { Renderer },
      { createWorld, addPlayer, spawn, step },
      { STARTERS },
      { prepareBattle },
    ] = await Promise.all([
      import("/src/client/render.ts"),
      import("/src/shared/game.ts"),
      import("/src/shared/defs.ts"),
      import("/src/client/battle-loading.ts"),
    ]);
    const view = new Renderer(document.querySelector("#world"));
    const build = (enemies) => {
      const world = createWorld("render-load-" + crypto.randomUUID(), 4520, 1);
      for (let i = 0; i < 4; i++) {
        const p = addPlayer(world, `p${i}`, STARTERS.slice(0, 2));
        Object.assign(p, {
          x: i === 0 ? 0 : (i - 2) * 2.5,
          z: i === 0 ? 34 : 37,
          y: 0,
          safe: 999,
        });
      }
      for (const { kind, d, lane, ground } of enemies) {
        const e = spawn(world, kind, lane * 3.2, 34 - d);
        if (e) Object.assign(e, { active: true, hp: 1e6, maxHp: 1e6 });
        // 見た目比較用: 出現時の高空から地上へ降ろした姿（水平カメラに収める）。
        if (e && ground && e.harrowAirborne) {
          e.y = 0;
          e.harrowAirborne = false;
        }
      }
      world.phase = "battle";
      return world;
    };
    // 各物体の三角形（インスタンス数込み、視錐台カリング前）を名前でまとめる。
    const breakdown = () => {
      const by = {};
      const visible = (o) => {
        for (let x = o; x; x = x.parent) if (!x.visible) return false;
        return true;
      };
      view.scene.traverse((o) => {
        if (!o.isMesh || !visible(o)) return;
        const g = o.geometry;
        const tris =
          (g.index ? g.index.count : (g.attributes.position?.count ?? 0)) / 3;
        const n = o.isInstancedMesh ? o.count : 1;
        if (!n) return;
        let top = o;
        while (top.parent && top.parent !== view.scene) top = top.parent;
        const key = top.name || o.name || o.type;
        by[key] ??= { triangles: 0, draws: 0, instances: 0 };
        by[key].triangles += tris * n;
        by[key].draws += 1;
        by[key].instances = Math.max(by[key].instances, n);
      });
      return Object.fromEntries(
        Object.entries(by).sort((a, b) => b[1].triangles - a[1].triangles),
      );
    };
    const gl = view.renderer.getContext();
    const pixel = new Uint8Array(4);
    const frame = (world, measure) => {
      const began = performance.now();
      view.render(world, "p0", 1 / 60, 0, 0, undefined, true, false, false, true);
      if (measure) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return performance.now() - began;
    };
    const defaults = new Map(
      [...view.structures].map(([k, m]) => [k, m.lodDistance]),
    );
    window.fixture = {
      view,
      // 低ポリ側の形そのものを近距離で見るため、切り替え距離を一時的に変える。
      forceLod(distance) {
        for (const [k, m] of view.structures)
          m.lodDistance =
            defaults.get(k) === undefined ? undefined : (distance ?? defaults.get(k));
      },
      // 同じ初期状態から step() で敵を動かし、近/遠で同じ姿勢になるかを見る。
      reset() {
        this.world = structuredClone(this.base);
        this.world.run = crypto.randomUUID();
        // 前の試行の描画側アニメ状態を持ち越さない（種族ごとの状態は ID で残るため）。
        for (const m of view.structures.values()) m.controller.states.clear();
      },
      advance(frames) {
        for (let i = 0; i < frames; i++) {
          for (const e of this.world.enemies) e.hp = e.maxHp = 1e6;
          for (const p of this.world.players) Object.assign(p, { safe: 999, hp: p.maxHp ?? 100 });
          step(
            this.world,
            Object.fromEntries(
              this.world.players.map((p) => [
                p.id,
                { mx: 0, mz: 0, yaw: 0, pitch: 0, fire: false, evade: false, reload: false, swap: false, revive: false, jump: false },
              ]),
            ),
          );
          frame(this.world, false);
        }
        return this.world.enemies.map((e) => [e.kind, +e.x.toFixed(3), +e.z.toFixed(3)]);
      },
      async load(enemies, lod) {
        view.lodEnabled = lod;
        this.world = build(enemies);
        this.base = structuredClone(this.world);
        await prepareBattle(view, this.world, "p0", () => false);
        await Promise.all(
          [...view.structures.values()].map((s) => s.loading),
        );
        await view.bastion?.loading;
        // 出現演出（砂煙・転送）が描画時間で終わるまで慣らす。
        for (let i = 0; i < 180; i++) frame(this.world, false);
      },
      measure(lod, frames = 90) {
        view.lodEnabled = lod;
        for (let i = 0; i < 20; i++) frame(this.world, true);
        const ms = [];
        let calls = 0,
          triangles = 0;
        for (let i = 0; i < frames; i++) {
          ms.push(frame(this.world, true));
          calls = view.renderer.info.render.calls;
          triangles = view.renderer.info.render.triangles;
        }
        ms.sort((a, b) => a - b);
        const cam = view.camera.position;
        const dist = this.world.enemies.map((e) =>
          Math.hypot(e.x - cam.x, e.y - cam.y, e.z - cam.z),
        );
        return {
          calls,
          triangles,
          frameMs: {
            median: +ms[Math.floor(ms.length / 2)].toFixed(2),
            p90: +ms[Math.floor(ms.length * 0.9)].toFixed(2),
            min: +ms[0].toFixed(2),
          },
          enemies: this.world.enemies.length,
          cameraDistance: dist.length
            ? {
                min: +Math.min(...dist).toFixed(1),
                max: +Math.max(...dist).toFixed(1),
              }
            : null,
          breakdown: breakdown(),
          lodStats: view.lodStats?.() ?? null,
        };
      },
      // グループを 1 つずつ隠し、描画後の三角形・draw call・時間の減り方で寄与を測る。
      attribute(lod) {
        view.lodEnabled = lod;
        const groups = {
          map: view.scene.children.filter((o) => /^MAP_/.test(o.name)),
          distantMap: view.scene.children.filter((o) =>
            /^DISTANT_MAP_/.test(o.name),
          ),
          players: [...view.players.values()],
          enemies: view.scene.children.filter((o) =>
            /_PRODUCTION$/.test(o.name),
          ),
        };
        const base = this.measure(lod, 45);
        const rows = {};
        for (const [name, list] of Object.entries(groups)) {
          const was = list.map((o) => o.visible);
          // render() が毎フレーム visible を戻す物もあるため、描画直前に隠し直す。
          const m = this.measureHidden(list, lod);
          list.forEach((o, i) => (o.visible = was[i]));
          rows[name] = {
            objects: list.length,
            calls: base.calls - m.calls,
            triangles: base.triangles - m.triangles,
            ms: +(base.frameMs.median - m.frameMs.median).toFixed(2),
          };
        }
        const top = [];
        view.scene.traverse((o) => {
          if (!o.isMesh) return;
          const g = o.geometry;
          const tris =
            (g.index ? g.index.count : (g.attributes.position?.count ?? 0)) /
            3;
          const n = o.isInstancedMesh ? o.count : 1;
          const path = [];
          for (let x = o; x && x !== view.scene; x = x.parent)
            path.unshift(x.name || x.type);
          top.push({ path: path.join("/"), tris, n, total: tris * n });
        });
        top.sort((a, b) => b.total - a.total);
        return { base, rows, top: top.slice(0, 25) };
      },
      measureHidden(list, lod) {
        const hide = () => list.forEach((o) => (o.visible = false));
        const ms = [];
        let calls = 0,
          triangles = 0;
        for (let i = 0; i < 65; i++) {
          const began = performance.now();
          view.render(this.world, "p0", 1 / 60, 0, 0, undefined, true, false, false, false);
          hide();
          view.renderer.render(view.scene, view.camera);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          if (i >= 20) ms.push(performance.now() - began);
          calls = view.renderer.info.render.calls;
          triangles = view.renderer.info.render.triangles;
        }
        ms.sort((a, b) => a - b);
        return { calls, triangles, frameMs: { median: ms[Math.floor(ms.length / 2)] } };
      },
    };
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "未取得";
  });
  console.log("GPU:", results.gpu);
  for (const [name, enemies] of Object.entries(SCENES)) {
    // 同じ場面を読み込んだまま、off/on を交互に 7 回ずつ測る（PC 側の揺れを両方へ均等に乗せる）。
    await page.evaluate((e) => window.fixture.load(e, true), enemies);
    const runs = new Map(lodModes.map((l) => [l, []]));
    for (let r = 0; r < 7; r++)
      for (const lod of lodModes)
        runs.get(lod).push(await page.evaluate((l) => window.fixture.measure(l, 60), lod));
    for (const lod of lodModes) {
      const list = runs.get(lod).sort((a, b) => a.frameMs.median - b.frameMs.median);
      const m = {
        scene: name,
        lod,
        ...list[3],
        roundMedians: list.map((x) => x.frameMs.median),
      };
      results.scenes.push(m);
      console.log(
        `${name.padEnd(10)} lod=${lod ? "on " : "off"} calls=${m.calls} tris=${m.triangles} med=${m.frameMs.median}ms p90=${m.frameMs.p90}ms rounds=${m.roundMedians.join("/")}`,
      );
      if (shots) {
        await page.evaluate((l) => window.fixture.measure(l, 5), lod);
        await page.screenshot({
          path: `${out}/scene-${name}-lod-${lod ? "on" : "off"}.png`,
        });
      }
    }
  }
  // 敵だけの描画負荷: マップ・遠景・隊員を隠し、off/on を交互に 9 回ずつ測る。
  if (process.argv.includes("--isolate")) {
    results.isolated = {};
    for (const name of ["normal", "heavy", "pleat40", "harrowFar"]) {
      await page.evaluate((e) => window.fixture.load(e, true), SCENES[name]);
      const rows = { false: [], true: [] };
      for (let r = 0; r < 9; r++)
        for (const lod of [false, true])
          rows[lod].push(
            await page.evaluate((l) => {
              const f = window.fixture;
              f.view.lodEnabled = l;
              const hide = [
                ...f.view.scene.children.filter((o) => /^(DISTANT_)?MAP_/.test(o.name)),
                ...f.view.players.values(),
              ];
              const m = f.measureHidden(hide, l);
              return { ms: m.frameMs.median, calls: m.calls, triangles: m.triangles };
            }, lod),
          );
      const summary = Object.fromEntries(
        Object.entries(rows).map(([k, list]) => {
          const ms = list.map((x) => x.ms).sort((a, b) => a - b);
          return [k === "true" ? "on" : "off", { calls: list[0].calls, triangles: list[0].triangles, medianMs: +ms[4].toFixed(2), rounds: ms.map((x) => +x.toFixed(2)) }];
        }),
      );
      results.isolated[name] = summary;
      console.log(`isolated ${name.padEnd(9)} off: calls=${summary.off.calls} tris=${summary.off.triangles} ms=${summary.off.medianMs} | on: calls=${summary.on.calls} tris=${summary.on.triangles} ms=${summary.on.medianMs}`);
    }
  }
  if (process.argv.includes("--attrib")) {
    results.attribution = {};
    for (const name of ["lobby", "heavy", "bosses"])
      for (const lod of lodModes) {
        await page.evaluate(([e, l]) => window.fixture.load(e, l), [
          SCENES[name],
          lod,
        ]);
        const a = await page.evaluate((l) => window.fixture.attribute(l), lod);
        results.attribution[`${name}-lod-${lod ? "on" : "off"}`] = a;
        console.log(`-- ${name} lod=${lod} base calls=${a.base.calls} tris=${a.base.triangles}`);
        for (const [k, v] of Object.entries(a.rows))
          console.log(`   ${k.padEnd(11)} calls=${v.calls} tris=${v.triangles} ms=${v.ms}`);
      }
  }
  // 見た目比較: 同じ世界・同じカメラ・同じ姿勢（animate=false で時計を止める）で
  // off=LOD なし / on=本番の切り替え距離 / forced=全個体を低ポリ側 の 3 通りを撮る。
  if (process.argv.includes("--compare")) {
    const still = async (variant, file) => {
      await page.evaluate((v) => {
        const f = window.fixture;
        f.view.lodEnabled = v !== "off";
        f.forceLod(v === "forced" ? 0 : null);
        for (let i = 0; i < 3; i++)
          f.view.render(f.world, "p0", 1 / 60, 0, 0, undefined, false, false, false, true);
      }, variant);
      const stats = await page.evaluate(() => ({
        calls: window.fixture.view.renderer.info.render.calls,
        triangles: window.fixture.view.renderer.info.render.triangles,
        lod: window.fixture.view.lodStats(),
        enemies: window.fixture.world.enemies.map((e) => ({
          kind: e.kind,
          x: +e.x.toFixed(1),
          y: +e.y.toFixed(1),
          z: +e.z.toFixed(1),
          airborne: e.harrowAirborne ?? null,
        })),
      }));
      await page.screenshot({ path: `${out}/${file}-${variant}.png` });
      await page.screenshot({
        path: `${out}/${file}-${variant}-crop.png`,
        clip: { x: 230, y: 120, width: 384, height: 150 },
      });
      return stats;
    };
    const sets = [
      ...LOOK_DISTANCES.map((d) => ({
        file: `look-${String(d).padStart(2, "0")}m`,
        enemies: LOOK_KINDS.map((kind, i) => ({ kind, d, lane: i - 2 })),
      })),
      ...[30, 45, 60, 80].map((d) => ({
        file: `harrow-${d}m`,
        enemies: [{ kind: "harrow", d, lane: 0, ground: true }],
      })),
    ];
    for (const { file, enemies } of sets) {
      await page.evaluate((e) => window.fixture.load(e, true), enemies);
      for (const variant of ["off", "on", "forced"])
        results.looks.push({ file, variant, ...(await still(variant, file)) });
      console.log(`compare ${file}`);
    }
    // 初遭遇演出と同じ手順: 遠距離組の PLEAT へ encounterFront/encounterIdle を呼び、
    // 通常描画を止めたままカメラを寄せて直接描く。接写が元のモデルになることを見る。
    await page.evaluate(
      (e) => window.fixture.load(e, true),
      [
        ...LOOK_KINDS.map((kind, i) => ({ kind, d: 70, lane: i - 2 })),
        ...ring("crawler", 4, 75, 90),
      ],
    );
    results.encounter = await page.evaluate(async () => {
      const f = window.fixture;
      const before = f.view.lodStats();
      const enemy = f.world.enemies.find((e) => e.kind === "crawler");
      const front = f.view.encounterFront(enemy);
      const idle = f.view.encounterIdle(enemy);
      idle?.update(0.5);
      const camera = f.view.camera;
      camera.position.set(enemy.x - front.x * 7, enemy.y + 2.5, enemy.z - front.z * 7);
      camera.lookAt(enemy.x, enemy.y + 0.8, enemy.z);
      camera.fov = 40;
      camera.updateProjectionMatrix();
      f.view.renderer.render(f.view.scene, camera);
      return { before, after: f.view.lodStats() };
    });
    await page.screenshot({ path: `${out}/encounter-closeup-lod-on.png` });
    console.log("encounter:", JSON.stringify(results.encounter.after.crawler));
    // 動きの確認: 同じ初期状態から同じ手数だけ step() し、off と forced を同じ時点で撮る。
    await page.evaluate(
      (e) => window.fixture.load(e, true),
      LOOK_KINDS.map((kind, i) => ({ kind, d: 14, lane: i - 2 })),
    );
    const traces = {};
    for (const variant of ["off", "forced"]) {
      await page.evaluate((v) => {
        const f = window.fixture;
        f.view.lodEnabled = v !== "off";
        f.forceLod(v === "forced" ? 0 : null);
        f.reset();
      }, variant);
      traces[variant] = [];
      for (const at of [20, 40, 60]) {
        traces[variant].push(
          await page.evaluate(() => window.fixture.advance(20)),
        );
        await page.screenshot({ path: `${out}/motion-${at}f-${variant}.png` });
      }
    }
    results.motionSame =
      JSON.stringify(traces.off) === JSON.stringify(traces.forced);
    console.log("motion positions identical:", results.motionSame);
  }
  results.errors = errors;
} finally {
  fs.writeFileSync(out + "/results.json", JSON.stringify(results, null, 2));
  await browser.close();
}
if (errors.length) {
  console.error(errors);
  process.exitCode = 1;
}
