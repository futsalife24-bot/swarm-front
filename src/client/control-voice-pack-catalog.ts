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
    bytes: 20208805,
    sha256: "be7d3c26650c68887018e27f1cdff2cd4e7c968199a55d640dbb4114bb680ee4",
    clips: 624,
    sets: { "voice-control-borus-v1": 624 },
  },
  {
    role: "control",
    voice: "burou",
    url: "assets/voice-packs/control-voice-burou-v1.bin",
    bytes: 19741945,
    sha256: "8334a56843df49f29b39d6f3db0735ed139e29e1ffba28ad616521b7b110749d",
    clips: 624,
    sets: { "voice-control-burou-v1": 624 },
  },
  {
    role: "control",
    voice: "kabaru",
    url: "assets/voice-packs/control-voice-kabaru-v1.bin",
    bytes: 22768015,
    sha256: "d795a9ba27f52637578cc09760a8c508d318502e0af8f7c95cff61443e605350",
    clips: 624,
    sets: { "voice-control-kabaru-v1": 624 },
  },
  {
    role: "control",
    voice: "ryua",
    url: "assets/voice-packs/control-voice-ryua-v1.bin",
    bytes: 24894209,
    sha256: "5cca71719bd6f0afffe9ccb36647e76ff48255c8148d31157a6c25aecdad4d84",
    clips: 624,
    sets: { "voice-control-ryua-v1": 624 },
  },
  {
    role: "control",
    voice: "mogu",
    url: "assets/voice-packs/control-voice-mogu-v1.bin",
    bytes: 19909534,
    sha256: "a6ebb6f352ddc11167038f76fd6c86f479b31d1d1efce6aa569af1315ec04e82",
    clips: 624,
    sets: { "voice-control-mogu-v1": 624 },
  },
  {
    role: "control",
    voice: "raseru",
    url: "assets/voice-packs/control-voice-raseru-v1.bin",
    bytes: 24212497,
    sha256: "5cd697bc75e32cca9360de56ad5a11f658a19910592311f6f8152184b3213efc",
    clips: 624,
    sets: { "voice-control-raseru-v1": 624 },
  },
  {
    role: "control",
    voice: "monshitto",
    url: "assets/voice-packs/control-voice-monshitto-v1.bin",
    bytes: 25226062,
    sha256: "2a14368bb25d92b9a5a5626b02c13b1c6100552b9abe68a87fd17632d977ea68",
    clips: 624,
    sets: { "voice-control-monshitto-v1": 624 },
  },
  {
    role: "control",
    voice: "nikorasu",
    url: "assets/voice-packs/control-voice-nikorasu-v1.bin",
    bytes: 17926485,
    sha256: "a5a4918044492914399ded7c5230573b27a1703f763283a040c662ca8bd9e489",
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
    bytes: 602313,
    sha256: "7931960a3994ff8c304389352389d2d9f8734e2f336a1728069c0344480c23ab",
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
