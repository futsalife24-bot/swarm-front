import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 844, height: 390 }, hasTouch: true });

// 親が名前・残高を反映し、非表示の iframe を操作可能にした時点から内容を検証する。
async function waitForLobbyReady(page: Page) {
  await expect(page.locator('#live-lobby[data-ready="true"]')).toBeVisible({
    timeout: 20000,
  });
}

test("初回の訓練をスキップしても登録し、ロビーで改名・出撃ができる", async ({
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
  await waitForLobbyReady(page);
  const lobby = page.frameLocator("#live-lobby");
  await expect(lobby.locator("#player-name")).toHaveText("テスト");
  await expect(lobby.locator(".no-sub b")).toHaveText(/^\d+ WAVES$/);
  await expect(lobby.locator("#sortie-label")).toHaveText("出撃");
  const bounds = await lobby.locator("#stage").boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeCloseTo(0, 0);
  expect(bounds!.width).toBeCloseTo(844, 0);

  await expect(lobby.locator("#lobby [data-open=scr-workshop]")).toBeDisabled();
  const settled = () =>
    expect(
      page.locator(".split-shutter,.menu-route-shutter,.title-cutin"),
    ).toHaveCount(0);
  await settled();
  const profile = lobby.locator("#player-card");
  await profile.press("Enter");
  await expect(page.locator("dialog[open] h2")).toHaveText("プロフィール");
  await page.keyboard.press("Escape");
  await expect(profile).toBeFocused();
  await profile.tap();
  await page.getByRole("button", { name: "名前を変更" }).tap();
  await form.locator("input").fill("二人目");
  await settled();
  await form.locator("button").tap();
  await expect(form).toHaveCount(0);
  await expect(lobby.locator("#player-name")).toHaveText("二人目");
  await page.reload();
  await title.tap();
  await waitForLobbyReady(page);
  await expect(lobby.locator("#player-name")).toHaveText("二人目");
  await expect(lobby.locator("#pose-toggle, #pose-options, [data-pose]")).toHaveCount(0);
  await expect(lobby.locator("#stage")).toHaveAttribute("data-soldier", "m1", { timeout: 20000 });
  await lobby.locator("#btn-sortie").tap();
  await expect(
    page.getByText("ソロの作戦を選ぶ", { exact: true }).first(),
  ).toBeVisible();
});

test("ホームの常設メニューは初回から支給品を開け、解放済みの入口も残す", async ({
  page,
}) => {
  await page.goto("/");
  const start = page.locator(".title-entry-start");
  await start.tap();
  await page.locator('[data-first-choice="skip"]').tap();
  await page.locator("#pt-offer-later").tap();
  const form = page.locator("dialog[open] #player-name-form");
  await form.locator("input").fill("受付確認");
  await form.locator("button").tap();
  await waitForLobbyReady(page);
  const lobby = page.frameLocator("#live-lobby");
  const menu = lobby.getByRole("button", { name: "メニュー", exact: true });
  const defense = lobby.getByRole("button", { name: /日替わり防衛/ });
  const care = lobby.getByRole("button", { name: /お世話/ });
  const coins = lobby.locator('[data-cur="coins"]');
  await expect(coins).toHaveText(/^\d[\d,]*$/);
  const initial = Number((await coins.innerText()).replaceAll(",", ""));
  await menu.tap();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await expect(lobby.locator("#return-title")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(menu).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(menu).toBeFocused();
  await menu.tap();
  await expect(defense).toBeHidden();
  await expect(care).toBeHidden();
  await lobby.getByRole("button", { name: /支給ボックス/ }).tap();
  await expect(page.locator("dialog[open] .sb-list")).toBeVisible();
  await expect(page.locator(".title-cutin")).toHaveCount(0);
  const bonus = page.locator('dialog[open] [data-source="login"]');
  const amount = parseInt(await bonus.locator(".sb-reward").innerText(), 10);
  expect(amount).toBeGreaterThan(0);
  await bonus.getByRole("button", { name: "受け取る" }).tap();
  await expect(bonus).toHaveCount(0);
  await page.locator("[data-menu-back]:visible").tap();
  await expect(page.locator("dialog[open] .sb-list")).toHaveCount(0);
  await expect(coins).toHaveText((initial + amount).toLocaleString("ja-JP"));
  await page.evaluate(() => {
    const key = "swarm-front-tutorial-v1";
    const flags = JSON.parse(localStorage.getItem(key)!);
    flags.seen.push("ftue:unlock:3");
    localStorage.setItem(key, JSON.stringify(flags));
  });
  await page.setViewportSize({ width: 568, height: 320 });
  await page.reload();
  await start.tap();
  await waitForLobbyReady(page);
  await expect(coins).toHaveText((initial + amount).toLocaleString("ja-JP"));
  const stage = lobby.locator("#stage");
  await expect(stage).toHaveAttribute("data-soldier", "m1", { timeout: 20000 });
  await menu.tap();
  await expect(defense).toBeEnabled();
  await expect(care).toBeEnabled();
  const panel = lobby.locator("#menu-overlay");
  await expect(panel).toBeVisible();
  await expect(lobby.locator('[data-theme="night"]')).toBeInViewport({
    ratio: 1,
  });
  const back = await lobby.locator("#return-title").boundingBox();
  const toggle = await menu.boundingBox();
  expect(back!.x + back!.width).toBeLessThanOrEqual(toggle!.x);
  await defense.tap();
  await expect(
    page.getByText(/日替わり防衛にはクラウド保存が必要/),
  ).toBeVisible();
  await expect(page.locator(".title-cutin")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await menu.tap();
  await care.tap();
  // カットインの影に残る旧画面を除き、描画先のページを確認する。
  await expect(page.locator("xpath=/html/body")).toHaveAttribute(
    "data-screen",
    "buddy",
  );
  await expect(page.locator(".title-cutin, #live-lobby")).toHaveCount(0);
  await page.locator("[data-menu-back]:visible").tap();
  await expect(page.locator(".pt-base-menu")).toBeVisible();
  // 基地から戻る際にロビーの応答を保留し、読み込み中の画面を確認する。
  let resume!: () => void;
  const paused = new Promise<void>((resolve) => (resume = resolve));
  await page.route("**/lobby.html", async (route) => {
    await paused;
    await route.continue();
  }, { times: 1 });
  const loading = page.waitForRequest("**/lobby.html");
  await page.locator("[data-menu-back]:visible").tap();
  await loading;
  await expect(page.locator(".home-command")).toBeAttached();
  const legacy = page.locator(".title:visible,.home-command:visible,.home-footer:visible");
  expect(await legacy.count()).toBe(0);
  const models: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith(".glb.bin")) models.push(path);
  });
  resume();
  await waitForLobbyReady(page);
  await expect(menu).toBeVisible();
  await expect(stage).toHaveAttribute("data-soldier", "m1", { timeout: 20000 });
  await expect(stage).toHaveAttribute("data-soldier-motion", /^Lobby_/);
  expect(models).toEqual(["/assets/lobby/m1-v20b.glb.bin"]);
  await expect(lobby.locator("#pose-toggle, #pose-options, [data-pose]")).toHaveCount(0);
});

test("防衛の照会中はプロフィールとタイトルが割り込まず、閉じると操作が戻る", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const title = page.locator(".title-entry-start");
  await title.tap();
  await page.locator('[data-first-choice="skip"]').tap();
  await page.locator("#pt-offer-later").tap();
  const form = page.locator("dialog[open] #player-name-form");
  await form.locator("input").fill("防衛確認");
  await form.locator("button").tap();
  await waitForLobbyReady(page);
  const lobby = page.frameLocator("#live-lobby");
  const name = lobby.locator("#player-name");
  await expect(name).toHaveText("防衛確認");
  await page.evaluate(() => {
    const key = "swarm-front-tutorial-v1";
    const flags = JSON.parse(localStorage.getItem(key)!);
    flags.seen.push("ftue:unlock:3");
    localStorage.setItem(key, JSON.stringify(flags));
  });
  await page.reload();
  await title.tap();
  await waitForLobbyReady(page);
  await expect(name).toHaveText("防衛確認");

  // このブラウザ内でのみ有効なテスト用の保存状態。実際のクラウドへは接続しない。
  let release!: () => void;
  const wait = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/cloud/**", async (route) => {
    if (route.request().method() !== "GET") return route.abort();
    await wait;
    await route.fulfill({
      json: { save, version: 1, day: "2026-12-13", daily: null },
    });
  });
  const save = await page.evaluate(() => {
    const synced = localStorage.getItem("swarm-front-shared-progress-v3")!;
    const code = ["SF1", "0".repeat(32), "0".repeat(64)].join("-");
    localStorage.setItem(
      "swarm-front-cloud-link-v1",
      JSON.stringify({ code, version: 1, synced }),
    );
    return JSON.parse(synced);
  });
  const menu = lobby.locator("#btn-burger");
  const profile = lobby.locator("#player-card");
  const back = lobby.locator("#return-title");
  const dialogs = page.locator("dialog[open]");
  const request = page.waitForRequest("**/api/cloud/*/save");
  await menu.tap();
  await lobby.locator('[data-open="scr-defense"]').tap();
  await request;
  try {
    await profile.tap();
    await expect(dialogs).toHaveCount(0);
    await menu.tap();
    await back.tap();
    await expect(title).toHaveCount(0);
  } finally {
    release();
  }
  await expect(dialogs.locator("#pt-defense-prepare")).toBeVisible();
  await expect(dialogs).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(dialogs).toHaveCount(0);
  await profile.tap();
  await expect(dialogs.locator("h2")).toHaveText("プロフィール");
  await page.keyboard.press("Escape");
  await expect(dialogs).toHaveCount(0);
  await menu.tap();
  const bounds = (await back.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  await expect(title).toBeVisible();
  await expect(title).toBeEnabled();
  await title.press("Enter");
  await expect(title).toHaveCount(0);
  await expect(menu).toBeFocused();
});
