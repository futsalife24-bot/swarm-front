import { expect, test } from "@playwright/test";

test.use({ hasTouch: true, serviceWorkers: "block", viewport: { width: 879, height: 400 } });

test("兵士の4種を選べ、点検・敬礼だけ一回で待機へ戻る", async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.goto("/lobby.html", { waitUntil: "domcontentloaded" });
  const stage = page.locator("#stage");
  const select = async (index: number, motion: string) => {
    await page.locator("#pose-toggle").tap();
    await page.locator(`[data-pose="${index}"]`).tap();
    await expect(stage).toHaveAttribute("data-soldier-motion", motion);
  };
  await expect(stage).toHaveAttribute("data-soldier-motion", "Idle", { timeout: 20000 });
  await select(1, "Lobby_GearCheck");
  // A new selection cancels the older one-shot; it cannot reset rest on expiry.
  await select(3, "Lobby_Rest");
  await page.waitForTimeout(4200);
  await expect(stage).toHaveAttribute("data-soldier-motion", "Lobby_Rest");
  await select(2, "Lobby_Salute");
  await expect(stage).toHaveAttribute("data-soldier-motion", "Idle", { timeout: 12000 });
  await expect(page.locator("#pose-current")).toHaveText("待機");
  await select(1, "Lobby_GearCheck");
  await expect(stage).toHaveAttribute("data-soldier-motion", "Idle", { timeout: 14500 });
  await select(0, "Idle");
});

test("動きを減らす設定では敬礼の完成ポーズを選択できる", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.goto("/lobby.html", { waitUntil: "domcontentloaded" });
  const stage = page.locator("#stage");
  await expect(stage).toHaveAttribute("data-soldier-motion", "Idle", { timeout: 20000 });
  await page.locator("#pose-toggle").tap();
  await page.locator('[data-pose="2"]').tap();
  await page.waitForTimeout(2200);
  await expect(stage).toHaveAttribute("data-soldier-motion", "Lobby_Salute");
});
