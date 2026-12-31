import { expect, it, vi } from "vitest";

vi.mock("../src/shared/balance-config", async (original) => ({
  ...(await original<typeof import("../src/shared/balance-config")>()),
  BUDDY_LINK_ENABLED: true,
}));

import { advanceBuddyMarkup } from "../src/client/advance-pause-ui";
import {
  getAdvanceBuddyView,
  getBuddySkillView,
  getBuddyUiState,
} from "../src/client/buddy-presentation";
import { freshProgress } from "../src/client/progression-save";
import {
  createBuddyBattleState,
  equipBattleBuddy,
} from "../src/shared/buddy-combat";
import { buddyWeaponLink } from "../src/shared/buddy-link";
import {
  chooseStarterBuddy,
  freshBuddyProgress,
} from "../src/shared/buddy-progression";
import { addPlayer, createWorld } from "../src/shared/game";
import { makeWeapon } from "../src/shared/progression";

const flat = { power: 0, reload: 0, range: 0, rate: 0 };
const strong = ["a", "b"].map((id) => ({
  ...makeWeapon(id, "rifle", 3, flat, false, 0),
  level: 40,
}));

it("戦闘中と停止画面に、連動の強さと有無を同じ値で出す", () => {
  const w = createWorld("link-view");
  addPlayer(w, "p");
  w.phase = "battle";
  w.time = 20;
  w.buddies = createBuddyBattleState(w);
  equipBattleBuddy(w.buddies, w.players[0], "oriha", 40, { link: 7.73 });
  const power = w.buddies.entries.p.power!;
  const off = getBuddySkillView(w, "p", true)!.link!;
  expect(off.active).toBe(false);
  expect(off.multiplier).toBeCloseTo(3.219, 3);
  expect(advanceBuddyMarkup(getAdvanceBuddyView(w, "p"))).toContain(
    "切れています（自分の攻撃が当たると ×3.2）",
  );
  Object.assign(power, { linkBudget: 5, lastHitAt: 15 });
  expect(getBuddySkillView(w, "p", true)!.link!.active).toBe(true);
  expect(advanceBuddyMarkup(getAdvanceBuddyView(w, "p"))).toContain(
    "有効 ×3.2",
  );
  w.time = 25.1;
  expect(getBuddySkillView(w, "p", true)!.link!.active).toBe(false);
});
it("連動を渡していない戦闘では、連動の表示を出さない", () => {
  const w = createWorld("no-link");
  addPlayer(w, "p");
  w.phase = "battle";
  w.buddies = createBuddyBattleState(w);
  equipBattleBuddy(w.buddies, w.players[0], "oriha");
  expect(getBuddySkillView(w, "p", true)!.link).toBeNull();
  expect(advanceBuddyMarkup(getAdvanceBuddyView(w, "p"))).not.toContain(
    "武器連動",
  );
});
it("編成画面は選択中の兵士の装備から求め、協力では渡された武器を使う", () => {
  const save = freshProgress("normal");
  save.buddies = chooseStarterBuddy(freshBuddyProgress(), "oriha");
  const equipped = save.soldiers.find(
    (s) => s.id === save.selectedSoldier,
  )!.equipped;
  const link = buddyWeaponLink(
    equipped.map((id) => save.inventory.find((w) => w.id === id)!),
  );
  expect(getBuddyUiState(save).owned.oriha!.linkMultiplier).toBeCloseTo(
    1 + 0.1 * (3 * link - 1),
    9,
  );
  expect(getBuddyUiState(save, strong).owned.oriha!.linkMultiplier).toBeCloseTo(
    3.219,
    3,
  );
});
