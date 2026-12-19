import { afterEach, expect, it, vi } from "vitest";
import { Scene } from "three";
import { Sound } from "../src/client/audio";
import { CombatEffects } from "../src/client/combat-effects";
import { STARTERS } from "../src/shared/defs";
import { addPlayer, createWorld, event } from "../src/shared/game";

const kill = { type: "kill", owner: "me", x: 0, y: 1, z: 0 } as const;

it("同一撃破は輪1個の色だけが白から金に変わり、再受信しても光り直さない", () => {
  const scene = new Scene();
  const fx = new CombatEffects(scene);
  const e = { ...kill, id: 1 };
  fx.event(e);
  const rim = fx.items[0].mesh;
  expect(rim.material.color.getHex()).toBe(0xffffff);
  fx.update(0.04);
  const middle = rim.material.color.getHex();
  expect(middle).not.toBe(0xffffff);
  expect(middle).not.toBe(0xffdb88);
  fx.event(e);
  expect(scene.children).toEqual([rim]);
  expect(rim.material.color.getHex()).toBe(middle);
  fx.update(0.05);
  expect(rim.material.color.getHex()).toBe(0xffdb88);
  fx.update(0.15);
  fx.event(e);
  expect(scene.children).toHaveLength(0);
  fx.clear();
  fx.event(e);
  expect(fx.items).toHaveLength(1);
  fx.clear();
});

it("大量撃破でも輪と光は合わせて10個。本人と大型を優先し床予告を残す", () => {
  const fx = new CombatEffects(new Scene());
  fx.localPlayer = "me";
  const floor = fx.add("ring", 0, 0, 0, 1, 1, 0xffffff)!;
  for (let id = 1; id <= 30; id++) fx.event({ ...kill, id, owner: "ally" });
  fx.event({ ...kill, id: 31 });
  fx.event({ ...kill, id: 32, type: "hit", enemyKind: "boss" });
  fx.event({ ...kill, id: 33 });
  const rims = fx.items.filter((item) => item.confirmation);
  expect(rims).toHaveLength(10);
  expect(rims.some((item) => item.confirmation === "personal")).toBe(true);
  expect(rims.some((item) => item.confirmation === "boss")).toBe(true);
  expect(fx.items).toContain(floor);
  fx.clear();
});

function fillWithShots(fx: CombatEffects, total: number) {
  for (let i = fx.items.length; i < total; i++)
    fx.add("flash", i, 0, 0, 1, 1, 0xffffff);
  expect(fx.items).toHaveLength(total);
}

it.each([96, 156])(
  "置換対象のない新規の輪は全体%d個から射撃枠に入らない",
  (limit) => {
    const fx = new CombatEffects(new Scene());
    fx.localPlayer = "me";
    if (limit === 96) {
      fx.detail = 0.65;
      fx.budget = 120;
    }
    fillWithShots(fx, limit);
    fx.event({ ...kill, id: 1 });
    expect(fx.items).toHaveLength(limit);
    expect(fx.items.some((item) => item.confirmation)).toBe(false);
    fx.clear();
  },
);

it.each([155, 156, 157, 180])(
  "全体%d個でも他者の輪だけを本人の輪に入れ替え、同格なら先着を残す",
  (total) => {
    const scene = new Scene();
    const fx = new CombatEffects(scene);
    fx.localPlayer = "me";
    for (let id = 1; id <= 10; id++)
      fx.event({ ...kill, id, x: id, owner: "ally" });
    fx.update(0.1);
    fillWithShots(fx, total);
    const shots = fx.items.filter((item) => item.kind === "flash");
    const positions = () =>
      fx.items
        .filter((item) => item.confirmation)
        .map((item) => item.mesh.position.x);
    fx.event({ ...kill, id: 11, x: 11, owner: "ally" });
    expect(positions()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    fx.event({ ...kill, id: 12, x: 12 });
    expect(positions()).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 12]);
    const personal = fx.items.find((item) => item.confirmation === "personal")!;
    expect(personal.mesh.material.color.getHex()).toBe(0xffffff);
    expect(personal.age).toBe(0);
    expect(fx.items).toHaveLength(total);
    expect(scene.children).toHaveLength(total);
    expect(fx.items.filter((item) => item.kind === "flash")).toEqual(shots);
    fx.clear();
  },
);

it.each([95, 96, 97, 120, 155, 156, 157, 180])(
  "全体%d個で大型の輪は他者、次に本人を置換し、同格は置換しない",
  (total) => {
    const fx = new CombatEffects(new Scene());
    fx.localPlayer = "me";
    const low = total <= 120;
    if (low) {
      fx.detail = 0.6;
      fx.budget = 120;
    }
    let id = 0;
    function boss(x: number) {
      fx.event({ ...kill, id: ++id, x, type: "hit", enemyKind: "boss" });
      fx.event({ ...kill, id: ++id, x });
    }
    fx.event({ ...kill, id: ++id, x: 1 });
    if (!low) fx.event({ ...kill, id: ++id, x: 2, owner: "ally" });
    for (let x = low ? 2 : 3; x <= 10; x++) boss(x);
    fillWithShots(fx, total);
    const rims = () => fx.items.filter((item) => item.confirmation);
    if (!low) {
      boss(11);
      expect(rims().some((item) => item.confirmation === "other")).toBe(false);
      expect(rims().some((item) => item.confirmation === "personal")).toBe(
        true,
      );
    }
    boss(12);
    expect(rims()).toHaveLength(10);
    expect(rims().every((item) => item.confirmation === "boss")).toBe(true);
    const positions = () => rims().map((item) => item.mesh.position.x);
    expect(positions()).toContain(12);
    const first = positions();
    boss(13);
    fx.event({ ...kill, id: ++id, x: 14 });
    expect(positions()).toEqual(first);
    fx.clear();
  },
);

afterEach(() => vi.unstubAllGlobals());

function mixer() {
  vi.stubGlobal("document", { hidden: false, addEventListener() {} });
  vi.stubGlobal("fetch", async () => ({ ok: false }));
  const sound = new Sound();
  const live = new Set<ReturnType<typeof source>>();
  const starts: object[] = [];
  const stopped: object[] = [];
  const node = { connect: () => node, disconnect() {} };
  function source() {
    return {
      ...node,
      playbackRate: { value: 1 },
      buffer: null as unknown,
      onended: undefined as undefined | (() => void),
      start() {
        live.add(this);
        starts.push(this.buffer as object);
      },
      stop() {
        live.delete(this);
        stopped.push(this.buffer as object);
      },
    };
  }
  const context = {
    currentTime: 0,
    state: "running",
    sampleRate: 48000,
    createBufferSource: source,
    createGain: () => ({ ...node, gain: { value: 0 } }),
    createStereoPanner: () => ({ ...node, pan: { value: 0 } }),
    createBuffer: (_: number, n: number) => ({
      getChannelData: () => new Float32Array(n),
    }),
  };
  const burst = { name: "burst" },
    clip = { name: "kill" },
    first = { name: "spitter-0" },
    second = { name: "spitter-1" },
    next = { name: "harrow-0" };
  Object.assign(sound, {
    context,
    master: node,
    buffers: new Map([
      ["burst", burst],
      ["kill", clip],
      ["anomaly:spitter-0", first],
      ["anomaly:spitter-1", second],
      ["anomaly:harrow-0", next],
    ]),
  });
  const w = createWorld("kill-fx");
  addPlayer(w, "me", STARTERS);
  const update = () => sound.update(w, "me", 0, true);
  update();
  // stop とブラウザーからの終了通知は別の時点で届く。
  function ending(buffer: object) {
    const voice = [...live].find((s) => s.buffer === buffer)!;
    return () => {
      live.delete(voice);
      voice.onended!();
    };
  }
  return {
    w,
    sound,
    context,
    update,
    live,
    starts,
    stopped,
    burst,
    clip,
    first,
    second,
    next,
    ending,
  };
}

function enemyMix(total: number, voices = 2, burstFirst = false) {
  const f = mixer();
  if (burstFirst) f.sound.play("burst");
  f.sound.play("anomaly:spitter-0");
  if (voices === 2) f.sound.play("anomaly:spitter-1");
  for (let i = f.live.size; i < total; i++)
    f.sound.play("burst", 1, 0, "burst-" + i);
  expect(f.live.size).toBe(total);
  return f;
}

it("案A：共有32音の最古が敵声なら本人撃破でそれだけを止め、終了通知後に次の声を通す", () => {
  const f = enemyMix(32);
  const ended = f.ending(f.first);
  f.context.currentTime = 0.68;
  event(f.w, kill);
  f.update();
  expect(f.stopped).toEqual([f.first]);
  expect(f.starts.filter((b) => b === f.clip)).toHaveLength(1);
  f.sound.play("anomaly:harrow-0");
  expect(f.starts).not.toContain(f.next);
  ended();
  f.context.currentTime = 1.32;
  f.sound.play("anomaly:harrow-0");
  expect(f.starts).toContain(f.next);
  expect(f.stopped).toEqual([f.first]);
  expect([...f.live].map((s) => s.buffer)).toContain(f.second);
});

it.each([
  [404, 0, true],
  [410, 0, false],
  [410, 10, true],
  [410, 25, true],
] as const)(
  "案A：共有31音で%dmsに爆発、撃破音の終了通知が%dms遅れるときの敵声",
  (at, delay, replace) => {
    const f = enemyMix(31);
    const ended = f.ending(f.first);
    f.context.currentTime = 0.005;
    event(f.w, kill);
    f.update();
    expect(f.stopped).toEqual([]);
    const killEnded = f.ending(f.clip);
    const endAt = 405 + delay;
    if (endAt <= at) killEnded();
    f.context.currentTime = at / 1000;
    f.sound.play("burst");
    expect(f.stopped).toEqual(replace ? [f.first] : []);
    if (endAt > at) killEnded();
    if (replace) ended();
    f.context.currentTime = (at + 40) / 1000;
    f.sound.play("anomaly:harrow-0");
    expect(f.starts.includes(f.next)).toBe(replace);
    expect(f.stopped).not.toContain(f.burst);
  },
);

it("45ms以内の本人撃破は1音分だけ数え、停止後に古い終了通知が届いても次の敵声を守る", () => {
  const f = enemyMix(31);
  event(f.w, kill);
  f.update();
  const oldKillEnded = f.ending(f.clip);
  f.context.currentTime = 0.02;
  event(f.w, kill);
  f.update();
  expect(f.starts.filter((b) => b === f.clip)).toHaveLength(1);
  expect(f.stopped).toEqual([]);
  f.sound.stop(true);
  f.context.currentTime = 1;
  f.sound.play("anomaly:spitter-0");
  f.sound.play("anomaly:spitter-1");
  oldKillEnded();
  const stops = f.stopped.length;
  for (let i = 0; i < 30; i++) f.sound.play("burst", 1, 0, "new-" + i);
  expect(f.stopped).toHaveLength(stops);
  event(f.w, kill);
  f.update();
  expect(f.stopped.slice(stops)).toEqual([f.first]);
});

it.each([
  ["他者の撃破", "ally", 2, false],
  ["敵声が1音", "me", 1, false],
  ["最古が爆発音", "me", 2, true],
] as const)(
  "案Aの対象外（%s）では共有音を止めない",
  (_, owner, voices, burstFirst) => {
    const f = enemyMix(32, voices, burstFirst);
    event(f.w, { ...kill, owner });
    f.update();
    expect(f.starts).toContain(f.clip);
    expect(f.stopped).toEqual([]);
  },
);

it("共有32音が鳴っていても撃破素材と強調音は専用16音内。再受信・遅延終了・停止も確認", () => {
  const f = mixer();
  for (let n = 0; n < 32; n++) f.sound.play("burst", 1, 0, "b" + n);
  expect(f.live.size).toBe(32);
  for (let n = 0; n < 30; n++) event(f.w, kill);
  f.update();
  expect(f.starts.filter((b) => b === f.clip)).toHaveLength(1);
  expect(f.live.size).toBe(34);
  f.update();
  expect(f.starts).toHaveLength(34);
  expect(f.stopped).toHaveLength(0);
  for (let n = 0; n < 30; n++) {
    f.context.currentTime += 0.1;
    event(f.w, kill);
    f.update();
    expect(f.live.size).toBeLessThanOrEqual(48);
  }
  expect(f.live.size).toBe(48);
  expect(f.stopped).not.toContain(f.burst);
  expect([...f.live].filter((s) => s.buffer === f.burst)).toHaveLength(32);
  f.sound.stop(true);
  expect(f.live.size).toBe(0);
});
