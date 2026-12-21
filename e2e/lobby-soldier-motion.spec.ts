import { expect, test } from "@playwright/test";

test.use({
  hasTouch: true,
  serviceWorkers: "block",
  viewport: { width: 879, height: 400 },
});

test("寄りのカメラでも屈伸・着座・起立を中断せず、自動で次の待機へ進む", async ({
  page,
}) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const models: string[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith(".glb.bin")) models.push(new URL(req.url()).pathname);
  });
  await page.goto("/lobby.html", { waitUntil: "domcontentloaded" });
  const stage = page.locator("#stage");
  await expect(page.locator("#pose-toggle, #pose-options, [data-pose]")).toHaveCount(0);
  const motion = (name: string | RegExp) =>
    expect(stage).toHaveAttribute("data-soldier-motion", name, { timeout: 45000 });
  await motion(/^Lobby_Idle/);
  const initial = await stage.getAttribute("data-soldier-motion");
  await motion("Lobby_Squat");
  await expect(stage).toHaveAttribute("data-shot", "CAM-B", { timeout: 20000 });
  await motion(/^Lobby_Idle/);
  expect(await stage.getAttribute("data-soldier-motion")).not.toBe(initial);
  await motion("Lobby_SitDown");
  await motion("Lobby_SitIdle");
  await motion("Lobby_StandUp");
  await motion(/^Lobby_Idle/);
  await expect(stage).not.toHaveClass(/no-3d/);
  expect(models).toEqual(["/assets/lobby/m1-v20b.glb.bin"]);
  expect(errors).toEqual([]);
});

test("動きを減らす設定では最初の待機を保つ", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/lobby.html", { waitUntil: "domcontentloaded" });
  const stage = page.locator("#stage");
  await expect(stage).toHaveAttribute("data-soldier-motion", /^Lobby_Idle/, {
    timeout: 20000,
  });
  const initial = await stage.getAttribute("data-soldier-motion");
  await page.waitForTimeout(9000);
  await expect(stage).toHaveAttribute("data-soldier-motion", initial!);
  await expect(stage).toHaveAttribute("data-shot", "CAM-A");
});
