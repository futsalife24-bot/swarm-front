import { isLmfVoice, type LmfVoiceId } from "./lmf-voices";

export const VOICE_PURCHASES_KEY = "swarm-front-voice-purchases-v1";
export type VoiceStorage = Pick<Storage, "getItem" | "setItem">;

export function localVoiceStorage(): VoiceStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function readVoicePurchases(store: VoiceStorage): LmfVoiceId[] {
  const saved: unknown = JSON.parse(store.getItem(VOICE_PURCHASES_KEY) ?? "[]");
  if (!Array.isArray(saved)) throw Error("ボイスの購入記録を読み込めません。");
  return [...new Set(saved.filter(isLmfVoice))];
}

export function hasVoicePurchase(
  voice: LmfVoiceId,
  store = localVoiceStorage(),
): boolean {
  try {
    return !!store && readVoicePurchases(store).includes(voice);
  } catch {
    return false;
  }
}
