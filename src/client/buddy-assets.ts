/** 本人指定の採用版。属性・能力・入手条件はこの外観表から導出しない。 */
export const BUDDY_ASSETS = {
  tatara: {
    name: "タタラ",
    file: "tatara-textured-mo20261222.glb",
    portrait: "tatara.webp",
    display: "Palm",
    radius: 0.93,
    locomotion: "walk",
  },
  yosuga: {
    name: "ヨスガ",
    file: "yosuga-textured-mo20261222.glb",
    portrait: "yosuga.webp",
    display: "Display",
    radius: 0.52,
    locomotion: "walk",
  },
  tobari: {
    name: "トバリ",
    file: "tobari-textured-mo20261222.glb",
    portrait: "tobari.webp",
    display: "Display",
    radius: 0.43,
    locomotion: "float",
  },
  oriha: {
    name: "オリハ",
    file: "oriha-textured-mo20261222.glb",
    portrait: "oriha.webp",
    display: "Display",
    radius: 0.88,
    locomotion: "float",
  },
  // 2026-12-02 試作収録。肖像webpは未配置（登録のみ）。
  hitomi: {
    name: "ヒトミ",
    file: "hitomi-mo20261222.glb",
    portrait: "hitomi.webp",
    display: "Display",
    radius: 0.35,
    locomotion: "walk",
  },
  shizuku: {
    name: "シズク",
    file: "shizuku-mo20261222.glb",
    portrait: "shizuku.webp",
    display: "Display",
    radius: 0.45,
    locomotion: "float",
  },
  // 2026-12-02 試作収録。凍結GLBは原点がモデル中心（足元は約0.5m下）のため、
  // lift で足元を接地させる。肖像webpは未配置（登録のみ）。
  tsugiho: {
    name: "ツギホ",
    file: "tsugiho-mo20261222.glb",
    portrait: "tsugiho.webp",
    display: "Display",
    radius: 0.4,
    locomotion: "walk",
    lift: 0.5,
  },
} as const;
export type BuddyKind = keyof typeof BUDDY_ASSETS;
export type BuddyMotion = "Idle" | "Follow" | "Display" | "Coil";
export interface BuddyAppearance {
  /** 外観インスタンスと所有者を別に扱う。製品は所有者1人につき1体。 */
  key: string;
  owner: string;
  kind: BuddyKind;
}
