import { beforeEach, expect, it, vi } from "vitest";

// 本番の既定はOFF。ここだけONにして、勝利を記録する3経路の配線を確かめる。
vi.mock("../src/shared/balance-config", async (original) => ({
  ...(await original<typeof import("../src/shared/balance-config")>()),
  GEAR_PIECES_ENABLED: true,
}));

import {
  freshProgress,
  grantResult,
  loadProgress,
  persistProgress,
  type ProgressSave,
} from "../src/client/progression-save";
import { bankRewards } from "../src/client/save";
import { recoverUnsavedResult } from "../src/client/save-recovery";
import {
  loadSharedCoopSave,
  persistSharedCoopSave,
} from "../src/client/shared-armory";
import { issuedBy } from "./supply-harness";

let storage: ReturnType<typeof memory>;
function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}
beforeEach(() => {
  storage = memory();
});
const win = (save: ProgressSave, run: string, won = true) =>
  grantResult(
    save,
    {
      run,
      stage: 1,
      difficulty: "normal",
      win: won,
      time: 1,
      kills: 0,
      missions: [won, false, false],
      weapons: [],
      collected: 0,
    },
    () => 0.5,
  );

it("ソロの勝利で1回だけ付き、敗北と試験用保存では付かない", () => {
  const once = win(freshProgress("normal"), "solo-run");
  expect(once.gear).toEqual({ earned: 18 });
  expect(win(once, "solo-run")).toBe(once);
  expect(win(freshProgress("normal"), "lost", false).gear).toBeUndefined();
  expect(win(freshProgress("test"), "admin").gear).toBeUndefined();
  expect(once.powder).toBe(3);
});

it("協力の勝利で1回だけ付き、週間ミッションの勝利には数えない", () => {
  let shared = loadSharedCoopSave(storage);
  const store = () => {
    const next = bankRewards(shared, "coop-run", []);
    persistSharedCoopSave(next, storage, { run: "coop-run", stage: 2 });
    shared = next;
  };
  store();
  store();
  shared.volume = 0.5;
  persistSharedCoopSave(shared, storage);
  const saved = loadProgress("normal", storage)!;
  expect(saved.gear).toEqual({ earned: 18 });
  expect(saved.receipts.filter((id) => id.startsWith("gear-"))).toEqual([
    "gear-win:18:coop-run",
  ]);
  expect(saved.weeklyPending).toEqual(["coop-run"]);
  expect(saved.powder).toBe(4);
});

it("未保存戦果の回復で1回だけ付き、保存済みの勝利には重ねない", () => {
  const base = freshProgress("normal");
  persistProgress(base, storage);
  const pending = win(base, "lost-save");
  const issued = issuedBy(storage);
  expect(recoverUnsavedResult(base, pending, storage, issued).gear).toEqual({
    earned: 18,
  });
  recoverUnsavedResult(base, pending, storage, issued);
  expect(loadProgress("normal", storage)!.gear).toEqual({ earned: 18 });

  storage = memory();
  const saved = win(freshProgress("normal"), "kept");
  persistProgress(saved, storage);
  const later = structuredClone(saved);
  later.result!.collectionDone = true;
  recoverUnsavedResult(saved, later, storage);
  expect(loadProgress("normal", storage)!.gear).toEqual({ earned: 18 });
});
