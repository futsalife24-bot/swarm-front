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
    url: "assets/voice-packs/control-voice-hiromi-v5.bin",
    bytes: 6795573,
    sha256: "0602e69c9690660720d23024773e6ead082db13247955f2a86b9be84c8a686df",
    clips: 167,
    sets: { "voice-control-hiromi-v1": 123, "voice-tutorial-hiromi-v1": 44 },
  },
  {
    role: "control",
    voice: "hiyori",
    url: "assets/voice-packs/control-voice-hiyori-v5.bin",
    bytes: 4972335,
    sha256: "7f65564034329f7e81c5545c92d458a8019e6fe971f865fbbf460620fcd74e02",
    clips: 133,
    sets: { "voice-control-hiyori-v1": 123, "voice-tutorial-hiyori-v1": 10 },
  },
  {
    role: "control",
    voice: "yoko",
    url: "assets/voice-packs/control-voice-yoko-v5.bin",
    bytes: 5303926,
    sha256: "f97d22da9ea8f844819ade75fdd47efb2c1183ee34c7429b8193a1c06549e45e",
    clips: 133,
    sets: { "voice-control-yoko-v1": 123, "voice-tutorial-yoko-v1": 10 },
  },
  {
    role: "control",
    voice: "borus",
    url: "assets/voice-packs/control-voice-borus-v1.bin",
    bytes: 19928345,
    sha256: "7569d5000610f28be4d49e572147d232f3070cb0826485a9655748e22fc123a2",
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
    bytes: 22001655,
    sha256: "70b5dce61e974bfad3f2e05f1accd7240de1bb2fbc15013ea5698dadba8add98",
    clips: 624,
    sets: { "voice-control-kabaru-v1": 624 },
  },
  {
    role: "control",
    voice: "ryua",
    url: "assets/voice-packs/control-voice-ryua-v1.bin",
    bytes: 24001202,
    sha256: "11b29d008febc49d45f45eec685cfda31b9e9533f0686a1b0f74276fe642e1a5",
    clips: 624,
    sets: { "voice-control-ryua-v1": 624 },
  },
  {
    role: "control",
    voice: "mogu",
    url: "assets/voice-packs/control-voice-mogu-v1.bin",
    bytes: 19557189,
    sha256: "fcbea3aab4c30fda74de3218e6f37ee02f473c009c2c1dfdd683d848b8b405f0",
    clips: 624,
    sets: { "voice-control-mogu-v1": 624 },
  },
  {
    role: "control",
    voice: "raseru",
    url: "assets/voice-packs/control-voice-raseru-v1.bin",
    bytes: 23460778,
    sha256: "7757c2671be6f26c01971e79d97cfebae01cbf941eb57fd95c3ebd6b38ce5daf",
    clips: 624,
    sets: { "voice-control-raseru-v1": 624 },
  },
  {
    role: "control",
    voice: "monshitto",
    url: "assets/voice-packs/control-voice-monshitto-v1.bin",
    bytes: 24211439,
    sha256: "6d9ce50d4257f88cdfc21d8fccb25ac648acd0bced3cba7461d66dfe188172b4",
    clips: 624,
    sets: { "voice-control-monshitto-v1": 624 },
  },
  {
    role: "control",
    voice: "nikorasu",
    url: "assets/voice-packs/control-voice-nikorasu-v1.bin",
    bytes: 17818234,
    sha256: "8794f71af36403c521c1425c66460f772c81ab11beebabe8979b5e68e0f42827",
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
