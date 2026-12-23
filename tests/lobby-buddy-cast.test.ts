import assert from "node:assert/strict";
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

// @ts-expect-error ロビーの経路は素のJSモジュール
import { journey } from "../src/client/lobby/deckTrip.js";
// @ts-expect-error デッキの寸法は素のJSモジュール
import { deck } from "../src/client/lobby/deck.js";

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
      const { heading, pause, speedRatio } = state;
      stepBuddyWander(state, 1 / 60, { speed: 0.32, rng });
      const moved = Math.hypot(state.x - previous.x, state.z - previous.z);
      const turn = Math.abs(Math.atan2(
        Math.sin(state.heading - heading),
        Math.cos(state.heading - heading),
      ));
      assert(Math.abs(state.speedRatio - moved * 60 / 0.32) < 1e-9);
      assert(Math.abs(state.speedRatio - speedRatio) < 0.07);
      if (pause > 0) assert(moved === 0 && state.heading === heading);
      if (turn > 0) assert(moved > 0);
      assert(turn <= moved / BUDDY_WANDER.turnRadius + 1e-10);
      assert(turn <= BUDDY_WANDER.turnRate / 60 + 1e-10);
      travelled += moved;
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
      // 休止上限3.2秒に減速・再加速の低速部分だけを加える。
      expect(maxStill, `seed ${seedBase}`).toBeLessThan(3.6);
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

describe("ロビーの歩行と旋回", () => {
  it("真後ろの目標にも初速から弧を描き、休止と通過を使い分ける", () => {
    let seed = 7;
    const rng = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    const state = createBuddyWander({ x: 1.7, z: 0, heading: 0 }, rng);
    state.target = { x: 1.7, z: -1 };
    state.pause = 0;
    let stops = 0;
    let passes = 0;
    let forward = 0;
    for (let frame = 0; frame < 60 * 180; frame++) {
      const { x, z, target, pause, heading } = state;
      stepBuddyWander(state, 1 / 60, { speed: 0.32, rng });
      if (frame === 0) assert(state.z > z && state.heading !== heading);
      if (state.moving) {
        const dx = state.x - x;
        const dz = state.z - z;
        assert(dx * Math.sin(state.heading) + dz * Math.cos(state.heading) > 0);
      }
      if (pause > 0) assert(state.heading === heading && !state.moving);
      if (state.ramp === 1) assert(state.speedRatio >= 0.62 - 1e-10);
      if (target !== state.target) {
        if (state.braking) stops++;
        else {
          assert(state.moving);
          passes++;
        }
        const bearing = Math.atan2(state.target.x - x, state.target.z - z);
        if (Math.cos(bearing - heading) > 0) forward++;
      }
    }
    assert(stops > 0 && passes > stops && forward > (passes + stops) / 2);
  });

  it("ベンチ・レールの往復で足幅と一歩の上限を守り、両端の姿勢を維持する", () => {
    const home = { x: -0.52, z: 0.05, ry: (-3 * Math.PI) / 4 };
    const start = { x: home.x, z: home.z, a: home.ry, w: 0.15 };
    const stand = deck.railRadius - 0.565;
    const railYaw = Math.asin(1.91 / stand);
    for (const bench of [true, false]) {
      const end = bench
        ? { x: deck.bench.x - deck.bench.spacing / 2, z: deck.bench.z + 0.453, a: Math.PI, w: 0.15 }
        : { x: -1.91, z: deck.z - stand * Math.cos(railYaw), a: railYaw, w: 0.15 };
      for (const returning of [false, true]) {
        const marks = journey(home, bench, returning);
        const origin = returning ? end : start;
        const goal = returning ? start : end;
        assert.deepEqual(marks.slice(0, 2), [origin, origin]);
        assert.deepEqual(marks.slice(-2), [goal, goal]);
        for (let i = 2; i < marks.length - 1; i++) {
          const p = marks[i - 1];
          const q = marks[i];
          const distance = Math.hypot(q.x - p.x, q.z - p.z);
          assert(distance > 0.1 && distance <= 0.52 + 1e-10);
          assert(Math.acos(Math.cos(q.a - p.a)) <= 0.35);
          if (i < marks.length - 2) {
            const next = marks[i + 1];
            assert(q.w >= 0.025 && q.w <= 0.15);
            if (p.a === q.a && q.a === next.a) assert.equal(q.w, 0.025);
          }
        }
      }
    }
  });
});
