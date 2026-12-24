import { expect, it } from "vitest";
import {
  battleLoadingDetail,
  battleLoadingMarkup,
  battleLoadingStepIndex,
} from "../src/client/loading-screen";
import { BATTLE_TIPS } from "../src/client/battle-tips";

it("shows verified loading tips in rotation without delaying entry", () => {
  const pages = Array.from({ length: BATTLE_TIPS.length + 1 }, () => battleLoadingMarkup());
  for (let i = 0; i < BATTLE_TIPS.length; i++) {
    expect(pages[i]).toContain(BATTLE_TIPS[i]);
    expect(pages[i]).not.toContain('id="pt-enter"');
  }
  expect(pages[BATTLE_TIPS.length]).toContain(BATTLE_TIPS[0]);
});

it("compilation and first GPU draws have distinct, truthful labels", () => {
  const shader = "描画の準備（シェーダー）";
  const program = "描画の準備（プログラム 5/42）";
  const gpu = "描画の準備（GPU 1/15）";
  expect([shader, program, gpu].map(battleLoadingStepIndex)).toEqual([3, 3, 3]);
  expect(battleLoadingDetail(shader)).not.toMatch(/\d/);
  expect(battleLoadingDetail(program)).toBe("描画設定　5 / 42");
  expect(battleLoadingDetail(gpu)).toBe("描画テスト　1 / 15");
  expect(battleLoadingDetail("完了")).toBe("準備完了");
});

it("does not move the field briefing or manual-entry controls between routes", () => {
  const auto = battleLoadingMarkup();
  const manual = battleLoadingMarkup(true);
  for (const page of [auto, manual]) {
    for (const marker of [
      "pt-load-stage",
      "pt-load-elapsed",
      "pt-progress",
      "pt-load-percent",
    ]) {
      expect(page.split('id="' + marker + '"')).toHaveLength(2);
    }
    expect(page.split('class="pt-step"')).toHaveLength(5);
    expect(page).toContain('value="0"');
  }
  expect(auto).toContain('id="pt-load-detail"');
  expect(auto).not.toContain('id="pt-enter"');
  expect(manual).toContain('id="pt-enter"');
  expect(manual).toContain('id="pt-load-error"');
  expect(manual).not.toContain("st-console");
});
