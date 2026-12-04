import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { buddySkillNumbers } from "../shared/buddy-combat";
import { ENEMIES } from "../shared/defs";
import { enemySize } from "../shared/enemy-size";
import { eye, type World } from "../shared/game";
import { mapFor } from "../shared/stages";
import { supportHeight } from "../shared/terrain";
import type { BuddyVisuals } from "./buddy-visuals";

function painted(geometry: T.BufferGeometry, hex: number) {
  const mesh = geometry.index ? geometry.toNonIndexed() : geometry;
  const color = new T.Color(hex);
  const rgb = new Float32Array(mesh.attributes.position.count * 3);
  for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
  return mesh.setAttribute("color", new T.BufferAttribute(rgb, 3));
}

function eyelid(width: number, height: number, depth: number) {
  const shape = new T.Shape().moveTo(-width, 0);
  shape.quadraticCurveTo(0, height, width, 0);
  shape.quadraticCurveTo(0, -height, -width, 0);
  return new T.ShapeGeometry(shape, 12).translate(0, 0, depth);
}

// 明暗の縁と縦長の瞳で、敵の色にかかわらず弱点露出と読める印にする。
const eyeMark = mergeGeometries([
  painted(eyelid(1, 1.06, 0), 0x27133d),
  painted(eyelid(0.86, 0.78, 0.008), 0xf5d9ff),
  painted(eyelid(0.68, 0.59, 0.016), 0x9d42dc),
  painted(
    new T.CircleGeometry(0.27, 12).scale(0.64, 1, 1).translate(0, 0, 0.024),
    0x36124e,
  ),
  painted(
    new T.CircleGeometry(0.12, 8).translate(-0.04, 0.07, 0.032),
    0xfff4ff,
  ),
]);

// 外周、氷の欠片、内周を同じメッシュへまとめる。空白部分は描画しない。
const iceSeal = mergeGeometries(
  Array.from({ length: 6 }, (_, i) => {
    const angle = (i / 6) * Math.PI * 2;
    const shard = new T.Shape()
      .moveTo(0.86, 0)
      .lineTo(0.66, 0.105)
      .lineTo(0.36, 0)
      .lineTo(0.66, -0.105)
      .lineTo(0.86, 0);
    return [
      painted(new T.RingGeometry(0.9, 1, 6, 1, angle + 0.055, 0.94), 0x126a96),
      painted(
        new T.RingGeometry(0.925, 0.97, 6, 1, angle + 0.055, 0.94).translate(
          0,
          0,
          0.003,
        ),
        0x99f5ff,
      ),
      painted(new T.ShapeGeometry(shard).rotateZ(angle), 0x60cce8),
    ];
  }).flat(),
).rotateX(-Math.PI / 2);

function makeBatch(geometry: T.BufferGeometry, capacity: number) {
  const mesh = new T.InstancedMesh(
    geometry,
    new T.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
      side: T.DoubleSide,
    }),
    capacity,
  );
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
}

/** バディの発動時刻と敵の有効期限を描画する。状態や時刻は書き換えない。 */
export class BuddySkillEffects {
  private eyes = makeBatch(eyeMark, 16);
  private ice = makeBatch(iceSeal, 16);
  private transform = new T.Object3D();
  private direction = new T.Vector3();

  constructor(private scene: T.Scene) {
    scene.add(this.eyes, this.ice);
  }

  private place(batch: "eyes" | "ice") {
    let mesh = this[batch];
    if (mesh.count === mesh.instanceMatrix.count) {
      const larger = makeBatch(mesh.geometry, mesh.count * 2);
      (larger.instanceMatrix.array as Float32Array).set(
        mesh.instanceMatrix.array,
      );
      larger.count = mesh.count;
      mesh.removeFromParent();
      mesh.dispose();
      mesh.material.dispose();
      this.scene.add(larger);
      mesh = this[batch] = larger;
    }
    this.transform.updateMatrix();
    mesh.setMatrixAt(mesh.count++, this.transform.matrix);
  }

  update(
    world: World | null,
    buddies: BuddyVisuals | undefined,
    positions: ReadonlyMap<string, T.Vector3>,
    camera: T.Camera,
  ) {
    this.eyes.count = this.ice.count = 0;
    if (!world || world.phase !== "battle" || !world.buddies) return;
    const blocks = mapFor(world).blocks;
    const marker = this.transform;
    if (!world.tutorialStage)
      for (const enemy of world.enemies) {
        if (enemy.hp <= 0) continue;
        const weak = (enemy.weakUntil ?? 0) - world.time;
        const slow = (enemy.slowUntil ?? 0) - world.time;
        if (weak <= 0 && slow <= 0) continue;
        const drawn = positions.get(String(enemy.id)) ?? enemy;
        const size = enemySize(enemy);
        if (weak > 0) {
          marker.position.set(
            drawn.x,
            drawn.y + (eye(enemy) - enemy.y) + 0.58 * size + 0.38,
            drawn.z,
          );
          marker.quaternion.copy(camera.quaternion);
          marker.scale.setScalar(
            T.MathUtils.clamp(0.37 + size * 0.08, 0.45, 0.72) *
              T.MathUtils.smoothstep(weak, 0, 0.22),
          );
          this.place("eyes");
        }
        if (slow > 0) {
          const feet = supportHeight(drawn.x, drawn.z, blocks, drawn.y + 0.03);
          marker.position.set(drawn.x, feet + 0.08, drawn.z);
          marker.rotation.set(0, 0, 0);
          const footprint = T.MathUtils.clamp(
            ENEMIES[enemy.kind].radius * size * 0.68,
            0.85,
            2.25,
          );
          marker.scale.setScalar(
            footprint * T.MathUtils.smoothstep(slow, 0, 0.32),
          );
          this.place("ice");
        }
      }
    for (const [owner, buddy] of Object.entries(world.buddies.entries)) {
      if (buddy.buddyId !== "hitomi" && buddy.buddyId !== "shizuku") continue;
      const start = buddy.skillStartedAt ?? -1,
        impact = buddy.skillImpactAt ?? -1;
      if (!buddy.visible || start < 0 || impact <= start || world.time < start)
        continue;
      const age = world.time - impact;
      const windup = T.MathUtils.smoothstep(world.time, start, impact);
      const origin = buddy.skillOrigin ?? buddy;
      if (buddy.buddyId === "hitomi" && age < 0.45) {
        const root = buddies?.entries.get(owner)?.root;
        if (!root?.visible) continue;
        marker.position.copy(root.position);
        marker.position.y += 0.91;
        marker.position.addScaledVector(
          this.direction
            .subVectors(camera.position, marker.position)
            .normalize(),
          0.55,
        );
        marker.quaternion.copy(camera.quaternion);
        const flash = 1 - T.MathUtils.smoothstep(age, 0.06, 0.45);
        const spread = (0.22 + 0.76 * windup) * flash;
        marker.scale.set(spread, spread * (0.22 + 0.78 * windup), spread);
        this.place("eyes");
      }
      if (buddy.buddyId === "shizuku" && age < 0.73) {
        const radius = buddySkillNumbers(
          "shizuku",
          buddy.skillStage ?? 1,
        ).radius;
        marker.position.set(origin.x, origin.y + 0.085, origin.z);
        marker.rotation.set(0, 0, 0);
        const spread = T.MathUtils.lerp(
          0.34 + windup * 0.33,
          radius,
          T.MathUtils.smoothstep(age, 0, 0.17),
        );
        const fade = 1 - T.MathUtils.smoothstep(age, 0.33, 0.73);
        // 寿命末尾は輪の半径を保ち、床へ沈めて消す。
        marker.position.y -= (1 - fade) * 0.14;
        marker.scale.setScalar(spread);
        this.place("ice");
      }
    }
    for (const mesh of [this.eyes, this.ice])
      if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.eyes.count = this.ice.count = 0;
  }
}
