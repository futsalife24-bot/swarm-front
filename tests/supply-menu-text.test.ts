import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { freshProgress } from "../src/client/progression-save";
import { SUPPLY_RULES } from "../src/shared/supply-policy";
import { BUDDY_RECRUIT_RULES } from "../src/shared/buddy-progression";
import { memoryLocal } from "./supply-harness";

// 補給画面の説明文は、実付与（SUPPLY_RULES）と同じ値を表示する。
// 固定文言の「突破素材1個」が残ったまま素通りしないようにする回帰テスト。
function stubElement() {
  return {
    textContent: "",
    innerHTML: "",
    hidden: false,
    disabled: false,
    dataset: {} as Record<string, string>,
    onclick: null as unknown,
  };
}

function fakeHost() {
  let html = "";
  return {
    get innerHTML() {
      return html;
    },
    set innerHTML(value: string) {
      html = value;
    },
    querySelector: () => stubElement(),
    querySelectorAll: () => [],
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("supply menu duplicate buddy text", () => {
  it("shows the supply duplicate fragment count from SUPPLY_RULES", async () => {
    // 補給画面の依存モジュールは読み込み時に document へ委譲リスナーを登録する。
    vi.stubGlobal("document", {
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal("localStorage", memoryLocal());
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "offline" }, { status: 503 })),
    );
    const { mountSupplyMenu } = await import("../src/client/supply-menu");
    const host = fakeHost();
    const menu = mountSupplyMenu(
      host as unknown as HTMLElement,
      () => freshProgress("normal"),
      () => {},
      () => {},
    );
    menu.destroy();

    expect(SUPPLY_RULES.duplicateBuddyFragments).toBe(5);
    expect(host.innerHTML).toContain(
      `所持済みバディは突破素材${SUPPLY_RULES.duplicateBuddyFragments}個になります。`,
    );
    expect(host.innerHTML).toContain("所持済みバディは突破素材5個になります。");
    // 招集側の被り（1個）と取り違えない。
    expect(BUDDY_RECRUIT_RULES.duplicateFragments).toBe(1);
    expect(host.innerHTML).not.toContain("突破素材1個");
  });

  it("does not hard-code the duplicate fragment count in the supply menu source", () => {
    const source = readFileSync("src/client/supply-menu.ts", "utf8");
    expect(source).not.toMatch(/突破素材\d+個/);
    expect(source).toContain(
      "突破素材${SUPPLY_RULES.duplicateBuddyFragments}個",
    );
  });
});
