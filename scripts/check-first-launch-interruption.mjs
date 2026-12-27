// Verify that a failed first download does not consume the one-time choice.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const out = "dist-validation/first-launch-interruption";
const baseUrl = process.argv.find((arg) => arg.startsWith("--url="))?.slice(6);
mkdirSync(out, { recursive: true });
const assetBody = "first-play-fixture";
const manifest = {
  version: 1,
  revision: "a".repeat(64),
  packs: [
    { id: "app", label: "ゲーム本体", description: "検証用", assets: [] },
    {
      id: "common",
      label: "共通データ",
      description: "検証用",
      assets: [
        {
          url: "assets/first-play-fixture.wav",
          bytes: Buffer.byteLength(assetBody),
          sha256: createHash("sha256").update(assetBody).digest("hex"),
        },
      ],
    },
  ],
};
const result = { startedAt: new Date().toISOString(), passed: false };
const server = baseUrl
  ? null
  : await createServer({
      logLevel: "error",
      server: { host: "127.0.0.1", port: 0, strictPort: true },
    });
await server?.listen();
const browser = await chromium.launch({ channel: "chrome" });
const context = await browser.newContext({
  viewport: { width: 844, height: 390 },
  serviceWorkers: "block",
});
await context.route(
  "https://project-hub.melosalife-24.workers.dev/**",
  (route) =>
    route.fulfill({
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "Content-Type",
      },
    }),
);
await context.route("**/asset-download-manifest.json", (route) =>
  route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(manifest),
  }),
);
await context.route(/\/assets\/first-play-fixture\.wav(?:\?.*)?$/, (route) =>
  route.abort("failed"),
);
const page = await context.newPage();
let manifestContext;
page.setDefaultNavigationTimeout(180000);
const choice = page.locator(".first-download-dialog");
const enterTitle = async () => {
  await page.locator("#home-settings").waitFor({ timeout: 180000 });
  const start = page.locator(".title-entry-start");
  if (await start.isVisible()) await start.click();
};
const seen = () =>
  page.evaluate(() => {
    const raw = localStorage.getItem("swarm-front-tutorial-v1");
    return !!raw && JSON.parse(raw).seen.includes("ftue:download-choice");
  });
// 保存の応答を止めたままにして、保存中の操作を確かめる。
const openSavingContext = async () => {
  const saving = await browser.newContext({
    viewport: { width: 844, height: 390 },
    serviceWorkers: "block",
  });
  await saving.route(
    "https://project-hub.melosalife-24.workers.dev/**",
    (route) =>
      route.fulfill({
        status: 204,
        headers: { "access-control-allow-origin": "*" },
      }),
  );
  await saving.route("**/asset-download-manifest.json", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(manifest),
    }),
  );
  await saving.route(
    /\/assets\/first-play-fixture\.wav(?:\?.*)?$/,
    () => undefined,
  );
  return saving;
};
const startSaving = async (target) => {
  const requested = target.waitForRequest(/first-play-fixture\.wav/);
  await target
    .locator('.first-download-dialog [data-first-choice="recommended"]:enabled')
    .first()
    .click();
  await requested;
};
// Chrome は Esc の1回目だけ cancel を止められ、続けて押すと必ず閉じる。
// evaluate は利用者操作つきで実行され、2回目も止められる状態へ戻すため、
// 2回の間には挟まない。
const forceClose = async (target) => {
  await target.keyboard.press("Escape");
  await target.waitForTimeout(300);
  await target.keyboard.press("Escape");
  await target.waitForTimeout(300);
  assert.equal(
    await target.evaluate(
      () => !!document.querySelector(".first-download-dialog[open]"),
    ),
    false,
    "repeated Escape must close the dialog",
  );
};
const choiceSeen = (target) =>
  target.evaluate(() =>
    (localStorage.getItem("swarm-front-tutorial-v1") ?? "").includes(
      "ftue:download-choice",
    ),
  );
/** 実画面: 保存中に強制的に閉じても、基礎訓練の案内まで進む。 */
const checkForcedClose = async () => {
  const saving = await openSavingContext();
  try {
    const target = await saving.newPage();
    await target.goto(baseUrl ?? server.resolvedUrls.local[0], {
      waitUntil: "commit",
      timeout: 180000,
    });
    await target.locator("#home-settings").waitFor({ timeout: 180000 });
    const start = target.locator(".title-entry-start");
    if (await start.isVisible()) await start.click();
    await startSaving(target);
    await forceClose(target);
    const offer = target.locator("dialog[open] #pt-offer-later");
    await offer
      .first()
      .waitFor({ timeout: 20000 })
      .catch(() => undefined);
    await target.waitForTimeout(1500);
    await target.screenshot({ path: `${out}/05-forced-close.png` });
    const offers = await target.evaluate(
      () => document.querySelectorAll("dialog[open] #pt-offer-later").length,
    );
    assert.equal(offers, 1, "forced close must continue to the training offer");
    const seenAfter = await choiceSeen(target);
    assert.equal(seenAfter, false, "forced close is not an explicit choice");
    return { offers, seen: seenAfter };
  } finally {
    await saving.close();
  }
};
/** 部品単体: 完了処理はどの閉じ方でも1回だけ。開発サーバーでのみ実行する。 */
const checkOnDoneCounts = async () => {
  const run = async (action) => {
    const saving = await openSavingContext();
    try {
      const target = await saving.newPage();
      await target.route("**/first-launch-harness.html", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<!doctype html><body><script type="module">
            import { openFirstLaunchDownload } from "/src/client/first-launch-download.ts";
            window.doneCount = 0;
            openFirstLaunchDownload(() => window.doneCount++);
          </script></body>`,
        }),
      );
      await target.goto(
        new URL("first-launch-harness.html", server.resolvedUrls.local[0]).href,
        { timeout: 180000 },
      );
      await startSaving(target);
      if (action === "forcedClose") await forceClose(target);
      else await target.locator("[data-first-proceed]").click();
      await target.waitForTimeout(500);
      return {
        onDone: await target.evaluate(() => window.doneCount),
        seen: await choiceSeen(target),
      };
    } finally {
      await saving.close();
    }
  };
  const [forcedClose, proceed] = await Promise.all([
    run("forcedClose"),
    run("proceed"),
  ]);
  const counts = { forcedClose, proceed };
  assert.deepEqual(counts, {
    forcedClose: { onDone: 1, seen: false },
    proceed: { onDone: 1, seen: true },
  });
  return counts;
};
try {
  const start = Date.now();
  await page.goto(baseUrl ?? server.resolvedUrls.local[0], {
    waitUntil: "commit",
  });
  await enterTitle();
  await choice.waitFor({ timeout: 90000 });
  result.firstChoiceMs = Date.now() - start;
  assert.equal(await seen(), false);
  await choice.locator('[data-first-choice="recommended"]').click();
  await choice
    .locator(".first-download-status")
    .getByText(/通信できません/)
    .waitFor();
  result.failureActionsVisible = await page.evaluate(() => {
    const dialog = document.querySelector(".first-download-dialog");
    const message = dialog.querySelector(".first-download-status");
    const retry = dialog.querySelector("[data-first-retry]");
    const frame = dialog.getBoundingClientRect();
    const notice = message.getBoundingClientRect();
    const button = retry.getBoundingClientRect();
    const guide = dialog.querySelector(".reading-guide");
    const limit =
      guide && !guide.hidden ? guide.getBoundingClientRect().top : frame.bottom;
    return (
      notice.top >= frame.top &&
      notice.bottom <= limit &&
      button.bottom <= limit
    );
  });
  assert(
    result.failureActionsVisible,
    "failure and retry must be visible without scrolling",
  );
  await page.screenshot({ path: `${out}/01-failed-download.png` });
  assert.equal(
    await seen(),
    false,
    "failed download must not consume the choice",
  );
  const retryStart = Date.now();
  await page.reload({ waitUntil: "commit" });
  await enterTitle();
  await choice.waitFor({ timeout: 90000 });
  await page.screenshot({ path: `${out}/02-choice-after-reload.png` });
  result.repeatChoiceMs = Date.now() - retryStart;
  assert.equal(await seen(), false);
  await choice.locator('[data-first-choice="skip"]').click();
  await page.waitForTimeout(1200);
  result.dialogsAfterSkip = await page.evaluate(
    () =>
      [...document.querySelectorAll(".first-download-dialog")].filter(
        (d) => d.open,
      ).length,
  );
  assert.equal(await seen(), true, "explicit skip must consume the choice");
  assert.equal(
    result.dialogsAfterSkip,
    0,
    "no download dialog may remain open after skip",
  );
  manifestContext = await browser.newContext({
    viewport: { width: 844, height: 390 },
    serviceWorkers: "block",
  });
  await manifestContext.route(
    "https://project-hub.melosalife-24.workers.dev/**",
    (route) =>
      route.fulfill({
        status: 204,
        headers: { "access-control-allow-origin": "*" },
      }),
  );
  await manifestContext.route("**/asset-download-manifest.json", (route) =>
    route.abort("failed"),
  );
  const manifestPage = await manifestContext.newPage();
  await manifestPage.goto(baseUrl ?? server.resolvedUrls.local[0], {
    waitUntil: "commit",
  });
  await manifestPage.locator("#home-settings").waitFor({ timeout: 180000 });
  const manifestStart = manifestPage.locator(".title-entry-start");
  if (await manifestStart.isVisible()) await manifestStart.click();
  await manifestPage
    .locator(".first-download-dialog [data-first-retry]")
    .waitFor({ state: "visible", timeout: 90000 });
  result.manifestFailureActionsVisible = await manifestPage.evaluate(() => {
    const dialog = document.querySelector(".first-download-dialog");
    const message = dialog.querySelector(".first-download-status");
    const retry = dialog.querySelector("[data-first-retry]");
    const proceed = dialog.querySelector("[data-first-proceed]");
    const frame = dialog.getBoundingClientRect();
    const guide = dialog.querySelector(".reading-guide");
    const limit =
      guide && !guide.hidden ? guide.getBoundingClientRect().top : frame.bottom;
    return (
      message.getBoundingClientRect().top >= frame.top &&
      message.getBoundingClientRect().bottom <= limit &&
      retry.getBoundingClientRect().bottom <= limit &&
      proceed.getBoundingClientRect().bottom <= limit
    );
  });
  result.manifestLayout = await manifestPage.evaluate(() => {
    const dialog = document.querySelector(".first-download-dialog");
    const body = dialog.querySelector(".menu-dialog-body");
    const rect = (selector) => {
      const box = dialog.querySelector(selector).getBoundingClientRect();
      return { top: box.top, bottom: box.bottom };
    };
    return {
      scrollTop: body.scrollTop,
      scrollHeight: body.scrollHeight,
      clientHeight: body.clientHeight,
      message: rect(".first-download-status"),
      retry: rect("[data-first-retry]"),
      proceed: rect("[data-first-proceed]"),
      guide: rect(".reading-guide"),
    };
  });
  await manifestPage.screenshot({ path: `${out}/03-manifest-failure.png` });
  assert(result.manifestFailureActionsVisible);
  result.manifestFailureSeen = await manifestPage.evaluate(() => {
    const raw = localStorage.getItem("swarm-front-tutorial-v1");
    return !!raw && JSON.parse(raw).seen.includes("ftue:download-choice");
  });
  assert.equal(result.manifestFailureSeen, false);
  await manifestContext.unroute("**/asset-download-manifest.json");
  await manifestContext.route("**/asset-download-manifest.json", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(manifest),
    }),
  );
  await manifestContext.route(
    /\/assets\/first-play-fixture\.wav(?:\?.*)?$/,
    (route) =>
      route.fulfill({ status: 200, contentType: "audio/wav", body: assetBody }),
  );
  await manifestPage
    .locator(".first-download-dialog [data-first-retry]")
    .click();
  await manifestPage
    .locator('.first-download-dialog [data-first-choice="recommended"]')
    .click();
  await manifestPage.waitForFunction(() => {
    const raw = localStorage.getItem("swarm-front-tutorial-v1");
    return !!raw && JSON.parse(raw).seen.includes("ftue:download-choice");
  });
  await manifestPage.waitForTimeout(1200);
  result.manifestRetryCompleted = true;
  // Playwright locators also see the shutter's six inert Shadow DOM copies.
  result.dialogsAfterSuccessfulDownload = await manifestPage.evaluate(
    () =>
      [...document.querySelectorAll(".first-download-dialog")].filter(
        (dialog) => dialog.open,
      ).length,
  );
  result.openDialogsAfterSuccess = await manifestPage.evaluate(() =>
    [...document.querySelectorAll("dialog[open]")].map((dialog) =>
      dialog.textContent?.trim().slice(0, 100),
    ),
  );
  await manifestPage.screenshot({ path: `${out}/04-after-success.png` });
  assert.equal(result.dialogsAfterSuccessfulDownload, 0);
  [result.forcedClose, result.onDoneCounts] = await Promise.all([
    checkForcedClose(),
    server ? checkOnDoneCounts() : undefined,
  ]);
  result.passed = true;
  console.log(JSON.stringify(result));
} catch (error) {
  result.failure = String(error.stack || error);
  console.error(error);
  process.exitCode = 1;
} finally {
  result.finishedAt = new Date().toISOString();
  writeFileSync(`${out}/checks.json`, JSON.stringify(result, null, 2));
  await manifestContext?.close();
  await context.close();
  await browser.close();
  await server?.close();
}
