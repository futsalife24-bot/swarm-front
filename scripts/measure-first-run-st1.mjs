// Fresh title-to-ST1 run with normal browser input. The pilot is automated, not human.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { build as bundle } from "esbuild";
import { createServer } from "vite";

const baseUrl = process.argv.find((arg) => arg.startsWith("--url="))?.slice(6);
const loop = process.argv.includes("--guide-loop");
const guided = loop || process.argv.includes("--guided");
if (loop && baseUrl)
  throw new Error("一周の操作試験にはローカルの開発ビルドを使用してください。");
const out = loop
  ? "dist-validation/guide-loop-" + Date.now()
  : baseUrl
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
if (loop) {
  const local = new URL(server.resolvedUrls.local[0]).origin;
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === local
      ? route.continue()
      : route.abort(),
  );
}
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
  await page
    .locator('.menu-guide[data-step="lobby-sortie"] .mg-panel')
    .waitFor();
  await page.screenshot({ path: `${out}/02-lobby.png` });
  if (guided) {
    await page.frameLocator("#live-lobby").locator(".next-op").click();
    await page.locator('.menu-guide[data-step="gear"] .mg-panel').waitFor();
    result.guided = true;
  } else {
    await page.locator(".mg-skip").click();
    await page.frameLocator("#live-lobby").locator("#btn-sortie").click();
  }
  // The visual shutter intentionally swallows clicks while it covers the menu.
  await page
    .locator(".split-shutter")
    .waitFor({ state: "detached", timeout: 15000 });
  for (let attempt = 1; !guided && attempt <= 3; attempt++) {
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
    guided
      ? await page.locator("dialog.operation-picker-dialog[open]").isVisible()
      : result.operationClicks.at(-1).pickerOpen,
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
    const action = async (step, target) => {
      await page
        .locator(`.menu-guide[data-step="${step}"] .mg-panel`)
        .waitFor();
      assert.equal(
        await page.locator(".split-shutter,.menu-card-transition").count(),
        0,
      );
      await page.screenshot({ path: `${out}/guide-${step}.png` });
      await target.click();
    };
    for (let stage = 1; stage <= (loop ? 3 : 1); stage++) {
      const label = (name) => (stage === 1 ? name : `st${stage}-${name}`);
      if (loop)
        await page
          .locator('.menu-guide[data-step="gear"] .mg-panel')
          .waitFor({ timeout: 15000 });
      assert.equal(await page.locator("#pt-stage").inputValue(), String(stage));
      await page.locator("#pt-start:visible").first().click();
      result.loading = await page.evaluate(() => ({
        url: location.href,
        screen: window.__playtest?.screen ?? null,
        text: document.querySelector("#ui")?.textContent?.trim().slice(0, 180),
      }));
      await page
        .locator("#pt-enter:visible")
        .first()
        .click({ timeout: 180000 });
      mark(label("battleEntered"));
      if (stage === 1)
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
          result.samples.push({ stage, ms: Date.now() - started, ...state });
          nextSample = Date.now() + 15000;
        }
        if (state.screen === "collection") {
          mark(label("stageClear"));
          break;
        }
        assert.notEqual(
          state.screen,
          "down",
          `ST${stage} defeat: ${JSON.stringify(state)}`,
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
      assert(
        result.milestonesMs[label("stageClear")],
        `ST${stage} clear was not reached`,
      );
      await page.evaluate(() => clearInterval(window.firstRunPilot));
      await page.screenshot({ path: `${out}/${label("04-stage-clear.png")}` });
      await page.locator("#pt-end-collection:visible").first().click();
      if (await page.locator("#pt-confirm").isVisible())
        await page.locator("#pt-confirm").click();
      await page.locator("#pt-result-retry:visible").first().waitFor();
      if (guided && stage === 1)
        await page
          .locator('.menu-guide[data-step="result-buddy"] .mg-panel')
          .waitFor();
      mark(label("resultReady"));
      await page.screenshot({ path: `${out}/${label("05-result.png")}` });
      const reward = await page.evaluate(() => window.__playtest.save.result);
      assert.equal(reward.win, true);
      assert.equal(reward.stage, stage);
      assert.deepEqual(errors, []);
      result[label("reward")] = {
        coins: reward.coins,
        firstCoins: reward.firstCoins,
        kills: reward.kills,
      };
      if (!loop) break;
      console.log("ST" + stage + " クリア");
      const primary = page.locator("#pt-result-retry");
      if (stage === 1) {
        await action("result-buddy", primary);
        await action("buddy-pick", page.locator(".bd-starter-card").first());
        await action(
          "buddy-confirm",
          page.locator("[data-bd=starter-confirm]"),
        );
        await action("gear-supply", page.locator("#pt-loop-option"));
        await action("supply", page.locator("[data-supply-continue]"));
      } else if (stage === 2) {
        await action("result-next", primary);
        await action("gear-growth", page.locator(".mg-alt"));
      } else {
        if (await page.locator("#pt-result-loop-later").count()) {
          await action("result-workshop", page.locator(".mg-alt"));
          await action("result-later", page.locator("#pt-result-loop-later"));
        } else await action("result-next", primary);
        await action("return-lobby", page.locator("#ui [data-menu-back]"));
        const card = page.frameLocator("#live-lobby").locator(".next-op");
        await page.locator(".mg-panel").waitFor();
        if (await page.locator('[data-step="lobby-workshop"]').count()) {
          await action("lobby-workshop", card);
          await page.locator("#pt-loop-later").click();
        }
        await action("lobby-survival", card);
        await page.locator("#pt-loop-later").click();
        await action("lobby-complete", card);
        await page.locator(".menu-guide-finish").waitFor();
        await page.screenshot({ path: out + "/guide-finished.png" });
        assert.equal(await page.locator("#pt-stage").inputValue(), "4");
        mark("guideFinished");
      }
    }
    assert.deepEqual(errors, []);
    result.passed = true;
    result.scope = loop ? "title-to-st4-gear-dev" : "title-to-st1-clear-dev";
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
