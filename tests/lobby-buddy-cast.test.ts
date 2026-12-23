import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error ロビーの名簿は素のJSモジュール
import {
  BUDDY_CAST,
  BUDDY_WANDER,
  buddyScale,
  createBuddyWander,
  findBuddy,
  stepBuddyId,
  stepBuddyWander,
} from "../src/client/lobby/buddyCast.js";

const root = process.cwd();

describe("ロビーのバディ名簿", () => {
  it("34体（歩き19・浮遊9・這う6）で、IDとファイルが重複しない", () => {
    expect(BUDDY_CAST).toHaveLength(34);
    const byGenre = (genre: string) =>
      BUDDY_CAST.filter((buddy: any) => buddy.genre === genre);
    expect(byGenre("walk")).toHaveLength(19);
    expect(byGenre("float")).toHaveLength(9);
    expect(byGenre("crawl")).toHaveLength(6);
    expect(new Set(BUDDY_CAST.map((buddy: any) => buddy.id)).size).toBe(34);
    expect(new Set(BUDDY_CAST.map((buddy: any) => buddy.file)).size).toBe(34);
  });

  it("全員のモデルが public/assets/lobby-buddy に実在し、GLBとして開ける形をしている", () => {
    for (const buddy of BUDDY_CAST) {
      const file = join(root, "public/assets/lobby-buddy", buddy.file);
      expect(existsSync(file), buddy.file).toBe(true);
      const bytes = readFileSync(file);
      expect(bytes.length, buddy.file).toBe(statSync(file).size);
      expect(bytes.length, buddy.file).toBeGreaterThan(1_000_000);
      expect(bytes.toString("ascii", 0, 4), buddy.file).toBe("glTF");
      expect(bytes.readUInt32LE(8), buddy.file).toBe(bytes.length);
      expect(buddy.file.endsWith(`-${buddy.genre}.glb`), buddy.file).toBe(true);
      expect(buddy.clip.length, buddy.id).toBeGreaterThan(0);
      expect(buddy.speed, buddy.id).toBeGreaterThan(0);
    }
  });

  it("ヘンガーだけ持ち上げ量を持ち、表示倍率は常識的な範囲に収まる", () => {
    for (const buddy of BUDDY_CAST) {
      expect(buddy.lift, buddy.id).toBe(buddy.id === "henger" ? 1.2 : 0);
      const scale = buddyScale(buddy);
      expect(scale, buddy.id).toBeGreaterThanOrEqual(0.3);
      expect(scale, buddy.id).toBeLessThanOrEqual(1.6);
      expect(buddy.height * scale, buddy.id).toBeLessThanOrEqual(1.35);
    }
  });

  it("前後切り替えは34体を循環し、未知IDは先頭へ戻る", () => {
    expect(stepBuddyId(BUDDY_CAST[0].id, -1)).toBe(BUDDY_CAST[33].id);
    expect(stepBuddyId(BUDDY_CAST[33].id, 1)).toBe(BUDDY_CAST[0].id);
    expect(findBuddy("ham").name).toBe("ハム");
    expect(findBuddy("unknown").id).toBe(BUDDY_CAST[0].id);
  });

  it("兵士の吹き出しはロビーから消えている", () => {
    const lobby = readFileSync(join(root, "lobby.html"), "utf8");
    const scene = readFileSync(join(root, "src/client/lobby/scene.js"), "utf8");
    for (const text of [lobby, scene]) {
      expect(text).not.toContain("mutter");
      expect(text).not.toContain("SOLDIER_LINES");
      expect(text).not.toContain("showMutter");
    }
    expect(lobby).toContain('id="buddy-prev"');
    expect(lobby).toContain('id="buddy-next"');
    expect(lobby).toContain('id="buddy-name"');
  });
});

describe("ロビー内のバディの移動", () => {
  it("前進しながら向きを変え、範囲と兵士の持ち場を侵さない", () => {
    let seed = 123456789;
    const rng = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const state = createBuddyWander({ x: 0.48, z: 0.28, heading: -0.9 }, rng);
    const headings = new Set<number>();
    let travelled = 0;
    let previous = { x: state.x, z: state.z };
    for (let frame = 0; frame < 60 * 90; frame++) {
      stepBuddyWander(state, 1 / 60, { speed: 0.32, rng });
      travelled += Math.hypot(state.x - previous.x, state.z - previous.z);
      previous = { x: state.x, z: state.z };
      headings.add(Math.round(state.heading * 10));
      const nx = (state.x - BUDDY_WANDER.center.x) / BUDDY_WANDER.radiusX;
      const nz = (state.z - BUDDY_WANDER.center.z) / BUDDY_WANDER.radiusZ;
      expect(nx * nx + nz * nz).toBeLessThanOrEqual(1.0001);
      expect(
        Math.hypot(
          state.x - BUDDY_WANDER.avoid.x,
          state.z - BUDDY_WANDER.avoid.z,
        ),
      ).toBeGreaterThanOrEqual(BUDDY_WANDER.avoid.radius - 0.001);
    }
    // 90秒で十分に歩き回り、向きも何度も変わっている。
    expect(travelled).toBeGreaterThan(8);
    expect(headings.size).toBeGreaterThan(20);
  });

  it("複数シード・5分間でも兵士の持ち場の境界で長時間固まらない", () => {
    for (let seedBase = 1; seedBase <= 8; seedBase++) {
      let seed = seedBase * 987654321;
      const rng = () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return seed / 2147483648;
      };
      const state = createBuddyWander({ x: 0.48, z: 0.28, heading: -0.9 }, rng);
      let still = 0;
      let maxStill = 0;
      let previous = { x: state.x, z: state.z };
      for (let frame = 0; frame < 60 * 300; frame++) {
        stepBuddyWander(state, 1 / 60, { speed: 0.32, rng });
        const moved = Math.hypot(state.x - previous.x, state.z - previous.z);
        previous = { x: state.x, z: state.z };
        still = moved < 0.0001 ? still + 1 / 60 : 0;
        maxStill = Math.max(maxStill, still);
      }
      // 休止上限3.2秒＋旋回分を見ても、10秒を超えて止まらない。
      expect(maxStill, `seed ${seedBase}`).toBeLessThan(10);
    }
  });

  it("速度0や時間0では動かない", () => {
    const state = createBuddyWander({ x: 0.48, z: 0.28, heading: 0 }, () => 0.5);
    state.pause = 0;
    stepBuddyWander(state, 1, { speed: 0, rng: () => 0.5 });
    expect(state.x).toBe(0.48);
    stepBuddyWander(state, 0, { speed: 1, rng: () => 0.5 });
    expect(state.x).toBe(0.48);
    expect(state.moving).toBe(false);
  });
});
