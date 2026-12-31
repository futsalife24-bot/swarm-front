import { expect, it } from "vitest";
import {
  freshProgress,
  loadProgress,
  newSaveKey,
  persistProgress,
} from "../src/client/progression-save";
import {
  beginEpochChange,
  currentSaveEpoch,
  ensureSaveEpoch,
  SAVE_EPOCH_KEY,
} from "../src/client/save-epoch";
import { memoryLocal } from "./supply-harness";

const KEY = newSaveKey("normal");
/** 書込みを項目ごとに失敗させられる端末。 */
function device() {
  const store = memoryLocal();
  const write = store.setItem;
  const broken = new Set<string>();
  store.setItem = (key, value) => {
    if (broken.has(key)) throw Error("QuotaExceededError");
    write(key, value);
  };
  persistProgress(freshProgress("normal"), store);
  const epoch = ensureSaveEpoch(store, KEY)!;
  expect(epoch).toBeTruthy();
  return { store, broken, epoch, now: () => currentSaveEpoch(store, KEY) };
}
const load = (store: ReturnType<typeof memoryLocal>) =>
  loadProgress("normal", store)!;

it("通常の保存を重ねても、同じ進行のまま変わらない", () => {
  const { store, epoch, now } = device();
  for (let i = 0; i < 3; i++) {
    const save = load(store);
    save.coins += 1;
    persistProgress(save, store);
  }
  expect(now()).toBe(epoch);
  expect(ensureSaveEpoch(store, KEY)).toBe(epoch);
});

it("本人が選んだクラウド保存へ替えると変わり、その後の保存では変わらない", () => {
  const { store, epoch, now } = device();
  persistProgress(load(store), store, true);
  const next = now();
  expect(next).toBeTruthy();
  expect(next).not.toBe(epoch);
  persistProgress(load(store), store);
  expect(now()).toBe(next);
});

it("切替の途中で本体を書けなければ、前の保存と前の印のまま", () => {
  const { store, broken, epoch, now } = device();
  const raw = store.getItem(KEY);
  broken.add(KEY);
  expect(() => persistProgress(load(store), store, true)).toThrow(
    "端末へ保存できません",
  );
  expect(store.getItem(KEY)).toBe(raw);
  expect(now()).toBe(epoch);
  // 書けるようになった後の通常の保存でも、進行は変わらない。
  broken.clear();
  persistProgress(load(store), store);
  expect(now()).toBe(epoch);
});

it("本体を書いた後、印を確定する前に終わっても、新しい進行だと判る", () => {
  const { store, epoch, now } = device();
  const before = store.getItem(KEY);
  const replaced = { ...load(store), coins: 500, revision: 2 };
  const after = JSON.stringify(replaced);
  beginEpochChange(store, before, after);
  // ここで終わると、まだ前の進行。
  expect(now()).toBe(epoch);
  store.setItem(KEY, after);
  const next = now();
  expect(next).toBeTruthy();
  expect(next).not.toBe(epoch);
  // 再起動後の保存で確定し、以後も同じ。
  persistProgress(load(store), store);
  expect(now()).toBe(next);
  expect(JSON.parse(store.getItem(SAVE_EPOCH_KEY)!)).toEqual({ epoch: next });
});

it("途中の印と今の保存がどちらとも合わなければ、不明とする", () => {
  const { store, now } = device();
  const before = store.getItem(KEY);
  beginEpochChange(store, before, before + "after");
  const other = load(store);
  other.coins += 7;
  store.setItem(KEY, JSON.stringify(other));
  expect(now()).toBeNull();
});

it("印を書けなければ、切替の保存も始めない", () => {
  const { store, broken, epoch, now } = device();
  const raw = store.getItem(KEY);
  broken.add(SAVE_EPOCH_KEY);
  expect(() => persistProgress(load(store), store, true)).toThrow(
    "端末へ保存できません",
  );
  expect(store.getItem(KEY)).toBe(raw);
  expect(now()).toBe(epoch);
  // 通常の保存は、印を書けなくても止めない。
  persistProgress(load(store), store);
  expect(load(store).revision).toBe(2);
  expect(now()).toBe(epoch);
});

it("消えた保存を作り直すと、別の進行になる", () => {
  const { store, epoch, now } = device();
  store.removeItem(KEY);
  expect(now()).toBeNull();
  expect(ensureSaveEpoch(store, KEY)).toBeNull();
  persistProgress(freshProgress("normal"), store);
  expect(now()).toBeTruthy();
  expect(now()).not.toBe(epoch);
});

it.each(["{", "null", "[]", '{"epoch":""}', '{"epoch":"a","moving":{}}'])(
  "壊れた印 %s は不明とし、付け直しても前の印にはならない",
  (raw) => {
    const { store, epoch, now } = device();
    store.setItem(SAVE_EPOCH_KEY, raw);
    expect(now()).toBeNull();
    const next = ensureSaveEpoch(store, KEY);
    expect(next).toBeTruthy();
    expect([epoch, "a"]).not.toContain(next);
    expect(now()).toBe(next);
  },
);
