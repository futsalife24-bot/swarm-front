import { build } from "esbuild";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import fs from "node:fs";

// 撃破音の再生予約を、同じ場面の並びで記録する。製品の Sound.update と Sound.play をそのまま通し、
// AudioContext だけを記録用の代役にして、AudioBufferSourceNode.start() に渡された時刻・音量・定位を残す。
// 変更前の checkout（または展開した src）でも同じスクリプトを実行し、--out を分けて突き合わせる。
//   node scripts/check-kill-feel-voices.mjs --out=<file.json>
// 展開した src だけの場所で実行するときは、素材の長さを読む場所を --public=<public フォルダ> で渡す。
// --fixture=<file.json> を付けると、更新をまたぐ場面の入力と、自分の撃破音以外の予約・停止を書き出す
// （変更前の版で実行して tests/fixtures/kill-feel-cross-update-base.json を作り直すときに使う）。
// 録音や聴感の確認ではない。通信も通さない（協力時の実 Worker 経由は check-kill-feel-network.mjs）。
const options = Object.fromEntries(
  process.argv.slice(2).map((arg) => arg.replace(/^--/, "").split("=")),
);
const out = options.out ?? "dist-validation/kill-feel/voices.json";
const publicDir = path.resolve(options.public ?? "public");
/** WAV の長さ（秒）。音が自然に鳴り終わる時刻を、実素材の長さから決める。 */
const seconds = new Map();
function wavSeconds(url) {
  const file = path.join(publicDir, new URL(url, "http://local").pathname);
  if (!seconds.has(file)) {
    const b = fs.readFileSync(file);
    let byteRate = 0,
      found;
    for (let o = 12; o + 8 <= b.length && found === undefined;) {
      const id = b.toString("latin1", o, o + 4),
        size = b.readUInt32LE(o + 4);
      if (id === "fmt ") byteRate = b.readUInt32LE(o + 16);
      if (id === "data") found = Math.min(size, b.length - o - 8) / byteRate;
      o += 8 + size + (size & 1);
    }
    if (!(found > 0)) throw Error(`WAV の長さを読めない: ${file}`);
    seconds.set(file, found);
  }
  return seconds.get(file);
}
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
  decodeAudioData = async (bytes) => {
    const clip = new TextDecoder().decode(bytes);
    return { clip, duration: wavSeconds(clip) };
  };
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
        playing.set(entry, {
          source,
          endAt: at + source.buffer.duration / source.playbackRate.value,
        });
      },
    });
    return source;
  }
};
// 鳴っている（または予約中の）音源。settle が、鳴り終わったか止められた音源の onended を呼ぶ。
// 実際のブラウザでは音が終わると onended が呼ばれ、製品側はそこで枠から外す。
// delay（ms）を渡すと、終了通知が鳴り終わり（または停止）から delay だけ遅れて届く場面になる。
// 実ブラウザでは、メインスレッドが塞がっている間、鳴り終わっても通知は届かない。
const playing = new Map();
function settle(delay = 0) {
  const late = delay / 1000 - 1e-9;
  for (const [entry, { source, endAt }] of playing)
    if (
      (entry.stopMs !== null &&
        (delay === 0 || T0 + entry.stopMs / 1000 + late <= clock.now)) ||
      endAt + (delay === 0 ? 0 : late) <= clock.now
    ) {
      playing.delete(entry);
      source.onended?.();
    }
}
const isKillClip = (s) => s.clip.replace(/^.*\//, "") === "kill.wav";
/**
 * 共通の枠に置く、自分の撃破音1音ぶんの席（kill.wav・定位0・音量0の無音の音源）。変更前の版には無い。
 * 変更前の自分の撃破音1音にあたるので、突き合わせでは自分の撃破音と同じく比べる対象から外す。
 */
const seat = (s) => isKillClip(s) && s.pan === 0 && s.gain === 0;
/** 自分の撃破音（kill.wav・定位0）。味方の撃破と直接鳴らす音は、定位を 0 以外にして区別する。 */
const own = (s) => isKillClip(s) && s.pan === 0 && s.gain !== 0;
/** 自分の撃破音でも席でもない音。変更前と予約・停止が同じであるべき音。 */
const comparable = (s) => !own(s) && !seat(s);
/** 乱数の列（種で決まる）。場面の seed があれば Math.random をこれにする。 */
const seeded = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// 音の選び方と再生速度の乱数を固定し、変更前後で同じ入力にする（seed のある場面は種で決まる列）。
const fixedRandom = () => 0.5;
Math.random = fixedRandom;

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

// 更新をまたぐ場面。steps は [最初の更新からの ms, その更新で起きること] の並び。
//   warn: 新しく予告を出す敵の数（並べた順）、own / mate: 自分・味方の撃破数、mateFirst: 味方の撃破が先に届く、
//   play: Sound.play に直接渡す [種類, キー] の並び（操作音など、世界の出来事を通らない音）。
// 更新の前に、その時刻までに鳴り終わったか止められた音源の onended を呼ぶ。世界の時刻も同じだけ進める。
const crossScenes = [
  {
    // 第3回監査の反例。変更前は 680ms の撃破音が古い敵の声を押し出し、1320ms の敵の声が鳴る。
    scene: "監査の反例: 予告1体→660msに30体→680msに自分1体→1320msに1体",
    prisms: 32,
    steps: [
      [0, { warn: 1 }],
      [660, { warn: 30 }],
      [680, { own: 1 }],
      [1320, { warn: 1 }],
    ],
  },
  {
    scene:
      "監査の混在試験: 敵の声2音と操作音・爆発音・予告音を各10音、20ms後に自分1体、さらに20ms後に敵の声",
    prisms: 0,
    steps: [
      [
        0,
        {
          play: [
            ["anomaly:spitter-0", "voice-a"],
            ["anomaly:spitter-1", "voice-b"],
            ...["menu", "rocketBurst", "warning"].flatMap((type) =>
              Array.from({ length: 10 }, (_, i) => [type, `${type}-${i}`]),
            ),
          ],
        },
      ],
      [20, { own: 1 }],
      [40, { play: [["anomaly:harrow-0", "voice-c"]] }],
    ],
  },
];
// 乱数で作る場面（種は固定）。予告のまとまり・撃破・直接鳴らす音を、いろいろな間隔の更新に散らす。
{
  let seed = 20261209;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (list) => list[Math.floor(random() * list.length)];
  for (let n = 1; n <= 10; n++) {
    const prisms = 90,
      steps = [];
    let ms = 0,
      left = prisms;
    for (let i = 0; i < 24; i++) {
      const step = {};
      const r = random();
      const warn = Math.min(
        left,
        r < 0.4
          ? 0
          : r < 0.85
            ? 1 + Math.floor(random() * 6)
            : 26 + Math.floor(random() * 9),
      );
      if (warn) step.warn = warn;
      left -= warn;
      if (random() < 0.5) step.own = pick([1, 1, 2, 3, 5]);
      if (random() < 0.3) {
        step.mate = pick([1, 1, 2]);
        if (random() < 0.5) step.mateFirst = true;
      }
      const plays = random() < 0.35 ? 1 + Math.floor(random() * 12) : 0;
      if (plays)
        step.play = Array.from({ length: plays }, () => {
          const type = pick([
            "menu",
            "rocketBurst",
            "rifle",
            "impact",
            "warning",
            "anomaly:harrow-0",
            "anomaly:calyx-1",
          ]);
          return [type, `${type}-${Math.floor(random() * 6)}`];
        });
      steps.push([ms, step]);
      ms += pick([16, 17, 33, 45, 50, 120, 250, 400, 660, 700]);
    }
    crossScenes.push({ scene: `乱数の場面${n}`, prisms, steps });
  }
}
// 第4回監査の反例（実 Chrome）を模した場面。共通の枠に敵の声2音と長い爆発音29音（31音）、
// 5ms に自分1体（変更前は kill.wav 約400ms が32音目）、kill.wav が鳴り終わる約405ms をまたいで別キーの爆発音、
// その後に3つ目の敵の声。endedDelay は終了通知（onended）が届くまでの遅れ（ms）。
// 変更前は、通知が届く前に爆発音が来ると kill.wav が枠に残り、一番古い敵の声が止まって、新しい敵の声が入る。
const longFill = (voices) => [
  ...voices,
  ...Array.from({ length: 31 - voices.length }, (_, i) => [
    "rocketBurst",
    `fill-${i}`,
  ]),
];
for (const burst of [404, 410])
  for (const endedDelay of [0, 10, 25])
    crossScenes.push({
      scene: `第4回監査の31音境界: 5msに自分1体、${burst}msに爆発、${burst + 40}msに敵の声（終了通知${endedDelay}ms遅れ）`,
      prisms: 0,
      endedDelay,
      steps: [
        [
          0,
          {
            play: longFill([
              ["anomaly:spitter-0", "voice-a"],
              ["anomaly:spitter-1", "voice-b"],
            ]),
          },
        ],
        [5, { own: 1 }],
        [burst, { play: [["rocketBurst", "late"]] }],
        [burst + 40, { play: [["anomaly:harrow-0", "voice-c"]] }],
      ],
    });
// 第4回監査の乱数境界を模した場面。再生速度などの乱数を種ごとの列にする（変更前後で同じ種）。
// 最初に自分5体、1900ms に31音、2000ms に自分1体、2400ms に爆発、2440ms に敵の声。
for (const endedDelay of [0, 25])
  for (let seed = 1; seed <= 16; seed++)
    crossScenes.push({
      scene: `第4回監査の乱数境界: 種${seed}（終了通知${endedDelay}ms遅れ）`,
      prisms: 0,
      seed,
      endedDelay,
      steps: [
        [0, { own: 5 }],
        [
          1900,
          {
            play: longFill([
              ["anomaly:spitter-0", "voice-a"],
              ["anomaly:spitter-1", "voice-b"],
            ]),
          },
        ],
        [2000, { own: 1 }],
        [2400, { play: [["rocketBurst", "late"]] }],
        [2440, { play: [["anomaly:harrow-0", "voice-c"]] }],
      ],
    });
// 乱数の場面を、乱数を種ごとの列にし、終了通知を 15ms 遅らせて繰り返す。
for (let n = 1; n <= 10; n++) {
  const base = crossScenes.find((s) => s.scene === `乱数の場面${n}`);
  crossScenes.push({
    scene: `乱数の場面${n}（乱数の種${100 + n}・終了通知15ms遅れ）`,
    prisms: base.prisms,
    seed: 100 + n,
    endedDelay: 15,
    steps: base.steps,
  });
}

const results = [];
const dense = [];
const cross = [];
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
    const kills = starts.filter((s) => isKillClip(s) && !seat(s));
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
    // 席（無音）は sources に入れず、seats に分けて残す。
    const seats = starts.filter(seat).map(({ ms, stopMs }) => ({ ms, stopMs }));
    const sources = starts
      .filter((s) => !seat(s))
      .map(({ clip, ms, gain, pan, stopMs }) => ({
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
      ...(seats.length ? { seats } : {}),
    };
    dense.push(row);
    console.log(
      `${row.scene}\n  予約 ${row.total}音、停止 ${row.stopped}音\n  自分: ${show(mine)}\n  味方: ${show(teammate)}\n  撃破以外: ${others.length}音、うち停止 ${row.others.stopped}音`,
    );
  }
  for (const { scene, prisms: count, steps, seed, endedDelay } of crossScenes) {
    clock.now = T0;
    playing.clear();
    Math.random = seed === undefined ? fixedRandom : seeded(seed);
    const sound = new Sound();
    sound.unlock();
    await sound.load();
    const world = g.createWorld("kill-feel-cross"),
      me = g.addPlayer(world, "me"),
      other = g.addPlayer(world, "other");
    g.start(world);
    world.front = { enemyCap: 96 };
    const prisms = [];
    for (let i = 0; i < count; i++) {
      const e = g.spawn(
        world,
        "spitter",
        me.x + (i % 6) - 3,
        me.z - 9 - Math.floor(i / 6),
      );
      e.wind = 0;
      prisms.push(e);
    }
    sound.update(world, me.id, 0, true); // 初回はトラッカー初期化だけ
    starts = [];
    const time0 = world.time;
    let id = Math.max(0, ...world.events.map((e) => e.id)),
      warned = 0;
    const kills = (owner, n = 0) => {
      for (let i = 0; i < n; i++)
        world.events.push({
          id: ++id,
          type: "kill",
          owner,
          x: me.x + 30,
          y: 1,
          z: me.z,
        });
    };
    // 敵の声が同時にいくつ生きていたか（予約した時点で数える）。製品の上限は2。
    let voicesAtOnce = 0;
    const voice = (s) => s.clip.includes("anomaly-voice");
    for (const [ms, step] of steps) {
      clock.now = T0 + ms / 1000;
      world.time = time0 + ms / 1000;
      settle(endedDelay);
      if (step.mateFirst) kills(other.id, step.mate);
      kills(me.id, step.own);
      if (!step.mateFirst) kills(other.id, step.mate);
      for (let i = 0; i < (step.warn ?? 0); i++) prisms[warned++].wind = 0.3;
      sound.update(world, me.id, 0, true);
      for (const [type, key] of step.play ?? []) sound.play(type, 1, 0.3, key);
      voicesAtOnce = Math.max(
        voicesAtOnce,
        [...playing].filter(
          ([s, { endAt }]) =>
            voice(s) && s.stopMs === null && endAt > clock.now,
        ).length,
      );
    }
    Math.random = fixedRandom;
    const seats = starts.filter(seat).map(({ ms, stopMs }) => ({ ms, stopMs }));
    const sources = starts
      .filter((s) => !seat(s))
      .map(({ clip, ms, gain, pan, stopMs }) => ({
        clip: clip.replace(/^.*\//, ""),
        ms,
        gain,
        pan,
        stopMs,
      }));
    const mine = sources.filter(own),
      others = sources.filter(comparable);
    cross.push({
      scene,
      prisms: count,
      ...(seed === undefined ? {} : { seed }),
      ...(endedDelay === undefined ? {} : { endedDelay }),
      steps,
      voicesAtOnce,
      sources,
      ...(seats.length ? { seats } : {}),
    });
    console.log(
      `${scene}\n  自分の撃破音 ${mine.length}音（停止 ${mine.filter((s) => s.stopMs !== null).length}）、それ以外 ${others.length}音（停止 ${others.filter((s) => s.stopMs !== null).length}）、敵の声 ${starts.filter(voice).length}音（同時に最大 ${voicesAtOnce}）`,
    );
  }
} finally {
  fs.rmSync(modulePath, { force: true });
}
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(
  out,
  JSON.stringify({ unit: "ms / gain / pan", results, dense, cross }, null, 2),
);
// 更新をまたぐ場面の入力と、自分の撃破音以外の予約・停止 [素材, 開始ms, 音量, 定位, 停止ms] を書き出す。
if (options.fixture)
  fs.writeFileSync(
    options.fixture,
    JSON.stringify({
      note: "scripts/check-kill-feel-voices.mjs --fixture で書き出した、変更前の版（base）の予約と停止。others は自分の撃破音（kill.wav・定位0）以外で、[素材, 開始ms, 音量, 定位, 停止ms]。",
      base: options.label ?? "",
      scenes: cross.map(
        ({ scene, prisms, seed, endedDelay, steps, sources }) => ({
          scene,
          prisms,
          ...(seed === undefined ? {} : { seed }),
          ...(endedDelay === undefined ? {} : { endedDelay }),
          steps,
          others: sources
            .filter(comparable)
            .map((s) => [s.clip, s.ms, s.gain, s.pan, s.stopMs]),
        }),
      ),
    }) + "\n",
  );

// --before=<変更前の出力> を渡すと、共通の枠が埋まる場面を変更前と突き合わせる。
// 自分の撃破音（kill.wav・定位0）以外の音について、変更前に止められなかった音が変更後に止められていたら失敗。
// 自分の撃破音は、鳴る前に止められたものが1つでもあれば失敗。
if (options.before) {
  const recorded = JSON.parse(fs.readFileSync(options.before, "utf8"));
  const before = recorded.dense;
  const problems = [];
  // 更新をまたぐ場面: 自分の撃破音以外は、予約（素材・時刻・音量・定位）も停止の時刻も変更前と同じであること。
  // 自分の撃破音は、鳴る前に止められていないこと。敵の声は同時に2音を超えないこと。
  for (const row of cross) {
    const old = (recorded.cross ?? []).find((r) => r.scene === row.scene);
    if (!old) {
      problems.push(`${row.scene}: 変更前の記録に無い`);
      continue;
    }
    const a = old.sources.filter(comparable),
      b = row.sources.filter(comparable);
    const key = (s) => JSON.stringify([s.clip, s.ms, s.gain, s.pan, s.stopMs]);
    if (a.length !== b.length || a.some((s, i) => key(s) !== key(b[i]))) {
      const i = a.findIndex((s, n) => !b[n] || key(s) !== key(b[n]));
      problems.push(
        `${row.scene}: 自分の撃破音以外の予約・停止が変更前と違う（変更前 ${a.length}音／今回 ${b.length}音、最初の違い ${i < 0 ? a.length : i}番目: 変更前 ${a[i] ? key(a[i]) : "なし"}／今回 ${b[i < 0 ? a.length : i] ? key(b[i < 0 ? a.length : i]) : "なし"}）`,
      );
    }
    for (const s of row.sources)
      if (own(s) && s.stopMs !== null && s.stopMs <= s.ms)
        problems.push(
          `${row.scene}: 自分の撃破音（${s.ms}ms）が鳴る前に止められた`,
        );
    if (row.voicesAtOnce > 2)
      problems.push(`${row.scene}: 敵の声が同時に ${row.voicesAtOnce}音`);
  }
  for (const row of dense) {
    const old = before.find((r) => r.scene === row.scene);
    if (!old) {
      problems.push(`${row.scene}: 変更前の記録に無い`);
      continue;
    }
    const a = old.sources.filter(comparable),
      b = row.sources.filter(comparable);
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
      : `変更前との突き合わせ: 問題なし（枠が埋まる ${dense.length}場面、更新をまたぐ ${cross.length}場面）`,
  );
  if (problems.length) process.exit(1);
}
