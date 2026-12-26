import { test, expect } from "@playwright/test";

test("部屋作成の遅延中は同時操作を受け付けず二重送信しない", async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    localStorage.setItem("swarm-front-player-name-v1", "通信テスト");
  });
  let release!: () => void;
  let started!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const requested = new Promise<void>((resolve) => (started = resolve));
  let posts = 0;
  await page.route("http://127.0.0.1:8799/rooms", async (route) => {
    posts++;
    started();
    await held;
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ error: "一時的に接続できません" }),
    });
  });
  try {
    await page.goto("/?coop=1");
    await expect(page.locator(".room-browser")).toBeVisible();
    await page.locator(".coop-advanced summary").click();
    await page.locator("#endpoint").fill("http://127.0.0.1:8799");
    await page.locator("#launch").click();
    await requested;
    await expect(page.locator("#launch")).toBeDisabled();
    await expect(page.locator("#room-join")).toBeDisabled();
    await page
      .locator("#launch")
      .evaluate((button) =>
        button.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
    expect(posts).toBe(1);
    const response = page.waitForResponse(
      (value) =>
        value.url() === "http://127.0.0.1:8799/rooms" && value.status() === 503,
    );
    release();
    await response;
    await expect(page.locator(".room-browser .status")).toContainText(
      "一時的に接続できません",
    );
    expect(posts).toBe(1);
  } finally {
    release();
  }
});
