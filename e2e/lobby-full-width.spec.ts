import { expect, test } from "@playwright/test";

test.use({ hasTouch: true, serviceWorkers: "block" });

test("横長ではロビーと背景が左右いっぱいまで広がり、回転後も操作できる", async ({ page }) => {
  await page.setViewportSize({ width: 879, height: 400 });
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.goto("/lobby.html", { waitUntil: "domcontentloaded" });
  const stage = page.locator("#stage");
  const hero = page.locator(".hero-wrap");
  await expect(page.locator("html")).toHaveAttribute("data-lobby-ready", "true");
  const menu = page.locator("#btn-burger");
  const canvas = page.locator("#scene3d canvas");
  for (const [width, height] of [[879, 400], [844, 390], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => {
      const box = await stage.boundingBox();
      return box ? [box.x, box.y, box.width, box.height].map(Math.round) : null;
    }).toEqual([0, 0, width, height]);
    const sceneBounds = await hero.boundingBox();
    expect(sceneBounds!.width).toBeCloseTo(width, 0);
    const canvasBounds = await canvas.boundingBox();
    expect(canvasBounds!.width).toBeCloseTo(width, 0);
    await expect.poll(async () => canvas.evaluate((el: HTMLCanvasElement) =>
      Math.round(100 * el.width / el.height))).toBe(Math.round(100 * width / height));
    await menu.tap();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveAttribute("aria-expanded", "false");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  // 設計幅は回転前後とも1152なので、実際の表示幅で回転完了を待つ。
  await expect.poll(async () => (await stage.boundingBox())?.width).toBeCloseTo(390, 0);
  await expect.poll(() => stage.evaluate((el) => el.clientWidth)).toBe(1152);
  const portrait = (await stage.boundingBox())!;
  expect(portrait.width).toBeCloseTo(390, 0);
  expect(portrait.height).toBeLessThan(844);
  await page.setViewportSize({ width: 568, height: 320 });
  await expect.poll(async () => (await stage.boundingBox())?.width).toBeCloseTo(568, 0);
  await expect.poll(() => stage.evaluate((el) => el.clientWidth)).toBe(1152);
  await menu.tap();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
});
