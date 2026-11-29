import * as T from "three";
import { cleanCapture } from "../client/clean-capture";
import { CombatEffects } from "../client/combat-effects";
import type { Event } from "../shared/game";

const ANTICIPATION = 0.05;
const HOLD = 0.08;
const CLIMAX = 2 / 60;
const SUSTAIN = 0.24;
const AFTERMATH = 0.31;
const IMPACT_LIFE = CLIMAX + SUSTAIN + AFTERMATH;
const LIMIT = 32;
const up = new T.Vector3(0, 1, 0);
const { clamp, smoothstep } = T.MathUtils;

type FollowMuzzle = (out: T.Vector3) => T.Vector3 | null;

interface Flight {
  at: number;
  duration: number;
  hold: number;
  from: T.Vector3;
  to: T.Vector3;
  direction: T.Vector3;
  follow?: FollowMuzzle;
}

interface Fracture {
  at: number;
  point: T.Vector3;
  shards: { direction: T.Vector3; length: number }[];
}

function iceFacets() {
  const mesh = new T.OctahedronGeometry(1);
  const position = mesh.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const palette = [
    0x103151, 0x42acd1, 0x9fdeed, 0x287388, 0x1a4966, 0x82d2ed, 0x3d87b1,
    0xd2efff,
  ].map((hex) => new T.Color(hex));
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    position.setXYZ(
      i,
      position.getX(i) + y * 0.18,
      y * (y > 0 ? 1 : 0.55),
      position.getZ(i),
    );
    palette[Math.floor(i / 3)].toArray(colors, i * 3);
  }
  mesh.setAttribute("color", new T.BufferAttribute(colors, 3));
  return mesh;
}

function makeBatch(
  geometry: T.BufferGeometry,
  material: T.MeshBasicMaterial,
  capacity: number,
) {
  const mesh = new T.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

function iceRifle(event: Event) {
  return (
    !!event.owner &&
    event.owner !== "enemy" &&
    event.weapon === "rifle" &&
    !event.frontEffect &&
    !event.buddyEffect &&
    event.frontShotVisual?.length === 1 &&
    event.frontShotVisual[0].element === "ice"
  );
}

/** Trial-only replacement for single-element survival ice rifle rounds. */
export class IceTrialCombatEffects extends CombatEffects {
  private readonly geometry = iceFacets();
  private readonly cold = makeBatch(
    this.geometry,
    new T.MeshBasicMaterial({
      vertexColors: true,
    }),
    LIMIT * 12,
  );
  private readonly hot = makeBatch(
    this.geometry,
    new T.MeshBasicMaterial({
      color: new T.Color().setRGB(1.25, 2.4, 3.1),
      toneMapped: false,
    }),
    LIMIT * 7,
  );
  private readonly pending: Event[] = [];
  private readonly flights: (Flight | undefined)[] = new Array(LIMIT);
  private readonly fractures: (Fracture | undefined)[] = new Array(LIMIT);
  private nextFlight = 0;
  private nextFracture = 0;
  private time = 0;
  private reducedMotion = false;
  private readonly dummy = new T.Object3D();
  private readonly point = new T.Vector3();
  private readonly socket = new T.Vector3();
  private readonly side = new T.Vector3();
  readonly impactPulse = { position: new T.Vector3(), progress: -1 };

  constructor(
    scene: T.Scene,
    private readonly trialCapture = cleanCapture,
  ) {
    super(scene, trialCapture);
    scene.add(this.cold, this.hot);
  }

  override event(e: Event, body?: T.Vector3, muzzle?: FollowMuzzle) {
    if (this.trialCapture.enabled || !iceRifle(e)) {
      super.event(e, body, muzzle);
      return;
    }
    if (e.type === "hit" && !e.guard && (e.amount ?? 0) > 0) {
      // The survival simulation emits direct hits before their shot in the same batch.
      this.pending.push(e);
      return;
    }
    if (
      e.type !== "shot" ||
      e.tx === undefined ||
      e.ty === undefined ||
      e.tz === undefined
    ) {
      super.event(e, body, muzzle);
      return;
    }
    const from =
      (body ? muzzle?.(new T.Vector3()) : undefined) ??
      (body
        ? new T.Vector3(body.x, body.y + 1.5, body.z)
        : new T.Vector3(e.x, e.y, e.z));
    const to = new T.Vector3(e.tx, e.ty, e.tz);
    const direction = to.clone().sub(from);
    const distance = direction.length();
    if (!(distance > 0.1) || !Number.isFinite(distance)) {
      super.event(e, body, muzzle);
      return;
    }
    direction.divideScalar(distance);
    const travel = Math.max(2 / 60, distance / 120);
    let landed = !!e.frontWallImpact;
    const impactAt = this.time + ANTICIPATION + travel + HOLD;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const hit = this.pending[i];
      if (hit.owner !== e.owner || hit.id >= e.id) continue;
      this.pending.splice(i, 1);
      this.addFracture(
        hit.id,
        impactAt,
        new T.Vector3(hit.x, hit.y, hit.z),
        direction,
      );
      landed = true;
    }
    if (e.frontWallImpact) this.addFracture(e.id, impactAt, to, direction);
    this.flights[this.nextFlight] = {
      at: this.time,
      duration: travel,
      hold: landed ? HOLD : 0,
      from,
      to,
      direction,
      follow: body && muzzle ? muzzle : undefined,
    };
    this.nextFlight = (this.nextFlight + 1) % LIMIT;
  }

  private addFracture(
    id: number,
    at: number,
    point: T.Vector3,
    incoming: T.Vector3,
  ) {
    const right = new T.Vector3(-incoming.z, 0, incoming.x);
    if (right.lengthSq() < 0.0001) right.set(1, 0, 0);
    else right.normalize();
    // Seeded variation across a fan, with the shards pointing back out of the hit.
    let seed = id >>> 0;
    const shards = [-1, -0.58, -0.25, 0.16, 0.53, 0.95].map((spread, i) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const variation = seed / 0x100000000;
      const direction = incoming
        .clone()
        .multiplyScalar(-0.36)
        .addScaledVector(right, spread);
      direction.y += 0.32 + (1 - Math.abs(spread)) * 0.78 + variation * 0.24;
      return {
        direction: direction.normalize(),
        length: 0.56 + (5 - i) * 0.11 + variation * 0.18,
      };
    });
    this.fractures[this.nextFracture] = { at, point, shards };
    this.nextFracture = (this.nextFracture + 1) % LIMIT;
  }

  override update(dt: number, camera?: T.Camera) {
    for (const hit of this.pending) super.event(hit);
    this.pending.length = 0;
    super.update(dt, camera);
    this.time += dt;
    this.evaluateAt(this.time);
  }

  /** Evaluates the currently retained shots at an absolute presentation time. */
  evaluateAt(time: number) {
    this.cold.count = this.hot.count = 0;
    this.impactPulse.progress = -1;
    for (const flight of this.flights) {
      if (flight) this.drawFlight(flight, time - flight.at);
    }
    for (const impact of this.fractures) {
      if (impact) this.drawFracture(impact, time - impact.at);
    }
    this.cold.instanceMatrix.needsUpdate = this.cold.count > 0;
    this.hot.instanceMatrix.needsUpdate = this.hot.count > 0;
  }

  setReducedMotion(enabled: boolean) {
    this.reducedMotion = enabled;
  }

  private drawFlight(flight: Flight, age: number) {
    const { duration, hold, from, to, direction } = flight;
    const afterAnticipation = age - ANTICIPATION;
    if (age < 0 || afterAnticipation >= duration + hold) return;

    this.side.crossVectors(up, direction);
    if (this.side.lengthSq() < 0.0001) this.side.set(1, 0, 0);
    else this.side.normalize();
    if (afterAnticipation < 0) {
      const buildup = smoothstep(age, 0, ANTICIPATION);
      const origin = flight.follow?.(this.socket) ?? from;
      for (let i = -1; i <= 1; i++) {
        this.point
          .copy(origin)
          .addScaledVector(this.side, i * (0.36 - buildup * 0.29));
        this.point.y += (i === 0 ? 0.28 : 0.06) * (1 - buildup);
        this.emit(
          this.cold,
          this.point,
          direction,
          0.04 + 0.05 * buildup,
          0.11 + 0.22 * buildup,
        );
      }
      return;
    }

    const flying = clamp(afterAnticipation / duration, 0, 1);
    const compress = smoothstep(
      afterAnticipation,
      duration,
      duration + (hold || HOLD),
    );
    const setback = hold ? Math.min(0.53, from.distanceTo(to) * 0.33) : 0;
    this.point
      .copy(from)
      .lerp(to, flying)
      .addScaledVector(direction, -setback * flying);
    this.emit(
      this.cold,
      this.point,
      direction,
      0.15 - compress * 0.09,
      0.82 - compress * 0.54,
    );
    if (afterAnticipation < duration) {
      this.point.addScaledVector(direction, 0.63);
      this.emit(this.hot, this.point, direction, 0.06, 0.31);
      for (let i = -1; i <= 1; i += 2) {
        this.point
          .copy(from)
          .lerp(to, flying)
          .addScaledVector(direction, -setback * flying - 0.62 - i * 0.12)
          .addScaledVector(this.side, i * 0.23);
        this.point.y += i === 1 ? 0.12 : -0.06;
        this.emit(this.cold, this.point, direction, 0.11, 0.52 + i * 0.13);
      }
    }
  }

  private drawFracture(impact: Fracture, age: number) {
    if (age < 0 || age >= IMPACT_LIFE) return;
    const opening = 1 - (1 - clamp(age / 0.11, 0, 1)) ** 3;
    const cooling = smoothstep(age, CLIMAX + SUSTAIN, IMPACT_LIFE);
    const flash = !this.reducedMotion && age < CLIMAX;
    if (flash) {
      this.impactPulse.position.copy(impact.point);
      this.impactPulse.progress = age / CLIMAX;
    }
    for (const { direction, length } of impact.shards) {
      const reach = (0.22 + opening * 0.82 + cooling * 0.22) * length;
      this.point.copy(impact.point).addScaledVector(direction, reach);
      this.point.y -= cooling * 0.62;
      this.emit(
        this.cold,
        this.point,
        direction,
        (0.16 + 0.11 * opening) * (1 - cooling),
        length * (0.64 + 0.48 * opening) * (1 - cooling),
      );
      if (flash) {
        this.point.addScaledVector(direction, length * 0.59);
        this.emit(
          this.hot,
          this.point,
          direction,
          0.062 * (1 - 0.72 * (age / CLIMAX)),
          length * 0.37,
        );
      }
    }
  }

  private emit(
    mesh: T.InstancedMesh,
    point: T.Vector3,
    direction: T.Vector3,
    width: number,
    length: number,
  ) {
    this.dummy.position.copy(point);
    this.dummy.quaternion.setFromUnitVectors(up, direction);
    this.dummy.scale.set(width, length, width);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count++, this.dummy.matrix);
  }

  override clear() {
    super.clear();
    this.pending.length = 0;
    this.flights.fill(undefined);
    this.fractures.fill(undefined);
    this.nextFlight = this.nextFracture = this.time = 0;
    this.evaluateAt(0);
  }

  dispose() {
    this.clear();
    this.cold.removeFromParent();
    this.hot.removeFromParent();
    this.cold.dispose();
    this.hot.dispose();
    this.geometry.dispose();
    this.cold.material.dispose();
    this.hot.material.dispose();
  }
}
