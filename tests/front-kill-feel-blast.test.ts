import { describe, expect, it, vi } from "vitest";
import * as T from "three";
import { CombatEffects } from "../src/client/combat-effects";
import { KILL_FEEL, killBurstShape } from "../src/client/kill-feel";
import type { Event } from "../src/shared/game";

// PixelFX の素材が読み込み済みの状態にする。単体テストの環境は画像を読み込まないので、
// 大型撃破の blast が「素材がある条件で必ず出る」ことはこのファイルで確かめる。
vi.mock("../src/client/pixelfx-atlas", async () => {
  const three = await import("three");
  const frame = new three.Texture();
  return { pixelFxFrame: () => frame, pixelFxTemplate: () => frame };
});

const kill = (id: number) => ({ id, type: "kill", x: 0, y: 1, z: 0 }) as Event;
const count = (fx: CombatEffects, kind: string) =>
  fx.items.filter((e) => e.kind === kind).length;

describe("大型撃破の blast（PixelFX の素材あり）", () => {
  it.each([
    ["harrow", 12],
    ["boss", 6],
  ] as const)("%s は閃光1枚に blast を1枚重ねる", (kind, radius) => {
    const fx = new CombatEffects(new T.Scene());
    const target = { radius, kind };
    fx.kill(kill(2), target);
    const shape = killBurstShape(target, 2, 1);
    expect(shape.large).toBe(true);
    const blasts = fx.items.filter((e) => e.kind === "pixel-blast");
    expect(blasts).toHaveLength(1);
    expect(blasts[0].size).toBe(shape.blastSize);
    expect(blasts[0].size).toBe(
      Math.min(KILL_FEEL.visual.blastMax, radius * KILL_FEEL.visual.blastScale),
    );
    expect(blasts[0].duration).toBe(KILL_FEEL.visual.blastDuration);
    expect(count(fx, "kill-impact")).toBe(1);
    expect(count(fx, "pixel-debris")).toBe(shape.debris);
    fx.clear();
  });

  it("大型でない敵と、種類が分からない撃破には blast を出さない", () => {
    const fx = new CombatEffects(new T.Scene());
    fx.kill(kill(1), { radius: 3.75, kind: "crawler" });
    fx.kill(kill(2), { radius: 12 });
    fx.kill(kill(3));
    expect(count(fx, "kill-impact")).toBe(3);
    expect(count(fx, "pixel-blast")).toBe(0);
    fx.clear();
  });

  it("閃光が上限のときは、大型でも blast と破片を足さない", () => {
    const fx = new CombatEffects(new T.Scene());
    for (let i = 0; i < KILL_FEEL.visual.maxImpacts; i++) fx.kill(kill(i));
    const before = fx.items.length;
    fx.kill(kill(99), { radius: 12, kind: "harrow" });
    expect(fx.items.length).toBe(before);
    expect(count(fx, "pixel-blast")).toBe(0);
    fx.clear();
  });
});
