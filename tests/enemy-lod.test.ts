import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import {
  ENEMY_LOD_DISTANCE,
  ENEMY_LOD_MIN_FAR,
  ENEMY_LOD_RETURN,
  enemyLodIndices,
  lodDistanceScale,
} from "../src/client/enemy-lod";
import { ENEMY_LOD_DATA } from "../src/client/enemy-lod-data";
import {
  ENEMY_MOTION_FILES,
  type EnemyMotionName,
} from "../src/client/enemy-motion-assets";
import {
  HoundMotionBatch,
  type HoundMotionAsset,
} from "../src/client/hound-motion";
import * as enemyMotion from "../src/client/hound-motion";
import { StructureMotion } from "../src/client/structure-motion";

const TARGETS = Object.keys(ENEMY_LOD_DISTANCE) as EnemyMotionName[];
const file = (name: EnemyMotionName) =>
  "public/" + ENEMY_MOTION_FILES[name].split("?")[0];
async function skinnedMeshes(name: EnemyMotionName) {
  const bytes = readFileSync(file(name));
  // 骨・頂点・インデックスは本物を読み、ブラウザが要る画像の復号だけ差し替える。
  const loader = new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .register(() => ({
      name: "EXT_texture_webp",
      loadTexture: () => Promise.resolve(new T.Texture()),
    }));
  const gltf = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  const meshes: T.SkinnedMesh[] = [];
  gltf.scene.traverse((o) => {
    if (o instanceof T.SkinnedMesh) meshes.push(o);
  });
  return { gltf, meshes };
}

describe("遠距離用インデックスの生成物", () => {
  it("対象の種族だけにあり、現在の GLB から作られている", () => {
    expect(Object.keys(ENEMY_LOD_DATA).sort()).toEqual([...TARGETS].sort());
    for (const name of TARGETS) {
      const data = ENEMY_LOD_DATA[name]!;
      expect(data.file).toBe(ENEMY_MOTION_FILES[name]);
      // GLB を差し替えたら node scripts/build-enemy-lod.mjs で作り直す。
      expect(
        createHash("sha256").update(readFileSync(file(name))).digest("hex"),
      ).toBe(data.sha256);
    }
  });

  for (const name of TARGETS)
    it(`${name}: 全部位が照合でき、元の頂点だけを指す少ない三角形になる`, async () => {
      const { meshes } = await skinnedMeshes(name);
      const lod = await enemyLodIndices(
        name,
        meshes.map((m) => m.geometry),
      );
      expect(lod).not.toBeNull();
      let full = 0,
        reduced = 0;
      meshes.forEach((mesh, i) => {
        const index = lod![i];
        expect(index).not.toBeNull();
        const vertices = mesh.geometry.getAttribute("position").count;
        expect(index!.count % 3).toBe(0);
        for (let k = 0; k < index!.count; k++)
          expect(index!.getX(k)).toBeLessThan(vertices);
        full += mesh.geometry.index!.count;
        reduced += index!.count;
      });
      expect(reduced / full).toBeLessThan(0.5);
      expect(reduced).toBeGreaterThan(0);
    });

  it("GLB の版が違えば使わない（元のモデルだけで描く）", async () => {
    const { meshes } = await skinnedMeshes("hound");
    const geometry = meshes[0].geometry.clone();
    geometry.getAttribute("position").setX(0, 99);
    const lod = await enemyLodIndices("hound", [geometry]);
    expect(lod).toBeNull();
    expect(await enemyLodIndices("prism", [meshes[0].geometry])).toBeNull();
  });

  it("HARROW は対象外（作り直し中のため、どの距離でも元のモデル）", async () => {
    expect([...TARGETS].sort()).toEqual(["hound", "leaper", "pleat"]);
    expect(ENEMY_LOD_DISTANCE.harrow).toBeUndefined();
    expect(ENEMY_LOD_DATA.harrow).toBeUndefined();
    const { meshes } = await skinnedMeshes("harrow");
    expect(
      await enemyLodIndices(
        "harrow",
        meshes.map((m) => m.geometry),
      ),
    ).toBeNull();
  });

  it("画角を絞ると同じ距離でも遠い扱いを近くへ寄せる", () => {
    expect(lodDistanceScale(60, 60)).toBeCloseTo(1);
    expect(lodDistanceScale(20, 60)).toBeLessThan(0.4);
  });
});

describe("近/遠の振り分け", () => {
  let asset: HoundMotionAsset;
  beforeAll(async () => {
    const { gltf, meshes } = await skinnedMeshes("hound");
    const skeleton = meshes[0].skeleton;
    gltf.scene.updateMatrixWorld(true);
    asset = {
      model: gltf.scene,
      clips: gltf.animations,
      meshes,
      lod: (await enemyLodIndices(
        "hound",
        meshes.map((m) => m.geometry),
      ))!,
      bones: skeleton.bones.length,
      ranges: {
        Idle: { start: 0, steps: 10, duration: 1 },
        Locomotion: { start: 11, steps: 10, duration: 1 },
        Lunge: { start: 22, steps: 10, duration: 1 },
      } as HoundMotionAsset["ranges"],
      atlas: new T.DataTexture(
        new Float32Array(skeleton.bones.length * 16 * 33),
        skeleton.bones.length * 4,
        33,
        T.RGBAFormat,
        T.FloatType,
      ),
    };
  });
  const at = (x: number) => new T.Matrix4().makeTranslation(x, 0, 0);
  const position = (mesh: T.InstancedMesh, slot: number) =>
    new T.Vector3().setFromMatrixPosition(
      new T.Matrix4().fromArray(mesh.instanceMatrix.array, slot * 16),
    ).x;

  it("遠距離の個体は低ポリ組の詰めた枠へ、姿勢と位置ごと移る", () => {
    const batch = new HoundMotionBatch(asset, 4);
    expect(batch.farParts).toHaveLength(batch.parts.length);
    batch.farParts.forEach((far, i) => {
      // 頂点・スキンは元と共有し、インデックスだけが少ない。
      expect(far.geometry.getAttribute("position")).toBe(
        batch.parts[i].geometry.getAttribute("position"),
      );
      expect(far.geometry.getAttribute("skinWeight")).toBe(
        batch.parts[i].geometry.getAttribute("skinWeight"),
      );
      expect(far.material).toBe(batch.parts[i].material);
    });
    batch.route([false, true, false, true]);
    for (let slot = 0; slot < 4; slot++) {
      batch.setPose(slot, slot % 2 ? "Locomotion" : "Idle", 0.5);
      batch.setTransform(slot, at(slot + 1));
    }
    batch.finish(4);
    expect(batch.detailCounts()).toEqual({ near: 2, far: 2 });
    expect(batch.parts.map((p) => p.count)).toEqual(batch.parts.map(() => 2));
    // 近: 論理枠 0,2 → 0,1 / 遠: 論理枠 1,3 → 0,1。
    expect(position(batch.parts[0], 0)).toBeCloseTo(1);
    expect(position(batch.parts[0], 1)).toBeCloseTo(3);
    expect(position(batch.farParts[0], 0)).toBeCloseTo(2);
    expect(position(batch.farParts[0], 1)).toBeCloseTo(4);
    const farPose = batch.farParts[0].geometry.getAttribute(
      "houndPoseB",
    ) as T.InstancedBufferAttribute;
    expect(farPose.getX(0)).toBeGreaterThanOrEqual(11);
    expect(batch.poseB.getX(0)).toBeLessThan(11);
    // 振り分けのないフレームは従来どおり全個体を元のモデルで描く。
    for (let slot = 0; slot < 3; slot++) batch.setTransform(slot, at(slot));
    batch.finish(3);
    expect(batch.detailCounts()).toEqual({ near: 3, far: 0 });
    expect(batch.farParts.every((p) => !p.visible)).toBe(true);
    batch.dispose();
  });

  it("初遭遇の接写では止めた画面のまま 1 体だけ元のモデルへ移し、他の個体は動かさない", () => {
    const batch = new HoundMotionBatch(asset, 5);
    batch.route([true, false, true, true, false]);
    for (let slot = 0; slot < 5; slot++) {
      batch.setPose(slot, "Locomotion", slot / 10);
      batch.setTransform(slot, at(slot + 1));
    }
    batch.finish(5);
    const matrix = new T.Matrix4();
    // 遠距離組の論理枠 2（物理枠 1）を移す。最後の遠距離個体（論理枠 3）が空きへ詰まる。
    expect(
      new T.Vector3().setFromMatrixPosition(batch.matrixAt(2, matrix)).x,
    ).toBeCloseTo(3);
    const pose = batch.slotAttributes(2);
    const before = pose.attributes.map((a) =>
      Array.from(a.array.slice(pose.at * a.itemSize, (pose.at + 1) * a.itemSize)),
    );
    batch.ensureNear(2);
    expect(batch.detailCounts()).toEqual({ near: 3, far: 2 });
    for (const [slot, x] of [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
    ])
      expect(
        new T.Vector3().setFromMatrixPosition(batch.matrixAt(slot, matrix)).x,
      ).toBeCloseTo(x);
    const after = batch.slotAttributes(2);
    expect(after.attributes[0]).toBe(batch.poseA);
    expect(
      after.attributes.map((a) =>
        Array.from(
          a.array.slice(after.at * a.itemSize, (after.at + 1) * a.itemSize),
        ),
      ),
    ).toEqual(before);
    // 既に元のモデルなら何もしない。
    batch.ensureNear(1);
    expect(batch.detailCounts()).toEqual({ near: 3, far: 2 });
    batch.ensureAllNear();
    expect(batch.detailCounts()).toEqual({ near: 5, far: 0 });
    for (let slot = 0; slot < 5; slot++)
      expect(
        new T.Vector3().setFromMatrixPosition(batch.matrixAt(slot, matrix)).x,
      ).toBeCloseTo(slot + 1);
    batch.dispose();
  });

  it("途中出現までモデルを読み込まず、読込中は簡易形状を描く", async () => {
    const load = vi
      .spyOn(enemyMotion, "loadEnemyMotion")
      .mockResolvedValue(asset);
    const motion = new StructureMotion(new T.Scene(), 1, "ant");
    const source = new T.InstancedMesh(
      new T.BoxGeometry(),
      new T.MeshBasicMaterial(),
      1,
    );
    const inputs = [
      { id: 1, slot: 0, moving: false, wind: 0, cool: 0, distance: 0 },
    ];
    try {
      motion.sync(source, [], 0);
      expect(load).not.toHaveBeenCalled();
      motion.sync(source, inputs, 0);
      expect(source.visible).toBe(true);
      const pending = motion.load();
      expect(motion.load()).toBe(pending);
      expect(load).toHaveBeenCalledExactlyOnceWith("hound");
      await pending;
      motion.sync(source, inputs, 0);
      expect(source.visible).toBe(false);
    } finally {
      load.mockRestore();
      motion.batch?.dispose();
      source.geometry.dispose();
      source.material.dispose();
    }
  });

  it("距離・往復防止・少数時の抑止・無効化をカメラ位置から判定する", () => {
    const motion = new StructureMotion(new T.Scene(), 8, "ant");
    motion.batch = new HoundMotionBatch(asset, 8);
    const source = new T.InstancedMesh(
      new T.BoxGeometry(),
      new T.MeshBasicMaterial(),
      8,
    );
    const viewer = new T.Vector3();
    motion.setLodViewer(viewer);
    const d = ENEMY_LOD_DISTANCE.hound!;
    const run = (xs: number[]) => {
      source.count = xs.length;
      xs.forEach((x, slot) => source.setMatrixAt(slot, at(x)));
      motion.sync(
        source,
        xs.map((_, slot) => ({
          id: slot + 1,
          slot,
          moving: false,
          wind: 0,
          cool: 0,
          distance: 0,
        })),
        1 / 60,
      );
      return motion.detailCounts();
    };
    expect(run([5, d + 5, d + 6, d + 7, d + 8])).toEqual({ near: 1, far: 4 });
    // 境目の少し手前まで戻っても遠距離のまま、それより近づくと戻る。
    expect(run([5, d * ENEMY_LOD_RETURN + 1, d + 6, d + 7, d + 8])).toEqual({
      near: 1,
      far: 4,
    });
    // 遠距離が 3 体（ENEMY_LOD_MIN_FAR 未満）で近距離もいるので、全員を元のモデルで描く。
    expect(ENEMY_LOD_MIN_FAR).toBe(4);
    expect(run([5, d * ENEMY_LOD_RETURN - 1, d + 6, d + 7, d + 8])).toEqual({
      near: 5,
      far: 0,
    });
    // 全員が遠ければ数に関係なく低ポリ。
    expect(run([d + 10, d + 20])).toEqual({ near: 0, far: 2 });
    // 画角を絞ると同じ距離でも元のモデル。
    motion.setLodViewer(viewer, lodDistanceScale(20, 60));
    expect(run([d + 10, d + 20])).toEqual({ near: 2, far: 0 });
    motion.setLodViewer(viewer);
    motion.lodEnabled = false;
    expect(run([d + 10, d + 20])).toEqual({ near: 2, far: 0 });
    motion.batch.dispose();
  });
});
