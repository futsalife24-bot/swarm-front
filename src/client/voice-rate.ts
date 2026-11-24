export const VOICE_RATE_KEYS = {
  control: "swarm-front-control-voice-rate-v1",
  soldier: "swarm-front-soldier-voice-rate-v1",
} as const;
export const VOICE_RATES = [1, 1.1, 1.2, 1.3, 1.4, 1.5] as const;
export type VoiceRate = (typeof VOICE_RATES)[number];
type VoiceRole = keyof typeof VOICE_RATE_KEYS;

export const isVoiceRate = (rate: number): rate is VoiceRate =>
  VOICE_RATES.includes(rate as VoiceRate);

export function loadVoiceRate(role: VoiceRole): VoiceRate {
  try {
    const rate = Number(localStorage.getItem(VOICE_RATE_KEYS[role]));
    return isVoiceRate(rate) ? rate : 1;
  } catch {
    return 1;
  }
}
export function saveVoiceRate(role: VoiceRole, rate: VoiceRate) {
  if (!isVoiceRate(rate)) return false;
  try {
    localStorage.setItem(VOICE_RATE_KEYS[role], String(rate));
    return true;
  } catch {
    return false;
  }
}
