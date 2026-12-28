import type { FrontUpgradeId } from "../shared/front-upgrades";

// 絵だけの素材。名前・分類・数値・段階・状態はUIが描画する。
// 未制作カードは既存アイコンへフォールバック。素材保存の索引もこの表から読む。
export const SURVIVAL_CARD_ART: Partial<Record<FrontUpgradeId, string>> = {
  "fire-rounds": "rebuild/card-art/fire-rounds-v1.webp",
  "frost-rounds": "rebuild/card-art/frost-rounds-v1.webp",
  "chain-lightning": "rebuild/card-art/chain-lightning-v1.webp",
  "fusion-reactor": "rebuild/card-art/fusion-reactor-v1.webp",
};

// 採用済み34種の3層原画。大判と所持一覧で共用し、HUD・基地は従来のアイコン。
export const SURVIVAL_CARD_LAYER_IDS = [
  "fire-rounds",
  "frost-rounds",
  "chain-lightning",
  "blast-core",
  "fuse",
  "compressed-charge",
  "armor-piercer",
  "ricochet",
  "line-shot",
  "afterimage-mine",
  "tactical-reload",
  "interceptor",
  "armor",
  "reload",
  "magazine",
  "magnet",
  "blast-radius",
  "opening-shot",
  "emergency-armor",
  "life-drain",
  "power-cell",
  "reserve-rounds",
  "boost-coil",
  "recovery-pack",
  "burst-cell",
  "fusion-aegis",
  "fusion-collector",
  "fusion-reactor",
  "fusion-collapse",
  "fusion-skewer",
  "fusion-counter",
  "fusion-bastion",
  "fusion-magazine",
  "fusion-overdrive",
] as const satisfies readonly FrontUpgradeId[];
const layeredCards = new Set<FrontUpgradeId>(SURVIVAL_CARD_LAYER_IDS);

export function survivalCardLayers(id: FrontUpgradeId, base: string) {
  if (!layeredCards.has(id)) return undefined;
  return (["bg", "mid", "fg"] as const).map(
    (layer) => `${base}rebuild/card-art/real34/${id}-${layer}.png`,
  );
}

export function survivalCardArt(
  id: FrontUpgradeId,
  base: string,
  large = false,
) {
  const file = SURVIVAL_CARD_ART[id];
  return file
    ? base + (large ? file : file.replace(".webp", "-thumb.webp"))
    : undefined;
}
