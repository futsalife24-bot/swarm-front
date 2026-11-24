/** 量産音声の納品フォルダ名と共通のキャラID。 */
export const LMF_CONTROL_VOICES = [
  "borus",
  "burou",
  "kabaru",
  "ryua",
  "mogu",
  "raseru",
  "monshitto",
  "nikorasu",
] as const;
export const LMF_SOLDIER_VOICES = [
  "borus",
  "kabaru",
  "nikorasu",
  "safil",
  "muuto",
  "kougen",
] as const;

export type LmfControlVoiceId = (typeof LMF_CONTROL_VOICES)[number];
export type LmfSoldierVoiceId = (typeof LMF_SOLDIER_VOICES)[number];
export type LmfVoiceId = LmfControlVoiceId | LmfSoldierVoiceId;

export const LMF_VOICE_NAMES: Record<LmfVoiceId, string> = {
  borus: "ボルス",
  burou: "ブロウ",
  kabaru: "カバル",
  ryua: "リュア",
  mogu: "モグ",
  raseru: "ラセル",
  monshitto: "モンシット",
  nikorasu: "ニコラス",
  safil: "サフィル",
  muuto: "ムゥト",
  kougen: "コウゲン",
};

export const isLmfControlVoice = (id: unknown): id is LmfControlVoiceId =>
  LMF_CONTROL_VOICES.includes(id as LmfControlVoiceId);
export const isLmfSoldierVoice = (id: unknown): id is LmfSoldierVoiceId =>
  LMF_SOLDIER_VOICES.includes(id as LmfSoldierVoiceId);
export const isLmfVoice = (id: unknown): id is LmfVoiceId =>
  isLmfControlVoice(id) || isLmfSoldierVoice(id);
