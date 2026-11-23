export const VOICE_SHORT_ENEMY_THRESHOLD = 6;
export type VoiceVariant = "a" | "b";
export type VoiceVariations = VoiceVariant | "single";

/** 完全な台詞キーごとに、直前に鳴ったバリエーションを覚える。 */
export class VoiceClipResolver {
  private last = new Map<string, VoiceVariant>();

  candidates(key: string, enemies: number, variant?: VoiceVariations) {
    if (variant === "single") return [key];
    const first = this.last.get(key) === "a" ? "b" : "a";
    const keys = variant
      ? [`${key}-${variant}`]
      : [`${key}-${first}`, `${key}-${first === "a" ? "b" : "a"}`, key];
    return enemies >= VOICE_SHORT_ENEMY_THRESHOLD
      ? keys.flatMap((candidate) => [`${candidate}-short`, candidate])
      : keys;
  }

  resolve(
    key: string,
    enemies: number,
    hasClip: (key: string) => boolean,
    variant?: VoiceVariations,
  ) {
    return this.candidates(key, enemies, variant).find(hasClip);
  }

  played(key: string, path: string) {
    const variant = path.slice(key.length).split("-")[1];
    if (variant === "a" || variant === "b") this.last.set(key, variant);
  }
}
