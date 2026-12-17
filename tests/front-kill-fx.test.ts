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

afterEach(() => vi.unstubAllGlobals());

function mixer() {
  vi.stubGlobal("document", { hidden: false, addEventListener() {} });
  vi.stubGlobal("fetch", async () => ({ ok: false }));
  const sound = new Sound();
  const live = new Set<{ buffer: unknown }>();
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
    clip = { name: "kill" };
  Object.assign(sound, {
    context,
    master: node,
    buffers: new Map([
      ["burst", burst],
      ["kill", clip],
    ]),
  });
  const w = createWorld("kill-fx");
  addPlayer(w, "me", STARTERS);
  const update = () => sound.update(w, "me", 0, true);
  update();
  return { w, sound, context, update, live, starts, stopped, burst, clip };
}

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
