import { it, expect } from "vitest";
import {
  freshProgress,
  registerSet,
  equipSet,
  validateProgress,
  dismantle,
  persistProgress,
} from "../src/client/progression-save";
import { loadSharedCoopSave } from "../src/client/shared-armory";
import { dismantleWeapons } from "../src/client/save";
it("セット登録は両方を保護し、欠損時は呼び出しだけを止める", () => {
  const s = registerSet(freshProgress("normal"), 2);
  const [a, b, c] = s.inventory.map((w) => w.id);
  s.soldiers[0].equipped = [c, b];
  expect(() => dismantle(s, [a])).toThrow();
  const db = new Map<string, string>(),
    storage = {
      getItem: (k: string) => db.get(k) ?? null,
      setItem: (k: string, v: string) => {
        db.set(k, v);
      },
    };
  persistProgress(s, storage);
  expect(() => dismantleWeapons(loadSharedCoopSave(storage), [a])).toThrow();
  expect(equipSet(s, 2).soldiers[0].equipped).toEqual([a, b]);
  s.inventory.shift();
  expect(validateProgress(s)).toBe(s);
  expect(() => equipSet(s, 2)).toThrow("武器なし");
  expect(s.soldiers[0].equipped).toEqual([c, b]);
  expect(() => registerSet(s, 3)).toThrow();
  expect(() => registerSet(s, 0, "1234567890123")).toThrow();
});
