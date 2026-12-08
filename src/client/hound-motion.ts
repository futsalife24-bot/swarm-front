import * as T from "three";
import { enemyGltfLoader } from "./enemy-gltf-loader";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { leaperReportClip } from "./leaper-report-clip";
import { enemyIdleClip } from "./enemy-idle-clip";
import { enemyWindupClip } from "./enemy-windup-clip";
import { polishHarrowFlight } from "./harrow-motion-polish";
import { trsPalette, TRS_PALETTE_GLSL } from "./motion-trs";
import { enemyLodIndices, mergeLodIndices } from "./enemy-lod";
import {
  ENEMY_MOTION_FILES,
  type EnemyMotionName,
} from "./enemy-motion-assets";

export type HoundClip =
  | "Idle"
  | "Locomotion"
  | "Lunge"
  | "Leap"
  | "Barrage"
  | "Slam"
  | "PollenShot"
  | "Threat"
  | "Dash"
  | "Snipe"
  | "AirThreat"
  | "BombPass"
  | "Spin"
  | "Takeoff"
  | "TakeoffB"
  | "TakeoffC"
  | "TakeoffD"
  | "Flight"
  | "Glide"
  | "Dive"
  | "Land"
  | "StaggerFall";
type ClipRange = { start: number; steps: number; duration: number };
export type HoundMotionAsset = {
  model: T.Group;
  clips: T.AnimationClip[];
  atlas: T.DataTexture;
  trsAtlas?: T.DataTexture;
  trsParents?: number[];
  trsInverseBind?: T.Matrix4[];
  trsPrefix?: T.Matrix4;
  ranges: Record<HoundClip, ClipRange>;
  meshes: T.SkinnedMesh[];
  /** 遠距離用の低ポリ側インデックス（meshes と同じ順、頂点は共有）。 */
  lod?: (T.BufferAttribute | null)[];
  bones: number;
  proceduralRest?: {
    names: string[];
    world: T.Matrix4[];
    inverseBind: T.Matrix4[];
    prefix: T.Matrix4;
    bind: T.Matrix4;
  };
};
const cached = new Map<string, Promise<HoundMotionAsset>>();

/** Standard GLB is portable. Only the game adapter bakes its 20-bone clips into a GPU palette. */
export function loadHoundMotion(): Promise<HoundMotionAsset> {
  return loadEnemyMotion("hound");
}
export function loadEnemyMotion(
  name: EnemyMotionName,
  report = false,
): Promise<HoundMotionAsset> {
  const key = name + (report ? "_report" : "");
  if (cached.has(key)) return cached.get(key)!;
  const request = enemyGltfLoader()
    .loadAsync(
      // The service worker caches by URL. Version HARROW's path with its asset.
      `${import.meta.env.BASE_URL}${ENEMY_MOTION_FILES[name]}`,
    )
    .then(async ({ scene: model, animations: clips }) => {
      // HARROW's authored forward is -X; production models face local -Z.
      if (name === "harrow") model.rotation.y = -Math.PI / 2;
      model.updateMatrixWorld(true);
      const meshes: T.SkinnedMesh[] = [];
      model.traverse((o) => {
        if (o instanceof T.SkinnedMesh) meshes.push(o);
      });
      const clipNames: HoundClip[] =
        name === "harrow"
          ? [
              "Idle",
              "Locomotion",
              "Lunge",
              "Threat",
              "AirThreat",
              "Spin",
              "Takeoff",
              "Flight",
              "Glide",
              "Dive",
              "StaggerFall",
              "Land",
              "Dash",
              "Snipe",
              "BombPass",
              "TakeoffB",
              "TakeoffC",
              "TakeoffD",
            ]
          : name === "calyx"
            ? ["Idle", "Locomotion", "Slam", "PollenShot"]
            : name === "leaper"
              ? ["Idle", "Locomotion", "Lunge", "Leap"]
              : name === "foundry_zero"
                ? ["Idle", "Locomotion", "Lunge", "Leap", "Barrage"]
                : ["Idle", "Locomotion", "Lunge"];
      const attack = clips.find((c) => c.name === "Attack");
      if (attack) attack.name = "Lunge";
      if (
        meshes.length !==
          (name === "harrow"
            ? 22
            : name === "foundry_zero" || name === "calyx"
              ? 5
              : 4) ||
        !clipNames.every((n) => clips.some((c) => c.name === n))
      )
        throw new Error("Invalid enemy motion asset");
      if (name === "foundry_zero") {
        const root = clips.find((c) => c.name === "Leap")!.tracks.find(
          (track) => track.name === "FOUNDRY_ZERO_ROOT.position",
        );
        if (root) {
          // The simulation supplies the rise. Keep the authored crouch and landing dip.
          for (let y = 1; y < root.values.length; y += 3)
            root.values[y] = Math.min(root.values[y], 0);
        }
      }
      const skeleton = meshes[0].skeleton,
        bones = skeleton.bones.length;
      if (name === "harrow")
        polishHarrowFlight(
          model,
          skeleton.bones,
          clips.find((c) => c.name === "Flight")!,
        );
      if (name !== "calyx" && name !== "harrow") {
        clips.splice(
          clips.findIndex((c) => c.name === "Idle"),
          1,
          enemyIdleClip(model, skeleton.bones, name),
        );
        const lungeIndex = clips.findIndex((c) => c.name === "Lunge");
        clips.splice(
          lungeIndex,
          1,
          enemyWindupClip(model, skeleton.bones, name, clips[lungeIndex]),
        );
      }
      if (name === "leaper" && report)
        clips.splice(
          clips.findIndex((c) => c.name === "Locomotion"),
          1,
          leaperReportClip(model, skeleton.bones),
        );
      if (
        bones !==
          {
            harrow: 47,
            calyx: 16,
            hound: 20,
            leaper: 20,
            pleat: 20,
            prism: 9,
            ray: 15,
            foundry_zero: 21,
          }[name] ||
        meshes.some(
          (m) =>
            !m.bindMatrix.equals(meshes[0].bindMatrix) ||
            !m.matrixWorld.equals(meshes[0].matrixWorld),
        )
      )
        throw new Error("Unexpected enemy skin binding");
      const ranges = {} as Record<HoundClip, ClipRange>;
      let proceduralRest: HoundMotionAsset["proceduralRest"];
      if (name === "pleat") {
        skeleton.pose();
        model.updateMatrixWorld(true);
        proceduralRest = {
          names: skeleton.bones.map((bone) => bone.name),
          world: skeleton.bones.map((bone) => bone.matrixWorld.clone()),
          inverseBind: skeleton.boneInverses.map((matrix) => matrix.clone()),
          prefix: meshes[0].matrixWorld
            .clone()
            .multiply(meshes[0].bindMatrixInverse),
          bind: meshes[0].bindMatrix.clone(),
        };
      }
      let rows = 0;
      for (const name of clipNames) {
        const duration = clips.find((c) => c.name === name)!.duration,
          steps = Math.round(duration * 60);
        ranges[name] = { start: rows, steps, duration };
        rows += steps + 1;
      }
      const data = new Float32Array(rows * bones * 16),
        localData =
          name === "calyx" ? new Float32Array(data.length) : undefined,
        mixer = new T.AnimationMixer(model);
      const offset = new T.Matrix4(),
        final = new T.Matrix4();
      for (const name of clipNames) {
        mixer.stopAllAction();
        const action = mixer.clipAction(clips.find((c) => c.name === name)!);
        action.reset().setLoop(T.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.play();
        const range = ranges[name];
        for (let f = 0; f <= range.steps; f++) {
          mixer.setTime(f / 60);
          model.updateMatrixWorld(true);
          skeleton.update();
          for (let b = 0; b < bones; b++) {
            offset.fromArray(skeleton.boneMatrices!, b * 16);
            final
              .copy(meshes[0].matrixWorld)
              .multiply(meshes[0].bindMatrixInverse)
              .multiply(offset)
              .multiply(meshes[0].bindMatrix);
            final.toArray(data, ((range.start + f) * bones + b) * 16);
            if (localData) {
              const bone = skeleton.bones[b];
              (skeleton.bones.includes(bone.parent as T.Bone)
                ? bone.matrix
                : bone.matrixWorld
              ).toArray(localData, ((range.start + f) * bones + b) * 16);
            }
          }
        }
      }
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      const atlas = new T.DataTexture(
        data,
        bones * 4,
        rows,
        T.RGBAFormat,
        T.FloatType,
      );
      atlas.minFilter = atlas.magFilter = T.NearestFilter;
      atlas.generateMipmaps = false;
      atlas.needsUpdate = true;
      let trsAtlas: T.DataTexture | undefined;
      if (name === "calyx") {
        trsAtlas = new T.DataTexture(
          trsPalette(localData!),
          bones * 4,
          rows,
          T.RGBAFormat,
          T.FloatType,
        );
        trsAtlas.minFilter = trsAtlas.magFilter = T.NearestFilter;
        trsAtlas.generateMipmaps = false;
        trsAtlas.needsUpdate = true;
      }
      // 遠距離用インデックス。失敗しても元のモデルだけで描けるので、読み込みは止めない。
      const lod = await enemyLodIndices(
        name,
        meshes.map((m) => m.geometry),
      ).catch((error) => {
        console.warn("Enemy LOD unavailable", name, error);
        return null;
      });
      let drawLod = lod ?? undefined;
      // Identical skin bindings permit material batches without changing vertices,
      // weights or authored animation. Keep the source scene intact for inspection.
      let drawMeshes = meshes;
      if (name === "harrow") {
        const lodGroups: (T.BufferAttribute | null)[] = [];
        const groups = new Map<T.Material, T.SkinnedMesh[]>();
        for (const mesh of meshes) {
          if (Array.isArray(mesh.material))
            throw new Error("Unexpected HARROW material array");
          const group = groups.get(mesh.material) ?? [];
          group.push(mesh);
          groups.set(mesh.material, group);
        }
        drawMeshes = [...groups].map(([material, group]) => {
          const geometry = mergeGeometries(group.map((mesh) => mesh.geometry));
          if (!geometry) throw new Error("HARROW geometry batch mismatch");
          lodGroups.push(
            lod
              ? mergeLodIndices(
                  group.map((mesh) => mesh.geometry),
                  group.map((mesh) => lod[meshes.indexOf(mesh)]),
                )
              : null,
          );
          const mesh = new T.SkinnedMesh(geometry, material);
          mesh.name = `HARROW / ${material.name}`;
          mesh.bind(skeleton, meshes[0].bindMatrix);
          mesh.matrixWorld.copy(meshes[0].matrixWorld);
          return mesh;
        });
        drawLod = lod ? lodGroups : undefined;
      }
      return {
        model,
        clips,
        atlas,
        trsAtlas,
        ranges,
        meshes: drawMeshes,
        lod: drawLod,
        bones,
        proceduralRest,
        trsParents: trsAtlas
          ? skeleton.bones.map((b) =>
              skeleton.bones.indexOf(b.parent as T.Bone),
            )
          : undefined,
        trsInverseBind: trsAtlas
          ? skeleton.boneInverses.map((m) =>
              m.clone().multiply(meshes[0].bindMatrix),
            )
          : undefined,
        trsPrefix: trsAtlas
          ? meshes[0].matrixWorld.clone().multiply(meshes[0].bindMatrixInverse)
          : undefined,
      };
    })
    .catch((error) => {
      cached.delete(key);
      throw error;
    });
  cached.set(key, request);
  return request;
}

/** Four instanced draws at 1–80 enemies, independent clip/phase and transition for every instance. */
export class HoundMotionBatch {
  readonly group = new T.Group();
  readonly parts: T.InstancedMesh[] = [];
  readonly poseA: T.InstancedBufferAttribute;
  readonly poseB: T.InstancedBufferAttribute;
  readonly blend: T.InstancedBufferAttribute;
  /** 遠距離用の部位。頂点・材質は parts と共有し、インデックスと個体枠だけ別。 */
  readonly farParts: T.InstancedMesh[] = [];
  private farPose?: {
    poseA: T.InstancedBufferAttribute;
    poseB: T.InstancedBufferAttribute;
    blend: T.InstancedBufferAttribute;
  };
  /** route() の結果。論理枠 → 近/遠の組と、その組の中の枠。 */
  private readonly far: Uint8Array;
  private readonly physical: Int32Array;
  private routed = false;
  private nearCount = 0;
  private farCount = 0;
  private proceduralAtlas?: T.DataTexture;
  private proceduralStart = 0;
  private fullPaletteUpload = true;
  private paletteRowsPerLine = 1;
  constructor(
    readonly asset: HoundMotionAsset,
    readonly capacity: number,
  ) {
    this.group.name = "HOUND_MOTION_DEBUG";
    if (asset.proceduralRest) {
      this.proceduralStart = asset.atlas.image.height;
      // 接地姿勢を横に並べ、隣接する敵の更新を同じGPU転送へまとめる。
      // WebGL2の最低保証幅2048以内に収め、論理行と骨行列の順序は保つ。
      this.paletteRowsPerLine = Math.max(
        1,
        Math.min(16, Math.floor(2048 / (asset.bones * 4))),
      );
      const width = asset.bones * 4 * this.paletteRowsPerLine;
      const height = Math.ceil(
        (this.proceduralStart + capacity) / this.paletteRowsPerLine,
      );
      const data = new Float32Array(width * height * 4);
      data.set(asset.atlas.image.data as Float32Array);
      this.proceduralAtlas = new T.DataTexture(
        data,
        width,
        height,
        T.RGBAFormat,
        T.FloatType,
      );
      this.proceduralAtlas.minFilter = this.proceduralAtlas.magFilter =
        T.NearestFilter;
      this.proceduralAtlas.generateMipmaps = false;
      this.proceduralAtlas.needsUpdate = true;
      this.proceduralAtlas.onUpdate = () => {
        this.fullPaletteUpload = false;
      };
    }
    this.poseA = new T.InstancedBufferAttribute(
      new Float32Array(capacity * 3),
      3,
    ).setUsage(T.DynamicDrawUsage);
    this.poseB = new T.InstancedBufferAttribute(
      new Float32Array(capacity * 3),
      3,
    ).setUsage(T.DynamicDrawUsage);
    this.blend = new T.InstancedBufferAttribute(
      new Float32Array(capacity),
      1,
    ).setUsage(T.DynamicDrawUsage);
    this.far = new Uint8Array(capacity);
    this.physical = Int32Array.from({ length: capacity }, (_, i) => i);
    if (asset.lod?.some(Boolean))
      this.farPose = {
        poseA: new T.InstancedBufferAttribute(
          new Float32Array(capacity * 3),
          3,
        ).setUsage(T.DynamicDrawUsage),
        poseB: new T.InstancedBufferAttribute(
          new Float32Array(capacity * 3),
          3,
        ).setUsage(T.DynamicDrawUsage),
        blend: new T.InstancedBufferAttribute(
          new Float32Array(capacity),
          1,
        ).setUsage(T.DynamicDrawUsage),
      };
    for (const [sourceIndex, source] of asset.meshes.entries()) {
      const geometry = source.geometry.clone();
      geometry.setAttribute("houndPoseA", this.poseA);
      geometry.setAttribute("houndPoseB", this.poseB);
      geometry.setAttribute("houndBlend", this.blend);
      const material = (source.material as T.MeshStandardMaterial).clone();
      material.onBeforeCompile = (shader) => {
        shader.uniforms.houndPalette = {
          value: this.proceduralAtlas ?? asset.trsAtlas ?? asset.atlas,
        };
        shader.uniforms.houndPaletteSize = {
          value: new T.Vector2(
            this.proceduralAtlas?.image.width ?? asset.bones * 4,
            this.proceduralAtlas?.image.height ?? asset.atlas.image.height,
          ),
        };
        if (asset.trsAtlas) {
          shader.uniforms.houndParents = { value: asset.trsParents };
          shader.uniforms.houndInverseBind = { value: asset.trsInverseBind };
          shader.uniforms.houndSkinPrefix = { value: asset.trsPrefix };
        }
        shader.vertexShader = shader.vertexShader.replace(
          "#include <common>",
          `#include <common>
attribute vec4 skinIndex;
attribute vec4 skinWeight;
attribute vec3 houndPoseA;
attribute vec3 houndPoseB;
attribute float houndBlend;
uniform sampler2D houndPalette;
uniform vec2 houndPaletteSize;
${
  asset.trsAtlas
    ? TRS_PALETTE_GLSL
    : `
mat4 houndBone(float bone,float row) {
  vec2 uv=${this.paletteRowsPerLine === 1 ? "vec2(bone*4.0+.5,row+.5)" : `vec2(mod(row,${this.paletteRowsPerLine.toFixed(1)})*${(asset.bones * 4).toFixed(1)}+bone*4.0+.5,floor(row/${this.paletteRowsPerLine.toFixed(1)})+.5)`}/houndPaletteSize;
  vec2 dx=vec2(1.0/houndPaletteSize.x,0.0);
  return mat4(texture2D(houndPalette,uv),texture2D(houndPalette,uv+dx),texture2D(houndPalette,uv+dx*2.0),texture2D(houndPalette,uv+dx*3.0));
}
mat4 houndPose(float bone,vec3 p) {
  // Procedural poses use the same row at both ends. Fetch that matrix once;
  // preserve interpolation for every genuinely intermediate clip sample.
  if(p.x==p.y || p.z==0.0) return houndBone(bone,p.x);
  if(p.z==1.0) return houndBone(bone,p.y);
  return houndBone(bone,p.x)*(1.0-p.z)+houndBone(bone,p.y)*p.z;
}
mat4 houndMatrix(float bone) {
  if(houndBlend>.9999) return houndPose(bone,houndPoseB);
  if(houndBlend<.0001) return houndPose(bone,houndPoseA);
  return houndPose(bone,houndPoseA)*(1.0-houndBlend)+houndPose(bone,houndPoseB)*houndBlend;
}
`
}
`,
        );
        shader.vertexShader = shader.vertexShader.replace(
          "#include <beginnormal_vertex>",
          `#include <beginnormal_vertex>
mat4 houndSkin = houndMatrix(skinIndex.x)*skinWeight.x;
if(skinWeight.y>0.0) houndSkin+=houndMatrix(skinIndex.y)*skinWeight.y;
if(skinWeight.z>0.0) houndSkin+=houndMatrix(skinIndex.z)*skinWeight.z;
if(skinWeight.w>0.0) houndSkin+=houndMatrix(skinIndex.w)*skinWeight.w;
objectNormal=mat3(houndSkin)*objectNormal;
`,
        );
        shader.vertexShader = shader.vertexShader.replace(
          "#include <begin_vertex>",
          "vec3 transformed=(houndSkin*vec4(position,1.0)).xyz;",
        );
      };
      material.customProgramCacheKey = () =>
        asset.trsAtlas
          ? "calyx-motion-local-trs-v1"
          : this.proceduralAtlas
            ? `hound-motion-palette-v3-${this.paletteRowsPerLine}-${asset.bones}`
            : "hound-motion-palette-v2";
      const part = new T.InstancedMesh(geometry, material, capacity);
      part.name = source.name;
      part.count = 0;
      part.instanceMatrix.setUsage(T.DynamicDrawUsage);
      // First combat tint must not change the shader compiled by prepareBattle.
      // setColorAt allocates white for every slot; unseen instances stay neutral.
      part.setColorAt(0, new T.Color(0xffffff));
      part.instanceColor!.setUsage(T.DynamicDrawUsage);
      // Conservative animated envelope, not the neutral geometry bounds.
      const bounds = new T.Box3()
        .setFromObject(asset.model)
        .getBoundingSphere(new T.Sphere());
      bounds.radius = bounds.radius * 2 + 2;
      part.geometry.boundingSphere = bounds;
      this.parts.push(part);
      this.group.add(part);
      const lod = asset.lod?.[sourceIndex];
      if (!this.farPose) continue;
      // 低ポリ側が無い部位は元のインデックスで遠距離組にも描き、部位の欠けを作らない。
      const farGeometry = new T.BufferGeometry();
      for (const [key, attribute] of Object.entries(geometry.attributes))
        farGeometry.setAttribute(key, attribute);
      farGeometry.setAttribute("houndPoseA", this.farPose.poseA);
      farGeometry.setAttribute("houndPoseB", this.farPose.poseB);
      farGeometry.setAttribute("houndBlend", this.farPose.blend);
      // 読み込み結果は複数のバッチで共有されるため、インデックスは複製して持つ。
      farGeometry.setIndex(lod ? lod.clone() : geometry.index);
      farGeometry.boundingSphere = bounds.clone();
      const farPart = new T.InstancedMesh(farGeometry, material, capacity);
      farPart.name = `${source.name} LOD1`;
      farPart.count = 0;
      farPart.instanceMatrix.setUsage(T.DynamicDrawUsage);
      farPart.setColorAt(0, new T.Color(0xffffff));
      farPart.instanceColor!.setUsage(T.DynamicDrawUsage);
      this.farParts.push(farPart);
      this.group.add(farPart);
    }
  }
  /** 遠距離用の部位を持つか（対象外の種族は常に元のモデル）。 */
  get hasLod() {
    return this.farParts.length > 0;
  }
  /**
   * このフレームの近/遠の振り分け。setPose・setTransform より先に呼ぶ。
   * 振り分けは次に route/clearRoute するまで保ち、描画を止めた演出中も
   * 実際に描いている枠を指す。route しない利用者は全個体を元のモデルで描く。
   */
  route(farFlags: ArrayLike<boolean>) {
    if (!this.hasLod || farFlags.length > this.capacity) return this.clearRoute();
    this.routed = true;
    this.nearCount = this.farCount = 0;
    for (let slot = 0; slot < farFlags.length; slot++) {
      const far = farFlags[slot];
      this.far[slot] = far ? 1 : 0;
      this.physical[slot] = far ? this.farCount++ : this.nearCount++;
    }
    for (let slot = farFlags.length; slot < this.capacity; slot++) {
      this.far[slot] = 0;
      this.physical[slot] = slot;
    }
  }
  /** 振り分けをやめ、全個体を元のモデル・論理枠のまま描く。 */
  clearRoute() {
    if (!this.routed) return;
    this.routed = false;
    this.far.fill(0);
    for (let i = 0; i < this.capacity; i++) this.physical[i] = i;
  }
  /** 個体の現在の描画行列（遠距離組なら低ポリ組の枠から読む）。 */
  matrixAt(slot: number, target: T.Matrix4) {
    this.target(slot).parts[0]?.getMatrixAt(this.physical[slot], target);
    return target;
  }
  /** 個体の姿勢属性と、その組の中の枠（演出の保存・復元用）。 */
  slotAttributes(slot: number) {
    const t = this.target(slot);
    return { attributes: [t.poseA, t.poseB, t.blend], at: this.physical[slot] };
  }
  /**
   * 描画を止めたまま 1 体を元のモデルの組へ移す（初遭遇の接写で低ポリを見せない）。
   * 抜けた遠距離組の枠には最後の個体を詰め、他の個体の見た目は変えない。
   */
  ensureNear(slot: number) {
    const fp = this.farPose;
    if (!this.routed || !this.far[slot] || !fp) return;
    const from = this.physical[slot],
      to = this.nearCount++,
      last = --this.farCount;
    const copy = (
      a: T.InstancedBufferAttribute,
      b: T.InstancedBufferAttribute,
      src: number,
      dst: number,
    ) => {
      b.array.set(
        a.array.subarray(src * a.itemSize, (src + 1) * a.itemSize),
        dst * b.itemSize,
      );
      b.needsUpdate = true;
    };
    const pairs: [T.InstancedBufferAttribute, T.InstancedBufferAttribute][] = [
      [fp.poseA, this.poseA],
      [fp.poseB, this.poseB],
      [fp.blend, this.blend],
    ];
    for (const [a, b] of pairs) copy(a, b, from, to);
    this.farParts.forEach((far, i) => {
      const near = this.parts[i];
      copy(far.instanceMatrix, near.instanceMatrix, from, to);
      if (far.instanceColor && near.instanceColor)
        copy(far.instanceColor, near.instanceColor, from, to);
    });
    if (from !== last) {
      for (const [a] of pairs) copy(a, a, last, from);
      for (const far of this.farParts) {
        copy(far.instanceMatrix, far.instanceMatrix, last, from);
        if (far.instanceColor) copy(far.instanceColor, far.instanceColor, last, from);
      }
      const moved = this.physical.findIndex(
        (p, s) => this.far[s] === 1 && p === last,
      );
      if (moved >= 0) this.physical[moved] = from;
    }
    this.far[slot] = 0;
    this.physical[slot] = to;
    for (const p of this.parts) {
      p.count = this.nearCount;
      p.computeBoundingSphere();
    }
    for (const p of this.farParts) {
      p.count = this.farCount;
      p.visible = this.farCount > 0;
      p.computeBoundingSphere();
    }
    this.group.visible = true;
  }
  /** 演出の接写用: 止めた画面のまま全個体を元のモデルの組へ移す。 */
  ensureAllNear() {
    if (!this.routed) return;
    for (let slot = 0; slot < this.capacity; slot++)
      if (this.far[slot]) this.ensureNear(slot);
  }
  private target(slot: number) {
    return this.far[slot] && this.farPose
      ? { ...this.farPose, parts: this.farParts }
      : {
          poseA: this.poseA,
          poseB: this.poseB,
          blend: this.blend,
          parts: this.parts,
        };
  }
  private sample(
    attribute: T.InstancedBufferAttribute,
    slot: number,
    clip: HoundClip,
    time: number,
  ) {
    const r = this.asset.ranges[clip];
    const t = !["Idle", "Locomotion", "Flight"].includes(clip)
      ? T.MathUtils.clamp(time, 0, r.duration)
      : ((time % r.duration) + r.duration) % r.duration;
    const frame = Math.min(r.steps, t * 60),
      a = Math.floor(frame),
      b = Math.min(r.steps, a + 1);
    attribute.setXYZ(slot, r.start + a, r.start + b, frame - a);
  }
  setPose(
    slot: number,
    clip: HoundClip,
    time: number,
    from: HoundClip = clip,
    fromTime = time,
    mix = 1,
  ) {
    if (slot < 0 || slot >= this.capacity)
      throw new RangeError("HOUND instance capacity");
    // Legacy report clips share this texture. Include their immutable rows when
    // sampled, including after a WebGL context restoration.
    if (this.proceduralAtlas) {
      this.fullPaletteUpload = true;
      this.proceduralAtlas.clearUpdateRanges();
      this.proceduralAtlas.needsUpdate = true;
    }
    const target = this.target(slot),
      at = this.physical[slot];
    this.sample(target.poseA, at, from, fromTime);
    this.sample(target.poseB, at, clip, time);
    target.blend.setX(at, T.MathUtils.clamp(mix, 0, 1));
  }
  setTransform(slot: number, matrix: T.Matrix4, color?: T.Color) {
    const target = this.target(slot),
      at = this.physical[slot];
    for (const p of target.parts) {
      p.setMatrixAt(at, matrix);
      if (color) p.setColorAt(at, color);
    }
  }
  setProceduralPose(slot: number, matrices: readonly T.Matrix4[]) {
    if (
      !this.proceduralAtlas ||
      slot < 0 ||
      slot >= this.capacity ||
      matrices.length !== this.asset.bones
    )
      throw new RangeError("Invalid procedural enemy palette");
    const row = this.proceduralStart + slot;
    const data = this.proceduralAtlas.image.data as Float32Array;
    matrices.forEach((matrix, bone) =>
      matrix.toArray(data, (row * this.asset.bones + bone) * 16),
    );
    // 骨行列の行は論理枠のまま。描く組と枠だけを振り分ける。
    const target = this.target(slot),
      at = this.physical[slot];
    target.poseA.setXYZ(at, row, row, 0);
    target.poseB.setXYZ(at, row, row, 0);
    target.blend.setX(at, 1);
    if (
      !this.fullPaletteUpload &&
      !this.proceduralAtlas.updateRanges.some(
        (range) => range.start === row * this.asset.bones * 16,
      )
    )
      this.proceduralAtlas.addUpdateRange(
        row * this.asset.bones * 16,
        this.asset.bones * 16,
      );
    this.proceduralAtlas.needsUpdate = true;
  }
  finish(count: number) {
    if (count > this.capacity) throw new RangeError("HOUND instance capacity");
    this.group.visible = count > 0;
    if (this.routed && this.nearCount + this.farCount !== count)
      this.clearRoute();
    const near = this.routed ? this.nearCount : count,
      far = this.routed ? this.farCount : 0;
    this.poseA.needsUpdate =
      this.poseB.needsUpdate =
      this.blend.needsUpdate =
        true;
    for (const p of this.parts) {
      p.count = near;
      p.instanceMatrix.needsUpdate = true;
      if (p.instanceColor) p.instanceColor.needsUpdate = true;
      p.computeBoundingSphere();
    }
    if (this.farPose)
      this.farPose.poseA.needsUpdate =
        this.farPose.poseB.needsUpdate =
        this.farPose.blend.needsUpdate =
          far > 0;
    for (const p of this.farParts) {
      p.count = far;
      p.visible = far > 0;
      if (far > 0) {
        p.instanceMatrix.needsUpdate = true;
        if (p.instanceColor) p.instanceColor.needsUpdate = true;
      }
      p.computeBoundingSphere();
    }
  }
  /** 近/遠それぞれの描画個体数（計測用）。 */
  detailCounts() {
    return {
      near: this.parts[0]?.count ?? 0,
      far: this.farParts[0]?.count ?? 0,
    };
  }
  dispose() {
    this.proceduralAtlas?.dispose();
    for (const p of this.farParts) {
      p.geometry.dispose();
      p.dispose();
    }
    for (const p of this.parts) {
      p.geometry.dispose();
      (p.material as T.Material).dispose();
      p.dispose();
    }
    this.group.removeFromParent();
  }
}

export type HoundVisualInput = {
  id: number;
  moving: boolean;
  wind: number;
  cool: number;
  distance: number;
};
type MotionState = {
  clip: HoundClip;
  time: number;
  from: HoundClip;
  fromTime: number;
  blendTime: number;
  wind: number;
  cool: number;
};
/** Visual-only state machine. Inputs are scalar snapshots; never receives a mutable World. */
export class HoundMotionController {
  readonly states = new Map<number, MotionState>();
  update(
    batch: HoundMotionBatch,
    inputs: readonly HoundVisualInput[],
    dt: number,
  ) {
    const alive = new Set<number>();
    dt = T.MathUtils.clamp(dt, 0, 0.1);
    inputs.forEach((e, i) => {
      alive.add(e.id);
      let s = this.states.get(e.id);
      if (!s) {
        s = {
          clip: "Idle",
          time: (e.id % 29) / 7,
          from: "Idle",
          fromTime: 0,
          blendTime: 0.12,
          wind: 0,
          cool: e.cool,
        };
        this.states.set(e.id, s);
      }
      const fired =
        (s.wind > 0 && e.wind <= 0 && e.cool >= 1.1) ||
        (e.cool > s.cool + 0.4 && e.cool >= 1.1);
      const desired: HoundClip =
        e.wind > 0 ||
        fired ||
        (s.clip === "Lunge" && s.time >= 0.45 && s.time < 1.2)
          ? "Lunge"
          : e.moving
            ? "Locomotion"
            : "Idle";
      if (desired !== s.clip) {
        s.from = s.clip;
        s.fromTime = s.time;
        s.clip = desired;
        s.time = 0;
        s.blendTime = 0;
      }
      if (e.wind > 0) s.time = T.MathUtils.clamp(0.45 - e.wind, 0, 0.45);
      else if (fired) s.time = 0.45;
      else if (s.clip === "Locomotion") s.time += (e.distance / 0.72) * 0.8;
      else s.time += dt;
      s.blendTime += dt;
      s.fromTime += dt;
      s.wind = e.wind;
      s.cool = e.cool;
      batch.setPose(i, s.clip, s.time, s.from, s.fromTime, s.blendTime / 0.12);
    });
    for (const id of this.states.keys())
      if (!alive.has(id)) this.states.delete(id);
  }
}
