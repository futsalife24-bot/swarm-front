import { copyInvite } from "./invite";
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { localCreationKey } from "../tests/credentials";

// playwright.lobby.config.ts は 8912、既定の playwright.config.ts は 8789 を起動する。
const endpoint = process.env.SWARM_TEST_ENDPOINT ?? "http://127.0.0.1:8912";

// 4画面分の戦場を実際に準備するため、front 系の設定と同じく GPU で描画する。
test.use({
  launchOptions: { channel: "chrome", args: ["--use-angle=d3d11"] },
});

/** 全員の準備完了は、各画面が実際に戦場を読み込み終えるまで届かない。 */
async function expectReady(page: Page, count: number) {
  await expect(page.locator(".is-ready")).toHaveCount(count, {
    timeout: 60000,
  });
}

/** 登録・解放済みの新しい端末。初回案内はこの試験の対象外（実データは読まない）。 */
async function seedPlayer(context: BrowserContext, name: string) {
  await context.addInitScript((playerName) => {
    localStorage.setItem("swarm-front-player-name-v1", playerName);
    localStorage.setItem(
      "swarm-front-tutorial-v1",
      JSON.stringify({ version: 1, seen: ["ftue:c7", "ftue:unlock:all"] }),
    );
  }, name);
  // 本番の計測・人間確認へは送らず、ローカルのサーバーだけで確かめる。
  await context.route("https://**/*", (route) => route.abort());
}

/** タイトルから作戦ロビーの「協力」→「進撃」を選び、入室画面へ進む。 */
async function openCoopEntry(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "SWARM FRONT はじめる" }).click();
  await expect(page.locator(".title-entry")).toHaveCount(0);
  await page
    .frameLocator("#live-lobby")
    .locator('[data-open="scr-coop"]')
    .first()
    .click();
  await page
    .getByRole("dialog", { name: "協力の作戦を選ぶ" })
    .locator('[data-operation="advance"]')
    .click();
  await page.waitForURL(/\?coop=1$/);
}

test("four-player lobby shares preparation, equipment and host stage without landscape scrolling", async ({
  browser,
}) => {
  // 4画面の戦場の準備を4回（入室・ステージ変更・装備変更・出撃）通す実時間。
  test.setTimeout(240000);
  const contexts = await Promise.all(
    Array.from({ length: 4 }, () =>
      // 演出中は製品側が誤操作防止で入力を止めるため、動きを減らす設定で操作を確かめる。
      browser.newContext({
        viewport: { width: 844, height: 390 },
        reducedMotion: "reduce",
      }),
    ),
  );
  try {
    for (const [i, c] of contexts.entries())
      await seedPlayer(c, `隊員${i + 1}`);
    const pages = await Promise.all(contexts.map((c) => c.newPage()));
    const [a, b] = pages;
    await openCoopEntry(a);
    await expect(a.locator(".room-entry")).toBeVisible();
    await expect(a.locator("[data-equip], #stage-select")).toHaveCount(0);
    for (const size of [
      { width: 740, height: 360 },
      { width: 844, height: 390 },
      { width: 1280, height: 720 },
    ]) {
      await a.setViewportSize(size);
      const bounds = await a.locator(".room-entry").evaluate((e) => ({
        x: e.getBoundingClientRect().x,
        overflow: e.scrollWidth - e.clientWidth,
      }));
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.overflow).toBeLessThanOrEqual(1);
      await a.locator("#launch").scrollIntoViewIfNeeded();
      await a.screenshot({
        path: "dist-validation/coop-entry/" + size.width + ".png",
      });
    }
    await a.setViewportSize({ width: 844, height: 390 });
    await a.locator(".coop-advanced summary").click();
    await a.locator("#endpoint").fill(endpoint);
    await a.locator("#creation-key").fill(localCreationKey());
    await a.getByRole("button", { name: "部屋を作る" }).click();
    await expectReady(a, 1);
    await contexts[0].grantPermissions(["clipboard-read", "clipboard-write"]);
    const invite = await copyInvite(a);
    await expect(a.locator("#invite-feedback")).toHaveText("コピーしました");
    for (const p of pages.slice(1)) {
      await p.goto(invite);
      await p.locator(".coop-advanced summary").click();
      await p.locator("#endpoint").fill(endpoint);
      await p.getByRole("button", { name: "招待ルームに参加" }).click();
      await expect(p.locator(".lobby")).toBeVisible();
    }
    await expectReady(a, 4);
    await a.getByRole("button", { name: /^ホストが選択: / }).click();
    await a
      .getByRole("dialog", { name: "ホストが選択" })
      .locator('[data-option-index="6"]')
      .click();
    await expect(b.locator("#lobby-stage")).toHaveValue("7");
    await expect(b.locator("#lobby-stage")).toBeDisabled();
    // ステージ変更は全員の準備を取り消す。揃い直してから、b だけを準備中へ戻す。
    await expectReady(a, 4);
    await b.locator("#back").click();
    await expect(a.locator(".is-preparing")).toHaveText(["準備中…"]);
    await expect(a.locator("#begin")).toBeDisabled();
    await expect(b.locator("#stage-select")).toHaveValue("7");
    await expect(b.locator(".coop-entry")).toHaveCount(0);
    const first = await a
      .locator(".squad-member")
      .nth(1)
      .locator(".member-weapons")
      .textContent();
    await b.locator("[data-equip]").last().click();
    await expect(
      a.locator(".squad-member").nth(1).locator(".member-weapons"),
    ).not.toHaveText(first!);
    await expect(a.locator("#begin")).toBeDisabled();
    await b.getByRole("button", { name: "準備完了してロビーへ" }).click();
    await expectReady(a, 4);
    for (const size of [
      { width: 740, height: 360 },
      { width: 844, height: 390 },
      { width: 915, height: 412 },
      { width: 1280, height: 720 },
    ]) {
      await a.setViewportSize(size);
      const overflow = await a.evaluate(() =>
        [
          ...document.querySelectorAll<HTMLElement>(
            "#ui,.lobby,.lobby-mission,.squad-cards,.squad-member,.member-heading,.member-weapons,.lobby-chat",
          ),
        ].map((e) => ({
          class: e.className,
          x: e.scrollWidth - e.clientWidth,
          y: e.scrollHeight - e.clientHeight,
        })),
      );
      expect(overflow.filter((e) => e.x > 1 || e.y > 1)).toEqual([]);
      const cards = await a.locator(".squad-member").evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, right: r.right, bottom: r.bottom };
        }),
      );
      // 3列ロビー（docs/STATE.md 2026-09-15）: 作戦 | 隊員4枠の縦並び | チャット。
      expect(cards).toHaveLength(4);
      for (const [i, card] of cards.entries()) {
        expect(card.x).toBe(cards[0].x);
        if (i) expect(card.y).toBeGreaterThanOrEqual(cards[i - 1].bottom);
      }
      await expect(
        a.getByRole("region", { name: "部隊チャット" }),
      ).toBeVisible();
      const chat = (await a.locator(".lobby-chat").boundingBox())!;
      expect(chat.x).toBeGreaterThanOrEqual(cards[0].right);
      expect(chat.y + chat.height).toBeLessThanOrEqual(size.height);
      await a.screenshot({
        path: `dist-validation/lobby-layout/${size.width}.png`,
      });
    }
    await a.locator("#begin").click();
    for (const p of pages)
      await expect(p.locator("#hud")).toBeVisible({ timeout: 60000 });
    expect(await b.evaluate(() => (window as any).__swarm.world.stage)).toBe(7);
  } finally {
    for (const c of contexts) await c.close();
  }
});

test("server rejects starting during preparation and protects the host stage", async ({
  request,
}) => {
  const { STARTERS } = await import("../src/shared/defs");
  const response = await request.post(`${endpoint}/rooms`, {
    headers: { "X-Room-Creation-Key": localCreationKey() },
  });
  expect(response.ok()).toBe(true);
  const { code } = await response.json();
  const sockets: WebSocket[] = [];
  const messages: any[][] = [[], []];
  try {
    for (let i = 0; i < 2; i++) {
      const ws = new WebSocket(
        `${endpoint.replace("http", "ws")}/rooms/${code}`,
      );
      sockets.push(ws);
      // ステージ6は連結型が出るため、現行の連結型表示に対応した端末だけ出撃できる。
      ws.onopen = () =>
        ws.send(JSON.stringify({ type: "hello", stateTuples: 2 }));
      ws.onmessage = (e) => messages[i].push(JSON.parse(String(e.data)));
      await expect
        .poll(() => messages[i].some((m) => m.type === "welcome"))
        .toBe(true);
      ws.send(JSON.stringify({ type: "equip", weapons: STARTERS.slice(0, 2) }));
    }
    const send = (i: number, m: unknown) => sockets[i].send(JSON.stringify(m));
    const lobby = (i: number) => messages[i].findLast((m) => m.members);
    const readiness = () => lobby(0)?.members.map((m: any) => m.ready);
    // 準備完了は、装備・ステージ確定後の準備世代への通知だけが有効。
    const ready = (i: number) =>
      send(i, {
        type: "ready",
        ready: true,
        stage: lobby(i).stage,
        preparationGeneration: lobby(i).preparationGeneration,
      });
    await expect
      .poll(() => lobby(0)?.members.map((m: any) => m.weapons.length))
      .toEqual([2, 2]);
    send(0, { type: "stage", stage: 6 });
    for (const i of [0, 1]) await expect.poll(() => lobby(i)?.stage).toBe(6);
    ready(0);
    await expect.poll(readiness).toEqual([true, false]);
    send(1, { type: "stage", stage: 10 });
    send(0, { type: "start", stage: 10 });
    await expect
      .poll(() =>
        messages[0].some(
          (m) => m.type === "notice" && m.reason.includes("準備"),
        ),
      )
      .toBe(true);
    expect(messages[0].some((m) => m.type === "state")).toBe(false);
    ready(1);
    await expect.poll(readiness).toEqual([true, true]);
    send(0, { type: "start", stage: 10 });
    await expect
      .poll(() => messages[0].find((m) => m.type === "state")?.world.stage)
      .toBe(6);
  } finally {
    sockets.forEach((ws) => ws.close());
  }
});
