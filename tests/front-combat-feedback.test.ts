import { it, expect } from "vitest";
import * as T from "three";
import { CombatFeedback } from "../src/client/combat-feedback";
import { CombatEffects } from "../src/client/combat-effects";
import { Renderer } from "../src/client/render";
import { CombatStreak, streakTier } from "../src/client/combat-streak";
import {
  impactPulse,
  applyGroundedRecoil,
} from "../src/client/combat-reaction";
import { reportImpact } from "../src/client/enemy-report-motion";
import {
  createWorld,
  addPlayer,
  spawn,
  hurtEnemy,
  neutral,
  retireEvents,
  type Event,
} from "../src/shared/game";
import { STARTERS } from "../src/shared/defs";
import {
  createFrontRun,
  chooseFrontUpgrade,
  stepFrontRun,
} from "../src/shared/front-run";
import {
  createBuddyBattleState,
  equipBattleBuddy,
  activateBuddySkill,
  BUDDY_COMBAT,
  tickBuddyCombat,
} from "../src/shared/buddy-combat";

function live() {
  const w = createWorld("feedback", 71, 1);
  addPlayer(w, "me", STARTERS);
  addPlayer(w, "ally", STARTERS);
  w.phase = "battle";
  const hud = new CombatFeedback();
  hud.begin(w, "me", true);
  return { w, hud };
}

function projectedHits(rows: number[], reduced = false) {
  const camera = new T.PerspectiveCamera(60, 640 / 360, 0.1, 100);
  const view = Object.create(Renderer.prototype) as Renderer;
  const point = (y: number) =>
    new T.Vector3(0, 1 - y / 180, 0.98).unproject(camera);
  const floaters = rows.map((y) => ({
    ...point(y),
    el: { style: {} },
    life: 0.75,
    lift: 0,
    halfWidth: 15,
  }));
  Object.assign(view, {
    camera,
    viewportWidth: 640,
    viewportHeight: 360,
    floaters,
    damageProjection: new T.Vector3(),
    combat: { reduced },
  });
  view.drawDamage(0);
  return { view, point };
}

it.each([false, true])(
  "数字を押し上げた先でも照準と他の数字を避ける（軽減 %s）",
  (reduced) => {
    for (const rows of [
      [126, 122, 100],
      [224, 224, 224],
    ]) {
      const { view } = projectedHits(rows, reduced);
      const positions = view.floaters
        .map((f) => f.screenY)
        .sort((a, b) => a - b);
      for (const [i, y] of positions.entries()) {
        expect(Math.abs(y - 180)).toBeGreaterThanOrEqual(22);
        if (i) expect(y - positions[i - 1]).toBeGreaterThan(21.99);
      }
      expect(view.floaters.at(-1)!.screenY).toBeCloseTo(rows.at(-1)!);
    }
    const { view, point } = projectedHits([180], reduced);
    view.camera.position.y = view.floaters[0].y - point(220).y;
    view.drawDamage(0);
    expect(Math.abs(view.floaters[0].screenY - 180)).toBeGreaterThanOrEqual(22);
  },
);

it("実際の命中から撃破へ。味方・防御・継続ダメージでは白い命中表示が出ない", () => {
  const { w, hud } = live();
  const e = spawn(w, "crawler", 3, -9)!;
  const p = {
    type: "hit",
    x: 1,
    y: 2,
    z: 3,
    amount: 3,
    weapon: "rifle",
    id: 1,
    owner: "me",
  } as const;
  for (const other of [
    { ...p, owner: "ally" },
    { ...p, guard: 0.2 },
    { ...p, amount: 0 },
    { ...p, weapon: undefined },
  ]) {
    hud.observe(other, w);
    expect(hud.mark).toBe("");
  }
  hurtEnemy(w, e, 1, "me", 0, "rifle");
  hud.observe(w.events.at(-1)!, w);
  expect(hud.mark).toBe("hit");
  w.events.length = 0;
  hurtEnemy(w, e, e.hp + 1000, "me", 0, "rifle");
  for (const ev of w.events) hud.observe(ev, w);
  expect(hud.mark).toBe("kill");
  expect(hud.streak).toBe(1);
  w.time = 0.25;
  hud.begin(w, "me", true);
  expect(hud.mark).toBe("");
  expect(hud.streak).toBe(1);
  const fx = new CombatEffects(new T.Scene());
  for (const ev of w.events) fx.event(ev);
  expect(fx.items.some((x) => x.kind === "ring")).toBe(true);
  expect(fx.items.some((x) => x.kind === "pixel-billow")).toBe(false);
  fx.clear();
});

it("本人の連続撃破だけを集計し、中断・死亡・途中参加・次の出撃で誤表示しない", () => {
  const { w, hud } = live();
  const kill = { type: "kill", owner: "me", id: 0, x: 0, y: 0, z: 0 } as const;
  for (let id = 1; id <= 5; id++)
    hud.observe({ ...kill, id, owner: id % 2 ? "me" : "ally" }, w);
  expect(hud.streak).toBe(3);
  hud.begin(w, "me", false);
  expect(hud.streak).toBe(0);
  hud.begin(w, "me", true);
  expect(hud.streak).toBe(3);
  w.time += 2.26;
  hud.begin(w, "me", true);
  expect(hud.streak).toBe(0);
  hud.observe(kill, w);
  w.players[0].hp = 0;
  hud.begin(w, "me", true);
  w.players[0].hp = 10;
  hud.begin(w, "me", true);
  expect(hud.streak).toBe(0);
  w.run = "other";
  hud.begin(w, "me", true);
  hud.observe(kill, w);
  expect(hud.streak).toBe(0);
  hud.begin(w, "me", true);
  hud.observe(kill, w);
  expect(hud.streak).toBe(1);
  hud.begin(w, "ally", true);
  expect(hud.mark).toBe("");
});

it("同じ戦闘の復帰時だけ描画を再利用し、前の撃破や切断中の命中を表示し直さない", () => {
  const { w, hud } = live();
  const view = Object.create(Renderer.prototype) as Renderer;
  const me = new T.Group();
  me.userData.trooper = {};
  const others = new T.Group();
  const kill = { type: "kill", owner: "me", id: 1, x: 0, y: 0, z: 0 } as const;
  hud.observe(kill, w);
  expect(hud.mark).toBe("kill");
  const restored = {
    ...w,
    time: w.time + 3,
    events: [kill, { ...kill, id: 2 }],
  };
  const combat = new CombatEffects(new T.Scene());
  combat.localPlayer = "me";
  combat.event(kill);
  Object.assign(view, {
    run: w.run,
    lastEvent: 1,
    combat,
    effects: [{ life: 0.45 }],
    players: new Map([
      ["me", me],
      ["ally", others],
    ]),
    feedback: hud,
    floaters: [],
    framePacer: { reset() {} },
  });
  expect(view.resumeBattle(w, restored, "me")).toBe(false);
  others.userData.trooper = {};
  expect(view.resumeBattle(null, restored, "me")).toBe(false);
  expect(view.resumeBattle({ ...w, run: "old" }, restored, "me")).toBe(false);
  expect(view.resumeBattle({ ...w, stage: 2 }, restored, "me")).toBe(false);
  expect(view.resumeBattle(restored, w, "me")).toBe(false);
  expect(view.resumeBattle(w, restored, "missing")).toBe(false);
  expect(view.consumed(w.run)).toBe(1);
  expect(combat.items.some((e) => e.confirmation === "personal")).toBe(true);
  expect(hud.mark).toBe("kill");
  expect(view.resumeBattle(w, restored, "me")).toBe(true);
  expect(view.effects).toHaveLength(0);
  expect(combat.items).toHaveLength(0);
  expect(view.consumed(w.run)).toBe(2);
  expect(restored.events).toHaveLength(2);
  hud.begin(restored, "me", true);
  expect(hud.mark).toBe("");
  expect(hud.streak).toBe(0);
  hud.observe({ ...kill, id: 3 }, restored);
  expect(hud.streak).toBe(1);
  expect(hud.mark).toBe("kill");
});

it("3体目で三択に入っても再開後は3連続で、停止中の命中は再生しない", () => {
  const run = createFrontRun({
    seed: 9,
    runId: "choice",
    fusion: true,
    mode: "survival",
    survivalBuildVersion: 1,
    players: [{ id: "me" }],
  });
  const w = run.world,
    p = w.players[0],
    hud = new CombatFeedback();
  const choose = () => {
    const offer = run.upgrades.me.offer!;
    expect(offer.cardIds).toHaveLength(3);
    expect(
      chooseFrontUpgrade(run, p.id, {
        runId: w.run,
        offerId: offer.id,
        revision: offer.revision,
        requestId: "take-" + offer.id,
        cardId: offer.defaultCardId,
      }),
    ).toBe(true);
  };
  choose();
  run.nextSpawnAt = run.bastionAt = 100;
  hud.begin(w, p.id, true);
  w.time = 5;
  w.front!.xp = 6;
  for (let i = 0; i < 3; i++) {
    const enemy = spawn(w, "ant", p.x, p.z - 5, "crown", i)!;
    enemy.hp = 1;
    stepFrontRun(run, { me: { ...neutral(), fire: true } }, 0.05, w.time);
    hud.begin(w, p.id, run.phase === "combat", run.phase === "selection");
    for (const e of w.events) hud.observe(e, w);
    retireEvents(w, w.eventSerial);
    if (i < 2)
      for (let n = 0; n < 2; n++)
        stepFrontRun(run, { me: neutral() }, 0.05, w.time);
  }
  expect(p.kills).toBe(3);
  expect(run.phase).toBe("selection");
  expect(hud.streak).toBe(0);
  expect(hud.mark).toBe("");
  hud.begin(w, p.id, false, true);
  hud.observe({ type: "kill", owner: p.id, id: 1000, x: 0, y: 0, z: 0 }, w);
  choose();
  hud.begin(w, p.id, true);
  expect(hud.mark).toBe("");
  expect(hud.streak).toBe(3);
});

it("3/5/10/20/50体目の節目はまとめて届いても最高の1音だけ", () => {
  const chain = new CombatStreak();
  const result = [];
  for (let i = 1; i <= 60; i++)
    if (chain.advance(i * 0.15, 1)) result.push([i, streakTier(i)]);
  expect(result).toEqual([
    [3, 1],
    [5, 2],
    [10, 3],
    [20, 4],
    [50, 5],
  ]);
  expect(chain.advance(15, 11)).toBe(3);
  expect(chain.advance(15.1, 2)).toBe(0);
});

it.each(["ant", "spider", "spitter", "crawler"] as const)(
  "%s は被弾時のみ足元を保って反応し、図鑑と戦闘で同じ時間に収束",
  (kind) => {
    const { w } = live();
    const e = spawn(w, kind, 2, -9)!;
    Object.assign(e, {
      active: true,
      hp: 50,
      wind: 0,
      jump: 0,
      perch: 0,
      hurt: 0.15,
    });
    const before = structuredClone(e);
    expect(impactPulse(e, false)).toBeCloseTo(1);
    for (const dt of [0, 0.04, 0.08, 0.14, 0.16, 0.3]) {
      const sample = reportImpact(kind, 0.35 + dt, false);
      expect(sample.pulse).toBeCloseTo(
        impactPulse({ ...e, hurt: 0.15 - dt }, false),
        6,
      );
    }
    expect(impactPulse(e, true)).toBe(0);
    expect(reportImpact(kind, 0.38, true)).toEqual({ hurt: true, pulse: 0 });
    for (const state of [
      { wind: 1 },
      { jump: 1 },
      { perch: 1 },
      { hp: 0 },
      { active: false },
    ])
      expect(impactPulse({ ...e, ...state }, false)).toBe(0);
    const matrix = new T.Matrix4().makeRotationY(1.5).setPosition(4, 2, 3);
    const foot = new T.Vector3(-0.5, 0, 1);
    const expected = foot.clone().applyMatrix4(matrix);
    applyGroundedRecoil(matrix, 1);
    expect(foot.applyMatrix4(matrix)).toEqual(expected);
    expect(e).toEqual(before);
  },
);

it("大型の最終命中と撃破が一致したときだけ追加の衝撃波を出す", () => {
  const fx = new CombatEffects(new T.Scene());
  const hit: Event = {
    id: 1,
    type: "hit",
    enemyKind: "harrow",
    x: 0,
    y: 3,
    z: 2,
    owner: "me",
    amount: 10,
  };
  const kill: Event = { id: 2, type: "kill", x: 0, y: 3, z: 2, owner: "me" };
  fx.event(hit);
  fx.event(kill);
  expect(fx.items.some((x) => x.kind === "pixel-billow")).toBe(true);
  fx.clear();
  for (const wrong of [
    { ...kill, id: 4 },
    { ...kill, owner: "ally" },
    { ...kill, z: 1 },
  ]) {
    fx.event(hit);
    fx.event(wrong);
    expect(fx.items.some((x) => x.kind === "pixel-billow")).toBe(false);
    fx.clear();
  }
  fx.reduced = true;
  fx.event(hit);
  fx.event(kill);
  expect(
    fx.items.some((x) => x.kind === "ring" || x.kind === "pixel-billow"),
  ).toBe(false);
  fx.clear();
});

it("画質低下時も自分の撃破を同時に3つまで残し、消滅・作戦切替で枠を返す", () => {
  const fx = new CombatEffects(new T.Scene());
  fx.detail = 0.65;
  fx.localPlayer = "me";
  const kill = { type: "kill", x: 0, y: 1, z: 0, owner: "me" } as const;
  fx.event({ ...kill, id: 1, owner: "ally" });
  fx.event({ ...kill, id: 2, owner: undefined });
  expect(fx.items).toHaveLength(0);
  for (let id = 3; id <= 7; id++) {
    fx.event({ ...kill, id });
    fx.update(0.01);
  }
  expect(fx.items).toHaveLength(3);
  fx.update(0.3);
  expect(fx.items).toHaveLength(0);
  for (let id = 8; id <= 10; id++) fx.event({ ...kill, id });
  expect(fx.items).toHaveLength(3);
  fx.clear();
  fx.event({ ...kill, id: 11 });
  expect(fx.items).toHaveLength(1);
  fx.reduced = true;
  fx.event({ ...kill, id: 12 });
  expect(fx.items).toHaveLength(1);
  fx.clear();
});

it("画質が下がった瞬間に本人の新しい輪3つを残し、大型撃破と床表示を保つ", () => {
  const fx = new CombatEffects(new T.Scene());
  fx.localPlayer = "me";
  const floor = fx.add("ring", -1, 0, 0, 2, 1, 0xffdd88)!;
  const at = { x: 11, y: 1, z: 0, owner: "ally" };
  fx.event({ id: 1, type: "hit", ...at, enemyKind: "boss", amount: 50 });
  fx.event({ id: 2, type: "kill", ...at });
  for (let i = 0; i < 10; i++)
    fx.event({
      id: i + 3,
      type: "kill",
      x: i,
      y: 1,
      z: 0,
      owner: i % 2 ? "me" : "ally",
    });
  fx.detail = 0.65;
  fx.budget = 120;
  const rings = () =>
    fx.items.filter((e) => e.kind === "ring").map((e) => e.mesh.position.x);
  expect(rings()).toEqual([-1, 11, 5, 7, 9]);
  fx.update(0.3);
  for (let i = 0; i < 4; i++)
    fx.event({ id: i + 20, type: "kill", x: i, y: 1, z: 0, owner: "me" });
  expect(rings()).toEqual([-1, 11, 0, 1, 2]);
  expect(floor.mesh.parent).toBeTruthy();
  fx.clear();
});

it("連鎖が集中してから画質が下がっても経路を途切れさせず射撃枠を空ける", () => {
  const scene = new T.Scene(),
    fx = new CombatEffects(scene);
  for (let i = 0; i < 34; i++)
    fx.event({
      type: "burst",
      id: i,
      frontEffect: "chain-lightning",
      x: i * 10,
      y: 0,
      z: 0,
      tx: i * 10 + 4,
      ty: 0,
      tz: 0,
    });
  fx.detail = 0.65;
  fx.budget = 120;
  const arcs = fx.items.filter((e) => e.kind === "arc");
  expect(arcs.length).toBeGreaterThan(0);
  const routes = new Map<number, number>();
  for (const a of arcs) {
    const start = Math.floor(a.mesh.position.x / 10);
    routes.set(start, (routes.get(start) ?? 0) + 1);
  }
  expect([...routes.values()].every((n) => n === 4)).toBe(true);
  for (let i = 0; i < 24; i++)
    expect(fx.add("bullet", 0, 0, 0, 1, 0.2, 0xffffff)).toBeDefined();
  expect(scene.children.length).toBeLessThanOrEqual(120);
  fx.update(1);
  expect(scene.children).toHaveLength(0);
  fx.clear();
});

it("画質が下がった瞬間に古い爆発の粒子を整理し、射撃枠と撃破表示を保つ", () => {
  const scene = new T.Scene();
  const fx = new CombatEffects(scene);
  fx.localPlayer = "me";
  fx.event({ id: 1, type: "kill", x: 1, y: 1, z: 0, owner: "me" });
  const confirmation = fx.items[0].mesh;
  for (let id = 2; id <= 4; id++)
    fx.event({
      id,
      type: "burst",
      frontEffect: "blast",
      x: id,
      y: 1,
      z: 0,
      radius: 3,
    });
  expect(fx.items.length).toBeGreaterThan(120);
  fx.detail = 0.65;
  fx.budget = 120;
  expect(fx.items.length).toBeLessThanOrEqual(96);
  expect(confirmation.parent).toBe(scene);
  for (let i = 0; i < 24; i++)
    expect(fx.add("bullet", 1, 1, 1, 1, 1, 0xffffff)).toBeDefined();
  expect(fx.items.length).toBeLessThanOrEqual(120);
  expect(scene.children.length).toBe(fx.items.length);
  fx.update(2);
  expect(scene.children).toHaveLength(0);
  fx.clear();
});

it("火炎・氷結・電撃は本人の段階で大きくなり、低負荷時と演出軽減時も実際の連鎖経路を保つ", () => {
  const fx = new CombatEffects(new T.Scene());
  const run = createFrontRun({
    seed: 1,
    runId: "stages",
    fusion: true,
    mode: "survival",
    survivalBuildVersion: 1,
    players: [{ id: "me" }, { id: "ally" }],
  });
  const sizes: number[][] = [];
  for (const level of [1, 2, 3]) {
    const levels = run.world.front!.players.me.levels;
    levels["fire-rounds"] =
      levels["frost-rounds"] =
      levels["chain-lightning"] =
        level;
    const effect = {
      id: 1,
      type: "burst" as const,
      x: 0,
      y: 1,
      z: 0,
      tx: 5,
      ty: 1,
      tz: 0,
      owner: "me",
    };
    for (const frontEffect of ["burn", "freeze", "chain-lightning"] as const)
      fx.event(
        { ...effect, frontEffect },
        undefined,
        undefined,
        undefined,
        levels,
      );
    sizes.push(
      ["pixel-fire", "ring", "arc"].map(
        (kind) => fx.items.find((item) => item.kind === kind)!.size,
      ),
    );
    const arcs = fx.items.filter((item) => item.kind === "arc");
    expect(arcs).toHaveLength(4);
    expect(
      arcs[0].mesh.position.clone().addScaledVector(arcs[0].velocity, -0.5).x,
    ).toBeCloseTo(0);
    expect(
      arcs
        .at(-1)!
        .mesh.position.clone()
        .addScaledVector(arcs.at(-1)!.velocity, 0.5).x,
    ).toBeCloseTo(5);
    expect(arcs.some((a) => Math.abs(a.velocity.y) > 0.25)).toBe(true);
    fx.update(1);
    expect(fx.items).toHaveLength(0);
  }
  for (let i = 0; i < 3; i++) expect(sizes[2][i]).toBeGreaterThan(sizes[1][i]);
  for (let i = 0; i < 3; i++) expect(sizes[1][i]).toBeGreaterThan(sizes[0][i]);
  fx.detail = 0.6;
  fx.reduced = true;
  fx.budget = 120;
  for (let i = 0; i < 100; i++)
    fx.event({
      id: i,
      type: "burst",
      frontEffect: "chain-lightning",
      x: 0,
      y: 0,
      z: 0,
      tx: 2,
      ty: 0,
      tz: 0,
    });
  expect(fx.items.length).toBeLessThanOrEqual(96);
  expect(
    fx.items
      .filter((e) => e.kind === "arc")
      .every((e) => e.arcPeak === undefined),
  ).toBe(true);
  fx.event({ id: 101, type: "shot", x: 1, y: 2, z: 3, tx: 0, ty: 0, tz: -9 });
  expect(fx.items.some((item) => item.kind === "bullet")).toBe(true);
  fx.clear();
});

it("撃破の破片を再利用しても増援の床予告は正しい向きと大きさを保つ", () => {
  const fx = new CombatEffects(new T.Scene());
  const camera = new T.PerspectiveCamera();
  fx.event({ id: 1, type: "kill", x: 0, y: 0, z: 0, owner: "me" });
  const mesh = fx.items[0].mesh;
  const fragments = mesh.geometry;
  fx.update(0.3, camera);
  const warning = fx.add("ring", 0, 0, 0, 2, 1, 0xffffff)!;
  fx.update(0.4, camera);
  expect(warning.mesh).toBe(mesh);
  expect(mesh.geometry).not.toBe(fragments);
  expect(mesh.rotation.x).toBeCloseTo(-Math.PI / 2);
  expect(mesh.scale.x).toBe(2);
  fx.clear();
});

it.each([
  ["tatara", "タタラ　範囲攻撃"],
  ["yosuga", "ヨスガ　自己回復"],
  ["oriha", "オリハ　身体強化"],
  ["tobari", "トバリ　防御支援"],
  ["hitomi", "ヒトミ　大目玉の閃光"],
  ["shizuku", "シズク　足元凍結"],
  ["tsugiho", "ツギホ　巨大叩き潰し"],
] as const)("%s は実際の技が成立して初めて本人に技名を表示", (id, expected) => {
  const { w, hud } = live();
  const state = createBuddyBattleState(w);
  w.buddies = state;
  const p = w.players[0];
  p.hp = 20;
  equipBattleBuddy(state, p, id);
  state.entries.me.chargeCycleStartedAt =
    w.time - BUDDY_COMBAT.stageSeconds * 3;
  expect(activateBuddySkill(w, state, "me")).toBe(true);
  expect(hud.support).toBe("");
  for (let i = 0; i < 40 && !hud.support; i++) {
    w.time += 0.05;
    tickBuddyCombat(w, state, {}, 0.05);
    hud.begin(w, "me", true);
    for (const ev of w.events.splice(0)) hud.observe(ev, w);
  }
  expect(hud.support).toBe(expected);
  w.time += 1.3;
  hud.begin(w, "me", true);
  expect(hud.support).toBe("");
});
