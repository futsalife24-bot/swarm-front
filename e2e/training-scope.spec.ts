import { expect, test } from "@playwright/test";
test.use({ reducedMotion: "reduce" });

test("試し撃ちで保存前のスコープボタン2個を使える", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() =>
    localStorage.setItem(
      "swarm-front-tutorial-v1",
      JSON.stringify({
        version: 1,
        seen: ["ftue:opening", "offer", "training"],
      }),
    ),
  );
  await page.goto("/");
  await page.locator(".title-entry-start").click();
  await page.locator("#home-settings").click();
  await page.locator("#pt-layout").click();
  await page.locator("#layout-scope-count").selectOption("2");
  await page.locator("#layout-training").click();
  await page.locator("#training-start").click({ timeout: 60000 });
  await page.locator("#scope").click();
  await expect(page.locator("#scope2")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#scope2").click();
  await expect(page.locator("#scope")).toHaveAttribute("aria-pressed", "false");
  await page.locator("#training-exit").click();
  await expect(page.locator(".layout-training")).toHaveCount(0);
  await expect(page.locator('iframe[src*="training"]')).toHaveCount(0);
  await expect(page.locator("#layout-scope-count")).toHaveValue("2");
  expect(errors).toEqual([]);
});
