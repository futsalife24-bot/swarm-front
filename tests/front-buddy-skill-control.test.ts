// 固有スキルの効果を、同じ配置の「使う・使わない」で比べる。通常攻撃は止め、差がスキルだけになるようにする。
import { describe, expect, it } from "vitest";
import {
  activateBuddySkill,
  BUDDY_COMBAT,
  createBuddyBattleState,
  equipBattleBuddy,
  tickBuddyCombat,
} from "../src/shared/buddy-combat";
import { STARTERS } from "../src/shared/defs";
import { addPlayer, createWorld, eye, spawn, visible } from "../src/shared/game";
import { mapFor } from "../src/shared/stages";

type Point = { x: number; z: number };
function battle(at: Point) {
  const w = createWorld("skill-control", 71, 1);
  addPlayer(w, "p0", STARTERS);
  Object.assign(w.players[0], { ...at, y: 0 });
  w.phase = "battle";
  const state = createBuddyBattleState(w);
  equipBattleBuddy(state, w.players[0], "tatara");
  const buddy = state.entries.p0;
  buddy.chargeCycleStartedAt = w.time - BUDDY_COMBAT.stageSeconds * 3;
  buddy.attackReadyAt = 1e9;
  const place = (point: Point) => {
    const enemy = spawn(w, "hornet", point.x, point.z)!;
    return Object.assign(enemy, { ...point, y: 0, hp: 100 });
  };
  /** 着弾を過ぎるまで進める。使わない側も同じ時間だけ進める。 */
  const pass = (use: boolean) => {
    expect(use && !activateBuddySkill(w, state, "p0")).toBe(false);
    for (let i = 0; i < 20; i++) {
      w.time += 0.05;
      tickBuddyCombat(w, state, {}, 0.05);
    }
  };
  return { w, state, buddy, place, pass };
}
const sees = (f: ReturnType<typeof battle>, enemy: ReturnType<typeof spawn>) =>
  visible(
    { x: f.buddy.x, y: f.buddy.y, z: f.buddy.z },
    { x: enemy!.x, y: eye(enemy!) - 1.2, z: enemy!.z },
    mapFor(f.w).blocks,
  );

describe("タタラの固有スキルの対照", () => {
  it.each([
    ["使わなければ近い敵も減らず", false, 100],
    ["使えば近い敵だけが威力どおり減り", true, 40],
  ])("%s、遠い敵は変わらない", (_label, use, near) => {
    const f = battle({ x: 0, z: 0 });
    const close = f.place({ x: 0, z: -2 }),
      far = f.place({ x: 0, z: -8 });
    expect(sees(f, close)).toBe(true);
    f.pass(use);
    expect([close.hp, far.hp]).toEqual([near, 100]);
  });

  it("同じ距離でも、壁の向こうの敵には届かない", () => {
    // 建物の角を挟んで立つ。間の線は必ず建物の中を通る。
    const { blocks } = mapFor(battle({ x: 0, z: 0 }).w);
    const block = blocks.find((b) => b.h >= 4 && b.w >= 4 && b.d >= 4)!;
    expect(block).toBeDefined();
    const corner = { x: block.x - block.w / 2, z: block.z - block.d / 2 };
    const f = battle({ x: corner.x - 0.5, z: corner.z + 1.5 });
    const hidden = f.place({ x: corner.x + 1.5, z: corner.z - 0.5 });
    const open = f.place({ x: corner.x - 0.5, z: corner.z - 1.3 });
    expect([sees(f, hidden), sees(f, open)]).toEqual([false, true]);
    f.pass(true);
    expect([hidden.hp, open.hp]).toEqual([100, 40]);
  });

  it("発動から7.95秒の再使用を拒み、8秒で受け付ける", () => {
    const f = battle({ x: 0, z: 0 });
    f.pass(true);
    const from = f.buddy.skillStartedAt!;
    f.w.time = from + 7.95;
    expect(activateBuddySkill(f.w, f.state, "p0")).toBe(false);
    f.w.time = from + 8;
    expect(activateBuddySkill(f.w, f.state, "p0")).toBe(true);
    expect(f.buddy.skillStage).toBe(1);
  });
});
