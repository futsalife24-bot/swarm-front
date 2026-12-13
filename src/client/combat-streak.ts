// Both the HUD and the sound mixer consume each new confirmed kill once.
// Use simulation time so choosing an upgrade does not eat the streak.
export const STREAK_WINDOW = 2.25;
export function streakTier(n: number) {
  return n >= 50 ? 5 : n >= 20 ? 4 : n >= 10 ? 3 : n >= 5 ? 2 : n >= 3 ? 1 : 0;
}

export class CombatStreak {
  last = -Infinity;
  count = 0;

  reset() {
    this.count = 0;
    this.last = -Infinity;
  }

  advance(now: number, kills = 0) {
    if (now < this.last || now - this.last > STREAK_WINDOW) this.count = 0;
    const previous = streakTier(this.count);
    if (kills) {
      this.last = now;
      this.count += kills;
    }
    const tier = streakTier(this.count);
    return tier > previous ? tier : 0;
  }
}
