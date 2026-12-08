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
    const source = node({
      playbackRate: param(),
      stop() {},
      start(at = clock.now) {
        const gain = source.next;
        starts.push({
          clip: source.buffer?.clip ?? "",
          ms: Math.round((at - T0) * 1000),
          gain: +(gain?.gain?.value ?? NaN).toFixed(5),
          pan: +(gain?.next?.pan?.value ?? 0).toFixed(4),
        });
      },
    });
    return source;
  }
};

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
} finally {
  fs.rmSync(modulePath, { force: true });
}
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(
  out,
  JSON.stringify({ unit: "ms / gain / pan", results }, null, 2),
);
