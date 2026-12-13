import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 844, height: 390 }, hasTouch: true });

test("初回の訓練をスキップしても登録し、ロビーで改名・モーション・出撃を選べる", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("/");
  const title = page.locator(".title-entry-start");
  await title.tap();
  await page.locator('[data-first-choice="skip"]').tap();
  await page.locator("#pt-offer-later").tap();
  const form = page.locator(
    "xpath=//dialog[@open]//form[@id='player-name-form']",
  );
  await expect(form).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(form).toBeVisible();
  await form.locator("input").fill("　");
  await form.locator("button").tap();
  await expect(form).toBeVisible();
  await form.locator("input").fill("テスト");
  await form.locator("button").tap();
  const lobby = page.frameLocator("#live-lobby");
  await expect(lobby.locator("#player-name")).toHaveText("テスト");
  await expect(lobby.locator(".no-sub b")).toHaveText(/^\d+ WAVES$/);
  await expect(lobby.locator("#sortie-label")).toHaveText("出撃");
  await expect(lobby.locator("#lobby [data-open=scr-workshop]")).toBeDisabled();
  const settled = () =>
    expect(
      page.locator(".split-shutter,.menu-route-shutter,.title-cutin"),
    ).toHaveCount(0);
  await settled();
  await lobby.locator("#player-card").tap();
  await page.getByRole("button", { name: "名前を変更" }).tap();
  await form.locator("input").fill("二人目");
  await settled();
  await form.locator("button").tap();
  await expect(form).toHaveCount(0);
  await expect(lobby.locator("#player-name")).toHaveText("二人目");
  await page.reload();
  await title.tap();
  await expect(lobby.locator("#player-name")).toHaveText("二人目");
  await lobby.locator("#pose-toggle").tap();
  await lobby.locator('[data-pose="2"]').tap();
  await expect(lobby.locator("#pose-current")).toHaveText("敬礼");
  await lobby.locator("#btn-sortie").tap();
  await expect(
    page.getByText("ソロの作戦を選ぶ", { exact: true }).first(),
  ).toBeVisible();
});
