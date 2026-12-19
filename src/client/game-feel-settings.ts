import type {
  EnvironmentPreferences,
  GameFeelLevel,
} from "./environment-preferences";
import type { Renderer } from "./render";
import * as T from "three";

export function applyGameFeelPreferences(
  view: Pick<Renderer, "killParticles" | "damageMotion" | "comboMotion"> &
    Partial<
      Pick<
        Renderer,
        | "hitFlash"
        | "buddySquash"
        | "predictionLine"
        | "combat"
        | "buddies"
        | "delayedHp"
        | "invincibleBlink"
        | "hitStop"
      >
    >,
  value: EnvironmentPreferences,
) {
  view.killParticles = value.killParticles;
  view.damageMotion = value.damageMotion;
  view.comboMotion = value.comboMotion;
  view.hitFlash = value.hitFlash;
  view.buddySquash = value.buddySquash;
  view.predictionLine = value.predictionLine;
  view.delayedHp = value.delayedHp;
  view.invincibleBlink = value.invincibleBlink;
  view.hitStop = value.hitStop;
  if (view.combat) {
    view.combat.hitFlash = value.hitFlash;
    view.combat.landingDust = value.landingDust;
  }
  if (view.buddies) view.buddies.squashLevel = value.buddySquash;
}

export function gameFeelScale(level: GameFeelLevel): number {
  return level === "subtle" ? 0.5 : level === "strong" ? 1.5 : 1;
}

export function gameFeelMotionScale(
  level: GameFeelLevel,
  reducedMotion: boolean,
): number {
  return reducedMotion
    ? Math.min(1, gameFeelScale(level))
    : gameFeelScale(level);
}

export function killParticleCount(
  level: GameFeelLevel,
  reducedMotion: boolean,
): number {
  return Math.round(4 * gameFeelMotionScale(level, reducedMotion));
}

const HIT_FLASH_TARGET = new T.Color(0xffe8b0);
export function hitFlashColor(normal: number, level: GameFeelLevel) {
  return new T.Color(normal).lerp(
    HIT_FLASH_TARGET,
    Math.min(1, gameFeelScale(level)),
  );
}

export function predictionOpacity(base: number, level: GameFeelLevel) {
  return base * (level === "subtle" ? 0.75 : level === "strong" ? 1.25 : 1);
}

export function landingDustValues(
  detail: number,
  level: GameFeelLevel,
  reduced: boolean,
) {
  const scale = gameFeelMotionScale(level, reduced);
  return {
    count: Math.round((detail < 0.9 ? 3 : 5) * scale),
    size: 0.4 * scale,
  };
}
