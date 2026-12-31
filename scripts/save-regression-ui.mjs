import assert from "node:assert/strict";

// 保存のテストも、端末と同じくタイトルと実際のロビーから操作する。
export async function homeReady(page) {
  await page.waitForFunction(
    () =>
      document.querySelector("#solo") &&
      document.querySelector(
        '.title-entry-start, #live-lobby[data-ready="true"]',
      ),
    undefined,
    { timeout: 180000 },
  );
}

export async function settled(page) {
  await page.waitForFunction(
    () =>
      !document.querySelector(
        ".split-shutter,.menu-route-shutter,.menu-card-transition,.title-cutin-freeze,[data-title-cutin-pending]",
      ),
  );
}

export async function openSavedGear(page) {
  await homeReady(page);
  const title = page.locator("dialog.title-entry[open] .title-entry-start");
  if (await title.isVisible()) await title.click();
  await page
    .locator('#live-lobby[data-ready="true"]')
    .waitFor({ timeout: 180000 });
  await settled(page);
  await page.frameLocator("#live-lobby").locator("#btn-sortie").click();
  const picker = page.locator("dialog.operation-picker-dialog[open]");
  await picker.waitFor();
  await settled(page);
  assert.equal(await picker.count(), 1);
  await picker.locator('[data-operation="advance"]').click();
  const later = page.locator("#pt-offer-later");
  await page.locator("#pt-start").or(later).first().waitFor();
  await settled(page);
  if (await later.isVisible()) await later.click();
  await page.locator("#pt-start").waitFor();
  await settled(page);
}
