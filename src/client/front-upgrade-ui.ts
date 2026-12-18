import {
  FRONT_TRADEOFFS,
  FRONT_TRADEOFF_INTRO,
  type FrontTradeoffId,
} from "../shared/front-tradeoffs";
import type { FrontRunView } from "../shared/front-run";
import { FRONT_ELEMENT_RULES } from "../shared/front-elements";
import { survivalCardArt, survivalCardLayers } from "./survival-card-art";
import {
  renderSurvivalCardL,
  renderSurvivalCardM,
  renderSurvivalCardRow,
  renderSurvivalCardS,
  type SurvivalCardView,
} from "./survival-card";
export { renderSurvivalCardM } from "./survival-card";
import * as legacyUi from "./front-legacy-upgrade-ui";
import {
  FRONT_UPGRADE_CATALOG as legacyCatalog,
  type FrontUpgradeId as LegacyId,
} from "../shared/front-legacy-upgrades";
import {
  FRONT_UPGRADE_CATALOG,
  FRONT_FUSIONS,
  FRONT_FUSION_IDS,
  isFrontFusion,
  FRONT_UPGRADE_IDS,
  FRONT_ELEMENT_IDS,
  rankedFrontElements,
  frontOwnedTypes,
  FRONT_EVOLUTIONS,
  FRONT_EVOLUTION_RECIPES,
  FRONT_MAX_PICKS,
  type FrontUpgradeId,
  type FrontElementCard,
} from "../shared/front-upgrades";

type UpgradeView = Pick<FrontRunView, "levels" | "evolved" | "picks"> &
  Partial<Pick<FrontRunView, "maxPicks" | "growthVersion" | "tradeoffs">> & {
    elementOrder?: readonly FrontElementCard[];
  };
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const acquired = (view: UpgradeView) => {
  const elements = rankedFrontElements(view.levels, view.elementOrder);
  let next = 0;
  return FRONT_UPGRADE_IDS.filter((id) => view.levels[id] > 0).map((id) =>
    FRONT_ELEMENT_IDS.includes(id) ? elements[next++] : id,
  );
};
export const frontUpgradeIcon = (id: FrontUpgradeId, base: string) =>
  `${base}rebuild/upgrades/${id}.png`;
function fusionAbility(id: FrontUpgradeId, n: number): string {
  switch (id) {
    case "fusion-aegis":
      return `回避後の防御を${2 + 0.5 * n}秒に延長。回避も速く回せる。`;
    case "fusion-collector":
      return `広範囲の経験値回収で体力${3 + n}回復。${3 - 0.5 * n}秒に1回。`;
    case "fusion-reactor":
      return `2回命中で強化爆発。中心の敵へさらに${20 * n}ダメージ。`;
    case "fusion-collapse":
      return "印の爆発が、近くの印へ連鎖する。";
    case "fusion-skewer":
      return "跳弾で倒すと、次の一発の威力と貫通がアップ。";
    case "fusion-counter":
      return "地雷が爆発すると、次の命中に追撃弾。";
    case "fusion-bastion":
      return `敵を倒すたび体力${3 + n}回復。最大体力も${(4 + n) * 5}%アップ。`;
    case "fusion-magazine":
      return `装填を${(4 + n) * 5}%短縮。弾倉容量も大幅アップ。`;
    case "fusion-overdrive":
      return `射撃の威力${(3 + n) * 10}%アップ。倒すたび${3 + n}発補充。`;
    default:
      return "";
  }
}
export function frontUpgradeEffect(id: FrontUpgradeId, level: number): string {
  const n = Math.max(1, level);
  if (isFrontFusion(id))
    return `${fusionAbility(id, n)} ${FRONT_FUSIONS[id].map((material) => `${FRONT_UPGRADE_CATALOG[material].name}：${id === "fusion-collector" && material === "recovery-pack" ? `回収時${3 + n}HP回復（${3 - 0.5 * n}秒に1回）。` : id === "fusion-aegis" && material === "emergency-armor" ? `${2 + 0.5 * n}秒、被ダメージ −${(3 + n) * 10}%。` : frontUpgradeEffect(material, FRONT_UPGRADE_CATALOG[material].maxLevel + n)}`).join(" ")}`;
  switch (id) {
    case "fire-rounds":
      return `命中で${FRONT_ELEMENT_RULES.burnDuration}秒燃焼。${FRONT_ELEMENT_RULES.burnInterval}秒ごとに${FRONT_ELEMENT_RULES.burnDamage(n)}ダメージ。再命中は時間を更新。`;
    case "frost-rounds":
      return `命中で${FRONT_ELEMENT_RULES.freezeDuration(n)}秒凍結。解除後${FRONT_ELEMENT_RULES.freezeRecovery}秒は再凍結不可。ボス級・分節敵は停止無効。`;
    case "chain-lightning":
      return `3回命中ごとに最大${FRONT_ELEMENT_RULES.chainTargets(n)}体へ連鎖。各${FRONT_ELEMENT_RULES.chainDamage(n)}ダメージ・敵間${FRONT_ELEMENT_RULES.chainRange}m。壁越しには届かない。`;
    case "boost-coil":
      return `回避の待ち時間 −${Math.min(48, n * 8)}%。`;
    case "recovery-pack":
      return `経験値を拾うと${n}HP回復。3秒に1回。`;
    case "burst-cell":
      return `爆発・地雷の威力 +${Math.min(48, n * 8)}%。`;
    case "life-drain":
      return `撃破時に${n}HP回復。`;
    case "power-cell":
      return `手動射撃の威力 +${n * 10}%。`;
    case "reserve-rounds":
      return `手動射撃で撃破時、弾倉に${n}発返却。`;
    case "blast-core":
      return `射撃撃破で爆発。爆発威力 ${Math.round(42 * (1 + 0.3 * (n - 1)))}。`;
    case "fuse":
      return `命中で印、次の命中で起爆。威力 ${Math.round(34 * (1 + 0.3 * (n - 1)))}。`;
    case "compressed-charge":
      return `同じ敵に${n >= 3 ? 2 : 3}回命中で爆発。威力 ${Math.round(42 * (1 + 0.3 * (n - 1)))}。`;
    case "armor-piercer":
      return `貫通対象 +${n}体。`;
    case "ricochet":
      return `3回命中で跳弾。威力 ${Math.round(32 * (1 + 0.4 * (n - 1)))}。`;
    case "line-shot":
      return `貫通 +${n}体。3体命中で${n}発返却。`;
    case "afterimage-mine":
      return `回避後に地雷。最大${n + 2}個・威力 ${Math.round(65 * (1 + 0.3 * (n - 1)))}。`;
    case "tactical-reload":
      return `回避後、次の装填時間 −${35 + 10 * (n - 1)}%。`;
    case "interceptor":
      return `命中で充填、装填時に迎撃。威力 ${Math.round(35 * (1 + 0.4 * (n - 1)))}。`;
    case "armor":
      return `最大体力 +${n * 5}%。生存中の取得時は増加分を回復。`;
    case "reload":
      return `装填時間を基準値から${n * 5}%短縮。`;
    case "magazine":
      return `基準弾倉の10%切上げ（最低1発）を${n}回分追加。`;
    case "magnet":
      return `経験値の回収半径 ${5 + 3 * n}m。`;
    case "blast-radius":
      return `爆発・地雷の半径 +${20 * n}%。`;
    case "opening-shot":
      return `装填完了後、その武器の初弾威力 +${25 * n}%。`;
    case "emergency-armor":
      return `回避終了後2秒、被ダメージ −${10 * n}%。`;
  }
}
const atlasIds: readonly FrontUpgradeId[] = [
  "life-drain",
  "power-cell",
  "reserve-rounds",
  ...FRONT_FUSION_IDS.slice(0, 6),
];
const icon = (
  id: FrontUpgradeId,
  base: string,
  card = false,
  large = false,
) => {
  const layers = card && large ? survivalCardLayers(id, base) : undefined;
  if (layers) {
    const images = layers
      .map(
        (src, index) =>
          `<img class="sc-parallax-layer" data-layer="${["bg", "mid", "fg"][index]}" src="${esc(src)}" alt="" width="352" height="320" decoding="async" draggable="false">`,
      )
      .join("");
    return `<span class="sc-parallax-viewport sc-illustration" aria-hidden="true"><span class="sc-parallax">${images}</span></span>`;
  }
  const artwork = survivalCardArt(id, base, large);
  if (artwork)
    return `<img class="sc-illustration${card ? " rebuild-card-icon" : ""}" src="${esc(artwork)}" alt="" width="${large ? 640 : 128}" height="${large ? 640 : 128}" decoding="async">`;
  const index = atlasIds.indexOf(id);
  return index < 0
    ? `<img class="${card ? "rebuild-card-icon" : ""}" src="${esc(frontUpgradeIcon(id, base))}" alt="" width="${card ? 96 : 32}" height="${card ? 96 : 32}">`
    : `<span aria-hidden="true" class="front-atlas-icon ${card ? "rebuild-card-icon" : ""}" style="background-image:url('${esc(base)}rebuild/upgrades/fusion-atlas.png');background-position:${(index % 3) * 50}% ${Math.floor(index / 3) * 50}%"></span>`;
};
/** 基地でも戦闘と同じ画像・アトラス切り出しを使う。 */
export const frontUpgradeIconMarkup = icon;

// 表示だけの分類。武器の数値・射撃/装填に働くものは武器強化、
// 体力・回収・回避防御・独立した地雷は能力強化。同じ通常レア。
const abilityCards: readonly FrontUpgradeId[] = [
  "armor",
  "magnet",
  "afterimage-mine",
  "emergency-armor",
  "boost-coil",
  "recovery-pack",
  "life-drain",
];

/** 基地向けアダプター。deck省略で閲覧のみ、指定時は候補編集。 */
export function frontUpgradeCardView(
  id: FrontUpgradeId,
  base: string,
  options: Pick<
    SurvivalCardView,
    | "deck"
    | "excluded"
    | "locked"
    | "undiscovered"
    | "fusionProgress"
    | "inspecting"
  > = {},
): SurvivalCardView {
  const d = FRONT_UPGRADE_CATALOG[id];
  return {
    id,
    name: d.name,
    kind: isFrontFusion(id) ? "fusion" : "normal",
    type: isFrontFusion(id)
      ? "fusion"
      : abilityCards.includes(id)
        ? "ability"
        : "weapon",
    family: d.element ?? d.family,
    iconMarkup: icon(id, base, true),
    largeIconMarkup: icon(id, base, true, true),
    description: frontUpgradeEffect(id, 1),
    level: { current: 0, max: d.maxLevel },
    ...options,
  };
}

function acquiredCardView(
  id: FrontUpgradeId,
  level: number,
  base: string,
): SurvivalCardView {
  return {
    ...frontUpgradeCardView(id, base),
    description: frontUpgradeEffect(id, level),
    level: { current: level, max: FRONT_UPGRADE_CATALOG[id].maxLevel },
  };
}

export function frontTradeoffCardView(
  id: FrontTradeoffId,
  base = "",
): SurvivalCardView {
  const card = FRONT_TRADEOFFS[id];
  return {
    id,
    name: card.name,
    kind: "tradeoff",
    type: "ability",
    family: "generic",
    iconMarkup: `<img src="${base}rebuild/tradeoffs/${id}.png" alt="" width="96" height="96">`,
    description: card.benefit,
    drawback: card.drawback,
    level: { current: 0, max: 1 },
  };
}

export function frontTradeoffMarkup(
  offer: NonNullable<FrontRunView["tradeoffOffer"]>,
  base = "",
) {
  return `<section class="pause-card field-panel rebuild-panel front-tradeoff" aria-label="代償カード">
    ${offer.introductory ? `<p>${FRONT_TRADEOFF_INTRO}</p>` : ""}
    ${renderSurvivalCardL(frontTradeoffCardView(offer.cardId, base), false)}
    <div class="confirm-actions"><button id="front-tradeoff-decline">取らない</button><button id="front-tradeoff-accept" class="primary">取る</button></div>
  </section>`;
}

export function frontUpgradeStrip(view: UpgradeView, base: string) {
  if (view.growthVersion === 1) return legacyUi.frontUpgradeStrip(view, base);
  const ids = acquired(view);
  if (!ids.length && !view.tradeoffs?.length) return "";
  if (view.growthVersion === 3)
    return `<div class="front-upgrade-strip" role="list" aria-label="取得済み強化">${ids.map((id) => renderSurvivalCardS(acquiredCardView(id, view.levels[id], base))).join("")}${(view.tradeoffs ?? []).map((id) => renderSurvivalCardS(frontTradeoffCardView(id, base))).join("")}</div>`;
  return `<div class="front-upgrade-strip" role="list" aria-label="取得済み強化">${ids
    .map((id) => {
      const d = FRONT_UPGRADE_CATALOG[id],
        level = view.levels[id];
      return `<span class="front-upgrade-mini${isFrontFusion(id) ? " front-fused" : ""}" role="listitem" aria-label="${esc(d.name)}${d.maxLevel > 1 ? ` ${level}段階` : ""}" title="${esc(d.name)}">${icon(id, base)}${d.maxLevel > 1 ? `<em>${level}</em>` : ""}</span>`;
    })
    .join("")}</div>`;
}

export function frontUpgradeDetails(
  view: UpgradeView,
  base: string,
  discovered: readonly FrontUpgradeId[] = [],
) {
  if (view.growthVersion === 1) return legacyUi.frontUpgradeDetails(view, base);
  const ids = acquired(view);
  return `<section class="front-upgrade-details" aria-label="強化状況"><h2>強化状況 <small>${view.growthVersion === 3 ? `${frontOwnedTypes(view)}/6枠 · 取得${view.picks}回` : `${view.picks}/${view.maxPicks ?? FRONT_MAX_PICKS}`}</small></h2>${
    ids.length || view.tradeoffs?.length
      ? `<ul>${ids
          .map((id) => {
            const d = FRONT_UPGRADE_CATALOG[id],
              level = view.levels[id];
            const description = frontUpgradeEffect(id, level);
            return view.growthVersion === 3
              ? renderSurvivalCardRow(acquiredCardView(id, level, base))
              : `<li data-upgrade="${id}"${isFrontFusion(id) ? ' class="front-fused"' : ""}>${icon(id, base)}<div><h3>${esc(d.name)}${d.maxLevel > 1 ? `<small>${level}/${view.growthVersion === 1 && d.family !== "generic" ? 1 : d.maxLevel}段階</small>` : ""}</h3><p>${esc(description)}</p></div></li>`;
          })
          .join(
            "",
          )}${(view.tradeoffs ?? []).map((id) => renderSurvivalCardRow(frontTradeoffCardView(id, base))).join("")}</ul>`
      : '<p class="front-upgrade-empty">まだ強化を取得していません。</p>'
  }${view.growthVersion !== 3 && view.evolved.length ? `<div class="front-upgrade-evolutions">${view.evolved.map((f) => `<p><strong>進化 · ${esc(FRONT_EVOLUTIONS[f].name)}</strong>${esc(FRONT_EVOLUTIONS[f].description)}</p>`).join("")}</div>` : ""}<div class="front-evolution-progress${view.growthVersion === 3 ? " front-fusion-list" : ""}"><div class="front-fusion-heading"><h3>${view.growthVersion === 3 ? "融合条件" : "進化条件"}</h3>${view.growthVersion === 3 ? '<span class="front-fusion-rule">融合元の能力をレベルMAXで融合可能。1枠空く</span>' : ""}</div>${
    view.growthVersion === 3
      ? FRONT_FUSION_IDS.map(
          (f) =>
            `<p>${FRONT_UPGRADE_CATALOG[f].name}＝${view.levels[f] || discovered.includes(f) ? FRONT_FUSIONS[f].map((id) => FRONT_UPGRADE_CATALOG[id].name).join(" × ") : "？？ × ？？"}</p>`,
        ).join("")
      : view.growthVersion === 1
        ? "<p>更新前の作戦：同系統3種で進化。</p>"
        : Object.entries(FRONT_EVOLUTION_RECIPES)
            .map(
              ([family, recipe]) =>
                `<p>${FRONT_EVOLUTIONS[family as keyof typeof FRONT_EVOLUTIONS].name}：${FRONT_UPGRADE_CATALOG[recipe.main].name} ${view.levels[recipe.main]}/${FRONT_UPGRADE_CATALOG[recipe.main].maxLevel} ＋ ${FRONT_UPGRADE_CATALOG[recipe.support].name} ${view.levels[recipe.support] > 0 ? "取得済み" : "未取得"}${view.evolved.includes(family as keyof typeof FRONT_EVOLUTIONS) ? " · 進化済み" : " → PRISM／大型を撃破"}</p>`,
            )
            .join("")
  }</div></section>`;
}

export function frontUpgradeCardCopy(view: UpgradeView, id: FrontUpgradeId) {
  if (view.growthVersion === 1) {
    const d = legacyCatalog[id as LegacyId];
    return {
      name: d.name,
      family: d.family,
      aria: d.description,
      description: legacyUi.legacyUpgradeCopy[id as LegacyId],
      prefix: "",
      intent: "legacy",
      status: "",
      rank: "",
    };
  }
  const d = FRONT_UPGRADE_CATALOG[id];
  const description = isFrontFusion(id)
    ? fusionAbility(id, (view.levels[id] || 0) + 1)
    : frontUpgradeEffect(id, (view.levels[id] || 0) + 1);
  return {
    name: d.name,
    family: d.family,
    aria:
      description +
      (isFrontFusion(id)
        ? ` 素材：${FRONT_FUSIONS[id].map((m) => FRONT_UPGRADE_CATALOG[m].name).join(" × ")}`
        : ""),
    description,
    prefix: `${view.levels[id] ? `${view.levels[id]} → ${view.levels[id] + 1}段階` : "新規"} · `,
    intent: isFrontFusion(id) ? "fusion" : view.levels[id] ? "level-up" : "new",
    status: isFrontFusion(id)
      ? view.levels[id]
        ? "融合強化"
        : "融合進化"
      : view.levels[id]
        ? "段階アップ"
        : "新規獲得",
    rank: view.levels[id]
      ? `${view.levels[id]} → ${view.levels[id] + 1}段階`
      : isFrontFusion(id)
        ? "2枠 → 1枠 · 1段階"
        : "未取得 → 1段階",
  };
}

export function frontUpgradeCardMarkup(
  view: UpgradeView,
  id: FrontUpgradeId,
  base: string,
) {
  if (view.growthVersion === 3) {
    const copy = frontUpgradeCardCopy(view, id);
    const current = view.levels[id] || 0;
    return renderSurvivalCardL({
      ...frontUpgradeCardView(id, base),
      description: copy.description,
      level: {
        current,
        next: current + 1,
        max: FRONT_UPGRADE_CATALOG[id].maxLevel,
      },
      acquisition: isFrontFusion(id)
        ? current
          ? "fusion-up"
          : "fusion-new"
        : current
          ? "level-up"
          : "new",
      ...(isFrontFusion(id)
        ? {
            materials: FRONT_FUSIONS[id].map((material) => ({
              name: FRONT_UPGRADE_CATALOG[material].name,
              iconMarkup: icon(material, base),
            })),
          }
        : {}),
    });
  }
  const d = frontUpgradeCardCopy(view, id);
  const family = {
    explosion: "爆発",
    piercing: "貫通",
    interception: "迎撃",
    generic: "補強",
  }[d.family];
  const modern = d.intent !== "legacy";
  const sources = isFrontFusion(id)
    ? `<span class="front-fusion-sources">${FRONT_FUSIONS[id].map((material) => `<span>${icon(material, base)}<span>${esc(FRONT_UPGRADE_CATALOG[material].name)}</span></span>`).join("<b>×</b>")}</span>`
    : "";
  return `<button class="rebuild-card${isFrontFusion(id) ? " front-fused" : ""}" data-card="${id}"${modern ? ` data-acquisition="${d.intent}"` : ""} aria-label="${modern ? `${d.status}・${d.rank}：` : ""}${esc(d.name)}：${esc(d.aria)}">${modern ? `<span class="front-acquisition"><span aria-hidden="true">${d.intent === "new" ? "＋" : "↑"}</span>${d.status}</span>` : ""}${icon(id, base, true)}<span class="rebuild-card-kind">${modern ? `<b class="front-card-rank">${d.rank}</b>${isFrontFusion(id) ? "" : " · "}` : ""}${isFrontFusion(id) ? "" : family}</span><strong>${esc(d.name)}</strong><span class="rebuild-card-description">${esc(d.description)}</span>${sources}</button>`;
}
