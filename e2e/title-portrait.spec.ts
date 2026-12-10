import { expect, test } from "@playwright/test";

test.use({
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 844 },
});

for (const route of ["/", "/front.html"]) {
  test(`縦持ちで ${route} を開くとタップ前に本物のタイトルが出る`, async ({
    page,
  }) => {
    const entry = page.getByRole("dialog", { name: "SWARM FRONT タイトル" });
    const start = entry.getByRole("button", { name: "SWARM FRONT はじめる" });
    const gate = page.locator("#portrait");

    await page.goto(route);
    await page.locator("#boot-screen").waitFor({ state: "detached" });
    await expect(start).toBeVisible();
    await expect(entry.getByText("TAP START")).toBeVisible();
    await expect(gate).toBeHidden();
    await expect(start).toHaveCSS("rotate", "90deg");

    // Reopening the same icon must not depend on a previous tap or a fresh save.
    await page.reload();
    await page.locator("#boot-screen").waitFor({ state: "detached" });
    await expect(start).toBeVisible();
    await expect(gate).toBeHidden();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(start).toHaveCSS("rotate", "none");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(start).toHaveCSS("rotate", "90deg");
    await expect(gate).toBeHidden();
    await start.tap();
    await expect(entry).toHaveCount(0);
  });
}

test("縦持ちの直接リンクはタイトルを挟まず従来の案内を使う", async ({
  page,
}) => {
  await page.goto("/front.html?base=1");
  await expect(page.locator("#portrait")).toBeVisible();
  await expect(page.locator(".title-entry")).toHaveCount(0);
});
