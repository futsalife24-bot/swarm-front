import { it, expect } from "vitest";
import { accentSamples, CombatAccents } from "../src/client/combat-accents";
import { addPlayer, createWorld, event, type Event } from "../src/shared/game";
import { CombatAudio } from "../src/client/combat-audio";
import { STARTERS } from "../src/shared/defs";

it.each([44100, 48000])(
  "追加音は%iHzで有限、無音から始まり無音で終わり、加算用の余裕を持つ",
  (rate) => {
    for (const kind of ["shot", "hit", "kill", "sweep", "arc"] as const) {
      const samples = accentSamples(kind, rate);
      expect(Math.abs(samples[0]) + Math.abs(samples.at(-1)!)).toBe(0);
      const peak = samples.reduce((max, x) => Math.max(Math.abs(x), max), 0);
      expect(peak).toBeGreaterThan(0.055);
      expect(peak).toBeLessThan(0.4);
      expect(samples.length / rate).toBeLessThan(0.22);
      expect(samples.every(Number.isFinite)).toBe(true);
      const mean = samples.reduce((sum, x) => sum + x, 0) / samples.length;
      expect(Math.abs(mean)).toBeLessThan(0.003);
    }
  },
);

function fixture() {
  const w = createWorld("sound-playback");
  addPlayer(w, "me", STARTERS);
  const tracker = new CombatAudio();
  const mixer = new CombatAccents();
  const bus = {} as GainNode;
  const voices: {
    rate: number;
    buffer: AudioBuffer;
    stopped: boolean;
    stop: () => void;
  }[] = [];
  const c = {
    currentTime: 0,
    sampleRate: 48000,
    createBuffer: (_channels: number, n: number) => ({
      getChannelData: () => new Float32Array(n),
    }),
    createBufferSource: () => {
      const v = {
        buffer: null as unknown as AudioBuffer,
        playbackRate: { value: 1 },
        stopped: false,
        connect: (node: GainNode) => expect(node).toBe(bus),
        start: () =>
          voices.push(Object.assign(v, { rate: v.playbackRate.value })),
        stop() {
          v.stopped = true;
          v.onended?.();
        },
        disconnect() {},
        onended: undefined as undefined | (() => void),
      };
      return v;
    },
  };
  tracker.collect(w);
  const send = (type: Event["type"], extra: Partial<Event> = {}) =>
    event(w, { type, x: 0, y: 0, z: 1, owner: "me", ...extra });
  const consume = (room = 32, killRoom = 16) => {
    const last = tracker.consumed(w.run);
    tracker.collect(w);
    mixer.update(
      w,
      "me",
      last,
      c as unknown as AudioContext,
      bus,
      room,
      killRoom,
    );
  };
  return {
    w,
    c,
    mixer,
    voices,
    send,
    consume,
    playing: () => voices.filter((v) => !v.stopped),
  };
}

it("古い通知、協力相手、バディ通常攻撃、ガード、無音通知を重ねて鳴らさない", () => {
  const f = fixture();
  f.send("kill", { owner: "ally" });
  f.send("shot", { buddyEffect: "attack" });
  f.send("hit", { amount: 6, weapon: "rifle", guard: 0.3 });
  f.send("burst", { silent: true });
  f.send("shot", { weapon: "rifle", silent: true });
  f.consume();
  expect(f.voices).toHaveLength(0);
  f.send("shot", { weapon: "rifle" });
  f.send("hit", { weapon: "rifle", amount: 7 });
  f.consume();
  expect(f.voices).toHaveLength(2);
  f.voices.forEach((v) => v.stop());
  f.c.currentTime = 5;
  f.consume();
  expect(f.voices).toHaveLength(2);
});

it("同時の撃破・連鎖・発射を合わせて3音まで。元の音の枠が必要なら追加音から止める", () => {
  const f = fixture();
  for (let i = 0; i < 6; i++) {
    f.send("shot", { weapon: "rifle" });
    f.send("kill");
    f.send("burst", { frontEffect: "chain-lightning", silent: true });
  }
  f.consume();
  expect(f.playing()).toHaveLength(3);
  expect(f.voices[0].rate).toBeGreaterThan(1);
  f.consume(1, 1);
  expect(f.playing()).toHaveLength(2);
  f.consume(0, 1);
  expect(f.playing()[0]).toBe(f.voices[0]);
  expect(f.playing()).toHaveLength(1);
  f.consume(0, 0);
  expect(f.playing()).toHaveLength(0);
  f.consume(32);
  expect(f.playing()).toHaveLength(0);
});

it("短い間隔の連打を抑え、3・5体の節目は別の高さ。中断解除時に過去の音を流さない", () => {
  const f = fixture();
  f.send("kill");
  f.consume();
  f.send("kill");
  f.consume();
  expect(f.voices).toHaveLength(1);
  f.send("kill");
  f.consume();
  f.mixer.stop(false);
  expect(f.playing()).toHaveLength(0);
  f.consume();
  expect(f.playing()).toHaveLength(0);
  f.send("kill");
  f.send("kill");
  f.consume();
  expect(f.voices[2].rate).toBeGreaterThan(f.voices[1].rate);
  f.mixer.stop();
  f.send("kill");
  f.consume();
  expect(f.playing()[0].rate).toBe(1);
});
