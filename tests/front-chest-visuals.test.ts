import { describe, expect, it } from "vitest";
import * as T from "three";
import {
  FrontChestVisuals,
  FRONT_CHEST_GROUND_OFFSET,
  FRONT_CHEST_SCALE,
} from "../src/client/front-chest-visuals";
import { dropGeometry } from "../src/client/drop-design";

describe("宝箱の補給箱モデル表示", () => {
  it("補給箱ジオメトリ1つのInstancedMeshで容量128を持つ", () => {
    const scene = new T.Scene();
    const visuals = new FrontChestVisuals(scene);
    expect(scene.children).toEqual([visuals.supply]);
    expect(visuals.supply).toBeInstanceOf(T.InstancedMesh);
    expect(visuals.supply.instanceMatrix.count).toBe(128);
    expect(visuals.supply.count).toBe(0);
    // ジオメトリは弾薬型の補給箱そのもので、頂点色を持つ。
    const expected = dropGeometry(false);
    expected.computeBoundingBox();
    visuals.supply.geometry.computeBoundingBox();
    expect(visuals.supply.geometry.attributes.color).toBeTruthy();
    expect(visuals.supply.geometry.boundingBox).toEqual(expected.boundingBox);
  });

  it("マテリアルは戦場ドロップと同じパラメータ", () => {
    const visuals = new FrontChestVisuals(new T.Scene());
    const material = visuals.supply.material as T.MeshStandardMaterial;
    expect(material.vertexColors).toBe(true);
    expect(material.emissive.getHex()).toBe(0x243d43);
    expect(material.emissiveIntensity).toBe(0.45);
    expect(material.roughness).toBe(0.65);
    expect(material.metalness).toBe(0.25);
  });

  it("底面がchest.yに接し、一様倍率で拡大される", () => {
    const visuals = new FrontChestVisuals(new T.Scene());
    visuals.update([{ x: 2, y: 0.5, z: -3 }]);
    expect(visuals.supply.count).toBe(1);
    const matrix = new T.Matrix4();
    visuals.supply.getMatrixAt(0, matrix);
    const position = new T.Vector3();
    const quaternion = new T.Quaternion();
    const scale = new T.Vector3();
    matrix.decompose(position, quaternion, scale);
    expect(position.x).toBeCloseTo(2);
    expect(position.z).toBeCloseTo(-3);
    expect(position.y).toBeCloseTo(0.5 + FRONT_CHEST_GROUND_OFFSET);
    expect(scale.x).toBeCloseTo(FRONT_CHEST_SCALE);
    expect(scale.y).toBeCloseTo(FRONT_CHEST_SCALE);
    expect(scale.z).toBeCloseTo(FRONT_CHEST_SCALE);
    // 拡大後の底面 = 位置y + ジオメトリ最小y × 倍率 = 地面ちょうど。
    const geometry = visuals.supply.geometry;
    geometry.computeBoundingBox();
    const bottom = position.y + geometry.boundingBox!.min.y * FRONT_CHEST_SCALE;
    expect(bottom).toBeCloseTo(0.5);
    const height =
      (geometry.boundingBox!.max.y - geometry.boundingBox!.min.y) *
      FRONT_CHEST_SCALE;
    expect(height).toBeCloseTo(1.053);
  });

  it("128個で打ち切り、空配列で消える", () => {
    const visuals = new FrontChestVisuals(new T.Scene());
    visuals.update(
      Array.from({ length: 200 }, (_, i) => ({ x: i, y: 0, z: 0 })),
    );
    expect(visuals.supply.count).toBe(128);
    visuals.update([]);
    expect(visuals.supply.count).toBe(0);
  });
});
