import { it, expect } from "vitest";
import {
  bank,
  canSortie,
  chooseReward,
  dismantle,
  freshProgress,
  grantResult,
  loadProgress,
  persistProgress,
  prepareChoice,
  validateProgress,
} from "../src/client/progression-save";
import { loadSharedCoopSave } from "../src/client/shared-armory";
import { dismantleWeapons } from "../src/client/save";
import {
  convertWeapon,
  levelUpWeapon,
  modifyWeapon,
  armoryLevelLimit,
} from "../src/client/weapon-workshop";
import { makeWeapon, weaponYield } from "../src/shared/progression";
import { weaponModLimit } from "../src/shared/weapon-growth";
import { STARTERS } from "../src/shared/defs";
import {
  isHit,
  resultReasons,
  comparisonTarget,
} from "../src/client/weapon-triage";

const weapon = (
  i: number,
  rarity = 0,
  power = 0,
  reload = 0,
  range = 0,
  rate = 0,
) =>
  makeWeapon(
    "test-" + i,
    "rifle",
    rarity,
    { power, reload, range, rate },
    false,
    i,
  );
const storage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
};

it("旧保留を一度だけ繰り上げ、満杯時も出撃できる", () => {
  const s = freshProgress("normal"),
    db = storage();
  bank(
    s,
    Array.from({ length: 162 }, (_, i) => weapon(i)),
  );
  expect(s.pending.length).toBe(5);
  expect(canSortie(s, 1, "normal")).toBe(true);
  s.locks.push("test-161");
  expect(dismantle(s, ["test-0"]).inventory.at(-1)?.id).toBe("test-161");
  s.pending.push(...s.inventory.splice(18));
  persistProgress(s, db);
  expect(loadProgress("normal", db)?.inventory.length).toBe(18);
  const coop = loadSharedCoopSave(db);
  expect(coop.inventory.length).toBe(160);
  expect(coop.inventory[18].id).toBe("test-161");
  expect(loadSharedCoopSave(db)).toEqual(coop);
});

it("受取り確定まで出撃と戦果の解体を保留し、確定後は記録を残す", () => {
  const s = grantResult(
    freshProgress("normal"),
    {
      run: "test-run",
      stage: 1,
      difficulty: "normal",
      win: true,
      time: 80,
      kills: 12,
      missions: [true, false, false],
      weapons: [weapon(1)],
      collected: 1,
    },
    () => 0.5,
  );
  expect(canSortie(s, 1, "normal")).toBe(false);
  expect(() => dismantle(s, ["test-1"])).toThrow("受取り");
  const n = dismantle(
    chooseReward(
      prepareChoice(s, () => 0.4),
      false,
    ),
    ["test-1"],
  );
  expect(
    validateProgress(JSON.parse(JSON.stringify(n))).result?.weapons[0].id,
  ).toBe("test-1");
  expect(n.weaponReceipts?.ids).toContain("test-1");
  expect(() => dismantle(n, ["test-1"])).toThrow();
});

it("旧Lv25の費用は推計せず、実支出だけを記録し協力でも同額を返す", () => {
  const s = freshProgress("normal"),
    db = storage();
  s.powder = 500;
  const w = { ...weapon(5, 3), level: 25 };
  bank(s, [w]);
  expect(dismantle(s, [w.id]).powder).toBe(535);
  const n = levelUpWeapon(s, w.id);
  expect(n.inventory.at(-1)?.invested).toBe(52);
  expect(dismantle(n, [w.id]).powder - n.powder).toBe(75);
  expect(weaponYield({ ...w, invested: 7 })).toBe(40);
  const m = convertWeapon(n, w.id, "shotgun");
  expect(m.inventory.at(-1)?.invested).toBe(52);
  persistProgress(m, db);
  const coop = loadSharedCoopSave(db);
  expect(dismantleWeapons(coop, [w.id]).powder).toBe(
    dismantle(m, [w.id]).powder,
  );
  for (const invested of [51, undefined, -1, 1.5, 10001]) {
    const bad = structuredClone(m);
    bad.inventory.at(-1)!.invested = invested;
    expect(() => persistProgress(bad, db)).toThrow();
  }
});

it("全レア度の各強化・改造で解体額の増分が費用を超えない", () => {
  for (let tier = 0; tier <= 4; tier++) {
    let s = freshProgress("normal");
    s.powder = 50000;
    const w = { ...weapon(tier, tier), kind: "rocket" as const };
    bank(s, [w]);
    for (let level = 1; level <= armoryLevelLimit(w); level++) {
      for (const mod of ["damage", "mag", "speed"] as const) {
        let m = s;
        for (let i = 0; i < weaponModLimit(w, mod); i++) {
          const next = modifyWeapon(m, w.id, mod);
          const paid = m.powder - next.powder;
          expect(next.inventory.at(-1)!.invested).toBe(
            (m.inventory.at(-1)!.invested ?? 0) + paid,
          );
          expect(
            weaponYield(next.inventory.at(-1)!) -
              weaponYield(m.inventory.at(-1)!),
          ).toBeLessThanOrEqual(paid);
          m = next;
        }
      }
      if (level === armoryLevelLimit(w)) break;
      const next = levelUpWeapon(s, w.id);
      expect(dismantle(next, [w.id]).powder).toBeLessThanOrEqual(
        dismantle(s, [w.id]).powder,
      );
      s = next;
    }
  }
});

it("当たりは10以上が2項目。旧形式の端数も切り上げず装弾数を除く", () => {
  expect(isHit(weapon(0, 0, 20))).toBe(false);
  expect(isHit(weapon(0, 0, 10, 10))).toBe(true);
  expect(isHit(weapon(0, 0, 9, 9, 9, 9))).toBe(false);
  const old = {
    ...STARTERS[0],
    power: 1.15 * 1.1,
    rolls: { range: 1.15 * 1.1, mag: 2 },
    testData: false,
    acquired: 1,
  };
  expect(isHit(old)).toBe(true);
  expect(isHit({ ...old, power: 1.15 * 1.099999 })).toBe(false);
});

it("手持ちがNだけなら今回のSR同士を整理候補にせず、同等以上を所持する時だけ選ぶ", () => {
  const s = freshProgress("normal");
  const sr = weapon(1, 2), second = weapon(2, 2);
  bank(s, [weapon(3), { ...weapon(6, 3), effect: "pierce" }, sr, second]);
  const ids = new Set([sr.id, second.id]);
  const reason = resultReasons(s, ids);
  expect(reason(sr)).toBe("手持ちより上");
  expect(reason(second)).toBe("手持ちより上");
  bank(s, [weapon(4, 2), weapon(5)]);
  expect(resultReasons(s, ids)(sr)).toBe("");
  expect(resultReasons(s, ids)({ ...sr, rarity: 1 })).toBe("");
});

it("今回分だけの組合せは残し、比較は同種の装備を優先", () => {
  const s = freshProgress("normal"),
    a = weapon(1),
    b = weapon(2, 3),
    c = { ...weapon(3), kind: "heavy" as const };
  bank(s, [a, b, c, { ...c, id: "test-4" }]);
  const reason = resultReasons(s, new Set([a.id, b.id, c.id, "test-4"]));
  expect(reason(a)).toBe("");
  expect(reason(b)).toBe("SSR以上");
  expect(reason(c)).toBe("初めての効果");
  expect(reason({ ...a, level: 2 })).toBe("育成済み");
  expect(comparisonTarget(a, s)).toBe(s.inventory[0]);
  s.locks.push(b.id);
  expect(reason(b)).toBe("保護");
});

it("協力参加後のequipは投資記録と改造込みでも2048バイト以内", () => {
  const weapons = [1, 2].map((i) => ({
    ...weapon(i, 4),
    id: crypto.randomUUID() + "-drop-" + i,
    invested: 10000,
    level: 50,
    mods: { speed: 10, damage: 10, mag: 10 },
  }));
  const payload = {
    type: "equip",
    weapons,
    buddy: { id: "oriha", level: 50, breakthrough: 5 },
    ready: false,
    stage: 21,
    preparationGeneration: 12345,
  };
  expect(
    new TextEncoder().encode(JSON.stringify(payload)).length,
  ).toBeLessThanOrEqual(2048);
});
