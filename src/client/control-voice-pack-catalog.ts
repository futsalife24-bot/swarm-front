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
  previous?: { url: string; sha256: string };
  replaced?: { url: string; sha256: string; excludedKey: string };
};
export type VoicePackRole = ControlVoicePackEntry["role"];
export const CONTROL_VOICE_PACK_FORMAT = 1;
export const CONTROL_VOICE_PACKS: readonly ControlVoicePackEntry[] = [
  {
    role: "control",
    voice: "hiromi",
    url: "assets/voice-packs/control-voice-hiromi-v7.bin",
    bytes: 11037554,
    sha256: "5e87eb8c197f6ecc8fd192f3672e4f076c60bd9dd833510a4bb044d97b543f87",
    clips: 195,
    sets: { "voice-control-hiromi-v1": 151, "voice-tutorial-hiromi-v1": 44 },
    previous: {
      url: "assets/voice-packs/control-voice-hiromi-v6.bin",
      sha256:
        "5e8365aac196e61c14c0dd2da2288464a2efeb1eeecda57d49973498905be807",
    },
  },
  {
    role: "control",
    voice: "hiyori",
    url: "assets/voice-packs/control-voice-hiyori-v7.bin",
    bytes: 9107506,
    sha256: "06cbc31ea3867ff45c653d58b3e6fbf1e56a76c872d30c7375799be89463378d",
    clips: 161,
    sets: { "voice-control-hiyori-v1": 151, "voice-tutorial-hiyori-v1": 10 },
    previous: {
      url: "assets/voice-packs/control-voice-hiyori-v6.bin",
      sha256:
        "c714193fea0a9fe752fc0fe7ce0bb433e0074091569fc9b78cfab5a3c79622a1",
    },
  },
  {
    role: "control",
    voice: "yoko",
    url: "assets/voice-packs/control-voice-yoko-v7.bin",
    bytes: 9767769,
    sha256: "c0bc400cf89539f0f1144bd81f87f67ac47cf45aa7036def4ecdfd9d32716c64",
    clips: 161,
    sets: { "voice-control-yoko-v1": 151, "voice-tutorial-yoko-v1": 10 },
    previous: {
      url: "assets/voice-packs/control-voice-yoko-v6.bin",
      sha256:
        "184f6d47f94b760723d23f103b0ab5e9d5ae7ba58914145b68ac896cbea09546",
    },
  },
  {
    role: "control",
    voice: "borus",
    url: "assets/voice-packs/control-voice-borus-v2.bin",
    bytes: 24204619,
    sha256: "1286a271bb062e7e62300becfe6f8040fdf02e1086528cfa90d03e3b10b9a2c9",
    clips: 652,
    sets: { "voice-control-borus-v1": 652 },
    previous: {
      url: "assets/voice-packs/control-voice-borus-v1.bin",
      sha256:
        "d207501c186b2a29b537012361851977b41fb5a4d2415c02410af265aa316dda",
    },
  },
  {
    role: "control",
    voice: "burou",
    url: "assets/voice-packs/control-voice-burou-v2.bin",
    bytes: 23359713,
    sha256: "55544c139c1a174cc7c3ad43ed2f669c447d3b33d9079ee556bf35809d25c48a",
    clips: 652,
    sets: { "voice-control-burou-v1": 652 },
    previous: {
      url: "assets/voice-packs/control-voice-burou-v1.bin",
      sha256:
        "4b40779a6fc849ef60d74d977507546e43c05e0a48baf2c5407f69df88b5e605",
    },
  },
  {
    role: "control",
    voice: "kabaru",
    url: "assets/voice-packs/control-voice-kabaru-v2.bin",
    bytes: 26008574,
    sha256: "18f9f25e11dc7bfc593e105653ad6655e69ce16c40460b4b241e586a320ec5c7",
    clips: 652,
    sets: { "voice-control-kabaru-v1": 652 },
    previous: {
      url: "assets/voice-packs/control-voice-kabaru-v1.bin",
      sha256:
        "32bc0921b08dc79326a5e59342799ddc2bd0c67477e78b88af481d18871cb4a6",
    },
  },
  {
    role: "control",
    voice: "ryua",
    url: "assets/voice-packs/control-voice-ryua-v2.bin",
    bytes: 26166615,
    sha256: "932fad65add8be26c45dd9b401f0aefa1be46389a5ad7ca3eb79b5574515d020",
    clips: 652,
    sets: { "voice-control-ryua-v1": 652 },
    previous: {
      url: "assets/voice-packs/control-voice-ryua-v1.bin",
      sha256:
        "33de261a2b24c1d4378b787fda67c37dc043d33c34215f5465611e4dd395f343",
    },
  },
  {
    role: "control",
    voice: "mogu",
    url: "assets/voice-packs/control-voice-mogu-v2.bin",
    bytes: 23380157,
    sha256: "ae55879843a83c3bfeb0a37d22066a4963eea1d4c93858a13cb25fe03a43916d",
    clips: 652,
    sets: { "voice-control-mogu-v1": 652 },
    previous: {
      url: "assets/voice-packs/control-voice-mogu-v1.bin",
      sha256:
        "e67948575835c4ee00425b3c3f39a4ef29804b2ebc8a37f2eddb990f87ba6a0d",
    },
  },
  {
    role: "control",
    voice: "raseru",
    url: "assets/voice-packs/control-voice-raseru-v3.bin",
    bytes: 25941719,
    sha256: "1bd2a7e758b29a1da5f003f230c04e1bdedf57d12a6a161251058f41c07bbeac",
    clips: 652,
    sets: { "voice-control-raseru-v1": 652 },
    previous: {
      url: "assets/voice-packs/control-voice-raseru-v1.bin",
      sha256:
        "0b68f06319729687e3ba8a1a7ccc61b70725ea066240c454f4a13e45402148d3",
    },
    replaced: {
      url: "assets/voice-packs/control-voice-raseru-v2.bin",
      sha256:
        "b05c0bfcea67a2642c3e5b8fa947ed58d2af43149a29eea6d99bb8599b1fee24",
      excludedKey: "voice-control-raseru-v1/enemy-report-calyx",
    },
  },
  {
    role: "control",
    voice: "monshitto",
    url: "assets/voice-packs/control-voice-monshitto-v2.bin",
    bytes: 26183363,
    sha256: "6ba580548fc902048f507a6cfaeeb224d392bbb9aa4c4bd37da3d95d71ed4448",
    clips: 652,
    sets: { "voice-control-monshitto-v1": 652 },
    previous: {
      url: "assets/voice-packs/control-voice-monshitto-v1.bin",
      sha256:
        "8d0a44c4c07f00f6cd5463d5b052db2e7e52cabe1cf04774ceff731efe43af2e",
    },
  },
  {
    role: "control",
    voice: "nikorasu",
    url: "assets/voice-packs/control-voice-nikorasu-v3.bin",
    bytes: 21776318,
    sha256: "0a060521c3632b5de9257b84d362a0c08f95a88df029aece66f33ad258638cc8",
    clips: 652,
    sets: { "voice-control-nikorasu-v1": 652 },
    previous: {
      url: "assets/voice-packs/control-voice-nikorasu-v2.bin",
      sha256:
        "97bbbbcb42968bdde59f4671afbdb56fd9ec62b7a219fc7e291dc0e29e399395",
    },
    replaced: {
      url: "assets/voice-packs/control-voice-nikorasu-v2.bin",
      sha256:
        "97bbbbcb42968bdde59f4671afbdb56fd9ec62b7a219fc7e291dc0e29e399395",
      excludedKey: "voice-control-nikorasu-v1/report-calyx-form-a-short",
    },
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
