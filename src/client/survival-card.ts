import type { FrontTradeoffId } from "../shared/front-tradeoffs";
import type { FrontUpgradeId, FrontFamily } from "../shared/front-upgrades";
import type { FrontElement } from "../shared/front-elements";

export type SurvivalCardFamily = FrontFamily | FrontElement | "generic";
export interface SurvivalCardView {
  id: FrontUpgradeId | FrontTradeoffId;
  name: string;
  kind: "normal" | "fusion" | "tradeoff";
  drawback?: string;
  type: "ability" | "weapon" | "fusion";
  family: SurvivalCardFamily;
  iconMarkup: string;
  largeIconMarkup?: string;
  description: string;
  level: { current: number; max: number; next?: number };
  acquisition?: "new" | "level-up" | "fusion-new" | "fusion-up";
  materials?: { name: string; iconMarkup: string }[];
  deck?: "in" | "out";
  excluded?: boolean;
  locked?: string;
  undiscovered?: boolean;
  fusionProgress?: string;
  inspecting?: boolean;
}

const esc = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
const familyName: Record<SurvivalCardFamily, string> = {
  explosion: "爆発",
  piercing: "貫通",
  interception: "迎撃",
  generic: "補強",
  fire: "火炎",
  ice: "氷結",
  lightning: "電撃",
};
const familyGlyph: Record<SurvivalCardFamily, string> = {
  fire: '<path d="M13 2c2 7-4 7-3 11-2-1-3-3-3-5-7 10 1 16 7 13 8-4 5-11 1-14 0 4-2 4-3 5 2-4 3-6 1-10Z" fill="currentColor"/>',
  ice: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M8 4l4 3 4-3M8 20l4-3 4 3M3 11l4-1V6m14 7-4 1v4M3 13l4 1v4m14-7-4-1V6" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  lightning: '<path d="m14 1-11 13h8l-2 9 12-14h-8z" fill="currentColor"/>',
  explosion:
    '<path d="M12 2l2 5 5-2-2 5 5 2-5 2 2 5-5-2-2 5-2-5-5 2 2-5-5-2 5-2-2-5 5 2z" fill="currentColor"/>',
  piercing:
    '<path d="M3 12h17m-6-6 6 6-6 6M8 5v14" fill="none" stroke="currentColor" stroke-width="2"/>',
  interception:
    '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6" stroke="currentColor" stroke-width="2"/>',
  generic:
    '<path d="M12 2 20 7v10l-8 5-8-5V7zM12 7v10M7 12h10" fill="none" stroke="currentColor" stroke-width="2"/>',
};
const glyph = (family: SurvivalCardFamily) =>
  `<svg class="sc-family-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${familyGlyph[family]}</svg>`;
const kindName = (view: SurvivalCardView) =>
  view.kind === "tradeoff"
    ? "代償"
    : view.kind === "fusion"
      ? "◆ 融合"
      : view.type === "ability"
        ? "能力強化"
        : "武器強化";
const levelText = ({ current, max, next }: SurvivalCardView["level"]) =>
  next !== undefined
    ? current
      ? `${current} → ${next}段階`
      : `未取得 → ${next}段階`
    : current >= max
      ? `最大 ${max}段階`
      : `${current}/${max}段階`;
const pips = ({ current, max, next }: SurvivalCardView["level"]) =>
  max <= 1
    ? ""
    : `<span class="sc-pips" aria-hidden="true">${Array.from({ length: max }, (_, index) => `<i data-pip="${index < current ? "on" : next !== undefined && index < next ? "gain" : "off"}"></i>`).join("")}</span>`;
const attrs = (view: SurvivalCardView, size: "L" | "M" | "S" | "row") =>
  `data-size="${size}" data-kind="${view.kind}" data-type="${view.type}" data-family="${view.family}"${view.deck ? ` data-deck="${view.deck}"` : ""}${view.locked ? ' data-locked="true"' : ""}${view.undiscovered ? ' data-undiscovered="true"' : ""}${view.inspecting ? ' data-inspecting="true"' : ""}${view.level.current >= view.level.max ? ' data-max="true"' : ""}${view.acquisition ? ` data-acquisition="${view.acquisition}"` : ""}`;
const shell = (inner: string) =>
  `<span class="sc-ring" aria-hidden="true"></span><span class="sc-frame" aria-hidden="true"></span><span class="sc-face">${inner}</span><span class="sc-ornament" aria-hidden="true"></span>`;
const art = (view: SurvivalCardView, large = false) =>
  `<span class="sc-art">${view.undiscovered ? '<span class="sc-unknown" aria-hidden="true">？</span>' : large ? (view.largeIconMarkup ?? view.iconMarkup) : view.iconMarkup}</span>`;
const tag = (view: SurvivalCardView) =>
  `<span class="sc-kind-tag"${view.kind === "fusion" ? ' title="上位レア・融合"' : ""}>${kindName(view)}</span>`;
const tradeoffDescription = (view: SurvivalCardView) =>
  `<span class="sc-desc sc-drawback">${esc(view.drawback ?? "")}</span><span class="sc-desc">${esc(view.description)}</span>`;
const acquisition = {
  new: ["＋", "新規獲得"],
  "level-up": ["↑", "段階アップ"],
  "fusion-new": ["◆", "融合進化"],
  "fusion-up": ["◆", "融合強化"],
} as const;

/** 3択。button[data-card]を既存の選択処理が操作する。 */
export function renderSurvivalCardL(
  view: SurvivalCardView,
  interactive = true,
  showTradeoffArt = false,
): string {
  if (view.kind === "tradeoff") {
    const label = `代償・${view.name}。弱点 ${view.drawback}。得意 ${view.description}。`;
    return `<div class="sc-card" ${attrs(view, "L")} role="img" aria-label="${esc(label)}">${shell(`<span class="sc-top">${tag(view)}</span>${showTradeoffArt ? art(view) : ""}<strong class="sc-name">${esc(view.name)}</strong>${tradeoffDescription(view)}`)}</div>`;
  }
  const action = acquisition[view.acquisition ?? "new"];
  const materials = view.materials
    ?.map((material) => material.name)
    .join(" × ");
  const label = `${action[1]}・${levelText(view.level)}：${view.name}（${kindName(view)}・${familyName[view.family]}）：${view.description}${materials ? ` 素材：${materials}` : ""}`;
  const root = interactive ? "button" : "div";
  return `<${root} ${interactive ? `type="button" data-card="${view.id}"` : 'role="img"'} class="sc-card" ${attrs(view, "L")} aria-label="${esc(label)}">${shell(`<span class="sc-top">${tag(view)}<span class="sc-acq"><b aria-hidden="true">${action[0]}</b>${action[1]}</span></span>${art(view, true)}<span class="sc-family">${glyph(view.family)}${familyName[view.family]}</span><strong class="sc-name">${esc(view.name)}</strong><span class="sc-level">${pips(view.level)}<span>${esc(levelText(view.level))}</span></span><span class="sc-desc">${esc(view.description)}</span>${view.materials?.length ? `<span class="sc-materials">${view.materials.map((material) => `<span>${material.iconMarkup}${esc(material.name)}</span>`).join('<b aria-hidden="true">×</b>')}</span>` : ""}`)}</${root}>`;
}

const exclusionChains = (id: string) => {
  const metal = `sc-chain-metal-${id.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  // 正面と側面の輪を交互に重ね、隣の輪へ通した部分を暗い縁で分ける。
  const links = Array.from({ length: 23 }, (_, i) => {
    const front = i % 2 === 0;
    const ring = front
      ? "M-5-4H5a4 4 0 0 1 0 8H-5a4 4 0 0 1 0-8Z"
      : "M-7-1.35H7a1.35 1.35 0 0 1 0 2.7H-7a1.35 1.35 0 0 1 0-2.7Z";
    const glint = front ? "M-8-1a3 3 0 0 1 3-3H4" : "M-6-1.35H6";
    return `<g transform="translate(${i * 12} 0)"><path class="sc-chain-shadow" d="${ring}"/><path class="sc-chain-metal" stroke="url(#${metal})" d="${ring}"/><path class="sc-chain-glint" d="${glint}"/></g>`;
  }).join("");
  return `<svg class="sc-exclusion-chains" viewBox="0 0 240 80" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs><linearGradient id="${metal}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dce6e8"/><stop offset=".28" stop-color="#8f9fa4"/><stop offset=".6" stop-color="#bdc9cc"/><stop offset="1" stop-color="#52666e"/></linearGradient></defs><g transform="rotate(18.435)">${links}</g><g transform="translate(0 80) rotate(-18.435)">${links}</g></svg>`;
};

/** 基地。生存の除外は鎖で表示し、操作は詳細欄。deck指定時は防衛の候補編集。 */
export function renderSurvivalCardM(
  view: SurvivalCardView,
  showSummary = true,
): string {
  const sub = view.undiscovered
    ? "？？ × ？？"
    : view.locked ||
      view.fusionProgress ||
      (view.excluded !== undefined
        ? `${view.excluded ? "除外中" : "抽選対象"} · 最大${view.level.max}段階`
        : `${familyName[view.family]} · 最大${view.level.max}段階`);
  const check =
    view.deck && view.excluded === undefined
      ? `<button type="button" class="sc-check" role="checkbox" aria-checked="${view.deck === "in"}" data-pool="${view.id}" aria-label="${esc(view.name)}を候補に含める"${view.locked ? ' aria-disabled="true"' : ""}><span class="sc-checkbox" aria-hidden="true">${view.locked ? "鍵" : view.deck === "in" ? "✓" : ""}</span></button>`
      : "";
  return `<div class="sc-card" ${attrs(view, "M")} ${view.excluded ? 'data-excluded="true"' : ""}>${shell(`<button type="button" class="sc-pick" data-inspect="${view.id}" aria-label="${view.excluded ? "除外中・" : ""}${esc(view.name)}の詳細を見る"${view.inspecting ? ' aria-current="true"' : ""}>${art(view)}<span class="sc-text">${tag(view)}<strong class="sc-name">${esc(view.name)}</strong>${showSummary ? `<small>${esc(sub)}</small>` : ""}</span></button>${check}`)}${view.excluded ? exclusionChains(view.id) : ""}</div>`;
}

/** 24px HUD。融合記号と段階数字を画像の上に残す。 */
export function renderSurvivalCardS(view: SurvivalCardView): string {
  const label = `${view.name}（${kindName(view)}）${view.kind === "tradeoff" ? "" : ` ${levelText(view.level)}`}`;
  return `<span class="sc-card" ${attrs(view, "S")} role="listitem" aria-label="${esc(label)}" title="${esc(label)}">${shell(`${art(view)}${view.kind === "fusion" ? '<b class="sc-fusion-mark" aria-hidden="true">◆</b>' : ""}${view.level.max > 1 ? `<em>${view.level.current >= view.level.max ? "M" : view.level.current}</em>` : ""}`)}</span>`;
}

/** 一時停止と3択中の取得一覧。 */
export function renderSurvivalCardRow(view: SurvivalCardView): string {
  const detail =
    view.kind === "tradeoff"
      ? tradeoffDescription(view)
      : `${pips(view.level)}<small class="sc-lv">${esc(levelText(view.level))}</small><span class="sc-desc">${esc(view.description)}</span>`;
  return `<li class="sc-card" ${attrs(view, "row")} data-upgrade="${view.id}">${shell(`${art(view, true)}<span class="sc-text">${tag(view)}<strong class="sc-name">${esc(view.name)}</strong>${detail}</span>`)}</li>`;
}
