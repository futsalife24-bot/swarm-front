import { expect, it } from "vitest";
import * as T from "three";
import { EnemyOcclusion } from "../src/client/enemy-occlusion";
import {
  interpolatedBossWalking,
  syncDynamicInstances,
  soldier,
  poseSoldier,
} from "../src/client/render";
import { ENEMIES, EVADE_DURATION } from "../src/shared/defs";
import type { Player } from "../src/shared/game";
import { CombatEffects } from "../src/client/combat-effects";
import { EnemySpawnEffects } from "../src/client/enemy-spawn-effects";
import { createWorld, start, spawn } from "../src/shared/game";
import { HARROW_MOVE_SPEED } from "../src/shared/harrow-motion";
import { FrontEnemyMotion } from "../src/client/front-enemy-motion";

it("遮蔽の奥行きは横ずれや倍率に影響されず、壁で縮んだ距離に追従する", () => {
  const fade = new EnemyOcclusion();
  const camera = new T.PerspectiveCamera(65);
  const player = { x: 0, z: 0 };
  expect(fade.distance.value).toBe(0);
  camera.position.set(0.8, 1.5, 5);
  fade.update(camera, player);
  expect(fade.distance.value).toBe(5);
  camera.fov = 35;
  camera.position.set(1, 1.5, 0);
  camera.rotation.y = Math.PI / 2;
  fade.update(camera, player);
  expect(fade.distance.value).toBeCloseTo(1);
});

it("共有材質に遮蔽を重複適用せず既存の描画処理を維持する", () => {
  const fade = new EnemyOcclusion();
  const m = new T.MeshStandardMaterial();
  let calls = 0;
  m.onBeforeCompile = () => {
    calls++;
  };
  const group = new T.Group();
  group.add(new T.Mesh(undefined, m), new T.Mesh(undefined, [m]));
  fade.attach(group);
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<
    typeof m.onBeforeCompile
  >[0];
  m.onBeforeCompile(shader, {} as T.WebGLRenderer);
  expect(calls).toBe(1);
  expect(shader.uniforms.playerDepth).toBe(fade.distance);
  expect(
    shader.fragmentShader.match(/uniform float playerDepth/g),
  ).toHaveLength(1);
});

it.each(["harrow", "boss"] as const)(
  "%sは前線の補間中も30・60・120コマで歩き、停止と再出発を区別する",
  (kind) => {
    for (const fps of [30, 60, 120]) {
      const world = createWorld("boss-walk", 1);
      const enemy = spawn(world, kind, 0, 0)!;
      const motion = new FrontEnemyMotion();
      const dt = 1 / fps;
      let last = 0;
      for (let frame = 0; frame <= fps * 3; frame++) {
        const time = frame * dt;
        if (frame % (fps / 10) === 0) {
          world.time = time;
          enemy.z =
            ENEMIES[kind].speed * (Math.min(1, time) + Math.max(0, time - 2));
          motion.receive(world, time * 1000);
        }
        motion.beginFrame(time * 1000);
        const z = motion.sample(enemy).z;
        const moving = interpolatedBossWalking(kind, Math.abs(z - last), dt);
        if (time > 0.3 && time < 1) expect(moving).toBe(true);
        if (time > 1.3 && time < 2) expect(moving).toBe(false);
        if (time > 2.3) expect(moving).toBe(true);
        last = z;
      }
    }
  },
);

it("HARROWは微小な位置ぶれと時間が進まない描画では踏み出さない", () => {
  for (const dt of [0.001, 1 / 60, 0.1]) {
    expect(interpolatedBossWalking("harrow", 0.00005, dt)).toBe(false);
    expect(interpolatedBossWalking("harrow", HARROW_MOVE_SPEED * dt, dt)).toBe(
      true,
    );
  }
  expect(interpolatedBossWalking("harrow", 0.1, 0)).toBe(false);
});

it.each(["crawler", "hornet"] as const)(
  "%sの出現素材を非表示で準備し、演出の終了後も再利用できる",
  (kind) => {
    const scene = new T.Scene();
    const effects = new EnemySpawnEffects(scene);
    const prepared = [...scene.children];
    expect(prepared.every((object) => !object.visible)).toBe(true);
    const materials: T.MeshBasicMaterial[] = [];
    for (const root of prepared)
      root.traverse((object) => {
        if (object instanceof T.Mesh) materials.push(object.material);
      });
    expect(materials.some((material) => material.map !== null)).toBe(true);
    let preparedDisposed = 0;
    for (const material of materials)
      material.addEventListener("dispose", () => preparedDisposed++);
    const world = createWorld("arrival-preparation", 11, 1);
    start(world);
    world.enemies = [];
    spawn(world, kind, 0, 0);
    const snapshot = JSON.stringify(world);
    effects.update(world, 0.05, true, new T.PerspectiveCamera());
    expect(JSON.stringify(world)).toBe(snapshot);
    expect(effects.items.size).toBe(1);
    const effect = [...effects.items.values()][0];
    expect(materials).not.toContain(effect.dust.material);
    expect(materials.some((m) => m.map === effect.dust.material.map)).toBe(
      true,
    );
    let activeDisposed = 0;
    effect.dust.material.addEventListener("dispose", () => activeDisposed++);
    effects.clear();
    expect(activeDisposed).toBe(1);
    expect(preparedDisposed).toBe(0);
    expect(effects.items.size).toBe(0);
    expect(scene.children).toEqual(prepared);
  },
);

it("uses a short moving bullet, bounds the blast ring and releases finished effects", () => {
  const scene = new T.Scene();
  const fx = new CombatEffects(scene);
  fx.event({
    id: 1,
    type: "shot",
    weapon: "rifle",
    x: 0,
    y: 1.5,
    z: 0,
    tx: 0,
    ty: 1.5,
    tz: -30,
  });
  const bullet = fx.items.find((e) => e.kind === "bullet")!;
  bullet.mesh.geometry.computeBoundingBox();
  expect(
    bullet.mesh.geometry.boundingBox!.getSize(new T.Vector3()).y,
  ).toBeLessThan(1);
  fx.update(0.05);
  // The current tracer travels at 120 m/s; this is visual motion, not hit timing.
  expect(bullet.mesh.position.z).toBeCloseTo(-6);
  fx.event({ id: 2, type: "burst", x: 0, y: 0, z: 0, radius: 3.5 });
  fx.update(0.25);
  expect(fx.items.find((e) => e.kind === "ring")!.mesh.scale.x).toBe(3.5);
  fx.update(2);
  expect(fx.items).toHaveLength(0);
  expect(scene.children).toHaveLength(0);
});

it("命中impactとタタラ着地煙は選択した強さでだけ生成値が変わる", () => {
  const fx = new CombatEffects(new T.Scene());
  const hit = { id: 1, type: "hit" as const, x: 0, y: 0, z: 0, amount: 1 };
  fx.event(hit);
  expect(fx.items.find((item) => item.kind === "impact")?.size).toBe(0.9);
  fx.clear();
  fx.hitFlash = "strong";
  fx.event(hit);
  expect(fx.items.find((item) => item.kind === "impact")?.size).toBeCloseTo(
    1.35,
  );
  fx.clear();
  const landing = {
    id: 2,
    type: "burst" as const,
    x: 0,
    y: 0,
    z: 0,
    buddyEffect: "fire" as const,
  };
  fx.event(landing, undefined, undefined, { kind: "tatara" });
  expect(fx.items.filter((item) => item.kind === "pixel-smoke")).toHaveLength(
    5,
  );
  fx.clear();
  fx.landingDust = "subtle";
  fx.event(landing, undefined, undefined, { kind: "tatara" });
  expect(fx.items.filter((item) => item.kind === "pixel-smoke")).toHaveLength(
    3,
  );
  fx.clear();
});

it("reuses expired visual effects and releases pooled materials when clearing", () => {
  const scene = new T.Scene(),
    fx = new CombatEffects(scene);
  fx.add("smoke", 0, 0, 0, 1, 0.1, 0x123456);
  const material = fx.items[0].mesh.material;
  let disposed = 0;
  material.addEventListener("dispose", () => disposed++);
  fx.update(1);
  expect(disposed).toBe(0);
  expect(scene.children).toHaveLength(0);
  fx.add("smoke", 2, 3, 4, 2, 1, 0xabcdef);
  expect(fx.items[0].mesh.material).toBe(material);
  expect(material.opacity).toBe(1);
  expect(material.color.getHex()).toBe(0xabcdef);
  fx.update(2);
  fx.clear();
  expect(disposed).toBe(1);
});

it("rolls along displacement and restores the pose after evade or down", () => {
  const model = soldier(0xcaa25f);
  const p = { x: 0, z: 0, hp: 160, evade: 0 } as Player;
  poseSoldier(model, p, 0, 0, "run");
  p.x = 0.8;
  p.evade = EVADE_DURATION;
  poseSoldier(model, p, 0, 0, "run");
  p.evade = EVADE_DURATION * 0.75;
  poseSoldier(model, p, 0, 0, "run");
  model.updateMatrixWorld(true);
  const up = new T.Vector3(0, 1, 0).transformDirection(
    model.userData.pivot.matrixWorld,
  );
  expect(up.x).toBeCloseTo(1);
  // Turning the camera during a roll does not change its world rotation axis.
  poseSoldier(model, p, Math.PI / 2, 0, "run");
  model.updateMatrixWorld(true);
  expect(
    new T.Vector3(0, 1, 0).transformDirection(model.userData.pivot.matrixWorld)
      .x,
  ).toBeCloseTo(1);
  p.hp = 0;
  poseSoldier(model, p, 0, 0, "run");
  expect(
    model.userData.pivot.quaternion.angleTo(new T.Quaternion()),
  ).toBeCloseTo(0);
  expect(model.userData.legs[0].rotation.x).toBeCloseTo(0);
  p.hp = 160;
  p.evade = 0;
  poseSoldier(model, p, 0, 0, "run");
  expect(model.rotation.x).toBe(0);
  expect(model.userData.gun.position.z).toBe(-0.6);
});

it("keeps a stationary roll finite and resets direction for a new mission", () => {
  const model = soldier(0xcaa25f);
  const p = { x: 0, z: 0, hp: 160, evade: EVADE_DURATION } as Player;
  poseSoldier(model, p, 0, 0, "first");
  p.evade /= 2;
  poseSoldier(model, p, 0, 0, "first");
  expect(model.userData.pivot.quaternion.x).toBeCloseTo(-1);
  p.x = 100;
  p.evade = EVADE_DURATION;
  poseSoldier(model, p, Math.PI / 2, 0, "second");
  expect(model.userData.axis.z).toBeCloseTo(-1);
});

it("animates between snapshots and freezes when simulation is paused", () => {
  const model = soldier(0xcaa25f);
  const p = { x: 0, z: 0, hp: 160, evade: EVADE_DURATION } as Player;
  poseSoldier(model, p, 0, 0, "run");
  poseSoldier(model, p, 0, 0, "run", 0.016);
  const pose = model.userData.pivot.quaternion.clone();
  expect(pose.angleTo(new T.Quaternion())).toBeGreaterThan(0);
  poseSoldier(model, p, 0, 0, "run", 0);
  expect(model.userData.pivot.quaternion.angleTo(pose)).toBeCloseTo(0);
});

it("refreshes a moved dynamic instance bound used by frustum culling", () => {
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshBasicMaterial(),
    1,
  );
  mesh.count = 0;
  mesh.computeBoundingSphere();
  expect(mesh.boundingSphere?.isEmpty()).toBe(true);

  mesh.setMatrixAt(0, new T.Matrix4().makeTranslation(40, 0, 0));
  mesh.count = 1;
  syncDynamicInstances(mesh);

  expect(mesh.boundingSphere?.containsPoint(new T.Vector3(40, 0, 0))).toBe(
    true,
  );
  const camera = new T.PerspectiveCamera(65, 1, 0.1, 100);
  camera.lookAt(40, 0, 0);
  camera.updateMatrixWorld();
  const frustum = new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ),
  );
  expect(frustum.intersectsObject(mesh)).toBe(true);
});
