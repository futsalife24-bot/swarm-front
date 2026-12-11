import { build } from "esbuild";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import fs from "node:fs";
import assert from "node:assert/strict";

// 協力2クライアントの撃破音の判定を、実Worker（npm run server:test）経由の状態で比べる。
// 各クライアントは製品の Sound.update をそのまま通し、AudioContext だけ記録用の代役にする。
// 記録は2種類。killPlays は Sound.play の呼び出し、killStarts は 45ms の合流を通った後に
// AudioBufferSourceNode.start() へ実際に渡された予約（時刻・音量・定位）。時計は実時間。
// 自分の撃破音は Sound.play を通らない（専用の枠で予約する）ので、撃った本人の分は killStarts で見る。
// 変更前の checkout でも同じスクリプトを実行し、--out を分けて出力を突き合わせる。
//   node scripts/check-kill-feel-network.mjs --out=<file.json>
const options = Object.fromEntries(
  process.argv.slice(2).map((arg) => arg.replace(/^--/, "").split("=")),
);
const out = options.out ?? "dist-validation/kill-feel/network.json";
const realFetch = globalThis.fetch;
const param = () => ({ value: 0, setTargetAtTime() {} });
// connect の先を覚えておき、start() のときに音量と定位のノードをたどる。
const node = () => {
  const self = {
    next: undefined,
    connect(o) {
      self.next = o;
      return o;
    },
    disconnect() {},
  };
  return self;
};
// Vite の依存走査は大きい repo で 60 秒を超えるので、esbuild で1本に束ねて読む。
const bundled = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `export * as g from './src/shared/game';
      export {STARTERS} from './src/shared/defs';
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
  `kill-feel-network-${process.pid}.mjs`,
);
fs.writeFileSync(modulePath, bundled.outputFiles[0].text);
// 製品モジュールは読込時に document/window を見るので、先に代役を入れる。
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
globalThis.fetch = (url, init) =>
  String(url).startsWith("http")
    ? realFetch(url, init)
    : Promise.resolve({
        ok: true,
        // 素材の中身の代わりに URL を渡し、どの音の予約かを見分ける。
        arrayBuffer: async () => new TextEncoder().encode(String(url)).buffer,
      });
globalThis.AudioContext = class {
  state = "running";
  born = performance.now();
  starts = [];
  get currentTime() {
    return (performance.now() - this.born) / 1000;
  }
  destination = {};
  decodeAudioData = async (bytes) => ({
    clip: new TextDecoder().decode(bytes),
  });
  resume = async () => {};
  addEventListener() {}
  createGain() {
    return Object.assign(node(), { gain: param() });
  }
  createStereoPanner() {
    return Object.assign(node(), { pan: param() });
  }
  createDynamicsCompressor() {
    return {
      ...node(),
      threshold: param(),
      knee: param(),
      ratio: param(),
      attack: param(),
      release: param(),
    };
  }
  createBuffer(_c, length) {
    return { getChannelData: () => new Float32Array(length) };
  }
  get sampleRate() {
    return 44100;
  }
  createBufferSource() {
    const context = this;
    const source = Object.assign(node(), {
      playbackRate: param(),
      stop() {},
      start(at = context.currentTime) {
        const gain = source.next;
        context.starts.push({
          clip: source.buffer?.clip ?? "",
          at,
          wait: +(at - context.currentTime).toFixed(4),
          gain: +(gain?.gain?.value ?? NaN).toFixed(5),
          pan: +(gain?.next?.pan?.value ?? 0).toFixed(4),
        });
      },
    });
    return source;
  }
};

const { g, STARTERS, Sound } = await import(pathToFileURL(modulePath).href);
const clients = [];
const key = /^ROOM_CREATION_KEY="([a-f0-9]{64})"$/m.exec(
  fs.readFileSync(".dev.vars", "utf8"),
)?.[1];
if (!key) throw Error("Local test credential unavailable");
const api = "http://127.0.0.1:8789";
async function wait(fn, label, ms = 20000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw Error("Timeout " + label);
}
try {
  const response = await realFetch(api + "/rooms", {
    method: "POST",
    headers: { "X-Room-Creation-Key": key },
  });
  assert.equal(response.status, 200);
  const { code } = await response.json();
  for (let i = 0; i < 2; i++) {
    const sound = new Sound();
    sound.unlock();
    await sound.load();
    const c = {
      ws: new WebSocket(`ws://127.0.0.1:8789/rooms/${code}`),
      id: null,
      states: [],
      plays: [],
      errors: [],
      sound,
    };
    const play = sound.play.bind(sound);
    sound.play = (type, gain = 1, pan = 0, k = type, delay = 0) => {
      c.plays.push({
        type,
        gain: +gain.toFixed(4),
        pan: +pan.toFixed(4),
        key: k,
        delay,
        run: c.states.at(-1)?.run,
      });
      return play(type, gain, pan, k, delay);
    };
    clients.push(c);
    c.ws.onopen = () => c.ws.send(JSON.stringify({ type: "hello" }));
    c.ws.onmessage = (event) => {
      const m = JSON.parse(event.data);
      if (m.type === "welcome") {
        c.id = m.id;
        c.ws.send(
          JSON.stringify({ type: "equip", weapons: STARTERS.slice(0, 2) }),
        );
      }
      if (m.type === "state") {
        c.states.push(m.world);
        if (c.id) c.sound.update(m.world, c.id, 0, true);
      }
      if (m.type === "error") c.errors.push(m.message ?? m.error);
    };
    await wait(() => c.id, "join");
  }
  assert.ok(
    (await realFetch(`${api}/fixtures/${code}/reward`, { method: "POST" })).ok,
  );
  await wait(
    () =>
      clients.every((c) => c.states.some((w) => w.run.startsWith("fixture-"))),
    "fixture",
  );
  const sender = clients[0],
    w = sender.states.at(-1),
    p = w.players.find((p) => p.id === sender.id),
    e = w.enemies.find((e) => e.kind === "boss");
  const input = {
    ...g.neutral(),
    seq: 1,
    fire: true,
    yaw: Math.atan2(e.x - p.x, -(e.z - p.z)),
    pitch: Math.atan2(
      g.eye(e) - ((p.y ?? 0) + 1.5),
      Math.hypot(e.x - p.x, e.z - p.z),
    ),
  };
  sender.ws.send(JSON.stringify({ type: "input", input }));
  await wait(
    () =>
      clients.every((c) =>
        c.states.some((w) => w.events.some((x) => x.type === "kill")),
      ),
    "both clients kill",
  );
  sender.ws.send(
    JSON.stringify({ type: "input", input: { ...input, seq: 2, fire: false } }),
  );
  await new Promise((r) => setTimeout(r, 500));
  const kill = sender.states
    .flatMap((w) => w.events)
    .find((x) => x.type === "kill");
  const peer = clients[1].states
    .flatMap((w) => w.events)
    .find((x) => x.id === kill.id);
  assert.deepEqual(peer, kill);
  assert.equal(kill.owner, sender.id);
  const summary = clients.map((c, i) => {
    const me = c.states.at(-1).players.find((p) => p.id === c.id);
    return {
      client: i,
      id: c.id,
      ownsKill: kill.owner === c.id,
      distance: +Math.hypot(kill.x - me.x, kill.z - me.z).toFixed(3),
      killPlays: c.plays.filter(
        (q) => q.type === "kill" && q.run?.startsWith("fixture-"),
      ),
      killStarts: c.sound.context.starts
        .filter((q) => q.clip.endsWith("kill.wav"))
        .map(({ wait, gain, pan }, _i, all) => ({
          wait,
          gain,
          pan,
          total: all.length,
        })),
      errors: c.errors,
    };
  });
  fs.mkdirSync(out.replace(/[\\/][^\\/]*$/, ""), { recursive: true });
  fs.writeFileSync(
    out,
    JSON.stringify(
      { realWorker: true, clients: 2, kill, peerMatches: true, summary },
      null,
      2,
    ),
  );
  console.log(JSON.stringify(summary, null, 1));
  assert.ok(clients.every((c) => !c.errors.length));
} finally {
  for (const c of clients) c.ws.close();
  fs.rmSync(modulePath, { force: true });
}
