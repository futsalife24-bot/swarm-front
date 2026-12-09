import { build } from "esbuild";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import fs from "node:fs";

// 撃破音の再生予約を、同じ場面の並びで記録する。製品の Sound.update と Sound.play をそのまま通し、
// AudioContext だけを記録用の代役にして、AudioBufferSourceNode.start() に渡された時刻・音量・定位を残す。
// 変更前の checkout（または展開した src）でも同じスクリプトを実行し、--out を分けて突き合わせる。
//   node scripts/check-kill-feel-voices.mjs --out=<file.json>
// 録音や聴感の確認ではない。通信も通さない（協力時の実 Worker 経由は check-kill-feel-network.mjs）。
const options = Object.fromEntries(
  process.argv.slice(2).map((arg) => arg.replace(/^--/, "").split("=")),
);
const out = options.out ?? "dist-validation/kill-feel/voices.json";
const bundled = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `export * as g from './src/shared/game';
      export {Sound} from './src/client/audio';`,
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  loader: { ".png": "dataurl", ".webp": "dataurl", ".jpg": "dataurl" },
  define: { "import.meta.env": JSON.stringify({ DEV: false, BASE_URL: "/" }) },
  // BGM は <audio> 要素を作るので、単体テストと同じ代役に差し替える（効果音の判定には無関係）。
  plugins: [
    {
      name: "bgm-stub",
      setup(b) {
        b.onResolve({ filter: /^\.\/bgm$/ }, () => ({
          path: "bgm",
          namespace: "stub",
        }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents:
            "export const backgroundMusic = () => ({ volume: 1, unlock() {} });",
          loader: "js",
        }));
      },
    },
  ],
});
const modulePath = path.join(
  os.tmpdir(),
  `kill-feel-voices-${process.pid}.mjs`,
);
fs.writeFileSync(modulePath, bundled.outputFiles[0].text);

// 時計は場面の中で手で進める（秒）。
const T0 = 5;
const clock = { now: T0 };
let starts = [];
const param = () => ({ value: 0, setTargetAtTime() {} });
const node = (extra = {}) => {
  const self = {
    next: undefined,
    connect(o) {
      self.next = o;
      return o;
    },
    disconnect() {},
    ...extra,
  };
  return self;
};
globalThis.document = Object.assign(new EventTarget(), { hidden: false });
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.Audio ??= class {
  play() {
    return Promise.resolve();
  }
  pause() {}
  load() {}
  addEventListener() {}
  removeEventListener() {}
};
// 素材の中身の代わりに URL を渡し、どの音の予約かを buffer から見分ける。
globalThis.fetch = (url) =>
  Promise.resolve({
    ok: true,
    arrayBuffer: async () => new TextEncoder().encode(String(url)).buffer,
  });
globalThis.AudioContext = class {
  state = "running";
  get currentTime() {
    return clock.now;
  }
  destination = {};
  decodeAudioData = async (bytes) => ({
    clip: new TextDecoder().decode(bytes),
  });
  resume = async () => {};
  addEventListener() {}
  createGain() {
    return node({ gain: param() });
  }
  createStereoPanner() {
    return node({ pan: param() });
  }
  createDynamicsCompressor() {
    return node({
      threshold: param(),
      knee: param(),
      ratio: param(),
      attack: param(),
      release: param(),
    });
  }
  createBuffer(_c, length) {
    return { getChannelData: () => new Float32Array(length) };
  }
  get sampleRate() {
    return 44100;
  }
  createBufferSource() {
    // 同じ音源の start() と stop() を1件の記録に対応付ける。stopMs は stop() が呼ばれた時計の時刻。
    let entry;
    const source = node({
      playbackRate: param(),
      stop() {
        if (entry) entry.stopMs = Math.round((clock.now - T0) * 1000);
      },
      start(at = clock.now) {
        const gain = source.next;
        entry = {
          clip: source.buffer?.clip ?? "",
          ms: Math.round((at - T0) * 1000),
          gain: +(gain?.gain?.value ?? NaN).toFixed(5),
          pan: +(gain?.next?.pan?.value ?? 0).toFixed(4),
          stopMs: null,
        };
        starts.push(entry);
      },
    });
    return source;
  }
};
// 音の選び方と再生速度の乱数を固定し、変更前後で同じ入力にする。
Math.random = () => 0.5;

const { g, Sound } = await import(pathToFileURL(modulePath).href);

// 場面: [最初の更新からの ms, だれが, 何体] の並び。同じ ms の行は同じ更新で届く（上から順）。
// 撃破位置は自分の右 30m（味方の定位は 0.85、自分は 0）。survival は生存戦。
const scenes = [
  ["自分1体", [[0, "自分", 1]]],
  ["自分2体、同じ更新", [[0, "自分", 2]]],
  ["自分3体、同じ更新", [[0, "自分", 3]]],
  ["自分4体、同じ更新", [[0, "自分", 4]]],
  ["自分5体、同じ更新", [[0, "自分", 5]]],
  ["生存戦で自分5体、同じ更新", [[0, "自分", 5]], true],
  ["味方5体、同じ更新", [[0, "味方", 5]]],
  [
    "味方1体の 20ms 後に味方1体",
    [
      [0, "味方", 1],
      [20, "味方", 1],
    ],
  ],
  [
    "味方1体の 50ms 後に味方1体",
    [
      [0, "味方", 1],
      [50, "味方", 1],
    ],
  ],
  [
    "味方1体の後に自分5体、同じ更新",
    [
      [0, "味方", 1],
      [0, "自分", 5],
    ],
  ],
  [
    "自分5体の後に味方1体、同じ更新",
    [
      [0, "自分", 5],
      [0, "味方", 1],
    ],
  ],
  [
    "味方1体の 20ms 後に自分5体",
    [
      [0, "味方", 1],
      [20, "自分", 5],
    ],
  ],
  [
    "自分1体の 20ms 後に味方1体",
    [
      [0, "自分", 1],
      [20, "味方", 1],
    ],
  ],
  [
    "味方→自分→味方が 0／30／50ms",
    [
      [0, "味方", 1],
      [30, "自分", 1],
      [50, "味方", 1],
    ],
  ],
  [
    "自分5体の 20ms 後に自分5体",
    [
      [0, "自分", 5],
      [20, "自分", 5],
    ],
  ],
  [
    "自分1体の 20ms 後に自分1体",
    [
      [0, "自分", 1],
      [20, "自分", 1],
    ],
  ],
  [
    "自分1体の 20ms 後に自分4体",
    [
      [0, "自分", 1],
      [20, "自分", 4],
    ],
  ],
  [
    "自分5体の 50ms 後に自分5体",
    [
      [0, "自分", 5],
      [50, "自分", 5],
    ],
  ],
  [
    "生存戦で自分1体の 20ms 後に自分5体",
    [
      [0, "自分", 1],
      [20, "自分", 5],
    ],
    true,
  ],
];

const results = [];
const dense = [];
try {
  for (const [name, steps, survival] of scenes) {
    clock.now = T0;
    const sound = new Sound();
    sound.unlock();
    await sound.load();
    const world = g.createWorld("kill-feel-voices"),
      me = g.addPlayer(world, "me"),
      other = g.addPlayer(world, "other");
    g.start(world);
    if (survival) world.front = { survivalBuildVersion: 1 };
    sound.update(world, me.id, 0, true); // 初回はトラッカー初期化だけ
    starts = [];
    let id = Math.max(0, ...world.events.map((e) => e.id));
    const times = [...new Set(steps.map(([ms]) => ms))];
    for (const ms of times) {
      for (const [at, who, n] of steps)
        if (at === ms)
          for (let i = 0; i < n; i++)
            world.events.push({
              id: ++id,
              type: "kill",
              owner: who === "自分" ? me.id : other.id,
              x: me.x + 30,
              y: 1,
              z: me.z,
            });
      clock.now = T0 + ms / 1000;
      sound.update(world, me.id, 0, true);
    }
    const kills = starts.filter((s) => s.clip.endsWith("kill.wav"));
    const pick = (mine) =>
      kills
        .filter((s) => (s.pan === 0) === mine)
        .map(({ ms, gain, pan }) => ({ ms, gain, pan }));
    const row = { scene: name, mine: pick(true), teammate: pick(false) };
    results.push(row);
    const show = (list) =>
      list.length ? list.map((s) => `${s.ms}ms×${s.gain}`).join(" ") : "なし";
    console.log(
      `${name}\n  自分: ${show(row.mine)}\n  味方: ${show(row.teammate)}`,
    );
  }
  // 共通の32音の枠が埋まる場面。予告を出す敵（PRISM）を warnings 体並べ、撃破と同じ更新で全個体に予告を出させる。
  // 1回の更新の中では時計が進まないので、止められた音は開始と同じ時刻（鳴る前）に止まる。
  // 撃破は自分5体と味方1体（自分の右 30m）。order は同じ更新に届く順。
  const denseScenes = [];
  // 30体は変更前の共通の枠がちょうど32音で埋まる数（予告30＋敵の声1＋撃破1）。31体以上は変更前からあふれる。
  for (const warnings of [0, 28, 30, 31, 40])
    for (const order of ["味方→自分", "自分→味方"])
      denseScenes.push({ warnings, order });
  for (const { warnings, order } of denseScenes) {
    clock.now = T0;
    const sound = new Sound();
    sound.unlock();
    await sound.load();
    const world = g.createWorld("kill-feel-dense"),
      me = g.addPlayer(world, "me"),
      other = g.addPlayer(world, "other");
    g.start(world);
    world.front = { enemyCap: 96 };
    const prisms = [];
    for (let i = 0; i < warnings; i++) {
      const e = g.spawn(
        world,
        "spitter",
        me.x + (i % 6) - 3,
        me.z - 9 - Math.floor(i / 6),
      );
      e.wind = 0;
      prisms.push(e);
    }
    sound.update(world, me.id, 0, true); // 初回はトラッカー初期化だけ（敵の予告なしを覚える）
    starts = [];
    let id = Math.max(0, ...world.events.map((e) => e.id));
    for (const who of order.split("→"))
      for (let i = 0; i < (who === "自分" ? 5 : 1); i++)
        world.events.push({
          id: ++id,
          type: "kill",
          owner: who === "自分" ? me.id : other.id,
          x: me.x + 30,
          y: 1,
          z: me.z,
        });
    for (const e of prisms) e.wind = 0.3;
    sound.update(world, me.id, 0, true);
    const sources = starts.map(({ clip, ms, gain, pan, stopMs }) => ({
      clip: clip.replace(/^.*\//, ""),
      ms,
      gain,
      pan,
      stopMs,
    }));
    const isKill = (s) => s.clip === "kill.wav";
    const show = (list) =>
      list.length
        ? list
            .map((s) => `${s.ms}ms${s.stopMs === null ? "" : "(停止)"}`)
            .join(" ")
        : "なし";
    const mine = sources.filter((s) => isKill(s) && s.pan === 0),
      teammate = sources.filter((s) => isKill(s) && s.pan !== 0),
      others = sources.filter((s) => !isKill(s));
    const row = {
      scene: `予告${warnings}体、${order}`,
      total: sources.length,
      stopped: sources.filter((s) => s.stopMs !== null).length,
      mine,
      teammate,
      others: {
        total: others.length,
        stopped: others.filter((s) => s.stopMs !== null).length,
      },
      sources,
    };
    dense.push(row);
    console.log(
      `${row.scene}\n  予約 ${row.total}音、停止 ${row.stopped}音\n  自分: ${show(mine)}\n  味方: ${show(teammate)}\n  撃破以外: ${others.length}音、うち停止 ${row.others.stopped}音`,
    );
  }
} finally {
  fs.rmSync(modulePath, { force: true });
}
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(
  out,
  JSON.stringify({ unit: "ms / gain / pan", results, dense }, null, 2),
);

// --before=<変更前の出力> を渡すと、共通の枠が埋まる場面を変更前と突き合わせる。
// 自分の撃破音（kill.wav・定位0）以外の音について、変更前に止められなかった音が変更後に止められていたら失敗。
// 自分の撃破音は、鳴る前に止められたものが1つでもあれば失敗。
if (options.before) {
  const before = JSON.parse(fs.readFileSync(options.before, "utf8")).dense;
  const own = (s) => s.clip === "kill.wav" && s.pan === 0;
  const problems = [];
  for (const row of dense) {
    const old = before.find((r) => r.scene === row.scene);
    if (!old) {
      problems.push(`${row.scene}: 変更前の記録に無い`);
      continue;
    }
    const a = old.sources.filter((s) => !own(s)),
      b = row.sources.filter((s) => !own(s));
    const same =
      a.length === b.length &&
      a.every(
        (s, i) =>
          s.clip === b[i].clip &&
          s.ms === b[i].ms &&
          s.gain === b[i].gain &&
          s.pan === b[i].pan,
      );
    if (!same)
      problems.push(`${row.scene}: 自分の撃破音以外の予約が変更前と違う`);
    else
      a.forEach((s, i) => {
        if (s.stopMs === null && b[i].stopMs !== null)
          problems.push(
            `${row.scene}: 変更前は残った ${s.clip}（${s.ms}ms）が止められた`,
          );
      });
    for (const s of row.sources)
      if (own(s) && s.stopMs !== null && s.stopMs <= s.ms)
        problems.push(
          `${row.scene}: 自分の撃破音（${s.ms}ms）が鳴る前に止められた`,
        );
  }
  console.log(
    problems.length
      ? `変更前との突き合わせ: 失敗 ${problems.length}件\n${problems.join("\n")}`
      : `変更前との突き合わせ: 問題なし（${dense.length}場面）`,
  );
  if (problems.length) process.exit(1);
}
