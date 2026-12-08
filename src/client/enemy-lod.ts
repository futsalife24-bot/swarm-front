import * as T from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { ENEMY_LOD_DATA } from "./enemy-lod-data";
import {
  ENEMY_MOTION_FILES,
  type EnemyMotionName,
} from "./enemy-motion-assets";

/**
 * 遠距離で低ポリ側へ切り替える距離（カメラからの m、通常画角換算）。
 * 対象と距離は実測と見た目比較で決めた（scripts/measure-render-load.mjs）。
 * 載っていない種族は常に元のモデルで描く。
 */
export const ENEMY_LOD_DISTANCE: Partial<Record<EnemyMotionName, number>> = {
  pleat: 45,
  leaper: 45,
  hound: 45,
  harrow: 50,
};
/** 近づく時は少し手前まで低ポリを保ち、境目での往復切り替えを防ぐ。 */
export const ENEMY_LOD_RETURN = 0.88;
/**
 * 近距離の個体もいる時、遠距離がこの数未満なら低ポリ側を使わない。
 * 遠距離組は部位ごとに draw call が増えるため、数体では三角形の削減より
 * 増えた描画命令の負担が上回った（通常戦闘 12 体の実測）。
 */
export const ENEMY_LOD_MIN_FAR = 4;

/**
 * 元の頂点を共有する遠距離用インデックスを返す（メッシュ順に、無ければ null）。
 * GLB が生成時と違う場合や復号に失敗した場合は null を返し、元のモデルだけで描く。
 */
export async function enemyLodIndices(
  name: EnemyMotionName,
  geometries: readonly T.BufferGeometry[],
): Promise<(T.BufferAttribute | null)[] | null> {
  const data = ENEMY_LOD_DATA[name];
  if (!data || ENEMY_LOD_DISTANCE[name] === undefined) return null;
  if (data.file !== ENEMY_MOTION_FILES[name]) return null;
  await MeshoptDecoder.ready;
  const used = new Set<number>();
  const result = geometries.map((geometry) => {
    const position = geometry.getAttribute("position");
    const index = geometry.index;
    if (!position || !index) return null;
    let sum = 0;
    for (let i = 0; i < position.count; i++)
      sum += position.getX(i) + position.getY(i) + position.getZ(i);
    const match = data.meshes.findIndex(
      (m, i) =>
        !used.has(i) &&
        m.vertices === position.count &&
        m.indices === index.count &&
        Math.abs(m.sum - sum) < 0.02,
    );
    if (match < 0) return null;
    used.add(match);
    const level = data.meshes[match].levels[0];
    const bytes = Uint8Array.from(atob(level.data), (c) => c.charCodeAt(0));
    const target = new Uint8Array(level.count * level.size);
    MeshoptDecoder.decodeGltfBuffer(
      target,
      level.count,
      level.size,
      bytes,
      "TRIANGLES",
      "NONE",
    );
    const indices =
      level.size === 2
        ? new Uint16Array(target.buffer)
        : new Uint32Array(target.buffer);
    for (let i = 0; i < indices.length; i++)
      if (indices[i] >= position.count) return null;
    return new T.BufferAttribute(indices, 1);
  });
  return result.some(Boolean) ? result : null;
}

/** HARROW のように材質ごとに結合する場合、結合後の頂点番号へずらして連結する。 */
export function mergeLodIndices(
  geometries: readonly T.BufferGeometry[],
  lods: readonly (T.BufferAttribute | null)[],
): T.BufferAttribute {
  const parts = geometries.map((g, i) => lods[i] ?? g.index!);
  const total = parts.reduce((n, p) => n + p.count, 0);
  const vertices = geometries.reduce(
    (n, g) => n + g.getAttribute("position").count,
    0,
  );
  const out =
    vertices > 65535 ? new Uint32Array(total) : new Uint16Array(total);
  let offset = 0,
    base = 0;
  geometries.forEach((g, i) => {
    const p = parts[i];
    for (let k = 0; k < p.count; k++) out[offset + k] = p.getX(k) + base;
    offset += p.count;
    base += g.getAttribute("position").count;
  });
  return new T.BufferAttribute(out, 1);
}

/** 画角を絞ると遠くの敵も大きく映るため、画面上の大きさで距離を換算する。 */
export function lodDistanceScale(fov: number, baseFov: number) {
  return (
    Math.tan(T.MathUtils.degToRad(fov) / 2) /
    Math.tan(T.MathUtils.degToRad(baseFov) / 2)
  );
}
