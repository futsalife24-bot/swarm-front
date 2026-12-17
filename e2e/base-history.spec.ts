import { expect, test } from "@playwright/test";

test.use({
  viewport: { width: 1280, height: 582 },
  hasTouch: true,
  isMobile: true,
  serviceWorkers: "block",
});

test("基地と生存カードの往復で端末の履歴を増やさず、ロビー再試行後も旧画面を出さない", async ({
  page,
}) => {
  test.setTimeout(150000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/manifest.webmanifest");
  await page.goto("/");
  const title = page.locator(".title-entry-start");
  await title.tap();
  await page.locator('[data-first-choice="skip"]').tap();
  await page.locator("#pt-offer-later").tap();
  const form = page.locator("dialog[open] #player-name-form");
  await form.locator("input").fill("確認");
  await form.locator("button").tap();
  const lobby = page.frameLocator("#live-lobby");
  const base = lobby.locator('#lobby [data-open="scr-formation"]');
  await expect(base).toBeVisible();
  await page.evaluate(() => {
    const key = "swarm-front-tutorial-v1";
    const flags = JSON.parse(localStorage.getItem(key)!);
    flags.seen.push("ftue:unlock:all");
    localStorage.setItem(key, JSON.stringify(flags));
  });
  await page.reload();
  await title.tap();
  await expect(base).toBeVisible();
  const length = await page.evaluate(() => history.length);
  await base.tap();
  await page.locator("#pt-base-survival").tap();
  await expect(page.locator(".front-base")).toBeVisible();
  await expect(page.locator(".home-command")).toHaveCount(0);
  await page.locator("[data-menu-back]:visible").tap();
  await expect(page.locator(".pt-base-menu")).toBeVisible();
  expect(await page.evaluate(() => history.length)).toBe(length);
  await page.route(
    "**/lobby.html",
    (route) =>
      route.fulfill({ contentType: "text/html", body: "<html></html>" }),
    { times: 1 },
  );
  await page.locator("[data-menu-back]:visible").tap();
  const retry = page.getByRole("button", { name: /ロビー.*再試行/ });
  await expect(retry).toBeVisible();
  await expect(page.locator(".home-command:visible")).toHaveCount(0);
  await retry.tap();
  await expect(base).toBeVisible();
  await expect(lobby.locator(".char-window")).toHaveCSS(
    "-webkit-tap-highlight-color",
    "rgba(0, 0, 0, 0)",
  );
  await expect(lobby.locator("#scene3d canvas").first()).toHaveCSS(
    "-webkit-tap-highlight-color",
    "rgba(0, 0, 0, 0)",
  );
  const box = await lobby.locator("#stage").boundingBox();
  expect(box!.y).toBeCloseTo(0, 0);
  expect(box!.height).toBeCloseTo(582, 0);
  await page.touchscreen.tap(640, 250);
  await expect(base).toBeVisible();
  await base.tap();
  await expect(page.locator(".pt-base-menu")).toBeVisible();
  let confirmed = false;
  page.once("dialog", async (dialog) => {
    confirmed = dialog.type() === "beforeunload";
    await dialog.accept();
  });
  await page.goBack();
  expect(confirmed).toBe(true);
  await expect(page).toHaveURL(/manifest\.webmanifest$/);
  await page.goto("/");
  await expect(title).toBeVisible();
  expect((await title.boundingBox())!.y).toBeCloseTo(0, 0);
  await title.tap();
  await expect(base).toBeVisible();
  expect((await lobby.locator("#stage").boundingBox())!.y).toBeCloseTo(0, 0);
  await expect(lobby.locator("#player-name")).toHaveText("確認");
});
