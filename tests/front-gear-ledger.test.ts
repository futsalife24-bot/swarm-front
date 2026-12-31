import { describe, expect, it } from "vitest";
import {
  playerVault,
  validCloudSave,
  type sqlVaultStorage,
} from "../server/player-vault";
import {
  freshProgress,
  grantResult,
  loadProgress,
  persistProgress,
  validateProgress,
  type ProgressSave,
} from "../src/client/progression-save";
import {
  GEAR_PIECES_ENABLED,
  GEAR_PIECES_RELEASED,
  GEAR_RULES,
} from "../src/shared/balance-config";
import {
  GEAR_KINDS,
  addsServerOnlyGear,
  exchangePowderForGear,
  gearBalance,
  gearLedgerProblem,
  grantGearWin,
  parseGearReceipt,
  preservesGearLedger,
  upgradeGear,
} from "../src/shared/gear-ledger";
import { preservesGrowthSave } from "../src/shared/growth-save-guard";

const record = (s: ProgressSave) => s as unknown as Record<string, unknown>;
const wins = (n: number, save = freshProgress("normal")) => {
  for (let i = 0; i < n; i++) save = grantGearWin(save, `run-${i}`, true);
  return save;
};
function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("配布は止めてある", () => {
  it("配布ONにする時は、受け取りの記録も同時にONにする", () => {
    // 片方だけONにすると、配布を止めた時に未同期の人が保存できなくなる。
    expect(GEAR_PIECES_RELEASED || !GEAR_PIECES_ENABLED).toBe(true);
    expect(GEAR_PIECES_RELEASED).toBe(false);
  });
  it("既定では付与せず、交換と強化は断る", () => {
    expect(GEAR_PIECES_ENABLED).toBe(false);
    const save = { ...freshProgress("normal"), powder: 100 };
    expect(grantGearWin(save, "run")).toBe(save);
    expect(() => exchangePowderForGear(save, 10, "op")).toThrow("まだ");
    expect(() => upgradeGear(save, "move-1")).toThrow("まだ");
  });
  it("既定の勝利では、保存にギア片の項目も受領IDも現れない", () => {
    const after = grantResult(
      freshProgress("normal"),
      {
        run: "real-run",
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
    expect(after.receipts).toEqual(["real-run"]);
    expect(after).not.toHaveProperty("gear");
    expect(after).not.toHaveProperty("goal");
  });
});

describe("付与・交換・支出（フラグON時）", () => {
  it("勝利1回で18。同じ作戦の再送では増えない", () => {
    const once = grantGearWin(freshProgress("normal"), "run", true);
    expect(once.gear).toEqual({ earned: GEAR_RULES.winPieces });
    expect(once.receipts).toEqual(["gear-win:18:run"]);
    expect(grantGearWin(once, "run", true)).toBe(once);
    expect(gearLedgerProblem(once)).toBeNull();
  });
  it("量が違う過去の勝利記録や、過去分の補いが済んだ作戦にも二重に付けない", () => {
    for (const id of ["gear-win:12:run", "gear-comp:late:18:run"]) {
      const save = { ...freshProgress("normal"), receipts: [id] };
      expect(grantGearWin(save, "run", true)).toBe(save);
    }
  });
  it("武装片から1対1で交換し、同じ操作IDは量が違っても増えない", () => {
    const save = { ...freshProgress("normal"), powder: 100 };
    const next = exchangePowderForGear(save, 30, "op-1", true);
    expect([next.powder, gearBalance(next.gear)]).toEqual([70, 30]);
    expect(exchangePowderForGear(next, 30, "op-1", true)).toBe(next);
    expect(exchangePowderForGear(next, 50, "op-1", true)).toBe(next);
    expect(gearLedgerProblem(next)).toBeNull();
    expect(
      gearBalance(exchangePowderForGear(next, 30, "op-2", true).gear),
    ).toBe(60);
  });
  it.each([
    ["逆向き", -10, "op"],
    ["0", 0, "op"],
    ["小数", 1.5, "op"],
    ["不足", 101, "op"],
    ["操作IDなし", 10, ""],
    ["操作IDの文字", 10, "a b"],
  ])("交換を断る: %s", (_, amount, op) => {
    const save = { ...freshProgress("normal"), powder: 100 };
    expect(() => exchangePowderForGear(save, amount, op, true)).toThrow();
  });
  it("強化は累計費用どおりに減り、残高不足と上限を断る", () => {
    let save = wins(30);
    expect(gearBalance(save.gear)).toBe(540);
    for (let level = 1; level <= 6; level++) {
      save = upgradeGear(save, "skill-2", true);
      expect(save.gear!.spent).toBe(GEAR_RULES.cumulativeCost[level]);
      expect(gearLedgerProblem(save)).toBeNull();
    }
    expect(() => upgradeGear(save, "skill-2", true)).toThrow("上限");
    expect(() => upgradeGear(save, "move-1", true)).toThrow("不足");
    expect(save.powder).toBe(0);
    expect(GEAR_KINDS).toHaveLength(12);
  });
});

describe("受領ID", () => {
  it("種別＋対象を鍵にし、額と通貨の違いは同じものとみなす", () => {
    const key = (id: string) => parseGearReceipt(id)?.key;
    expect(key("gear-comp:mod:10:w1")).toBe(key("powder-comp:mod:99:w1"));
    expect(key("gear-win:18:r")).toBe(key("gear-comp:late:18:r"));
    expect(key("gear-comp:start:1:x")).not.toBe(key("gear-comp:melt:1:x"));
    expect(key("gear-migration:1")).toBe("migration:1");
    expect(key("gear-comp:late:18:x")).not.toBe(key("gear-ex:18:x"));
  });
  it.each([
    "gear-win:0:r",
    "gear-win:-18:r",
    "gear-win:018:r",
    "gear-win:18:",
    "gear-win:18:a b",
    "gear-comp:other:1:x",
    "gear-migration:2",
    "powder-comp:mod:x:y",
  ])("形式に合わない %s を不正とする", (id) => {
    expect(parseGearReceipt(id)).toBeNull();
    expect(gearLedgerProblem({ receipts: [id] })).toContain("形式");
  });
});

describe("検証", () => {
  it("ギア片の項目が無い旧保存は正で、保存し直しても項目は増えない", () => {
    const storage = memory();
    const old = freshProgress("normal");
    old.receipts = ["old-run", "coop-campaign:x", "supply:y"];
    expect(gearLedgerProblem(old)).toBeNull();
    expect(validCloudSave(old)).toBe(true);
    persistProgress(old, storage);
    const loaded = loadProgress("normal", storage)!;
    persistProgress(loaded, storage);
    const again = loadProgress("normal", storage)!;
    for (const k of ["gear", "goal", "mastery"])
      expect(again).not.toHaveProperty(k);
    expect(again.receipts).toEqual(old.receipts);
    expect(again.version).toBe(2);
  });
  it.each<[string, (s: ProgressSave) => void]>([
    ["勝利の累計", (s) => (s.gear!.earned = 999)],
    ["交換の累計", (s) => (s.gear!.exchanged = 1)],
    ["補償の累計", (s) => (s.gear!.compensated = 1)],
    ["残高が負", (s) => (s.gear!.spent = 1e6)],
    ["費用の累計", (s) => (s.gear!.levels = { "move-1": 6 })],
    ["負の値", (s) => (s.gear!.granted = -1)],
    ["ギアの種類", (s) => (s.gear!.levels = { x: 1 } as never)],
    ["ギアのLv", (s) => (s.gear!.levels = { "move-1": 7 })],
    ["同じ勝利", (s) => s.receipts.push("gear-win:18:run-0")],
    ["台帳だけ欠落", (s) => delete s.gear],
  ])("つじつまが崩れた保存を端末とサーバーの両方で断る: %s", (_, damage) => {
    const save = wins(3);
    expect(() => validateProgress(save)).not.toThrow();
    expect(validCloudSave(save)).toBe(true);
    damage(save);
    expect(() => validateProgress(save)).toThrow();
    expect(validCloudSave(save)).toBe(false);
  });
  it("額と通貨が違っても、種別＋対象が同じ受領は重複として断る", () => {
    const save = freshProgress("normal");
    save.receipts = ["gear-comp:mod:10:w1", "powder-comp:mod:20:w1"];
    save.gear = { compensated: 10 };
    expect(gearLedgerProblem(save)).toContain("重複");
    save.receipts = ["gear-win:18:r", "gear-comp:late:18:r"];
    save.gear = { earned: 18, compensated: 18 };
    expect(gearLedgerProblem(save)).toContain("重複");
  });
  it("費用の合計は支出と、渡したギアの合計に等しい", () => {
    expect(
      gearLedgerProblem({
        receipts: ["gear-migration:1"],
        gear: { granted: 80, levels: { "move-1": 2 } },
      }),
    ).toBeNull();
  });
});

describe("現行保存との比較", () => {
  const base = () => {
    const s = upgradeGear(
      exchangePowderForGear({ ...wins(5), powder: 50 }, 20, "op", true),
      "move-1",
      true,
    );
    s.goal = { done: [{ id: "set:oriha", rule: 1 } as never] };
    return s;
  };
  const accepts = (next: ProgressSave) =>
    preservesGearLedger(record(base()), record(next)) &&
    preservesGrowthSave(record(base()), record(next));
  it("増える変更は通し、項目が無い保存どうしにも影響しない", () => {
    expect(accepts(base())).toBe(true);
    expect(accepts(grantGearWin(base(), "new", true))).toBe(true);
    const old = freshProgress("normal");
    expect(preservesGrowthSave(record(old), record(old))).toBe(true);
    expect(preservesGrowthSave(record(old), record(base()))).toBe(true);
  });
  it.each<[string, (s: ProgressSave) => void]>([
    ["受領IDの消失", (s) => s.receipts.pop()],
    ["勝利の減少", (s) => s.gear!.earned!--],
    ["交換の減少", (s) => s.gear!.exchanged!--],
    ["支出の減少", (s) => s.gear!.spent!--],
    ["Lvの減少", (s) => delete s.gear!.levels],
    ["渡したギアの変更", (s) => (s.gear!.granted = 1)],
    ["変換記録の変更", (s) => (s.gear!.migration = { at: 1 })],
    ["項目ごと消失", (s) => delete s.gear],
    ["完成記録の消失", (s) => (s.goal!.done = [])],
    ["完成記録の変更", (s) => (s.goal!.done![0].rule = 2)],
  ])("%sを断る", (_, damage) => {
    const next = base();
    damage(next);
    expect(preservesGearLedger(record(base()), record(next))).toBe(false);
    expect(accepts(next)).toBe(false);
  });
  it("完成記録はキーの並びが変わっただけなら同じとみなす", () => {
    const next = base();
    next.goal = { done: [{ rule: 1, id: "set:oriha" } as never] };
    expect(accepts(next)).toBe(true);
  });
  it("サーバーが行った変換をクラウドから採用する保存は通る", () => {
    const next = base();
    next.receipts.push("gear-migration:1");
    Object.assign(next.gear!, {
      granted: 30,
      migration: { at: 1 },
      levels: { "move-1": 1, "skill-1": 1 },
    });
    expect(gearLedgerProblem(next)).toBeNull();
    expect(accepts(next)).toBe(true);
    expect(addsServerOnlyGear(record(base()), record(next))).toBe(true);
  });
  it.each([
    "gear-comp:start:1:a",
    "powder-comp:mod:1:a",
    "gear-comp:late:1:a",
    "gear-comp:migrate:1:a",
    "powder-comp:melt:1:a",
    "gear-migration:1",
  ])("サーバーだけが付ける %s の追加を見分ける", (id) => {
    const before = freshProgress("normal");
    const after = { ...before, receipts: [id] };
    expect(addsServerOnlyGear(record(before), record(after))).toBe(true);
    expect(addsServerOnlyGear(record(after), record(after))).toBe(false);
    expect(addsServerOnlyGear(record(before), record(wins(1)))).toBe(false);
  });
});

it("既定（配布OFF）の保存口は、端末が足した補償も勝利の記録も断る", async () => {
  const values = new Map<string, unknown>();
  const storage = {
    get: async (k: string) => structuredClone(values.get(k)),
    put: async (k: string, v: unknown) => {
      values.set(k, structuredClone(v));
    },
    deleteAll: async () => values.clear(),
  } as unknown as ReturnType<typeof sqlVaultStorage>;
  const call = (action: string, body: unknown, initialize = false) =>
    playerVault(
      new Request("https://internal/cloud/" + action, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + "a".repeat(64),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }),
      storage,
      initialize,
      Date.parse("2026-12-23T00:00:00Z"),
    );
  const save = freshProgress("normal");
  expect((await call("initialize", { save }, true)).status).toBe(200);
  const put = (next: ProgressSave) =>
    call("save", { save: next, version: 1, mutation: crypto.randomUUID() });
  const forged = structuredClone(save);
  forged.receipts = ["gear-comp:start:100:all"];
  forged.gear = { compensated: 100 };
  const refused = await put(forged);
  expect(refused.status).toBe(409);
  expect(((await refused.json()) as { error: string }).error).toContain("受領");
  expect((await put(wins(1))).status).toBe(409);
  expect((await put(save)).status).toBe(200);
});
