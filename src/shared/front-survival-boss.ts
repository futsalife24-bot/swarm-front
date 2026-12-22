import { ENEMIES } from "./defs";
import { blocked, event, spawn, type World } from "./game";
import { mapFor } from "./stages";
import { supportHeight } from "./terrain";

const INTERVAL = 300;
const INGRESS = [
  { x: -34, z: -34 },
  { x: 34, z: -34 },
  { x: -34, z: 34 },
  { x: 34, z: 34 },
  { x: 0, z: -38 },
  { x: 0, z: 38 },
];

/** Battle time, not wall time, determines each survival milestone. */
export function scheduleSurvivalBoss(
  run: {
    mode: string;
    world: World;
    survivalBossIndex?: number;
  },
  previousTime: number,
) {
  if (run.mode !== "survival") return;
  const w = run.world;
  // An older saved run skips past milestones, but still receives a boss when
  // its first resumed tick crosses the next milestone.
  const handled = (run.survivalBossIndex ??= Math.floor(
    Math.max(0, previousTime + 1e-8) / INTERVAL,
  ));
  const due = Math.floor((w.time + 1e-8) / INTERVAL);
  if (due <= handled) return;
  const blocks = mapFor(w).blocks;
  const { radius, cruise } = ENEMIES.boss;
  const players = w.players.filter((p) => p.hp > 0 && p.connected);
  const distance = (point: (typeof INGRESS)[number]) =>
    Math.min(
      ...players.map((p) => Math.hypot(point.x - p.x, point.z - p.z)),
      Infinity,
    );
  // Prefer the safest existing ingress. If every player covers one, still
  // spawn at the farthest passable ingress so the milestone cannot stall.
  const point =
    INGRESS.filter(
      (p) =>
        !blocked(p.x, p.z, radius, cruise, blocks) &&
        !blocked(
          p.x,
          p.z,
          radius,
          supportHeight(p.x, p.z, blocks) + cruise,
          blocks,
        ),
    ).sort((a, b) => distance(b) - distance(a))[0] ?? INGRESS[0];
  for (let index = handled + 1; index <= due; index++) {
    // Milestone bosses have their own slots: normal enemy caps and a surviving
    // earlier boss must never consume a later milestone.
    const boss = spawn(w, "boss", point.x, point.z, "crown", 0, true);
    if (!boss) return;
    boss.hp = boss.maxHp = 7200 * w.scale;
    boss.active = true;
    event(w, {
      type: "burst",
      silent: true,
      radius: 8,
      x: boss.x,
      y: boss.y + 2,
      z: boss.z,
    });
    run.survivalBossIndex = index;
  }
}
