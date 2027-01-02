import { describe, expect, it } from "vitest";
import { applyBuddyAction } from "../src/client/buddy-controller";
import {
  dismantle,
  freshProgress,
  grantResult,
  loadProgress,
  persistProgress,
  validateProgress,
  weaponProtected,
  type ProgressSave,
} from "../src/client/progression-save";
import { loadSharedCoopSave } from "../src/client/shared-armory";
import { levelUpWeapon } from "../src/client/weapon-workshop";
import {
  buddyXpForLevel,
  chooseStarterBuddy,
  freshBuddyProgress,
} from "../src/shared/buddy-progression";
import { makeWeapon, type StoredWeapon } from "../src/shared/progression";
import {
  goalWeapons,
  recordSortieSet,
  registerGoalBuddy,
  registerGoalWeapon,
  sortieSetMissing,
} from "../src/shared/sortie-set";

const flat = { power: 0, reload: 0, range: 0, rate: 0 };
const weapon = (id: string, rarity: number, level: number): StoredWeapon => ({
  ...makeWeapon(id, "rifle", rarity, flat, false, 10),
  level,
});
/** 推しが完成し、武器だけを差し替えられる保存。 */
function ready(first: StoredWeapon, second: StoredWeapon): ProgressSave {
  const save = freshProgress("normal");
  save.inventory.push(first, second);
  save.buddies = chooseStarterBuddy(freshBuddyProgress(), "oriha");
  save.buddies.owned.oriha = { xp: buddyXpForLevel(40), breakthrough: 3 };
  save.mastery = { oriha: { level: 5, wins: 60 } };
  save.gear = {
    earned: 1620,
    spent: 1620,
    levels: { "move-1": 6, "skill-3": 6, "support-2": 6 },
    presets: { oriha: { move: "move-1", skill: "skill-1" } },
  };
  save.receipts.push("gear-win:1620:seed");
  save.goal = { buddy: "oriha", weapons: [first.id, second.id] };
  return validateProgress(save);
}
const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
};

describe("判定", () => {
  const legacy = (level: number): StoredWeapon => ({
    id: "old",
    kind: "rifle",
    rarity: 2,
    power: 1.2,
    effect: "none",
    level,
    acquired: 9,
    testData: false,
  });
  it.each([
    [
      "SSR40とSSR40（同じ種・別個体）",
      weapon("a", 3, 40),
      weapon("b", 3, 40),
      [],
    ],
    ["SSR40とLR40", weapon("a", 3, 40), weapon("b", 4, 40), []],
    ["SSR40と旧形式SSR40", weapon("a", 3, 40), legacy(40), []],
    ["SSR40とSSR39", weapon("a", 3, 40), weapon("b", 3, 39), ["weapon-2"]],
    ["SSR40とSR30", weapon("a", 3, 40), weapon("b", 2, 30), ["weapon-2"]],
  ])("%s", (_, first, second, missing) => {
    expect(sortieSetMissing(ready(first, second))).toEqual(missing);
  });
  const complete = () => ready(weapon("a", 3, 40), weapon("b", 3, 40));
  it.each<[string, (s: ProgressSave) => void, string[]]>([
    [
      "本来Lv5",
      (s) =>
        (s.buddies!.owned.oriha = { xp: buddyXpForLevel(5), breakthrough: 3 }),
      ["buddy-level"],
    ],
    [
      "突破2",
      (s) =>
        (s.buddies!.owned.oriha = { xp: buddyXpForLevel(30), breakthrough: 2 }),
      ["buddy-level", "buddy-breakthrough"],
    ],
    ["熟練の欄なし", (s) => delete s.mastery, ["mastery"]],
    ["熟練4", (s) => (s.mastery!.oriha!.level = 4), ["mastery"]],
    [
      "ギアの欄なし",
      (s) => delete s.gear,
      ["gear-move", "gear-skill", "gear-support"],
    ],
    [
      "同じ枠に2つ",
      (s) => (s.gear!.levels = { "move-1": 6, "move-2": 6, "skill-3": 6 }),
      ["gear-support"],
    ],
    ["ギアLv5", (s) => (s.gear!.levels!["move-1"] = 5), ["gear-move"]],
    ["推し未登録", (s) => delete s.goal!.buddy, ["buddy"]],
    ["武器未登録", (s) => delete s.goal!.weapons, ["weapon-1", "weapon-2"]],
    [
      "武器が見つからない",
      (s) => (s.goal!.weapons = ["gone", "b"]),
      ["weapon-1"],
    ],
  ])("足りない条件を返す: %s", (_, change, missing) => {
    const save = complete();
    change(save);
    expect(sortieSetMissing(save)).toEqual(missing);
    expect(recordSortieSet(save, "win", 1)).toBe(save);
  });
  it("何も登録していない旧保存は未完成で、項目も増えない", () => {
    const save = freshProgress("normal");
    expect(sortieSetMissing(save)).toContain("buddy");
    expect(recordSortieSet(save, "win", 1)).toBe(save);
  });
});

describe("登録", () => {
  it("同じ個体の2枠登録を断り、すでに重複した保存は読めて2枠目を未設定とみなす", () => {
    const save = ready(weapon("a", 3, 40), weapon("b", 3, 40));
    expect(() => registerGoalWeapon(save, 1, "a")).toThrow("同じ武器");
    save.goal!.weapons = ["a", "a"];
    expect(() => validateProgress(save)).not.toThrow();
    expect(goalWeapons(save).map((w) => w?.id)).toEqual(["a", undefined]);
    expect(sortieSetMissing(save)).toEqual(["weapon-2"]);
    expect(registerGoalWeapon(save, 1, "b").goal!.weapons).toEqual(["a", "b"]);
  });
  it("登録中は解体できず、外せば解体できる。協力側の保護にも入る", () => {
    const save = ready(weapon("a", 3, 40), weapon("b", 3, 40));
    expect(weaponProtected(save, "a")).toBe(true);
    expect(() => dismantle(save, ["a"])).toThrow("解体できません");
    const storage = memory();
    persistProgress(structuredClone(save), storage);
    expect(loadSharedCoopSave(storage).protectedWeapons).toEqual(
      expect.arrayContaining(["a", "b"]),
    );
    const free = registerGoalWeapon(save, 0, null);
    expect(dismantle(free, ["a"]).inventory.some((w) => w.id === "a")).toBe(
      false,
    );
  });
  it("所持していない武器とバディは登録できない", () => {
    const save = ready(weapon("a", 3, 40), weapon("b", 3, 40));
    expect(() => registerGoalWeapon(save, 0, "none")).toThrow();
    expect(() => registerGoalBuddy(save, "tatara")).toThrow("未所持");
    expect(registerGoalBuddy(save, null).goal!.buddy).toBeNull();
  });
});

describe("記録", () => {
  it("登録と装備が違っても完成し、両方の個体IDを1件だけ残す", () => {
    const save = ready(weapon("a", 3, 40), weapon("b", 4, 45));
    const done = recordSortieSet(save, "register", 123);
    expect(done.goal!.done).toEqual([
      {
        id: "set:oriha",
        rule: 1,
        at: 123,
        trigger: "register",
        backfilled: false,
        buddy: {
          id: "oriha",
          level: 40,
          xp: buddyXpForLevel(40),
          breakthrough: 3,
          masteryWins: 60,
        },
        gear: {
          slots: {
            move: { kind: "move-1", level: 6 },
            skill: { kind: "skill-3", level: 6 },
            support: { kind: "support-2", level: 6 },
          },
          attached: { move: "move-1", skill: "skill-1" },
        },
        weapons: [
          {
            id: "a",
            kind: "rifle",
            tier: 3,
            format: "new",
            level: 40,
            mods: {},
          },
          {
            id: "b",
            kind: "rifle",
            tier: 4,
            format: "new",
            level: 45,
            mods: {},
          },
        ],
        equipped: ["v2-starter-rifle", "v2-starter-shotgun"],
      },
    ]);
    expect(recordSortieSet(done, "win", 999)).toBe(done);
    const storage = memory();
    persistProgress(done, storage);
    expect(loadProgress("normal", storage)!.goal).toEqual(done.goal);
    const lost = loadProgress("normal", storage)!;
    lost.goal!.done = [];
    expect(() => persistProgress(lost, storage)).toThrow();
  });
  it("勝利・武器強化・突破と同じ保存の中で記録する", () => {
    const won = grantResult(
      ready(weapon("a", 3, 40), weapon("b", 3, 40)),
      {
        run: "run",
        stage: 1,
        difficulty: "normal",
        win: true,
        time: 1,
        kills: 0,
        missions: [true, false, false],
        weapons: [],
        collected: 0,
      },
      () => 0.5,
    );
    expect(won.goal!.done![0].trigger).toBe("win");

    const save = ready(weapon("a", 3, 40), weapon("b", 3, 39));
    save.powder = 1000;
    expect(levelUpWeapon(save, "b").goal!.done![0].trigger).toBe("weapon");

    const almost = ready(weapon("a", 3, 40), weapon("b", 3, 40));
    almost.buddies!.owned.oriha = { xp: buddyXpForLevel(30), breakthrough: 2 };
    almost.buddies!.fragments = 10;
    // 突破だけではLv40に届かないため、まだ記録しない。
    const broken = applyBuddyAction(
      almost,
      { kind: "breakthrough", buddyId: "oriha" },
      { inBattle: false, storage: memory() },
    ).save;
    expect(broken.buddies!.owned.oriha!.breakthrough).toBe(3);
    expect(broken.goal!.done).toBeUndefined();
  });
});
