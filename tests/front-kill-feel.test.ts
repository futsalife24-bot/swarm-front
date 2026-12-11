import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as T from "three";
import { Sound } from "../src/client/audio";
import { CombatEffects } from "../src/client/combat-effects";
import {
  combatCueGain,
  KILL_FEEL,
  killBurstShape,
  killDebrisVelocity,
  killTarget,
  killVoiceCap,
  killVoiceCount,
} from "../src/client/kill-feel";
import { pixelDebrisTexture } from "../src/client/pixel-particles";
import {
  addPlayer,
  createWorld,
  spawn,
  start,
  type Enemy,
  type Event,
  type World,
} from "../src/shared/game";

vi.mock("../src/client/bgm", () => ({
  backgroundMusic: () => ({ volume: 1, unlock() {} }),
}));

const fall = (d: number) => 1 / (1 + (d / 13) ** 2);
/** 実素材（public 以下の WAV）の長さ（秒）。音が自然に鳴り終わる時刻を決めるのに使う。 */
const wavLengths = new Map<string, number>();
function wavSeconds(url: string) {
  const file = path.join("public", new URL(url, "http://local").pathname);
  if (!wavLengths.has(file)) {
    const b = readFileSync(file);
    let byteRate = 0,
      found: number | undefined;
    for (let o = 12; o + 8 <= b.length && found === undefined;) {
      const id = b.toString("latin1", o, o + 4),
        size = b.readUInt32LE(o + 4);
      if (id === "fmt ") byteRate = b.readUInt32LE(o + 16);
      if (id === "data") found = Math.min(size, b.length - o - 8) / byteRate;
      o += 8 + size + (size & 1);
    }
    if (!found) throw Error(`WAV の長さを読めない: ${file}`);
    wavLengths.set(file, found);
  }
  return wavLengths.get(file)!;
}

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

describe("Sound.update の撃破音（source.start() の再生予約で確かめる）", () => {
  /** kill.wav の基準音量（audio.ts の LEVELS.kill）。 */
  const LEVEL = 0.27;
  const T0 = 5;
  type Started = { ms: number; gain: number; pan: number; clip: string };
  /** kill.wav の長さ（約0.4秒）を、再生速度の下限 0.975 で割った値。自然に鳴り終わる時刻の計算に使う。 */
  const KILL_MS = 411;
  /** 共通の枠に置く自分の撃破音1音ぶんの席は、音量0の kill.wav（音は出さない）。 */
  const isSeat = (v: Started) => v.clip.endsWith("kill.wav") && v.gain === 0;
  let now = T0;
  let started: Started[] = [];
  /** 同じ音源の start() と stop() の対応。値は stop() が呼ばれた時刻（ms）。 */
  let stops = new Map<Started, number>();
  /** 鳴り終わりを知らせる関数（製品側が source.onended に入れたもの）。 */
  let ends = new Map<Started, () => void>();
  /** 止められなければ自然に鳴り終わる時刻（秒。AudioContext の時計）。実素材の長さ÷再生速度で決まる。 */
  let naturalEnd = new Map<Started, number>();
  const parameter = () => ({ value: 0, setTargetAtTime: vi.fn() });
  const node = <X extends object>(extra: X) => {
    const self = {
      next: undefined as unknown,
      connect(other: unknown) {
        self.next = other;
        return other;
      },
      disconnect: vi.fn(),
      ...extra,
    };
    return self;
  };
  beforeEach(() => {
    now = T0;
    started = [];
    stops = new Map();
    ends = new Map();
    naturalEnd = new Map();
    vi.stubGlobal("document", new EventTarget());
    // 素材の中身の代わりに URL を渡し、どの音の予約かを buffer から見分ける。
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => ({
        ok: true,
        arrayBuffer: async () => new TextEncoder().encode(String(url)).buffer,
      })),
    );
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "running";
        get currentTime() {
          return now;
        }
        destination = {};
        decodeAudioData = async (bytes: ArrayBuffer) => {
          const clip = new TextDecoder().decode(bytes);
          return { clip, duration: wavSeconds(clip) };
        };
        resume = async () => {};
        createGain() {
          return node({ gain: parameter() });
        }
        createStereoPanner() {
          return node({ pan: parameter() });
        }
        createDynamicsCompressor() {
          return node({
            threshold: parameter(),
            knee: parameter(),
            ratio: parameter(),
            attack: parameter(),
            release: parameter(),
          });
        }
        createBufferSource() {
          let entry: Started | undefined;
          const source = node({
            buffer: undefined as
              { clip?: string; duration?: number } | undefined,
            playbackRate: parameter(),
            onended: undefined as (() => void) | undefined,
            stop() {
              if (entry && !stops.has(entry))
                stops.set(entry, Math.round((now - T0) * 1000));
            },
            start(at = now) {
              const gain = source.next as
                { gain?: { value: number }; next?: unknown } | undefined;
              const pan = gain?.next as { pan?: { value: number } } | undefined;
              entry = {
                ms: Math.round((at - T0) * 1000),
                gain: gain?.gain?.value ?? NaN,
                pan: pan?.pan?.value ?? 0,
                clip: source.buffer?.clip ?? "",
              };
              started.push(entry);
              ends.set(entry, () => source.onended?.());
              naturalEnd.set(
                entry,
                at + (source.buffer?.duration ?? 0) / source.playbackRate.value,
              );
            },
          });
          return source;
        }
      },
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** prisms は予告を出させる敵（PRISM）の数。初回の更新では予告なしの状態を覚えさせる。 */
  async function setup(survival = false, prisms = 0) {
    const sound = new Sound();
    sound.unlock();
    await sound.load();
    const world = createWorld("kill-feel"),
      me = addPlayer(world, "me"),
      other = addPlayer(world, "other");
    start(world);
    if (survival)
      world.front = { survivalBuildVersion: 1 } as unknown as World["front"];
    const warners: Enemy[] = [];
    if (prisms) world.front = { enemyCap: 96 } as unknown as World["front"];
    for (let i = 0; i < prisms; i++) {
      const e = spawn(
        world,
        "spitter",
        me.x + (i % 6) - 3,
        me.z - 9 - Math.floor(i / 6),
      );
      e.wind = 0;
      warners.push(e);
    }
    sound.update(world, me.id, 0, true); // 初回はトラッカー初期化だけ
    started = [];
    let id = Math.max(0, ...world.events.map((e) => e.id));
    /** 撃破イベントを積む（まだ更新しない）。位置は自分からの相対。 */
    const kills = (owner: string, n: number, dx = 30, dz = 0) => {
      for (let i = 0; i < n; i++)
        world.events.push({
          id: ++id,
          type: "kill",
          owner,
          x: me.x + dx,
          y: 1,
          z: me.z + dz,
        } as Event);
    };
    /** 最初の更新から ms 後の時刻で1回更新する。 */
    const update = (ms = 0) => {
      now = T0 + ms / 1000;
      sound.update(world, me.id, 0, true);
    };
    /** 再生予約された kill.wav（席を除く）。pan 0 が自分、それ以外が味方（下の味方は必ず左右に置く）。 */
    const voices = () =>
      started.filter((v) => v.clip.endsWith("kill.wav") && !isSeat(v));
    const mine = () => voices().filter((v) => v.pan === 0);
    const theirs = () => voices().filter((v) => v.pan !== 0);
    /** 共通の枠に置いた自分の撃破音1音ぶんの席（音量0の kill.wav）。 */
    const seats = () => started.filter(isSeat);
    /** 並べた敵すべてに、次の更新で予告音を出させる。 */
    const warn = () => warners.forEach((e) => (e.wind = 0.3));
    /** 共通の32音の枠に入る実際の音（自分の撃破音と、無音の席以外すべて）。予約した順。 */
    const shared = () =>
      started.filter((v) => !mine().includes(v) && !isSeat(v));
    /** 最初の更新から ms 後までに鳴り終わる kill.wav（席も含む）に、鳴り終わりを知らせる。 */
    const finish = (ms: number) => {
      for (const v of started.filter((s) => s.clip.endsWith("kill.wav")))
        if (!stops.has(v) && v.ms + KILL_MS <= ms) {
          ends.get(v)?.();
          ends.delete(v);
        }
    };
    /** ms の時点で鳴っているか予約中の自分の撃破音の数。 */
    const ownAlive = (ms: number) =>
      mine().filter((v) => !stops.has(v) && v.ms + KILL_MS > ms).length;
    return {
      sound,
      kills,
      update,
      voices,
      mine,
      theirs,
      seats,
      warn,
      shared,
      finish,
      ownAlive,
      me,
      other,
    };
  }
  const head = LEVEL * KILL_FEEL.audio.selfFloor; // 30m 先の自分の1音目
  const extra = head * KILL_FEEL.audio.extraVoiceGain;
  const stagger = KILL_FEEL.audio.voiceStagger * 1000;
  const ms = (list: Started[]) => list.map((v) => v.ms);

  it.each([
    [1, [0]],
    [2, [0, stagger]],
    [3, [0, stagger]],
    [4, [0, stagger, stagger * 2]],
    [5, [0, stagger, stagger * 2]],
    [24, [0, stagger, stagger * 2]],
  ])("自分の%d体同時撃破の予約時刻は %j ms", async (n, times) => {
    const { kills, update, voices, me } = await setup();
    kills(me.id, n);
    update();
    expect(ms(voices())).toEqual(times);
    expect(voices().every((v) => v.pan === 0)).toBe(true);
    voices().forEach((v, i) => expect(v.gain).toBeCloseTo(i ? extra : head));
  });
  it("自分の撃破は 30m 先でも下限 0.5 倍、5m では減衰式の値で予約される", async () => {
    const { kills, update, voices, me } = await setup();
    kills(me.id, 1, 30);
    update();
    kills(me.id, 1, 3, 4);
    update(1000);
    expect(voices().map((v) => v.gain)).toEqual([
      expect.closeTo(LEVEL * 0.5),
      expect.closeTo(LEVEL * fall(5)),
    ]);
  });
  it("生存戦は5体同時でも上限2音、1体は1音", async () => {
    const { kills, update, voices, me } = await setup(true);
    kills(me.id, 5);
    update();
    expect(ms(voices())).toEqual([0, stagger]);
    kills(me.id, 1);
    update(1000);
    expect(ms(voices())).toEqual([0, stagger, 1000]);
  });

  it("味方の同時撃破は何体でも1音、従来の減衰と定位のまま", async () => {
    const { kills, update, voices, other } = await setup();
    kills(other.id, 5);
    update();
    expect(voices()).toEqual([
      {
        ms: 0,
        gain: expect.closeTo(LEVEL * fall(30)),
        pan: 0.85, // 右 30m は上限の 0.85
        clip: expect.any(String),
      },
    ]);
  });
  it("味方の撃破の定位は左右と距離で変わり、85m を超えると鳴らない", async () => {
    const { kills, update, voices, other } = await setup();
    kills(other.id, 1, -3, 4); // 左前 5m → -3 / 6
    update();
    kills(other.id, 1, 90, 0);
    update(1000);
    expect(voices()).toHaveLength(1);
    expect(voices()[0].pan).toBeCloseTo(-0.5);
    expect(voices()[0].gain).toBeCloseTo(LEVEL * fall(5));
  });
  it("味方の撃破は従来どおり 45ms 以内なら1音にまとまり、過ぎれば鳴る", async () => {
    const { kills, update, voices, other } = await setup();
    kills(other.id, 1);
    update();
    kills(other.id, 1);
    update(20);
    expect(ms(voices())).toEqual([0]);
    kills(other.id, 1);
    update(50);
    expect(ms(voices())).toEqual([0, 50]);
  });

  it("同じ更新で味方→自分の順でも、味方1音と自分の3音がそろう", async () => {
    const { kills, update, mine, theirs, me, other } = await setup();
    kills(other.id, 1);
    kills(me.id, 5);
    update();
    expect(theirs()).toEqual([
      {
        ms: 0,
        gain: expect.closeTo(LEVEL * fall(30)),
        pan: 0.85,
        clip: expect.any(String),
      },
    ]);
    expect(ms(mine())).toEqual([0, stagger, stagger * 2]);
    expect(mine().map((v) => v.gain)).toEqual([
      expect.closeTo(head),
      expect.closeTo(extra),
      expect.closeTo(extra),
    ]);
  });
  it("同じ更新で自分→味方の順なら自分の3音。味方は変更前と同じく自分の音にまとまる", async () => {
    const { kills, update, mine, theirs, me, other } = await setup();
    kills(me.id, 5);
    kills(other.id, 1);
    update();
    expect(ms(mine())).toEqual([0, stagger, stagger * 2]);
    expect(theirs()).toHaveLength(0);
  });
  it("味方の撃破の 20ms 後でも自分の5体は3音（先頭音が消えない）", async () => {
    const { kills, update, mine, theirs, me, other } = await setup();
    kills(other.id, 1);
    update();
    kills(me.id, 5);
    update(20);
    expect(ms(theirs())).toEqual([0]);
    expect(ms(mine())).toEqual([20, 20 + stagger, 20 + stagger * 2]);
    expect(mine()[0].gain).toBeCloseTo(head);
  });
  it("自分の撃破の 20ms 後の味方の撃破は、変更前と同じく鳴らない", async () => {
    const { kills, update, mine, theirs, me, other } = await setup();
    kills(me.id, 1);
    update();
    kills(other.id, 1);
    update(20);
    expect(ms(mine())).toEqual([0]);
    expect(theirs()).toHaveLength(0);
  });
  it("味方→自分→味方が 0／30／50ms に続いても、味方の2音は変更前と同じ時刻に鳴る", async () => {
    const { kills, update, mine, theirs, me, other } = await setup();
    kills(other.id, 1);
    update();
    kills(me.id, 1);
    update(30);
    kills(other.id, 1);
    update(50);
    // 変更前は 30ms の自分の音が味方の音にまとまり、50ms の味方の音は鳴っていた。
    expect(ms(theirs())).toEqual([0, 50]);
    expect(ms(mine())).toEqual([30]);
  });

  it("自分の5体の 20ms 後にさらに5体来ても、合計3音のまま", async () => {
    const { kills, update, voices, me } = await setup();
    kills(me.id, 5);
    update();
    kills(me.id, 5);
    update(20);
    expect(ms(voices())).toEqual([0, stagger, stagger * 2]);
  });
  it("自分の1体の 20ms 後に1体来たら合計2体として2音目を足す", async () => {
    const { kills, update, voices, me } = await setup();
    kills(me.id, 1);
    update();
    kills(me.id, 1);
    update(20);
    expect(ms(voices())).toEqual([0, stagger]);
    expect(voices()[1].gain).toBeCloseTo(extra);
  });
  it("自分の1体の 20ms 後に4体来たら合計5体として3音になる", async () => {
    const { kills, update, voices, me } = await setup();
    kills(me.id, 1);
    update();
    kills(me.id, 4);
    update(20);
    expect(ms(voices())).toEqual([0, stagger, stagger * 2]);
  });
  it("2音目の予定時刻を過ぎて届いた分は、その場で鳴らす", async () => {
    const { kills, update, voices, me } = await setup();
    kills(me.id, 1);
    update();
    kills(me.id, 4);
    update(40);
    expect(ms(voices())).toEqual([0, 40, stagger * 2]);
  });
  it("合算の時間を過ぎた自分の撃破は、新しい1回分として数え直す", async () => {
    const { kills, update, voices, me } = await setup();
    const gap = KILL_FEEL.audio.mergeWindow * 1000 + 5;
    kills(me.id, 5);
    update();
    kills(me.id, 5);
    update(gap);
    expect(ms(voices())).toEqual([
      0,
      stagger,
      stagger * 2,
      gap,
      gap + stagger,
      gap + stagger * 2,
    ]);
  });
  it("生存戦は更新が分かれて届いても上限2音", async () => {
    const { kills, update, voices, me } = await setup(true);
    kills(me.id, 1);
    update();
    kills(me.id, 5);
    update(20);
    expect(ms(voices())).toEqual([0, stagger]);
  });

  // 共通の32音の枠。予告 n 体の場面で枠に入るのは、予告 n 音＋敵の声1音＋撃破の1音ぶん
  // （味方が先なら味方の撃破音、自分が先なら自分の撃破音の「席」）。
  // 自分の撃破音そのものは枠に入らない。枠に入るのは、変更前に自分の撃破音1音が入っていたのと同じ時刻・同じ長さの席だけで、
  // 席は音を出さず、押し出されても自分の撃破音は止まらない（shared() は実際の音だけなので、席は数に出ない）。
  // 1回の更新の中では時計が進まないので、止められた音は鳴る前に止まる。
  const ORDERS = [
    ["味方→自分", true],
    ["自分→味方", false],
  ] as const;
  const filled = async (prisms: number, teammateFirst: boolean) => {
    const s = await setup(false, prisms);
    if (teammateFirst) s.kills(s.other.id, 1);
    s.kills(s.me.id, 5);
    if (!teammateFirst) s.kills(s.other.id, 1);
    s.warn();
    s.update();
    return s;
  };
  describe.each(ORDERS)("共通の枠が埋まる場面（%s）", (_order, first) => {
    it.each([28, 30])(
      "予告%d体でも、撃破音・予告音は1つも止められない",
      async (prisms) => {
        const { mine, theirs, shared } = await filled(prisms, first);
        // 予告 30 体で、共通の枠はちょうど 32 音（味方→自分）または 31 音（自分→味方）。
        expect(shared()).toHaveLength(prisms + 1 + (first ? 1 : 0));
        expect(
          shared().filter((v) => v.clip.endsWith("warning.wav")),
        ).toHaveLength(prisms);
        expect(stops.size).toBe(0);
        expect(ms(mine())).toEqual([0, stagger, stagger * 2]);
        expect(mine().map((v) => v.gain)).toEqual([
          expect.closeTo(head),
          expect.closeTo(extra),
          expect.closeTo(extra),
        ]);
        // 味方の撃破音は変更前と同じ。味方→自分なら1音、自分→味方なら自分の音にまとまって鳴らない。
        expect(theirs()).toEqual(
          first
            ? [
                {
                  ms: 0,
                  gain: expect.closeTo(LEVEL * fall(30)),
                  pan: 0.85,
                  clip: expect.any(String),
                },
              ]
            : [],
        );
      },
    );
    it.each([31, 40])(
      "予告%d体で枠からあふれても、止まるのは共通の枠の古い音だけ。自分の撃破音は止められない",
      async (prisms) => {
        const { mine, shared } = await filled(prisms, first);
        const over = shared().length - 32;
        expect(over).toBe(prisms + 1 + (first ? 1 : 0) - 32);
        // 変更前と同じく、共通の枠に入った順に古い音から止まる。自分の撃破音は数に入らない。
        expect(shared().map((v) => stops.get(v))).toEqual(
          shared().map((_, i) => (i < over ? 0 : undefined)),
        );
        expect(ms(mine())).toEqual([0, stagger, stagger * 2]);
        expect(mine().some((v) => stops.has(v))).toBe(false);
      },
    );
  });
  it("味方の撃破と同じ更新で届いた自分の撃破音は、共通の枠が埋まっていても何も止めない（変更前も味方の1音にまとまっていた）", async () => {
    const { kills, update, warn, mine, shared, me, other } = await setup(
      false,
      30,
    );
    warn();
    update(); // 予告 30 音＋敵の声 1 音
    kills(other.id, 1);
    kills(me.id, 5);
    update(20); // 味方の撃破音で 32 音。自分の3音は枠の外
    expect(shared()).toHaveLength(32);
    expect(stops.size).toBe(0);
    expect(ms(mine())).toEqual([20, 20 + stagger, 20 + stagger * 2]);
    kills(other.id, 1);
    update(70); // 共通の枠の33音目。止まるのは枠の一番古い音（予告音）で、自分の撃破音ではない
    expect([...stops.keys()]).toEqual([shared()[0]]);
    expect(shared()[0].clip.endsWith("warning.wav")).toBe(true);
  });

  it.each([
    ["通常", false],
    ["生存戦", true],
  ])(
    "%s で毎秒30体を倒し続けても、自分の撃破音は専用の枠に届かず止められない",
    async (_mode, survival) => {
      const { kills, update, mine, finish, ownAlive, me } =
        await setup(survival);
      let most = 0;
      for (let frame = 0; frame < 150; frame++) {
        const at = (frame * 1000) / 60;
        finish(at);
        if (frame % 2 === 0) kills(me.id, 1);
        update(at);
        most = Math.max(most, ownAlive(at));
      }
      expect(mine().length).toBeGreaterThan(70);
      expect(mine().some((v) => stops.has(v))).toBe(false);
      expect(most).toBeLessThan(KILL_FEEL.audio.ownVoicePool);
    },
  );
  it("5体ずつ倒し続けて専用の枠に届いたら、鳴り始めている古い自分の音から止める（鳴る前の音は止めない）", async () => {
    const { kills, update, mine, shared, finish, ownAlive, me } = await setup();
    const gap = KILL_FEEL.audio.mergeWindow * 1000 + 1;
    let most = 0;
    for (let round = 0; round < 20; round++) {
      finish(round * gap);
      kills(me.id, 5);
      update(round * gap);
      most = Math.max(most, ownAlive(round * gap));
    }
    // 規定の3音は毎回すべて予約される。
    expect(ms(mine())).toEqual(
      Array.from({ length: 20 }, (_, round) =>
        [0, 1, 2].map((n) => round * gap + stagger * n),
      ).flat(),
    );
    expect(most).toBe(KILL_FEEL.audio.ownVoicePool);
    const cut = mine().filter((v) => stops.has(v));
    expect(cut.length).toBeGreaterThan(0);
    // 止めるのは予約した順に古い音から。止めた時点で 0.19 秒以上は鳴っている。
    expect(cut).toEqual(mine().slice(0, cut.length));
    for (const v of cut)
      expect(stops.get(v)! - v.ms).toBeGreaterThanOrEqual(190);
    expect(shared()).toHaveLength(0);
  });
  it("戦闘音を止めるときは、予約中の自分の撃破音も止める", async () => {
    const { sound, kills, update, mine, me } = await setup();
    kills(me.id, 5);
    update();
    sound.stop(true);
    expect(mine().map((v) => stops.get(v))).toEqual([0, 0, 0]);
    kills(me.id, 5);
    update(1000);
    expect(ms(mine()).slice(3)).toEqual([
      1000,
      1000 + stagger,
      1000 + stagger * 2,
    ]);
  });

  // 共通の枠に置く、自分の撃破音1音ぶんの席。変更前は自分の撃破音の1音が共通の枠に入り、満杯なら一番古い音を止めていた。
  // 席を置かないと、変更前なら押し出されていた古い音（敵の声など）が残り、後の音の予約が変わる（第3回監査の反例）。
  it("共通の枠が満杯のとき、自分の撃破は変更前と同じく一番古い音を1つだけ押し出す。自分の3音は止まらない", async () => {
    const { kills, update, warn, mine, shared, me } = await setup(false, 31);
    warn();
    update(); // 予告 31 音＋敵の声 1 音で 32 音
    expect(shared()).toHaveLength(32);
    kills(me.id, 5);
    update(20);
    expect([...stops]).toEqual([[shared()[0], 20]]);
    expect(ms(mine())).toEqual([20, 20 + stagger, 20 + stagger * 2]);
    expect(mine().some((v) => stops.has(v))).toBe(false);
  });
  // 席は変更前の1音と同じく、終了通知（onended）が届いたときに空く。時計で鳴り終わる時刻を過ぎていても、
  // 通知が届く前なら枠に残る（実ブラウザでメインスレッドが塞がっていると、通知の配達は遅れる）。
  it.each([
    [
      100,
      false,
      "まだ鳴っている時刻なので席が残り、次の音は一番古い音を押し出す",
      [100],
    ],
    [
      500,
      true,
      "鳴り終わって終了通知も届いたので席が空き、次の音は何も押し出さない",
      [],
    ],
    [
      500,
      false,
      "鳴り終わる時刻は過ぎたが終了通知がまだ届かないので席が残り、変更前と同じく一番古い音を押し出す",
      [500],
    ],
  ])(
    "自分の撃破の席は、変更前の1音と同じく終了通知で空く（%dms 後、通知%s: %s）",
    async (later, delivered, _what, stopped) => {
      const { sound, kills, update, mine, seats, finish, me } = await setup();
      // 長い音（約2秒）を 31 音。自分の撃破の席で 32。
      for (let i = 0; i < 31; i++) sound.play("rocketBurst", 1, 0.3, `b${i}`);
      kills(me.id, 1);
      update(20);
      expect(stops.size).toBe(0);
      // 席は変更前の kill.wav と同じ時刻・同じ定位で、音量だけ0。
      expect(seats()).toEqual([
        { ms: 20, gain: 0, pan: 0, clip: expect.any(String) },
      ]);
      now = T0 + later / 1000;
      if (delivered) finish(later);
      sound.play("rocketBurst", 1, 0.3, "late");
      expect([...stops.values()]).toEqual(stopped);
      if (stopped.length) expect([...stops.keys()]).toEqual([started[0]]);
      expect(mine().some((v) => stops.has(v))).toBe(false);
    },
  );

  // 更新をまたぐ場面。変更前の版（fixture の base）で記録した予約・停止と、今の版を同じ入力で突き合わせる。
  // 記録は scripts/check-kill-feel-voices.mjs を変更前の src で実行して作る（--fixture）。入力（steps）も記録に入っている。
  //   warn: 新しく予告を出す敵の数、own / mate: 自分・味方の撃破数、mateFirst: 味方が先、play: Sound.play に直接渡す [種類, キー]。
  // 更新の前に、その時刻までに鳴り終わったか止められた音源の onended を呼ぶ。世界の時刻も同じだけ進める。
  describe("更新をまたぐ場面を、変更前の記録と突き合わせる", () => {
    type Step = {
      warn?: number;
      own?: number;
      mate?: number;
      mateFirst?: boolean;
      play?: [string, string][];
    };
    type Row = [
      clip: string,
      ms: number,
      gain: number,
      pan: number,
      stop: number | null,
    ];
    const fixture = JSON.parse(
      readFileSync("tests/fixtures/kill-feel-cross-update-base.json", "utf8"),
    ) as {
      base: string;
      scenes: {
        scene: string;
        prisms: number;
        /** あれば、Math.random をこの種の列にする（記録を作ったときと同じ列）。無ければ 0.5 に固定。 */
        seed?: number;
        /** あれば、終了通知（onended）が鳴り終わり・停止からこの ms だけ遅れて届く。 */
        endedDelay?: number;
        steps: [number, Step][];
        others: Row[];
      }[];
    };
    /** scripts/check-kill-feel-voices.mjs と同じ式の乱数の列（テスト側で別に実装）。 */
    const seeded = (seed: number) => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    async function replay(scene: (typeof fixture.scenes)[number]) {
      // 再生速度などの乱数を、記録を作ったときと同じ値（または同じ列）にする。
      if (scene.seed === undefined)
        vi.spyOn(Math, "random").mockReturnValue(0.5);
      else vi.spyOn(Math, "random").mockImplementation(seeded(scene.seed));
      const delay = (scene.endedDelay ?? 0) / 1000;
      const sound = new Sound();
      sound.unlock();
      await sound.load();
      const world = createWorld("kill-feel-cross"),
        me = addPlayer(world, "me"),
        other = addPlayer(world, "other");
      start(world);
      world.front = { enemyCap: 96 } as unknown as World["front"];
      const prisms: Enemy[] = [];
      for (let i = 0; i < scene.prisms; i++) {
        const e = spawn(
          world,
          "spitter",
          me.x + (i % 6) - 3,
          me.z - 9 - Math.floor(i / 6),
        );
        e.wind = 0;
        prisms.push(e);
      }
      sound.update(world, me.id, 0, true); // 初回はトラッカー初期化だけ
      started = [];
      const time0 = world.time;
      let id = Math.max(0, ...world.events.map((e) => e.id)),
        warned = 0,
        voicesAtOnce = 0;
      const kills = (owner: string, n = 0) => {
        for (let i = 0; i < n; i++)
          world.events.push({
            id: ++id,
            type: "kill",
            owner,
            x: me.x + 30,
            y: 1,
            z: me.z,
          } as Event);
      };
      const voice = (v: Started) => v.clip.includes("anomaly-voice");
      for (const [at, step] of scene.steps) {
        now = T0 + at / 1000;
        world.time = time0 + at / 1000;
        // 鳴り終わったか止められた音源に、delay だけ遅れて終了通知を届ける。
        for (const [v, end] of [...ends])
          if (
            (stops.has(v) &&
              (!delay || T0 + stops.get(v)! / 1000 + delay - 1e-9 <= now)) ||
            naturalEnd.get(v)! + (delay && delay - 1e-9) <= now
          ) {
            ends.delete(v);
            end();
          }
        if (step.mateFirst) kills(other.id, step.mate);
        kills(me.id, step.own);
        if (!step.mateFirst) kills(other.id, step.mate);
        for (let i = 0; i < (step.warn ?? 0); i++) prisms[warned++].wind = 0.3;
        sound.update(world, me.id, 0, true);
        for (const [type, key] of step.play ?? [])
          sound.play(type, 1, 0.3, key);
        voicesAtOnce = Math.max(
          voicesAtOnce,
          started.filter(
            (v) => voice(v) && !stops.has(v) && naturalEnd.get(v)! > now,
          ).length,
        );
      }
      const row = (v: Started): Row => [
        v.clip.replace(/^.*\//, ""),
        v.ms,
        +v.gain.toFixed(5),
        +v.pan.toFixed(4),
        stops.get(v) ?? null,
      ];
      const own = (v: Started) =>
        v.clip.endsWith("/kill.wav") && v.pan === 0 && !isSeat(v);
      return {
        // 変更前の自分の撃破音1音にあたる席は、自分の撃破音と同じく比べる対象から外す。
        others: started.filter((v) => !own(v) && !isSeat(v)).map(row),
        mine: started.filter(own).map(row),
        seats: started.filter(isSeat).map(row),
        voicesAtOnce,
      };
    }
    it("記録は変更前の版（c900c47e）のもので、監査の反例・31音境界・乱数境界・乱数の場面を含む", () => {
      expect(fixture.base).toBe("c900c47e");
      expect(fixture.scenes.map((s) => s.scene.slice(0, 5))).toEqual([
        "監査の反例",
        "監査の混在",
        ...Array.from({ length: 10 }, () => "乱数の場面"),
        ...Array.from({ length: 6 }, () => "第4回監査"),
        ...Array.from({ length: 32 }, () => "第4回監査"),
        ...Array.from({ length: 10 }, () => "乱数の場面"),
      ]);
      // 終了通知の遅れと乱数の列を変えた場面がそろっている。
      expect(
        [...new Set(fixture.scenes.map((s) => s.endedDelay ?? 0))].sort(
          (a, b) => a - b,
        ),
      ).toEqual([0, 10, 15, 25]);
      expect(fixture.scenes.filter((s) => s.seed !== undefined)).toHaveLength(
        42,
      );
    });
    it.each(fixture.scenes.map((s) => [s.scene, s] as const))(
      "%s: 自分の撃破音以外の予約と停止が変更前と同じ。自分の撃破音は鳴る前に止められず、敵の声は同時2音まで",
      async (_name, scene) => {
        const { others, mine, voicesAtOnce } = await replay(scene);
        expect(others).toEqual(scene.others);
        const kills = scene.steps.filter(([, step]) => step.own).length;
        expect(mine.length).toBeGreaterThanOrEqual(kills);
        expect(
          mine.filter(([, at, , , stop]) => stop !== null && stop <= at),
        ).toEqual([]);
        expect(voicesAtOnce).toBeLessThanOrEqual(2);
      },
    );
    it("監査の反例: 680ms の自分の撃破が古い敵の声を押し出し、1320ms の新しい敵の声が予約される", async () => {
      const { others, mine, voicesAtOnce } = await replay(fixture.scenes[0]);
      const pick = (name: string) =>
        others
          .filter(([clip]) => clip.startsWith(name))
          .map(([clip, at, , , stop]) => [clip, at, stop]);
      // 敵の声: 1つ目は 680ms に押し出され、2つ目と 1320ms の3つ目は残る。同時に生きているのは2音まで。
      expect(pick("spitter-")).toEqual([
        ["spitter-0.wav", 0, 680],
        ["spitter-1.wav", 660, null],
        ["spitter-1.wav", 1320, null],
      ]);
      expect(voicesAtOnce).toBe(2);
      // 各警告: 0ms に1音、660ms に30音、1320ms に1音。1つも止められない。
      expect(pick("warning")).toEqual(
        [0, ...Array.from({ length: 30 }, () => 660), 1320].map((at) => [
          "warning.wav",
          at,
          null,
        ]),
      );
      expect(others).toHaveLength(35);
      // 自分の撃破音: 680ms に1音、止められない。
      expect(mine).toEqual([
        ["kill.wav", 680, +(LEVEL * 0.5).toFixed(5), 0, null],
      ]);
    });
    // 第4回監査の反例（実 Chrome）: 31音の枠、5ms に自分1体、kill.wav（約400ms）の鳴り終わりをまたいで爆発、40ms 後に敵の声。
    // 変更前は、終了通知が届く前に爆発が来ると kill.wav が枠に残っていて一番古い敵の声が止まり、新しい敵の声が入る。
    // 通知が先に届いていれば、変更前も古い敵の声は残り、新しい敵の声は2音の上限で入らない。
    it.each([
      [410, 25, ["spitter-0.wav", 0, 410], true],
      [410, 10, ["spitter-0.wav", 0, 410], true],
      [410, 0, ["spitter-0.wav", 0, null], false],
      [404, 0, ["spitter-0.wav", 0, 404], true],
    ] as const)(
      "第4回監査の31音境界: %dms の爆発・終了通知 %dms 遅れで、古い敵の声 %j、新しい敵の声 %s（変更前と同じ）",
      async (burst, delay, oldVoice, newVoice) => {
        const scene = fixture.scenes.find(
          (s) =>
            s.scene.startsWith("第4回監査の31音境界") &&
            s.scene.includes(`${burst}msに爆発`) &&
            s.endedDelay === delay,
        )!;
        const { others, mine, seats, voicesAtOnce } = await replay(scene);
        expect(others).toEqual(scene.others);
        const pick = (name: string) =>
          others
            .filter(([clip]) => clip.startsWith(name))
            .map(([clip, at, , , stop]) => [clip, at, stop]);
        expect(pick("spitter-0")).toEqual([oldVoice]);
        expect(pick("spitter-1")).toEqual([["spitter-1.wav", 0, null]]);
        expect(pick("harrow-")).toEqual(
          newVoice ? [["harrow-0.wav", burst + 40, null]] : [],
        );
        expect(voicesAtOnce).toBeLessThanOrEqual(2);
        // 席は 5ms に1つ。自分の撃破音は 5ms に1音で、止められない。
        expect(seats.map(([, at]) => at)).toEqual([5]);
        expect(mine.map(([, at, , , stop]) => [at, stop])).toEqual([[5, null]]);
      },
    );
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
    // この環境は PixelFX の素材を読み込まないので blast は出ない（既存の爆発と同じ扱い）。
    // 素材がある条件で必ず出ることは tests/front-kill-feel-blast.test.ts で確かめる。
    expect(fx.items.some((e) => e.kind === "pixel-blast")).toBe(false);
    expect(fx.items.filter((e) => e.kind === "kill-impact")).toHaveLength(1);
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
    // 採用する範囲は「描画半径 + targetSlack」まで（size 1 の CRAWLER は半径 1.875）。
    const edge = 6 + 1.875 + KILL_FEEL.visual.targetSlack;
    expect(killTarget(previous, { x: edge - 0.01, z: 0 }, "crawler")).toEqual({
      radius: 1.875,
      kind: "crawler",
    });
    // 範囲の外なら個体は採らず、命中の種類の標準の大きさになる。
    previous[1].size = 2;
    expect(
      killTarget(previous, { x: 6 + 3.75 + 1.01, z: 0 }, "crawler"),
    ).toEqual({ radius: 1.875, kind: "crawler" });
  });

  it("低画質では破片3個（境目は KILL_FEEL.visual.lowDetail）", () => {
    const fx = new CombatEffects(new T.Scene());
    const debris = () =>
      fx.items.filter((e) => e.kind === "pixel-debris").length;
    fx.detail = KILL_FEEL.visual.lowDetail - 0.01;
    fx.kill(kill(3));
    expect(debris()).toBe(KILL_FEEL.visual.debrisLow);
    fx.clear();
    fx.detail = KILL_FEEL.visual.lowDetail;
    fx.kill(kill(3));
    expect(debris()).toBe(KILL_FEEL.visual.debrisHigh[1]);
    fx.clear();
  });

  it("破片の初速は定数のばらつきの範囲に収まり、撃破ごとに向きがずれる", () => {
    const v = KILL_FEEL.visual;
    const range = (s: { base: number; step: number; steps: number }) => [
      s.base,
      s.base + s.step * (s.steps - 1),
    ];
    const [speedLow, speedHigh] = range(v.debrisSpeedSpread);
    const [liftLow, liftHigh] = range(v.debrisLiftSpread);
    for (const id of [0, 1, 7, 42, 9999])
      for (let i = 0; i < 5; i++) {
        const { x, y, z } = killDebrisVelocity(id, i, 5);
        const flat = Math.hypot(x, z);
        expect(flat).toBeGreaterThanOrEqual(v.debrisSpeed * speedLow - 1e-9);
        expect(flat).toBeLessThanOrEqual(v.debrisSpeed * speedHigh + 1e-9);
        expect(y).toBeGreaterThanOrEqual(v.debrisLift * liftLow - 1e-9);
        expect(y).toBeLessThanOrEqual(v.debrisLift * liftHigh + 1e-9);
      }
    // 5個は等間隔（72度ずつ）に散る。
    const angles = [0, 1].map((i) => {
      const { x, z } = killDebrisVelocity(0, i, 5);
      return Math.atan2(z, x);
    });
    expect(angles[1] - angles[0]).toBeCloseTo((Math.PI * 2) / 5);
    // 次の撃破は debrisTwist だけ回る。
    const a = killDebrisVelocity(0, 0, 5),
      b = killDebrisVelocity(1, 0, 5);
    expect(Math.atan2(b.z, b.x) - Math.atan2(a.z, a.x)).toBeCloseTo(
      v.debrisTwist,
    );
    // 製品の破片はこの初速で飛び始める。
    const fx = new CombatEffects(new T.Scene());
    fx.kill(kill(7));
    const first = fx.items.find((e) => e.kind === "pixel-debris")!;
    const want = killDebrisVelocity(
      7,
      0,
      v.debrisHigh[7 % v.debrisHigh.length],
    );
    expect(first.velocity.x).toBeCloseTo(want.x);
    expect(first.velocity.y).toBeCloseTo(want.y);
    expect(first.velocity.z).toBeCloseTo(want.z);
    fx.clear();
  });

  it("閃光が消えた後も破片は残り、次の撃破の分と重なる（上限は閃光の枚数）", () => {
    const fx = new CombatEffects(new T.Scene());
    const v = KILL_FEEL.visual;
    const count = (kind: string) =>
      fx.items.filter((e) => e.kind === kind).length;
    for (let i = 0; i < 10; i++) fx.kill(kill(i, i));
    expect(count("kill-impact")).toBe(10);
    expect(count("pixel-debris")).toBe(45); // 4個と5個を交互に
    fx.update(0.3, camera()); // 閃光 0.28 秒は消え、破片 0.5 秒は残る
    expect(count("kill-impact")).toBe(0);
    expect(fx.killCount).toBe(0);
    expect(count("pixel-debris")).toBe(45);
    for (let i = 10; i < 20; i++) fx.kill(kill(i, i));
    expect(count("kill-impact")).toBe(10);
    expect(count("pixel-debris")).toBe(90);
    expect(fx.items.length).toBe(100);
    fx.update(0.21, camera()); // 最初の10体の破片が消える
    expect(count("pixel-debris")).toBe(45);
    expect(v.debrisDuration).toBeGreaterThan(v.impactDuration);
    fx.clear();
  });

  it("毎フレーム大量に倒し続けても、閃光は上限、破片は2回分、合計は非優先の予算内", () => {
    const fx = new CombatEffects(new T.Scene());
    const v = KILL_FEEL.visual;
    const count = (kind: string) =>
      fx.items.filter((e) => e.kind === kind).length;
    // 破片が残る時間の中に、閃光が何回入れ替わるか（既定は 0.5 / 0.28 → 2回分）。
    const rounds = Math.ceil(v.debrisDuration / v.impactDuration);
    const debrisCap = v.maxImpacts * Math.max(...v.debrisHigh) * rounds;
    let id = 0,
      peakImpacts = 0,
      peakDebris = 0,
      peakTotal = 0;
    for (let frame = 0; frame < 150; frame++) {
      for (let n = 0; n < 30; n++) fx.kill(kill(++id, n));
      peakImpacts = Math.max(peakImpacts, count("kill-impact"));
      peakDebris = Math.max(peakDebris, count("pixel-debris"));
      peakTotal = Math.max(peakTotal, fx.items.length);
      fx.update(1 / 60, camera());
    }
    expect(peakImpacts).toBe(v.maxImpacts);
    expect(peakDebris).toBeGreaterThan(v.maxImpacts * v.debrisLow);
    expect(peakDebris).toBeLessThanOrEqual(debrisCap);
    expect(debrisCap).toBe(100);
    expect(peakTotal).toBeLessThanOrEqual(fx.budget - 24);
    fx.clear();
  });

  it("同時撃破が多くても撃破の閃光は上限で止まり、合計予算180を超えない", () => {
    const fx = new CombatEffects(new T.Scene());
    for (let i = 0; i < 60; i++) fx.kill(kill(i, i));
    expect(fx.killCount).toBe(KILL_FEEL.visual.maxImpacts);
    expect(fx.items.filter((e) => e.kind === "kill-impact")).toHaveLength(
      KILL_FEEL.visual.maxImpacts,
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
