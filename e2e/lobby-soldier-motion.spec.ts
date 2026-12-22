import { expect, test } from "@playwright/test";

test.use({
  hasTouch: true,
  serviceWorkers: "block",
  viewport: { width: 879, height: 400 },
});

test("寄りのカメラでも屈伸・着座・起立を中断せず、自動で次の待機へ進む", async ({
  page,
}) => {
  // 等倍で起立まで147.6秒。低速描画ではフレーム間隔が50msに制限される。
  test.setTimeout(540000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const models: string[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith(".glb.bin")) models.push(new URL(req.url()).pathname);
  });
  await page.goto("/lobby.html", { waitUntil: "domcontentloaded" });
  const stage = page.locator("#stage");
  await expect(page.locator("#pose-toggle, #pose-options, [data-pose]")).toHaveCount(0);
  const motion = (name: string, timeout = 90000) =>
    expect(stage).toHaveAttribute("data-soldier-motion", "Lobby_" + name, { timeout });
  await motion("IdleAlive", 45000);
  const start = Date.now();
  await expect(stage).toHaveAttribute("data-shot", "CAM-B", { timeout: 45000 });
  await motion("IdleContraL");
  await motion("IdleAlive");
  await motion("Squat");
  expect(Date.now() - start).toBeGreaterThan(52000);
  await motion("IdleAlive");
  await motion("IdleHandHipR");
  await motion("IdleLookAround");
  await motion("IdleAlive");
  await motion("SitDown");
  await motion("SitIdle");
  const seated = Date.now();
  await motion("StandUp");
  expect(Date.now() - seated).toBeGreaterThan(14000);
  await motion("IdleAlive");
  await motion("BenchTrip");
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
  // 初期の自然待機（24秒）と自動カメラの保持時間を越えて観測する。
  await page.waitForTimeout(27000);
  await expect(stage).toHaveAttribute("data-soldier-motion", initial!);
  await expect(stage).toHaveAttribute("data-shot", "CAM-A");
});
