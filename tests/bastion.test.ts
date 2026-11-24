import { describe, expect, it } from "vitest";
import {
  addPlayer,
  blocked,
  createWorld,
  enemyBodies,
  hurtEnemy,
  neutral,
  spawn,
  start,
  step,
  type Enemy,
  type World,
} from "../src/shared/game";
import {
  BASTION,
  bastionRapidFactor,
  bastionShot,
  bastionSurvivalCap,
  bastionLaneHalfWidth,
  bastionLanes,
  bastionReduction,
  bastionTier,
  stepBastion,
} from "../src/shared/bastion";
import { BastionView } from "../src/client/bastion-view";
import { prepareState } from "../src/shared/state-wire";
import {
  ELEVATED_MAPS,
  HARROW_BRANCH,
  MAPS,
  STAGES,
  mapFor,
  stageFor,
  troopAt,
  troopCount,
} from "../src/shared/stages";
import {
  ENEMY_REPORT_NAMES,
  REPORTLESS_ENEMIES,
  enemyReportId,
} from "../src/shared/enemy-identity";
import { ENEMY_REPORT_ORDER } from "../src/shared/enemy-report-order";
import {
  ANOMALY_VOICE_PATH,
  AnomalyVoice,
  anomalyVoiceProfile,
} from "../src/client/anomaly-voice";
import { ENCOUNTER_FILM_FILES } from "../src/client/encounter-film-files";
import { hasEncounterFilm } from "../src/client/encounter-film";
import { bastionReportState } from "../src/client/bastion-report";
import { existsSync } from "node:fs";
import { ENEMIES, stats } from "../src/shared/defs";
import {
  FRONT_RUN_CONFIG,
  chooseFrontUpgrade,
  createFrontRun,
  stepFrontRun,
  type FrontMode,
  type FrontRun,
} from "../src/shared/front-run";
import { initSolo } from "../src/shared/solo-progression";
import { campaignNumber, normalSaveId } from "../src/shared/campaign";
import { blankLevels, freshProgress } from "../src/client/progression-save";
import {
  readBattleCheckpoint,
  writeBattleCheckpoint,
} from "../src/client/battle-checkpoint";

const DT = 0.05;

function setup(players = 1, z = 12) {
  const w = createWorld("bastion-" + players, 7, 1);
  w.phase = "battle";
  w.wave = 1;
  w.nextSpawn = 1e9;
  for (let i = 0; i < players; i++) {
    const p = addPlayer(w, "p" + i);
    Object.assign(p, { x: i * 1.5, y: 0, z, hp: 100000 });
  }
  const e = spawn(w, "bastion", 0, 0)!;
  e.active = true;
  return { w, e };
}
function tick(w: World, n = 1) {
  const inputs = Object.fromEntries(w.players.map((p) => [p.id, neutral()]));
  for (let i = 0; i < n; i++) step(w, inputs, DT);
}
// 実際のtick進行と同じ時刻列で、interval秒ごとに1回撃つ。
function sustained(
  w: World,
  e: Enemy,
  interval: number,
  seconds: number,
  damage = 10,
  owners = ["p0"],
) {
  let next = w.time;
  const end = w.time + seconds;
  const dealt: number[] = [];
  while (w.time < end - 1e-9) {
    tick(w);
    while (next <= w.time + 1e-9) {
      for (const owner of owners) {
        const before = e.hp;
        hurtEnemy(w, e, damage, owner, 0, "rifle");
        dealt.push(before - e.hp);
      }
      next += interval;
    }
  }
  return dealt;
}

describe("BASTION hardening", () => {
  it("single, slow shots never harden and always take full damage", () => {
    for (const interval of [0.6, 0.8, 1.05]) {
      const { w, e } = setup();
      e.hp = e.maxHp = 1e6;
      const dealt = sustained(w, e, interval, 6, 30);
      expect(e.bastion!.armor, String(interval)).toBe(0);
      expect(dealt.every((d) => Math.abs(d - 30) < 1e-9)).toBe(true);
    }
  });

  it("sustained fire hardens in steps and never reduces more than 60%", () => {
    const { w, e } = setup();
    e.hp = e.maxHp = 1e6;
    e.bastion!.readyAt = 1e9; // 反撃なしで上限だけを見る
    const dealt = sustained(w, e, 0.07, 3, 10);
    expect(e.bastion!.armor).toBe(BASTION.max);
    expect(bastionTier(e.bastion!.armor)).toBe(3);
    expect(Math.min(...dealt)).toBeCloseTo(4, 6);
    expect(new Set(dealt.map((d) => d.toFixed(3)))).toEqual(
      new Set(["10.000", "8.000", "6.000", "4.000"]),
    );
  });

  it("caps the gain rate: 0→75 needs at least 0.95 s of chained hits", () => {
    for (const interval of [0.045, 0.07, 0.13]) {
      const { w, e } = setup();
      e.hp = e.maxHp = 1e6;
      e.bastion!.readyAt = 1e9;
      const start = w.time;
      let reached = Infinity;
      let next = w.time;
      while (w.time < start + 4) {
        tick(w);
        while (next <= w.time + 1e-9) {
          hurtEnemy(w, e, 10, "p0", 0, "rifle");
          next += interval;
        }
        if (e.bastion!.armor >= 75 && reached === Infinity)
          reached = w.time - start;
      }
      // 最初の被弾は起点だけ。+8 が 0.1 秒に1回なので 75 には10回＝0.05+0.9秒。
      expect(reached, String(interval)).toBeGreaterThanOrEqual(0.95 - 1e-9);
      expect(reached, String(interval)).toBeLessThan(2);
    }
  });

  it("a shotgun blast is one hit group: one gain and one reduction for all pellets", () => {
    const { w, e } = setup();
    e.hp = e.maxHp = 1e6;
    e.bastion!.readyAt = 1e9;
    e.bastion!.armor = 49; // 段階1。次の加算で段階2へ上がる位置
    e.bastion!.hitAt = w.time; // 連続中
    tick(w);
    const before = e.hp;
    for (let pellet = 0; pellet < 8; pellet++)
      hurtEnemy(w, e, 19, "p0", 0, "shotgun");
    expect(e.bastion!.armor).toBe(49 + BASTION.gain);
    // 全ペレットがtick開始時の段階1（20%）で軽減される。順序依存なし。
    expect(before - e.hp).toBeCloseTo(8 * 19 * 0.8, 6);
  });

  it("a blast never chains with itself: pellets of one tick are one starting hit", () => {
    const { w, e } = setup(2);
    e.hp = e.maxHp = 1e6;
    e.bastion!.readyAt = 1e9;
    const blast = (owner: string) => {
      for (let pellet = 0; pellet < 8; pellet++)
        hurtEnemy(w, e, 19, owner, 0, "shotgun");
    };
    tick(w);
    blast("p0");
    expect(e.bastion!.armor).toBe(0);
    // 同じ散弾銃の次弾（0.8秒後）は連続にならない。
    tick(w, 16);
    blast("p0");
    expect(e.bastion!.armor).toBe(0);
    // 別の隊員の散弾が0.3秒以内に続くと、その斉射が1回だけ加算される。
    tick(w, 6);
    blast("p1");
    expect(e.bastion!.armor).toBe(BASTION.gain);
  });

  it("explosions, pierce and four co-op shooters in one tick add at most one step", () => {
    const { w, e } = setup(4);
    e.hp = e.maxHp = 1e6;
    e.bastion!.readyAt = 1e9;
    e.bastion!.hitAt = w.time;
    tick(w);
    for (const owner of ["p0", "p1", "p2", "p3"]) {
      hurtEnemy(w, e, 10, owner, 0, "rifle");
      hurtEnemy(w, e, 40, owner); // 爆風・副次効果（weapon無し）
    }
    expect(e.bastion!.armor).toBe(BASTION.gain);
    // 次のtick（0.05秒後）は gainInterval 未満なので加算されない。
    tick(w);
    hurtEnemy(w, e, 10, "p1", 0, "rifle");
    expect(e.bastion!.armor).toBe(BASTION.gain);
    tick(w);
    hurtEnemy(w, e, 10, "p2", 0, "rifle");
    expect(e.bastion!.armor).toBe(2 * BASTION.gain);
  });

  it("tags hits with the armor step that reduced them (deflection sparks)", () => {
    const { w, e } = setup();
    e.hp = e.maxHp = 1e6;
    e.bastion!.readyAt = 1e9;
    tick(w);
    hurtEnemy(w, e, 10, "p0", 0, "rifle");
    expect(
      w.events.filter((v) => v.type === "hit").at(-1)!.guard,
    ).toBeUndefined();
    e.bastion!.armor = 80;
    tick(w);
    hurtEnemy(w, e, 10, "p0", 0, "rifle");
    const hit = w.events.filter((v) => v.type === "hit").at(-1)!;
    expect(hit.guard).toBe(3);
    expect(hit.amount).toBe(4);
  });

  it("a phase change mid-tick switches the reduction for later hits of that tick", () => {
    const { w, e } = setup();
    e.hp = e.maxHp = 1e6;
    const s = e.bastion!;
    Object.assign(s, {
      armor: 100,
      phase: "warn",
      phaseAt: w.time - BASTION.warn,
      volley: { count: 12, turn: 0, x: 0, y: 1.7, z: 0 },
      aimReadyAt: 1e9,
    });
    tick(w); // warn の終わりで発射し、同じtickで open へ移る
    expect(s.phase).toBe("open");
    // step() 内の直撃（敵の処理より前）は 60%、相が変わった後の爆風は 0%。
    w.time += DT;
    s.phase = "warn";
    s.phaseAt = w.time - BASTION.warn;
    s.armor = 100;
    s.volley = { count: 12, turn: 0, x: 0, y: 1.7, z: 0 };
    let before = e.hp;
    hurtEnemy(w, e, 100, "p0", 0, "rifle");
    expect(before - e.hp).toBeCloseTo(40, 6);
    const p = w.players[0];
    stepBastion(w, e, p, DT);
    expect(s.phase).toBe("open");
    before = e.hp;
    hurtEnemy(w, e, 100, "p0");
    expect(before - e.hp).toBeCloseTo(100, 6);
    // 硬化の加算は開放中なので増えない。
    expect(s.armor).toBe(0);
  });

  it("zero damage neither chains nor delays recovery", () => {
    const { w, e } = setup();
    e.bastion!.armor = 40;
    e.bastion!.hitAt = w.time;
    tick(w);
    hurtEnemy(w, e, 0, "p0");
    expect(e.bastion!.hitAt).toBeLessThan(w.time);
    expect(e.bastion!.armor).toBe(40);
  });

  it("recovers after 1.2 s without hits and is fully soft within 3.7 s", () => {
    const { w, e } = setup();
    e.bastion!.readyAt = 1e9;
    e.bastion!.armor = 100;
    e.bastion!.hitAt = w.time;
    tick(w, Math.round(1.15 / DT));
    expect(e.bastion!.armor).toBe(100);
    tick(w, Math.round(0.3 / DT));
    expect(e.bastion!.armor).toBeLessThan(100);
    tick(w, Math.round(2.4 / DT));
    expect(e.bastion!.armor).toBe(0);
    expect(bastionReduction(e.bastion!)).toBe(0);
  });
});

describe("BASTION counter volley", () => {
  function hardened(armor: number) {
    const s = setup();
    s.e.hp = s.e.maxHp = 1e6;
    s.e.bastion!.armor = armor;
    s.e.bastion!.hitAt = s.w.time;
    s.e.bastion!.aimReadyAt = 1e9; // 照準弾を除外
    return s;
  }

  it("telegraphs 0.8 s of body motion, then 0.8 s of red lanes, then fires", () => {
    const { w, e } = hardened(80);
    const start = w.time;
    tick(w);
    expect(e.bastion!.phase).toBe("brace");
    const position = { x: e.x, z: e.z };
    while (e.bastion!.phase === "brace") tick(w);
    expect(w.time - start).toBeCloseTo(BASTION.brace + DT, 6);
    expect(e.bastion!.volley!.count).toBe(BASTION.volley.low);
    const committed = structuredClone(e.bastion!.volley!);
    const lanes = bastionLanes(committed, mapFor(w).blocks);
    expect(w.projectiles.filter((q) => q.style === "bastion")).toHaveLength(0);
    while (e.bastion!.phase === "warn") {
      expect(e.bastion!.volley).toEqual(committed);
      tick(w);
    }
    expect(e.bastion!.phase).toBe("open");
    expect({ x: e.x, z: e.z }).toEqual(position); // 予兆中は移動しない
    const shots = w.projectiles.filter((q) => q.style === "bastion");
    expect(shots).toHaveLength(BASTION.volley.low);
    // 発射位置・方向は赤い予告のレーンと一致（発射tick分だけ前進済み）。
    shots.forEach((q, i) => {
      const yaw = Math.atan2(q.dx, q.dz);
      expect(Math.cos(yaw - lanes[i].yaw)).toBeCloseTo(1, 9);
      expect(q.y).toBeCloseTo(lanes[i].from.y, 6);
    });
  });

  it("keeps hardening during the body wind-up: firing on doubles the volley", () => {
    const { w, e } = hardened(76);
    tick(w);
    expect(e.bastion!.phase).toBe("brace");
    while (e.bastion!.phase === "brace") {
      tick(w);
      hurtEnemy(w, e, 10, "p0", 0, "rifle");
    }
    expect(e.bastion!.volley!.count).toBe(BASTION.volley.full);
    // 赤表示中の被弾は数を変えない。
    const armor = e.bastion!.armor;
    tick(w);
    hurtEnemy(w, e, 10, "p0", 0, "rifle");
    expect(e.bastion!.armor).toBe(armor);
  });

  it("opens for 2.2 s with no reduction or hardening, then waits for the cooldown", () => {
    const { w, e } = hardened(100);
    while (e.bastion!.phase !== "open") tick(w);
    const opened = w.time;
    expect(e.bastion!.armor).toBe(0);
    expect(bastionReduction(e.bastion!)).toBe(0);
    const before = e.hp;
    sustained(w, e, 0.07, 1.5, 10);
    expect(e.bastion!.armor).toBe(0);
    expect(before - e.hp).toBeCloseTo(10 * Math.round(1.5 / 0.07 + 1), -1);
    while (e.bastion!.phase === "open") tick(w);
    expect(w.time - opened).toBeCloseTo(BASTION.open, 1);
    // 開放後すぐに75へ戻しても、発射から6秒経つまで次の予兆へ入らない。
    e.bastion!.armor = 90;
    e.bastion!.hitAt = w.time;
    tick(w);
    expect(e.bastion!.phase).toBe("guard");
    expect(e.bastion!.readyAt - opened).toBeCloseTo(BASTION.counterCooldown, 6);
  });

  it("never fires after death and starts every spawn soft", () => {
    const { w, e } = hardened(100);
    tick(w, 5);
    expect(e.bastion!.phase).toBe("brace");
    hurtEnemy(w, e, 1e9, "p0");
    tick(w, 60);
    expect(w.enemies).toHaveLength(0);
    expect(w.projectiles.filter((q) => q.style === "bastion")).toHaveLength(0);
    const again = spawn(w, "bastion", 0, 0)!;
    expect(again.id).not.toBe(e.id);
    expect(again.bastion).toMatchObject({
      armor: 0,
      phase: "guard",
      counters: 0,
    });
  });

  it("two bastions keep independent armor and timers", () => {
    const { w, e } = setup();
    const other = spawn(w, "bastion", 6, 0)!;
    other.active = true;
    e.hp = e.maxHp = other.hp = other.maxHp = 1e6;
    e.bastion!.readyAt = other.bastion!.readyAt = 1e9;
    sustained(w, e, 0.07, 2, 10);
    expect(e.bastion!.armor).toBe(BASTION.max);
    expect(other.bastion!.armor).toBe(0);
    expect(other.bastion!.hitAt).toBeUndefined();
  });

  it("is avoidable: a soldier between lanes is not hit, one on a lane is", () => {
    for (const onLane of [false, true]) {
      const { w, e } = hardened(80);
      const p = w.players[0];
      tick(w);
      while (e.bastion!.phase === "brace") tick(w);
      const lane = bastionLanes(e.bastion!.volley!, mapFor(w).blocks)[0];
      const yaw = lane.yaw + (onLane ? 0 : Math.PI / BASTION.volley.low);
      Object.assign(p, {
        x: e.x + Math.sin(yaw) * 8,
        z: e.z + Math.cos(yaw) * 8,
        hp: 1000,
      });
      tick(w, Math.round((BASTION.warn + 2) / DT));
      expect(p.hp < 1000, String(onLane)).toBe(onLane);
    }
  });

  it("fires counter rounds at 27 m/s out to 36 m and still hits near a lane edge", () => {
    expect(BASTION.bulletSpeed).toBe(27);
    expect(BASTION.bulletRange).toBe(36);
    const probe = hardened(80);
    tick(probe.w);
    while (probe.e.bastion!.phase === "brace") tick(probe.w);
    const lanes = bastionLanes(
      probe.e.bastion!.volley!,
      mapFor(probe.w).blocks,
    );
    const open = lanes.reduce((a, b) => (b.length > a.length ? b : a));
    expect(open.length).toBeGreaterThan(30);
    // 1tickで1.35m進むので、終点だけの判定だと縁ぎりぎりの兵士を飛び越える。
    for (const [along, expected] of [
      [4, true],
      [open.length - 1.5, true],
      ...(open.length >= BASTION.bulletRange - 1e-6
        ? [[BASTION.bulletRange + 3, false]]
        : []),
    ] as [number, boolean][])
      for (const side of [0.6, 0.3]) {
        const { w, e } = hardened(80);
        const p = w.players[0];
        tick(w);
        while (e.bastion!.phase === "brace") tick(w);
        const lane = bastionLanes(e.bastion!.volley!, mapFor(w).blocks).find(
          (l) => Math.abs(l.yaw - open.yaw) < 1e-9,
        )!;
        const fx = Math.sin(lane.yaw),
          fz = Math.cos(lane.yaw);
        Object.assign(p, {
          x: lane.from.x + fx * along + fz * side,
          z: lane.from.z + fz * along - fx * side,
          hp: 1000,
        });
        tick(w, Math.round((BASTION.warn + 2) / DT));
        expect(p.hp < 1000, `${along} ${side}`).toBe(expected);
      }
  });

  it("a round that passes within 1 m between two ticks still hits", () => {
    for (const style of ["bastion", undefined] as const) {
      const { w, e } = hardened(0);
      e.bastion!.readyAt = 1e9;
      const p = w.players[0];
      tick(w);
      p.hp = 1000;
      const step = BASTION.bulletSpeed * DT;
      // 始点・終点とも胴から1m超（約1.05m）、通過線は0.8m。
      w.projectiles.push({
        id: ++w.serial,
        x: p.x - step / 2,
        y: (p.y ?? 0) + 1.2,
        z: p.z + 0.8,
        dx: BASTION.bulletSpeed,
        dy: 0,
        dz: 0,
        life: 1,
        owner: "enemy",
        damage: 12,
        rocket: false,
        ...(style ? { style } : {}),
      });
      tick(w);
      // 他の敵弾は従来どおり位置だけで判定する。
      expect(p.hp < 1000, String(style)).toBe(style === "bastion");
    }
  });

  it("draws the danger strip as wide as the actual hit for the ground a soldier stands on", () => {
    // 弾の高さ1.7m。胴（+1.2m）との差で当たる片側の幅が変わる。
    expect(2 * bastionLaneHalfWidth(1.7, 0)).toBeCloseTo(
      2 * Math.sqrt(0.75),
      9,
    );
    expect(bastionLaneHalfWidth(1.7, 0.5)).toBeCloseTo(1, 9); // 0.5m高い面は2.0m幅
    expect(bastionLaneHalfWidth(1.7, -0.5)).toBe(0); // 0.5m低い面は頭上を通る
    expect(bastionLaneHalfWidth(1.7, 1.6)).toBe(0); // 1m以上高い面は足元を通る
  });

  it("adjacent lanes leave a 2 m wide gap beyond 3.9 m even at full volley", () => {
    const gap = (r: number, n: number) => 2 * r * Math.sin(Math.PI / n) - 2;
    expect(gap(3.9, BASTION.volley.full)).toBeGreaterThan(0);
    expect(gap(10, BASTION.volley.full)).toBeGreaterThan(3);
  });
});

describe("BASTION integration", () => {
  it("survives the snapshot encoder and is a report target named BASTION", () => {
    const { w, e } = setup();
    e.bastion!.armor = 62.5;
    const packet = JSON.parse(
      prepareState(w, 0, { room: "test" }).packet("p0"),
    );
    expect(packet.world.enemies[0].bastion).toEqual({
      armor: 62.5,
      phase: e.bastion!.phase,
      phaseAt: e.bastion!.phaseAt,
    });
    // 硬化の連続判定は権威側に残し、描画に不要な内部時刻は配信しない。
    expect(packet.world.enemies[0].bastion).not.toHaveProperty("readyAt");
    expect(e.bastion!.readyAt).toBeDefined();
    expect(enemyReportId(e)).toBe("bastion");
    expect(ENEMY_REPORT_NAMES.bastion).toBe("BASTION");
    expect(REPORTLESS_ENEMIES).toEqual([]);
    // 遭遇順: ST5 で RAY の後に初登場、CATENA（ST6）より前。
    expect(ENEMY_REPORT_ORDER.indexOf("bastion")).toBe(
      ENEMY_REPORT_ORDER.indexOf("hornet") + 1,
    );
  });

  it("has its own voice, report film and report specimen script", () => {
    const voice = anomalyVoiceProfile({ kind: "bastion" } as Enemy);
    expect(voice).toBe("bastion");
    for (const variant of [0, 1])
      expect(
        existsSync(`public/${ANOMALY_VOICE_PATH}bastion-${variant}.wav`),
      ).toBe(true);
    // 戦闘中: 予兆（wind）の開始で BASTION の声を1回鳴らす。
    const { w, e } = setup();
    const listener = new AnomalyVoice();
    listener.collect(w, "p0", true);
    listener.collect(w, "p0", true);
    e.wind = BASTION.aimWind;
    w.time += 0.05;
    expect(listener.collect(w, "p0", true).map((c) => c.type)).toEqual([
      `anomaly:bastion-${e.id % 2}`,
    ]);
    expect(hasEncounterFilm("bastion")).toBe(true);
    expect(
      existsSync("public/" + ENCOUNTER_FILM_FILES.bastion.split("?")[0]),
    ).toBe(true);
    // 図鑑の攻撃: 硬化→予備動作→赤予告（12発分の確定）→開放→照準弾の順。
    const phases = Array.from({ length: 90 }, (_, i) => {
      const { state } = bastionReportState("attack", i / 10);
      return state.aim ? (state.aim.committed ? "aimed" : "aim") : state.phase;
    }).filter((p, i, all) => p !== all[i - 1]);
    expect(phases).toEqual([
      "guard",
      "brace",
      "warn",
      "open",
      "guard",
      "aim",
      "aimed",
      "guard",
    ]);
    expect(bastionReportState("attack", 2.5).state.volley?.count).toBe(12);
    expect(bastionReportState("attack", 1.2).state.armor).toBeGreaterThan(75);
    expect(bastionReportState("idle", 3).state.phase).toBe("guard");
  });

  it("does not download the model until a BASTION is actually in the battle", async () => {
    const view = new BastionView("http://127.0.0.1:9/never-served.glb");
    const empty = createWorld("no-bastion", 1, 1);
    view.begin(empty, mapFor(empty).blocks);
    expect(view.loading).toBeUndefined();
    const { w } = setup();
    view.begin(w, mapFor(w).blocks);
    expect(view.loading).toBeInstanceOf(Promise);
    await view.loading; // 失敗しても例外にせず、簡易形状のまま描く
    expect(view.ready).toBe(false);
    expect(view.error).toBeTruthy();
    view.clear();
  });

  it("spikes extend the hit body only as far as their roots", () => {
    const { e } = setup();
    const soft = enemyBodies(e)[0].radius;
    e.bastion!.armor = 100;
    expect(enemyBodies(e)[0].radius).toBeCloseTo(soft + 2 * BASTION.spikePad, 9);
    e.bastion!.phase = "open";
    expect(enemyBodies(e)[0].radius).toBeCloseTo(soft, 9);
  });

  it("real rifle fire through step() hardens it; a sniper or a shotgun does not", () => {
    for (const kind of ["rifle", "sniper", "shotgun"] as const) {
      const { w, e } = setup(1, 10);
      e.hp = e.maxHp = 1e6;
      e.bastion!.readyAt = 1e9;
      e.bastion!.aimReadyAt = 1e9;
      const p = w.players[0];
      p.weapons = [
        { id: "a", kind, rarity: 0, power: 1, effect: "none" },
        { id: "b", kind, rarity: 0, power: 1, effect: "none" },
      ];
      p.ammo = [999, 999];
      for (let i = 0; i < 40; i++) {
        // 中心へ向けたまま撃ち続ける（敵は周回するので毎tick照準を更新）。
        const yaw = Math.atan2(e.x - p.x, -(e.z - p.z));
        const pitch = Math.atan2(
          e.y + BASTION.hover - ((p.y ?? 0) + 1.5),
          Math.hypot(e.x - p.x, e.z - p.z),
        );
        p.ammo = [999, 999];
        step(w, { p0: { ...neutral(), fire: true, yaw, pitch } }, DT);
      }
      expect(e.hp, kind).toBeLessThan(1e6);
      if (kind === "rifle") expect(e.bastion!.armor).toBeGreaterThanOrEqual(75);
      else expect(e.bastion!.armor).toBe(0);
    }
  });
});

describe("BASTION の連射耐性", () => {
  // 実際の step() で、指定の武器を撃ち（fire=false の間は止め）、BASTION への命中量を集める。
  function fire(
    kind: string,
    until: (w: World, e: Enemy) => boolean,
    shooting: (w: World) => boolean = () => true,
  ) {
    const { w, e } = setup(1, 12);
    e.bastion!.readyAt = 1e9; // 反撃・開放を除いて耐性だけを見る
    const p = w.players[0];
    const weapon = { id: "a", kind, rarity: 0, power: 1, effect: "none" };
    p.weapons = [weapon, { ...weapon, id: "b" }] as typeof p.weapons;
    p.ammo = [stats(p.weapons[0]).mag, stats(p.weapons[1]).mag];
    const hits: { time: number; amount: number }[] = [];
    let seen = w.eventSerial;
    for (let i = 0; i < 2000 && !until(w, e); i++) {
      p.hp = 1e9;
      const yaw = Math.atan2(e.x - p.x, -(e.z - p.z));
      const pitch = Math.atan2(
        e.y + BASTION.hover - ((p.y ?? 0) + 1.5),
        Math.hypot(e.x - p.x, e.z - p.z),
      );
      step(w, { p0: { ...neutral(), fire: shooting(w), yaw, pitch } }, DT);
      for (const ev of w.events)
        if (ev.id > seen && ev.type === "hit" && ev.enemyKind === "bastion")
          hits.push({ time: w.time, amount: ev.amount ?? 0 });
      seen = w.eventSerial;
    }
    return { w, e, p, hits };
  }
  function withStep<T>(value: number, run: () => T) {
    const config = BASTION.rapid as { step: number };
    const saved = config.step;
    config.step = value;
    try {
      return run();
    } finally {
      config.step = saved;
    }
  }

  it("1発目は100%、以降0.7倍ずつ下がり、10発目でARはほぼ1ダメージ", () => {
    expect(BASTION.rapid).toEqual({ step: 0.7, floor: 0.04 });
    expect([1, 2, 3, 10].map((n) => +bastionRapidFactor(n).toFixed(3))).toEqual(
      [1, 0.7, 0.49, 0.04],
    );
    expect(24 * bastionRapidFactor(10)).toBeLessThan(1.01);
    const { hits } = fire("rifle", (w) => w.players[0].ammo[0] === 0);
    const a = hits.map((h) => h.amount);
    expect(a[0]).toBeGreaterThanOrEqual(20);
    expect(a[1] / a[0]).toBeCloseTo(0.7, 1);
    for (let i = 1; i < 10; i++) expect(a[i]).toBeLessThanOrEqual(a[i - 1]);
    for (const amount of a.slice(9)) expect(amount).toBe(1);
  });

  it("標準のARの1マガジン（32発）を撃ち切っても倒れず、HPの半分も減らない", () => {
    const { e, p } = fire(
      "rifle",
      (w, e) => e.hp <= 0 || w.players[0].ammo[0] === 0,
    );
    expect(stats(p.weapons[0]).mag).toBe(32);
    expect(p.ammo[0]).toBe(0);
    expect(e.hp).toBeGreaterThan(0);
    expect(ENEMIES.bastion.hp - e.hp).toBeLessThan(ENEMIES.bastion.hp * 0.5);
  });

  it("撃ち止めて間が空くと次の1発は再び100%", () => {
    // 3発撃って0.5秒止め、また撃つ。
    let fired = 0;
    const { hits } = fire(
      "rifle",
      (w) => w.time >= 1.6,
      (w) => (fired++, w.time < 0.3 || w.time >= 0.8),
    );
    expect(fired).toBeGreaterThan(0);
    const first = hits[0].amount;
    const resumed = hits.find((h) => h.time >= 0.8)!;
    expect(hits.filter((h) => h.time < 0.8).at(-1)!.amount).toBeLessThan(first);
    expect(resumed.amount).toBe(first);
  });

  it("散弾・スナイパーは連続にならず毎回100%、散弾の全ペレットは1発として数える", () => {
    for (const kind of ["shotgun", "sniper"]) {
      const { e, hits } = fire(kind, (w) => w.time >= 3.5);
      expect(hits.length, kind).toBeGreaterThan(2);
      expect(e.bastion!.streak, kind).toBe(1);
      const byTick = new Map<number, number>();
      for (const h of hits)
        byTick.set(h.time, (byTick.get(h.time) ?? 0) + h.amount);
      const totals = [...byTick.values()];
      if (kind === "shotgun") {
        // 照準と操作を固定し、拡大後の判定に入る散弾の合計を発射ごとに照合する。
        expect(totals).toEqual([96, 104, 104, 52]);
      } else {
        expect(Math.min(...totals) / Math.max(...totals), kind).toBeGreaterThan(
          0.5,
        );
      }
    }
  });

  it("爆発（ロケット）とレーザーは連射耐性の有無で同じダメージ、ARだけが変わる", () => {
    const dealt = (kind: string, value: number) =>
      withStep(value, () => {
        const { e } = fire(kind, (w) => w.time >= 3);
        return e.maxHp - e.hp;
      });
    for (const kind of ["rocket", "laser"])
      expect(dealt(kind, 0.7), kind).toBeCloseTo(dealt(kind, 1), 6);
    expect(dealt("rifle", 0.7)).toBeLessThan(dealt("rifle", 1) * 0.5);
    const { w, e } = setup();
    expect(bastionShot(w, e, "laser")).toBe(1);
    expect(e.bastion!.shot).toBeUndefined();
  });
});
describe("BASTION の出現（生存戦）", () => {
  function survival(mode: FrontMode = "survival") {
    const run = createFrontRun({
      runId: "bastion-" + mode,
      seed: 4321,
      fusion: true,
      mode,
      players: [{ id: "p0" }],
    });
    const offer = run.upgrades.p0.offer!;
    chooseFrontUpgrade(
      run,
      "p0",
      {
        runId: run.world.run,
        offerId: offer.id,
        revision: offer.revision,
        requestId: "first",
        cardId: offer.defaultCardId,
      },
      0,
    );
    expect(run.phase).toBe("combat");
    return run;
  }
  const pending = (run: FrontRun) =>
    run.pendingSpawns.filter((p) => p.kinds.includes("bastion"));
  // 予告と通常の出現だけを見るため、時刻を直接進めて1tickずつ回す。
  function at(run: FrontRun, time: number) {
    run.world.time = time;
    run.world.players[0].hp = 1e6;
    stepFrontRun(run, {}, DT, time);
  }

  it("出現時刻から予告し、体力は通常敵の半減を受けず、序盤は同時1体", () => {
    const run = survival();
    at(run, BASTION.survival.from - 0.2);
    expect(pending(run)).toHaveLength(0);
    at(run, BASTION.survival.from);
    expect(pending(run)).toHaveLength(1);
    expect(run.bastionAt).toBeCloseTo(
      BASTION.survival.from + BASTION.survival.every,
    );
    at(run, pending(run)[0].at);
    const bastion = run.world.enemies.find((e) => e.kind === "bastion")!;
    expect(bastion?.bastion?.phase).toBe("guard");
    const crawler = run.world.enemies.find((e) => e.kind === "crawler")!;
    const ratio = (e: Enemy) => e.maxHp / (ENEMIES[e.kind].hp * e.size);
    expect(ratio(bastion)).toBeCloseTo(
      ratio(crawler) / FRONT_RUN_CONFIG.normalHpMultiplier,
    );
    // 生存中は間隔を過ぎても2体目を出さない。
    at(run, run.bastionAt! + 1);
    expect(pending(run)).toHaveLength(0);
    expect(run.world.enemies.filter((e) => e.kind === "bastion")).toHaveLength(
      1,
    );
    // 撃破後は次の時刻から再び予告する。
    hurtEnemy(run.world, bastion, bastion.hp + 1, "p0");
    at(run, run.world.time + DT);
    expect(
      run.world.enemies.some((e) => e.kind === "bastion" && e.hp > 0),
    ).toBe(false);
    at(run, run.world.time + DT);
    expect(pending(run)).toHaveLength(1);
  });

  it("同時数は3分で2体・7分で3体まで増え、予告の間隔を守り、同じ入口に重ねない", () => {
    expect(BASTION.survival).toMatchObject({
      from: 60,
      every: 30,
      moreAt: [180, 420],
    });
    expect([0, 179.9, 180, 419.9, 420, 3000].map(bastionSurvivalCap)).toEqual([
      1, 1, 2, 2, 3, 3,
    ]);
    const run = survival();
    const warned: number[] = [];
    const most = new Map<number, number>();
    for (let t = 1; t <= 600; t += 0.5) {
      // 他の敵の上限で止まらないよう片付ける（出現規則だけを調べる試験）。
      run.world.enemies = run.world.enemies.filter((e) => e.kind === "bastion");
      const before = pending(run).length;
      at(run, t);
      const live = run.world.enemies.filter(
        (e) => e.kind === "bastion" && e.hp > 0,
      );
      const queued = pending(run);
      if (queued.length > before) {
        warned.push(t);
        const point = queued.at(-1)!;
        for (const b of live)
          expect(
            Math.hypot(b.x - point.x, b.z - point.z),
          ).toBeGreaterThanOrEqual(8);
      }
      const total = live.length + queued.length;
      expect(total, `t=${t}`).toBeLessThanOrEqual(bastionSurvivalCap(t));
      const band = t < 180 ? 1 : t < 420 ? 2 : 3;
      most.set(band, Math.max(most.get(band) ?? 0, live.length));
    }
    expect(warned[0]).toBe(BASTION.survival.from);
    for (let i = 1; i < warned.length; i++)
      expect(warned[i] - warned[i - 1]).toBeGreaterThanOrEqual(
        BASTION.survival.every,
      );
    expect([...most.entries()].sort()).toEqual([
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
  });

  it("防衛・デイリーには出さない", () => {
    for (const mode of ["defense", "daily"] as const) {
      const run = survival(mode);
      at(run, 200);
      expect(pending(run), mode).toHaveLength(0);
      expect(run.bastionAt, mode).toBeUndefined();
    }
  });

  it("撃破の経験値は6", () => {
    const run = survival();
    at(run, BASTION.survival.from);
    at(run, pending(run)[0].at);
    const bastion = run.world.enemies.find((e) => e.kind === "bastion")!;
    const before = run.world.front!.orbs.reduce((sum, o) => sum + o.value, 0);
    hurtEnemy(run.world, bastion, bastion.hp + 1, "p0");
    const after = run.world.front!.orbs.reduce((sum, o) => sum + o.value, 0);
    expect(after - before).toBe(6);
  });
});

describe("BASTION の出現（攻略）", () => {
  const BASTION_STAGES = [5, 9, 13, 15, 21, 23, 24, 25];
  it("ST5から8作戦（計14体）に入り、第1波・高所・洞窟・増援・デイリー防衛には入らない", () => {
    const stages = STAGES.filter((s) => s.waves.some((w) => w.troops.bastion));
    expect(stages.map((s) => s.id)).toEqual(BASTION_STAGES);
    expect(
      stages
        .flatMap((s) => s.waves)
        .reduce((sum, w) => sum + (w.troops.bastion ?? 0), 0),
    ).toBe(14);
    // 未検証の高所マップ・洞窟（天井）には出さない。
    for (const stage of stages) {
      expect(stage.elevated, String(stage.id)).toBe(false);
      expect(MAPS[stage.map].biome, String(stage.id)).not.toBe("cave");
    }
    for (const stage of STAGES) {
      expect(stage.waves[0].troops.bastion ?? 0).toBe(0);
      const wave = stage.waves.find((w) => w.troops.bastion);
      if (!wave) continue;
      const order = Array.from({ length: troopCount(wave) }, (_, i) =>
        troopAt(wave, i),
      );
      // 波の序盤に出る（実機で確認しやすく、波の最後まで残らない）。
      expect(order.indexOf("bastion")).toBeLessThan(6);
    }
    expect(HARROW_BRANCH.waves.some((w) => w.troops.bastion)).toBe(false);
    for (const map of [...MAPS, ...ELEVATED_MAPS])
      expect(map.foundryAllowed ?? []).not.toContain("bastion");
  });

  it("ソロの実進行で予定の波に全数が壁に重ならず出現し、戦闘途中保存から同じ状態で再開できる", () => {
    for (const number of BASTION_STAGES)
      for (const seed of [11, 12, 13]) {
        const label = `ST${number} seed=${seed}`;
        const values = new Map<string, string>();
        const storage = {
          getItem: (k: string) => values.get(k) ?? null,
          setItem: (k: string, v: string) => void values.set(k, v),
          removeItem: (k: string) => void values.delete(k),
        };
        const progress = freshProgress("normal");
        const id = normalSaveId(number);
        const w = createWorld(
          "bastion-campaign-" + number,
          seed,
          campaignNumber(id),
        );
        initSolo(w, id, "normal", false, blankLevels());
        addPlayer(w, "solo", progress.inventory.slice(0, 2));
        start(w);
        const plan = stageFor(w);
        const waveIndex = plan.waves.findIndex((x) => x.troops.bastion);
        const expected = plan.waves[waveIndex].troops.bastion!;
        const seen = new Map<number, Enemy>();
        for (
          let i = 0;
          i < 6000 && seen.size < expected && w.phase === "battle";
          i++
        ) {
          w.players[0].hp = 1e6;
          step(w, { solo: neutral() });
          for (const e of w.enemies)
            if (e.kind === "bastion" && !seen.has(e.id)) {
              seen.set(e.id, e);
              // 出現した位置（足元の高さ・基本半径）で既存の壁と重ならない。
              expect(
                blocked(
                  e.x,
                  e.z,
                  ENEMIES.bastion.radius,
                  e.y,
                  mapFor(w).blocks,
                ),
                `${label} (${e.x.toFixed(1)}, ${e.z.toFixed(1)})`,
              ).toBe(false);
            }
          // 試験用に他の敵を片付けて波を進める（戦闘の勝敗を調べる試験ではない）。
          for (const e of w.enemies)
            if (e.kind !== "bastion" && e.hp > 0)
              hurtEnemy(w, e, e.hp + 1, "solo");
        }
        expect(seen.size, label).toBe(expected);
        expect(w.wave, label).toBe(waveIndex + 1);
        expect(mapFor(w).blocks).toBe(MAPS[plan.map].blocks);
        if (seed !== 11) continue;
        const bastion = [...seen.values()][0];
        expect(writeBattleCheckpoint(w, progress, storage), label).toBe(true);
        const resumed = readBattleCheckpoint(progress, storage)?.world;
        expect(resumed, label).toBeDefined();
        expect(
          resumed!.enemies.find((e) => e.id === bastion.id)?.bastion,
        ).toEqual(JSON.parse(JSON.stringify(bastion.bastion)));
      }
  });
});
