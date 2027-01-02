import { FRONT_TRADEOFFS, hasFrontTradeoff } from "../shared/front-tradeoffs";
import { FrontEnemyMotion } from "./front-enemy-motion";
import { CombatFeedback } from "./combat-feedback";
import {
  gameFeelMotionScale,
  hitFlashColor,
  killParticleCount,
  predictionOpacity,
} from "./game-feel-settings";
import type { GameFeelLevel } from "./environment-preferences";
import type { OptionalGameFeelLevel } from "./environment-preferences";
import {
  emptyHitStop,
  hitStopTimeScale,
  invincibleOpacity,
  isHitStopEvent,
  triggerHitStop,
} from "./low-risk-game-feel";
import { applyGroundedRecoil, impactPulse } from "./combat-reaction";
import { EnemyGait } from "./enemy-gait";
import { BuddyVisuals } from "./buddy-visuals";
import { CalyxEffects } from "./calyx-effects";
import { BastionView } from "./bastion-view";
import { HarrowEffects } from "./harrow-effects";
import { redWarningDuringWind } from "./attack-telegraph";
import { PLEAT_STRIKE, pleatStrike } from "../shared/pleat-strike";
import {
  foundryWarningMaterial,
  foundryWarningPose,
} from "./foundry-laser-warning";
import {
  projectileWarningPaths,
  type WarningPoint,
} from "./projectile-warning";
import { DroneCamera } from "./drone-camera";
import { easeYaw } from "./turn-in-place";
import "./drone-camera.css";
import { cleanCapture } from "./clean-capture";
import { dropGeometry } from "./drop-design";
import { DefenseVisual } from "./defense-visual";
import { enemySize } from "../shared/enemy-size";
import { dropAt } from "../shared/solo-progression";
import { groundHeight, supportHeight } from "../shared/terrain";
import { TerrainWarnings } from "./terrain-warnings";
import { OmegaWarning } from "./catena-omega-warning";
import { MapAssets, VIEW_MAPS } from "./map-assets";
import {
  StructureMotion,
  STRUCTURE_ASSETS,
  type StructureInput,
} from "./structure-motion";
import { loadStandardTrooper, StandardTrooper } from "./standard-trooper";
import { AdaptiveQuality } from "./adaptive-quality";
import { FramePacer } from "./frame-pacer";
import type { StructureVisualKind } from "./structure-motion";
import { CombatEffects } from "./combat-effects";
import { EnemySpawnEffects } from "./enemy-spawn-effects";
import { MAPS, DEFENSE_MAPS, mapFor } from "../shared/stages";
import * as T from "three";
import { enemyGeometry, mechanizeMaterial } from "./enemy-model";
import {
  ENEMIES,
  EVADE_DURATION,
  poseOf,
  zoomOf,
  type Block,
} from "../shared/defs";
import { fieldDefeatShot, occludesDefeatShot, unitOccludesDefeatShot } from "./field-defeat-shot";
import { NORMAL_FOV, SCOPE_FOV, scopeFov } from "../shared/aim";
import { lodDistanceScale } from "./enemy-lod";
import { aimCamera, cameraShot } from "../shared/game";
import { FoundryWormView, FOUNDRY_WORM_ASSET } from "./foundry-worm";
import { FOUNDRY_ATTACKS, FOUNDRY_LASER_WARNING } from "../shared/foundry-defs";
import { eye, type Enemy, type Player, type World } from "../shared/game";
import { STRUCTURE_TIMING } from "../shared/structure-timing";
import { HARROW_MOVE_SPEED } from "../shared/harrow-motion";

/** The front already interpolates each frame, so use speed to distinguish a step from jitter. */
export function interpolatedBossWalking(
  kind: "harrow" | "boss",
  distance: number,
  dt: number,
) {
  const speed = kind === "harrow" ? HARROW_MOVE_SPEED : ENEMIES.boss.speed;
  return dt > 0 && distance > Math.max(0.0001, speed * 0.25 * dt);
}

const mats = new Map<number, T.MeshStandardMaterial>();
const blinkMaterials = new WeakMap<
  T.Object3D,
  { mesh: T.Mesh; original: T.Material | T.Material[]; copies: T.Material[] }[]
>();
function setLocalBlink(model: T.Object3D, opacity: number) {
  if (opacity === 1 && !blinkMaterials.has(model)) return;
  let cache = blinkMaterials.get(model);
  if (!cache) blinkMaterials.set(model, (cache = []));
  // Only the legacy primitive uses shared materials. Its copies stay on the
  // primitive pivot, so an asynchronously loaded trooper keeps its own skin.
  const pivot = model.userData.pivot as T.Object3D;
  pivot.traverse((part) => {
    if (!(part instanceof T.Mesh) || cache!.some((entry) => entry.mesh === part)) return;
    const original = part.material;
    const copies = (Array.isArray(original) ? original : [original]).map((material) => {
      const copy = material.clone();
      copy.onBeforeCompile = material.onBeforeCompile;
      copy.customProgramCacheKey = material.customProgramCacheKey;
      return copy;
    });
    part.material = Array.isArray(original) ? copies : copies[0];
    cache!.push({ mesh: part, original, copies });
  });
  for (const entry of cache) {
    const sources = Array.isArray(entry.original) ? entry.original : [entry.original];
    entry.copies.forEach((material, index) => {
      material.opacity = sources[index].opacity * opacity;
      const transparent = sources[index].transparent || opacity < 1;
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.needsUpdate = true;
      }
    });
  }
}
function disposeLocalBlink(model: T.Object3D) {
  for (const entry of blinkMaterials.get(model) ?? []) {
    entry.mesh.material = entry.original;
    for (const copy of entry.copies) copy.dispose();
  }
  blinkMaterials.delete(model);
}
function material(color: number) {
  if (!mats.has(color))
    mats.set(
      color,
      new T.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true }),
    );
  return mats.get(color)!;
}
const box = new T.BoxGeometry(1, 1, 1),
  ico = new T.IcosahedronGeometry(1, 0),
  cone = new T.ConeGeometry(1, 1, 5),
  cylinder = new T.CylinderGeometry(1, 1, 1, 6);

// Matches the bounded received-state projectile budget. A draw buffer must not
// silently hide valid rounds or ask WebGL to read beyond its instance storage.
const PROJECTILE_CAPACITY = 4096;

// InstancedMesh keeps a cached bounding sphere for frustum culling. Updating
// instance matrices does not invalidate that cache, so moving enemies could be
// culled while their game entities remained active.
export function syncDynamicInstances(mesh: T.InstancedMesh) {
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}
function part(
  g: T.Group,
  geo: T.BufferGeometry,
  color: number,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  rx = 0,
  ry = 0,
  rz = 0,
) {
  const m = new T.Mesh(geo, material(color));
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
}
export function soldier(color: number) {
  const g = new T.Group();
  const legs: T.Group[] = [];
  part(g, box, color, 0, 1.05, 0, 0.65, 0.7, 0.36);
  part(g, box, 0x20343c, 0, 0.67, 0, 0.5, 0.28, 0.35);
  part(g, ico, color, 0, 1.62, 0, 0.34, 0.34, 0.3);
  part(g, box, 0x81e9e4, 0, 1.64, -0.25, 0.43, 0.13, 0.09);
  part(g, box, 0x213944, 0, 1.12, 0.28, 0.45, 0.55, 0.22);
  for (const s of [-1, 1]) {
    const leg = new T.Group();
    leg.position.set(s * 0.2, 0.63, 0);
    part(leg, box, 0x2a414c, 0, -0.29, 0, 0.23, 0.58, 0.23);
    part(leg, box, 0x152832, 0, -0.56, -0.08, 0.25, 0.17, 0.43);
    g.add(leg);
    legs.push(leg);
    part(g, box, color, s * 0.45, 1.05, -0.15, 0.22, 0.5, 0.25, Math.PI / 4);
    part(g, ico, 0x667984, s * 0.45, 1.35, 0, 0.25, 0.2, 0.27);
  }
  const gun = new T.Group();
  part(gun, box, 0x162a36, 0, 0, 0, 0.18, 0.2, 0.7);
  part(gun, cylinder, 0x8b9ba6, 0, 0, -0.55, 0.065, 0.5, 0.065, Math.PI / 2);
  part(gun, box, 0xe4b15b, 0, 0.1, -0.2, 0.07, 0.07, 0.3);
  gun.position.set(0.45, 1.05, -0.6);
  g.add(gun);
  // A separate chest pivot keeps the feet/world position and camera stable.
  const root = new T.Group(),
    pivot = new T.Group();
  g.position.y = -1;
  pivot.position.y = 1;
  pivot.add(g);
  root.add(pivot);
  root.userData = { gun, legs, pivot, axis: new T.Vector3(-1, 0, 0) };
  if (typeof window !== "undefined") {
    loadStandardTrooper()
      .then((assets) => {
        if (root.userData.disposed) return;
        const trooper = new StandardTrooper(assets);
        root.userData.trooper = trooper;
        pivot.visible = false;
        root.add(trooper.model);
      })
      .catch((error) => {
        root.userData.trooperError = String(error);
        console.warn("Standard Trooper unavailable; using fallback", error);
      });
  }
  return root;
}

export function poseSoldier(
  m: T.Group,
  p: Player,
  yaw: number,
  time: number,
  run: string,
  dt = 0,
  visualAim = false,
) {
  const data = m.userData;
  if (data.trooper) {
    m.rotation.set(0, -yaw, 0);
    // Preserve the interpolated feet altitude.
    (data.trooper as StandardTrooper).update(
      p,
      yaw,
      time,
      run,
      dt,
      m.position,
      visualAim,
    );
    return;
  }
  const pivot = data.pivot as T.Group;
  const gun = data.gun as T.Group;
  const rolling = p.hp > 0 && p.evade > 0;
  // Use authoritative displacement, never interpolation lag or camera rotation.
  if (
    rolling &&
    (!(data.evade > 0) || p.evade > data.evade || data.run !== run)
  ) {
    data.elapsed = Math.max(0, EVADE_DURATION - p.evade);
    const dx = data.run === run ? p.x - data.x : 0;
    const dz = data.run === run ? p.z - data.z : 0;
    data.axis.set(dz, 0, -dx);
    if (data.axis.lengthSq() < 0.000001)
      data.axis.set(-Math.cos(yaw), 0, -Math.sin(yaw));
    data.axis.normalize();
  } else if (rolling) {
    // Fill the gaps between 20 Hz snapshots, without rewinding on arrival.
    data.elapsed = Math.max(data.elapsed + dt, EVADE_DURATION - p.evade);
  }
  data.x = p.x;
  data.z = p.z;
  data.evade = p.evade;
  data.run = run;
  const progress = rolling
    ? T.MathUtils.clamp(data.elapsed / EVADE_DURATION, 0, 1)
    : 0;
  const tuck = rolling ? Math.sin(Math.PI * progress) : 0;
  m.rotation.set(p.hp <= 0 ? Math.PI / 2 : 0, -yaw, 0);
  m.position.y =
    (p.y ?? 0) + (p.hp <= 0 ? 0.2 : rolling ? 0 : Math.sin(time * 13) * 0.035);
  // Convert the captured world roll axis into the current facing's local space.
  const axis = (data.axis as T.Vector3)
    .clone()
    .applyAxisAngle(new T.Vector3(0, 1, 0), yaw);
  pivot.quaternion.setFromAxisAngle(axis, Math.PI * 2 * progress);
  pivot.position.y = 1 + 0.12 * tuck;
  for (const leg of data.legs as T.Group[]) leg.rotation.x = -1.65 * tuck;
  gun.position.set(0.45 - 0.15 * tuck, 1.05 + 0.08 * tuck, -0.6 + 0.4 * tuck);
  gun.rotation.x = -0.65 * tuck;
}
const lowBudget = 120,
  fullBudget = 180;
const debrisLimit = 100,
  debrisLife = 0.45;

export class Renderer {
  private readonly feedback = new CombatFeedback();
  private readonly reducedQuery = globalThis.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  );
  private readonly frontalArmor = new T.Mesh(
    new T.RingGeometry(
      0.85,
      1.55,
      24,
      1,
      Math.PI / 2 - FRONT_TRADEOFFS["frontal-armor"].angle,
      FRONT_TRADEOFFS["frontal-armor"].angle * 2,
    ),
    new T.MeshBasicMaterial({
      color: 0xd78c5d,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  );
  tutorialIdleTime?: number;
  tutorialLighting?: {
    sky: T.Color;
    fill: T.Color;
    ambient: number;
    sun: number;
  };
  buddies?: BuddyVisuals;
  private buddyPreparationRun = "";
  async prepareBuddies(world: World) {
    if (
      this.buddyReview ||
      !world.buddies ||
      world.front ||
      world.rebuild ||
      world.defense ||
      world.training
    )
      return;
    this.buddyPreparationRun = world.run;
    this.buddies ??= new BuddyVisuals(this.scene);
    this.buddies.squashLevel = this.buddySquash;
    await this.buddies.prepare(world, this.players);
  }
  cancelBuddyPreparation(world: World) {
    if (this.buddyPreparationRun !== world.run) return;
    this.buddyPreparationRun = "";
    this.buddies?.clear();
  }
  buddyReview?: {
    update(world: World | null, id: string, dt: number): void;
    afterRender(renderSubmitMs: number): void;
  };
  /** Authored GLB forward is local -Z; use the rendered transform, including held attack yaw. */
  encounterFront(enemy: Readonly<Enemy>) {
    if (enemy.kind === "bastion") return this.bastion.front(enemy.id);
    const matrix = new T.Matrix4();
    if (enemy.segments) {
      const head = this.foundryWorms.get(enemy.id)?.view?.units[0];
      if (head) {
        head.updateWorldMatrix(true, false);
        matrix.copy(head.matrixWorld);
      }
    } else {
      const motion = this.structures.get(enemy.kind as StructureVisualKind);
      const index =
        this.structureInputs
          .get(enemy.kind as StructureVisualKind)
          ?.findIndex((e) => e.id === enemy.id) ?? -1;
      // 演出はこの敵へ寄り、周りの敵も大きく映るので、止めた画面のまま
      // 全種族の低ポリ組を元のモデルへ戻す（次の通常フレームで振り分け直す）。
      for (const structure of this.structures.values())
        structure.batch?.ensureAllNear();
      if (motion?.batch && index >= 0) motion.batch.matrixAt(index, matrix);
    }
    return new T.Vector3(0, 0, -1).transformDirection(matrix);
  }

  /** Separate visual clock for one introduction; combat state and other instances stay frozen. */
  encounterIdle(enemy: Readonly<Enemy>) {
    if (enemy.kind === "bastion")
      return this.bastion.inspectionIdle(enemy as Enemy);
    if (enemy.segments) {
      return this.foundryWorms.get(enemy.id)?.view?.inspectionIdle();
    }
    const motion = this.structures.get(enemy.kind as StructureVisualKind);
    const batch = motion?.batch;
    const index =
      this.structureInputs
        .get(enemy.kind as StructureVisualKind)
        ?.findIndex((e) => e.id === enemy.id) ?? -1;
    if (!batch || index < 0) return;
    batch.ensureNear(index);
    const { attributes, at } = batch.slotAttributes(index);
    const saved = attributes.map((a) =>
      Array.from(a.array.slice(at * a.itemSize, (at + 1) * a.itemSize)),
    );
    const state = motion!.controller.states.get(enemy.id);
    const clip =
      enemy.kind === "harrow" && enemy.harrowAirborne ? "Flight" : "Idle";
    const phase = state?.clip === clip ? state.time : 0;
    return {
      update: (time: number) => {
        batch.setPose(
          index,
          clip,
          phase + time,
          state?.clip ?? clip,
          state?.time ?? 0,
          Math.min(1, time / 0.25),
        );
        for (const attribute of attributes) attribute.needsUpdate = true;
      },
      restore: () => {
        attributes.forEach((a, i) => {
          a.array.set(saved[i], at * a.itemSize);
          a.needsUpdate = true;
        });
      },
    };
  }

  readonly structures = new Map<StructureVisualKind, StructureMotion>();
  /** 遠距離の敵を低ポリ側で描く（描画のみ。計測・比較用に切り替えられる）。 */
  lodEnabled = true;
  private calyxEffects = new CalyxEffects();
  private harrowEffects = new HarrowEffects();
  readonly bastion = new BastionView();
  private structureInputs = new Map<StructureVisualKind, StructureInput[]>();
  enemyGlbDebug = new Map<string, import("./enemy-glb-debug").EnemyGlbDebug>();
  houndDebug?: import("./hound-glb-debug").HoundGlbDebug;
  private houndVisualInputs: import("./hound-motion").HoundVisualInput[] = [];
  readonly enemyMotion = new FrontEnemyMotion();
  private readonly gait = new EnemyGait();
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(NORMAL_FOV, 1, 0.1, 1200);
  readonly drone = DroneCamera.fromLocation();
  renderer: T.WebGLRenderer;
  enemies = new Map<string, T.InstancedMesh>();
  bossBody!: T.InstancedMesh;
  readonly foundryWorms = new Map<
    number,
    { view?: FoundryWormView; loading: Promise<void>; error?: string }
  >();
  private foundryTime = 0;
  private foundryHeadings = new Map<string, number>();
  foundryWarnings!: T.InstancedMesh;
  foundryLasers!: T.InstancedMesh;
  foundryLaserGlow!: T.InstancedMesh;
  players = new Map<string, T.Group>();
  private playerAccentSlots = new Map<string, number>();
  readonly defenseVisual: DefenseVisual;
  dummy = new T.Object3D();
  private readonly harrowUp = new T.Vector3(0, 1, 0);
  private readonly harrowNormal = new T.Vector3();
  private readonly harrowTilt = new T.Quaternion();
  particles: T.InstancedMesh;
  projectiles: T.InstancedMesh;
  drops: T.InstancedMesh;
  healDrops: T.InstancedMesh;
  powderDrops: T.InstancedMesh;
  rings: T.InstancedMesh;
  private terrainWarnings = new TerrainWarnings();
  private omegaWarning = new OmegaWarning();
  private omegaVisual = new Set<number>();
  aimWarnings: T.InstancedMesh;
  private projectileWarningCache = new Map<
    number,
    { key: string; paths: WarningPoint[][] }
  >();
  houndWarnings: T.InstancedMesh;
  effects: {
    x: number;
    y: number;
    z: number;
    life: number;
    size: number;
    angle?: number;
  }[] = [];
  combat = new CombatEffects(this.scene);
  hitFlash: GameFeelLevel = "standard";
  buddySquash: GameFeelLevel = "standard";
  predictionLine: GameFeelLevel = "standard";
  invincibleBlink: OptionalGameFeelLevel = "off";
  hitStop: OptionalGameFeelLevel = "off";
  delayedHp: OptionalGameFeelLevel = "off";
  private hitStopState = emptyHitStop();
  spawnEffects = new EnemySpawnEffects(this.scene);
  lastEvent = 0;
  run = "";
  /** Last event id drawn from this run; 0 for any other run. */
  consumed(run: string) {
    return run === this.run ? this.lastEvent : 0;
  }
  /** Only reuse a fully loaded scene for a return to that exact battle. */
  resumeBattle(previous: World | null, w: World, id: string) {
    if (
      !previous ||
      previous.run !== w.run ||
      this.run !== w.run ||
      previous.stage !== w.stage ||
      w.time < previous.time ||
      !w.players.some((p) => p.id === id && p.connected) ||
      !w.players.every((p) => this.players.get(p.id)?.userData.trooper)
    )
      return false;
    // Treat the rejoin snapshot as history. The next frame reconstructs live
    // enemies, projectiles and warnings from state, not from past impacts.
    for (const e of w.events) this.lastEvent = Math.max(this.lastEvent, e.id);
    this.combat.clear();
    this.effects.length = 0;
    this.clearDamage();
    this.feedback.begin(null, id, false);
    this.feedback.begin(w, id, false);
    this.framePacer.reset();
    return true;
  }
  visual = new Map<string, T.Vector3>();
  private crawlerAim = new Map<
    number,
    { cool: number; time: number; until: number; wind: number; yaw: number }
  >();
  fps = 60;
  quality = 1;
  frameRate: 30 | 60 = 60;
  private framePacer = new FramePacer();
  readonly adaptiveQuality = new AdaptiveQuality();
  drawCalls = 0;
  cameraAnchor = { x: 0, z: 0 };
  onSound: (type: string) => void = () => {};
  // "self" shows only your own hits; four players' numbers at once bury the fight.
  damageNumbers: "self" | "all" | "off" = "self";
  killParticles: GameFeelLevel = "standard";
  damageMotion: GameFeelLevel = "standard";
  comboMotion: GameFeelLevel = "standard";
  damageLayer = document.getElementById("damage")!;
  // Pooled: a rifle lands about eight hits a second and churning nodes is worse
  // than keeping a few dozen around.
  floaters: {
    el: HTMLElement;
    lift: number;
    halfWidth: number;
    screenX: number;
    screenY: number;
    x: number;
    y: number;
    z: number;
    life: number;
  }[] = [];
  spare: HTMLElement[] = [];
  private damageProjection = new T.Vector3();
  private clearDamage() {
    for (const f of this.floaters) {
      f.el.remove();
      this.spare.push(f.el);
    }
    this.floaters.length = 0;
  }
  showDamage(
    x: number,
    y: number,
    z: number,
    amount: number,
    mine: boolean,
    heal = false,
  ) {
    if (this.floaters.length >= 28) return;
    const el = this.spare.pop() ?? document.createElement("span");
    el.textContent = (heal ? "+" : "") + String(amount);
    el.className =
      "damage-number" + (mine ? "" : " ally") + (heal ? " heal" : "");
    this.damageLayer.append(el);
    this.floaters.push({
      el,
      x,
      y,
      z,
      life: 0.75,
      lift: 0,
      // Allow for 17px bold digits and their shadow without reading layout.
      halfWidth: mine && !heal ? el.textContent.length * 6 + 3 : 0,
      screenX: NaN,
      screenY: NaN,
    });
  }
  // Anchored to the world point, so turning the camera does not slide the
  // numbers off the enemy that earned them.
  drawDamage(dt: number) {
    if (!this.floaters.length) return;
    // lookAt() has changed this frame's rotation. WebGLRenderer does not
    // update the world-to-camera matrix until after the HUD is positioned.
    this.camera.updateMatrixWorld();
    // resize() owns the full-window canvas; avoid forcing layout after HUD writes.
    const w = this.viewportWidth,
      h = this.viewportHeight;
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt;
      if (f.life <= 0) {
        f.el.remove();
        this.spare.push(f.el);
        this.floaters.splice(i, 1);
        continue;
      }
      const age = 1 - f.life / 0.75;
      const v = this.damageProjection
        .set(
          f.x,
          f.y +
            age *
              1.4 *
              gameFeelMotionScale(this.damageMotion, this.combat.reduced),
          f.z,
        )
        .project(this.camera);
      if (v.z > 1) {
        f.screenX = NaN;
        f.el.style.opacity = "0";
        continue;
      }
      const x = ((v.x + 1) / 2) * w;
      const y = ((1 - v.y) / 2) * h;
      const dx = Math.abs(x - w / 2);
      f.screenX = x;
      const anchor =
        y - f.lift - (f.lift && !this.combat.reduced ? age * 24 : 0);
      f.screenY = anchor;
      // Newest first. Lifting past one number can put us on the crosshair
      // or a number already checked. Each pass only moves to a higher edge.
      if (f.halfWidth) {
        const nearAim = dx < Math.max(40, f.halfWidth + 12);
        let before;
        do {
          before = f.screenY;
          if (nearAim && f.screenY > h / 2 - 32 && f.screenY < h / 2 + 32) {
            // Persist the lift as the camera turns, even after the stack clears.
            f.lift += f.screenY - (h / 2 - 32);
            f.screenY = h / 2 - 32;
          }
          for (let j = this.floaters.length - 1; j > i; j--) {
            const other = this.floaters[j];
            if (
              other.halfWidth &&
              Math.abs(other.screenX - x) < other.halfWidth + f.halfWidth &&
              f.screenY > other.screenY - 22 &&
              f.screenY < other.screenY + 22
            ) {
              f.screenY = other.screenY - 22;
            }
          }
        } while (f.screenY < before);
      }
      f.el.style.transform =
        "translate(-50%,-50%) translate(" + x + "px," + f.screenY + "px)";
      // Fade the oldest stacked values as they approach the objective panel.
      const clearance =
        f.screenY < anchor && dx < 76 ? Math.max(0, (f.screenY - 62) / 20) : 1;
      f.el.style.opacity = String(Math.min(1, f.life * 3, clearance));
    }
  }
  caveLamp = new T.PointLight(0xffd9aa, 55, 28, 1.5);
  mapAssets!: MapAssets;
  frames: number[] = [];
  constructor(canvas: HTMLCanvasElement, enemyCapacity = 80) {
    if (
      import.meta.env.DEV &&
      new URLSearchParams(location.search).has("buddyReview")
    ) {
      void import("./buddy-review").then((m) => {
        this.buddyReview = m.attachBuddyReview(this);
      });
    }
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.setClearColor(0x829ba5);
    this.scene.fog = new T.Fog(0x829ba5, 40, 145);
    this.frontalArmor.visible = false;
    this.frontalArmor.rotation.order = "YXZ";
    this.frontalArmor.rotation.x = -Math.PI / 2;
    this.scene.add(this.frontalArmor);
    this.scene.add(new T.HemisphereLight(0xd8f4fa, 0x26373c, 2.5));
    const sun = new T.DirectionalLight(0xffeddb, 3);
    sun.position.set(-65, 110, -50);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, {
      left: -145,
      right: 145,
      top: 150,
      bottom: -150,
      near: 1,
      far: 420,
    });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.00015;
    sun.shadow.normalBias = 0.12;
    sun.shadow.autoUpdate = false;
    this.scene.add(sun, this.caveLamp);
    this.defenseVisual = new DefenseVisual(this.scene);
    this.mapAssets = new MapAssets(this.scene);
    for (const kind of Object.keys(ENEMIES) as Enemy["kind"][]) {
      const mesh = new T.InstancedMesh(
        enemyGeometry(kind),
        new T.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.8,
          flatShading: true,
        }),
        enemyCapacity,
      );
      if (kind === "ant" || kind === "crawler") {
        mesh.geometry.setAttribute(
          "stride",
          new T.InstancedBufferAttribute(new Float32Array(enemyCapacity), 1),
        );
        mesh.geometry.setAttribute(
          "charge",
          new T.InstancedBufferAttribute(new Float32Array(enemyCapacity), 1),
        );
        const clock = { value: 0 };
        mesh.userData.gaitClock = clock;
        mesh.material.onBeforeCompile = (shader) => {
          shader.uniforms.gaitClock = clock;
          shader.vertexShader =
            "attribute float legPhase; attribute float stride; attribute float charge; uniform float gaitClock;\n" +
            shader.vertexShader;
          shader.vertexShader = shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            if (position.z < -.45 && position.z > -.75 && position.y > .6 && abs(legPhase) < .5) { transformed.xy = vec2(position.x, position.y - 1.25) * (1.0 - charge * .4) + vec2(0.0, 1.25); }
            float phase = gaitClock * 12.0 + (legPhase < 0.0 ? 3.14159 : 0.0);
            if (abs(legPhase) > 0.5) {
              transformed.z += sin(phase) * 0.32 * stride;
              transformed.y += max(0.0, cos(phase)) * 0.22 * stride;
            }`,
          );
        };
      }
      if (kind === "hornet") {
        mesh.geometry.setAttribute(
          "flight",
          new T.InstancedBufferAttribute(new Float32Array(enemyCapacity), 1),
        );
        const clock = { value: 0 };
        mesh.userData.wingClock = clock;
        mesh.material.onBeforeCompile = (shader) => {
          shader.uniforms.wingClock = clock;
          shader.vertexShader =
            "attribute float wingSide; attribute float flight; uniform float wingClock;\n" +
            shader.vertexShader;
          shader.vertexShader = shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            if (abs(wingSide) > .5) {
              float angle = sin(wingClock * 2.0 + position.z) * .035 * flight;
              float reach = abs(position.x) - .3;
              transformed.x = wingSide * (.3 + reach * cos(angle));
              transformed.y += reach * sin(angle);
            }`,
          );
        };
      }
      if (kind === "boss") {
        mesh.geometry.setAttribute(
          "unfold",
          new T.InstancedBufferAttribute(new Float32Array(enemyCapacity), 1),
        );
        mesh.material.onBeforeCompile = (shader) => {
          shader.vertexShader =
            "attribute float unfold;\n" + shader.vertexShader;
          shader.vertexShader = shader.vertexShader.replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\nif (position.y < 2.1) { transformed.x *= 1.0 + unfold * .28; } else { transformed.y += unfold * .7; }",
          );
        };
      }
      mechanizeMaterial(mesh.material);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.enemies.set(kind, mesh);
      this.scene.add(mesh);
    }
    this.bossBody = new T.InstancedMesh(
      enemyGeometry("boss", true),
      mechanizeMaterial(
        new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
      ),
      enemyCapacity * 14,
    );
    this.bossBody.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.bossBody.count = 0;
    this.scene.add(this.bossBody);
    this.foundryWarnings = new T.InstancedMesh(
      box,
      new T.MeshBasicMaterial(foundryWarningMaterial),
      640,
    );
    this.foundryLasers = new T.InstancedMesh(
      box,
      new T.MeshBasicMaterial({ color: 0xcaffff }),
      PROJECTILE_CAPACITY,
    );
    this.foundryLaserGlow = new T.InstancedMesh(
      box,
      new T.MeshBasicMaterial({
        color: 0x39d2ff,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
      PROJECTILE_CAPACITY,
    );
    for (const beam of [
      this.foundryWarnings,
      this.foundryLasers,
      this.foundryLaserGlow,
    ]) {
      beam.count = 0;
      beam.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.scene.add(beam);
    }
    this.particles = new T.InstancedMesh(
      ico,
      new T.MeshBasicMaterial({
        color: 0xffc57e,
        transparent: true,
        opacity: 0.85,
      }),
      debrisLimit,
    );
    this.projectiles = new T.InstancedMesh(
      ico,
      new T.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.24,
        metalness: 0.15,
      }),
      PROJECTILE_CAPACITY,
    );
    this.drops = new T.InstancedMesh(
      dropGeometry(false),
      new T.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        emissive: 0x243d43,
        emissiveIntensity: 0.45,
        roughness: 0.65,
        metalness: 0.25,
      }),
      24,
    );
    this.healDrops = new T.InstancedMesh(
      dropGeometry(true),
      this.drops.material,
      24,
    );
    this.powderDrops = new T.InstancedMesh(
      dropGeometry("powder"),
      this.drops.material,
      128,
    );
    this.healDrops.count = this.drops.count = this.powderDrops.count = 0;
    this.scene.add(this.healDrops);
    this.scene.add(this.powderDrops);
    this.rings = new T.InstancedMesh(
      new T.RingGeometry(0.9, 1, 192, 4),
      new T.MeshBasicMaterial({
        color: 0xff5d4c,
        side: T.DoubleSide,
        transparent: true,
        opacity: 0.75,
      }),
      enemyCapacity,
    );
    this.houndWarnings = new T.InstancedMesh(
      new T.RingGeometry(0.04, 2.5, 64, 16, Math.PI / 6, (Math.PI * 2) / 3),
      new T.MeshBasicMaterial({
        color: 0xff7755,
        side: T.DoubleSide,
        transparent: true,
        opacity: 0.3,
      }),
      Math.max(40, enemyCapacity * 2),
    );
    this.terrainWarnings.attach(this.rings);
    this.scene.add(this.omegaWarning.mesh);
    this.terrainWarnings.attach(this.omegaWarning.mesh);
    this.terrainWarnings.attach(this.houndWarnings);
    this.aimWarnings = new T.InstancedMesh(
      new T.BoxGeometry(1, 1, 1),
      new T.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
      Math.max(120, enemyCapacity * 127),
    );
    this.aimWarnings.visible = !cleanCapture.enabled;
    this.rings.visible = !cleanCapture.enabled;
    this.houndWarnings.visible = !cleanCapture.enabled;
    this.aimWarnings.count = 0;
    this.scene.add(this.aimWarnings);
    this.houndWarnings.count = 0;
    this.scene.add(
      this.particles,
      this.projectiles,
      this.drops,
      this.rings,
      this.houndWarnings,
      this.calyxEffects.root,
      this.harrowEffects.root,
      this.bastion.root,
    );
    this.resize();
    for (const kind of Object.keys(STRUCTURE_ASSETS) as StructureVisualKind[]) {
      const query = {
        harrow: "debugHarrowGlb",
        calyx: "debugCalyxGlb",
        crawler: "debugHoundGlb",
        ant: "debugHoundGlb",
        spider: "debugHoundGlb",
        spitter: "debugPrismGlb",
        hornet: "debugRayGlb",
        boss: "debugFoundryGlb",
      }[kind];
      if (
        import.meta.env.DEV &&
        ["1", "v1", "v2", "v3", "motion"].includes(
          new URLSearchParams(location.search).get(query) ?? "",
        )
      )
        continue;
      this.structures.set(
        kind,
        new StructureMotion(
          this.scene,
          this.enemies.get(kind)!.instanceMatrix.count,
          kind,
        ),
      );
      this.structureInputs.set(kind, []);
    }
    if (
      import.meta.env.DEV &&
      ["1", "v2", "v3", "motion"].includes(
        new URLSearchParams(location.search).get("debugHoundGlb") ?? "",
      )
    ) {
      import("./hound-glb-debug")
        .then(({ HoundGlbDebug }) => {
          const source = this.enemies.get("crawler")!;
          const flag = new URLSearchParams(location.search).get(
            "debugHoundGlb",
          );
          const version =
            flag === "motion" ? "motion" : flag === "v3" ? "v3" : "v2";
          this.houndDebug = new HoundGlbDebug(
            this.scene,
            source.instanceMatrix.count,
            version,
          );
          const button = document.createElement("button");
          button.textContent = `HOUND ${version} loading`;
          button.style.cssText =
            "position:fixed;right:8px;top:8px;z-index:10000;font:12px system-ui;padding:8px";
          button.disabled = true;
          button.onclick = () => {
            this.houndDebug!.enabled = !this.houndDebug!.enabled;
            button.textContent = this.houndDebug!.enabled
              ? `HOUND ${version} → Current`
              : `Current → HOUND ${version}`;
          };
          document.body.append(button);
          void this.houndDebug.loading.then(() => {
            button.disabled = !this.houndDebug!.ready;
            button.textContent = this.houndDebug!.ready
              ? `HOUND ${version} → Current`
              : "HOUND GLB failed · Current";
          });
        })
        .catch((error) =>
          console.warn("HOUND debug module unavailable", error),
        );
    }
    if (import.meta.env.DEV) {
      const specs = [
        ["spitter", "prism", "Prism"],
        ["hornet", "ray", "Ray"],
        ["boss", "foundry_zero", "Foundry"],
      ] as const;
      specs.forEach(([kind, name, query], index) => {
        if (
          !["1", "v1"].includes(
            new URLSearchParams(location.search).get("debug" + query + "Glb") ??
              "",
          )
        )
          return;
        import("./enemy-glb-debug")
          .then(({ EnemyGlbDebug }) => {
            const source = this.enemies.get(kind)!;
            const debug = new EnemyGlbDebug(
              this.scene,
              source.instanceMatrix.count,
              name,
            );
            this.enemyGlbDebug.set(kind, debug);
            const button = document.createElement("button");
            const label = name.toUpperCase().replace("_", " ");
            const update = () => {
              button.textContent = debug.enabled
                ? label + " v1 → Current"
                : "Current → " + label + " v1";
            };
            button.textContent = label + " loading";
            button.disabled = true;
            button.style.cssText =
              "position:fixed;right:8px;top:" +
              (52 + index * 42) +
              "px;z-index:10000;font:12px system-ui;padding:8px";
            button.onclick = () => {
              debug.enabled = !debug.enabled;
              update();
            };
            document.body.append(button);
            void debug.loading.then(() => {
              button.disabled = !debug.ready;
              if (debug.ready) update();
              else button.textContent = label + " GLB failed · Current";
            });
          })
          .catch((error) =>
            console.warn("Enemy prototype module unavailable", error),
          );
      });
    }
    window.addEventListener("resize", () => this.resize());
    // Fullscreen and browser-bar changes can settle after the window event.
    window.visualViewport?.addEventListener("resize", () => this.resize());
  }
  instance(
    mesh: T.InstancedMesh,
    i: number,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
    rx = 0,
    ry = 0,
    walkingGround?: Block[],
    impact = 0,
  ) {
    this.dummy.position.set(x, y, z);
    this.dummy.scale.set(sx, sy, sz);
    this.dummy.rotation.set(rx, ry, 0, "YXZ");
    if (
      walkingGround &&
      Math.abs(y - groundHeight(x, z, walkingGround)) < 0.36
    ) {
      // Sample across the stance so either foot can be on the uphill side.
      const span = 3 * sx;
      if (span > 0) {
        const left = groundHeight(x - span, z, walkingGround);
        const right = groundHeight(x + span, z, walkingGround);
        const back = groundHeight(x, z - span, walkingGround);
        const front = groundHeight(x, z + span, walkingGround);
        this.harrowNormal.set(left - right, 2 * span, back - front).normalize();
        this.harrowTilt.setFromUnitVectors(this.harrowUp, this.harrowNormal);
        this.dummy.quaternion.premultiply(this.harrowTilt);
        this.dummy.position.y = Math.max(
          y,
          (left + right) / 2,
          (back + front) / 2,
        );
      }
    }
    this.dummy.updateMatrix();
    if (impact) applyGroundedRecoil(this.dummy.matrix, impact);
    mesh.setMatrixAt(i, this.dummy.matrix);
  }
  resize() {
    this.viewportWidth = innerWidth;
    this.viewportHeight = innerHeight;
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, 1.5) *
        this.quality *
        this.adaptiveQuality.scale,
    );
    this.renderer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    // The sight ray ends at the canvas centre. HUD layers are 100dvh tall, which
    // some Android fullscreen states report taller than innerHeight; a CSS 50%
    // then drew the crosshair below the real aim point, so shots read high.
    const root = document.documentElement.style;
    root.setProperty("--view-center-x", innerWidth / 2 + "px");
    root.setProperty("--view-center-y", innerHeight / 2 + "px");
  }
  private viewportWidth = innerWidth;
  private viewportHeight = innerHeight;
  private clearFoundryWorms() {
    for (const state of this.foundryWorms.values()) state.view?.dispose();
    // A late async result sees its state is no longer in the map and disposes itself.
    this.foundryWorms.clear();
    this.foundryHeadings.clear();
  }
  private foundryHeading(
    key: string,
    heading: number,
    dt: number,
    aiming = false,
  ) {
    if (aiming) {
      this.foundryHeadings.set(key, heading);
      return heading;
    }
    const previous = this.foundryHeadings.get(key) ?? heading;
    const difference = Math.atan2(
      Math.sin(heading - previous),
      Math.cos(heading - previous),
    );
    const step =
      Math.sign(difference) *
      Math.min(
        Math.abs(difference) * (1 - Math.exp(-Math.max(0, dt) * 12)),
        Math.max(0, dt) * 4,
      );
    const projected = previous + step;
    this.foundryHeadings.set(key, projected);
    return projected;
  }
  private foundryWorm(id: number) {
    let state = this.foundryWorms.get(id);
    if (!state) {
      const pending: {
        view?: FoundryWormView;
        loading: Promise<void>;
        error?: string;
      } = { loading: Promise.resolve() };
      this.foundryWorms.set(id, pending);
      pending.loading = FoundryWormView.load(FOUNDRY_WORM_ASSET)
        .then((view) => {
          if (this.foundryWorms.get(id) !== pending) {
            view.dispose();
            return;
          }
          view.root.visible = false;
          pending.view = view;
          this.scene.add(view.root);
        })
        .catch((error) => {
          pending.error = String(error);
          console.warn("FOUNDRY ZERO unavailable; using fallback", error);
        });
      state = pending;
    }
    return state;
  }
  private foundryWarning(enemy: Enemy, blocks: Block[]) {
    for (const [part, node] of [enemy, ...(enemy.segments ?? [])].entries()) {
      if (this.foundryWarnings.count >= 640) break;
      const pose = foundryWarningPose(
        node,
        part,
        enemySize(enemy),
        this.foundryTime,
        blocks,
      );
      if (!pose) continue;
      this.instance(
        this.foundryWarnings,
        this.foundryWarnings.count++,
        pose.x,
        pose.y,
        pose.z,
        pose.width,
        pose.height,
        pose.length,
        pose.pitch,
        pose.yaw,
      );
    }
  }
  render(
    w: World | null,
    id: string,
    dt: number,
    yaw: number,
    pitch: number,
    predict?: { x: number; z: number; y?: number },
    animate = true,
    scoped = false,
    readyAim = false,
    draw = true,
    rewardPause = false,
    fieldDefeat = false,
  ) {
    if (draw && document.hidden) {
      this.framePacer.reset();
      return;
    }
    const renderDt = draw ? this.framePacer.next(dt, this.frameRate) : dt;
    if (renderDt === null && !rewardPause) return;
    dt = renderDt ?? 0;
    const local = w?.players.find((p) => p.id === id);
    const reduced =
      document.documentElement.dataset.menuReducedMotion === "true" ||
      !!this.reducedQuery?.matches;
    const visualTimeScale = hitStopTimeScale(
      this.hitStopState,
      performance.now(),
      this.hitStop,
      reduced,
    );
    dt *= visualTimeScale;
    this.feedback.begin(
      w,
      id,
      draw && animate && w?.phase === "battle" && !this.drone?.enabled,
      rewardPause,
    );
    this.frontalArmor.visible =
      !!local &&
      local.hp > 0 &&
      w?.front?.survivalBuildVersion === 1 &&
      hasFrontTradeoff(w.front.players[id]?.tradeoffs, "frontal-armor");
    if (local && this.frontalArmor.visible) {
      this.frontalArmor.position.set(local.x, (local.y ?? 0) + 0.045, local.z);
      this.frontalArmor.rotation.y = -local.yaw;
    }
    if (this.adaptiveQuality.update(dt, animate && !!local, this.frameRate))
      this.resize();
    this.combat.detail = this.quality * this.adaptiveQuality.scale;
    this.combat.reduced = reduced;
    this.combat.localPlayer = local?.id;
    this.combat.budget = this.combat.detail < 0.9 ? lowBudget : fullBudget;
    if (local) this.combat.origin.set(local.x, local.y ?? 0, local.z);
    const droneActive =
      !!this.drone?.enabled && !!local && w?.phase === "battle";
    if (this.drone) {
      this.drone.active = droneActive && animate;
      this.camera.up.set(0, 1, 0);
    }
    if (droneActive) scoped = false;
    const localAim = w && local ? cameraShot(w, local, { yaw, pitch }) : null;
    scoped = scoped && !!local && local.hp > 0 && local.swapCd <= 0;
    const held = local?.weapons[local.slot];
    const defeatShot = fieldDefeat && local && w ? fieldDefeatShot(local, mapFor(w).blocks) : undefined;
    const fov = defeatShot ? 42 : scoped
      ? scopeFov(held ? zoomOf(held.kind) : undefined)
      : NORMAL_FOV;
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    const activeMap = mapFor(w ?? {});
    this.terrainWarnings.select(activeMap.blocks);
    this.mapAssets.select(
      VIEW_MAPS.indexOf(activeMap),
      !!w && w.phase !== "lobby",
      true,
      this.quality === 1 &&
        (w?.players.length ?? 0) < 2 &&
        !this.enemyMotion.enabled,
    );
    const underground = activeMap.biome === "cave";
    const training = w?.tutorialStage ? this.tutorialLighting : undefined;
    this.caveLamp.visible = underground;
    this.caveLamp.position.set(this.cameraAnchor.x, 4, this.cameraAnchor.z);
    for (const light of this.scene.children) {
      if (light instanceof T.HemisphereLight) {
        light.intensity = training?.ambient ?? (underground ? 1.1 : 1.8);
        if (training) light.color.copy(training.fill);
        else light.color.setHex(0xd8f4fa);
      }
      if (light instanceof T.DirectionalLight) {
        light.intensity = training?.sun ?? (underground ? 0.3 : 3);
        light.castShadow = !underground;
        if (this.mapAssets.shadowDirty) light.shadow.needsUpdate = true;
      }
    }
    this.mapAssets.shadowDirty = false;
    (this.scene.fog as T.Fog).near = underground ? 12 : 70;
    (this.scene.fog as T.Fog).far = underground ? 48 : 950;
    const sky = training?.sky ?? activeMap.sky;
    this.renderer.setClearColor(sky);
    (this.scene.fog as T.Fog).color.set(sky);
    this.fps = this.fps * 0.95 + Math.min(120, 1 / Math.max(dt, 0.001)) * 0.05;
    this.frames.push(dt * 1000);
    if (this.frames.length > 600) this.frames.shift();
    if (w && w.run !== this.run) {
      this.clearDamage();
      this.projectileWarningCache.clear();
      this.clearFoundryWorms();
      this.foundryTime = w.time;
      this.run = w.run;
      this.hitStopState = emptyHitStop();
      this.playerAccentSlots.clear();
      this.lastEvent = 0;
      this.effects.length = 0;
      this.visual.clear();
      this.gait.clear();
      this.crawlerAim.clear();
      this.structures.get("crawler")?.controller.states.clear();
      this.combat.clear();
      // 敵IDは作戦ごとに振り直されるので、前の作戦の表示を引き継がない。
      this.bastion.clear();
    }
    if (w) {
      this.foundryTime += animate ? Math.max(0, Math.min(0.1, dt)) : 0;
      if (Math.abs(this.foundryTime - w.time) > 0.3) this.foundryTime = w.time;
      const aliveWorms = new Set(
        w.enemies
          .filter((e) => e.kind === "boss" && e.segments)
          .map((e) => e.id),
      );
      for (const [key, state] of this.foundryWorms)
        if (!aliveWorms.has(key)) {
          state.view?.dispose();
          this.foundryWorms.delete(key);
          this.foundryHeadings.delete(String(key));
          for (let part = 0; part < 7; part++)
            this.foundryHeadings.delete(`${key}:segment:${part}`);
        }
    } else {
      this.clearFoundryWorms();
      this.bastion.clear();
    }
    this.foundryWarnings.count = 0;
    this.defenseVisual.update(w, dt);
    this.calyxEffects.update(w);
    this.bastion.begin(w, activeMap.blocks, animate ? dt : 0);
    // 所有するGLBだけはインスタンス数とは別に描画するため、対象フレームの間だけ隠す。
    const fieldBlockers = defeatShot ? new Set<T.Object3D>() : undefined;
    const active = new Set(w?.players.map((p) => p.id));
    for (const [key, m] of this.players)
      if (!active.has(key)) {
        m.userData.disposed = true;
        disposeLocalBlink(m);
        (m.userData.trooper as StandardTrooper | undefined)?.dispose();
        this.scene.remove(m);
        this.players.delete(key);
      }
    if (w) {
      // Shots not yet drawn, per owner: the soldier is posed onto their line
      // before the tracer leaves its muzzle below.
      const shotLines = new Map<
        string,
        { x: number; y: number; z: number }[]
      >();
      for (const e of w.events) {
        if (e.id <= this.lastEvent || e.type !== "shot" || !e.owner) continue;
        const o = { x: e.x, y: e.y ?? 1.5, z: e.z },
          t = { x: e.tx ?? e.x, y: e.ty ?? o.y, z: e.tz ?? e.z };
        const length = Math.hypot(t.x - o.x, t.y - o.y, t.z - o.z);
        if (length < 1e-4) continue;
        // A projectile launch only carries a 2 m direction marker.
        const reach = length < 3 ? 30 / length : 1;
        const line = shotLines.get(e.owner) ?? [];
        line.push({
          x: o.x + (t.x - o.x) * reach,
          y: o.y + (t.y - o.y) * reach,
          z: o.z + (t.z - o.z) * reach,
        });
        shotLines.set(e.owner, line);
      }
      // One presentation clock per frame for soldiers and enemies alike.
      this.enemyMotion.beginFrame(performance.now());
      for (const [playerIndex, p] of w.players.entries()) {
        let m = this.players.get(p.id);
        // Network play: others follow the delayed snapshot timeline like enemies;
        // the local soldier, when its ground prediction is off, follows the
        // undelayed continuation. Presentation only (hits use the authority).
        const interpolated =
          this.enemyMotion.enabled && !(p.id === id && predict)
            ? p.id === id
              ? this.enemyMotion.sampleSelf(p)
              : this.enemyMotion.samplePlayer(p)
            : undefined;
        const target = p.id === id && predict ? predict : (interpolated ?? p);
        if (!m) {
          m = soldier(p.id === id ? 0xcaa25f : 0x5bbbb1);
          m.position.set(
            target.x,
            (target.y ?? 0) + (p.hp <= 0 ? 0.2 : 0),
            target.z,
          );
          this.players.set(p.id, m);
          this.scene.add(m);
        }
        if (p.id === id) {
          const opacity = invincibleOpacity(
            performance.now(),
            p.hp > 0 && (p.evade > 0 || (w.solo?.invincible ?? 0) > 0),
            this.invincibleBlink,
            reduced,
          );
          const trooper = m.userData.trooper as StandardTrooper | undefined;
          if (trooper) trooper.setBlinkOpacity(opacity);
          else setLocalBlink(m, opacity);
        }
        // Snapshot slots agree across clients; cache legacy slots by identity.
        const accentSlot =
          p.accentSlot ?? this.playerAccentSlots.get(p.id) ?? playerIndex;
        this.playerAccentSlots.set(p.id, accentSlot);
        (m.userData.trooper as StandardTrooper | undefined)?.setPlayerAccent(
          accentSlot,
        );
        const authoredGround = (
          m.userData.trooper as StandardTrooper | undefined
        )?.model.userData.soldierReferenceVersion;
        const drawn = new T.Vector3(
          target.x,
          // The new Down clip already places the body on the ground.
          (target.y ?? 0) + (p.hp <= 0 && !authoredGround ? 0.2 : 0),
          target.z,
        );
        // An interpolated soldier is already continuous: an extra chase would
        // only add lag. The local soldier keeps the short ease so switching
        // between ground prediction and the snapshot path never pops.
        if (interpolated && p.id !== id) m.position.copy(drawn);
        else m.position.lerp(drawn, 1 - Math.exp(-dt * 18));
        const cadence =
          p.id === id
            ? 0
            : local && Math.hypot(p.x - local.x, p.z - local.z) > 25
              ? 1 / 15
              : 1 / 30;
        const state = [
          w.run,
          p.hp <= 0,
          p.slot,
          p.reload > 0,
          p.evade > 0,
          p.swapCd > 0,
        ].join(":");
        m.userData.poseElapsed =
          (m.userData.poseElapsed ?? 0) + (animate ? dt : 0);
        const tutorialIdleTime =
          w.tutorialStage && p.id === id ? this.tutorialIdleTime : undefined;
        const tutorialIdle = tutorialIdleTime !== undefined;
        const shotLine = shotLines.get(p.id);
        if (shotLine && !tutorialIdle)
          (m.userData.trooper as StandardTrooper | undefined)?.aimAt(shotLine);
        const shot = !!shotLine || p.cool > (m.userData.poseCool ?? 0) + 0.025;
        // Other soldiers arrive as 20 Hz yaw snapshots: ease the drawn facing
        // between them (presentation only). A new shot snaps it to the reported
        // aim so the muzzle matches the shot. The local soldier uses the camera aim.
        // With interpolation the drawn facing follows the same delayed timeline
        // as the body, except briefly after a shot so the muzzle stays on it.
        m.userData.shotFacing = shot
          ? 0.25
          : Math.max(0, (m.userData.shotFacing ?? 0) - (animate ? dt : 0));
        const yawTarget =
          interpolated && p.id !== id && m.userData.shotFacing <= 0
            ? interpolated.yaw
            : p.yaw;
        if (m.userData.facingRun !== w.run || !animate || shot) {
          m.userData.facing = p.yaw;
          m.userData.facingRun = w.run;
        } else m.userData.facing = easeYaw(m.userData.facing, yawTarget, dt);
        const facing: number =
          p.id === id && localAim ? localAim.yaw : m.userData.facing;
        const turned = facing - (m.userData.poseFacing ?? facing);
        const updatePose =
          !animate ||
          m.userData.poseState !== state ||
          shot ||
          // The planted hip twist is relative to this rotation: a reduced pose
          // cadence would otherwise swing the feet with the body between poses.
          Math.abs(Math.atan2(Math.sin(turned), Math.cos(turned))) > 0.002 ||
          m.userData.poseElapsed + 1e-6 >= cadence;
        m.rotation.set(0, -facing, 0);
        if (updatePose) {
          // 帰投時は訓練の時計を止めたまま、新しい待機姿勢を再生する。
          const posePlayer = tutorialIdle
            ? { ...p, cool: 0, reload: 0, swapCd: 0, heavyHit: 0 }
            : p.id === id && localAim
              ? { ...p, pitch: localAim.pitch }
              : p;
          poseSoldier(
            m,
            posePlayer,
            tutorialIdle ? p.yaw : facing,
            tutorialIdleTime ?? w.time,
            tutorialIdle ? `${w.run}:tutorial-finish` : w.run,
            animate && !tutorialIdle ? m.userData.poseElapsed : 0,
            !tutorialIdle && p.id === id && (scoped || readyAim),
          );
          m.userData.poseElapsed = 0;
          m.userData.poseState = state;
          m.userData.poseCool = p.cool;
          m.userData.poseFacing = facing;
        }
        m.visible = !(scoped && p.id === id);
        const gun = m.userData.gun as T.Group;
        if (!m.userData.trooper)
          gun.scale.setScalar(
            { rocket: 1.7, shotgun: 1.2, rifle: 1 }[
              poseOf(p.weapons[p.slot].kind)
            ],
          );
      }
      this.houndVisualInputs.length = 0;
      for (const inputs of this.structureInputs.values()) inputs.length = 0;
      let ai = 0;
      this.bossBody.count = 0;
      let hi = 0;
      let ri = 0,
        bodyCount = 0;
      // 近接で倒れたとき、兵士とカメラの間だけを描画から除く。World/当たり判定に書かない。
      const visibleEnemies = w.tutorialStage ? [] : defeatShot
        ? w.enemies.filter(e => {
            if (!unitOccludesDefeatShot(defeatShot, e, 1.25 + 1.9 * enemySize(e))) return true;
            const root = e.segments && this.foundryWorms.get(e.id)?.view?.root;
            if (root?.visible) fieldBlockers?.add(root);
            return false;
          })
        : w.enemies;
      this.gait.beginFrame();
      for (const [kind, mesh] of this.enemies) {
        let n = 0;
        for (const authority of visibleEnemies.filter((e) => e.kind === kind)) {
          const e = this.enemyMotion.sample(authority);
          const impact = impactPulse(e, reduced);
          const foundryAttack = e.foundry?.attack;
          const landing =
            foundryAttack?.kind === "foundry-leap"
              ? foundryAttack.to
              : undefined;
          const key = String(e.id),
            v = this.visual.get(key) ?? new T.Vector3(e.x, e.y, e.z);
          const previousHoundX = v.x,
            previousHoundZ = v.z;
          if (this.enemyMotion.enabled) v.set(e.x, e.y, e.z);
          else v.lerp(new T.Vector3(e.x, e.y, e.z), 1 - Math.exp(-dt * 12));
          // Walk/idle from the drawn speed (not per-frame distance), with a
          // short stop hold: solo lerp and network interpolation alike.
          const moving = this.gait.update(
            key,
            e.kind,
            Math.hypot(v.x - previousHoundX, v.z - previousHoundZ),
            animate ? dt : 0,
          );
          if (kind === "bastion" && this.bastion.ready) {
            v.y = e.y;
            this.visual.set(key, v);
            // GLB表示に置き換え、簡易形状のインスタンスは描かない。
            if (this.bastion.place(e, v, w.time, animate ? dt : 0)) continue;
          }
          if (e.kind === "boss" && e.segments) {
            const snapOmega = !!e.omega || this.omegaVisual.has(e.id);
            if (e.omega) this.omegaVisual.add(e.id);
            else this.omegaVisual.delete(e.id);
            if (snapOmega || e.pulseAim) v.set(e.x, e.y, e.z);
            const foundry = this.foundryWorm(e.id);
            if (foundry.view) {
              const projected: Enemy = {
                ...e,
                x: v.x,
                y: e.y,
                z: v.z,
                heading: this.foundryHeading(
                  key,
                  e.heading ?? 0,
                  animate ? dt : 0,
                  !!e.pulseAim,
                ),
                segments: e.segments.map((segment, index) => {
                  const segmentKey = `${e.id}:segment:${index}`;
                  const position =
                    this.visual.get(segmentKey) ??
                    new T.Vector3(segment.x, segment.y, segment.z);
                  if (this.enemyMotion.enabled)
                    position.set(segment.x, segment.y, segment.z);
                  else
                    position.lerp(
                      new T.Vector3(segment.x, segment.y, segment.z),
                      1 - Math.exp(-dt * 12),
                    );
                  position.y = segment.y;
                  if (snapOmega || segment.pulseAim)
                    position.set(segment.x, segment.y, segment.z);
                  this.visual.set(segmentKey, position);
                  return {
                    ...segment,
                    x: position.x,
                    y: position.y,
                    z: position.z,
                    heading: this.foundryHeading(
                      segmentKey,
                      segment.heading ?? 0,
                      animate ? dt : 0,
                      !!segment.pulseAim,
                    ),
                  };
                }),
              };
              this.visual.set(key, v);
              foundry.view.update(projected, this.foundryTime, (x, z) =>
                groundHeight(x, z, activeMap.blocks),
              );
              this.foundryWarning(e, activeMap.blocks);
              continue;
            }
            this.foundryWarning(e, activeMap.blocks);
          }
          if (kind === "crawler" && this.houndDebug?.motion)
            this.houndVisualInputs.push({
              id: e.id,
              moving:
                moving &&
                e.active !== false &&
                (e.kind === "crawler" ? !(e.wind > 0) : !e.wind),
              wind: e.wind,
              cool: e.cool,
              distance: Math.hypot(v.x - previousHoundX, v.z - previousHoundZ),
            });
          const inputs = this.structureInputs.get(kind as StructureVisualKind);
          if (inputs && !e.segments)
            inputs.push({
              slot: n,
              modelScale: e.kind === "boss" ? enemySize(e) : undefined,
              pleat: e.pleat,
              impact,
              calyx: e.calyx,
              harrow: e.harrow,
              harrowAirborne: e.harrowAirborne,
              foundryAttack,
              worldTime: w.time,
              id: e.id,
              moving:
                moving &&
                e.active !== false &&
                (e.kind === "crawler" || e.kind === "boss"
                  ? e.wind <= 0
                  : !e.wind),
              wind: e.wind,
              cool: e.cool,
              distance: Math.hypot(v.x - previousHoundX, v.z - previousHoundZ),
              leap:
                e.kind === "spider" && (e.jump ?? 0) > 0
                  ? Math.min(1, e.jump! / 0.9)
                  : undefined,
            });
          if (landing && foundryAttack?.phase === "recovery")
            v.set(landing.x, landing.y, landing.z);
          else if ((e.perch ?? 0) > 0) v.set(e.x, e.y, e.z);
          else if (e.kind !== "hornet" && !(e.jump ?? 0)) v.y = e.y;
          if (kind === "ant" || kind === "crawler") {
            (
              mesh.geometry.getAttribute("stride") as T.InstancedBufferAttribute
            ).setX(
              n,
              moving &&
                e.active !== false &&
                (e.kind === "crawler" ? !(e.wind > 0) : !e.wind)
                ? 1
                : 0,
            );
            mesh.geometry.getAttribute("stride").needsUpdate = true;
            mesh.userData.gaitClock.value = this.foundryTime;
            (
              mesh.geometry.getAttribute("charge") as T.InstancedBufferAttribute
            ).setX(n, e.wind > 0 ? 1 - e.wind / 0.45 : 0);
            mesh.geometry.getAttribute("charge").needsUpdate = true;
          }
          if (kind === "hornet") {
            (
              mesh.geometry.getAttribute("flight") as T.InstancedBufferAttribute
            ).setX(n, (e.perch ?? 0) > 0 ? 0 : 1);
            mesh.geometry.getAttribute("flight").needsUpdate = true;
            mesh.userData.wingClock.value = this.foundryTime;
          }
          if (kind === "boss") {
            (
              mesh.geometry.getAttribute("unfold") as T.InstancedBufferAttribute
            ).setX(n, e.phase === 3 && e.wind > 0 ? 1 : 0);
            mesh.geometry.getAttribute("unfold").needsUpdate = true;
          }
          this.visual.set(key, v);
          let crawlerAttacking = false;
          let crawlerAttackYaw: number | undefined;
          if (e.kind === "crawler") {
            const prior = this.crawlerAim.get(e.id);
            const valid = prior && prior.time <= w.time;
            const fired =
              valid &&
              e.wind <= 0 &&
              e.cool > 0.85 &&
              e.cool > prior.cool + 0.4;
            const until =
              e.active === false
                ? 0
                : fired
                  ? w.time + Math.max(0, 0.75 - (1.2 - e.cool))
                  : valid
                    ? prior.until
                    : 0;
            crawlerAttacking =
              e.active !== false && (e.wind > 0 || w.time < until);
            // Hold a direction, not the old target point: movement can cross that point
            // during recovery, which would otherwise turn the whole model backwards.
            const yaw =
              valid &&
              crawlerAttacking &&
              (prior.wind > 0 || (!fired && w.time < prior.until))
                ? prior.yaw
                : Math.atan2(e.tx - e.x, -(e.tz - e.z));
            if (crawlerAttacking) crawlerAttackYaw = yaw;
            this.crawlerAim.set(e.id, {
              cool: e.cool,
              time: w.time,
              until,
              wind: e.wind,
              yaw,
            });
          }
          const t =
            e.wind > 0 || crawlerAttacking
              ? { x: e.tx, z: e.tz }
              : w.players.find(
                  (p) => p.id === e.targetId && p.hp > 0 && p.connected,
                );
          const ya =
            (foundryAttack ? Math.PI - foundryAttack.yaw : undefined) ??
            (e.calyx ? Math.PI - e.calyx.yaw : undefined) ??
            ((e.kind === "calyx" || e.kind === "harrow") &&
            e.heading !== undefined
              ? Math.PI - e.heading
              : undefined) ??
            crawlerAttackYaw ??
            (e.segments && e.heading !== undefined
              ? Math.PI - e.heading
              : (e.perch ?? 0) > 0
                ? (e.wallYaw ?? 0)
                : t
                  ? Math.atan2(t.x - e.x, -(t.z - e.z))
                  : 0);
          this.instance(
            mesh,
            n,
            v.x +
              ((e.perch ?? 0) > 0
                ? Math.sin(ya) * (ENEMIES[e.kind].radius - 0.15)
                : 0),
            v.y +
              (e.kind === "hornet" && !(e.perch ?? 0) && e.y > 0
                ? Math.sin(this.foundryTime * 2 + e.id) * 0.08
                : 0),
            v.z -
              ((e.perch ?? 0) > 0
                ? Math.cos(ya) * (ENEMIES[e.kind].radius - 0.15)
                : 0),
            e.partHp === 0 ? 0 : enemySize(e),
            e.partHp === 0 ? 0 : enemySize(e),
            e.partHp === 0 ? 0 : enemySize(e),
            (e.perch ?? 0) > 0 ? Math.PI / 2 : 0,
            -ya,
            e.kind === "harrow" && !e.harrowAirborne && !e.harrow
              ? activeMap.blocks
              : undefined,
            crawlerAttacking ? 0 : impact,
          );
          const normalColor =
            (e.fabrication ?? 0) > 0
              ? 0x65edff
              : e.wind > 0
                ? e.kind === "hornet" && e.wind > 0.4
                  ? 0xffce68
                  : 0xff8866
                : 0xffffff;
          mesh.setColorAt(
            n++,
            e.hurt > 0
              ? hitFlashColor(normalColor, this.hitFlash)
              : new T.Color(normalColor),
          );
          if (e.segments) {
            let previous = e;
            for (const [index, segment] of e.segments.entries()) {
              if (segment.partHp === 0) {
                previous = { ...e, ...segment };
                continue;
              }
              // A severed body remains a body in the fallback, too.
              const front = false;
              const segmentKey = `${e.id}:segment:${index}`;
              const position =
                this.visual.get(segmentKey) ??
                new T.Vector3(segment.x, segment.y, segment.z);
              if (this.enemyMotion.enabled)
                position.set(segment.x, segment.y, segment.z);
              else
                position.lerp(
                  new T.Vector3(segment.x, segment.y, segment.z),
                  1 - Math.exp(-dt * 12),
                );
              this.visual.set(segmentKey, position);
              const angle = Math.atan2(
                previous.x - segment.x,
                previous.z - segment.z,
              );
              this.instance(
                front ? mesh : this.bossBody,
                front ? n : bodyCount,
                position.x,
                position.y + (front ? 0.35 : 0),
                position.z,
                (front ? 0.55 : 0.92) * enemySize(e),
                (front ? 0.55 : 0.95) * enemySize(e),
                (front ? 0.55 : 0.92) * enemySize(e),
                0,
                (segment.heading ?? angle) + Math.PI,
              );
              (front ? mesh : this.bossBody).setColorAt(
                front ? n++ : bodyCount++,
                e.hurt > 0
                  ? hitFlashColor(0xc98f6a, this.hitFlash)
                  : new T.Color(0xc98f6a),
              );
              previous = { ...e, ...segment };
            }
          }
          for (const node of e.segments ? [] : [e]) {
            if (
              node.pulseAim &&
              node.partHp !== 0 &&
              redWarningDuringWind(
                (node.acidAt ?? w.time) - w.time,
                FOUNDRY_LASER_WARNING,
              )
            )
              this.instance(
                this.rings,
                ri++,
                node.pulseAim.x,
                0.08,
                node.pulseAim.z,
                1,
                1,
                1,
                -Math.PI / 2,
              );
          }
          const attackWind =
            e.kind === "ant"
              ? 0.8
              : e.kind === "spider" || e.kind === "crawler"
                ? STRUCTURE_TIMING.crawler.wind
                : e.kind === "spitter" ||
                    e.kind === "hornet" ||
                    e.kind === "boss"
                  ? STRUCTURE_TIMING[e.kind].wind
                  : 0;
          // RAY tracks until 0.4 s before firing; only then is its lane committed.
          const redWarning = redWarningDuringWind(
            e.wind,
            e.kind === "hornet" ? 0.8 : attackWind,
          );
          const rangedAnt =
            e.kind === "ant" && Math.hypot(e.tx - e.x, e.tz - e.z) > 2.5;
          if (redWarning && e.kind === "crawler") {
            const strike = pleatStrike(e, activeMap.blocks);
            const warningLift =
              supportHeight(e.x, e.z, activeMap.blocks, e.y) -
              groundHeight(e.x, e.z, activeMap.blocks);
            this.instance(
              this.houndWarnings,
              hi++,
              e.x,
              warningLift + 0.09,
              e.z,
              1,
              1,
              1,
              -Math.PI / 2,
              Math.atan2(-(e.tx - e.x), -(e.tz - e.z)),
            );
            if (strike.travel > 0) {
              this.instance(
                this.houndWarnings,
                hi++,
                e.x + strike.dx * strike.travel,
                warningLift + 0.09,
                e.z + strike.dz * strike.travel,
                1,
                1,
                1,
                -Math.PI / 2,
                Math.atan2(-strike.dx, -strike.dz),
              );
              const center = strike.travel / 2 + PLEAT_STRIKE.radius / 2;
              if (ai < this.aimWarnings.instanceMatrix.count) {
                this.instance(
                  this.aimWarnings,
                  ai,
                  e.x + strike.dx * center,
                  e.y + 0.08,
                  e.z + strike.dz * center,
                  PLEAT_STRIKE.halfWidth * 2,
                  0.02,
                  strike.travel,
                  0,
                  Math.atan2(strike.dx, strike.dz),
                );
                this.aimWarnings.setColorAt(ai++, new T.Color(0xff7755));
              }
            }
          } else if (
            redWarning &&
            (e.kind === "spitter" || e.kind === "hornet" || rangedAnt)
          ) {
            const color = new T.Color(0xff4054);
            const key = [e.kind, e.x, e.y, e.z, e.tx, e.ty, e.tz].join(":");
            let cached = this.projectileWarningCache.get(e.id);
            if (!cached || cached.key !== key) {
              cached = {
                key,
                paths: projectileWarningPaths(e, activeMap.blocks),
              };
              this.projectileWarningCache.set(e.id, cached);
            }
            for (const path of cached.paths) {
              for (let i = 1; i < path.length; i++) {
                if (ai >= this.aimWarnings.instanceMatrix.count) break;
                const from = path[i - 1],
                  to = path[i];
                const dx = to.x - from.x;
                const dy = to.y - from.y;
                const dz = to.z - from.z;
                const horizontal = Math.hypot(dx, dz);
                this.instance(
                  this.aimWarnings,
                  ai,
                  (from.x + to.x) / 2,
                  (from.y + to.y) / 2,
                  (from.z + to.z) / 2,
                  0.32,
                  0.32,
                  Math.hypot(dx, dy, dz),
                  -Math.atan2(dy, horizontal),
                  Math.atan2(dx, dz),
                );
                this.aimWarnings.setColorAt(ai++, color);
              }
            }
          } else if (
            (landing && foundryAttack?.phase !== "recovery") ||
            (redWarning && e.kind !== "calyx" && e.kind !== "harrow")
          ) {
            const rad = landing
              ? FOUNDRY_ATTACKS.leap.radius
              : e.kind === "boss"
                ? FOUNDRY_ATTACKS.burst.radius
                : e.kind === "spitter"
                  ? 2
                  : 2.5;
            const wx = landing?.x ?? (e.kind === "boss" ? e.tx : e.x);
            const wz = landing?.z ?? (e.kind === "boss" ? e.tz : e.z);
            const warningLift =
              supportHeight(
                wx,
                wz,
                activeMap.blocks,
                landing?.y ?? (e.kind === "boss" ? (e.ty ?? 0) : e.y),
              ) - groundHeight(wx, wz, activeMap.blocks);
            this.instance(
              this.rings,
              ri++,
              wx,
              warningLift + 0.08,
              wz,
              rad,
              rad,
              1,
              -Math.PI / 2,
            );
          }
        }
        if (kind === "bastion") this.bastion.end(w);
        this.bossBody.count = bodyCount;
        syncDynamicInstances(this.bossBody);
        if (this.bossBody.instanceColor)
          this.bossBody.instanceColor.needsUpdate = true;
        mesh.count = n;
        syncDynamicInstances(mesh);
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      this.aimWarnings.count = ai;
      (this.aimWarnings.material as T.MeshBasicMaterial).opacity =
        predictionOpacity(0.7, this.predictionLine);
      (this.houndWarnings.material as T.MeshBasicMaterial).opacity =
        predictionOpacity(0.3, this.predictionLine);
      (this.rings.material as T.MeshBasicMaterial).opacity = predictionOpacity(
        0.75,
        this.predictionLine,
      );
      syncDynamicInstances(this.aimWarnings);
      if (this.aimWarnings.instanceColor)
        this.aimWarnings.instanceColor.needsUpdate = true;
      this.houndWarnings.count = hi;
      syncDynamicInstances(this.houndWarnings);
      this.rings.count = ri;
      this.omegaWarning.update(w.enemies, w.time);
      syncDynamicInstances(this.rings);
      let projectileCount = 0,
        laserCount = 0;
      w.projectiles.forEach((q) => {
        if (q.style === "laser") {
          if (laserCount >= this.foundryLasers.instanceMatrix.count) return;
          const length = Math.max(0.001, Math.hypot(q.dx, q.dy, q.dz));
          const x = q.x - (q.dx / length) * 0.6,
            y = q.y - (q.dy / length) * 0.6,
            z = q.z - (q.dz / length) * 0.6;
          const pitch = -Math.atan2(q.dy, Math.hypot(q.dx, q.dz)),
            yaw = Math.atan2(q.dx, q.dz);
          this.instance(
            this.foundryLasers,
            laserCount,
            x,
            y,
            z,
            0.055,
            0.055,
            1.2,
            pitch,
            yaw,
          );
          this.instance(
            this.foundryLaserGlow,
            laserCount++,
            x,
            y,
            z,
            0.17,
            0.17,
            1.3,
            pitch,
            yaw,
          );
          return;
        }
        // Defensive bound for an invalid snapshot; all accepted rounds fit.
        if (projectileCount >= this.projectiles.instanceMatrix.count) return;
        const i = projectileCount++;
        const orb = q.style === "bastion";
        this.instance(
          this.projectiles,
          i,
          q.x,
          q.y,
          q.z,
          q.rocket ? 0.2 : q.style === "stake" ? 0.07 : orb ? 0.3 : 0.24,
          q.rocket ? 0.2 : q.style === "stake" ? 0.07 : orb ? 0.3 : 0.19,
          q.rocket ? 0.65 : q.style === "stake" ? 0.85 : orb ? 0.42 : 0.3,
          -Math.atan2(q.dy, Math.hypot(q.dx, q.dz)),
          Math.atan2(q.dx, q.dz),
        );
        this.projectiles.setColorAt(
          i,
          new T.Color(
            q.style === "pollen"
              ? 0xc3a443
              : q.style === "bastion"
                ? 0xff5a2e
                : q.rocket
                  ? 0xffbc77
                  : q.owner === "enemy"
                    ? 0x65edff
                    : 0xa5e568,
          ),
        );
      });
      this.projectiles.count = projectileCount;
      this.foundryLasers.count = this.foundryLaserGlow.count = laserCount;
      syncDynamicInstances(this.projectiles);
      if (this.projectiles.instanceColor)
        this.projectiles.instanceColor.needsUpdate = true;
      let weaponCount = 0,
        healCount = 0,
        powderCount = 0;
      for (const d of w.drops.filter((d) => d.owner === id)) {
        const mesh =
          d.type === "heal"
            ? this.healDrops
            : d.type === "powder"
              ? this.powderDrops
              : this.drops;
        const i =
          d.type === "heal"
            ? healCount++
            : d.type === "powder"
              ? powderCount++
              : weaponCount++;
        if (i >= mesh.instanceMatrix.count) continue;
        const pos = w.solo ? dropAt(w, d) : { x: d.x, z: d.z, jump: 0 };
        this.instance(
          mesh,
          i,
          pos.x,
          groundHeight(pos.x, pos.z, activeMap.blocks) +
            1 +
            pos.jump +
            Math.sin(w.time * 3) * 0.12,
          pos.z,
          1,
          1,
          1,
          0,
          w.time * 0.7,
        );
      }
      this.drops.count = Math.min(weaponCount, this.drops.instanceMatrix.count);
      this.healDrops.count = Math.min(
        healCount,
        this.healDrops.instanceMatrix.count,
      );
      this.powderDrops.count = Math.min(
        powderCount,
        this.powderDrops.instanceMatrix.count,
      );
      syncDynamicInstances(this.drops);
      syncDynamicInstances(this.healDrops);
      syncDynamicInstances(this.powderDrops);
      for (const e of w.events.filter((e) => e.id > this.lastEvent)) {
        if (
          animate &&
          !rewardPause &&
          e.owner === id &&
          isHitStopEvent(e.type)
        )
          this.hitStopState = triggerHitStop(
            this.hitStopState,
            performance.now(),
            this.hitStop,
            reduced,
          );
        this.lastEvent = Math.max(this.lastEvent, e.id);
        this.feedback.observe(e, w);
        const shooter = e.owner ? this.players.get(e.owner) : undefined;
        const trooper = shooter?.userData.trooper as
          StandardTrooper | undefined;
        const buddy =
          e.owner && e.type === "burst" && e.buddyEffect
            ? w.buddies?.entries[e.owner]
            : undefined;
        const kind = buddy?.buddyId;
        this.combat.event(
          e,
          shooter?.position,
          // Real soldier model: tracer and flash leave the drawn muzzle.
          trooper ? (out) => trooper.muzzle(out) : undefined,
          kind === "tatara" || kind === "hitomi" || kind === "shizuku"
            ? {
                kind,
                landing:
                  kind === "tatara" && e.owner
                    ? this.buddies?.tataraImpact(e.owner, buddy?.skillStartedAt)
                    : undefined,
              }
            : undefined,
          e.owner ? w.front?.players[e.owner]?.levels : undefined,
        );
        if (e.type === "kill") {
          for (
            let n = 0;
            n < killParticleCount(this.killParticles, this.combat.reduced) &&
            this.effects.length < debrisLimit;
            n++
          )
            this.effects.push({
              x: e.x + (Math.random() - 0.5) * 2,
              y: e.y + Math.random() * 2,
              z: e.z + (Math.random() - 0.5) * 2,
              life: debrisLife,
              size: 0.5,
            });
        }
        if (e.type === "hit" && e.guard)
          this.bastion.spark(
            e,
            e.owner ? this.players.get(e.owner)?.position : undefined,
          );
        if (e.type === "hit" && e.amount && this.damageNumbers !== "off") {
          const mine = e.owner === id;
          if (mine || this.damageNumbers === "all")
            this.showDamage(e.x, e.y, e.z, e.amount, mine);
        }
        // Healing is never hidden by the damage-number setting: it is the only
        // confirmation the support player gets that the shot did anything.
        if (e.type === "heal" && e.amount)
          this.showDamage(e.x, e.y, e.z, e.amount, e.owner === id, true);
        if (e.owner === id || e.type === "down") this.onSound(e.type);
      }
      const p = w.players.find((p) => p.id === id);
      if (p) {
        // Keep the third-person camera anchored to the visual player position.
        // The world updates at 20 Hz; anchoring the camera to the un-smoothed
        // simulation position made the character visibly shake beneath it.
        const rendered = this.players.get(id);
        const pos = rendered
          ? {
              x: rendered.position.x,
              y: rendered.position.y,
              z: rendered.position.z,
            }
          : (predict ?? p);
        this.cameraAnchor.x = pos.x;
        this.cameraAnchor.z = pos.z;
        const { camera } = aimCamera(pos, { yaw, pitch }, mapFor(w).blocks);
        this.camera.position.set(camera.x, camera.y, camera.z);
        // Both ends of the view must use the same interpolated position.
        // A simulation-tick target makes nearby ground jerk while moving.
        const visualAim = cameraShot(w, { ...p, ...pos }, { yaw, pitch });
        this.camera.lookAt(
          visualAim.target.x,
          visualAim.target.y,
          visualAim.target.z,
        );
        this.defenseVisual.camera(w, this.camera);
        if (droneActive) this.drone!.apply(this.camera, pos, dt, animate);
        if (defeatShot) {
          this.camera.position.copy(defeatShot.eye);
          this.camera.lookAt(defeatShot.target.x, defeatShot.target.y, defeatShot.target.z);
        }
      }
    } else {
      this.run = "";
      this.lastEvent = 0;
      this.visual.clear();
      this.gait.clear();
      this.crawlerAim.clear();
      this.structures.get("crawler")?.controller.states.clear();
      this.effects.length = 0;
      this.clearDamage();
      this.houndVisualInputs.length = 0;
      for (const inputs of this.structureInputs.values()) inputs.length = 0;
      this.cameraAnchor.x = this.cameraAnchor.z = 0;
      for (const mesh of this.enemies.values()) mesh.count = 0;
      this.bossBody.count = 0;
      this.foundryLasers.count = this.foundryLaserGlow.count = 0;
      this.aimWarnings.count =
        this.houndWarnings.count =
        this.rings.count =
        this.healDrops.count =
        this.powderDrops.count =
          0;
      this.drops.count = this.projectiles.count = 0;
      this.camera.position.set(8, 5.5, 30);
      this.camera.lookAt(-4, 2, -20);
    }
    if (!w) {
      this.combat.clear();
      this.omegaWarning.update([], 0);
    }
    this.combat.update(animate ? dt : 0, this.camera);
    if (w && animate)
      this.combat.trails(
        w.projectiles.filter((q) => q.style !== "laser"),
        dt,
      );
    for (const beam of [
      this.foundryWarnings,
      this.foundryLasers,
      this.foundryLaserGlow,
    ])
      syncDynamicInstances(beam);
    this.effects.forEach((e, i) => {
      const age = debrisLife - e.life;
      e.life = Math.max(0, e.life - (animate ? dt : 0));
      const next = debrisLife - e.life;
      const angle = (e.angle ??= i * 2.399963);
      const spread = reduced
        ? 0
        : (Math.exp(-age * 6) - Math.exp(-next * 6)) * 1.45;
      e.x += Math.cos(angle) * spread;
      e.z += Math.sin(angle) * spread;
      if (!reduced)
        e.y += (next - age) * (3.6 + Math.sin(angle) - 9.8 * (age + next));
      const spin = reduced ? 0 : next * 13;
      this.instance(
        this.particles,
        i,
        e.x,
        e.y,
        e.z,
        e.size * e.life * 0.62,
        e.size * e.life * 1.35,
        e.size * e.life * 0.45,
        angle + spin,
        spin,
      );
    });
    this.particles.count = this.effects.length;
    syncDynamicInstances(this.particles);
    this.effects = this.effects.filter((e) => e.life > 0);
    this.drawDamage(dt);
    this.feedback.draw(this.damageLayer, reduced, this.comboMotion);
    for (const [kind, debug] of this.enemyGlbDebug)
      debug.sync(this.enemies.get(kind as Enemy["kind"])!);
    this.houndDebug?.sync(
      this.enemies.get("crawler")!,
      w ? this.houndVisualInputs : [],
      animate ? dt : 0,
    );
    this.structures
      .get("crawler")
      ?.setSurroundings(this.camera.position, mapFor(w ?? {}).blocks);
    const lodScale = lodDistanceScale(this.camera.fov, NORMAL_FOV);
    for (const motion of this.structures.values()) {
      motion.lodEnabled = this.lodEnabled;
      motion.setLodViewer(this.camera.position, lodScale);
    }
    for (const [kind, motion] of this.structures)
      motion.sync(
        this.enemies.get(kind)!,
        w ? this.structureInputs.get(kind)! : [],
        animate ? dt : 0,
      );
    this.harrowEffects.update(
      w,
      this.structures.get("harrow")?.batch,
      this.structureInputs.get("harrow"),
    );
    for (const id of this.crawlerAim.keys()) {
      if (!w?.enemies.some((e) => e.kind === "crawler" && e.id === id))
        this.crawlerAim.delete(id);
    }
    this.spawnEffects.update(w, dt, animate, this.camera);
    const pollenHaze = this.calyxEffects.haze(w, this.camera.position);
    if (pollenHaze > 0) {
      const fog = this.scene.fog as T.Fog;
      fog.near = T.MathUtils.lerp(fog.near, Math.min(fog.near, 6), pollenHaze);
      fog.far = T.MathUtils.lerp(fog.far, Math.min(fog.far, 90), pollenHaze);
      fog.color.lerp(new T.Color(0xb8ad78), pollenHaze * 0.2);
    }
    if (!this.buddyReview && (w?.buddies || this.buddies)) {
      if (!w || w.run !== this.buddyPreparationRun)
        this.buddyPreparationRun = "";
      this.buddies ??= new BuddyVisuals(this.scene);
      this.buddies.squashLevel = this.buddySquash;
      this.buddies.update(
        w,
        Object.entries(w?.buddies?.entries ?? {}).map(([owner, b]) => ({
          key: owner,
          owner,
          kind: b.buddyId,
        })),
        animate ? dt : 0,
        this.players,
        undefined,
        !!w && w.run === this.buddyPreparationRun,
      );
    }
    this.combat.updateBuddySkills(w, this.buddies, this.visual, this.camera);
    this.buddyReview?.update(w, id, animate ? dt : 0);
    if (draw && visualTimeScale > 0) {
      const began = this.buddyReview ? performance.now() : 0;
      // 大きな相棒も手前を覆う場合だけこの1枚の描画から外し、直後に元へ戻す。
      if (defeatShot && fieldBlockers) {
        if (this.buddies) for (const { root } of this.buddies.entries.values()) {
          if (root.visible && occludesDefeatShot(defeatShot, root.position, 3.4)) fieldBlockers.add(root);
        }
        for (const root of fieldBlockers) root.visible = false;
        try { this.renderer.render(this.scene, this.camera); }
        finally { for (const root of fieldBlockers) root.visible = true; }
      } else this.renderer.render(this.scene, this.camera);
      this.buddyReview?.afterRender(performance.now() - began);
    }
    this.drawCalls = this.renderer.info.render.calls;
    return true;
  }
  /** 種族ごとの近/遠の描画個体数（計測・デバッグ表示用）。 */
  lodStats() {
    return Object.fromEntries(
      [...this.structures].map(([kind, motion]) => [
        kind,
        motion.detailCounts(),
      ]),
    );
  }
}
