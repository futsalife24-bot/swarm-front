import * as T from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { createGltfLoader } from "./gltf-loader";
import { progressionWeaponModel } from "./progression-weapons";
import { WeaponRarityGlow } from "./weapon-rarity-glow";
import { weaponVisualTier } from "../shared/progression";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { soldierAccent } from "./soldier-accent";
import { TurnInPlace } from "./turn-in-place";
import type { Player } from "../shared/game";
import { poseOf, type WeaponPose } from "../shared/defs";
import {
  EVADE_DURATION,
  WEAPON_SWITCH_DURATION,
  HEAVY_HIT_DURATION,
  reloadDuration,
} from "../shared/defs";

// Keyed by family: a derivative holds and reloads like the weapon it came from,
// so it reuses that family's rig, model and animation set rather than new art.
export const TROOPER_PROFILES: Record<WeaponPose, string> = {
  rifle: "Rifle",
  shotgun: "Shotgun",
  rocket: "Rocket",
};
export const TROOPER_SWITCH = {
  duration: WEAPON_SWITCH_DURATION,
  holster: 0.45 * WEAPON_SWITCH_DURATION,
  draw: 0.6 * WEAPON_SWITCH_DURATION,
} as const;
// Matches the v6 support-foot trajectory, in world metres per complete cycle.
export const TROOPER_RUN_STRIDE = 2.6;
/** Combat walk/run choice from the drawn speed, with a 2.6-3.0 m/s band. */
export function trooperWalking(walking: boolean, speed: number) {
  return walking ? speed < 3.0 : speed < 2.6;
}
// Provisional B adoption: the exact reviewed UAL Sprint lower-body clip.
export const TROOPER_SPRINT_STRIDE = 5.21351158618927;
// Retargeted soldier: measured midstance ankle travel (stride-fit.json).
const SOLDIER_WALK_STRIDE = 1.2721789591014385;
const SOLDIER_SPRINT_STRIDE = 4.820114478468895;
// The reference roll has finished rotating by 0.90s. Its remaining 0.57s
// is a settling pose, not more travel. Give the rotation the full evade window
// and blend that settlement after it, without extending authority or input gates.
const SOLDIER_ROLL_ROTATION_END = 0.9;
const SOLDIER_ROLL_RECOVERY = 0.18;
export const TROOPER_SKINS = {
  standard: {
    Armor: "#526570",
    Ceramic: "#9aa7a8",
    Cloth: "#303f47",
    Orange: "#65c5b3",
  },
  desert: {
    Armor: "#ad9870",
    Ceramic: "#d6c5a0",
    Cloth: "#675c42",
    Orange: "#df913e",
  },
  arctic: {
    Armor: "#c7d2d6",
    Ceramic: "#e5ecee",
    Cloth: "#66777f",
    Orange: "#f98f35",
  },
  special: {
    Armor: "#30383e",
    Ceramic: "#555d65",
    Cloth: "#272c30",
    Orange: "#b65754",
  },
} as const;
export type TrooperSkin = keyof typeof TROOPER_SKINS;
export const TROOPER_BONES = [
  "Root",
  "Pelvis",
  "Spine",
  "SpineMid",
  "Chest",
  "Neck",
  "Head",
  ...["L", "R"].flatMap((side) => [
    ...[
      "Clavicle",
      "UpperArm",
      "LowerArm",
      "Hand",
      "UpperLeg",
      "LowerLeg",
      "Foot",
      "Toe",
    ].map((n) => `${n}_${side}`),
    ...["Thumb", "Index", "Middle", "Ring", "Little"].flatMap((n) =>
      [1, 2, 3].map((i) => `${n}${i}_${side}`),
    ),
  ]),
  "RightHandWeaponSocket",
  "LeftHandSupportSocket",
  "BackWeaponSocket",
  "BackWeaponSocket_2",
] as const;
type Assets = {
  character: GLTF;
  weapons: Record<WeaponPose, T.Group>;
  runTrial?: { clip: T.AnimationClip; stride: number; name: string };
};
let loading: Promise<Assets> | undefined;
function trooperEnvironment() {
  // A continuous, neutral sky/ground reflection for the small metal and visor
  // surfaces. Shared once across players; no changes to the world's lighting.
  const faces = Array.from({ length: 6 }, (_, face) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d")!,
      pixels = ctx.createImageData(64, 64);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const u = (2 * (x + 0.5)) / 64 - 1,
          v = (2 * (y + 0.5)) / 64 - 1;
        const dir = [
          new T.Vector3(1, -v, -u),
          new T.Vector3(-1, -v, u),
          new T.Vector3(u, 1, v),
          new T.Vector3(u, -1, -v),
          new T.Vector3(u, -v, 1),
          new T.Vector3(-u, -v, -1),
        ][face].normalize();
        const sky = T.MathUtils.smoothstep(dir.y, -0.2, 0.7),
          highlight = Math.pow(
            Math.max(0, dir.dot(new T.Vector3(-0.5, 0.8, -0.3).normalize())),
            24,
          );
        const i = (y * 64 + x) * 4;
        [0, 1, 2].forEach(
          (c) =>
            (pixels.data[i + c] = Math.min(
              255,
              [38, 43, 44][c] + sky * [152, 162, 170][c] + highlight * 65,
            )),
        );
        pixels.data[i + 3] = 255;
      }
    ctx.putImageData(pixels, 0, 0);
    return canvas;
  });
  const texture = new T.CubeTexture(faces);
  texture.colorSpace = T.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
export function loadStandardTrooper(reviewAssetUrl?: string) {
  const load = async () => {
    const loader = createGltfLoader(),
      base = `${import.meta.env.BASE_URL}assets/characters/`;
    const [character, rifle, shotgun, rocket] = await Promise.all([
      // The installed shell caches asset URLs. Change this content digest with
      // the binary so an existing player receives the revised rig and clips.
      loader.loadAsync(
        (import.meta.env.DEV && reviewAssetUrl) ||
          `${base}swarm-soldier-mo20261222.glb?v=623a6c55d0cbc1f13d39f74e2700ca1ac2ab0c22f7962bf05b379f539b10b130`,
      ),
      ...(["rifle", "shotgun", "rocket"] as const).map((k) =>
        loader.loadAsync(
          `${import.meta.env.BASE_URL}assets/weapons/realism-v2/${k}_0.glb`,
        ),
      ),
    ]);
    const env = trooperEnvironment();
    for (const asset of [character, rifle, shotgun, rocket])
      asset.scene.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        for (const material of Array.isArray(o.material)
          ? o.material
          : [o.material])
          if (material instanceof T.MeshStandardMaterial) {
            if (/Armor|Ceramic|Metal|Visor/.test(material.name)) {
              material.envMap = env;
              material.envMapIntensity = material.name === "Visor" ? 1.1 : 0.35;
            }
            for (const map of [
              material.map,
              material.normalMap,
              material.roughnessMap,
            ])
              if (map) map.anisotropy = 4;
          }
      });
    for (const name of TROOPER_BONES)
      if (!(character.scene.getObjectByName(name) instanceof T.Bone))
        throw new Error(`Trooper rig bone missing: ${name}`);
    // Keep modular components in the .blend/GLB; collapse only equivalent runtime
    // primitives. All source meshes were authored in the same armature space.
    character.scene.updateMatrixWorld(true);
    const materials = new Map<T.Material, T.SkinnedMesh[]>();
    character.scene.traverse((o) => {
      if (o instanceof T.SkinnedMesh && !Array.isArray(o.material)) {
        // Mission kit remains individually visible; do not batch it into the
        // shared uniform or switching loadouts would show every class at once.
        if (o.userData.loadoutVariant || o.parent?.userData.loadoutVariant)
          return;
        const list = materials.get(o.material) ?? [];
        list.push(o);
        materials.set(o.material, list);
      }
    });
    for (const [material, meshes] of materials) {
      const first = meshes[0];
      if (
        !meshes.every(
          (m) =>
            m.matrixWorld.equals(first.matrixWorld) &&
            m.bindMatrix.equals(first.bindMatrix) &&
            m.skeleton === first.skeleton,
        )
      )
        continue;
      const geometry = mergeGeometries(meshes.map((m) => m.geometry));
      if (!geometry) continue;
      const merged = new T.SkinnedMesh(geometry, material);
      merged.name = `Trooper_${material.name}`;
      // Preserve source module provenance even though runtime geometry is batched.
      let indexStart = 0;
      merged.userData.components = meshes.map((m) => {
        const count =
          m.geometry.index?.count ?? m.geometry.attributes.position.count;
        const range = {
          name: m.parent?.name || m.name,
          start: indexStart,
          count,
        };
        indexStart += count;
        return range;
      });
      merged.position.copy(first.position);
      merged.quaternion.copy(first.quaternion);
      merged.scale.copy(first.scale);
      merged.bind(first.skeleton, first.bindMatrix);
      first.parent!.add(merged);
      for (const m of meshes) m.removeFromParent();
    }
    const assets: Assets = {
      character,
      weapons: {
        rifle: rifle.scene,
        shotgun: shotgun.scene,
        rocket: rocket.scene,
      },
    };
    if (import.meta.env.DEV) {
      const trial = new URLSearchParams(location.search).get("runTrial");
      if (trial === "jog" || trial === "sprint")
        assets.runTrial = await (
          await import("./run-trial")
        ).loadRunTrial(trial);
    }
    return assets;
  };
  return import.meta.env.DEV && reviewAssetUrl ? load() : (loading ??= load());
}

// Seconds the barrel stays on the last shot line, then eases back to the input aim.
const SHOT_AIM_HOLD = 0.45,
  SHOT_AIM_RELEASE = 0.3;
const boreCache = new WeakMap<
  T.Object3D,
  { muzzle: T.Vector3; forward: T.Vector3 }
>();
const boreOf = (gun: T.Object3D) => {
  let bore = boreCache.get(gun);
  if (!bore) boreCache.set(gun, (bore = weaponBore(gun)));
  return bore;
};
/**
 * Muzzle point in the weapon root's own space. The barrel is the longest axis;
 * the muzzle is the centroid of the vertices in the last 3 % of that axis at
 * the end farther from the grip socket (the root origin).
 */
export function weaponMuzzle(gun: T.Object3D) {
  return weaponBore(gun).muzzle;
}
/** Muzzle point and firing direction (unit, along the barrel axis) in weapon space. */
export function weaponBore(gun: T.Object3D) {
  gun.updateWorldMatrix(true, true);
  const toRoot = gun.matrixWorld.clone().invert();
  const points: T.Vector3[] = [];
  gun.traverse((o) => {
    // Decorative rarity trim is not part of the barrel. Including it moves
    // the measured muzzle outside the actual GLB, especially on shotguns.
    if (o.name === "WeaponNeonCore" || o.name === "WeaponNeonHalo") return;
    const mesh = o as T.Mesh;
    const position = mesh.isMesh
      ? mesh.geometry?.getAttribute("position")
      : undefined;
    if (!position) return;
    const toLocal = toRoot.clone().multiply(mesh.matrixWorld);
    for (let i = 0; i < position.count; i++)
      points.push(
        new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(toLocal),
      );
  });
  if (!points.length)
    return { muzzle: new T.Vector3(), forward: new T.Vector3(0, 0, -1) };
  const box = new T.Box3().setFromPoints(points);
  const size = box.getSize(new T.Vector3());
  const axis =
    size.x >= size.y && size.x >= size.z ? "x" : size.y >= size.z ? "y" : "z";
  const end =
    Math.abs(box.max[axis]) >= Math.abs(box.min[axis])
      ? box.max[axis]
      : box.min[axis];
  const band = size[axis] * 0.03;
  const tip = points.filter((p) => Math.abs(p[axis] - end) <= band);
  const muzzle = tip
    .reduce((sum, p) => sum.add(p), new T.Vector3())
    .divideScalar(tip.length);
  muzzle[axis] = end;
  const forward = new T.Vector3();
  forward[axis] = Math.sign(end) || 1;
  return { muzzle, forward };
}

/** Character clips and weapon profiles are independent of authoritative combat rules. */
export class StandardTrooper {
  readonly model: T.Group;
  readonly mixer: T.AnimationMixer;
  readonly clips = new Map<string, T.AnimationClip>();
  readonly bones: T.Bone[] = [];
  readonly hand: T.Object3D;
  readonly back: T.Object3D[];
  readonly weapons: T.Group[] = [];
  private readonly skinMaterials = new Map<
    T.MeshStandardMaterial,
    T.MeshStandardMaterial
  >();
  private weaponIds: string[] = [];
  private weaponGlows: WeaponRarityGlow[] = [];
  private blinkOpacity = 1;
  private prior?: {
    x: number;
    z: number;
    hp: number;
    slot: number;
    cool: number;
    evade: number;
    heavy: number;
    run: string;
  };
  private shotTime = 10;
  private heavyTime = 10;
  private switchTime = 10;
  private oldSlot = 0;
  private selectedSlot = 0;
  private locomotion = 0;
  private runStride = TROOPER_RUN_STRIDE;
  private walking = false;
  private aimProgress = 0;
  private shotAim: T.Vector3 | null = null;
  private shotAimAge = 10;
  private readonly combat: boolean;
  private contactLocks: {
    key: string;
    point: T.Vector3;
    localPoint?: T.Vector3;
  }[] = [];
  private moveYaw = 0;
  private stopYaw = 0;
  private stopTurnTime = 0.18;
  /** Standing facing changes: planted hip twist, then a short step (visual only). */
  private readonly turn = new TurnInPlace();
  private rollTime = 0;
  private rollYaw = 0;
  private rollRecovery = 0;
  private mode = "";
  private blend = 1;
  private blendDuration = 0.08;
  private lowerMode = "";
  private lowerBlend = 1;
  private lowerBlendDuration = 0.18;
  private plantTransition = false;
  private lowerPreviousPose: { p: T.Vector3; q: T.Quaternion; s: T.Vector3 }[] =
    [];
  private basePose: { p: T.Vector3; q: T.Quaternion; s: T.Vector3 }[] = [];
  private feet: {
    hip: T.Bone;
    knee: T.Bone;
    foot: T.Bone;
    sole: T.Vector3[];
    lastP: T.Vector3;
    lastQ: T.Quaternion;
    fromP: T.Vector3;
    fromQ: T.Quaternion;
  }[] = [];
  private previousPose: { p: T.Vector3; q: T.Quaternion; s: T.Vector3 }[] = [];
  private readonly accentSetters: ((index: number) => unknown)[] = [];
  private downTime = 0;
  setPlayerAccent(index: number) {
    for (const set of this.accentSetters) set(index);
  }
  /** The skin materials already belong to this player; keep their accent shader. */
  setBlinkOpacity(alpha: number) {
    this.blinkOpacity = alpha;
    for (const material of this.skinMaterials.values()) {
      material.opacity = alpha;
      if (material.transparent !== (alpha < 1)) {
        material.transparent = alpha < 1;
        material.needsUpdate = true;
      }
    }
    for (const glow of this.weaponGlows) glow.setOpacityMultiplier(alpha);
  }
  constructor(readonly assets: Assets) {
    this.model = clone(assets.character.scene) as T.Group;
    this.model.name = "StandardTrooper_Player";
    this.mixer = new T.AnimationMixer(this.model);
    this.combat = this.model.userData.trooperMotionVersion === 10;
    for (const authored of assets.character.animations) {
      const clip = authored.clone();
      clip.name = clip.name.replace(/^Trial_/, "");
      this.clips.set(clip.name, clip);
    }
    if (this.combat) {
      // Keep the preserved v9 Run upper body and UAL_sprint legs below.
      for (const name of ["Walk", "Walk_Rocket"]) {
        const clip = this.clips.get(`Combat_${name}`)!.clone();
        clip.name = name;
        this.clips.set(name, clip);
      }
    }
    const lower = /^(Root|Pelvis|UpperLeg_|LowerLeg_|Foot_|Toe_)/;
    for (const name of [
      "Idle",
      ...(this.combat ? ["Walk"] : []),
      "Run",
      "Run_Backward",
      "Weapon_Idle_Rocket",
      "Hit_Heavy",
    ]) {
      const clip = this.clips.get(name)!;
      this.clips.set(
        `Lower_${name}`,
        new T.AnimationClip(
          `Lower_${name}`,
          clip.duration,
          clip.tracks.filter((t) => lower.test(t.name)),
        ),
      );
    }
    for (const [name, clip] of [...this.clips]) {
      if (
        name.startsWith("Run") ||
        name.startsWith("Walk") ||
        name.startsWith("Low_Ready_") ||
        name.startsWith("Aim_Raise_") ||
        name.startsWith("Fire_") ||
        name.startsWith("Weapon_Idle_") ||
        name.startsWith("Switch_") ||
        name.startsWith("Reload_")
      )
        this.clips.set(
          `Upper_${name}`,
          new T.AnimationClip(
            `Upper_${name}`,
            clip.duration,
            clip.tracks.filter((t) => !lower.test(t.name)),
          ),
        );
    }
    const referenceWalk = this.clips.get("UAL_Walk");
    if (referenceWalk) {
      const walk = referenceWalk.clone();
      const duration = this.clips.get("Walk")!.duration;
      for (const track of walk.tracks) track.scale(duration / walk.duration);
      walk.duration = duration;
      walk.tracks = walk.tracks.filter((track) => lower.test(track.name));
      walk.name = "Lower_Walk";
      this.clips.set(walk.name, walk);
    }
    this.hand = this.model.getObjectByName("RightHandWeaponSocket")!;
    this.back = ["BackWeaponSocket", "BackWeaponSocket_2"].map((n) =>
      this.model.getObjectByName(n)!,
    );
    this.model.traverse((o) => {
      if (o instanceof T.Bone) this.bones.push(o);
      if (o instanceof T.SkinnedMesh) {
        o.frustumCulled = false;
        o.castShadow = true;
        const owned = (material: T.Material) => {
          if (!(material instanceof T.MeshStandardMaterial)) return material;
          let local = this.skinMaterials.get(material);
          if (!local) {
            local = material.clone();
            if (material.name === "Material_uniform")
              this.accentSetters.push(soldierAccent(local));
            this.skinMaterials.set(material, local);
          }
          return local;
        };
        o.material = Array.isArray(o.material)
          ? o.material.map(owned)
          : owned(o.material);
      }
    });
    this.model.updateMatrixWorld(true);
    for (const side of ["L", "R"]) {
      const foot = this.model.getObjectByName(`Foot_${side}`) as T.Bone;
      const sole: T.Vector3[] = [];
      this.model.traverse((o) => {
        if (!(o instanceof T.SkinnedMesh)) return;
        o.skeleton.update();
        const indices = o.geometry.attributes.skinIndex,
          weights = o.geometry.attributes.skinWeight;
        for (let i = 0; i < indices.count; i++)
          if (
            [0, 1, 2, 3].some(
              (k) =>
                weights.getComponent(i, k) > 0.5 &&
                [`Foot_${side}`, `Toe_${side}`].includes(
                  o.skeleton.bones[indices.getComponent(i, k)].name,
                ),
            )
          )
            sole.push(
              foot.worldToLocal(
                o
                  .getVertexPosition(i, new T.Vector3())
                  .applyMatrix4(o.matrixWorld),
              ),
            );
      });
      this.feet.push({
        hip: this.model.getObjectByName(`UpperLeg_${side}`) as T.Bone,
        knee: this.model.getObjectByName(`LowerLeg_${side}`) as T.Bone,
        foot,
        sole,
        lastP: new T.Vector3(),
        lastQ: new T.Quaternion(),
        fromP: new T.Vector3(),
        fromQ: new T.Quaternion(),
      });
    }
    const adopted = this.clips.get("UAL_sprint");
    const runMotion =
      assets.runTrial ??
      (adopted
        ? {
            clip: adopted,
            stride: this.model.userData.soldierReferenceVersion
              ? SOLDIER_SPRINT_STRIDE
              : TROOPER_SPRINT_STRIDE,
            name: "Sprint_Loop",
          }
        : undefined);
    if (runMotion) {
      const trial = runMotion.clip.clone();
      // Reference locomotion contains full-body tracks; preserve the active gun pose.
      trial.tracks = trial.tracks.filter((track) => lower.test(track.name));
      const duration = this.clips.get("Run")!.duration;
      for (const track of trial.tracks) track.scale(duration / trial.duration);
      trial.duration = duration;
      trial.name = "Lower_Run";
      this.clips.set("Lower_Run", trial);
      this.runStride = runMotion.stride;
      this.model.userData.runTrial = runMotion.name;
    }
  }
  /** Blend ankle paths, then solve the knees: joint-only blends cut through the floor. */
  private settleFeet(
    weight: number,
    targets: { p: T.Vector3; q: T.Quaternion }[],
  ) {
    this.model.updateMatrixWorld(true);
    for (const [i, leg] of this.feet.entries()) {
      const { hip, knee, foot } = leg;
      const target = targets[i].p.clone().lerp(leg.fromP, 1 - weight);
      const rotation = targets[i].q.clone().slerp(leg.fromQ, 1 - weight);
      let bottom = Infinity;
      for (const point of leg.sole)
        bottom = Math.min(
          bottom,
          point.clone().applyQuaternion(rotation).y + target.y,
        );
      target.y += Math.max(0, 0.002 - bottom);
      const a = hip.getWorldPosition(new T.Vector3()),
        b = knee.getWorldPosition(new T.Vector3()),
        c = foot.getWorldPosition(new T.Vector3());
      const l1 = a.distanceTo(b),
        l2 = b.distanceTo(c),
        axis = target.clone().sub(a);
      const length = T.MathUtils.clamp(
        axis.length(),
        Math.abs(l1 - l2) + 0.00001,
        l1 + l2 - 0.00001,
      );
      axis.normalize();
      const pole = b.clone().sub(a);
      pole.addScaledVector(axis, -pole.dot(axis));
      if (pole.lengthSq() < 0.000001)
        pole.set(0, 0, -1).addScaledVector(axis, axis.z);
      pole.normalize();
      const along = (l1 * l1 - l2 * l2 + length * length) / (2 * length);
      const bend = a
        .clone()
        .addScaledVector(axis, along)
        .addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
      const turn = (bone: T.Bone, current: T.Vector3, desired: T.Vector3) => {
        const q = new T.Quaternion()
          .setFromUnitVectors(current.normalize(), desired.normalize())
          .multiply(bone.getWorldQuaternion(new T.Quaternion()));
        bone.quaternion.copy(
          bone
            .parent!.getWorldQuaternion(new T.Quaternion())
            .invert()
            .multiply(q),
        );
        bone.updateWorldMatrix(false, true);
      };
      turn(hip, b.clone().sub(a), bend.clone().sub(a));
      const joint = knee.getWorldPosition(new T.Vector3());
      turn(
        knee,
        foot.getWorldPosition(new T.Vector3()).sub(joint),
        target.clone().sub(joint),
      );
      foot.quaternion.copy(
        foot
          .parent!.getWorldQuaternion(new T.Quaternion())
          .invert()
          .multiply(rotation),
      );
      foot.updateWorldMatrix(false, true);
    }
  }
  /** World-space support during flat/heel/toe contact. Transition IK owns blends. */
  private lockContacts(phase: number, walking: boolean, enabled: boolean) {
    if (!enabled) {
      this.contactLocks = [];
      return;
    }
    const stance = walking ? 0.6 : 0.22;
    const targets = this.feet.map((leg, i) => {
      // UAL_Walk starts with the left boot planted; the right lands half a cycle later.
      const offsetFoot = this.clips.has("UAL_Walk") ? 1 : 0;
      const q = (phase + (i === offsetFoot ? 0.5 : 0)) % 1;
      const p = leg.foot.getWorldPosition(new T.Vector3());
      const rotation = leg.foot.getWorldQuaternion(new T.Quaternion());
      if (q > stance) {
        this.contactLocks[i] = { key: "swing", point: p.clone() };
        return { p, q: rotation };
      }
      const key = `${walking}_${q < 0.075 ? "heel" : q > stance - 0.1 ? "toe" : "flat"}`;
      // The lowest authored sole point is the rolling contact, not the ankle.
      let offset = new T.Vector3(),
        localPoint = new T.Vector3(),
        bottom = Infinity;
      for (const point of leg.sole) {
        const v = point.clone().applyQuaternion(rotation);
        if (v.y < bottom) {
          bottom = v.y;
          offset = v;
          localPoint = point;
        }
      }
      const previous = this.contactLocks[i];
      // Flat soles have several equally low vertices. Keep the same vertex
      // during contact instead of letting floating-point ties move the anchor.
      if (previous?.key === key && previous.localPoint) {
        localPoint = previous.localPoint;
        offset = localPoint.clone().applyQuaternion(rotation);
      }
      const contact = p.clone().add(offset);
      if (
        !previous ||
        previous.key !== key ||
        previous.point.distanceTo(contact) > 0.18
      )
        this.contactLocks[i] = {
          key,
          point: contact.clone(),
          localPoint: localPoint.clone(),
        };
      const anchor = this.contactLocks[i].point;
      p.x += anchor.x - contact.x;
      p.z += anchor.z - contact.z;
      return { p, q: rotation };
    });
    this.settleFeet(1, targets);
  }
  /** Cosmetic-only, per-player material instances. Textures and geometry stay shared. */
  setSkin(skin: TrooperSkin) {
    const palette = TROOPER_SKINS[skin];
    if (!palette) throw new Error(`Unknown trooper skin: ${skin}`);
    for (const [source, material] of this.skinMaterials) {
      const role = (
        source.name === "Study_Cloth" ? "Cloth" : source.name
      ) as keyof typeof palette;
      if (!(role in palette)) continue;
      const base = new T.Color(TROOPER_SKINS.standard[role]);
      const target = new T.Color(palette[role]);
      // Maps carry the authored standard colors. Tint by a linear-light ratio,
      // always from the source so repeated switches never accumulate darkening.
      material.color
        .copy(source.color)
        .multiply(
          new T.Color().setRGB(
            target.r / base.r,
            target.g / base.g,
            target.b / base.b,
          ),
        );
    }
    this.model.userData.skin = skin;
  }
  equip(weapons: Player["weapons"], slot: number) {
    if (
      weapons.every(
        (w, i) =>
          this.weaponIds[i] ===
          `${w.id}:${w.kind}:${weaponVisualTier(w)}:${progressionWeaponModel(w)?.uuid ?? ""}`,
      )
    )
      return;
    for (const glow of this.weaponGlows) glow.dispose();
    this.weaponGlows.length = 0;
    for (const o of this.weapons) o.removeFromParent();
    this.weapons.length = 0;
    weapons.forEach((w) =>
      this.weapons.push(
        (
          progressionWeaponModel(w) ?? this.assets.weapons[poseOf(w.kind)]
        ).clone(true),
      ),
    );
    this.weaponIds = weapons.map(
      (w) =>
        `${w.id}:${w.kind}:${weaponVisualTier(w)}:${progressionWeaponModel(w)?.uuid ?? ""}`,
    );
    this.weaponGlows = this.weapons.map(
      (root, i) => new WeaponRarityGlow(root, weapons[i]),
    );
    for (const glow of this.weaponGlows) glow.setOpacityMultiplier(this.blinkOpacity);
    this.selectedSlot = slot;
    this.switchTime = 10;
    // The body variant follows the bulkiest family carried, so a grenadier
    // stands like a rocket trooper and a marksman like a rifleman.
    const carried = weapons.map((w) => poseOf(w.kind));
    const variant = carried.includes("rocket")
      ? "rocket"
      : carried.includes("shotgun")
        ? "shotgun"
        : "rifle";
    this.model.traverse((o) => {
      if (o.userData.loadoutVariant)
        o.visible = o.userData.loadoutVariant === variant;
    });
    this.model.userData.loadoutClass = variant;
    this.attachRest(slot);
  }
  private attach(o: T.Object3D, parent: T.Object3D) {
    if (o.parent === parent) return;
    // Blender-authored sockets carry the Z-up -> Y-up basis. Cancel the
    // standalone weapon GLB's second basis conversion at the attachment root.
    parent.add(o);
    o.position.set(0, 0, 0);
    o.rotation.set(Math.PI / 2, 0, 0);
    o.scale.set(1, 1, 1);
  }
  private attachRest(slot: number) {
    this.weapons.forEach((o, i) =>
      this.attach(o, i === slot ? this.hand : this.back[i]),
    );
  }
  /** Explicit seconds make exported clips inspectable in the same runtime as the game. */
  sample(name: string, time: number, lowerName?: string, lowerTime = 0) {
    this.mixer.stopAllAction();
    for (const [n, t] of [
      [name, time],
      ...(lowerName ? [[lowerName, lowerTime]] : []),
    ] as [string, number][]) {
      const clip = this.clips.get(n);
      if (!clip) throw new Error(`Trooper animation missing: ${n}`);
      const action = this.mixer.clipAction(clip);
      action.reset().setLoop(T.LoopOnce, 1).play();
      action.clampWhenFinished = true;
      action.time = T.MathUtils.clamp(t, 0, clip.duration);
    }
    this.mixer.update(0);
    if (
      this.model.userData.trooperDesignVersion === 9 &&
      /^Upper_(Fire_|Reload_|Switch_)/.test(name) &&
      (lowerName === "Lower_Idle" || lowerName === "Lower_Weapon_Idle_Rocket")
    ) {
      // V9 stance moves the pelvis, while the retained action clips still use
      // the V8 upper-body origin. Cancel only that offset to keep the old firing
      // axis and holster route continuous with the new idle clips.
      const pelvis = this.model.getObjectByName("Pelvis")!;
      const delta =
        lowerName === "Lower_Weapon_Idle_Rocket"
          ? new T.Vector3(-0.047, 0.065, -0.026)
          : new T.Vector3(-0.0216, 0.018, -0.0095);
      delta
        .applyQuaternion(pelvis.quaternion.clone().invert())
        .divide(pelvis.scale);
      this.model.getObjectByName("Spine")!.position.sub(delta);
    }
    this.model.updateMatrixWorld(true);
  }
  sampleSwitch(from: number, time: number) {
    const clip = from === 0 ? "Switch_1_to_2" : "Switch_2_to_1";
    this.sample(
      clip,
      (time / TROOPER_SWITCH.duration) * this.clips.get(clip)!.duration,
    );
    this.weapons.forEach((o, i) =>
      this.attach(
        o,
        i === from
          ? time < TROOPER_SWITCH.holster
            ? this.hand
            : this.back[i]
          : time < TROOPER_SWITCH.draw
            ? this.back[i]
            : this.hand,
      ),
    );
    this.model.updateMatrixWorld(true);
  }
  update(
    p: Player,
    yaw: number,
    time: number,
    run: string,
    dt: number,
    motion: { x: number; z: number } = p,
    visualAim = false,
  ) {
    // A long gap (hidden tab, pose cadence catch-up) re-squares the feet.
    const resync = dt > 0.25;
    dt = Math.max(0, Math.min(0.1, dt));
    this.downTime = p.hp <= 0 ? this.downTime + dt : 0;
    this.equip(p.weapons, p.slot);
    for (const glow of this.weaponGlows) glow.update(time);
    const prev = this.prior,
      fresh = !prev || prev.run !== run;
    if (fresh) {
      this.selectedSlot = p.slot;
      this.oldSlot = 1 - p.slot;
      this.switchTime = 10;
      this.heavyTime = 10;
      this.shotTime = 10;
      this.mode = "";
      this.lowerMode = "";
      this.basePose = [];
      this.rollRecovery = 0;
      // Keep a line set for this frame: the first shot of a run arrives with it.
      if (this.shotAimAge > 0) {
        this.shotAim = null;
        this.shotAimAge = 10;
      }
    }
    const dx = fresh ? 0 : motion.x - prev.x,
      dz = fresh ? 0 : motion.z - prev.z;
    const distance = Math.hypot(dx, dz);
    const moving = dt > 0 && distance / dt > 0.12;
    let backward = false;
    if (moving) {
      let relative = Math.atan2(
        Math.sin(yaw - Math.atan2(dx, -dz)),
        Math.cos(yaw - Math.atan2(dx, -dz)),
      );
      backward = Math.abs(relative) > Math.PI / 2;
      if (backward) relative -= Math.sign(relative) * Math.PI;
      this.moveYaw +=
        Math.atan2(
          Math.sin(relative - this.moveYaw),
          Math.cos(relative - this.moveYaw),
        ) *
        (1 - Math.exp(-dt / 0.055));
      this.stopYaw = this.moveYaw;
      this.stopTurnTime = 0;
      this.turn.track(yaw - this.moveYaw);
    } else if (
      this.combat &&
      this.clips.has("Lower_Walk") &&
      p.hp > 0 &&
      p.evade <= 0 &&
      // Heavy hits play whole-body (or Lower_Hit_Heavy) legs without the hip
      // twist; ease the twist out instead and pick the feet up afterwards.
      (p.heavyHit ?? 0) <= 0 &&
      this.heavyTime + dt >= HEAVY_HIT_DURATION
    ) {
      // Standing: the feet stay where the hips pointed; aim turns the upper body
      // and, past a limit or after holding a twist, the feet step around.
      if (resync) this.turn.reset(yaw);
      const standing = this.turn.stand(yaw, dt);
      this.moveYaw = standing.twist;
      this.stopYaw = this.moveYaw;
      // Leaving this branch eases the twist out like stopping does.
      this.stopTurnTime = 0;
    } else {
      this.stopTurnTime = Math.min(0.18, this.stopTurnTime + dt);
      const turn = this.stopTurnTime / 0.18;
      this.moveYaw = this.stopYaw * (1 - turn * turn * (3 - 2 * turn));
      this.turn.track(yaw - this.moveYaw);
    }
    if (fresh) {
      this.moveYaw = 0;
      this.stopYaw = 0;
      this.stopTurnTime = 0.18;
      this.locomotion = 0;
      this.walking = false;
      this.aimProgress = 0;
      this.turn.reset(yaw);
    }
    // A standing turn borrows the walk legs for its short step; upper body unchanged.
    const turning = !moving && this.turn.stepping;
    if (this.combat && moving) {
      const speed = distance / dt;
      this.walking = trooperWalking(this.walking, speed);
    }
    const runClip = backward
      ? "Run_Backward"
      : this.combat && this.walking
        ? "Walk"
        : "Run";
    // Backpedal has its own forward-playing landing and push-off sequence.
    const runDuration = this.clips.get("Run")!.duration;
    if (moving && p.evade <= 0)
      this.locomotion =
        (this.locomotion +
          (distance /
            (backward
              ? TROOPER_RUN_STRIDE
              : runClip === "Walk"
                ? this.clips.has("UAL_Walk")
                  ? SOLDIER_WALK_STRIDE
                  : 1.3
                : this.runStride)) *
            runDuration) %
        runDuration;
    const locomotionTime =
      (this.locomotion / runDuration) * this.clips.get(runClip)!.duration;
    const turnTime = turning
      ? this.turn.cycle * this.clips.get("Lower_Walk")!.duration
      : 0;
    const standingLower = (profile: string) =>
      turning
        ? "Lower_Walk"
        : `Lower_${profile === "Rocket" ? "Weapon_Idle_Rocket" : "Idle"}`;
    this.shotTime += dt;
    this.heavyTime += dt;
    if (!fresh && p.cool > prev.cool + 0.025) this.shotTime = 0;
    if (!fresh && p.slot !== this.selectedSlot) {
      this.oldSlot = this.selectedSlot;
      this.selectedSlot = p.slot;
      this.switchTime = 0;
    }
    // The authority gates both firing and attachment progress, including dodge pauses.
    if (p.swapCd > 0) {
      const rate =
        TROOPER_SWITCH.duration / (p.swapDuration ?? TROOPER_SWITCH.duration);
      const elapsed = TROOPER_SWITCH.duration - p.swapCd * rate;
      this.switchTime = Math.min(
        TROOPER_SWITCH.duration - 0.00001,
        Math.max(
          elapsed,
          (this.switchTime >= TROOPER_SWITCH.duration
            ? elapsed
            : this.switchTime) +
            (p.evade > 0 || (p.swapResume ?? 0) > 0 ? 0 : dt * rate),
        ),
      );
    } else this.switchTime = 10;
    const heavy = p.heavyHit ?? 0;
    if (heavy > 0)
      this.heavyTime =
        fresh || heavy > prev.heavy + 0.001
          ? Math.max(0, HEAVY_HIT_DURATION - heavy)
          : Math.max(this.heavyTime, HEAVY_HIT_DURATION - heavy);
    const rolling = p.hp > 0 && p.evade > 0;
    const referenceRoll = !!this.model.userData.soldierReferenceVersion;
    this.rollRecovery =
      rolling || p.hp <= 0 || heavy > 0
        ? 0
        : referenceRoll && !fresh && prev.evade > 0
          ? SOLDIER_ROLL_RECOVERY
          : Math.max(0, this.rollRecovery - dt);
    if (rolling && (fresh || prev.evade <= 0 || p.evade > prev.evade)) {
      this.rollTime = Math.max(0, EVADE_DURATION - p.evade);
      this.rollYaw = distance > 0.00001 ? Math.atan2(dx, -dz) : yaw;
    } else if (rolling)
      this.rollTime = Math.max(this.rollTime + dt, EVADE_DURATION - p.evade);
    const profile = TROOPER_PROFILES[poseOf(p.weapons[p.slot].kind)];
    // Scope remains the existing camera control. Recent shots keep the weapon
    // shouldered; this visual state never changes firing, input or movement rules.
    if (this.combat) {
      const wantsAim = visualAim || this.shotTime < 0.9;
      this.aimProgress = T.MathUtils.clamp(
        this.aimProgress + dt * (wantsAim ? 1 / 0.55 : -1 / 0.4),
        0,
        1,
      );
    }
    let mode = "",
      clip = "",
      at = 0,
      lower: string | undefined;
    if (p.hp <= 0) {
      mode = "down";
      clip = this.clips.has("Down") ? "Down" : "Hit_Heavy";
      at = this.clips.has("Down") ? this.downTime : 0.83;
    } else if (rolling) {
      mode = "roll";
      const profileRoll = `Dodge_Roll_${profile}`;
      clip = this.clips.has(profileRoll) ? profileRoll : "Dodge_Roll";
      at =
        T.MathUtils.clamp(this.rollTime / EVADE_DURATION, 0, 1) *
        (referenceRoll
          ? Math.min(SOLDIER_ROLL_ROTATION_END, this.clips.get(clip)!.duration)
          : this.clips.get(clip)!.duration);
    } else if (this.switchTime < TROOPER_SWITCH.duration) {
      mode = "switch";
      clip = this.oldSlot === 0 ? "Switch_1_to_2" : "Switch_2_to_1";
      at =
        (this.switchTime / TROOPER_SWITCH.duration) *
        this.clips.get(clip)!.duration;
      if (heavy > 0) {
        mode = "switch_heavy";
        clip = `Upper_${clip}`;
        lower = "Lower_Hit_Heavy";
      } else if (moving) {
        clip = `Upper_${clip}`;
        lower = `Lower_${runClip}`;
      } else {
        clip = `Upper_${clip}`;
        lower = standingLower(profile);
      }
    } else if (this.heavyTime < HEAVY_HIT_DURATION) {
      mode = "heavy";
      clip = "Hit_Heavy";
      at = this.heavyTime;
    } else if (p.reload > 0) {
      mode = `normal_${profile}_reload_${moving ? runClip : "idle"}`;
      clip = `Upper_Reload_${profile}`;
      const duration = reloadDuration(p.weapons[p.slot], p.ammo[p.slot]);
      at =
        T.MathUtils.clamp(1 - p.reload / duration, 0, 1) *
        this.clips.get(clip)!.duration;
      lower = moving ? `Lower_${runClip}` : standingLower(profile);
    } else {
      const fire = this.clips.get(`Fire_${profile}`)!;
      const firing = this.shotTime < fire.duration;
      mode = `normal_${profile}_${moving ? runClip : "idle"}`;
      clip = moving
        ? `Upper_${runClip}${profile === "Rocket" ? "_Rocket" : ""}`
        : `Upper_${firing ? "Fire_" : "Weapon_Idle_"}${profile}`;
      at = moving ? locomotionTime : firing ? this.shotTime : time % 3;
      if (this.combat && profile !== "Rocket") {
        if (firing) {
          clip = `Upper_Fire_${profile}`;
          at = this.shotTime;
          this.aimProgress = 1;
        } else if (this.aimProgress > 0) {
          clip = `Upper_Aim_Raise_${profile}`;
          at = this.aimProgress * this.clips.get(clip)!.duration;
        } else if (!moving) {
          clip = `Upper_Low_Ready_${profile}`;
          at = time % 3;
        }
        mode += `_${firing ? "fire" : this.aimProgress > 0 ? "aim" : "ready"}`;
      }
      lower = moving ? `Lower_${runClip}` : standingLower(profile);
    }
    const snapshot = () =>
      this.basePose.map((b) => ({
        p: b.p.clone(),
        q: b.q.clone(),
        s: b.s.clone(),
      }));
    const lowerMode = lower ?? mode;
    if (lowerMode !== this.lowerMode) {
      const ground = /^Lower_(Run.*|Walk|Idle|Weapon_Idle_Rocket)$/;
      this.plantTransition =
        ground.test(this.lowerMode) && ground.test(lowerMode);
      this.lowerPreviousPose = snapshot();
      for (const leg of this.feet) {
        leg.fromP.copy(leg.lastP);
        leg.fromQ.copy(leg.lastQ);
      }
      this.lowerBlend = this.lowerMode && mode !== "roll" ? 0 : 1;
      this.lowerBlendDuration =
        this.rollRecovery > 0
          ? SOLDIER_ROLL_RECOVERY
          : /^Lower_(Run|Walk)/.test(lower ?? "")
            ? 0.1
            : /^Lower_(Run|Walk)/.test(this.lowerMode) &&
                lower?.includes("Idle")
              ? 0.18
              : 0.08;
      this.lowerMode = lowerMode;
    }
    if (mode !== this.mode) {
      // Snapshot before aim/hip overlays: blending an already rotated pose
      // and applying those rotations again caused the stop/restart leg kick.
      this.previousPose = snapshot();
      this.blend = this.mode && mode !== "roll" ? 0 : 1;
      this.blendDuration = this.rollRecovery > 0 ? SOLDIER_ROLL_RECOVERY : 0.08;
      this.mode = mode;
    }
    this.sample(
      clip,
      at,
      lower,
      turning && lower === "Lower_Walk"
        ? turnTime
        : /^Lower_(Run|Walk)/.test(lower ?? "")
          ? locomotionTime
          : lower === "Lower_Hit_Heavy"
            ? this.heavyTime
            : time % 3,
    );
    // Capture the two grip frames before joint interpolation. Interpolating
    // elbows independently otherwise lets the support hand leave the weapon.
    const supportFrame =
      this.combat && mode.startsWith("normal_") && p.reload <= 0
        ? this.hand.matrixWorld
            .clone()
            .invert()
            .multiply(this.model.getObjectByName("Hand_L")!.matrixWorld)
        : undefined;
    // Keep the target ankle transforms before joint blending changes them.
    const targetFeet = this.feet.map((leg) => ({
      p: leg.foot.getWorldPosition(new T.Vector3()),
      q: leg.foot.getWorldQuaternion(new T.Quaternion()),
    }));
    this.blend = Math.min(1, this.blend + dt / this.blendDuration);
    this.lowerBlend = Math.min(
      1,
      this.lowerBlend + dt / this.lowerBlendDuration,
    );
    this.bones.forEach((b, i) => {
      const isLower = /^(Root|Pelvis|UpperLeg_|LowerLeg_|Foot_|Toe_)/.test(
        b.name,
      );
      const progress = isLower ? this.lowerBlend : this.blend;
      const weight = progress * progress * (3 - 2 * progress);
      const from = (isLower ? this.lowerPreviousPose : this.previousPose)[i];
      // slerpQuaternions(from, b.quaternion, weight) aliases its destination:
      // Three copies `from` first, freezing the joints until the last frame.
      if (from && progress < 1) {
        b.position.lerpVectors(from.p, b.position, weight);
        b.quaternion.slerp(from.q, 1 - weight);
        b.scale.lerpVectors(from.s, b.scale, weight);
      }
    });
    if (this.plantTransition && this.lowerBlend < 1) {
      const weight =
        this.lowerBlend * this.lowerBlend * (3 - 2 * this.lowerBlend);
      this.settleFeet(weight, targetFeet);
    }
    this.model.updateMatrixWorld(true);
    this.bones.forEach((b, i) => {
      const pose = (this.basePose[i] ??= {
        p: new T.Vector3(),
        q: new T.Quaternion(),
        s: new T.Vector3(),
      });
      pose.p.copy(b.position);
      pose.q.copy(b.quaternion);
      pose.s.copy(b.scale);
    });
    for (const leg of this.feet) {
      leg.foot.getWorldPosition(leg.lastP);
      leg.foot.getWorldQuaternion(leg.lastQ);
    }
    if (mode.startsWith("normal_")) {
      const spine = this.model.getObjectByName("Spine");
      // The whole upper body, including both grip points, follows vertical aim.
      spine?.rotateX(
        T.MathUtils.clamp(p.pitch || 0, -Math.PI / 2, Math.PI / 2),
      );
      if (moving) {
        const fire = this.clips.get(`Fire_${profile}`)!;
        if (this.shotTime < fire.duration)
          spine?.rotateX(
            -Math.sin((Math.PI * this.shotTime) / fire.duration) *
              (profile === "Rifle" ? 0.025 : 0.055),
          );
      }
    }
    if (
      lower &&
      lower !== "Lower_Hit_Heavy" &&
      Math.abs(this.moveYaw) > 0.00001
    ) {
      // Turn the hips in world up, then cancel at the spine so aim and grips stay aligned.
      for (const [name, angle] of [
        ["Pelvis", this.moveYaw],
        ["Spine", -this.moveYaw],
      ] as const) {
        const bone = this.model.getObjectByName(name)!;
        const axis = new T.Vector3(0, 1, 0).applyQuaternion(
          bone.parent!.getWorldQuaternion(new T.Quaternion()).invert(),
        );
        bone.quaternion.premultiply(
          new T.Quaternion().setFromAxisAngle(axis, angle),
        );
        bone.updateWorldMatrix(false, true);
      }
    }
    const recovery = this.rollRecovery / SOLDIER_ROLL_RECOVERY;
    const rollAngle = Math.atan2(
      Math.sin(yaw - this.rollYaw),
      Math.cos(yaw - this.rollYaw),
    );
    this.model.rotation.y = rolling
      ? rollAngle
      : recovery > 0
        ? rollAngle * recovery * recovery * (3 - 2 * recovery)
        : 0;
    this.model.updateMatrixWorld(true);
    if (this.rollRecovery > 0 && lower && lower !== "Lower_Hit_Heavy") {
      // Recover the legs along the captured travel axis, but immediately return
      // the upper body's aim and both weapon grips to the current facing.
      const spine = this.model.getObjectByName("Spine")!;
      const axis = new T.Vector3(0, 1, 0).applyQuaternion(
        spine.parent!.getWorldQuaternion(new T.Quaternion()).invert(),
      );
      spine.quaternion.premultiply(
        new T.Quaternion().setFromAxisAngle(axis, -this.model.rotation.y),
      );
      this.model.updateMatrixWorld(true);
    }
    // Hold the barrel on the last shot line, then ease back to the input aim.
    const shotAimWeight =
      1 -
      T.MathUtils.smoothstep(
        this.shotAimAge,
        SHOT_AIM_HOLD,
        SHOT_AIM_HOLD + SHOT_AIM_RELEASE,
      );
    if (
      this.shotAim &&
      shotAimWeight > 0 &&
      mode.startsWith("normal_") &&
      !rolling &&
      p.hp > 0
    ) {
      this.alignBarrel(this.shotAim, shotAimWeight);
      this.model.updateMatrixWorld(true);
    }
    this.shotAimAge += dt;
    this.lockContacts(
      this.locomotion / runDuration,
      runClip === "Walk",
      this.combat &&
        moving &&
        runClip === "Walk" &&
        !backward &&
        !rolling &&
        p.hp > 0 &&
        heavy <= 0 &&
        this.lowerBlend >= 1 &&
        /^Lower_(Run|Walk)$/.test(lower ?? ""),
    );
    if (supportFrame) {
      const hand = this.model.getObjectByName("Hand_L") as T.Bone;
      const upper = this.model.getObjectByName("UpperArm_L") as T.Bone;
      const elbow = this.model.getObjectByName("LowerArm_L") as T.Bone;
      const targetMatrix = this.hand.matrixWorld.clone().multiply(supportFrame);
      const target = new T.Vector3().setFromMatrixPosition(targetMatrix);
      const a = upper.getWorldPosition(new T.Vector3());
      const b = elbow.getWorldPosition(new T.Vector3());
      const c = hand.getWorldPosition(new T.Vector3());
      const l1 = a.distanceTo(b),
        l2 = b.distanceTo(c),
        axis = target.clone().sub(a);
      const length = T.MathUtils.clamp(
        axis.length(),
        Math.abs(l1 - l2) + 1e-5,
        l1 + l2 - 1e-5,
      );
      axis.normalize();
      const pole = b
        .clone()
        .sub(a)
        .addScaledVector(axis, -b.clone().sub(a).dot(axis))
        .normalize();
      const along = (l1 * l1 - l2 * l2 + length * length) / (2 * length);
      const bend = a
        .clone()
        .addScaledVector(axis, along)
        .addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
      const turn = (bone: T.Bone, from: T.Vector3, to: T.Vector3) => {
        const q = new T.Quaternion()
          .setFromUnitVectors(from.normalize(), to.normalize())
          .multiply(bone.getWorldQuaternion(new T.Quaternion()));
        bone.quaternion.copy(
          bone
            .parent!.getWorldQuaternion(new T.Quaternion())
            .invert()
            .multiply(q),
        );
        bone.updateWorldMatrix(false, true);
      };
      turn(upper, b.sub(a), bend.sub(a));
      turn(
        elbow,
        hand
          .getWorldPosition(new T.Vector3())
          .sub(elbow.getWorldPosition(new T.Vector3())),
        target.clone().sub(elbow.getWorldPosition(new T.Vector3())),
      );
      // Rotation only: retain fixed bone lengths even for unreachable transients.
      const worldQ = new T.Quaternion().setFromRotationMatrix(targetMatrix);
      hand.quaternion.copy(
        hand
          .parent!.getWorldQuaternion(new T.Quaternion())
          .invert()
          .multiply(worldQ),
      );
      hand.updateWorldMatrix(false, true);
    }
    if (this.switchTime < TROOPER_SWITCH.duration)
      this.weapons.forEach((o, i) =>
        this.attach(
          o,
          i === this.oldSlot
            ? this.switchTime < TROOPER_SWITCH.holster
              ? this.hand
              : this.back[i]
            : this.switchTime < TROOPER_SWITCH.draw
              ? this.back[i]
              : this.hand,
        ),
      );
    else this.attachRest(this.selectedSlot);
    this.prior = {
      x: motion.x,
      z: motion.z,
      hp: p.hp,
      slot: p.slot,
      cool: p.cool,
      evade: p.evade,
      heavy,
      run,
    };
  }
  /**
   * World position of the hand-held weapon's muzzle (presentation only).
   * The barrel is the weapon's longest axis; the muzzle is its end farther from
   * the grip socket at the weapon root. Null while no weapon is in the hand.
   */
  muzzle(out = new T.Vector3()): T.Vector3 | null {
    const gun = this.weapons.find((o) => o.parent === this.hand);
    if (!gun) return null;
    gun.updateWorldMatrix(true, false);
    return out.copy(boreOf(gun).muzzle).applyMatrix4(gun.matrixWorld);
  }
  /** World firing direction of the hand-held barrel (presentation only). */
  barrel(out = new T.Vector3()): T.Vector3 | null {
    const gun = this.weapons.find((o) => o.parent === this.hand);
    if (!gun) return null;
    gun.updateWorldMatrix(true, false);
    return out.copy(boreOf(gun).forward).transformDirection(gun.matrixWorld);
  }
  /**
   * Points the reported shots hit (one per pellet). The next poses turn the
   * upper body so the barrel lies on the drawn shot line, which the aim assist
   * or a bot can bend away from the input pitch.
   */
  aimAt(points: readonly { x: number; y: number; z: number }[]) {
    if (!points.length) return;
    const sum = new T.Vector3();
    for (const p of points) sum.add(new T.Vector3(p.x, p.y, p.z));
    this.shotAim = sum.divideScalar(points.length);
    this.shotAimAge = 0;
  }
  // Rotate the spine (about world up, then about the barrel's horizontal
  // normal) until the barrel points from the muzzle at `target`.
  private alignBarrel(target: T.Vector3, weight: number) {
    const gun = this.weapons.find((o) => o.parent === this.hand);
    const spine = this.model.getObjectByName("Spine");
    if (!gun || !spine?.parent) return;
    // The renderer turns the outer group to the facing just before posing.
    this.model.updateWorldMatrix(true, true);
    const start = spine.quaternion.clone();
    const up = new T.Vector3(0, 1, 0);
    const rotate = (worldAxis: T.Vector3, angle: number) => {
      const axis = worldAxis
        .clone()
        .applyQuaternion(
          spine.parent!.getWorldQuaternion(new T.Quaternion()).invert(),
        )
        .normalize();
      spine.quaternion.premultiply(
        new T.Quaternion().setFromAxisAngle(axis, angle),
      );
      spine.updateWorldMatrix(false, true);
    };
    for (let k = 0; k < 4; k++) {
      const muzzle = this.muzzle()!,
        forward = this.barrel()!;
      const want = target.clone().sub(muzzle);
      if (want.lengthSq() < 0.25) break;
      want.normalize();
      // Very close shots would fold the soldier in half; hold a sane range.
      const wantPitch = T.MathUtils.clamp(Math.asin(want.y), -0.95, 1.25);
      const yawError = Math.atan2(
        forward.z * want.x - forward.x * want.z,
        forward.x * want.x + forward.z * want.z,
      );
      const pitchError =
        wantPitch - Math.asin(T.MathUtils.clamp(forward.y, -1, 1));
      if (Math.abs(yawError) < 0.002 && Math.abs(pitchError) < 0.002) break;
      rotate(up, T.MathUtils.clamp(yawError, -0.8, 0.8));
      const level = this.barrel()!.setY(0);
      if (level.lengthSq() < 1e-6) break;
      rotate(
        level.normalize().cross(up),
        T.MathUtils.clamp(pitchError, -0.8, 0.8),
      );
    }
    if (weight < 1) {
      spine.quaternion.copy(start.slerp(spine.quaternion, weight));
      spine.updateWorldMatrix(false, true);
    }
  }
  dispose() {
    for (const glow of this.weaponGlows) glow.dispose();
    this.weaponGlows.length = 0;
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.model.removeFromParent();
    for (const material of this.skinMaterials.values()) material.dispose();
    this.skinMaterials.clear();
  }
}
