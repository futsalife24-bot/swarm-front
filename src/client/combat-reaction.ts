import type { Matrix4 } from "three";
import type { Enemy } from "../shared/game";

export function hasImpactPose(kind: Enemy["kind"] | "worm") {
  return (
    kind === "crawler" ||
    kind === "ant" ||
    kind === "spider" ||
    kind === "spitter"
  );
}

// Snap back immediately, then settle through a small overshoot.
export function recoil(remaining: number) {
  if (!(remaining > 0)) return 0;
  const progress = Math.max(0, 1 - remaining / 0.15);
  return Math.cos(progress * 2.2) * (1 - progress) ** 2 * (1 + 2 * progress);
}

export function impactPulse(e: Enemy, reduced: boolean): number {
  if (
    reduced ||
    !(e.hurt > 0) ||
    e.wind > 0 ||
    e.hp <= 0 ||
    e.active === false ||
    (e.jump ?? 0) > 0 ||
    (e.perch ?? 0) > 0 ||
    !hasImpactPose(e.kind)
  )
    return 0;
  return recoil(e.hurt);
}

// Shear around the local ground plane. Feet and the support point stay planted.
export function applyGroundedRecoil(transform: Matrix4, impact: number) {
  const m = transform.elements;
  for (let axis = 0; axis < 3; axis++)
    m[4 + axis] += impact * (0.13 * m[8 + axis] - 0.055 * m[4 + axis]);
}
