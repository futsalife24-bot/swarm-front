import { it, expect } from "vitest";
import {
  BRANCH_3,
  BRANCH_15,
  CAMPAIGN_COUNT,
  normalSaveId,
} from "../src/shared/campaign";
import { missionKey } from "../src/shared/progression";
import {
  freshProgress,
  newSaveKey,
  persistProgress,
  legacyProgressKey,
} from "../src/client/progression-save";
import {
  nextCampaignStage,
  readFrontCampaign,
  readFrontLoadout,
  readFrontSurvivalLoadout,
  saveFrontLoadout,
  awardFrontCampaign,
  queueFrontCampaignReward,
  recoverFrontCampaignRewards,
  FRONT_PENDING_REWARDS_KEY,
  FRONT_LOADOUT_KEY,
} from "../src/client/front-campaign";
const storage = () => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
};

it("セーブがない場合も進撃の記録がない場合も次の作戦は1", () => {
  expect(nextCampaignStage(null)).toBe(1);
  const save = freshProgress("normal");
  Reflect.deleteProperty(save, "missions");
  expect(nextCampaignStage(save)).toBe(1);
});

it.each([
  { cleared: [1, 2, 3], next: 4, label: "1〜3をクリア" },
  { cleared: [1, 3], next: 2, label: "1と3をクリア" },
  { cleared: [BRANCH_3, BRANCH_15], next: 1, label: "分岐だけクリア" },
  {
    cleared: [...Array.from({ length: 20 }, (_, i) => i + 1), BRANCH_3],
    next: 21,
    label: "通常20までと分岐3-Aをクリア",
  },
  {
    cleared: Array.from({ length: 21 }, (_, i) => normalSaveId(i + 1)),
    next: 22,
    label: "通常21までクリア",
  },
  {
    cleared: Array.from({ length: CAMPAIGN_COUNT }, (_, i) =>
      normalSaveId(i + 1),
    ),
    next: 25,
    label: "全25作戦をクリア",
  },
])("$label の場合、次の作戦は $next", ({ cleared, next }) => {
  const save = freshProgress("normal");
  save.missions = Object.fromEntries(
    cleared.map((id) => [missionKey(id, "normal"), [true, false, false]]),
  );
  expect(nextCampaignStage(save)).toBe(next);
});

it("ハードをクリアしていても通常のクリア印がなければ次の作戦は1", () => {
  const save = freshProgress("normal");
  save.missions = {
    "1:normal": [false, true, true],
    "1:medium": [true, false, false],
  };
  expect(nextCampaignStage(save)).toBe(1);
});

it("生存の記録は次の作戦に影響しない", () => {
  const save = freshProgress("normal");
  save.survival = {
    bestSeconds: 320,
    bestKills: 48,
    runs: 1,
    weapons: 4,
    highestClearedStage: 8,
  };
  expect(nextCampaignStage(save)).toBe(1);
});

it("生存は獲得済み全種類を候補にし、進撃突破で追加して旧デッキと保存を保持する", () => {
  const s = storage(),
    p = freshProgress("normal");
  const initial = readFrontSurvivalLoadout(s);
  expect(initial.pool).toHaveLength(8);
  expect(initial.pool).not.toContain("boost-coil");
  const selected = { pool: initial.pool.slice(0, 6) };
  saveFrontLoadout(s, selected);
  p.missions = {
    "1:normal": [true, false, false],
    "3:normal": [true, false, false],
    "5:normal": [true, false, false],
  };
  s.setItem(legacyProgressKey, JSON.stringify(p));
  const before = [...s.map];
  const survival = readFrontSurvivalLoadout(s);
  expect(survival.error).toBe("");
  // 生存だけは進撃1〜3で追加される属性3種も保持する。旧防衛デッキ22種は下で別に確認。
  expect(survival.pool).toHaveLength(25);
  expect(survival.pool).toEqual(
    expect.arrayContaining([
      ...initial.pool,
      "boost-coil",
      "recovery-pack",
      "burst-cell",
      "fire-rounds",
      "frost-rounds",
      "chain-lightning",
    ]),
  );
  expect(survival.pool).toContain("life-drain");
  expect(readFrontLoadout(s).pool).toEqual(selected.pool);
  expect([...s.map]).toEqual(before);
});
it("生存は壊れた旧デッキを使わず、壊れた攻略保存は上書きしない", () => {
  const s = storage();
  s.setItem(FRONT_LOADOUT_KEY, "bad");
  expect(readFrontSurvivalLoadout(s).error).toBe("");
  expect(readFrontSurvivalLoadout(s).pool).toHaveLength(8);
  s.setItem(legacyProgressKey, "bad");
  const before = [...s.map];
  expect(readFrontSurvivalLoadout(s).error).toContain("読み込めません");
  expect(readFrontSurvivalLoadout(s).pool).toHaveLength(8);
  expect([...s.map]).toEqual(before);
});
it.each([20, 21, 22])("解放済み候補%d種類を保存して再読込できる", (count) => {
  const s = storage(),
    p = freshProgress("normal");
  p.missions = Object.fromEntries(
    [1, 2, 3, 4, 5, 6].map((stage) => [
      `${stage}:normal`,
      [true, false, false],
    ]),
  );
  s.setItem(legacyProgressKey, JSON.stringify(p));
  const available = readFrontLoadout(s);
  expect(available.pool).toHaveLength(22);
  const selected = {
    pool: available.pool.slice(0, count),
  };
  saveFrontLoadout(s, selected);
  expect(readFrontLoadout(s)).toEqual({ ...selected, error: "" });
  expect(JSON.parse(s.getItem(FRONT_LOADOUT_KEY)!)).toEqual(selected);
});
it("攻略1/3/5で新規3種を遡及解放し、保存済みの個人候補を勝手に増やさない", () => {
  const s = storage(),
    p = freshProgress("normal"),
    selected = readFrontLoadout(s);
  saveFrontLoadout(s, selected);
  p.missions = {
    "1:normal": [true, false, false],
    "3:normal": [true, false, false],
    "5:normal": [true, false, false],
  };
  s.setItem(legacyProgressKey, JSON.stringify(p));
  const before = [...s.map];
  expect(readFrontCampaign(s).unlocked).toEqual(
    expect.arrayContaining(["boost-coil", "recovery-pack", "burst-cell"]),
  );
  expect(readFrontLoadout(s).pool).toEqual(selected.pool);
  expect([...s.map]).toEqual(before);
});
it("攻略2/4/6のクリアを遡及解放し、既存16種・原データを維持", () => {
  const s = storage(),
    p = freshProgress("normal");
  p.missions = {
    "2:normal": [true, false, false],
    "4:normal": [true, false, false],
    "6:medium": [true, false, false],
  };
  s.setItem(legacyProgressKey, JSON.stringify(p));
  const before = [...s.map];
  const c = readFrontCampaign(s);
  expect(c.error).toBe("");
  expect(c.unlocked).toHaveLength(19);
  expect([...s.map]).toEqual(before);
});
it("戦果を先に控え、保存失敗後の再起動で重複なく回復する", () => {
  const s = storage(),
    p = freshProgress("normal");
  p.armoryMigration = 1;
  persistProgress(p, s);
  const failing = {
    ...s,
    setItem: (k: string, v: string) => {
      if (k === newSaveKey("normal")) throw Error("quota");
      s.setItem(k, v);
    },
  };
  expect(() => queueFrontCampaignReward(failing, "pending", 181)).toThrow();
  expect(s.getItem(FRONT_PENDING_REWARDS_KEY)).toContain("pending");
  expect(recoverFrontCampaignRewards(s)).toBe(30);
  expect(recoverFrontCampaignRewards(s)).toBe(0);
  expect(JSON.parse(s.getItem(newSaveKey("normal"))!).coins).toBe(30);
});
it("宝箱コインを保存失敗後に回復し、再受信しても一度だけ加算する", () => {
  const s = storage(),
    p = freshProgress("normal");
  p.armoryMigration = 1;
  persistProgress(p, s);
  const spoils = { weapons: [], kills: 1, clearedStage: 0, treasureCoins: 20 };
  const failing = {
    ...s,
    setItem: (key: string, value: string) => {
      if (key === newSaveKey("normal")) throw Error("quota");
      s.setItem(key, value);
    },
  };
  expect(() =>
    queueFrontCampaignReward(failing, "chest-run", 125, spoils),
  ).toThrow();
  expect(recoverFrontCampaignRewards(s)).toBe(40);
  expect(queueFrontCampaignReward(s, "chest-run", 125, spoils)).toBe(0);
  expect(JSON.parse(s.getItem(newSaveKey("normal"))!).coins).toBe(40);
  const before = [...s.map];
  for (const treasureCoins of [-1, 1.5, 10001, NaN]) {
    expect(() =>
      awardFrontCampaign(s, "invalid-chest", 125, { ...spoils, treasureCoins }),
    ).toThrow();
  }
  expect([...s.map]).toEqual(before);
});
it("個人候補の保存・再読込・設定外と未解放を拒否", () => {
  const s = storage(),
    v = readFrontLoadout(s);
  expect(v.pool).toHaveLength(16);
  const pool = [
    "blast-core",
    "armor-piercer",
    "afterimage-mine",
    "armor",
    "reload",
    "magazine",
  ] as const;
  saveFrontLoadout(s, { pool: [...pool] });
  expect(readFrontLoadout(s).pool).toEqual(pool);
  expect(() =>
    saveFrontLoadout(s, {
      pool: [...pool, "life-drain"],
    }),
  ).toThrow();
  s.setItem(FRONT_LOADOUT_KEY, "bad");
  expect(() => saveFrontLoadout(s, { pool: [...pool] })).toThrow();
  expect(s.getItem(FRONT_LOADOUT_KEY)).toBe("bad");
});
it("コインは作戦ごと一度だけ、所持品・攻略進行・報酬は不変", () => {
  const s = storage(),
    p = freshProgress("normal");
  p.armoryMigration = 1;
  p.coins = 77;
  persistProgress(p, s);
  const inventory = JSON.stringify(p.inventory),
    missions = JSON.stringify(p.missions);
  expect(awardFrontCampaign(s, "r", 125)).toBe(20);
  expect(awardFrontCampaign(s, "r", 125)).toBe(0);
  const next = JSON.parse(s.getItem(newSaveKey("normal"))!);
  expect(next.coins).toBe(97);
  expect(JSON.stringify(next.inventory)).toBe(inventory);
  expect(JSON.stringify(next.missions)).toBe(missions);
  expect(awardFrontCampaign(s, "r2", 36000)).toBe(300);
});
it("読取破損・書込失敗で元保存と受取権を守り、再試行で1回付与", () => {
  const s = storage(),
    p = freshProgress("normal");
  p.armoryMigration = 1;
  persistProgress(p, s);
  const before = s.getItem(newSaveKey("normal"));
  expect(() =>
    awardFrontCampaign(
      {
        ...s,
        setItem: () => {
          throw Error("quota");
        },
      },
      "r",
      180,
    ),
  ).toThrow();
  expect(s.getItem(newSaveKey("normal"))).toBe(before);
  expect(awardFrontCampaign(s, "r", 180)).toBe(30);
  expect(awardFrontCampaign(s, "r", 180)).toBe(0);
  s.setItem(newSaveKey("normal"), "bad");
  expect(() => awardFrontCampaign(s, "x", 90)).toThrow();
  expect(s.getItem(newSaveKey("normal"))).toBe("bad");
});
