import * as T from "three";
import { dropGeometry } from "./drop-design";

/** 宝箱を大きく見せるための一様倍率。補給箱の実測高さ0.81が約1.05になる。 */
export const FRONT_CHEST_SCALE = 1.3;
/** 補給箱ジオメトリの底面は原点から-0.345。底面を地面へ合わせる補正量。 */
export const FRONT_CHEST_GROUND_OFFSET = 0.345 * FRONT_CHEST_SCALE;

/** ボス宝箱を、戦場ドロップと同じ補給箱モデルで描く。見た目だけを扱う。 */
export class FrontChestVisuals {
  private marker = new T.Object3D();
  readonly supply = new T.InstancedMesh(
    dropGeometry(false),
    new T.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: 0x243d43,
      emissiveIntensity: 0.45,
      roughness: 0.65,
      metalness: 0.25,
    }),
    128,
  );
  constructor(scene: T.Scene) {
    this.supply.count = 0;
    this.supply.frustumCulled = false;
    scene.add(this.supply);
  }
  update(chests: readonly { x: number; y: number; z: number }[]) {
    const count = Math.min(chests.length, 128);
    for (let i = 0; i < count; i++) {
      const chest = chests[i];
      this.marker.position.set(
        chest.x,
        chest.y + FRONT_CHEST_GROUND_OFFSET,
        chest.z,
      );
      this.marker.scale.setScalar(FRONT_CHEST_SCALE);
      this.marker.updateMatrix();
      this.supply.setMatrixAt(i, this.marker.matrix);
    }
    this.supply.count = count;
    this.supply.instanceMatrix.needsUpdate = true;
  }
}
