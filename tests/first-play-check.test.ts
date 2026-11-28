/**
 * 初回プレイ確認モード（2026-11-29）の単体テスト。
 * 保存の退避・分離・リセット・復元の純粋な保存層だけを固定する。
 * 画面まわり（設定の入口・常時表示バー・実際の初回導線）は
 * scripts/check-first-play-check.mjs で実ブラウザ確認する。
 */
import { describe, expect, it } from "vitest";
import {
  FIRST_PLAY_CHECK_SNAPSHOT_KEY,
  FIRST_PLAY_CHECK_STATE_KEY,
  collectFirstPlayEntries,
  enterFirstPlayCheck,
  exitFirstPlayCheck,
  hashFirstPlayEntries,
  isFirstPlayCheckActive,
  resetFirstPlayCheck,
} from "../src/client/first-play-check";

class FakeStorage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  dump(): Record<string, string> {
    return Object.fromEntries(this.map);
  }
}

const realProfile = (): Record<string, string> => ({
  "swarm-front-shared-progress-v3": JSON.stringify({
    version: 2,
    mode: "normal",
    coins: 12345,
  }),
  "swarm-front-tutorial-v1": JSON.stringify({
    version: 1,
    seen: ["offer", "ftue:download-choice", "ftue:start"],
  }),
  "swarm-front-player-name-v1": "実在プレイヤー",
  "unrelated-key": "そのまま残るはずの値",
});

function seededStore() {
  const store = new FakeStorage();
  for (const [key, value] of Object.entries(realProfile()))
    store.setItem(key, value);
  return store;
}

describe("初回プレイ確認モードの保存分離", () => {
  it("開始すると全項目が退避され、作業側は空になる", async () => {
    const store = seededStore();
    const before = store.dump();
    const result = await enterFirstPlayCheck(store as unknown as Storage);
    expect(result.entered).toBe(true);
    expect(result.keyCount).toBe(Object.keys(before).length);
    // 作業側には本モジュール自身の2キーしか残らない。
    expect(Object.keys(store.dump()).sort()).toEqual(
      [FIRST_PLAY_CHECK_SNAPSHOT_KEY, FIRST_PLAY_CHECK_STATE_KEY].sort(),
    );
    // 退避の中身は開始前と一致し、記録ハッシュも一致する。
    const snapshot = JSON.parse(
      store.getItem(FIRST_PLAY_CHECK_SNAPSHOT_KEY)!,
    ) as Record<string, string>;
    expect(snapshot).toEqual(before);
    expect(result.snapshotHash).toBe(await hashFirstPlayEntries(before));
    expect(isFirstPlayCheckActive(store as unknown as Storage)).toBe(true);
  });

  it("確認モード中の書き込みは退避に届かない", async () => {
    const store = seededStore();
    await enterFirstPlayCheck(store as unknown as Storage);
    // 新規プレイヤーとしての書き込み（同じキー名でも退避とは別物）。
    store.setItem(
      "swarm-front-tutorial-v1",
      JSON.stringify({ version: 1, seen: ["ftue:download-choice"] }),
    );
    store.setItem("swarm-front-shared-progress-v3", "{\"coins\":0}");
    const snapshot = JSON.parse(
      store.getItem(FIRST_PLAY_CHECK_SNAPSHOT_KEY)!,
    ) as Record<string, string>;
    expect(snapshot).toEqual(realProfile());
  });

  it("リセットは作業側だけを空にし、退避を保持する", async () => {
    const store = seededStore();
    await enterFirstPlayCheck(store as unknown as Storage);
    store.setItem("swarm-front-tutorial-v1", "{\"version\":1,\"seen\":[]}");
    expect(resetFirstPlayCheck(store as unknown as Storage)).toBe(true);
    expect(collectFirstPlayEntries(store as unknown as Storage)).toEqual({});
    expect(isFirstPlayCheckActive(store as unknown as Storage)).toBe(true);
    const snapshot = JSON.parse(
      store.getItem(FIRST_PLAY_CHECK_SNAPSHOT_KEY)!,
    ) as Record<string, string>;
    expect(snapshot).toEqual(realProfile());
  });

  it("終了すると本物の保存がバイト単位で元に戻り、ハッシュが一致する", async () => {
    const store = seededStore();
    const before = store.dump();
    await enterFirstPlayCheck(store as unknown as Storage);
    store.setItem("swarm-front-tutorial-v1", "{\"version\":1,\"seen\":[]}");
    store.setItem("sandbox-only", "消えるはず");
    const result = await exitFirstPlayCheck(store as unknown as Storage);
    expect(result.exited).toBe(true);
    expect(result.hashMatches).toBe(true);
    expect(store.dump()).toEqual(before);
    expect(isFirstPlayCheckActive(store as unknown as Storage)).toBe(false);
  });

  it("二重開始は元の退避を上書きしない", async () => {
    const store = seededStore();
    await enterFirstPlayCheck(store as unknown as Storage);
    store.setItem("sandbox-only", "新規側の書き込み");
    const again = await enterFirstPlayCheck(store as unknown as Storage);
    expect(again.entered).toBe(false);
    const snapshot = JSON.parse(
      store.getItem(FIRST_PLAY_CHECK_SNAPSHOT_KEY)!,
    ) as Record<string, string>;
    expect(snapshot).toEqual(realProfile());
  });

  it("未開始ならリセット・終了は何もしない", async () => {
    const store = seededStore();
    expect(resetFirstPlayCheck(store as unknown as Storage)).toBe(false);
    const result = await exitFirstPlayCheck(store as unknown as Storage);
    expect(result.exited).toBe(false);
    expect(store.dump()).toEqual(realProfile());
  });

  it("退避の書き込みに失敗したら作業側には触れない", async () => {
    const store = seededStore();
    const before = store.dump();
    const failing = new Proxy(store, {
      get(target, prop) {
        if (prop === "setItem")
          return () => {
            throw new Error("QuotaExceededError");
          };
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === "function"
          ? (value as (...args: unknown[]) => unknown).bind(target)
          : value;
      },
    });
    await expect(
      enterFirstPlayCheck(failing as unknown as Storage),
    ).rejects.toThrow();
    expect(store.dump()).toEqual(before);
    expect(isFirstPlayCheckActive(store as unknown as Storage)).toBe(false);
  });
});
