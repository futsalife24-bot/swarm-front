import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as T from "three";
import { Sound } from "../src/client/audio";
import { CombatEffects } from "../src/client/combat-effects";
import {
  combatCueGain,
  KILL_FEEL,
  killBurstShape,
  killTarget,
  killVoiceCap,
  killVoiceCount,
} from "../src/client/kill-feel";
import { pixelDebrisTexture } from "../src/client/pixel-particles";
import {
  addPlayer,
  createWorld,
  start,
  type Event,
  type World,
} from "../src/shared/game";

vi.mock("../src/client/bgm", () => ({
  backgroundMusic: () => ({ volume: 1, unlock() {} }),
}));

const fall = (d: number) => 1 / (1 + (d / 13) ** 2);

describe("距離減衰（自分／他人×距離）", () => {
  it.each([0, 5, 13, 30, 60, 85])(
    "他人の命中・撃破は従来式のまま（%dm）",
    (d) => {
      expect(combatCueGain("impactShell", d, false, true)).toBeCloseTo(fall(d));
      expect(combatCueGain("kill", d, false, false)).toBeCloseTo(fall(d));
    },
  );
  it.each([0, 5, 13, 30, 60, 85])("自分の命中・撃破は下限0.5（%dm）", (d) => {
    const expected = Math.max(KILL_FEEL.audio.selfFloor, fall(d));
    expect(combatCueGain("impactHard", d, true, true)).toBeCloseTo(expected);
    expect(combatCueGain("kill", d, true, false)).toBeCloseTo(expected);
  });
  it("30mの自分の撃破は0.16倍から0.5倍になる", () => {
    expect(fall(30)).toBeCloseTo(0.158, 2);
    expect(combatCueGain("kill", 30, true, false)).toBe(0.5);
  });
  it("近距離は従来どおり減衰式のほうが大きい", () => {
    expect(combatCueGain("kill", 5, true, false)).toBeCloseTo(fall(5));
  });
  it("自分の爆発は従来どおり減衰、自分の射撃などは1のまま", () => {
    expect(combatCueGain("rocketBurst", 30, true, false)).toBeCloseTo(fall(30));
    expect(combatCueGain("burst", 30, true, false)).toBeCloseTo(fall(30));
    expect(combatCueGain("rifle", 30, true, false)).toBe(1);
    expect(combatCueGain("reload", 30, true, false)).toBe(1);
  });
});

describe("同時撃破の音数と上限", () => {
  it.each([
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 2],
    [4, 3],
    [5, 3],
    [24, 3],
  ])("%d体 → %d音（通常上限3）", (kills, voices) => {
    expect(killVoiceCount(kills, 3)).toBe(voices);
  });
  it.each([
    [1, 1],
    [3, 2],
    [5, 2],
  ])("上限2では %d体 → %d音", (kills, voices) => {
    expect(killVoiceCount(kills, 2)).toBe(voices);
  });
  it("生存戦は上限を下げる", () => {
    expect(killVoiceCap(null)).toBe(KILL_FEEL.audio.maxVoices);
    expect(killVoiceCap({ front: undefined })).toBe(KILL_FEEL.audio.maxVoices);
    expect(
      killVoiceCap({
        front: { survivalBuildVersion: 1 } as World["front"],
      }),
    ).toBe(KILL_FEEL.audio.survivalMaxVoices);
    expect(KILL_FEEL.audio.survivalMaxVoices).toBeLessThanOrEqual(
      KILL_FEEL.audio.maxVoices,
    );
  });
});

describe("Sound.update の撃破音", () => {
  const parameter = () => ({ value: 0, setTargetAtTime: vi.fn() });
  const node = () => ({
    connect: (other: unknown) => other,
    disconnect: vi.fn(),
  });
  let now = 5;
  beforeEach(() => {
    now = 5;
    vi.stubGlobal("document", new EventTarget());
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(4),
      }),
    );
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "running";
        get currentTime() {
          return now;
        }
        destination = {};
        decodeAudioData = async () => ({});
        resume = async () => {};
        createGain() {
          return { ...node(), gain: parameter() };
        }
        createStereoPanner() {
          return { ...node(), pan: parameter() };
        }
        createDynamicsCompressor() {
          return {
            ...node(),
            threshold: parameter(),
            knee: parameter(),
            ratio: parameter(),
            attack: parameter(),
            release: parameter(),
          };
        }
        createBufferSource() {
          return {
            ...node(),
            playbackRate: parameter(),
            start: vi.fn(),
            stop: vi.fn(),
          };
        }
      },
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function setup(survival = false) {
    const sound = new Sound();
    sound.unlock();
    await sound.load();
    const world = createWorld("kill-feel"),
      me = addPlayer(world, "me"),
      other = addPlayer(world, "other");
    start(world);
    if (survival)
      world.front = { survivalBuildVersion: 1 } as unknown as World["front"];
    sound.update(world, me.id, 0, true); // 初回はトラッカー初期化だけ
    const play = vi.spyOn(sound, "play");
    let id = Math.max(0, ...world.events.map((e) => e.id));
    const kills = (owner: string, n: number, dist = 30) => {
      for (let i = 0; i < n; i++)
        world.events.push({
          id: ++id,
          type: "kill",
          owner,
          x: me.x + dist,
          y: 1,
          z: me.z,
        } as Event);
      now += 1;
      sound.update(world, me.id, 0, true);
      const calls = play.mock.calls.filter(([type]) => type === "kill");
      play.mockClear();
      return calls;
    };
    return { kills, me, other };
  }

  it("自分の5体同時撃破は3音、30m先でも0.5倍以上", async () => {
    const { kills, me } = await setup();
    const calls = kills(me.id, 5);
    expect(calls).toHaveLength(3);
    expect(calls[0][1]).toBe(0.5);
    expect(calls.slice(1).map((c) => c[4])).toEqual([
      KILL_FEEL.audio.voiceStagger,
      KILL_FEEL.audio.voiceStagger * 2,
    ]);
  });
  it("自分の1体は1音、2〜3体は2音", async () => {
    const { kills, me } = await setup();
    expect(kills(me.id, 1)).toHaveLength(1);
    expect(kills(me.id, 2)).toHaveLength(2);
    expect(kills(me.id, 3)).toHaveLength(2);
  });
  it("他人の撃破は数に関係なく従来どおりの減衰で呼ばれ、重ね音を足さない", async () => {
    const { kills, other } = await setup();
    const calls = kills(other.id, 5);
    // play 側の 45ms 合流で1音になる（呼び出しは従来どおり撃破ごと）。
    expect(calls).toHaveLength(5);
    expect(calls.every((c) => c[3] === undefined)).toBe(true);
    for (const c of calls) expect(c[1]).toBeCloseTo(fall(30));
  });
  it("生存戦では5体同時でも上限2音", async () => {
    const { kills, me } = await setup(true);
    expect(kills(me.id, 5)).toHaveLength(2);
  });
});

describe("撃破エフェクト", () => {
  const camera = () => {
    const c = new T.PerspectiveCamera();
    c.position.set(0, 2, 10);
    return c;
  };
  const kill = (id: number, x = 0) =>
    ({ id, type: "kill", x, y: 1, z: 0 }) as Event;

  it("命中より大きい impact 1枚と破片3〜5個を出し、期限後に消える", () => {
    const scene = new T.Scene();
    const fx = new CombatEffects(scene);
    fx.kill(kill(1), { radius: 1.875, kind: "crawler" });
    const core = fx.items.filter((e) => e.kind === "kill-impact");
    const debris = fx.items.filter((e) => e.kind === "pixel-debris");
    expect(core).toHaveLength(1);
    expect(core[0].size).toBeCloseTo(1.875 * KILL_FEEL.visual.impactScale);
    expect(core[0].size).toBeGreaterThan(0.9); // 通常命中の impact は 0.9
    expect(debris.length).toBeGreaterThanOrEqual(3);
    expect(debris.length).toBeLessThanOrEqual(5);
    expect(debris[0].mesh.material.map).toBe(pixelDebrisTexture);
    expect(fx.items.some((e) => e.kind === "pixel-blast")).toBe(false);
    fx.update(0.6, camera());
    expect(fx.items).toHaveLength(0);
    expect(fx.killCount).toBe(0);
    fx.clear();
  });

  it("大型は blast を小さく重ね、impact は上限で止める", () => {
    const fx = new CombatEffects(new T.Scene());
    const harrow = { radius: 12, kind: "harrow" as const };
    fx.kill(kill(2), harrow);
    const shape = killBurstShape(harrow, 2, 1);
    expect(shape.large).toBe(true);
    expect(shape.impactSize).toBe(KILL_FEEL.visual.impactMax);
    expect(shape.blastSize).toBeLessThanOrEqual(KILL_FEEL.visual.blastMax);
    expect(shape.debrisSize).toBeLessThanOrEqual(KILL_FEEL.visual.debrisMax);
    // 大きい個体の CRAWLER は大型扱いしない。
    expect(killBurstShape({ radius: 3.75, kind: "crawler" }, 1, 1).large).toBe(
      false,
    );
    const blast = fx.items.find((e) => e.kind === "pixel-blast");
    // 素材が無い環境では blast を出さない（既存の爆発と同じ扱い）。
    if (blast) expect(blast.size).toBe(shape.blastSize);
    fx.clear();
  });

  it("撃破した個体を前フレームの敵一覧から位置で引く", () => {
    const previous = [
      { kind: "crawler" as const, size: 2, x: 0, z: 0 },
      { kind: "crawler" as const, size: 1, x: 6, z: 0 },
      { kind: "spider" as const, size: 1, x: 0.2, z: 0 },
    ];
    // 種類が分かれば同種の中で最も近い個体（size 2 → 1.25 × 1.5 × 2）。
    expect(killTarget(previous, { x: 0.1, z: 0 }, "crawler")).toEqual({
      radius: 3.75,
      kind: "crawler",
    });
    // 一覧に無ければ命中の種類の標準の大きさ。
    expect(killTarget([], { x: 0, z: 0 }, "crawler")).toEqual({
      radius: 1.875,
      kind: "crawler",
    });
    expect(killTarget(undefined, { x: 0, z: 0 })).toBeUndefined();
    // 離れすぎた個体は採用しない。
    expect(killTarget(previous, { x: 30, z: 0 })).toBeUndefined();
  });

  it("低画質では破片3個", () => {
    const fx = new CombatEffects(new T.Scene());
    fx.detail = 0.8;
    fx.kill(kill(3));
    expect(fx.items.filter((e) => e.kind === "pixel-debris")).toHaveLength(3);
    fx.clear();
  });

  it("同時撃破が多くても撃破演出は上限で止まり、合計予算180を超えない", () => {
    const fx = new CombatEffects(new T.Scene());
    for (let i = 0; i < 60; i++) fx.kill(kill(i, i));
    expect(fx.killCount).toBe(KILL_FEEL.visual.maxConcurrent);
    expect(fx.items.filter((e) => e.kind === "kill-impact")).toHaveLength(
      KILL_FEEL.visual.maxConcurrent,
    );
    expect(fx.items.length).toBeLessThanOrEqual(fx.budget);
    fx.update(0.6, camera());
    fx.kill(kill(99));
    expect(fx.killCount).toBe(1);
    fx.clear();
  });

  it("予算が埋まっているときは撃破演出を足さない", () => {
    const fx = new CombatEffects(new T.Scene());
    fx.budget = 10;
    for (let i = 0; i < 20; i++) fx.kill(kill(i));
    expect(fx.items.length).toBeLessThanOrEqual(10);
    fx.clear();
  });
});
