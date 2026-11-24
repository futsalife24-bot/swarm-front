import { ENEMIES } from "../shared/defs";
import type { Enemy } from "../shared/game";

/** Walking starts above this share of the species' authored speed. */
export const GAIT_START_RATIO = 0.25;
/** Once walking, keep walking down to this share (hysteresis). */
export const GAIT_STOP_RATIO = 0.12;
/** A drawn stop must last this long before the walk cycle hands over to Idle. */
export const GAIT_STOP_HOLD = 0.2;

type GaitState = { moving: boolean; still: number; seen: number };

/**
 * Presentation-only walk/idle decision from the drawn speed (distance per
 * second), so a slow ANOMALY reads the same at 30, 60, 120 or 144 fps and a
 * late snapshot (a frame or two without motion) does not flip it to Idle.
 * Never feeds combat, hits or the authority.
 */
export class EnemyGait {
  private states = new Map<string, GaitState>();
  private frame = 0;

  clear() {
    this.states.clear();
  }

  /** Call once per rendered frame before update(); prunes vanished entities. */
  beginFrame() {
    this.frame++;
    if (this.frame % 300 === 0)
      for (const [key, s] of this.states)
        if (this.frame - s.seen > 300) this.states.delete(key);
  }

  update(
    key: string,
    kind: Enemy["kind"],
    distance: number,
    dt: number,
  ): boolean {
    let s = this.states.get(key);
    if (!s) {
      s = { moving: false, still: GAIT_STOP_HOLD, seen: this.frame };
      this.states.set(key, s);
    }
    s.seen = this.frame;
    // A frame without elapsed time carries no speed information.
    if (!(dt > 0) || !Number.isFinite(distance)) return s.moving;
    const speed = distance / dt,
      base = ENEMIES[kind]?.speed ?? 1;
    if (speed > Math.max(0.02, base * GAIT_START_RATIO)) {
      s.moving = true;
      s.still = 0;
    } else if (speed < Math.max(0.01, base * GAIT_STOP_RATIO)) {
      s.still += dt;
      if (s.still >= GAIT_STOP_HOLD) s.moving = false;
    } else if (s.moving) s.still = 0;
    return s.moving;
  }
}
