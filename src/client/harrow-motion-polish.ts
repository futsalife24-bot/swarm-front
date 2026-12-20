import * as T from "three";
import { HARROW_SCALE, harrowSpinRotation } from "../shared/harrow-motion";

export const HARROW_LANDING_RECOVERY = 0.3;
// The new Land starts in the air. Contact is at 58%, deepest flexion at 64%.
export const HARROW_LAND_PEAK = 0.64;
const modelScale = 18.75; // 1.36 wide at rest -> 25.5 in the original model frame
const center = 0.18; // midpoint between the two limb pairs, also the Spin pivot
const flightBase = 0.3768; // lowest vertex at the shared airborne seam
// Planted feet travel -0.1 along the authored X axis per clip second.
export const harrowWalkTime = (distance: number) =>
  distance / (0.1 * modelScale * HARROW_SCALE);

function smooth(x: number) {
  x = T.MathUtils.clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
}

// The front claws strike first. Let the hind legs settle into Land without
// snapping the whole body back to its standing pivot on the damage frame.
export const harrowDiveLandingMix = (age: number) => smooth(age / 0.5);

function alignDiveClaws(p: T.Vector3, q: T.Quaternion, u: number) {
  // In the -Z combat frame the front tips end near Z=-13.35 m. Aim for
  // the penultimate pair of middle marks (±7.1, -2.8), before instance yaw.
  const approach = smooth(u) / HARROW_SCALE;
  // Level the 1.43 m height difference at the end of the bank. Pivot about
  // the planted left tip so rolling the right claw down doesn't lift it.
  const roll = -T.MathUtils.degToRad(5) * smooth((u - 0.8) / 0.15);
  const level = new T.Quaternion().setFromAxisAngle(
    new T.Vector3(0, 0, 1),
    roll,
  );
  const pivot = new T.Vector3(-7.75 / HARROW_SCALE, 0, 0);
  p.sub(pivot).applyQuaternion(level).add(pivot);
  p.x += 0.25 * approach;
  p.z += 10.55 * approach;
  q.premultiply(level);
}

export function harrowLandingSample(
  age: number,
  duration: number,
  descending: boolean,
) {
  const elapsed = T.MathUtils.clamp(age, 0, duration);
  const peak = duration * HARROW_LAND_PEAK;
  if (descending) return peak * (elapsed / duration);
  // Dive and StaggerFall already reached ground. Start at contact, never in midair.
  const absorb = 0.14;
  return elapsed < absorb
    ? T.MathUtils.lerp(duration * 0.58, peak, smooth(elapsed / absorb))
    : T.MathUtils.lerp(
        peak,
        duration,
        smooth((elapsed - absorb) / (duration - absorb)),
      );
}

function altitude(clip: string, u: number) {
  if (clip.startsWith("Takeoff")) return flightBase * smooth((u - 0.25) / 0.24);
  if (clip === "Land" || clip === "StaggerFall")
    return flightBase * (1 - smooth(u / 0.56));
  // Match the final claw approach as the world descent eases to a stop.
  if (clip === "Dive")
    return (
      T.MathUtils.lerp(flightBase, 0.0932, smooth(u)) -
      0.065 * (1 - u) * smooth((u - 0.8) / 0.15)
    );
  return ["Flight", "Glide", "AirThreat", "BombPass"].includes(clip)
    ? flightBase
    : 0;
}

/** Adapt only the outer scene. Preserve all authored bones, including Flight's wrist lag. */
export function prepareHarrowModel(model: T.Group, clips: T.AnimationClip[]) {
  model.scale.setScalar(modelScale);
  model.rotation.y = Math.PI / 2; // +X to production -Z
  model.position.z = center * modelScale;
  const axis = new T.Vector3(0, 1, 0);
  for (const clip of clips) {
    if (clip.name === "Walk") clip.name = "Locomotion";
    if (clip.name === "Attack") clip.name = "Lunge";
    const spin = clip.name === "Spin";
    const dive = clip.name === "Dive";
    if (!spin && !altitude(clip.name, 0) && !altitude(clip.name, 1)) continue;
    // The world supplies travel, altitude and one rotation. Undo that turn about
    // the torso before applying the instance heading, without editing the rig.
    const times = clip.tracks.find(
      (t) => t.name === "tripoRoot.position",
    )!.times;
    const positions: number[] = [],
      rotations: number[] = [];
    for (const t of times) {
      const yaw = Math.PI / 2 - (spin ? harrowSpinRotation(t) : 0);
      const q = new T.Quaternion().setFromAxisAngle(axis, yaw);
      const p = new T.Vector3(
        -center,
        -altitude(clip.name, t / clip.duration),
        0,
      );
      p.applyQuaternion(q).multiplyScalar(modelScale);
      if (dive) alignDiveClaws(p, q, t / clip.duration);
      positions.push(...p.toArray());
      if (spin || dive) rotations.push(...q.toArray());
    }
    clip.tracks.push(new T.VectorKeyframeTrack(".position", times, positions));
    if (spin || dive)
      clip.tracks.push(
        new T.QuaternionKeyframeTrack(".quaternion", times, rotations),
      );
  }
  model.updateMatrixWorld(true);
}
