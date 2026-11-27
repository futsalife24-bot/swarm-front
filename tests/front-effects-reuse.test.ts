import { expect, it } from "vitest";
import * as T from "three";
import { CombatEffects } from "../src/client/combat-effects";

it("連鎖の光線は端点間に留まり、短い寿命の後に描画資源を再利用する", () => {
  const scene = new T.Scene(),
    fx = new CombatEffects(scene);
  const event = {
    id: 1,
    type: "burst" as const,
    frontEffect: "chain-lightning" as const,
    x: 0,
    y: 2,
    z: 0,
    tx: 4,
    ty: 2,
    tz: 1,
  };
  fx.event(event);
  const arcs = fx.items.filter((item) => item.kind === "arc");
  expect(arcs).toHaveLength(4);
  const transforms = arcs.map((item) => ({
    position: item.mesh.position.clone(),
    scale: item.mesh.scale.clone(),
    rotation: item.mesh.quaternion.clone(),
  }));
  fx.update(0.05, new T.PerspectiveCamera());
  arcs.forEach((item, i) => {
    expect(item.mesh.position.equals(transforms[i].position)).toBe(true);
    expect(item.mesh.scale.equals(transforms[i].scale)).toBe(true);
    expect(item.mesh.quaternion.equals(transforms[i].rotation)).toBe(true);
  });
  fx.update(0.3);
  expect(scene.children).toHaveLength(0);
  fx.event(event);
  expect(
    fx.items
      .filter((item) => item.kind === "arc")
      .every((item) => arcs.some((old) => old.mesh === item.mesh)),
  ).toBe(true);
  fx.clear();
});

it("途中で寿命が切れた演出だけを除き、残りの順序・移動・再利用を守る", () => {
  const scene = new T.Scene();
  const fx = new CombatEffects(scene);
  fx.add("spark", 0, 0, 0, 1, 1, 0xffffff, new T.Vector3(1, 0, 0));
  fx.add("spark", 1, 0, 0, 1, 0.1, 0xffffff);
  fx.add("spark", 2, 0, 0, 1, 1, 0xffffff);
  const list = fx.items,
    [first, expired, last] = list;
  fx.update(0.2);
  expect(fx.items).toBe(list);
  expect(fx.items).toEqual([first, last]);
  expect(first.mesh.position.x).toBeCloseTo(0.2);
  expect(scene.children).not.toContain(expired.mesh);
  fx.add("spark", 3, 0, 0, 1, 1, 0xffffff);
  expect(fx.items[2].mesh).toBe(expired.mesh);
  fx.update(2);
  expect(fx.items).toHaveLength(0);
  expect(scene.children).toHaveLength(0);
  fx.clear();
});

it("属性を切り替えてから無属性に戻しても弾頭・色・銃口テクスチャが混ざらない", () => {
  const fx = new CombatEffects(new T.Scene());
  const shot = {
    id: 1,
    type: "shot" as const,
    weapon: "rifle" as const,
    x: 0,
    y: 1.5,
    z: 0,
    tx: 0,
    ty: 1.5,
    tz: -6,
  };
  fx.event(shot);
  const [bullet, muzzle] = fx.items;
  const bulletMesh = bullet.mesh,
    muzzleMesh = muzzle.mesh;
  const slug = bulletMesh.geometry,
    cloud = muzzleMesh.geometry;
  const map = muzzleMesh.material.map;
  fx.update(0.1);
  const geometries = new Set();
  for (const [element, hex] of [
    ["fire", 0xff7a1a],
    ["ice", 0x7fe9ff],
    ["lightning", 0xc99bff],
  ] as const) {
    fx.event({ ...shot, frontShotVisual: [{ element, level: 1 }] });
    expect(fx.items[0].mesh).toBe(bulletMesh);
    expect(fx.items[1].mesh).toBe(muzzleMesh);
    const colors = bulletMesh.geometry.getAttribute("color");
    expect(new T.Color().fromBufferAttribute(colors, 0).getHex()).toBe(hex);
    expect(bulletMesh.material.vertexColors).toBe(true);
    expect(muzzleMesh.material.map).toBeNull();
    geometries.add(bulletMesh.geometry);
    fx.update(0.1);
    fx.update(0.3);
  }
  expect(geometries.size).toBe(3);
  fx.event(shot);
  expect(bulletMesh.geometry).toBe(slug);
  expect(bulletMesh.material.color.getHex()).toBe(0xffdc83);
  expect(bulletMesh.material.vertexColors).toBe(false);
  expect(muzzleMesh.geometry).toBe(cloud);
  expect(muzzleMesh.material.map).toBe(map);
  fx.clear();
});

it("三属性のトレイルを上限内に混ぜ、直接・壁着弾は主属性だけを出す", () => {
  const fx = new CombatEffects(new T.Scene());
  const visual = [
    { element: "ice" as const, level: 3 },
    { element: "fire" as const, level: 2 },
    { element: "lightning" as const, level: 1 },
  ];
  const shot = {
    id: 1,
    type: "shot" as const,
    x: 0,
    y: 1,
    z: 0,
    tx: 0,
    ty: 1,
    tz: -6,
    frontShotVisual: visual,
  };
  fx.event(shot);
  fx.update(0.05);
  expect(
    fx.items.filter((v) => v.kind === "element-particle").map((v) => v.element),
  ).toEqual(["lightning", "fire", "lightning", "fire"]);
  expect(
    fx.items.find((v) => v.element === "fire")!.size /
      fx.items.find((v) => v.element === "lightning")!.size,
  ).toBeCloseTo(1.3);
  fx.clear();
  for (const e of [
    { ...shot, frontWallImpact: true as const },
    { ...shot, type: "hit" as const, amount: 24 },
  ]) {
    fx.event(e);
    const particles = fx.items.filter((v) => v.kind === "element-particle");
    expect(particles).toHaveLength(4);
    expect(particles.every((v) => v.element === "ice")).toBe(true);
    expect(fx.items.some((v) => v.kind === "ring")).toBe(false);
    fx.clear();
  }
});

it("装飾で逼迫したときは遠い粒子から近い粒子と射撃に枠を譲る", () => {
  const fx = new CombatEffects(new T.Scene());
  fx.budget = 26;
  fx.add("element-particle", 100, 0, 0, 1, 1, 0xffffff);
  fx.add("element-particle", 50, 0, 0, 1, 1, 0xffffff);
  fx.add("element-particle", 1, 0, 0, 1, 1, 0xffffff);
  expect(fx.items.map((v) => v.mesh.position.x)).toEqual([50, 1]);
  for (let i = 0; i < 24; i++) fx.add("bullet", 0, 0, 0, 1, 1, 0xffffff);
  fx.add("muzzle", 0, 0, 0, 1, 1, 0xffffff);
  expect(
    fx.items
      .filter((v) => v.kind === "element-particle")
      .map((v) => v.mesh.position.x),
  ).toEqual([1]);
  expect(fx.items.at(-1)?.kind).toBe("muzzle");
  fx.clear();
});

it.each([1, 2, 3])(
  "単属性Lv%iのトレイルは段階ごとの個数・幅と約0.3秒の寿命を使う",
  (level) => {
    const fx = new CombatEffects(new T.Scene());
    fx.event({
      id: 1,
      type: "shot",
      x: 0,
      y: 1,
      z: 0,
      tx: 0,
      ty: 1,
      tz: -12,
      frontShotVisual: [{ element: "fire", level }],
    });
    fx.update(0.09);
    const particles = fx.items.filter((v) => v.kind === "element-particle");
    expect(particles).toHaveLength(level + 1);
    expect(
      particles.every((v) => v.element === "fire" && v.duration === 0.3),
    ).toBe(true);
    expect(particles[0].size).toBeCloseTo(0.18 * (1 + (level - 1) * 0.3));
    fx.clear();
  },
);
