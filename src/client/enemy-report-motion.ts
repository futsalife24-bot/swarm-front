import * as T from "three";
import { WORM_UNIT_COUNT } from "../shared/worm";
import { OMEGA, omegaPose } from "../shared/catena-omega";
import { OmegaWarning } from "./catena-omega-warning";
import {
  foundryWarningMaterial,
  foundryWarningPose,
  foundryLaserWarningLine,
} from "./foundry-laser-warning";
import {
  harrowDiveLandingMix,
  harrowLandingSample,
  harrowWalkTime,
} from "./harrow-motion-polish";
import type { Enemy } from "../shared/game";
import type { ReportEnemyKind } from "../shared/enemy-identity";
import { hasImpactPose, recoil } from "./combat-reaction";
import type { HoundClip, HoundMotionBatch } from "./hound-motion";
import { STRUCTURE_TIMING } from "../shared/structure-timing";
import { ENEMIES } from "../shared/defs";
import { enemySize, enemySpeedFactor, spawnSize } from "../shared/enemy-size";
import { foundryWalkSeconds } from "./foundry-walk";
import { foundryBarrageSample } from "./structure-motion";
import { CALYX, calyxMuzzle } from "../shared/calyx";
import {
  HARROW,
  harrowBombOrigins,
  harrowMissileOrigins,
  harrowSnipeOrigins,
  type HarrowMissile,
} from "../shared/harrow";
import { HarrowEffects } from "./harrow-effects";
import { HARROW_FLIGHT_CYCLE } from "../shared/harrow-motion";
import {
  FOUNDRY_ATTACKS,
  FOUNDRY_LASER_WARNING,
  FOUNDRY_LASER_INTERVAL,
  FOUNDRY_LASER_STAGGER,
  FOUNDRY_LASER_SPEED,
  FOUNDRY_SPEED,
  FOUNDRY_UNIT_PITCH,
  FOUNDRY_TARGET_HEIGHT,
  foundryBarrageOffset,
  foundryLeapHeight,
  foundryOptic,
  foundryLaserDirection,
  foundryLaserOrigin,
} from "../shared/foundry-defs";
import {
  HOUND_VOLLEY_GRAVITY,
  HOUND_VOLLEY_SPREADS,
  HOUND_VOLLEY_SPEED,
  HOUND_VOLLEY_TARGET_HEIGHT,
} from "../shared/hound-volley";
import { PLEAT_STRIKE } from "../shared/pleat-strike";

export type ReportMotion = "idle" | "move" | "attack";

/** Repeat the combat reaction on an idle specimen, without simulating an attack. */
export function reportImpact(
  kind: ReportEnemyKind,
  time: number,
  reduced: boolean,
) {
  const age = (time + 1.3) % 1.65;
  const hurt = hasImpactPose(kind) && age < 0.15;
  return { hurt, pulse: hurt && !reduced ? recoil(0.15 - age) : 0 };
}

const reportFlightHeight = HARROW.flightHeight / HARROW.scale;
const reportFoundryScale = enemySize({ size: spawnSize("boss", false, 0) });
const reportBombRouteLength = 40;
const reportBombFirst = 8;
const reportVolleyOrigin = { x: 0, y: 1.1, z: -0.8 };
const reportVolleyTarget = { x: 0, y: HOUND_VOLLEY_TARGET_HEIGHT, z: -8 };
const foundryPause = 0.8;

function foundryReportAttack(time: number) {
  const burst = STRUCTURE_TIMING.boss;
  const { leap, barrage } = FOUNDRY_ATTACKS;
  const burstCycle = burst.duration + foundryPause;
  const leapCycle = leap.duration + foundryPause;
  const cycle =
    time % (burstCycle + leapCycle + barrage.duration + foundryPause);
  if (cycle < burstCycle)
    return {
      clip: (cycle < burst.duration ? "Lunge" : "Idle") as HoundClip,
      sample: cycle,
      cycle,
      height: 0,
      impact: burst.impact,
    };
  if (cycle < burstCycle + leapCycle) {
    const age = cycle - burstCycle;
    const progress = T.MathUtils.clamp(
      (age - leap.wind) / (leap.impact - leap.wind),
      0,
      1,
    );
    return {
      clip: (age < leap.duration ? "Leap" : "Idle") as HoundClip,
      sample: age,
      cycle: age,
      height: foundryLeapHeight(leap.range, progress) / reportFoundryScale,
      impact: leap.impact,
    };
  }
  const age = cycle - burstCycle - leapCycle;
  return {
    clip: (age < barrage.duration ? "Barrage" : "Idle") as HoundClip,
    sample: age < barrage.duration ? foundryBarrageSample(age) : age,
    cycle: age,
    height: 0,
    impact: barrage.wind,
  };
}

export function reportVolleyPositions(age: number) {
  return HOUND_VOLLEY_SPREADS.map((spread) => {
    const dist = Math.hypot(
      reportVolleyTarget.x - reportVolleyOrigin.x,
      reportVolleyTarget.z - reportVolleyOrigin.z,
    );
    const angle =
      Math.atan2(
        reportVolleyTarget.x - reportVolleyOrigin.x,
        reportVolleyTarget.z - reportVolleyOrigin.z,
      ) + spread;
    const flight = Math.max(0.3, dist / HOUND_VOLLEY_SPEED);
    const dy =
      (reportVolleyTarget.y - reportVolleyOrigin.y) / flight +
      0.5 * HOUND_VOLLEY_GRAVITY * flight;
    return {
      x: reportVolleyOrigin.x + Math.sin(angle) * HOUND_VOLLEY_SPEED * age,
      y:
        reportVolleyOrigin.y +
        dy * age -
        0.5 * HOUND_VOLLEY_GRAVITY * age * age,
      z: reportVolleyOrigin.z + Math.cos(angle) * HOUND_VOLLEY_SPEED * age,
    };
  });
}
export const HARROW_REPORT_SEQUENCE: {
  clip: HoundClip;
  duration: number;
  from?: number;
  to?: number;
  threat?: boolean;
}[] = [
  { clip: "Spin", duration: HARROW.spinDuration },
  { clip: "Idle", duration: 0.8 },
  { clip: "Dash", duration: HARROW.dashDuration },
  { clip: "Idle", duration: 0.8 },
  { clip: "Snipe", duration: HARROW.snipeDuration },
  { clip: "Idle", duration: 0.8 },
  {
    clip: "Threat",
    duration: Math.max(
      HARROW.threatDuration,
      HARROW.markerLead + HARROW.missileFlight,
    ),
    threat: true,
  },
  { clip: "Idle", duration: 0.8 },
  {
    clip: "Takeoff",
    duration: HARROW.takeoffDuration,
    from: 0,
    to: reportFlightHeight,
  },
  {
    clip: "Flight",
    duration: HARROW_FLIGHT_CYCLE,
    from: reportFlightHeight,
    to: reportFlightHeight,
  },
  {
    clip: "AirThreat",
    duration: HARROW.threatDuration,
    from: reportFlightHeight,
    to: reportFlightHeight,
    threat: true,
  },
  {
    clip: "BombPass",
    duration: Math.max(
      HARROW.bombDuration,
      HARROW.bombWind +
        ((reportBombFirst + 4 * HARROW.bombSpacing) / reportBombRouteLength) *
          HARROW.bombTravel +
        HARROW.bombFlight,
    ),
    from: reportFlightHeight,
    to: reportFlightHeight,
  },
  {
    clip: "Glide",
    duration: HARROW.glideDuration,
    from: reportFlightHeight,
    to: reportFlightHeight,
  },
  {
    clip: "Dive",
    duration: HARROW.diveDuration,
    from: reportFlightHeight,
    to: 0,
  },
  { clip: "Land", duration: HARROW.landDuration },
  { clip: "Idle", duration: 0.8 },
  ...(["TakeoffB", "TakeoffC", "TakeoffD"] as HoundClip[]).flatMap((clip) => [
    { clip, duration: HARROW.takeoffDuration, from: 0, to: reportFlightHeight },
    {
      clip: "Flight" as HoundClip,
      duration: 1.2,
      from: reportFlightHeight,
      to: reportFlightHeight,
    },
    {
      clip: "Land" as HoundClip,
      duration: HARROW.landDuration,
      from: reportFlightHeight,
      to: 0,
    },
    { clip: "Idle" as HoundClip, duration: 0.8 },
  ]),
  {
    clip: "Takeoff",
    duration: HARROW.takeoffDuration,
    from: 0,
    to: reportFlightHeight,
  },
  {
    clip: "Flight",
    duration: HARROW_FLIGHT_CYCLE,
    from: reportFlightHeight,
    to: reportFlightHeight,
  },
  {
    clip: "StaggerFall",
    duration: HARROW.staggerFallDuration,
    from: reportFlightHeight,
    to: 0,
  },
  { clip: "Land", duration: HARROW.landDuration },
  { clip: "Idle", duration: 0.8 },
];
function reportHarrowPosition(
  phase: (typeof HARROW_REPORT_SEQUENCE)[number],
  sample: number,
) {
  const fraction = Math.min(1, sample / phase.duration);
  const delayed = ["Takeoff", "TakeoffB", "TakeoffC", "TakeoffD"].includes(
    phase.clip,
  )
    ? Math.max(0, (fraction - 0.24) / 0.76)
    : fraction;
  const smooth = delayed * delayed * (3 - 2 * delayed);
  const height =
    (phase.from ?? 0) + ((phase.to ?? 0) - (phase.from ?? 0)) * smooth;
  const z =
    phase.clip === "BombPass"
      ? (-reportBombRouteLength *
          Math.max(
            0,
            Math.min(1, (sample - HARROW.bombWind) / HARROW.bombTravel),
          )) /
        HARROW.scale
      : phase.clip === "Dash"
        ? (-HARROW.dashDistance *
            Math.max(
              0,
              Math.min(1, (sample - HARROW.dashWind) / HARROW.dashTravel),
            )) /
          HARROW.scale
        : 0;
  return { height, z };
}
function reportHarrowPhase(time: number, selected?: HoundClip) {
  if (selected) {
    const phase =
      selected === "Lunge"
        ? { clip: selected, duration: 1.8, from: 0, to: 0, threat: false }
        : HARROW_REPORT_SEQUENCE.find((phase) => phase.clip === selected);
    if (phase) {
      const sample = time % phase.duration;
      return {
        ...phase,
        landingRecovery: false,
        sample,
        ...reportHarrowPosition(phase, sample),
      };
    }
  }
  let sample =
    time %
    HARROW_REPORT_SEQUENCE.reduce((sum, phase) => sum + phase.duration, 0);
  let previous: (typeof HARROW_REPORT_SEQUENCE)[number] | undefined;
  for (const phase of HARROW_REPORT_SEQUENCE) {
    if (sample < phase.duration)
      return {
        ...phase,
        diveLandingMix:
          phase.clip === "Land" && previous?.clip === "Dive"
            ? harrowDiveLandingMix(sample)
            : undefined,
        landingRecovery:
          phase.clip === "Idle" &&
          previous?.clip === "Land" &&
          (previous.from ?? 0) > (previous.to ?? 0) + 0.1,
        sample,
        clip:
          phase.threat && sample >= HARROW.threatDuration
            ? ("Idle" as HoundClip)
            : phase.clip,
        ...reportHarrowPosition(phase, sample),
      };
    sample -= phase.duration;
    previous = phase;
  }
  return {
    clip: "Idle" as HoundClip,
    duration: 0.8,
    sample: 0,
    height: 0,
    z: 0,
    threat: false,
    landingRecovery: false,
  };
}

/** Fixed specimen targets let the viewer observe ten missiles without a live World. */
export function reportHarrowMissiles(
  airborne = false,
  variant: "arc" | "snipe" | "bomb" = "arc",
): HarrowMissile[] {
  const specimen = {
    id: 1,
    kind: "harrow",
    x: 0,
    y: airborne ? HARROW.flightHeight : 0,
    z: 0,
    harrowAirborne: airborne,
  } as Enemy;
  const origins =
    variant === "snipe"
      ? harrowSnipeOrigins(specimen, Math.PI)
      : harrowMissileOrigins(
          {
            x: 0,
            y: airborne ? HARROW.flightHeight : 0,
            z: 0,
            harrowAirborne: airborne,
          },
          Math.PI,
        );
  return Array.from({ length: 10 }, (_, i) => {
    const angle = (i * Math.PI * 2) / 10;
    const bombRow = Math.floor(i / 2);
    const bombAlong = reportBombFirst + bombRow * HARROW.bombSpacing;
    const bombOrigins =
      variant === "bomb"
        ? harrowBombOrigins(
            { x: 0, y: HARROW.flightHeight, z: -bombAlong },
            Math.PI,
          )
        : undefined;
    const launch =
      variant === "snipe"
        ? HARROW.snipeWind + i * HARROW.snipeInterval
        : variant === "bomb"
          ? HARROW.bombWind +
            (bombAlong / reportBombRouteLength) * HARROW.bombTravel
          : HARROW.markerLead;
    return {
      id: i + 1,
      owner: 1,
      origin:
        variant === "bomb"
          ? bombOrigins![i % 2 ? bombRow + 5 : bombRow]
          : origins[i],
      target:
        variant === "bomb"
          ? {
              x: i % 2 ? -HARROW.bombSide : HARROW.bombSide,
              y: 0,
              z: -bombAlong,
            }
          : variant === "snipe"
            ? { x: 0, y: 0.9, z: -12 }
            : { x: Math.sin(angle) * 4, y: 0, z: -7 + Math.cos(angle) * 3 },
      launch,
      impact:
        launch +
        (variant === "snipe"
          ? HARROW.snipeFlight
          : variant === "bomb"
            ? HARROW.bombFlight
            : HARROW.missileFlight),
      damage: HARROW.missileDamage,
      radius: HARROW.missileRadius,
      trajectory: variant === "arc" ? "arc" : "straight",
    };
  });
}

/** Isolated inspection timeline. Does not receive or mutate the active World. */
export function reportPose(
  kind: ReportEnemyKind,
  mode: ReportMotion,
  time: number,
  selectedHarrowAttack?: HoundClip,
) {
  if (kind === "harrow") {
    const phase = reportHarrowPhase(
      time,
      mode === "attack" ? selectedHarrowAttack : undefined,
    );
    return {
      clip:
        mode === "attack"
          ? phase.clip
          : mode === "move"
            ? ("Locomotion" as HoundClip)
            : ("Idle" as HoundClip),
      sample:
        mode === "attack"
          ? phase.clip === "Land"
            ? harrowLandingSample(
                phase.sample,
                HARROW.landDuration,
                (phase.from ?? 0) > (phase.to ?? 0) + 0.1,
              )
            : phase.sample
          : mode === "move"
            ? harrowWalkTime(time * HARROW.speed)
            : time,
      landingRecovery: mode === "attack" && phase.landingRecovery,
      diveLandingMix:
        mode === "attack" && "diveLandingMix" in phase
          ? phase.diveLandingMix
          : undefined,
      height: mode === "attack" ? phase.height : 0,
      z: mode === "attack" ? phase.z : 0,
      impact: phase.threat ? HARROW.markerLead : HARROW.spinWind,
      cycle: phase.sample,
    };
  }
  if (kind === "calyx") {
    const cycle = time % 6.6,
      shot = cycle >= 3,
      sample = shot ? cycle - 3 : cycle;
    const clip: HoundClip =
      mode === "move"
        ? "Locomotion"
        : mode === "idle"
          ? "Idle"
          : sample < (shot ? 2.8 : 2.2)
            ? shot
              ? "PollenShot"
              : "Slam"
            : "Idle";
    return {
      clip,
      sample: mode === "attack" ? sample : mode === "move" ? time * 3 : time,
      height: 0,
      impact: shot ? 1.6 : 1,
      cycle: sample,
    };
  }
  // BASTION は骨格の再生ではなく bastion-report.ts の台本で動かす。
  if (kind === "bastion")
    return {
      clip: "Idle" as HoundClip,
      sample: time,
      height: 0,
      impact: 1,
      cycle: time,
    };
  if (kind === "boss" && mode === "attack") return foundryReportAttack(time);
  const base =
    STRUCTURE_TIMING[kind === "ant" || kind === "spider" ? "crawler" : kind];
  const spec = kind === "ant" ? { ...base, impact: 0.8, duration: 1.55 } : base;
  const cycle = time % (spec.duration + 0.8);
  let clip: HoundClip =
    mode === "move"
      ? "Locomotion"
      : mode === "attack" && cycle < spec.duration
        ? "Lunge"
        : "Idle";
  let sample = mode === "attack" ? cycle : time;
  if (kind === "boss" && mode === "move")
    sample = foundryWalkSeconds(time * ENEMIES.boss.speed, reportFoundryScale);
  if (kind === "ant" && mode === "attack" && clip === "Lunge")
    sample = cycle < 0.8 ? (cycle / 0.8) * 0.45 : 0.45 + cycle - 0.8;
  let height = 0;
  if (kind === "spider" && mode === "move") {
    const t = time % 2;
    clip = "Locomotion";
    sample = t;
    // Inspection arc fits the resting camera; combat jump distance is unchanged.
    height =
      t > 0.4 && t < 1.25 ? Math.sin(((t - 0.4) / 0.85) * Math.PI) * 0.65 : 0;
  }
  const strikeAge = cycle - spec.impact;
  const z =
    kind === "crawler" && mode === "attack" && strikeAge >= 0
      ? -PLEAT_STRIKE.travel *
        Math.min(1, strikeAge / PLEAT_STRIKE.duration)
      : 0;
  return { clip, sample, height, z, impact: spec.impact, cycle };
}

const catenaTarget = { x: 11, y: 1.2, z: -14 };
const catenaIndividual = { kind: "boss", size: spawnSize("boss", true, 0) };

function reportLaserAge(time: number, optic: number) {
  const elapsed = time - optic * FOUNDRY_LASER_STAGGER - FOUNDRY_LASER_WARNING;
  const phase = elapsed % FOUNDRY_LASER_INTERVAL;
  return phase >= FOUNDRY_LASER_INTERVAL - FOUNDRY_LASER_WARNING
    ? phase - FOUNDRY_LASER_INTERVAL
    : phase;
}

export function reportWorm(mode: ReportMotion, time: number): Enemy {
  const distance =
    mode === "move"
      ? -time * FOUNDRY_SPEED * enemySpeedFactor(catenaIndividual)
      : 0;
  const jumpAge = (time % OMEGA.cooldown) - 8;
  const jumping =
    mode === "attack" &&
    jumpAge >= 0 &&
    jumpAge < OMEGA.brace + OMEGA.warn + OMEGA.flight;
  const nodes = Array.from({ length: WORM_UNIT_COUNT }, (_, i) => {
    const optic = foundryOptic(i, WORM_UNIT_COUNT - 1);
    const age = optic === undefined ? Infinity : reportLaserAge(time, optic);
    return {
      x: 0,
      y: 0,
      z: distance + i * FOUNDRY_UNIT_PITCH * enemySize(catenaIndividual),
      heading: Math.PI,
      partHp: i === 0 ? 100 : 50,
      ...(mode === "attack" &&
      !jumping &&
      age >= -FOUNDRY_LASER_WARNING &&
      age < 0
        ? {
            pulseAim: { ...catenaTarget },
            acidAt: time - age,
          }
        : {}),
    };
  });
  const omega = jumping
    ? {
        at: time - jumpAge,
        ground: nodes.map((n) => ({
          x: n.x,
          y: n.y,
          z: n.z,
          heading: n.heading,
        })),
        peak: nodes.map((n) => ({
          x: n.x,
          y: n.y + 6,
          z: n.z,
          heading: n.heading,
        })),
      }
    : undefined;
  if (omega)
    omegaPose(omega, time).forEach((pose, i) => Object.assign(nodes[i], pose));
  return {
    id: 1,
    kind: "boss",
    size: catenaIndividual.size,
    ...nodes[0],
    ...(omega ? { omega } : {}),
    segments: nodes.slice(1),
    hp: 800,
    maxHp: 800,
    cool: 0,
    wind: 0,
    hurt: 0,
    tx: 0,
    tz: 0,
  };
}

/** Compact visual effects indicate the direction and kind of the observed attack. */
export class ReportEffects {
  readonly root = new T.Group();
  private readonly harrow = new HarrowEffects();
  private readonly omega = new OmegaWarning();
  private readonly harrowMissiles = reportHarrowMissiles();
  private readonly harrowAirMissiles = reportHarrowMissiles(true);
  private readonly harrowSnipeMissiles = reportHarrowMissiles(false, "snipe");
  private readonly harrowBombMissiles = reportHarrowMissiles(true, "bomb");
  private material = new T.MeshBasicMaterial({
    color: 0x7aeaff,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });
  private ring = new T.Mesh(
    new T.TorusGeometry(1, 0.026, 6, 64),
    this.material,
  );
  private bolts = Array.from(
    { length: 8 },
    () => new T.Mesh(new T.SphereGeometry(0.095, 8, 6), this.material),
  );
  private beams = Array.from(
    { length: 8 },
    () => new T.Mesh(new T.CylinderGeometry(0.025, 0.025, 1, 6), this.material),
  );
  private readonly catenaWarning = new T.MeshBasicMaterial(
    foundryWarningMaterial,
  );
  private readonly catenaShot = new T.MeshBasicMaterial({ color: 0xcaffff });
  private readonly catenaBeams = Array.from({ length: 8 }, (_, optic) => {
    const mesh = new T.Mesh(new T.BoxGeometry(1, 1, 1), this.catenaWarning);
    mesh.name = `CATENA_OPTIC_${optic}`;
    return mesh;
  });
  constructor() {
    this.omega.mesh.name = "CATENA_LANDING_WARNING";
    this.ring.rotation.x = Math.PI / 2;
    // Report models use authored units, while combat uses HARROW.scale.
    this.harrow.root.scale.setScalar(1 / HARROW.scale);
    this.root.add(
      this.ring,
      ...this.bolts,
      ...this.beams,
      ...this.catenaBeams,
      this.harrow.root,
      this.omega.mesh,
    );
  }
  update(
    kind: ReportEnemyKind,
    worm: boolean,
    mode: ReportMotion,
    time: number,
    selectedHarrowAttack?: HoundClip,
    harrowBatch?: HoundMotionBatch,
  ) {
    this.root.children.forEach((o) => (o.visible = false));
    this.harrow.update(null);
    if (mode !== "attack") return;
    const pose = reportPose(kind, mode, time, selectedHarrowAttack);
    if (kind === "harrow") {
      const phase = reportHarrowPhase(time, selectedHarrowAttack);
      this.harrow.root.visible = true;
      const attack =
        phase.clip === "Spin" || phase.clip === "Glide" || phase.clip === "Dive"
          ? phase.clip
          : undefined;
      const enemies: Enemy[] = attack
        ? [
            {
              id: 1,
              kind: "harrow",
              x: 0,
              y: phase.height * HARROW.scale,
              z: 0,
              hp: 100,
              maxHp: 100,
              cool: 0,
              wind: 0,
              hurt: 0,
              tx: 0,
              tz: 0,
              harrow: {
                kind: attack,
                started: 0,
                fired: false,
                yaw: Math.PI,
                to: { x: 0, y: 0, z: 0 },
              },
            },
          ]
        : [];
      this.harrow.update(
        {
          time: phase.sample,
          harrowMissiles:
            phase.clip === "Snipe"
              ? this.harrowSnipeMissiles
              : phase.clip === "BombPass"
                ? this.harrowBombMissiles
                : phase.threat
                  ? phase.clip === "AirThreat"
                    ? this.harrowAirMissiles
                    : this.harrowMissiles
                  : [],
          enemies,
        },
        harrowBatch,
      );
      return;
    }
    const age = pose.cycle - pose.impact;
    this.material.opacity = 0.8;
    this.material.color.setHex(kind === "calyx" ? 0xcbb957 : 0x7aeaff);
    if (kind === "boss" && !worm && pose.clip === "Leap") {
      const radius = FOUNDRY_ATTACKS.leap.radius / reportFoundryScale;
      this.material.color.setHex(age < 0 ? 0xff4433 : 0x7aeaff);
      this.material.opacity = age < 0 ? 0.8 : Math.max(0, 0.8 - age * 2);
      this.ring.visible = this.material.opacity > 0;
      this.ring.scale.setScalar(age < 0 ? radius : radius * (1 + age));
      this.ring.position.set(0, 0.06, 0);
      return;
    }
    if (kind === "boss" && !worm && pose.clip === "Barrage") {
      const { range, shots, shotInterval, speed } = FOUNDRY_ATTACKS.barrage;
      const pitch = Math.atan2(
        FOUNDRY_TARGET_HEIGHT - ENEMIES.boss.aim * reportFoundryScale,
        range,
      );
      const last = Math.min(shots, Math.floor(age / shotInterval)) - 1;
      this.bolts.forEach((bolt, index) => {
        const shot = last - index;
        if (shot < 0) return;
        const travel =
          ((age - (shot + 1) * shotInterval) * speed) / reportFoundryScale;
        const yaw = foundryBarrageOffset(shot);
        bolt.visible = true;
        bolt.scale.setScalar(1);
        bolt.position.set(
          -Math.sin(yaw) * Math.cos(pitch) * travel,
          ENEMIES.boss.aim + Math.sin(pitch) * travel,
          -Math.cos(yaw) * Math.cos(pitch) * travel,
        );
      });
      return;
    }
    if (kind === "calyx") {
      if (age < 0) return;
      if (time % 6.6 < 3) {
        if (age > 0.3) return;
        this.ring.visible = true;
        this.ring.scale.setScalar(0.15 + age * 4);
        this.ring.position.set(0, 0.06, -0.5 - age * 3);
      } else {
        if (age > 1.2) return;
        const bolt = this.bolts[0],
          origin = calyxMuzzle({ x: 0, y: 0, z: 0 }, Math.PI),
          flight = 1.2,
          dy = (0.04 - origin.y) / flight + 0.5 * CALYX.gravity * flight;
        bolt.visible = true;
        bolt.scale.setScalar(2);
        bolt.position.set(
          0,
          origin.y + dy * age - 0.5 * CALYX.gravity * age * age,
          origin.z + ((-8 - origin.z) / flight) * age,
        );
      }
      return;
    }
    if (worm) {
      const e = reportWorm(mode, time);
      this.omega.update([e], time);
      this.omega.mesh.visible = !!e.omega;
      if (e.omega) return;
      [e, ...e.segments!].forEach((node, i) => {
        const optic = foundryOptic(i, e.segments!.length);
        if (optic === undefined) return;
        const beam = this.catenaBeams[optic];
        const pose = foundryWarningPose(node, i, enemySize(e), time, []);
        if (pose) {
          beam.visible = true;
          beam.material = this.catenaWarning;
          beam.position.set(pose.x, pose.y, pose.z);
          beam.rotation.set(pose.pitch, pose.yaw, 0, "YXZ");
          beam.scale.set(pose.width, pose.height, pose.length);
          return;
        }
        const age = reportLaserAge(time, optic);
        if (age < 0 || age > 2) return;
        const origin = foundryLaserOrigin(node, i, enemySize(e));
        const traveled = age * FOUNDRY_LASER_SPEED;
        if (traveled > foundryLaserWarningLine(origin, catenaTarget, []).length)
          return;
        const d = foundryLaserDirection(origin, catenaTarget);
        beam.visible = true;
        beam.material = this.catenaShot;
        beam.scale.set(0.055, 0.055, 1.2);
        beam.rotation.set(
          -Math.atan2(d.y, Math.hypot(d.x, d.z)),
          Math.atan2(d.x, d.z),
          0,
          "YXZ",
        );
        beam.position.set(
          origin.x + d.x * (traveled - 0.6),
          origin.y + d.y * (traveled - 0.6),
          origin.z + d.z * (traveled - 0.6),
        );
      });
      return;
    }
    if (age < 0 || age > 0.65) return;
    this.material.opacity = 0.9 * (1 - age / 0.7);
    if (kind === "ant") {
      reportVolleyPositions(age).forEach((position, index) => {
        const bolt = this.bolts[index];
        bolt.visible = true;
        bolt.position.set(position.x, position.y, position.z);
        bolt.scale.setScalar(1);
      });
      return;
    }
    if (kind === "crawler") {
      this.ring.visible = true;
      this.ring.scale.setScalar(0.25 + age * 4);
      this.ring.position.set(0, 0.06, -PLEAT_STRIKE.travel);
    } else if (kind === "spider" || kind === "boss") {
      this.ring.visible = true;
      const scale = kind === "boss" ? 0.6 + age * 7 : 0.25 + age * 4;
      this.ring.scale.setScalar(scale);
      this.ring.position.set(0, 0.06, 0);
    } else if (kind === "hornet") {
      this.line(
        this.beams[0],
        new T.Vector3(0, 1, -0.4),
        new T.Vector3(0, -1, -4),
        1,
      );
    } else {
      const count = 1;
      for (let i = 0; i < count; i++) {
        const bolt = this.bolts[i],
          angle = (i - (count - 1) / 2) * 0.2;
        bolt.visible = true;
        bolt.position.set(
          Math.sin(angle) * age * 6,
          1.1,
          -0.8 - Math.cos(angle) * age * 6,
        );
        bolt.scale.setScalar(kind === "spitter" ? 2 : 1);
      }
    }
  }
  private line(mesh: T.Mesh, a: T.Vector3, b: T.Vector3, width: number) {
    mesh.visible = true;
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      b.clone().sub(a).normalize(),
    );
    mesh.scale.set(width, a.distanceTo(b), width);
  }
  dispose() {
    this.catenaWarning.dispose();
    this.catenaShot.dispose();
    this.harrow.dispose();
    this.omega.mesh.material.dispose();
    this.root.children.forEach((o) => (o as T.Mesh).geometry.dispose());
    this.material.dispose();
    this.root.removeFromParent();
  }
}
