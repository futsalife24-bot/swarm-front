import { describe, expect, it } from "vitest";
import sortieLines from "../scripts/voice-sortie-lines.json";
import { CONTROL_SET_LINES } from "../src/client/control-voice-lines";
import { soldierVoiceClip } from "../src/client/soldier-voice";
import {
  VOICE_SHORT_ENEMY_THRESHOLD,
  VoiceClipResolver,
} from "../src/client/voice-clip-resolver";

describe("ボイスのキー解決", () => {
  const key = "voice-control-borus-v1/adv-sortie";
  const threshold = VOICE_SHORT_ENEMY_THRESHOLD;
  const has =
    (...keys: string[]) =>
    (path: string) =>
      keys.includes(path);

  it("実際に鳴った版を記録して台詞ごとに a/b を交互に使う", () => {
    const resolver = new VoiceClipResolver();
    const available = has(`${key}-a`, `${key}-b`);
    expect(resolver.resolve(key, 0, available)).toBe(`${key}-a`);
    resolver.played(key, `${key}-a`);
    expect(resolver.resolve(key, 0, available)).toBe(`${key}-b`);
    resolver.played(key, `${key}-b-short`);
    expect(resolver.resolve(key, 0, available)).toBe(`${key}-a`);
  });

  it("活動中の敵が6体以上なら同じバリエーションの短縮版を優先する", () => {
    const resolver = new VoiceClipResolver();
    const available = has(`${key}-a`, `${key}-a-short`, `${key}-b-short`);
    expect(threshold).toBe(6);
    expect(resolver.resolve(key, threshold - 1, available)).toBe(`${key}-a`);
    expect(resolver.resolve(key, threshold, available)).toBe(`${key}-a-short`);
    expect(
      resolver.resolve(key, threshold, has(`${key}-a`, `${key}-b-short`)),
    ).toBe(`${key}-a`);
  });

  it("単発の台詞と既存パックのキーを解決し、台詞のない声は無音にする", () => {
    const resolver = new VoiceClipResolver();
    const old = "voice-tutorial-hiromi-v1/tut-intro";
    expect(resolver.resolve(old, threshold, has(old), "single")).toBe(old);
    expect(resolver.resolve(key, threshold, has(key))).toBe(key);
    expect(resolver.resolve(key, threshold, has())).toBeUndefined();
  });

  it("指定された兵士のバリエーションと、空弾・援護の交互再生を使う", () => {
    const resolver = new VoiceClipResolver();
    for (const [clip, scene, variant] of [
      ["fire", "fire", "a"],
      ["fire-alt", "fire", "b"],
      ["hurt", "hurt", "a"],
      ["hurt-alt-v2", "hurt", "b"],
      ["reload", "reload", "a"],
      ["reload-alt", "reload", "b"],
      ["wave", "wave", "a"],
      ["wave-alt", "wave", "b"],
      ["empty", "empty", undefined],
      ["cover", "cover", undefined],
    ] as const) {
      expect(soldierVoiceClip("borus", clip)).toEqual({
        key: `voice-soldier-borus-v1/${scene}`,
        variant,
      });
    }
    const empty = soldierVoiceClip("borus", "empty");
    resolver.played(empty.key, `${empty.key}-a`);
    expect(
      resolver.resolve(
        empty.key,
        threshold,
        has(`${empty.key}-b-short`),
        empty.variant,
      ),
    ).toBe(`${empty.key}-b-short`);
  });

  it("台詞定義で出撃中に分類される管制音声だけを無線加工の対象にする", () => {
    expect(sortieLines).toEqual(
      CONTROL_SET_LINES.filter(
        (line) => line.category === "announce" && line.scene === "battle",
      )
        .map((line) => line.id)
        .sort(),
    );
    expect(CONTROL_SET_LINES.some(({ id }) => id.includes("minelet"))).toBe(
      false,
    );
  });
});
