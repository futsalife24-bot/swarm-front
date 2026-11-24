import { describe, expect, it, vi } from "vitest";
import {
  CONTROL_VOICE_UNLOCK_KEY,
  isControlVoiceUnlocked,
} from "../src/client/control-voice";
import {
  freshProgress,
  loadProgress,
  persistProgress,
  type ProgressSave,
} from "../src/client/progression-save";
import {
  loadSoldierVoice,
  saveSoldierVoice,
} from "../src/client/soldier-voice";
import { VOICE_PURCHASES_KEY } from "../src/client/voice-purchases";
import { purchaseVoice, VOICE_PRICE_COINS } from "../src/client/voice-shop";
import {
  buildVoicePurchaseConfirmation,
  buildVoiceShopView,
} from "../src/client/voice-shop-ui";

function fixture(coins = 1000, rejectPurchaseWrite = false) {
  const data = new Map<string, string>();
  const store = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) {
      if (rejectPurchaseWrite && key === VOICE_PURCHASES_KEY)
        throw Error("Quota");
      data.set(key, value);
    },
  };
  let save = freshProgress("normal");
  save.coins = coins;
  persistProgress(save, store);
  const persist = vi.fn((next: ProgressSave) => {
    persistProgress(next, store);
    save = next;
  });
  return { store, persist, getSave: () => save };
}

describe("攻略コインでボイスを購入", () => {
  it("進行セーブのコインを引いてから一度だけ購入を記録する", () => {
    const { getSave, persist, store } = fixture(VOICE_PRICE_COINS);
    purchaseVoice(
      "safil",
      getSave,
      (next) => {
        expect(store.getItem(VOICE_PURCHASES_KEY)).toBeNull();
        persist(next);
      },
      store,
    );
    expect(loadProgress("normal", store)?.coins).toBe(0);
    expect(store.getItem(VOICE_PURCHASES_KEY)).toBe('["safil"]');
    expect(store.getItem(CONTROL_VOICE_UNLOCK_KEY)).toBeNull();
    expect(saveSoldierVoice("safil", store)).toBe(true);
    expect(loadSoldierVoice(store)).toBe("safil");
  });

  it("残高不足と二重購入では保存を変えない", () => {
    const low = fixture(VOICE_PRICE_COINS - 1);
    expect(() =>
      purchaseVoice("borus", low.getSave, low.persist, low.store),
    ).toThrow("500枚");
    expect(low.persist).not.toHaveBeenCalled();
    expect(low.store.getItem(VOICE_PURCHASES_KEY)).toBeNull();
    expect(saveSoldierVoice("borus", low.store)).toBe(false);
    const enough = fixture(VOICE_PRICE_COINS * 2);
    purchaseVoice("borus", enough.getSave, enough.persist, enough.store);
    expect(() =>
      purchaseVoice("borus", enough.getSave, enough.persist, enough.store),
    ).toThrow("購入済み");
    expect(enough.persist).toHaveBeenCalledTimes(1);
    expect(enough.getSave().coins).toBe(VOICE_PRICE_COINS);
  });

  it("一回の購入で同じキャラの管制と兵士の声を解放する", () => {
    const { getSave, persist, store } = fixture();
    expect(isControlVoiceUnlocked("borus", store)).toBe(false);
    purchaseVoice("borus", getSave, persist, store);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(isControlVoiceUnlocked("borus", store)).toBe(true);
    expect(store.getItem(CONTROL_VOICE_UNLOCK_KEY)).toBe('["borus"]');
    expect(saveSoldierVoice("borus", store)).toBe(true);
    expect(loadSoldierVoice(store)).toBe("borus");
  });

  it("進行保存に失敗すると購入を記録しない", () => {
    const { getSave, store } = fixture();
    expect(() =>
      purchaseVoice(
        "borus",
        getSave,
        () => {
          throw Error("保存競合");
        },
        store,
      ),
    ).toThrow("保存競合");
    expect(store.getItem(VOICE_PURCHASES_KEY)).toBeNull();
    expect(isControlVoiceUnlocked("borus", store)).toBe(false);
  });

  it("購入記録を保存できない場合は同じ保存経路でコインを戻す", () => {
    const { getSave, persist, store } = fixture(1000, true);
    expect(() => purchaseVoice("borus", getSave, persist, store)).toThrow(
      "コインは戻しました",
    );
    expect(loadProgress("normal", store)?.coins).toBe(1000);
    expect(store.getItem(VOICE_PURCHASES_KEY)).toBeNull();
    expect(isControlVoiceUnlocked("borus", store)).toBe(false);
  });
});

describe("ボイスショップの表示モデル", () => {
  it("管制8枠・兵士6枠の14行と500コインの価格を表示する", () => {
    const view = buildVoiceShopView([], 1000);
    expect(view.controlRows).toHaveLength(8);
    expect(view.soldierRows).toHaveLength(6);
    expect(view.balance).toBe(1000);
    for (const entry of [...view.controlRows, ...view.soldierRows]) {
      expect(entry.price).toBe(VOICE_PRICE_COINS);
      expect(entry.owned).toBe(false);
      expect(entry.affordable).toBe(true);
      expect(entry.balanceAfterPurchase).toBe(500);
    }
  });

  it("両役割キャラは同じ購入記録を共有する", () => {
    const view = buildVoiceShopView(["borus"], 499);
    const control = view.controlRows.find(({ voice }) => voice === "borus")!;
    const soldier = view.soldierRows.find(({ voice }) => voice === "borus")!;
    expect(control.owned).toBe(true);
    expect(soldier.owned).toBe(true);
    expect(view.balance).toBe(499);
    expect(view.controlRows.find(({ voice }) => voice === "burou")!.owned).toBe(
      false,
    );
    expect(view.soldierRows.find(({ voice }) => voice === "safil")!.owned).toBe(
      false,
    );
  });

  it("確認ダイアログ用の残高計算を作る", () => {
    const enough = buildVoicePurchaseConfirmation("ボルス", 1000);
    expect(enough).toEqual({
      name: "ボルス",
      price: VOICE_PRICE_COINS,
      currentCoins: 1000,
      balanceAfterPurchase: 500,
      affordable: true,
    });
    expect(
      buildVoicePurchaseConfirmation("サフィル", VOICE_PRICE_COINS - 1)
        .affordable,
    ).toBe(false);
  });
});
