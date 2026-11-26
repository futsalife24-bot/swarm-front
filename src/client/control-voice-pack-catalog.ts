// 自動生成: node scripts/build-voice-packs.mjs（手で編集しない）
// 管制AI・兵士ボイスの任意ダウンロード用パック一覧。
import type { ControlVoiceId } from "./control-voice";
import type { LmfSoldierVoiceId } from "./lmf-voices";
export type ControlVoicePackEntry = (
  | { role: "control"; voice: ControlVoiceId }
  | { role: "soldier"; voice: LmfSoldierVoiceId }
) & {
  url: string;
  bytes: number;
  sha256: string;
  clips: number;
  sets: Record<string, number>;
};
export type VoicePackRole = ControlVoicePackEntry["role"];
export const CONTROL_VOICE_PACK_FORMAT = 1;
export const CONTROL_VOICE_PACKS: readonly ControlVoicePackEntry[] = [
  {
    role: "control",
    voice: "hiromi",
    url: "assets/voice-packs/control-voice-hiromi-v6.bin",
    bytes: 6795573,
    sha256: "5e8365aac196e61c14c0dd2da2288464a2efeb1eeecda57d49973498905be807",
    clips: 167,
    sets: { "voice-control-hiromi-v1": 123, "voice-tutorial-hiromi-v1": 44 },
  },
  {
    role: "control",
    voice: "hiyori",
    url: "assets/voice-packs/control-voice-hiyori-v6.bin",
    bytes: 4981948,
    sha256: "c714193fea0a9fe752fc0fe7ce0bb433e0074091569fc9b78cfab5a3c79622a1",
    clips: 133,
    sets: { "voice-control-hiyori-v1": 123, "voice-tutorial-hiyori-v1": 10 },
  },
  {
    role: "control",
    voice: "yoko",
    url: "assets/voice-packs/control-voice-yoko-v6.bin",
    bytes: 5303926,
    sha256: "184f6d47f94b760723d23f103b0ab5e9d5ae7ba58914145b68ac896cbea09546",
    clips: 133,
    sets: { "voice-control-yoko-v1": 123, "voice-tutorial-yoko-v1": 10 },
  },
  {
    role: "control",
    voice: "borus",
    url: "assets/voice-packs/control-voice-borus-v1.bin",
    bytes: 19928972,
    sha256: "d207501c186b2a29b537012361851977b41fb5a4d2415c02410af265aa316dda",
    clips: 624,
    sets: { "voice-control-borus-v1": 624 },
  },
  {
    role: "control",
    voice: "burou",
    url: "assets/voice-packs/control-voice-burou-v1.bin",
    bytes: 19483633,
    sha256: "4b40779a6fc849ef60d74d977507546e43c05e0a48baf2c5407f69df88b5e605",
    clips: 624,
    sets: { "voice-control-burou-v1": 624 },
  },
  {
    role: "control",
    voice: "kabaru",
    url: "assets/voice-packs/control-voice-kabaru-v1.bin",
    bytes: 21999147,
    sha256: "32bc0921b08dc79326a5e59342799ddc2bd0c67477e78b88af481d18871cb4a6",
    clips: 624,
    sets: { "voice-control-kabaru-v1": 624 },
  },
  {
    role: "control",
    voice: "ryua",
    url: "assets/voice-packs/control-voice-ryua-v1.bin",
    bytes: 23999948,
    sha256: "33de261a2b24c1d4378b787fda67c37dc043d33c34215f5465611e4dd395f343",
    clips: 624,
    sets: { "voice-control-ryua-v1": 624 },
  },
  {
    role: "control",
    voice: "mogu",
    url: "assets/voice-packs/control-voice-mogu-v1.bin",
    bytes: 19556562,
    sha256: "e67948575835c4ee00425b3c3f39a4ef29804b2ebc8a37f2eddb990f87ba6a0d",
    clips: 624,
    sets: { "voice-control-mogu-v1": 624 },
  },
  {
    role: "control",
    voice: "raseru",
    url: "assets/voice-packs/control-voice-raseru-v1.bin",
    bytes: 23462867,
    sha256: "0b68f06319729687e3ba8a1a7ccc61b70725ea066240c454f4a13e45402148d3",
    clips: 624,
    sets: { "voice-control-raseru-v1": 624 },
  },
  {
    role: "control",
    voice: "monshitto",
    url: "assets/voice-packs/control-voice-monshitto-v1.bin",
    bytes: 24211439,
    sha256: "8d0a44c4c07f00f6cd5463d5b052db2e7e52cabe1cf04774ceff731efe43af2e",
    clips: 624,
    sets: { "voice-control-monshitto-v1": 624 },
  },
  {
    role: "control",
    voice: "nikorasu",
    url: "assets/voice-packs/control-voice-nikorasu-v1.bin",
    bytes: 17818442,
    sha256: "aa7df1ba0c9ed6f110643d130f67517a961a9ab4c4b24464327eb378a2fe4abc",
    clips: 624,
    sets: { "voice-control-nikorasu-v1": 624 },
  },
  {
    role: "soldier",
    voice: "borus",
    url: "assets/voice-packs/soldier-voice-borus-v1.bin",
    bytes: 601685,
    sha256: "9689121ebbeeeeb76ca9e64ddf83169eb5c8b90ccac78d591ec641ab36065229",
    clips: 28,
    sets: { "voice-soldier-borus-v1": 28 },
  },
  {
    role: "soldier",
    voice: "kabaru",
    url: "assets/voice-packs/soldier-voice-kabaru-v1.bin",
    bytes: 599625,
    sha256: "cb982213c139f845fd8c1bb98ee60780ce572cbfa6d1c55a3f6574315699735c",
    clips: 28,
    sets: { "voice-soldier-kabaru-v1": 28 },
  },
  {
    role: "soldier",
    voice: "nikorasu",
    url: "assets/voice-packs/soldier-voice-nikorasu-v1.bin",
    bytes: 441900,
    sha256: "c45e9f6d97cffc71725bd03307bca40519917bbf5631728aab86f484dc9e3c66",
    clips: 28,
    sets: { "voice-soldier-nikorasu-v1": 28 },
  },
  {
    role: "soldier",
    voice: "safil",
    url: "assets/voice-packs/soldier-voice-safil-v1.bin",
    bytes: 593329,
    sha256: "54ada038ecd7085ba49e7ada994e56792e4ebd289cdbddc3b58e2934ab3cce45",
    clips: 28,
    sets: { "voice-soldier-safil-v1": 28 },
  },
  {
    role: "soldier",
    voice: "muuto",
    url: "assets/voice-packs/soldier-voice-muuto-v1.bin",
    bytes: 602940,
    sha256: "ce134b0500623731b85f06889b0d1c593dff73604053393ed4f6e3eff07ca846",
    clips: 28,
    sets: { "voice-soldier-muuto-v1": 28 },
  },
  {
    role: "soldier",
    voice: "kougen",
    url: "assets/voice-packs/soldier-voice-kougen-v1.bin",
    bytes: 554272,
    sha256: "86f118b21251c0faca11d52830144b7fee860fb1713ea854cccc86ca4382f01d",
    clips: 28,
    sets: { "voice-soldier-kougen-v1": 28 },
  },
];
