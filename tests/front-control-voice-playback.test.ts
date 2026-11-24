import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sound } from "../src/client/audio";
import {
  loadVoiceRate,
  VOICE_RATES,
  VOICE_RATE_KEYS,
} from "../src/client/voice-rate";
import type { ControlVoicePacks } from "../src/client/control-voice-packs";
import { VOICE_FREQUENCY_KEYS } from "../src/client/voice-frequency";
vi.mock("../src/client/bgm", () => ({
  backgroundMusic: () => ({ volume: 1, unlock() {} }),
}));
let sources: {
  playbackRate: number;
  preservesPitch: boolean;
  start: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  onended?: () => void;
}[];
const node = () => ({
  connect: (n: unknown) => n,
  disconnect() {},
  gain: { value: 1, setTargetAtTime() {} },
  threshold: {},
  knee: {},
  ratio: {},
  attack: {},
  release: {},
});
beforeEach(() => {
  sources = [];
  vi.stubGlobal("document", { hidden: false, addEventListener() {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
  vi.spyOn(Sound.prototype, "preload").mockImplementation(
    () => new Promise<void>(() => {}),
  );
  vi.stubGlobal(
    "Audio",
    class {
      playbackRate = 1;
      preservesPitch = false;
      start = vi.fn();
      play = vi.fn(async () => {
        this.start();
      });
      pause = vi.fn();
      removeAttribute() {}
      load() {}
      onended?: () => void;
      constructor() {
        sources.push(this);
      }
    },
  );
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      currentTime = 0;
      destination = {};
      createGain = node;
      createDynamicsCompressor = node;
      resume = async () => {};
      decodeAudioData = vi.fn(async () => ({ duration: 3 }));
      createMediaElementSource = node;
      createBufferSource = () => ({ ...node(), start: vi.fn(), stop: vi.fn() });
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function sound(
  clip = async () => new ArrayBuffer(4),
  soldierPacks?: ControlVoicePacks,
) {
  return new Sound(
    {
      subscribe: () => () => {},
      clip,
      state: async () => "ready",
    } as unknown as ControlVoicePacks,
    undefined,
    soldierPacks,
  );
}
it("未購入の兵士パックの試聴は基地の戦闘用リセット後も再生する", async () => {
  const clip = vi.fn(async () => new ArrayBuffer(4));
  const download = vi.fn(async () => {});
  const state = vi
    .fn()
    .mockResolvedValueOnce("missing")
    .mockResolvedValue("ready");
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  const s = sound(undefined, {
    subscribe: () => () => {},
    clip,
    download,
    state,
  } as unknown as ControlVoicePacks);
  s.unlock();
  s.setSoldierVoiceRate(1.5);
  const progress = vi.fn();
  expect(await s.auditionVoice("soldier", "safil", progress)).toBe(true);
  expect(download).toHaveBeenCalledWith("safil", progress);
  expect(clip).toHaveBeenCalledWith("voice-soldier-safil-v1/reload-a");
  expect(sources).toHaveLength(1);
  const sample = sources[0];
  expect(sample.start).toHaveBeenCalledTimes(1);
  expect(sample.playbackRate).toBe(1.5);
  expect(sample.preservesPitch).toBe(true);
  s.update(null, "", 0, false);
  s.update(null, "", 0, false);
  expect(sample.pause).not.toHaveBeenCalled();
  s.setControlVoiceRate(1.3);
  expect(sample.playbackRate).toBe(1.5);
  s.setSoldierVoiceRate(1.1);
  expect(sample.playbackRate).toBe(1.1);
  s.setVolumes(0.35, 1, 0);
  expect(sample.pause).toHaveBeenCalledTimes(1);
  expect(revoke).toHaveBeenCalledTimes(1);
});
it("同梱の兵士の試聴にも速度が適用され、戦闘用の停止と独立する", async () => {
  vi.spyOn(Sound.prototype, "load").mockResolvedValue();
  const s = sound();
  s.setSoldierVoiceRate(1.4);
  expect(await s.previewSoldierVoice("young-soldier")).toBe(true);
  const sample = sources[0];
  expect(sample.start).toHaveBeenCalledTimes(1);
  expect(sample.playbackRate).toBe(1.4);
  expect(sample.preservesPitch).toBe(true);
  s.update(null, "", 0, false);
  expect(sample.pause).not.toHaveBeenCalled();
  s.stopControlPreview();
  expect(sample.pause).toHaveBeenCalledTimes(1);
});
describe("管制AIの準備と再生", () => {
  it("少ない設定ではホームの試聴を開始しない", async () => {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) =>
        key === VOICE_FREQUENCY_KEYS.control ? "low" : null,
    });
    const clip = vi.fn(async () => new ArrayBuffer(4));
    expect(await sound(clip).previewControlVoice("hiromi")).toBe("filtered");
    expect(clip).not.toHaveBeenCalled();
    expect(sources).toHaveLength(0);
  });
  it("割込みと終了で音声を止め、Blob URLを1回だけ解放する", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    const s = sound();
    s.unlock();
    await s.prepareControlVoice(["home", "retire-ack"]);
    s.controlVoice.request("home");
    const old = sources[0];
    s.controlVoice.request("retire-ack");
    expect(old.pause).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(s.controlVoice.current).toBe("retire-ack");
    sources[1].onended?.();
    s.controlVoice.stop();
    expect(s.controlVoice.current).toBeUndefined();
    expect(revoke).toHaveBeenCalledTimes(2);
  });
  it("SEが永久に未完了でも管制AIは開始し、準備の重複をまとめる", async () => {
    const clip = vi.fn(async () => new ArrayBuffer(4));
    const s = sound(clip);
    s.unlock();
    await Promise.all([
      s.prepareControlVoice(["home"]),
      s.prepareControlVoice(["home"]),
    ]);
    expect(clip).toHaveBeenCalledTimes(1);
    expect(s.controlVoice.request("home")).toBe("playing");
    expect(sources[0].start).toHaveBeenCalledTimes(1);
  });
  it("準備待ち中のsayをannounceが追い越しても古い声は後から鳴らない", async () => {
    let done!: (v: ArrayBuffer) => void;
    const s = sound(() => new Promise((r) => (done = r)));
    s.unlock();
    await s.prepareControlVoice([]);
    s.say("home");
    await Promise.resolve();
    // 別台詞だけ先に用意して直接イベントから要求。
    const slow = done;
    const ready = s.prepareControlVoice(["loading"]);
    await Promise.resolve();
    done(new ArrayBuffer(4));
    await ready;
    s.announce("loading");
    slow(new ArrayBuffer(4));
    await vi.waitFor(() => expect(s.controlVoice.waiting).toBeUndefined());
    expect(s.controlVoice.current).toBe("loading");
    expect(sources).toHaveLength(1);
  });
  it("速度を復元し通常発話と試聴に適用、SE倍率は維持する", async () => {
    const stored = new Map([[VOICE_RATE_KEYS.control, "1.3"]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => stored.set(k, v),
    });
    const s = sound();
    s.unlock();
    await s.prepareControlVoice(["home"]);
    s.controlVoice.request("home");
    expect(sources[0].playbackRate).toBe(1.3);
    expect(sources[0].preservesPitch).toBe(true);
    s.setControlVoiceRate(1);
    expect(sources[0].playbackRate).toBe(1);
    await s.previewControlVoice("hiromi");
    expect(sources.at(-1)?.playbackRate).toBe(1);
    s.setControlVoiceRate(1.3);
    expect(sources.at(-1)?.playbackRate).toBe(1.3);
    expect(
      new Sound({ subscribe: () => () => {} } as unknown as ControlVoicePacks)
        .controlVoiceRate,
    ).toBe(1.3);
    expect(s.effectsVolume).toBe(0.35);
  });
  it.each(VOICE_RATES)(
    "速度%sの保存復元・通常発話・試聴はピッチを保持する",
    async (rate) => {
      const stored = new Map<string, string>();
      vi.stubGlobal("localStorage", {
        getItem: (k: string) => stored.get(k) ?? null,
        setItem: (k: string, v: string) => stored.set(k, v),
      });
      const s = sound();
      s.unlock();
      s.setControlVoiceRate(rate);
      expect(loadVoiceRate("control")).toBe(rate);
      expect(stored.get(VOICE_RATE_KEYS.control)).toBe(String(rate));
      await s.prepareControlVoice(["home"]);
      s.controlVoice.request("home");
      expect(sources.at(-1)?.playbackRate).toBe(rate);
      expect(sources.at(-1)?.preservesPitch).toBe(true);
      await s.previewControlVoice("hiromi");
      expect(sources.at(-1)?.playbackRate).toBe(rate);
      expect(sources.at(-1)?.preservesPitch).toBe(true);
      expect(s.effectsVolume).toBe(0.35);
    },
  );
  it("不正な速度・保存拒否は通常速度で安全に開始する", () => {
    for (const raw of [null, "0", "2", "false", "{", '"1.3"']) {
      vi.stubGlobal("localStorage", { getItem: () => raw });
      expect(loadVoiceRate("control")).toBe(1);
      expect(loadVoiceRate("soldier")).toBe(1);
    }
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw Error("denied");
      },
      setItem: () => {
        throw Error("denied");
      },
    });
    expect(loadVoiceRate("control")).toBe(1);
    expect(loadVoiceRate("soldier")).toBe(1);
    const s = sound();
    s.setControlVoiceRate(1.3);
    expect(s.controlVoiceRate).toBe(1.3);
  });
});
