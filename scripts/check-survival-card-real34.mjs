// 実ブラウザーで三択の表示位置、左右傾斜、文字と描画負荷を確認する。
import fs from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";

const origin = process.env.ORIGIN ?? "http://127.0.0.1:5197";
const output = process.argv[2] ?? "../shots/real34";
const shifts = (art) =>
  art
    .locator(".sc-parallax-layer")
    .evaluateAll((images) => images.map((image) => image.style.transform));
// 入力には平滑化がある。端まで傾いたときの原画上の移動量を丸め精度まで照合する。
const expectedShifts = (direction) =>
  [-6, 12, 2].map(
    (pixels) =>
      `translateX(${Number(((direction * pixels * 100) / 352).toFixed(4))}%)`,
  );
async function checkAutoMotion(cards) {
  // 指やマウスを離すと、自動傾斜へ合流する。全カードの全層を同じフレームで読む。
  const readSynced = () =>
    cards.evaluateAll((elements) =>
      elements.map((card) =>
        [...card.querySelectorAll(".sc-parallax-layer")].map(
          (layer) => layer.style.transform,
        ),
      ),
    );
  let previous;
  await expect
    .poll(async () => {
      const values = await readSynced();
      if (
        values.length !== 3 ||
        !values.every(
          (layers) =>
            layers.length === 3 &&
            layers.every((value, i) => value && value === values[0][i]),
        )
      )
        return false;
      const moved = previous && values[0].every((v, i) => v !== previous[i]);
      previous = values[0];
      return moved;
    })
    .toBe(true);
}
fs.mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    reducedMotion: "no-preference",
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/__card-real34", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><html lang="ja"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="rebuild-p1a front-game" data-screen="battle"><div id="ui"></div></body></html>',
    }),
  );
  await page.goto(`${origin}/__card-real34`);
  await page.evaluate(async () => {
    for (const css of [
      "/src/style.css",
      "/src/mobile-ui.css",
      "/src/menu-ui.css",
      "/src/menu-theme.css",
      "/src/client/rebuild.css",
      "/src/client/playtest.css",
      "/src/client/front.css",
      "/src/client/survival-card.css",
    ])
      await import(css);
    const card = await import("/src/client/front-upgrade-ui.ts");
    const parallax = await import("/src/client/survival-card-parallax.ts");
    const { createFrontRun, getFrontRunView } =
      await import("/src/shared/front-run.ts");
    const view = getFrontRunView(
      createFrontRun({
        runId: "card-real34",
        seed: 1,
        fusion: true,
        players: [{ id: "p" }],
      }),
      "p",
    );
    const ui = document.getElementById("ui");
    ui.innerHTML = `<section class="pause-card rebuild-panel rebuild-selection"><header><button id="front-choice-owned">現在の強化 6/6枠</button><h1 class="front-choice-title">強化を選べ</h1><div class="rebuild-selection-actions"><button id="rebuild-reroll">再抽選 残り2</button></div></header><div class="rebuild-cards">${["fire-rounds", "frost-rounds", "fusion-reactor"].map((id) => card.frontUpgradeCardMarkup(view, id, "/")).join("")}</div></section>`;
    parallax.installSurvivalCardParallax(ui);
  });
  await page.evaluate(() => document.fonts.ready);
  await page
    .locator(".sc-parallax-layer")
    .evaluateAll((images) =>
      Promise.all(images.map((image) => image.decode())),
    );
  const viewport = page.locator(
    '[data-card="fire-rounds"] .sc-parallax-viewport',
  );
  const geometry = await viewport.evaluate((element) => {
    // 傾いた状態の投影寸法ではなく、切り抜き窓自体の縦横比を測る。
    const style = getComputedStyle(element);
    const width = parseFloat(style.width);
    const height = parseFloat(style.height);
    return { width, height, ratio: width / height };
  });
  expect(geometry.ratio).toBeCloseTo(312 / 308, 2);
  expect(
    await viewport
      .locator(".sc-parallax-layer")
      .evaluateAll((layers) => layers.map((layer) => layer.dataset.layer)),
  ).toEqual(["bg", "mid", "fg"]);
  const pilot = page.locator('[data-card="fire-rounds"] .sc-parallax-viewport');
  await pilot.evaluate((element) => {
    element.style.border = "4px solid #ff00ff";
    element.style.background = "#ff00ff";
  });
  await page.screenshot({
    path: path.join(output, "pilot-position.png"),
    animations: "disabled",
  });
  await pilot.evaluate((element) => {
    element.style.removeProperty("border");
    element.style.removeProperty("background");
  });
  const bounds = await viewport.boundingBox();
  if (!bounds) throw Error("Parallax viewport is hidden");
  // 窓の外側もカード内。投影位置が動いても ±1 に届くよう左右に余裕を取る。
  await page.mouse.move(
    bounds.x + bounds.width + 8,
    bounds.y + bounds.height / 2,
  );
  await expect.poll(() => shifts(viewport)).toEqual(expectedShifts(1));
  const right = await shifts(viewport);
  await page.screenshot({
    path: path.join(output, "tilt-right.png"),
    animations: "disabled",
  });
  await page.mouse.move(bounds.x - 8, bounds.y + bounds.height / 2);
  await expect.poll(() => shifts(viewport)).toEqual(expectedShifts(-1));
  const left = await shifts(viewport);
  await page.screenshot({
    path: path.join(output, "tilt-left.png"),
    animations: "disabled",
  });
  await page.mouse.move(2, 380);
  await checkAutoMotion(page.locator('.sc-card[data-size="L"][data-card]'));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => shifts(viewport)).toEqual(expectedShifts(0));
  await page.screenshot({
    path: path.join(output, "center.png"),
    animations: "disabled",
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const frameTime = await page.evaluate(async () => {
    const card = document.querySelector('[data-card="fire-rounds"]');
    const viewport = card.querySelector(".sc-parallax-viewport");
    const rect = viewport.getBoundingClientRect();
    const sample = (moving) =>
      new Promise((resolve) => {
        const times = [];
        let previous = 0;
        const frame = (now) => {
          if (previous) times.push(now - previous);
          previous = now;
          if (moving) {
            const x = rect.left + (times.length % 2 ? 0.2 : rect.width - 0.2);
            card.dispatchEvent(
              new PointerEvent("pointermove", {
                bubbles: true,
                clientX: x,
                clientY: rect.top + rect.height / 2,
              }),
            );
          }
          if (times.length < 120) requestAnimationFrame(frame);
          else {
            const sorted = times.slice(5).sort((a, b) => a - b);
            resolve({
              median: sorted[Math.floor(sorted.length / 2)],
              p95: sorted[Math.floor(sorted.length * 0.95)],
            });
          }
        };
        requestAnimationFrame(frame);
      });
    return { idle: await sample(false), moving: await sample(true) };
  });
  expect(errors).toEqual([]);
  // 新規の隔離ブラウザー状態で、実ゲームの準備→三択→選択まで通す。
  const game = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  const gameErrors = [];
  game.on("pageerror", (error) => gameErrors.push(error.message));
  await game.goto(`${origin}/front.html?solo=1`, {
    waitUntil: "domcontentloaded",
    timeout: 120000,
  });
  await game.locator(".front-prep").waitFor({ timeout: 120000 });
  await game.locator("#front-launch").tap();
  const liveCards = game.locator('.sc-card[data-size="L"][data-card]');
  await expect(liveCards).toHaveCount(3, { timeout: 120000 });
  await game
    .locator(".sc-parallax-layer")
    .evaluateAll((images) =>
      Promise.all(images.map((image) => image.decode())),
    );
  await game.screenshot({
    path: path.join(output, "live-choices.png"),
    animations: "disabled",
  });
  const liveArt = liveCards.first().locator(".sc-parallax-viewport");
  const liveBounds = await liveArt.boundingBox();
  if (!liveBounds) throw Error("Live choice art is hidden");
  const liveShifts = () => shifts(liveArt);
  const liveY = liveBounds.y + liveBounds.height / 2;
  const rightX = liveBounds.x + liveBounds.width + 8;
  const leftX = liveBounds.x - 8;
  await game.emulateMedia({ reducedMotion: "no-preference" });
  await game.mouse.move(2, 380);
  await checkAutoMotion(liveCards);
  await game.mouse.move(rightX, liveY);
  await expect.poll(liveShifts).toEqual(right);
  const liveRight = await liveShifts();
  await game.screenshot({
    path: path.join(output, "live-tilt-right.png"),
    animations: "disabled",
  });
  const liveFrameTime = await game.evaluate(async () => {
    const card = document.querySelector('.sc-card[data-size="L"][data-card]');
    const rect = card
      .querySelector(".sc-parallax-viewport")
      .getBoundingClientRect();
    const sample = (moving) =>
      new Promise((resolve) => {
        const times = [];
        let previous = 0;
        const frame = (now) => {
          if (previous) times.push(now - previous);
          previous = now;
          if (moving)
            card.dispatchEvent(
              new PointerEvent("pointermove", {
                bubbles: true,
                clientX:
                  rect.left + (times.length % 2 ? 0.2 : rect.width - 0.2),
                clientY: rect.top + rect.height / 2,
              }),
            );
          if (times.length < 120) requestAnimationFrame(frame);
          else {
            const sorted = times.slice(5).sort((a, b) => a - b);
            resolve({
              median: sorted[Math.floor(sorted.length / 2)],
              p95: sorted[Math.floor(sorted.length * 0.95)],
            });
          }
        };
        requestAnimationFrame(frame);
      });
    return { idle: await sample(false), moving: await sample(true) };
  });
  const touch = await game.context().newCDPSession(game);
  const touchPoint = (x) => [{ x, y: liveY, id: 1 }];
  const touchMove = (type, points) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  await touchMove(
    "touchStart",
    touchPoint(liveBounds.x + liveBounds.width / 2),
  );
  await touchMove("touchMove", touchPoint(rightX));
  await expect.poll(liveShifts).toEqual(right);
  const touchRight = await liveShifts();
  await touchMove("touchMove", touchPoint(leftX));
  await expect.poll(liveShifts).toEqual(left);
  const touchLeft = await liveShifts();
  await touchMove("touchEnd", []);
  await expect(liveCards).toHaveCount(3);
  await checkAutoMotion(liveCards);
  await game.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(liveShifts).toEqual(expectedShifts(0));
  await game.mouse.move(leftX, liveY);
  await game.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  expect(await liveShifts()).toEqual(expectedShifts(0));
  await expect(liveCards.first()).toHaveCSS("transform", "none");
  const pickedId = await liveCards.first().getAttribute("data-card");
  const description = await liveCards.first().locator(".sc-desc").innerText();
  expect(description.length).toBeGreaterThan(0);
  await liveCards.first().tap();
  await expect(game.locator("#controls")).toBeVisible({ timeout: 120000 });
  await expect(game.locator('.sc-card[data-size="S"]')).toHaveCount(1);
  await game.screenshot({
    path: path.join(output, "live-after-choice.png"),
    animations: "disabled",
  });
  expect(gameErrors).toEqual([]);
  const result = {
    geometry,
    right,
    left,
    frameTime,
    errors,
    live: {
      pickedId,
      description,
      liveRight,
      liveFrameTime,
      touchRight,
      touchLeft,
      errors: gameErrors,
    },
  };
  fs.writeFileSync(
    path.join(output, "measure.json"),
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
