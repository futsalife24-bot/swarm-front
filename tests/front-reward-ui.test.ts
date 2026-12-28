import { expect, it } from "vitest";
import { createFrontRun, getFrontRunView } from "../src/shared/front-run";
import {
  frontLevelUpActive,
  frontLevelUpMarkup,
  frontTreasureMarkup,
} from "../src/client/front-reward-ui";

const view = () =>
  getFrontRunView(
    createFrontRun({
      runId: "ui-reward",
      seed: 2,
      fusion: true,
      survivalBuildVersion: 1,
      players: [{ id: "p" }],
    }),
    "p",
  );
it("初回はカットインなし、XP選択では0.8秒後にカードへ進み、再抽選で再生しない", () => {
  const v = view();
  expect(frontLevelUpActive(v, 0)).toBe(false);
  v.offer!.kind = "additional";
  v.levelUpAt = 10;
  expect(frontLevelUpActive(v, 10)).toBe(true);
  expect(frontLevelUpActive(v, 10.79)).toBe(true);
  expect(frontLevelUpActive(v, 10.8)).toBe(false);
  v.offer!.id = "rerolled";
  expect(frontLevelUpActive(v, 11)).toBe(false);
  v.levelUpAt = 12;
  expect(frontLevelUpActive(v, 12)).toBe(true);
  v.phase = "combat";
  expect(frontLevelUpActive(v, 12)).toBe(false);
  expect(frontLevelUpMarkup()).not.toContain("data-card");
  expect(frontLevelUpMarkup()).toContain('data-feel="standard"');
  expect(frontLevelUpMarkup("subtle")).toContain('data-feel="subtle"');
  expect(frontLevelUpMarkup("strong")).toContain('data-feel="strong"');
});
it("宝箱カードは選択操作を持たず、取得前後の段階を表示する", () => {
  const v = view();
  v.phase = "treasure";
  v.treasure = {
    id: 1,
    endsAt: 2.4,
    reward: { kind: "upgrade", cardId: "armor", from: 1, to: 2 },
  };
  expect(frontTreasureMarkup(v, "/", false)).not.toContain("sc-card");
  const result = frontTreasureMarkup(v, "/", true);
  expect(result).toContain("1 → 2段階");
  expect(result).toContain("能力強化");
  expect(result).not.toContain("data-card=");
  expect(result).not.toContain("<button");
  v.treasure.reward = { kind: "coins", amount: 10 };
  expect(frontTreasureMarkup(v, "/", true)).toContain("帰還時に受け取り");
  v.treasure.reward = { kind: "heal", amount: 28.835476666666807 };
  expect(frontTreasureMarkup(v, "/", true)).toContain(
    "<strong>HP +29</strong>",
  );
  expect(v.treasure.reward.amount).toBe(28.835476666666807);
  v.treasure.reward.amount = 20;
  expect(frontTreasureMarkup(v, "/", true)).toContain(
    "<strong>HP +20</strong>",
  );
});
it("宝箱の2択は両候補の中身を見せ、代償を選んだ後は取得カードを表示する", () => {
  const v = view();
  v.phase = "treasure";
  v.treasure = { id: 1, endsAt: 2.4, reward: null };
  v.treasureBranch = "pending";
  v.treasureChoice = {
    tradeoffCardId: "trident",
    randomReward: { kind: "upgrade", cardId: "armor", from: 1, to: 2 },
    introductory: true,
  };
  const choice = frontTreasureMarkup(v, "/", false);
  expect(choice).toContain('id="front-treasure-random"');
  expect(choice).toContain('id="front-treasure-tradeoff"');
  expect(choice).toContain("選ばなかった方は受け取れません");
  // 両候補の名前と効果が見えている。
  expect(choice).toContain("三叉銃身");
  expect(choice).toContain('src="/rebuild/tradeoffs/trident.png"');
  expect(choice).toContain('src="/rebuild/card-art/real34/armor-mid.png"');
  expect(choice.match(/<button\b/g)).toHaveLength(2);
  expect(choice).not.toContain("data-card=");
  expect(choice).toContain("正面と左右12°に発射");
  expect(choice).toContain("装甲補強");
  expect(choice).toContain("弱点をひとつ引き受けて");
  // 片方の候補が引けない場合は、その側のボタンを出さない。
  v.treasureChoice = {
    tradeoffCardId: null,
    randomReward: { kind: "coins", amount: 10 },
    introductory: false,
  };
  const randomOnly = frontTreasureMarkup(v, "/", false);
  expect(randomOnly).toContain('id="front-treasure-random"');
  expect(randomOnly).not.toContain('id="front-treasure-tradeoff"');
  v.treasureBranch = "tradeoff";
  v.treasure = { id: 1, endsAt: 2.4, reward: null, tradeoffCardId: "trident" };
  const chosen = frontTreasureMarkup(v, "/", true);
  expect(chosen).toContain("三叉銃身");
  expect(chosen).toContain('src="/rebuild/tradeoffs/trident.png"');
  expect(chosen).not.toContain("<button");
});
