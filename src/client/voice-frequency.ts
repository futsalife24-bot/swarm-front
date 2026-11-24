export const VOICE_FREQUENCY_LABELS = {
  high: "多い",
  medium: "そこそこ",
  low: "少ない",
} as const;

export const VOICE_FREQUENCY_KEYS = {
  control: "swarm-front-control-voice-frequency-v1",
  soldier: "swarm-front-soldier-voice-frequency-v1",
} as const;

export type VoiceFrequency = keyof typeof VOICE_FREQUENCY_LABELS;
export type VoiceCategory = keyof typeof VOICE_FREQUENCY_KEYS;
export type VoiceLineClassification = "critical" | "flavor";

export const isVoiceFrequency = (value: unknown): value is VoiceFrequency =>
  value === "high" || value === "medium" || value === "low";

export function loadVoiceFrequency(category: VoiceCategory): VoiceFrequency {
  try {
    const value = localStorage.getItem(VOICE_FREQUENCY_KEYS[category]);
    return isVoiceFrequency(value) ? value : "high";
  } catch {
    return "high";
  }
}

export function saveVoiceFrequency(
  category: VoiceCategory,
  frequency: VoiceFrequency,
): boolean {
  try {
    localStorage.setItem(VOICE_FREQUENCY_KEYS[category], frequency);
    return true;
  } catch {
    return false;
  }
}

export function shouldPlayVoice(
  category: VoiceCategory,
  line: { id: string; classification: VoiceLineClassification },
): boolean {
  if (line.classification === "critical") return true;
  const frequency = loadVoiceFrequency(category);
  if (frequency !== "medium") return frequency === "high";

  // 台詞IDの32ビットFNV-1aハッシュを使い、同じ台詞は毎回同じ結果にする。
  let hash = 0x811c9dc5;
  for (let i = 0; i < line.id.length; i++) {
    hash = Math.imul(hash ^ line.id.charCodeAt(i), 0x01000193);
  }
  return (hash & 0x800000) !== 0;
}
