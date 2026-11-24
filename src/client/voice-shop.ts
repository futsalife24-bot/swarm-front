import { unlockControlVoice } from "./control-voice";
import { isLmfControlVoice, isLmfVoice, type LmfVoiceId } from "./lmf-voices";
import type { ProgressSave } from "./progression-save";
import {
  localVoiceStorage,
  readVoicePurchases,
  VOICE_PURCHASES_KEY,
  type VoiceStorage,
} from "./voice-purchases";

export const VOICE_PRICE_COINS = 500;

export interface VoiceShopHost {
  readonly voiceStorage?: VoiceStorage;
  getVoiceCoins(): number;
  purchaseVoice(voice: LmfVoiceId): void;
  /** 購入前の試聴（購入状態は変えない）。未保存の声は先に保存する。無ければ試聴ボタンは出さない。 */
  auditionVoice?(
    role: "control" | "soldier",
    voice: LmfVoiceId,
    onProgress?: (received: number, total: number) => void,
  ): Promise<boolean | "filtered">;
}

export function purchaseVoice(
  voice: LmfVoiceId,
  getSave: () => ProgressSave,
  persist: (next: ProgressSave) => void,
  storage = localVoiceStorage(),
) {
  if (!isLmfVoice(voice)) throw Error("この声は購入できません。");
  if (!storage) throw Error("この端末には購入記録を保存できません。");
  let purchased: LmfVoiceId[];
  try {
    purchased = readVoicePurchases(storage);
  } catch {
    throw Error("ボイスの購入記録を読み込めません。");
  }
  if (purchased.includes(voice)) throw Error("購入済みの声です。");
  const save = getSave();
  if (save.coins < VOICE_PRICE_COINS)
    throw Error(`購入には攻略コインが${VOICE_PRICE_COINS}枚必要です。`);

  const next = structuredClone(save);
  next.coins -= VOICE_PRICE_COINS;
  persist(next);
  try {
    storage.setItem(VOICE_PURCHASES_KEY, JSON.stringify([...purchased, voice]));
  } catch {
    try {
      persist({ ...next, coins: save.coins });
    } catch {
      throw Error("購入記録を保存できず、コインも戻せませんでした。");
    }
    throw Error("購入記録を保存できませんでした。コインは戻しました。");
  }
  // 購入記録を両役割の解放に使い、管制の既存解放キーにも記録する。
  if (isLmfControlVoice(voice)) unlockControlVoice(voice, storage);
}
