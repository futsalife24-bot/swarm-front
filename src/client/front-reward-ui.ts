import { FRONT_RUN_CONFIG, type FrontRunView } from "../shared/front-run";
import { FRONT_UPGRADE_CATALOG, isFrontFusion } from "../shared/front-upgrades";
import { FRONT_TRADEOFF_INTRO } from "../shared/front-tradeoffs";
import {
  frontUpgradeCardView,
  frontUpgradeCardCopy,
  frontTradeoffCardView,
} from "./front-upgrade-ui";
import { renderSurvivalCardL } from "./survival-card";
import type { GameFeelLevel } from "./environment-preferences";

/** 再抽選・再接続では同じ演出を最初からやり直さない。 */
export function frontLevelUpActive(view: FrontRunView, now: number) {
  return (
    view.phase === "selection" &&
    view.offer?.kind === "additional" &&
    view.levelUpAt != null &&
    now < view.levelUpAt + FRONT_RUN_CONFIG.levelUpSeconds
  );
}

export const frontLevelUpMarkup = (level: GameFeelLevel = "standard") =>
  `<section class="front-level-up" data-feel="${level}" role="status" aria-label="レベルアップ。強化カードを表示します"><span class="front-level-line" aria-hidden="true"></span><small>レベルアップ</small><strong>LEVEL UP</strong><p>強化カードを選択</p></section>`;

type TreasureUpgradeReward = Extract<
  NonNullable<FrontRunView["treasure"]>["reward"],
  { kind: "upgrade" }
>;

/** 宝箱の強化報酬（開錠優先の2件目を含む）をカード表示にする。プレビューと確定後で共用する。 */
function treasureUpgradeCards(
  view: FrontRunView,
  base: string,
  reward: TreasureUpgradeReward,
  additional?: TreasureUpgradeReward,
) {
  return (additional ? [reward, additional] : [reward])
    .map((item) =>
      renderSurvivalCardL(
        {
          ...frontUpgradeCardView(item.cardId, base),
          description: frontUpgradeCardCopy(
            { ...view, levels: { ...view.levels, [item.cardId]: item.from } },
            item.cardId,
          ).description,
          level: {
            current: item.from,
            next: item.to,
            max: FRONT_UPGRADE_CATALOG[item.cardId].maxLevel,
          },
          acquisition: isFrontFusion(item.cardId) ? "fusion-up" : "level-up",
        },
        false,
      ),
    )
    .join("");
}

function treasureBonusMarkup(
  reward: { kind: "heal"; amount: number } | { kind: "coins"; amount: number },
) {
  return `<div class="front-treasure-bonus"><b>${reward.kind === "heal" ? "＋" : "◈"}</b><strong>${reward.kind === "heal" ? `HP +${Math.ceil(reward.amount)}` : `コイン +${reward.amount}`}</strong><p>${reward.kind === "heal" ? "全カード最大 · 体力を回復" : "全カード最大 · 帰還時に受け取り"}</p></div>`;
}

/** 開封時点で確定済みの両候補を見せて選ばせる。引けなかった側は選択肢に出さない。 */
function treasureChoiceMarkup(view: FrontRunView, base: string) {
  const choice = view.treasureChoice;
  const options: string[] = [];
  if (choice?.randomReward) {
    const body =
      choice.randomReward.kind === "upgrade"
        ? treasureUpgradeCards(
            view,
            base,
            choice.randomReward,
            choice.randomAdditional?.kind === "upgrade"
              ? choice.randomAdditional
              : undefined,
          )
        : treasureBonusMarkup(choice.randomReward);
    options.push(
      `<div class="front-treasure-option"><div class="front-treasure-items">${body}</div><button id="front-treasure-random" class="primary">ランダム強化を受け取る</button></div>`,
    );
  }
  if (choice?.tradeoffCardId) {
    options.push(
      `<div class="front-treasure-option front-treasure-option-tradeoff"><div class="front-treasure-items">${renderSurvivalCardL(frontTradeoffCardView(choice.tradeoffCardId, base), false, true)}</div><button id="front-treasure-tradeoff">代償カードを受け取る</button></div>`,
    );
  }
  if (!options.length)
    return '<p class="front-treasure-wait">部隊の宝箱を開封中…</p>';
  return `<div class="front-treasure-choice"><p>報酬を選んでください。選ばなかった方は受け取れません。</p>${choice?.introductory ? `<p class="front-treasure-intro">${FRONT_TRADEOFF_INTRO}</p>` : ""}<div class="front-treasure-options">${options.join("")}</div></div>`;
}

/** ボタンと説明に重ならない見出し内に、続きのある側と方向だけを示す。 */
export function bindTreasureScrollHints(root: HTMLElement) {
  const header = root.querySelector(".front-treasure > header");
  const panes = [
    ...root.querySelectorAll<HTMLElement>(
      ".front-treasure-items, .front-treasure-content:has(> .sc-card)",
    ),
  ];
  if (!header || !panes.length) return;
  const hint = document.createElement("span");
  hint.className = "front-treasure-scroll";
  hint.setAttribute("aria-hidden", "true");
  header.append(hint);
  const update = () => {
    const arrows = panes.map((pane, i) => {
      const max = pane.scrollHeight - pane.clientHeight;
      pane.tabIndex = max > 0 ? 0 : -1;
      if (max <= 0) return "";
      const side = panes.length === 1 ? "" : i === 0 ? "左" : "右";
      return side + (pane.scrollTop >= max - 0.5 ? "↑" : "↓");
    });
    const sides = arrows.filter(Boolean).join(" ");
    const text = sides ? `${sides} スクロール` : "";
    if (hint.textContent !== text) hint.textContent = text;
  };
  const observer = new ResizeObserver(update);
  for (const pane of panes) {
    observer.observe(pane);
    for (const card of pane.children) observer.observe(card);
    pane.addEventListener("scroll", update, { passive: true });
    pane.addEventListener("animationend", update);
  }
  return () => {
    observer.disconnect();
    for (const pane of panes) {
      pane.removeEventListener("scroll", update);
      pane.removeEventListener("animationend", update);
    }
  };
}

export function frontTreasureMarkup(
  view: FrontRunView,
  base: string,
  revealed: boolean,
) {
  const reward = view.treasure?.reward;
  let result = '<p class="front-treasure-wait">部隊の宝箱を開封中…</p>';
  if (view.treasureBranch === "pending") {
    result = treasureChoiceMarkup(view, base);
  } else if (view.treasureBranch === "tradeoff") {
    result = view.treasure?.tradeoffCardId
      ? renderSurvivalCardL(
          frontTradeoffCardView(view.treasure.tradeoffCardId, base),
          false,
          true,
        )
      : '<p class="front-treasure-wait">代償カードを取得しました</p>';
  } else if (revealed && reward?.kind === "upgrade") {
    const additional = view.treasure?.additionalReward;
    result = treasureUpgradeCards(
      view,
      base,
      reward,
      additional?.kind === "upgrade" ? additional : undefined,
    );
  } else if (revealed && reward && reward.kind !== "upgrade") {
    result = treasureBonusMarkup(reward);
  } else if (revealed)
    result = '<p class="front-treasure-wait">生存中の仲間が報酬を獲得</p>';
  return `<section class="front-treasure" data-revealed="${revealed}" role="status" aria-label="宝箱の報酬"><header><small>ボス撃破報酬</small><h1>${revealed ? "宝箱獲得" : "宝箱を開封"}</h1></header><div class="front-treasure-content">${result}</div></section>`;
}
