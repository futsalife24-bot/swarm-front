import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ControlVoiceQueue } from "../src/client/control-voice";
import {
  loadVoiceFrequency,
  saveVoiceFrequency,
  shouldPlayVoice,
  VOICE_FREQUENCY_KEYS,
  type VoiceFrequency,
} from "../src/client/voice-frequency";

const stored = new Map<string, string>();
beforeEach(() => {
  stored.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("rejects a filtered control line without interrupting a warning", () => {
  saveVoiceFrequency("control", "low");
  const stop = vi.fn();
  const queue = new ControlVoiceQueue({ ready: () => true, start: () => stop });
  expect(queue.request("boss-detected")).toBe("playing");
  expect(queue.request("home")).toBe("filtered");
  expect(queue.current).toBe("boss-detected");
  expect(stop).not.toHaveBeenCalled();
});

it("uses the current frequency when a queued control line finishes loading", async () => {
  const start = vi.fn(() => vi.fn());
  let ready = false;
  const queue = new ControlVoiceQueue({
    ready: () => ready,
    prepare: async () => {
      ready = true;
    },
    start,
  });
  expect(queue.request("home")).toBe("queued");
  saveVoiceFrequency("control", "low");
  await Promise.resolve();
  expect(queue.waiting).toBeUndefined();
  expect(start).not.toHaveBeenCalled();
});

const levels = ["high", "medium", "low"] as const;
const examples = {
  control: {
    critical: "boss-detected",
    flavor: ["home", "treasure", "wave-clear", "title"],
  },
  soldier: {
    critical: "warning",
    flavor: ["reload-alt", "reload", "fire", "fire-alt"],
  },
} as const;
const expected: Record<VoiceFrequency, boolean[]> = {
  high: [true, true, true, true],
  medium: [true, false, true, false],
  low: [false, false, false, false],
};

describe.each(["control", "soldier"] as const)(
  "%s voice frequency",
  (category) => {
    const { critical, flavor } = examples[category];

    it.each(levels)(
      "retains critical lines and gates flavor at %s",
      (level) => {
        saveVoiceFrequency(category, level);
        expect(loadVoiceFrequency(category)).toBe(level);
        expect(
          shouldPlayVoice(category, {
            id: critical,
            classification: "critical",
          }),
        ).toBe(true);
        expect(
          flavor.map((id) =>
            shouldPlayVoice(category, { id, classification: "flavor" }),
          ),
        ).toEqual(expected[level]);
      },
    );

    it("reads missing or invalid values as high", () => {
      expect(loadVoiceFrequency(category)).toBe("high");
      stored.set(VOICE_FREQUENCY_KEYS[category], "unknown");
      expect(loadVoiceFrequency(category)).toBe("high");
    });
  },
);

it.each(["control", "soldier"] as const)(
  "changing %s leaves the other category alone",
  (category) => {
    const other = category === "control" ? "soldier" : "control";
    saveVoiceFrequency(other, "high");
    saveVoiceFrequency(category, "low");
    expect(
      shouldPlayVoice(category, {
        id: examples[category].flavor[0],
        classification: "flavor",
      }),
    ).toBe(false);
    expect(
      shouldPlayVoice(other, {
        id: examples[other].flavor[0],
        classification: "flavor",
      }),
    ).toBe(true);
  },
);
