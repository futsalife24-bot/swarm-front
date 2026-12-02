import { describe, expect, it } from "vitest";
import {
  addPlayer,
  createWorld,
  hurtEnemy,
  neutral,
  spawn,
  step,
  validInput,
} from "../src/shared/game";
import { BUDDY_RANKS, buddyRanksProblem } from "../src/shared/buddy-roster";
import {
  activateBuddySkill,
  BUDDY_COMBAT,
  buddyChargeState,
  buddySkillNumbers,
  buddyTauntTarget,
  createBuddyBattleState,
  equipBattleBuddy,
  sealBuddy,
  tickBuddyCombat,
} from "../src/shared/buddy-combat";
import type { BuddyId } from "../src/shared/buddy-progression";
import { maxHp } from "../src/shared/solo-progression";

const STAGE = BUDDY_COMBAT.stageSeconds;
function setup(kind: BuddyId = "tatara") {
  const w = createWorld("charge-test", 71, 1);
  addPlayer(w, "owner");
  Object.assign(w.players[0], { x: 0, y: 0, z: 0, hp: 40 });
  w.phase = "battle";
  const state = createBuddyBattleState(w);
  equipBattleBuddy(state, w.players[0], kind);
  const b = state.entries.owner;
  b.attackReadyAt = 1e9;
  const tick = (input: { buddySkill?: boolean } = {}, seconds = 0.05) => {
    for (let i = 0; i < Math.round(seconds / 0.05); i++) {
      w.time += 0.05;
      tickBuddyCombat(w, state, { owner: input }, 0.05, () => ({
        x: w.players[0].x,
        y: 0,
        z: w.players[0].z,
      }));
    }
  };
  /** 戦闘開始時点から周回を始め、指定段階ちょうどまで溜める。 */
  const charge = (stage: number) => {
    tick();
    b.chargeCycleStartedAt = w.time - stage * STAGE;
  };
  return { w, state, b, tick, charge };
}
describe("バディの自動チャージ・段階解放・発動モーション", () => {
  it("戦闘中は8秒ごとに段階が上がり、3段階で頭打ちになる", () => {
    const f = setup();
    expect(buddyChargeState(f.b, f.w.time)).toEqual({ stage: 0, progress: 0 });
    f.tick();
    const start = f.b.chargeCycleStartedAt!;
    expect(start).toBeGreaterThanOrEqual(0);
    expect(buddyChargeState(f.b, start + STAGE / 2)).toEqual({
      stage: 0,
      progress: 0.5,
    });
    expect(buddyChargeState(f.b, start + STAGE).stage).toBe(1);
    expect(buddyChargeState(f.b, start + STAGE * 2.25)).toEqual({
      stage: 2,
      progress: 0.25,
    });
    expect(buddyChargeState(f.b, start + STAGE * 3)).toEqual({
      stage: 3,
      progress: 1,
    });
    expect(buddyChargeState(f.b, start + 1e6).stage).toBe(3);
    expect(buddyChargeState({ chargeCycleStartedAt: NaN }, 5).stage).toBe(0);
  });
  it("段階0では押しても発動せず、チャージも消費しない", () => {
    const f = setup();
    f.tick();
    const start = f.b.chargeCycleStartedAt;
    f.tick({ buddySkill: true });
    expect(f.b.skillPending).toBe(false);
    expect(f.b.chargeCycleStartedAt).toBe(start);
  });
  it("段階3の短押しはその場の着地まで無害で、着地時に一度だけ現行威力・半径を適用する", () => {
    const f = setup();
    const enemy = spawn(f.w, "hornet", 0, -2)!;
    Object.assign(enemy, { x: 0, y: 0, z: -2, hp: 1000 });
    f.charge(3);
    f.tick({ buddySkill: true });
    expect(f.b.skillStage).toBe(3);
    expect(f.b.lastSkillAt).toBe(-1);
    // 発動でチャージは0へ戻る。
    expect(buddyChargeState(f.b, f.w.time).stage).toBe(0);
    f.w.players[0].x = 20;
    f.tick({}, 0.6);
    expect(f.b.x).toBe(0);
    expect(enemy.hp).toBe(1000);
    f.tick();
    expect(enemy.hp).toBe(940);
    const fire = f.w.events.filter((e) => e.buddyEffect === "fire");
    expect(fire).toHaveLength(1);
    // タタラは範A（×1.12）で基礎4m。
    expect(fire[0].radius).toBeCloseTo(4 * 1.12);
    f.tick({}, 0.2);
    expect(enemy.hp).toBe(940);
    f.tick({}, 0.1);
    expect(f.b.x).toBe(20);
  });
  it("段階1は威力1/3・半径は段階倍率1.0/1.5、段階2は2/3・1.25/1.5", () => {
    for (const [stage, damage, scale] of [
      [1, 20, 1 / 1.5],
      [2, 40, 1.25 / 1.5],
    ]) {
      const f = setup();
      const enemy = spawn(f.w, "hornet", 0, -2)!;
      Object.assign(enemy, { x: 0, y: 0, z: -2, hp: 1000 });
      f.charge(stage);
      f.tick({ buddySkill: true });
      expect(f.b.skillStage).toBe(stage);
      f.tick({}, 0.65);
      expect(enemy.hp).toBeCloseTo(1000 - damage);
      expect(
        f.w.events.find((e) => e.buddyEffect === "fire")?.radius,
      ).toBeCloseTo(4 * 1.12 * scale);
    }
  });
  it("押しっぱなしでは再発動せず、離して押し直すと次の段階で発動する", () => {
    const f = setup("tobari");
    f.charge(3);
    f.tick({ buddySkill: true });
    expect(f.b.skillPending).toBe(true);
    f.b.chargeCycleStartedAt = f.w.time - STAGE * 3;
    f.tick({ buddySkill: true }, 1);
    expect(f.b.lastSkillAt).toBeGreaterThan(0);
    const last = f.b.lastSkillAt;
    f.tick({ buddySkill: true }, 1);
    expect(f.b.lastSkillAt).toBe(last);
    f.tick();
    f.tick({ buddySkill: true });
    expect(f.b.skillPending).toBe(true);
  });
  it.each([
    "tatara",
    "yosuga",
    "tobari",
    "oriha",
    "hitomi",
    "shizuku",
    "tsugiho",
  ] as BuddyId[])(
    "%s: 発動前ダウン・切断で遅延効果を残さず、消費した段階は戻らない",
    (kind) => {
      for (const disconnect of [false, true]) {
        const f = setup(kind);
        f.charge(3);
        f.tick({ buddySkill: true });
        expect(f.b.skillPending).toBe(true);
        const cycle = f.b.chargeCycleStartedAt;
        if (disconnect) f.w.players[0].connected = false;
        else f.w.players[0].hp = 0;
        f.tick({}, 1);
        expect(f.b.skillPending).toBe(false);
        expect(f.b.lastSkillAt).toBe(-1);
        f.w.players[0].connected = true;
        f.w.players[0].hp = 40;
        f.tick({}, 1);
        expect(f.b.chargeCycleStartedAt).toBe(cycle);
        expect(f.b.lastSkillAt).toBe(-1);
      }
    },
  );
  it("支援は倍率を固定し、範囲と持続が段階で伸びる。ヨスガは回復総量が伸びる", () => {
    for (const stage of [1, 3]) {
      for (const kind of ["yosuga", "tobari", "oriha"] as BuddyId[]) {
        const f = setup(kind);
        f.charge(stage);
        f.tick({ buddySkill: true });
        expect(f.b.lastSkillAt).toBe(-1);
        f.tick({}, 0.35);
        if (kind === "yosuga") {
          // 効A：持続5秒×1.15。総量は最大HPの25%×段階/3。
          const duration = 5 * 1.15;
          const total = (maxHp(f.w) * 0.25 * stage) / 3;
          expect(f.b.healRate).toBeCloseTo(total / duration);
          f.tick({}, duration + 0.1);
          expect(f.w.players[0].hp).toBeCloseTo(40 + total);
        } else {
          const buff = f.state.buffs.owner;
          // トバリ効B（6秒）、オリハ効C（6×0.85）。段階に比例。
          const base = kind === "tobari" ? 6 : 6 * 0.85;
          expect(
            (kind === "tobari" ? buff.guardUntil : buff.boostUntil) - f.w.time,
          ).toBeCloseTo((base * stage) / 3);
          const ring = f.w.events.find(
            (e) => e.buddyEffect === (kind === "tobari" ? "ice" : "lightning"),
          )!;
          const range = kind === "tobari" ? 1.12 : 0.9;
          const scale = stage === 3 ? 1 : 1 / 1.5;
          expect(ring.radius).toBeCloseTo(5 * range * scale);
        }
      }
    }
  });
  it("ヨスガの回復イベントは無属性（none）で出す", () => {
    const f = setup("yosuga");
    f.charge(3);
    f.tick({ buddySkill: true });
    f.tick({}, 0.35);
    const heal = f.w.events.find((e) => e.type === "heal")!;
    expect(heal.buddyEffect).toBe("none");
  });
  it("再接続スナップショットの追加フィールド欠損は次のtickで周回を始め直す", () => {
    const f = setup();
    delete f.b.skillStartedAt;
    delete f.b.skillImpactAt;
    delete f.b.skillPending;
    delete f.b.chargeCycleStartedAt;
    delete f.b.skillStage;
    expect(activateBuddySkill(f.w, f.state, "owner")).toBe(false);
    f.tick();
    expect(f.b.chargeCycleStartedAt).toBeGreaterThanOrEqual(0);
    f.b.chargeCycleStartedAt = f.w.time - STAGE;
    expect(activateBuddySkill(f.w, f.state, "owner")).toBe(true);
    expect(f.b.skillStage).toBe(1);
    expect(validInput({ ...neutral(), buddyCharge: true })).toBe(true);
    expect(validInput({ ...neutral(), buddyCharge: "yes" })).toBe(false);
  });
  it("旧クライアントの buddyCharge は無視し、発動も周回のやり直しもしない", () => {
    const f = setup();
    f.charge(2);
    const cycle = f.b.chargeCycleStartedAt;
    for (let i = 0; i < 20; i++) {
      f.w.time += 0.05;
      tickBuddyCombat(f.w, f.state, { owner: { buddyCharge: true } }, 0.05);
    }
    expect(f.b.skillPending).toBe(false);
    expect(f.b.chargeCycleStartedAt).toBe(cycle);
  });
});

describe("封じの受け口", () => {
  it("封じ中は通常攻撃もスキルもできないが、チャージは溜まり続ける", () => {
    const f = setup();
    f.b.attackReadyAt = 0;
    const enemy = spawn(f.w, "hornet", 0, -2)!;
    Object.assign(enemy, { x: 0, y: 0, z: -2, hp: 1000 });
    f.tick();
    const cycle = f.b.chargeCycleStartedAt!;
    expect(sealBuddy(f.state, "owner", 10, f.w.time)).toBe(true);
    // 直前の1tickで通常攻撃が出ているので、以降の被ダメージを数える。
    const hp = enemy.hp;
    f.b.attackReadyAt = 0;
    f.tick({}, 8);
    expect(enemy.hp).toBe(hp);
    expect(buddyChargeState(f.b, f.w.time).stage).toBe(1);
    f.tick({ buddySkill: true });
    expect(f.b.skillPending).toBe(false);
    expect(f.b.chargeCycleStartedAt).toBe(cycle);
    f.tick({}, 2.1);
    expect(enemy.hp).toBeLessThan(hp);
    f.tick({ buddySkill: true });
    expect(f.b.skillPending).toBe(true);
  });
  it("封じ中と復帰後3秒は再封じを受け付けない", () => {
    const f = setup();
    expect(sealBuddy(f.state, "owner", 2, 10)).toBe(true);
    expect(sealBuddy(f.state, "owner", 2, 11)).toBe(false);
    expect(f.b.sealedUntil).toBe(12);
    expect(sealBuddy(f.state, "owner", 2, 14.9)).toBe(false);
    expect(sealBuddy(f.state, "owner", 2, 15)).toBe(true);
    expect(f.b.sealedUntil).toBe(17);
    expect(sealBuddy(f.state, "nobody", 2, 30)).toBe(false);
    expect(sealBuddy(f.state, "owner", NaN, 30)).toBe(false);
    expect(sealBuddy(f.state, "owner", 0, 30)).toBe(false);
  });
});

describe("敵デバフ（ヒトミ・シズク）", () => {
  it("ヒトミは範C・効Aで弱点露出を付け、期限内は被ダメージ×1.15", () => {
    const f = setup("hitomi");
    const near = spawn(f.w, "hornet", 0, -3)!;
    const far = spawn(f.w, "hornet", 0, -6)!;
    Object.assign(near, { x: 0, y: 0, z: -3, hp: 1000 });
    Object.assign(far, { x: 0, y: 0, z: -6, hp: 1000 });
    f.charge(3);
    f.tick({ buddySkill: true });
    f.tick({}, 0.35);
    const ring = f.w.events.find((e) => e.buddyEffect === "lightning")!;
    expect(ring.radius).toBeCloseTo(5 * 0.9);
    expect(near.weakUntil! - f.w.time).toBeCloseTo(6 * 1.15);
    expect(far.weakUntil).toBeUndefined();
    hurtEnemy(f.w, near, 100, "owner");
    hurtEnemy(f.w, far, 100, "owner");
    expect(near.hp).toBeCloseTo(885);
    expect(far.hp).toBe(900);
    f.w.time = near.weakUntil!;
    hurtEnemy(f.w, near, 100, "owner");
    expect(near.hp).toBeCloseTo(785);
  });
  it("シズクは範A・効Sで減速を付け、持続は上限8秒、段階比例の軽いダメージを与える", () => {
    for (const stage of [1, 3]) {
      const f = setup("shizuku");
      const enemy = spawn(f.w, "hornet", 0, -3)!;
      Object.assign(enemy, { x: 0, y: 0, z: -3, hp: 1000 });
      f.charge(stage);
      f.tick({ buddySkill: true });
      f.tick({}, 0.35);
      const ring = f.w.events.find((e) => e.buddyEffect === "ice")!;
      expect(ring.radius).toBeCloseTo(4.5 * 1.12 * (stage === 3 ? 1 : 1 / 1.5));
      expect(enemy.slowFactor).toBe(0.5);
      // 4秒×1.30×段階/3（段階3で5.2秒）。上限8秒は超えない。
      expect(enemy.slowUntil! - f.w.time).toBeCloseTo(
        Math.min(8, (4 * 1.3 * stage) / 3),
      );
      expect(enemy.hp).toBeCloseTo(1000 - (12 * stage) / 3);
    }
  });
});

describe("ツギホ（巨大叩き潰し）", () => {
  it("配分は攻S・移D・範B・効Bで規約内、段階ごとの巨大化倍率は1.6/1.8/2.0", () => {
    expect(BUDDY_RANKS.tsugiho).toEqual({
      attack: "S",
      move: "D",
      range: "B",
      effect: "B",
    });
    expect(buddyRanksProblem(BUDDY_RANKS.tsugiho)).toBeNull();
    const rows = [1, 2, 3].map((stage) => buddySkillNumbers("tsugiho", stage));
    expect(rows.map((n) => n.kind)).toEqual(["smash", "smash", "smash"]);
    expect(rows.map((n) => n.scale)).toEqual([1.6, 1.8, 2.0]);
    // 範B（×1.0）・段階半径 1.0/1.25/1.5 を段階3で基礎4mへ正規化。
    expect(rows.map((n) => n.radius)).toEqual([4 / 1.5, 4 * (1.25 / 1.5), 4]);
    // 効B（×1.0）の引きつけ4秒を段階比例。
    rows.forEach((n, i) => expect(n.duration).toBeCloseTo((4 * (i + 1)) / 3));
    expect(rows.map((n) => n.power)).toEqual([1 / 3, 2 / 3, 1]);
    // 他の個体は常に等倍。
    expect(buddySkillNumbers("tatara", 3).scale).toBe(1);
  });
  it.each([1, 2, 3])(
    "段階%iの叩き潰しは着弾で一度だけ範囲内へ攻S換算の威力を与え、巨大化の間その場に留まる",
    (stage) => {
      const f = setup("tsugiho");
      const n = buddySkillNumbers("tsugiho", stage);
      const near = spawn(f.w, "hornet", 0, -2)!;
      const far = spawn(f.w, "hornet", 0, -(n.radius + 1))!;
      Object.assign(near, { x: 0, y: 0, z: -2, hp: 1000 });
      Object.assign(far, { x: 0, y: 0, z: -(n.radius + 1), hp: 1000 });
      f.charge(stage);
      f.tick({ buddySkill: true });
      const start = f.b.skillStartedAt!;
      expect(f.b.skillStage).toBe(stage);
      expect(f.b.skillImpactAt! - start).toBeCloseTo(0.8);
      const giantUntil =
        start + 0.8 + BUDDY_COMBAT.recoveryDuration + n.duration;
      expect(f.b.giantUntil).toBeCloseTo(giantUntil);
      expect(f.b.displayUntil).toBe(f.b.giantUntil);
      // 着弾前は無害で、引きつけもまだ始まらない。
      f.tick({}, 0.7);
      expect(near.hp).toBe(1000);
      expect(f.b.tauntUntil ?? 0).toBe(0);
      f.tick({}, 0.15);
      expect(near.hp).toBeCloseTo(1000 - 80 * n.power);
      expect(far.hp).toBe(1000);
      expect(f.b.tauntUntil).toBe(f.b.giantUntil);
      const ring = f.w.events.find(
        (e) => e.type === "burst" && e.buddyEffect === "none",
      )!;
      expect(ring.radius).toBeCloseTo(n.radius);
      // 持ち主が離れても、巨大化の間は叩き潰した地点に留まる。
      const anchored = { x: f.b.x, z: f.b.z };
      f.w.players[0].x = 6;
      f.tick({}, 0.5);
      expect({ x: f.b.x, z: f.b.z }).toEqual(anchored);
      expect(near.hp).toBeCloseTo(1000 - 80 * n.power);
      f.w.time = f.b.giantUntil!;
      f.tick();
      expect(f.b.x).toBe(6);
    },
  );
  it("巨大化中は範囲内の敵の狙いを持ち主へ寄せ、範囲外・期限後・持ち主ダウンでは寄せない", () => {
    const f = setup("tsugiho");
    addPlayer(f.w, "ally");
    Object.assign(f.w.players[1], { x: 20, y: 0, z: 0, hp: 100 });
    f.charge(3);
    f.tick({ buddySkill: true });
    f.tick({}, 0.85);
    const living = f.w.players;
    // 味方の隣（ツギホから11m）にいる敵も持ち主を狙う。
    expect(buddyTauntTarget(f.w, f.state, { x: 11, z: 0 }, living)?.id).toBe(
      "owner",
    );
    // 引きつけ範囲（12m）の外は対象外。
    expect(buddyTauntTarget(f.w, f.state, { x: 13, z: 0 }, living)).toBe(
      undefined,
    );
    const until = f.b.tauntUntil!;
    f.w.time = until;
    expect(buddyTauntTarget(f.w, f.state, { x: 1, z: 0 }, living)).toBe(
      undefined,
    );
    f.w.time = until - 1;
    f.w.players[0].hp = 0;
    f.tick();
    expect(f.b.tauntUntil).toBe(0);
    expect(f.b.giantUntil).toBe(0);
    expect(buddyTauntTarget(f.w, f.state, { x: 1, z: 0 }, living)).toBe(
      undefined,
    );
  });
  it("実stepの敵の狙い決定へ反映され、通常は最寄りの味方を狙う敵が持ち主へ向く", () => {
    const run = (taunt: boolean) => {
      const w = createWorld("taunt-step", 71, 1);
      addPlayer(w, "owner");
      addPlayer(w, "ally");
      w.phase = "battle";
      Object.assign(w.players[0], { x: 0, y: 0, z: 0 });
      Object.assign(w.players[1], { x: 10, y: 0, z: 0 });
      w.buddies = createBuddyBattleState(w);
      equipBattleBuddy(w.buddies, w.players[0], "tsugiho");
      const b = w.buddies.entries.owner;
      w.wave = 1;
      w.enemies = [];
      const enemy = spawn(w, "ant", 10, 2)!;
      Object.assign(enemy, { x: 10, z: 2, active: true });
      if (taunt) {
        Object.assign(b, { x: 0, y: 0, z: 0, visible: true });
        b.tauntUntil = w.time + 5;
        b.giantUntil = w.time + 5;
      }
      step(w, { owner: neutral(), ally: neutral() }, 0.05);
      return enemy.targetId;
    };
    expect(run(false)).toBe("ally");
    expect(run(true)).toBe("owner");
  });
});
