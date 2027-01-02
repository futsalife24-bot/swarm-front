import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
// @ts-expect-error ロビーの名簿は素のJSモジュール
import { BUDDY_CAST, createBuddyWander, stepBuddyWander } from "../src/client/lobby/buddyCast.js";
// @ts-expect-error 待機の切り替えは素のJSモジュール
import { buddyStanding, createBuddyIdle } from "../src/client/lobby/buddyIdle.js";

// @ts-expect-error 測定の道具は素のJSモジュール
import { checkIdle, problems } from "../scripts/lobby-buddy-idle/check.mjs";
// @ts-expect-error 焼き出しの道具は素のJSモジュール
import { loadModel } from "../scripts/lobby-buddy-idle/rig.mjs";

const root = process.cwd();
// 骨ではなく、部品そのものを動かすもの（キジンの頭上に浮く棍棒）。
const UNRIGGED = new Set(["Kijin_Club"]);
const glbJson = (file: string) => {
  const bytes = readFileSync(file);
  expect(bytes.toString("ascii", 0, 4), file).toBe("glTF");
  expect(bytes.readUInt32LE(8), file).toBe(bytes.length);
  return {
    bytes,
    json: JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12))),
  };
};
const withIdle = BUDDY_CAST.filter((buddy: any) => buddy.idle);

describe("ロビーのバディの待機ファイル", () => {
  it("待機のなかった28体（歩き19・浮遊9）だけに1本ずつあり、余りも不足もない", () => {
    expect(withIdle).toHaveLength(28);
    expect(withIdle.filter((b: any) => b.genre === "walk")).toHaveLength(19);
    expect(withIdle.filter((b: any) => b.genre === "float")).toHaveLength(9);
    expect(readdirSync(join(root, "public/assets/lobby-buddy-idle")).sort()).toEqual(
      withIdle.map((b: any) => b.idle).sort(),
    );
  });

  it("どれも動きだけの小さなファイルで、本体の骨の名前と過不足なく結び付く", async () => {
    for (const buddy of withIdle) {
      const file = join(root, "public/assets/lobby-buddy-idle", buddy.idle);
      expect(existsSync(file), buddy.idle).toBe(true);
      const { bytes, json } = glbJson(file);
      expect(bytes.length, buddy.idle).toBeLessThan(64 * 1024);
      expect(json.meshes ?? json.images ?? json.skins, buddy.idle).toBeUndefined();
      expect(json.animations, buddy.idle).toHaveLength(1);

      // 実物のローダーが付けた名前で探す。ライガーの neck のように、骨と部品が同名の体があるため、
      // 1つに決まることと、骨を持つ体では必ず骨に当たることを確かめる。
      const { scene } = await loadModel(join(root, "public/assets/lobby-buddy", buddy.file));
      const found = new Map<string, any[]>();
      let skinned = false;
      scene.traverse((o: any) => {
        skinned ||= o.isSkinnedMesh === true;
        found.set(o.name, [...(found.get(o.name) ?? []), o]);
      });
      for (const { name } of json.nodes) {
        expect(found.get(name), `${buddy.id} ${name}`).toHaveLength(1);
        if (skinned && !UNRIGGED.has(name)) expect(found.get(name)![0].isBone, `${buddy.id} ${name}`).toBe(true);
      }

      const { marks } = json.animations[0].extras;
      const seconds = Math.max(...json.animations[0].samplers.map((s: any) => json.accessors[s.input].max[0]));
      expect(marks[0], buddy.id).toBe(0);
      expect(marks.length, buddy.id).toBeGreaterThanOrEqual(2);
      [...marks.slice(1), seconds].forEach((end: number, i: number) => {
        expect(end - marks[i], buddy.id).toBeGreaterThanOrEqual(3.5);
        expect(end - marks[i], buddy.id).toBeLessThanOrEqual(5.5);
      });
    }
  });
});

describe("待機の動きの質", () => {
  it.each(withIdle.map((b: any) => [b.name, b.id]))(
    "%s: つなぎ目・足の固定・床への沈みが合格の線に収まる",
    async (_name, id) => {
      expect(problems(await checkIdle(id, { quick: true }))).toEqual([]);
    },
    30_000,
  );
});

describe("移動と待機の切り替え", () => {
  const setup = () => {
    const node = new THREE.Object3D();
    const clip = (name: string, seconds: number, x: number) =>
      new THREE.AnimationClip(name, seconds, [
        new THREE.VectorKeyframeTrack(".position", [0, seconds], [x, 0, 0, x, 0, 0]),
      ]);
    const mixer = new THREE.AnimationMixer(node);
    const move = mixer.clipAction(clip("Walk", 1, 1));
    move.play();
    const idleClip = clip("Idle", 9, 5);
    idleClip.userData = { marks: [0, 4.5], lift: 0.02 };
    return { node, mixer, move, idle: createBuddyIdle(mixer, move, idleClip, { fade: 0.3 }) };
  };

  it("作った直後は待機の姿勢で止まれる（動きを減らす設定）", () => {
    const { node, mixer, idle } = setup();
    mixer.update(0);
    expect(node.position.x).toBeCloseTo(5);
    expect(idle.lift).toBe(0);
  });

  it("移動の姿勢から始め、立ち止まると待機へ、歩き出すと移動へなめらかに移る", () => {
    const { node, mixer, move, idle } = setup();
    idle.startMoving();
    mixer.update(0);
    expect(node.position.x).toBeCloseTo(1);
    let before = 1;
    for (let i = 0; i < 20; i++) {
      idle.step(1 / 60, true);
      mixer.update(1 / 60);
      expect(node.position.x).toBeGreaterThanOrEqual(before - 1e-6);
      expect(node.position.x - before).toBeLessThan(0.5);
      expect(move.getEffectiveWeight() + idle.action.getEffectiveWeight()).toBeCloseTo(1);
      expect(idle.lift).toBeLessThanOrEqual(0.02);
      before = node.position.x;
    }
    expect(before).toBeCloseTo(5);
    for (let i = 0; i < 20; i++) idle.step(1 / 60, false);
    mixer.update(0);
    expect(node.position.x).toBeCloseTo(1);
  });

  it("1回の立ち止まりで癖を1つ見せ、次は次の癖。短く途切れたら同じ癖をやり直す", () => {
    const { mixer, idle } = setup();
    idle.startMoving();
    let rest = 0;
    const run = (seconds: number, standing: boolean) => {
      for (let t = 0; t < seconds; t += 1 / 60) {
        idle.step(1 / 60, standing);
        mixer.update(1 / 60);
      }
    };
    const enter = () => {
      idle.step(1 / 60, true);
      return idle.action.time;
    };
    expect(idle.pause).toBe(4.5);
    expect(enter()).toBe(0);
    run(0.3, true);
    rest = idle.pause; // 止まりきるまでに見せた分だけ、残りの立ち止まりは短くなる
    expect(rest).toBeGreaterThan(4.1);
    expect(rest).toBeLessThan(4.25);
    run(4.5, true);
    run(1, false);
    expect(enter()).toBe(4.5);
    run(1, true); // 見せ終わる前に歩き出した
    run(1, false);
    expect(enter()).toBe(4.5);
    run(4.5, true);
    run(1, false);
    expect(enter()).toBe(0);
  });

  it("歩いている間、待機は計算されず時間も進まない", () => {
    const { mixer, idle } = setup();
    idle.startMoving();
    idle.step(1, false);
    const time = idle.action.time;
    mixer.update(2);
    expect(idle.action.time).toBe(time);
    expect(idle.action.getEffectiveWeight()).toBe(0);
  });

  it.each([0.2, 1.5, 4.9])("前の体が立ち止まっている間に替えても（残り%s秒）、最初の癖を最後まで見せる", (left) => {
    const { idle } = setup();
    const state = createBuddyWander({ x: 0.48, z: 0.28, heading: -0.9 }, () => 0.5);
    state.pause = left;
    idle.startMoving(state);
    expect(state.pause).toBe(4.5);
    let still = 0;
    while (state.pause > 0) {
      stepBuddyWander(state, 1 / 60, { speed: 0.32, rng: () => 0.5, pause: idle.pause });
      idle.step(1 / 60, buddyStanding(state));
      still += 1 / 60;
    }
    expect(still).toBeCloseTo(4.5, 1);
    for (let i = 0; i < 30; i++) idle.step(1 / 60, false);
    expect(idle.state.habit).toBe(1);
  });

  it("ロビーの画面は、いまの徘徊の状態を待機へ渡している", () => {
    const scene = readFileSync(join(root, "src/client/lobby/scene.js"), "utf8");
    expect(scene).toContain("unit.buddyIdle.startMoving(buddyWander)");
  });

  it("歩いている間に替えた時は、歩みを止めない", () => {
    const { idle } = setup();
    const state = createBuddyWander({ x: 0.48, z: 0.28, heading: -0.9 }, () => 0.5);
    state.pause = 0;
    idle.startMoving(state);
    expect(state.pause).toBe(0);
  });

  it("徘徊は渡された長さだけ立ち止まり、止まりきる前から待機へ移り始める", () => {
    let seed = 7;
    const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const state = createBuddyWander({ x: 0.48, z: 0.28, heading: -0.9 }, rng);
    let longest = 0;
    let settled = false;
    for (let frame = 0; frame < 60 * 240; frame++) {
      stepBuddyWander(state, 1 / 60, { speed: 0.32, rng, pause: 4.5 });
      longest = Math.max(longest, state.pause);
      if (state.moving && buddyStanding(state)) settled = true;
    }
    expect(longest).toBe(4.5);
    expect(settled).toBe(true);
  });
});
