// Fresh title-to-ST1 run with normal browser input. The pilot is automated, not human.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { build as bundle } from "esbuild";
import { createServer } from "vite";

const baseUrl = process.argv.find((arg) => arg.startsWith("--url="))?.slice(6);
const out = baseUrl
  ? "dist-validation/first-run-st1-preview"
  : "dist-validation/first-run-st1";
mkdirSync(out, { recursive: true });
let started = Date.now();
const result = {
  head: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  startedAt: new Date(started).toISOString(),
  humanParticipants: 0,
  training: "skipped by the visible choice",
  milestonesMs: {},
  analyticsEvents: [],
  operationClicks: [],
  samples: [],
  passed: false,
};
const mark = (name) => {
  result.milestonesMs[name] = Date.now() - started;
};
const { outputFiles } = await bundle({
  entryPoints: ["tests/bot.ts"],
  bundle: true,
  format: "iife",
  globalName: "FirstRunBot",
  platform: "browser",
  write: false,
});
const server = baseUrl
  ? null
  : await createServer({
      logLevel: "error",
      server: { host: "127.0.0.1", port: 0, strictPort: true },
    });
await server?.listen();
const browser = await chromium.launch({
  channel: "chrome",
  headless: !process.argv.includes("--headed"),
  args: ["--use-angle=d3d11"],
});
const context = await browser.newContext({
  viewport: { width: 844, height: 390 },
  serviceWorkers: "block",
});
// Local checks must not count as player visits in the production analytics service.
await context.route(
  "https://project-hub.melosalife-24.workers.dev/**",
  (route) => {
    if (
      route.request().method() === "POST" &&
      route.request().url().includes("/api/analytics/collect/")
    ) {
      const kind = route.request().postDataJSON()?.kind;
      if (kind) result.analyticsEvents.push({ kind, ms: Date.now() - started });
    }
    return route.fulfill({
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "Content-Type",
      },
    });
  },
);
const page = await context.newPage();
page.setDefaultTimeout(120000);
page.setDefaultNavigationTimeout(180000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("crash", () => errors.push("Chrome page crashed"));
browser.on("disconnected", () => errors.push("Chrome disconnected"));
try {
  started = Date.now();
  result.startedAt = new Date(started).toISOString();
  await page.goto(baseUrl ?? server.resolvedUrls.local[0], {
    waitUntil: "commit",
  });
  await page.locator("#home-settings").waitFor({ timeout: 180000 });
  const titleStart = page.locator(".title-entry-start");
  if (await titleStart.isVisible()) await titleStart.click();
  assert.equal(
    await page.evaluate(() =>
      localStorage.getItem("swarm-front-shared-progress-v3"),
    ),
    null,
  );
  await page.locator(".first-download-dialog").waitFor();
  mark("downloadChoice");
  await page.screenshot({ path: `${out}/01-download-choice.png` });
  await page
    .locator('.first-download-dialog [data-first-choice="skip"]')
    .click();
  await page.locator("#pt-offer-later").click();
  mark("trainingDecision");
  await page.locator("#player-name").fill("初回導線検証");
  await page.locator("#player-name-form button[type=submit]").click();
  mark("nameSaved");
  await page.locator('#live-lobby[data-ready="true"]').waitFor({
    state: "visible",
    timeout: 180000,
  });
  mark("lobbyReady");
  await page.screenshot({ path: `${out}/02-lobby.png` });
  await page.frameLocator("#live-lobby").locator("#btn-sortie").click();
  // The visual shutter intentionally swallows clicks while it covers the menu.
  await page
    .locator(".split-shutter")
    .waitFor({ state: "detached", timeout: 15000 });
  for (let attempt = 1; attempt <= 3; attempt++) {
    await page
      .locator(
        'dialog.operation-picker-dialog[open] [data-operation="advance"]',
      )
      .click({ timeout: 15000 });
    await page.waitForTimeout(1500);
    const state = await page.evaluate(() => ({
      url: location.href,
      screen: window.__playtest?.screen ?? null,
      pickerOpen: !!document.querySelector(
        "dialog.operation-picker-dialog[open]",
      ),
      dialogs: [...document.querySelectorAll("dialog[open]")].map((d) =>
        d.textContent?.trim().slice(0, 90),
      ),
    }));
    result.operationClicks.push({
      attempt,
      ms: Date.now() - started,
      ...state,
    });
    if (!state.pickerOpen) break;
  }
  assert.equal(
    result.operationClicks.at(-1).pickerOpen,
    false,
    "Operation picker stayed open",
  );
  if (!baseUrl)
    await page.waitForFunction(
      () => window.__playtest?.screen === "gear",
      null,
      {
        timeout: 180000,
      },
    );
  await page.locator("#pt-start:visible").first().waitFor({ timeout: 10000 });
  mark("gearReady");
  await page.screenshot({ path: `${out}/03-gear.png` });
  if (baseUrl) {
    result.scope = "title-to-gear-preview";
    assert.deepEqual(errors, []);
    result.passed = true;
    console.log(
      JSON.stringify({
        passed: true,
        scope: result.scope,
        milestonesMs: result.milestonesMs,
      }),
    );
  } else {
    await page.locator("#pt-start:visible").first().click();
    result.loading = await page.evaluate(() => ({
      url: location.href,
      screen: window.__playtest?.screen ?? null,
      text: document.querySelector("#ui")?.textContent?.trim().slice(0, 180),
    }));
    await page.locator("#pt-enter:visible").first().click({ timeout: 180000 });
    mark("battleEntered");
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.evaluate(() => {
      const { pilot } = window.FirstRunBot;
      window.firstRunPilot = setInterval(() => {
        const state = window.__playtest;
        if (
          state.screen !== "battle" ||
          state.modalCount ||
          state.encounterActive
        )
          return;
        const input = pilot(state.world, "solo");
        const yaw = Math.atan2(
          Math.sin(input.yaw - state.input.yaw),
          Math.cos(input.yaw - state.input.yaw),
        );
        window.dispatchEvent(
          new PointerEvent("pointermove", {
            pointerType: "mouse",
            buttons: 2,
            movementX: yaw / 0.003,
            movementY: -(input.pitch - state.input.pitch) / 0.0025,
          }),
        );
        for (const [code, on] of [
          ["KeyW", input.mz > 0.2],
          ["KeyS", input.mz < -0.2],
          ["KeyD", input.mx > 0.2],
          ["KeyA", input.mx < -0.2],
          ["Space", input.dodge],
        ])
          window.dispatchEvent(
            new KeyboardEvent(on ? "keydown" : "keyup", { code }),
          );
        document.querySelector("#world").dispatchEvent(
          new PointerEvent(input.fire ? "pointerdown" : "pointerup", {
            bubbles: true,
            pointerType: "mouse",
            button: 0,
          }),
        );
      }, 50);
    });
    const deadline = Date.now() + 600000;
    let lastTime = -1;
    let lastAdvance = Date.now();
    let nextSample = 0;
    while (Date.now() < deadline) {
      for (const selector of ["#pt-tutorial-skip", "#pt-intro-skip"])
        if (await page.locator(selector).isVisible())
          await page.locator(selector).click();
      const state = await page.evaluate(() => {
        const s = window.__playtest;
        return {
          screen: s.screen,
          time: s.world?.time,
          wave: s.world?.wave,
          kills: s.world?.totalKills,
          hp: s.world?.players[0].hp,
          modalCount: s.modalCount,
          encounter: s.encounterActive,
        };
      });
      if (Date.now() >= nextSample) {
        result.samples.push({ ms: Date.now() - started, ...state });
        nextSample = Date.now() + 15000;
      }
      if (state.screen === "collection") {
        mark("stageClear");
        break;
      }
      assert.notEqual(
        state.screen,
        "down",
        `ST1 defeat: ${JSON.stringify(state)}`,
      );
      if (state.time !== lastTime) {
        lastTime = state.time;
        lastAdvance = Date.now();
      }
      assert(
        Date.now() - lastAdvance < 30000,
        `Combat stalled: ${JSON.stringify(state)}`,
      );
      await page.waitForTimeout(250);
    }
    assert(result.milestonesMs.stageClear, "ST1 clear was not reached");
    await page.evaluate(() => clearInterval(window.firstRunPilot));
    await page.screenshot({ path: `${out}/04-stage-clear.png` });
    await page.locator("#pt-end-collection:visible").first().click();
    if (await page.locator("#pt-confirm").isVisible())
      await page.locator("#pt-confirm").click();
    await page.locator("#pt-result-retry:visible").first().waitFor();
    mark("resultReady");
    await page.screenshot({ path: `${out}/05-result.png` });
    const reward = await page.evaluate(() => window.__playtest.save.result);
    assert.equal(reward.win, true);
    assert.equal(reward.stage, 1);
    assert.deepEqual(errors, []);
    result.reward = {
      coins: reward.coins,
      firstCoins: reward.firstCoins,
      kills: reward.kills,
    };
    result.passed = true;
    result.scope = "title-to-st1-clear-dev";
    console.log(
      JSON.stringify({
        passed: true,
        milestonesMs: result.milestonesMs,
        reward: result.reward,
      }),
    );
  }
} catch (error) {
  result.failure = String(error.stack || error);
  result.failureScreen = await page
    .evaluate(() => window.__playtest?.screen ?? null)
    .catch(() => null);
  await page.screenshot({ path: `${out}/failure.png` }).catch(() => {});
  console.error(error);
  process.exitCode = 1;
} finally {
  await page
    .evaluate(() => clearInterval(window.firstRunPilot))
    .catch(() => {});
  result.pageErrors = errors;
  result.finishedAt = new Date().toISOString();
  writeFileSync(`${out}/checks.json`, JSON.stringify(result, null, 2));
  await context.close();
  await browser.close();
  await server?.close();
}
