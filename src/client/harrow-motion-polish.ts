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
      positions.push(
        ...p.applyQuaternion(q).multiplyScalar(modelScale).toArray(),
      );
      if (spin) rotations.push(...q.toArray());
    }
    clip.tracks.push(new T.VectorKeyframeTrack(".position", times, positions));
    if (spin)
      clip.tracks.push(
        new T.QuaternionKeyframeTrack(".quaternion", times, rotations),
      );
  }
  model.updateMatrixWorld(true);
}
