import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * R0-2 / R0-3（UI/UX 厳格ルール）の機械的な担保。
 * - 画面専用CSSに「新しい16進色」が混入したら失敗させる（基線 tests/fixtures/css-hex-baseline.json との比較）。
 *   既存の色を減らす・同じ色を使い回すのは自由。増やす場合は、まず色トークン（--field-*）で足りないかを確認し、
 *   本当に必要な時だけ基線を更新する（UPDATE_CSS_HEX_BASELINE=1 npx vitest run tests/css-hex-baseline.test.ts）。
 * - menu-theme.css が「画面クラスの一覧(:is(.gear,.armory,…))」でテーマを当てる方式に戻っていないことを確認する。
 */
const root = process.cwd();
const baselinePath = join(root, "tests", "fixtures", "css-hex-baseline.json");

function cssFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) cssFiles(full, out);
    else if (name.endsWith(".css")) out.push(full);
  }
  return out;
}

/** 宣言ブロック内（セレクタのIDを除く）の16進色を数える。 */
export function hexColors(source: string): Record<string, number> {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const counts: Record<string, number> = {};
  for (const block of text.matchAll(/\{([^{}]*)\}/g)) {
    for (const m of block[1].matchAll(/#[0-9a-fA-F]{3,8}(?![\w-])/g)) {
      const key = m[0].toLowerCase();
      counts[key] = (counts[key] ?? 0) + 1;
    }
  }
  return counts;
}

function current(): Record<string, Record<string, number>> {
  const result: Record<string, Record<string, number>> = {};
  for (const file of cssFiles(join(root, "src")).sort()) {
    const counts = hexColors(readFileSync(file, "utf8"));
    if (Object.keys(counts).length) result[relative(root, file).replaceAll("\\", "/")] = counts;
  }
  return result;
}

describe("UI/UX R0-3: 画面専用CSSの16進色", () => {
  it("基線より増えていない（新しい16進色の混入なし）", () => {
    const now = current();
    if (process.env.UPDATE_CSS_HEX_BASELINE === "1") {
      writeFileSync(baselinePath, JSON.stringify(now, null, 1) + "\n");
    }
    expect(existsSync(baselinePath)).toBe(true);
    const baseline = JSON.parse(readFileSync(baselinePath, "utf8")) as Record<string, Record<string, number>>;
    const added: string[] = [];
    for (const [file, counts] of Object.entries(now)) {
      for (const [hex, n] of Object.entries(counts)) {
        const allowed = baseline[file]?.[hex] ?? 0;
        if (n > allowed) added.push(`${file}: ${hex} が ${allowed} → ${n} 件（色トークン --field-* を使うこと）`);
      }
    }
    expect(added).toEqual([]);
  });
});

describe("UI/UX R0-2: テーマは共通クラスで当てる", () => {
  it("menu-theme.css に画面クラスの :is(…) 一覧がない", () => {
    const css = readFileSync(join(root, "src", "menu-theme.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const lists = [...css.matchAll(/:is\(([^)]*)\)/g)]
      .map((m) => m[1])
      .filter((list) => /\.(gear|armory|lobby|result|room-entry|bestiary|menu-dialog|weapon-help-dialog|weapon-row|armory-row|workshop|front-base|shop)\b/.test(list));
    expect(lists).toEqual([]);
  });
});
