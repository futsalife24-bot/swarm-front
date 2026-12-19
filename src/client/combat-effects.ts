import { cleanCapture } from "./clean-capture";
import { hasImpactPose } from "./combat-reaction";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { FrontElement } from "../shared/front-elements";
import type {
  FrontPlayerCombat,
  FrontShotVisual,
} from "../shared/front-combat";
import type { Event, Projectile, World } from "../shared/game";
import { pixelImpactTextures } from "./pixel-impact";
import type { GameFeelLevel } from "./environment-preferences";
import { gameFeelScale, landingDustValues } from "./game-feel-settings";
import { pixelDustTexture, pixelFireTexture } from "./pixel-particles";
import { pixelFxFrame } from "./pixelfx-atlas";
import type { BuddyVisuals } from "./buddy-visuals";
import { BuddySkillEffects } from "./buddy-skill-effects";

const sphere = new T.IcosahedronGeometry(1, 1);
const blastSphere = new T.SphereGeometry(1, 32, 20);
const ring = new T.RingGeometry(0.97, 1, 64);
const tataraWave = new T.RingGeometry(0.925, 1, 48);
// A broken rim and eight tapering slivers in a single mesh. The open center
// leaves nearby enemies and the next target visible even in a chain.
const fracture = (() => {
  const vertices: number[] = [];
  const point = (a: number, r: number) =>
    vertices.push(Math.cos(a) * r, Math.sin(a) * r, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + 0.15;
    point(a - 0.065, 0.62);
    point(a, i % 2 ? 1.05 : 1.35);
    point(a + 0.065, 0.62);
    for (let j = 0; j < 4; j++) {
      const b = a + 0.12 + 0.13 * j;
      point(b, 0.72);
      point(b, 0.79);
      point(b + 0.13, 0.79);
      point(b, 0.72);
      point(b + 0.13, 0.79);
      point(b + 0.13, 0.72);
    }
  }
  return new T.BufferGeometry().setAttribute(
    "position",
    new T.Float32BufferAttribute(vertices, 3),
  );
})();
// Slim but long: reads as a fast round without covering the target.
const slugRadius = 0.04;
const slug = new T.CapsuleGeometry(slugRadius, 0.82, 2, 6);
const arc = new T.CylinderGeometry(0.035, 0.035, 1, 4);
const cloud = new T.PlaneGeometry(2, 2);
const up = new T.Vector3(0, 1, 0);
const elementColor = { fire: 0xff7a1a, ice: 0x7fe9ff, lightning: 0xc99bff };
const coreColor = { fire: 0xffdc83, ice: 0xffffff, lightning: 0xffffff };
const crystal = new T.OctahedronGeometry(1);
const zigzag = mergeGeometries(
  [
    [-0.12, -0.5, 0.12, -0.16],
    [0.12, -0.16, -0.12, 0.16],
    [-0.12, 0.16, 0.12, 0.5],
  ].map(([ax, ay, bx, by]) => {
    const segment = new T.CylinderGeometry(
      0.035,
      0.035,
      Math.hypot(bx - ax, by - ay),
      4,
    );
    return segment
      .rotateZ(-Math.atan2(bx - ax, by - ay))
      .translate((ax + bx) / 2, (ay + by) / 2, 0);
  }),
);
const elementParticle = {
  fire: sphere.clone().scale(0.28, 0.5, 0.28),
  ice: crystal.scale(0.45, 1, 0.45),
  lightning: zigzag,
};

function coloredGeometry(geometry: T.BufferGeometry, hex: number) {
  if (geometry.index) geometry = geometry.toNonIndexed();
  const color = new T.Color(hex);
  const colors = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
  return geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
}

function elementHead(element: FrontElement, shell: T.BufferGeometry) {
  const core = slug.clone().scale(0.4, 0.6, 0.4);
  return mergeGeometries([
    coloredGeometry(shell, elementColor[element]),
    coloredGeometry(core, coreColor[element]),
  ]);
}

const elementBullet = {
  fire: elementHead(
    "fire",
    new T.LatheGeometry(
      [
        new T.Vector2(0, -0.45),
        new T.Vector2(slugRadius * 0.56, -0.2),
        new T.Vector2(slugRadius, 0.12),
        new T.Vector2(slugRadius, 0.25),
        new T.Vector2(slugRadius * 0.63, 0.36),
        new T.Vector2(0, 0.45),
      ],
      8,
    ),
  ),
  ice: elementHead(
    "ice",
    new T.OctahedronGeometry(1).scale(slugRadius, 0.45, slugRadius),
  ),
  lightning: elementHead("lightning", zigzag.clone().scale(0.25, 0.9, 0.25)),
};

function muzzleStar(
  element: FrontElement,
  rays: number,
  inner: number,
  phase: number,
) {
  const shape = new T.Shape();
  for (let i = 0; i < rays * 2; i++) {
    const a = phase + (i * Math.PI) / rays;
    const r = i % 2 ? inner : 1;
    if (i === 0) shape.moveTo(Math.cos(a), Math.sin(a));
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const raysGeometry = new T.ShapeGeometry(shape);
  return mergeGeometries([
    coloredGeometry(raysGeometry, elementColor[element]),
    coloredGeometry(
      raysGeometry.clone().scale(inner, inner, 1),
      coreColor[element],
    ),
  ]);
}
const elementMuzzle = {
  fire: muzzleStar("fire", 4, 0.28, 0),
  ice: muzzleStar("ice", 6, 0.22, Math.PI / 6),
  lightning: muzzleStar("lightning", 5, 0.14, Math.PI / 4),
};

// 細い発光芯と割れた路面色を、面を埋めず一枚にまとめる。
const tataraCracks = mergeGeometries(
  [
    [
      [-0.22, 0.05],
      [-0.65, -0.13],
      [-0.98, 0.04],
      [-1.34, -0.19],
      [-1.7, -0.12],
    ],
    [
      [-0.98, 0.04],
      [-1.12, 0.32],
      [-1.43, 0.45],
    ],
    [
      [-0.22, 0.05],
      [0.26, -0.11],
      [0.69, 0.07],
      [1.1, -0.18],
      [1.62, -0.09],
    ],
    [
      [0.26, -0.11],
      [0.38, -0.46],
      [0.81, -0.65],
    ],
    [
      [0.69, 0.07],
      [0.74, 0.34],
      [1.16, 0.52],
    ],
    [
      [-0.22, 0.05],
      [-0.09, 0.36],
      [-0.31, 0.68],
    ],
  ].flatMap((points) => {
    const shape = (width: number, z: number) => {
      const line = new T.Shape();
      points.forEach(([x, y], i) =>
        i ? line.lineTo(x, y - width) : line.moveTo(x, y - width),
      );
      for (const [x, y] of points.slice().reverse()) line.lineTo(x, y + width);
      line.closePath();
      return new T.ShapeGeometry(line).translate(0, 0, z);
    };
    return [
      coloredGeometry(shape(0.09, 0), 0x31142a),
      coloredGeometry(shape(0.032, 0.003), 0xffa33f),
    ];
  }),
);

// Procedural billowing alpha: soft edges and mottled density without asset downloads.
const texels = new Uint8Array(64 * 64 * 4);
for (let y = 0; y < 64; y++)
  for (let x = 0; x < 64; x++) {
    const u = (x - 31.5) / 31.5,
      v = (y - 31.5) / 31.5;
    const noise =
      0.72 +
      0.16 * Math.sin(x * 0.43 + Math.sin(y * 0.31) * 2) +
      0.12 * Math.cos(y * 0.57 + Math.sin(x * 0.23) * 3);
    const a = Math.pow(Math.max(0, 1 - Math.hypot(u, v)), 0.75) * noise;
    const i = (y * 64 + x) * 4;
    texels[i] = texels[i + 1] = texels[i + 2] = 255;
    texels[i + 3] = Math.round(a * 255);
  }
const cloudTexture = new T.DataTexture(texels, 64, 64);
cloudTexture.magFilter = cloudTexture.minFilter = T.LinearFilter;
cloudTexture.needsUpdate = true;
type Effect = {
  mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
  age: number;
  duration: number;
  size: number;
  velocity: T.Vector3;
  shotAnchor?: T.Vector3;
  shotDirection?: T.Vector3;
  /** Muzzle the emission flash stays on (real soldier model). */
  shotFollow?: (out: T.Vector3) => T.Vector3 | null;
  impactPlaced?: boolean;
  arcPeak?: number;
  arcId?: number;
  confirmation?: "personal" | "other" | "boss";
  faceCamera?: boolean;
  towardCamera?: number;
  element?: FrontElement;
  trail?: {
    elements: FrontShotVisual;
    total: number;
    emitted: number;
    phase: number;
  };

  kind:
    | "element-particle"
    | "bullet"
    | "arc"
    | "trail"
    | "flash"
    | "fire"
    | "smoke"
    | "ring"
    | "tatara-crack"
    | "tatara-wave"
    | "spark"
    | "impact"
    | "muzzle"
    | "pixel-blast"
    | "pixel-acid"
    | "pixel-billow"
    | "pixel-fire"
    | "pixel-smoke"
    | "shell"
    | "billow";
};

const shotReserve = 24;
const confirmationLimit = 10;
const lowPersonalLimit = 3;
const ringLife = 0.23;
const bossRingLife = 0.53;
const flashLife = 0.08;
const bossSmokeLife = 0.66;
const bossWaveLife = 0.35;
const ringGold = new T.Color(0xffdb88);
const flashWhite = 0xffffff;
const decoration = new Set<Effect["kind"]>([
  "pixel-billow",
  "pixel-fire",
  "pixel-smoke",
  "element-particle",
  "spark",
  "smoke",
  "billow",
]);

/** Short-lived, bounded visual effects; combat damage remains in shared/game. */
export class CombatEffects {
  hitFlash: GameFeelLevel = "standard";
  landingDust: GameFeelLevel = "standard";
  items: Effect[] = [];
  private buddySkills?: BuddySkillEffects;
  private spare: Effect[] = [];
  private impactCount = 0;
  private capacity = 180;
  get budget() {
    return this.capacity;
  }
  set budget(limit: number) {
    if (limit === this.capacity) return;
    const shrinking = limit < this.capacity;
    this.capacity = limit;
    if (!shrinking) return;
    if (this.detail < 0.9) {
      // Keep the newest three personal confirmations. Boss and ground
      // indicators do not consume these slots, even if they use a ring mesh.
      let older = this.personalRims - lowPersonalLimit;
      this.retire(
        (e) =>
          e.confirmation === "other" ||
          (e.confirmation === "personal" && older-- > 0),
      );
    }
    let excess = this.items.length - Math.max(0, limit - shotReserve);
    if (excess <= 0) return;
    this.retire((e) => decoration.has(e.kind) && excess-- > 0);
    if (excess <= 0) return;
    // Retire a whole old lightning path, never just its middle segments.
    // Existing tracers and enemy telegraphs take precedence over spare slots.
    let retiring: number | undefined;
    this.retire((e) => {
      if (e.arcId === undefined) return false;
      if (excess <= 0 && e.arcId !== retiring) return false;
      retiring = e.arcId;
      excess--;
      return true;
    });
  }
  private retire(discard: (e: Effect) => boolean) {
    let kept = 0;
    for (const effect of this.items) {
      if (discard(effect)) this.recycle(effect);
      else this.items[kept++] = effect;
    }
    this.items.length = kept;
  }
  detail = 1;
  reduced = false;
  localPlayer?: string;
  private personalRims = 0;
  private lastKill = -1;
  private lastImpact?: Event;
  origin = new T.Vector3();
  trailTime = 0;
  private impactOffset = new T.Vector3();
  constructor(
    private scene: T.Scene,
    private capture = cleanCapture,
  ) {}

  // Bounded lifetime while a very short grenade tracer awaits a renderer draw.
  private firstDraw = new Map<
    Effect,
    {
      timer: ReturnType<typeof globalThis.setTimeout>;
      previous: T.Object3D["onAfterRender"];
    }
  >();

  private cancelFirstDraw(effect: Effect) {
    const state = this.firstDraw.get(effect);
    if (!state) return;
    globalThis.clearTimeout(state.timer);
    effect.mesh.onAfterRender = state.previous;
    this.firstDraw.delete(effect);
  }

  private waitForFirstDraw(effect: Effect) {
    this.cancelFirstDraw(effect);
    const previous = effect.mesh.onAfterRender;
    const timer = globalThis.setTimeout(() => {
      if (!this.firstDraw.has(effect)) return;
      this.cancelFirstDraw(effect);
      const index = this.items.indexOf(effect);
      if (index < 0) return;
      this.items.splice(index, 1);
      this.recycle(effect);
    }, 100);
    this.firstDraw.set(effect, { timer, previous });
    effect.mesh.onAfterRender = (...args) => {
      this.cancelFirstDraw(effect);
      previous.apply(effect.mesh, args);
    };
  }

  add(
    kind: Effect["kind"],
    x: number,
    y: number,
    z: number,
    size: number,
    duration: number,
    color: number,
    velocity?: T.Vector3,
    shotAnchor?: T.Vector3,
    element?: FrontElement,
  ) {
    if (kind === "impact" && this.impactCount >= 24) return;
    if (
      (kind === "bullet" || kind === "trail") &&
      this.capture.tracerOpacity === 0
    )
      return;
    const critical = kind === "bullet" || kind === "flash" || kind === "muzzle";
    const limit = critical
      ? this.budget
      : Math.max(0, this.budget - shotReserve);
    if (this.items.length >= limit) {
      if (!limit || (!critical && kind !== "element-particle")) return;
      let farthest = -1;
      let distance = critical
        ? -1
        : this.origin.distanceToSquared(this.impactOffset.set(x, y, z));
      for (let i = 0; i < this.items.length; i++) {
        const item = this.items[i];
        if (item.kind !== "element-particle") continue;
        const candidate = this.origin.distanceToSquared(item.mesh.position);
        if (candidate > distance) {
          distance = candidate;
          farthest = i;
        }
      }
      if (farthest < 0) return;
      this.recycle(this.items.splice(farthest, 1)[0]);
    }
    return this.spawn(
      kind,
      x,
      y,
      z,
      size,
      duration,
      color,
      velocity,
      shotAnchor,
      element,
    );
  }

  private spawn(
    kind: Effect["kind"],
    x: number,
    y: number,
    z: number,
    size: number,
    duration: number,
    color: number,
    velocity = new T.Vector3(),
    shotAnchor?: T.Vector3,
    element?: FrontElement,
  ): Effect {
    const flat =
      kind === "ring" || kind === "tatara-crack" || kind === "tatara-wave";
    const soft =
      kind === "fire" ||
      kind === "smoke" ||
      kind === "flash" ||
      kind === "muzzle" ||
      kind === "pixel-blast" ||
      kind === "pixel-acid" ||
      kind === "billow" ||
      kind === "pixel-billow" ||
      kind === "pixel-fire" ||
      kind === "pixel-smoke";
    const pixel = kind === "impact";
    const spareIndex = this.spare.findIndex((e) => e.kind === kind);
    const reused =
      spareIndex < 0 ? undefined : this.spare.splice(spareIndex, 1)[0];
    if (reused) this.cancelFirstDraw(reused);
    const geometry =
      element && kind === "bullet"
        ? elementBullet[element]
        : element && kind === "muzzle"
          ? elementMuzzle[element]
          : element && kind === "element-particle"
            ? elementParticle[element]
            : soft || pixel
              ? cloud
              : flat
                ? kind === "tatara-crack"
                  ? tataraCracks
                  : kind === "tatara-wave"
                    ? tataraWave
                    : ring
                : kind === "shell"
                  ? blastSphere
                  : kind === "arc"
                    ? arc
                    : kind === "bullet"
                      ? slug
                      : sphere;
    const mesh =
      reused?.mesh ??
      new T.Mesh(
        geometry,
        new T.MeshBasicMaterial({
          transparent: true,
          alphaTest: pixel ? 0.1 : 0,
          depthWrite: false,
          blending:
            kind === "arc" ||
            kind === "bullet" ||
            kind === "flash" ||
            kind === "muzzle" ||
            kind === "spark" ||
            kind === "element-particle"
              ? T.AdditiveBlending
              : T.NormalBlending,
          side: flat ? T.DoubleSide : T.FrontSide,
        }),
      );
    mesh.geometry = geometry;
    const map = pixel
      ? pixelImpactTextures[0]
      : kind === "pixel-billow" || kind === "pixel-fire"
        ? pixelFireTexture
        : kind === "pixel-smoke"
          ? pixelDustTexture
          : soft && !(element && kind === "muzzle")
            ? cloudTexture
            : null;
    const vertexColors =
      kind === "tatara-crack" ||
      (!!element && (kind === "bullet" || kind === "muzzle"));
    if (
      !!mesh.material.map !== !!map ||
      mesh.material.vertexColors !== vertexColors
    )
      mesh.material.needsUpdate = true;
    mesh.material.map = map;
    mesh.material.vertexColors = vertexColors;
    mesh.material.color.setHex(vertexColors ? 0xffffff : color);
    mesh.material.opacity =
      kind === "bullet" || kind === "trail" ? this.capture.tracerOpacity : 1;
    mesh.quaternion.identity();
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(size);
    if (kind === "shell") mesh.material.opacity = 0.075;
    if (kind === "arc") {
      mesh.quaternion.setFromUnitVectors(up, velocity.clone().normalize());
      mesh.scale.set(size, velocity.length(), size);
    }
    if (flat) mesh.rotation.x = -Math.PI / 2;
    if (
      kind === "bullet" ||
      (kind === "element-particle" && velocity.lengthSq())
    )
      mesh.quaternion.setFromUnitVectors(up, velocity.clone().normalize());
    this.scene.add(mesh);
    if (kind === "impact") this.impactCount++;
    const effect: Effect = Object.assign(reused ?? {}, {
      mesh,
      age: 0,
      duration,
      size,
      velocity,
      shotAnchor,
      shotFollow: undefined,
      shotDirection: undefined,
      impactPlaced: false,
      arcPeak: undefined,
      arcId: undefined,
      confirmation: undefined,
      faceCamera: false,
      towardCamera: undefined,
      element,
      trail: undefined,
      kind,
    });
    this.items.push(effect);
    return effect;
  }
  private recycle(effect: Effect) {
    if (effect.confirmation === "personal") this.personalRims--;
    this.scene.remove(effect.mesh);
    if (this.spare.length < 180) this.spare.push(effect);
    else effect.mesh.material.dispose();
  }

  private elementImpact(
    x: number,
    y: number,
    z: number,
    element: FrontElement,
  ) {
    if (element === "fire")
      this.add("element-particle", x, y, z, 0.34, 0.065, elementColor.fire);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      this.add(
        "element-particle",
        x,
        y,
        z,
        0.2,
        0.3,
        elementColor[element],
        new T.Vector3(
          Math.cos(a),
          Math.sin(a),
          Math.cos(a + Math.PI / 4),
        ).multiplyScalar(2),
        undefined,
        element,
      );
    }
  }

  event(
    e: Event,
    renderedBody?: T.Vector3,
    renderedMuzzle?: (out: T.Vector3) => T.Vector3 | null,
    buddySkill?: {
      kind: "tatara" | "hitomi" | "shizuku";
      landing?: { x: number; y: number; z: number };
    },
    levels?: FrontPlayerCombat["levels"],
  ) {
    if (e.type === "hit") this.lastImpact = e;
    if (e.type === "kill") {
      if (e.id <= this.lastKill) return;
      this.lastKill = e.id;
      if (this.reduced) return;
      // A lethal impact and its confirmation are adjacent. Never infer a boss
      // from an unrelated hit if an older event was dropped in transit.
      const hit = this.lastImpact;
      const big =
        hit &&
        hit.id + 1 === e.id &&
        hit.owner === e.owner &&
        hit.x === e.x &&
        hit.y === e.y &&
        hit.z === e.z &&
        (hit.enemyKind === "boss" || hit.enemyKind === "harrow");
      // Keep a small number of personal confirmations as quality scales down.
      const personal = !!e.owner && e.owner === this.localPlayer;
      if (
        big ||
        this.detail >= 0.9 ||
        (personal && this.personalRims < lowPersonalLimit)
      ) {
        // 大型、本人、他者の順。予告や射撃を追い出さない。
        const rims = this.items.filter((item) => item.confirmation);
        let replace: Effect | undefined;
        if (rims.length >= confirmationLimit) {
          if (big || personal)
            replace = rims.find((item) => item.confirmation === "other");
          if (big && !replace)
            replace = rims.find((item) => item.confirmation === "personal");
          if (!replace) return;
        }
        const args = [
          "ring",
          e.x,
          e.y,
          e.z,
          big ? 4.2 : 1.32,
          big ? bossRingLife : ringLife,
          flashWhite,
        ] as const;
        // 置換は総数が増えない。新規受付の制限を通さず、新しい輪を確保してから退役させる。
        const rim = replace ? this.spawn(...args) : this.add(...args);
        if (rim) {
          if (replace) this.retire((item) => item === replace);
          rim.mesh.geometry = fracture;
          rim.faceCamera = true;
          rim.confirmation = big ? "boss" : personal ? "personal" : "other";
          if (rim.confirmation === "personal") this.personalRims++;
        }
      }
      if (big) {
        this.add(
          "pixel-billow",
          e.x,
          e.y,
          e.z,
          2.3,
          bossSmokeLife,
          0xff9e45,
          new T.Vector3(0, 1.5, 0),
        );
        this.add(
          "tatara-wave",
          e.x,
          e.y + 0.3,
          e.z,
          2.5,
          bossWaveLife,
          0xffefbf,
        );
      }
    }
    if (e.frontEffect === "burn") {
      const growth = Math.max(
        0,
        Math.min(2, (levels?.["fire-rounds"] ?? 1) - 1),
      );
      const flame = this.add(
        "pixel-fire",
        e.x,
        e.y + 0.94,
        e.z,
        0.8 + 0.24 * growth,
        0.5,
        growth === 2 ? 0xff641e : 0xffa445,
        new T.Vector3(0, this.reduced ? 0.45 : 0.8 + 0.65 * growth, 0),
      );
      if (flame) flame.towardCamera = 1.05;
      if (growth && this.detail >= 1 && !this.reduced) {
        for (const side of [-1, 1]) {
          const ember = this.add(
            "pixel-fire",
            e.x + side * 0.64,
            e.y + 0.64,
            e.z,
            0.38 + 0.13 * growth,
            0.32,
            0xffda69,
            new T.Vector3(side * 0.7, 2.8 + side * 0.85, 0),
          );
          if (ember) ember.towardCamera = 1.25;
        }
      }
      if (this.detail >= 1)
        this.add(
          "spark",
          e.x + 0.12,
          e.y + 0.7,
          e.z,
          0.08 + growth * 0.045,
          0.3,
          0xffe6a5,
          new T.Vector3(0.2, 1.6, 0.1),
        );
      return;
    }
    if (e.frontEffect === "freeze") {
      const growth = Math.max(
        0,
        Math.min(2, (levels?.["frost-rounds"] ?? 1) - 1),
      );
      const shards = this.detail < 1 || this.reduced ? 2 : 4 + growth;
      const halo = this.add(
        "ring",
        e.x,
        e.y + 0.2,
        e.z,
        1.3 + 0.25 * growth,
        0.55,
        0x87eaff,
      );
      if (halo) {
        halo.faceCamera = true;
        halo.towardCamera = 1.1;
      }
      for (let i = 0; i < shards; i++) {
        const angle = (i * 2 * Math.PI) / shards;
        const lift = this.reduced ? 0 : growth * 0.7;
        const shard = this.add(
          "element-particle",
          e.x + Math.cos(angle) * 1.22,
          e.y + 0.5,
          e.z + Math.sin(angle) * 1.22,
          0.35 + growth * 0.12,
          0.6,
          0x41cdff,
          new T.Vector3(Math.cos(angle) * lift, lift, Math.sin(angle) * lift),
          undefined,
          "ice",
        );
        if (shard) shard.towardCamera = 0.8;
      }
      return;
    }
    if (
      e.frontEffect === "chain-lightning" &&
      e.tx !== undefined &&
      e.ty !== undefined &&
      e.tz !== undefined
    ) {
      if (this.items.length + 4 > this.budget - shotReserve) return;
      const growth = Math.max(
        0,
        Math.min(2, (levels?.["chain-lightning"] ?? 1) - 1),
      );
      const start = new T.Vector3(e.x, e.y + 0.7, e.z);
      const end = new T.Vector3(e.tx, e.ty + 0.7, e.tz);
      const delta = end.clone().sub(start);
      const side = new T.Vector3(-delta.z, 0, delta.x)
        .normalize()
        .multiplyScalar(this.reduced ? 0.12 : 0.16 + 0.06 * growth);
      let previous = start;
      for (let i = 1; i <= 4; i++) {
        const point = start.clone().lerp(end, i / 4);
        if (i < 4) {
          point.addScaledVector(side, i % 2 ? 1 : -1);
          // A ground-plane zigzag disappears edge-on from the shoulder camera.
          point.y +=
            (i === 2 ? -0.65 : i === 1 ? 0.85 : 1) *
            Math.min(
              delta.length() * 0.16,
              this.reduced ? 0.12 : 0.32 + growth * 0.16,
            );
        }
        const segment = point.clone().sub(previous);
        const mid = previous.clone().add(point).multiplyScalar(0.5);
        if (segment.lengthSq() > 0.001) {
          const bolt = this.add(
            "arc",
            mid.x,
            mid.y,
            mid.z,
            1.2 + growth * 0.55,
            0.26,
            growth === 2 ? 0x9766ff : 0xb68bff,
            segment,
          );
          // A single light pulse travels down the real path. No false forks.
          if (bolt) {
            bolt.arcId = e.id;
            if (!this.reduced) bolt.arcPeak = (i - 1) * 0.027;
          }
        }
        previous = point;
      }
      this.add("spark", end.x, end.y, end.z, 0.2 + 0.1 * growth, 0.2, 0xf1dfff);
      return;
    }
    if (e.type === "hit" && !e.guard && (e.amount ?? 0) > 0) {
      const hit = this.add(
        "impact",
        e.x,
        e.y,
        e.z,
        0.9 * gameFeelScale(this.hitFlash),
        0.2,
        0xffffff,
      );
      if (hit && e.enemyKind && hasImpactPose(e.enemyKind))
        hit.towardCamera = 1.25;
    }
    const visual = e.frontShotVisual;
    const primary = visual?.[0];
    if (e.type === "hit" && primary && (e.amount ?? 0) > 0) {
      this.elementImpact(e.x, e.y, e.z, primary.element);
    }
    if (
      buddySkill?.kind === "tatara" &&
      e.type === "burst" &&
      e.buddyEffect === "fire"
    ) {
      const { x, y, z } = buddySkill.landing ?? e;
      const shift = Math.hypot(x - e.x, z - e.z);
      const angle = shift > 0.05 ? Math.atan2(e.z - z, x - e.x) : 0.2;
      const crack = this.add(
        "tatara-crack",
        x,
        y + 0.065,
        z,
        1.15,
        1.25,
        0xffffff,
      );
      crack?.mesh.rotateZ(angle);
      this.add("flash", x, y + 0.67, z, 0.88, 0.26, 0xffbd62);
      this.add("spark", x, y + 0.78, z, 0.17, 0.18, 0xffedc8);
      this.add("tatara-wave", x, y + 0.1, z, 2.45, 0.42, 0xffbd76);
      this.add("ring", x, y + 0.16, z, 1.75, 0.3, 0xffe0a0);
      const dust = landingDustValues(
        this.detail,
        this.landingDust,
        this.reduced,
      );
      const puffs = dust.count;
      for (let i = 0; i < puffs; i++) {
        const a = angle + i * 2.4;
        const dx = Math.cos(a),
          dz = Math.sin(a);
        this.add(
          "pixel-smoke",
          x + dx * 0.91,
          y + 0.31,
          z + dz * 0.91,
          dust.size,
          0.54,
          0xc39b83,
          new T.Vector3(dx * 1.6, 0.85, dz * 1.6),
        );
      }
      return;
    }
    if (
      e.type === "burst" &&
      buddySkill?.kind === "hitomi" &&
      e.buddyEffect === "lightning"
    ) {
      this.add(
        "muzzle",
        e.x,
        e.y + 1.47,
        e.z,
        0.39,
        0.21,
        0xffffff,
        undefined,
        undefined,
        "lightning",
      );
      return;
    }
    if (
      e.type === "burst" &&
      buddySkill?.kind === "shizuku" &&
      e.buddyEffect === "ice"
    )
      return;
    if (e.buddyEffect && e.buddyEffect !== "attack") {
      const color = {
        fire: 0xff993e,
        // ヨスガの回復（無属性）。柔らかい若葉色。
        none: 0xc8f0b4,
        ice: 0x8fd7ff,
        lightning: 0xd4bbff,
      }[e.buddyEffect];
      this.add("ring", e.x, e.y + 0.06, e.z, e.radius ?? 1, 0.8, color);
      return;
    }
    if (e.type === "shot") {
      // Player shots are drawn in rendered space so a strafe never shows them
      // ahead of the body. With the real soldier model they leave the drawn
      // muzzle; otherwise the authority's fixed body-centre height (1.5 m).
      // Hits stay at the authority's endpoint. Secondary hits keep their own origin.
      const anchor =
        e.owner !== "enemy" && !e.frontEffect && !e.buddyEffect
          ? renderedBody
          : undefined;
      const follow = anchor ? renderedMuzzle : undefined;
      const muzzle = follow?.(new T.Vector3()) ?? null;
      const start = muzzle
        ? muzzle
        : anchor
          ? new T.Vector3(anchor.x, anchor.y + 1.5, anchor.z)
          : new T.Vector3(e.x, e.y, e.z);
      const delta = new T.Vector3(e.tx!, e.ty!, e.tz!).sub(start);
      const distance = delta.length();
      const dir = delta.normalize();
      // Grenade shots carry a two-metre direction marker, not an impact point.
      // Match the renderer's 30 m aim target without extending the tracer life.
      let grenadeMarker = false;
      if (muzzle && e.weapon === "grenade") {
        const origin = new T.Vector3(e.x, e.y, e.z);
        const marker = new T.Vector3(e.tx!, e.ty!, e.tz!).sub(origin);
        const length = marker.length();
        if (length > 0.001 && length < 3) {
          dir
            .copy(origin.addScaledVector(marker, 30 / length).sub(start))
            .normalize();
          grenadeMarker = true;
        }
      }
      const color =
        e.frontEffect === "ricochet"
          ? 0x8fd7ff
          : e.frontEffect === "interceptor"
            ? 0xc6a0ff
            : e.weapon === "sniper"
              ? 0xc2faff
              : e.weapon === "shotgun"
                ? 0xffa55e
                : 0xffdc83;
      // 短い発光弾。敵を隠す長い光線にはしない。
      const velocity = dir.clone().multiplyScalar(120);
      const bullet =
        e.weapon !== "rocket" && distance > 0.1
          ? this.add(
              "bullet",
              start.x,
              start.y,
              start.z,
              e.weapon === "shotgun" ? 0.85 : 1.6,
              distance / 120,
              color,
              velocity,
              undefined,
              primary?.element,
            )
          : undefined;
      if (bullet && primary && visual) {
        const elements = visual.length > 1 ? visual.slice(1) : visual;
        bullet.trail = {
          elements,
          total: primary.level + 1,
          emitted: 0,
          phase: e.id % elements.length,
        };
      }
      if (grenadeMarker && bullet?.kind === "bullet")
        this.waitForFirstDraw(bullet);
      const flash = this.add(
        "muzzle",
        anchor ? start.x : e.x + dir.x * 0.8,
        anchor ? start.y : e.y + dir.y * 0.8,
        anchor ? start.z : e.z + dir.z * 0.8,
        primary?.element === "fire" ? 0.6 : 0.5,
        0.065,
        color,
        new T.Vector3(),
        anchor,
        primary?.element,
      );
      if (flash) {
        flash.shotDirection = dir.clone();
        if (muzzle && follow) flash.shotFollow = follow;
      }
      if (primary && e.frontWallImpact)
        this.elementImpact(e.tx!, e.ty!, e.tz!, primary.element);
    }
    if (e.type === "burst" && e.frontEffect === "mine-set") {
      this.add("ring", e.x, e.y, e.z, 1.1, 0.32, 0x65ffe2);
      return;
    }
    if (e.type === "burst") {
      const radius = e.radius ?? 6.5;
      if (e.frontEffect === "mine" || e.frontEffect === "blast") {
        this.add(
          "ring",
          e.x,
          Math.max(0.06, e.y - radius * 0.1),
          e.z,
          radius,
          0.45,
          e.frontEffect === "mine" ? 0x65ffe2 : 0xffd45c,
        );
      }
      // The ground circle is the sphere/ground intersection, including airbursts.
      if (e.y < radius)
        this.add(
          "ring",
          e.x,
          0.06,
          e.z,
          Math.sqrt(radius * radius - e.y * e.y),
          0.8,
          0xffb76c,
        );
      this.add("shell", e.x, e.y, e.z, radius, 0.8, 0xffb45b);
      if (!e.silent && pixelFxFrame("blast", 0))
        this.add("pixel-blast", e.x, e.y, e.z, radius * 0.9, 0.8, 0xffffff);
      // Evenly distribute fire over the above-ground spherical cap, including its crown.
      // Velocity stores the final offset for these expanding billows.
      const bottom = Math.max(-1, -e.y / radius);
      const count =
        this.detail < 1 ||
        this.origin.distanceToSquared(new T.Vector3(e.x, e.y, e.z)) > 625
          ? 18
          : 36;
      for (let i = 0; i < count; i++) {
        const up = bottom + ((1 - bottom) * (i + 0.5)) / count;
        const angle = i * Math.PI * (3 - Math.sqrt(5));
        const horizontal = Math.sqrt(1 - up * up);
        this.add(
          "pixel-billow",
          e.x,
          e.y,
          e.z,
          radius * 0.22,
          0.8,
          i % 3 === 0 ? 0xffdf8b : 0xff792b,
          new T.Vector3(
            Math.cos(angle) * horizontal,
            up,
            Math.sin(angle) * horizontal,
          ).multiplyScalar(radius * 0.84),
        );
      }
      const sparks = count === 18 ? 6 : 12;
      for (let i = 0; i < sparks; i++) {
        const angle = (i * Math.PI * 2) / sparks;
        const speed = radius * (0.6 + Math.random() * 0.4);
        this.add(
          "pixel-fire",
          e.x,
          Math.max(0.3, e.y),
          e.z,
          radius * 0.22,
          0.5 + Math.random() * 0.15,
          i % 2 ? 0xff7025 : 0xffd878,
          new T.Vector3(
            Math.cos(angle) * speed,
            1 + Math.random() * 3,
            Math.sin(angle) * speed,
          ),
        );
        if (i % 2 === 0)
          this.add(
            "pixel-smoke",
            e.x,
            Math.max(0.4, e.y),
            e.z,
            radius * 0.18,
            1.2,
            0x625b53,
            new T.Vector3(
              Math.cos(angle) * speed * 0.45,
              2,
              Math.sin(angle) * speed * 0.45,
            ),
          );
      }
    }
    if (e.type === "acid") {
      if (pixelFxFrame("acid", 0))
        this.add("pixel-acid", e.x, e.y + 0.25, e.z, 0.9, 0.4, 0xffffff);
      this.add("flash", e.x, e.y, e.z, 0.35, 0.12, 0xb4f4ff);
      for (let i = 0; i < 7; i++) {
        const a = (i * Math.PI * 2) / 7;
        this.add(
          "spark",
          e.x,
          Math.max(0.1, e.y),
          e.z,
          0.1,
          0.18,
          0x65edff,
          new T.Vector3(
            Math.cos(a) * 2.5,
            2 + Math.random(),
            Math.sin(a) * 2.5,
          ),
        );
      }
    }
  }
  trails(projectiles: Projectile[], dt: number) {
    this.trailTime += dt;
    if (this.trailTime < 0.045) return;
    this.trailTime = 0;
    for (const q of projectiles) {
      this.add(
        q.rocket ? "smoke" : this.capture.enabled ? "trail" : "spark",
        q.x,
        q.y,
        q.z,
        q.rocket ? 0.21 : 0.1,
        q.rocket ? 0.4 : 0.18,
        q.rocket ? 0x9c9386 : 0x65edff,
      );
      if (q.rocket) this.add("flash", q.x, q.y, q.z, 0.34, 0.09, 0xffac48);
    }
  }
  update(dt: number, camera?: T.Camera) {
    const trails: {
      position: T.Vector3;
      velocity: T.Vector3;
      element: FrontElement;
      size: number;
    }[] = [];
    for (const e of this.items) {
      if (
        camera &&
        (e.faceCamera ||
          e.kind === "fire" ||
          e.kind === "smoke" ||
          e.kind === "flash" ||
          e.kind === "muzzle" ||
          e.kind === "pixel-blast" ||
          e.kind === "pixel-acid" ||
          e.kind === "impact" ||
          e.kind === "pixel-billow" ||
          e.kind === "pixel-fire" ||
          e.kind === "pixel-smoke" ||
          e.kind === "billow")
      )
        e.mesh.quaternion.copy(camera.quaternion);
      if (camera && e.kind === "muzzle" && e.shotDirection) {
        const m = camera.matrixWorld.elements,
          d = e.shotDirection;
        const x = d.x * m[0] + d.y * m[1] + d.z * m[2];
        const y = d.x * m[4] + d.y * m[5] + d.z * m[6];
        if (x * x + y * y > 0.0001) e.mesh.rotateZ(Math.atan2(y, x));
      }
      if (
        camera &&
        (e.towardCamera !== undefined ||
          e.kind === "impact" ||
          e.kind === "pixel-blast") &&
        !e.impactPlaced
      ) {
        // A small camera-facing offset helps the sprite clear the model or
        // surrounding particles while keeping depth testing against scenery.
        this.impactOffset
          .subVectors(camera.position, e.mesh.position)
          .normalize();
        e.mesh.position.addScaledVector(
          this.impactOffset,
          e.towardCamera ?? 0.4,
        );
        e.impactPlaced = true;
      }
      // Keep the grenade tracer at its muzzle position until its first actual draw.
      // The separate timer releases it even if this update keeps running undrawn.
      const advance = this.firstDraw.has(e) ? 0 : dt;
      const previousAge = e.age;
      e.age += advance;
      const t = Math.min(1, e.age / e.duration);
      // 輪そのものを光らせる。別の板やタイマーは作らない。
      if (e.confirmation && previousAge < flashLife)
        e.mesh.material.color
          .setHex(flashWhite)
          .lerp(ringGold, Math.min(1, e.age / flashLife));
      const expand = (age: number) =>
        1 - Math.pow(1 - Math.min(1, age / 0.16), 3);
      if (e.trail && advance > 0) {
        const trail = e.trail;
        while (trail.emitted < trail.total) {
          const time = (e.duration * (trail.emitted + 1)) / (trail.total + 1);
          if (time > e.age) break;
          const { element, level } =
            trail.elements[
              (trail.emitted + trail.phase) % trail.elements.length
            ];
          trails.push({
            position: e.mesh.position
              .clone()
              .addScaledVector(
                e.velocity,
                Math.max(0, time - e.size / 240) - previousAge,
              ),
            velocity: e.velocity.clone().normalize().multiplyScalar(-1),
            element,
            size: 0.18 * (1 + (level - 1) * 0.3),
          });
          trail.emitted++;
        }
      }
      if (e.kind !== "arc")
        e.mesh.position.addScaledVector(
          e.velocity,
          e.kind === "billow" || e.kind === "pixel-billow"
            ? expand(e.age) - expand(previousAge)
            : advance,
        );
      // Only the brief emission flash follows the body; fired rounds never do.
      if (e.shotFollow && e.shotFollow(e.mesh.position)) {
        // stays on the drawn muzzle
      } else if (e.shotAnchor)
        e.mesh.position.set(
          e.shotAnchor.x,
          e.shotAnchor.y + 1.5,
          e.shotAnchor.z,
        );

      const scale =
        e.kind === "shell"
          ? expand(e.age)
          : e.kind === "billow" || e.kind === "pixel-billow"
            ? 0.4 + 0.6 * expand(e.age)
            : e.kind === "ring" || e.kind === "tatara-wave"
              ? Math.min(1, t * 4)
              : e.kind === "smoke" || e.kind === "pixel-smoke"
                ? 0.5 + t * 2.5
                : e.kind === "fire" || e.kind === "pixel-fire"
                  ? 0.6 + Math.sin(t * Math.PI) * 0.9
                  : 1;
      if (e.kind === "arc")
        e.mesh.scale.set(e.size, e.velocity.length(), e.size);
      else e.mesh.scale.setScalar(e.size * scale);
      e.mesh.material.opacity =
        (e.kind === "shell"
          ? 0.075
          : e.kind === "billow" || e.kind === "pixel-billow"
            ? 0.85
            : e.kind === "smoke" || e.kind === "pixel-smoke"
              ? 0.42
              : 1) *
        (e.kind === "bullet" && e.element ? 1 : 1 - t) *
        (e.kind === "bullet" || e.kind === "trail"
          ? this.capture.tracerOpacity
          : 1);
      if (e.arcPeak !== undefined)
        e.mesh.material.opacity *=
          0.62 + 0.38 * Math.max(0, 1 - Math.abs(e.age - e.arcPeak) / 0.055);
      const spriteKind =
        e.kind === "impact"
          ? "impact"
          : e.kind === "muzzle" && !e.element
            ? "muzzle"
            : e.kind === "pixel-blast"
              ? "blast"
              : e.kind === "pixel-acid"
                ? "acid"
                : null;
      const sprite = spriteKind && pixelFxFrame(spriteKind, t);
      if (sprite) {
        e.mesh.material.map = sprite;
      }
      if (e.kind === "impact") {
        e.mesh.material.opacity = 1;
        if (!sprite)
          e.mesh.material.map =
            pixelImpactTextures[
              Math.min(
                pixelImpactTextures.length - 1,
                Math.floor(t * pixelImpactTextures.length),
              )
            ];
      }
      if (t === 1) {
        this.cancelFirstDraw(e);
        if (e.kind === "impact") this.impactCount--;
        this.recycle(e);
      }
    }
    // 生存中の順序を保って詰め直し、毎フレームの配列生成を避ける。
    let active = 0;
    for (const e of this.items)
      if (e.age < e.duration) this.items[active++] = e;
    this.items.length = active;
    for (const { position, velocity, element, size } of trails)
      this.add(
        "element-particle",
        position.x,
        position.y,
        position.z,
        size,
        0.3,
        elementColor[element],
        velocity,
        undefined,
        element,
      );
  }
  updateBuddySkills(
    world: World | null,
    buddies: BuddyVisuals | undefined,
    positions: ReadonlyMap<string, T.Vector3>,
    camera: T.Camera,
  ) {
    if (world?.buddies) this.buddySkills ??= new BuddySkillEffects(this.scene);
    this.buddySkills?.update(world, buddies, positions, camera);
  }
  clear() {
    this.lastKill = -1;
    this.lastImpact = undefined;
    this.buddySkills?.clear();
    for (const effect of this.firstDraw.keys()) this.cancelFirstDraw(effect);
    for (const e of [...this.items, ...this.spare]) {
      this.scene.remove(e.mesh);
      e.mesh.material.dispose();
    }
    this.items = [];
    this.spare = [];
    this.impactCount = 0;
    this.personalRims = 0;
    this.trailTime = 0;
  }
}
