import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { freshProgress, newSaveKey } from "../src/client/progression-save";

test.use({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
});

test.beforeEach(async ({ page }) => {
  const save = freshProgress("normal");
  save.missions["3:normal"] = [true, false, false];
  await page.addInitScript(
    ({ key, raw }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, raw);
      localStorage.setItem("swarm-front-menu-reduced-motion-v1", "true");
    },
    { key: newSaveKey("normal"), raw: JSON.stringify(save) },
  );
});

async function openPrepSettings(page: Page) {
  await page.locator("[data-menu-toggle]:visible").click();
  await page.locator("[data-menu-destination=settings]").click();
}

for (const path of ["/?base=1&menu=settings", "/front.html?solo=1"]) {
  test(path + " から同じ設定で保存・引き継ぎを開ける", async ({ page }) => {
    await page.goto(path);
    if (path.startsWith("/front")) await openPrepSettings(page);
    const settings = page.locator("dialog[open]:has(#settings-preferences)");
    await expect(settings.locator("#pt-save-export")).toBeVisible();
    await expect(settings.locator("#pt-developer-entry")).toBeAttached();
    await expect(
      settings.locator("[data-preference=mapRotates]"),
    ).toBeAttached();
    await expect(
      settings.getByRole("switch", { name: "通信の詳細診断" }),
    ).toBeAttached();
    const stored = await page.evaluate(
      (key) => localStorage.getItem(key),
      newSaveKey("normal"),
    );
    const downloaded = page.waitForEvent("download");
    await settings.locator("#pt-save-export").click();
    const file = await downloaded;
    expect(file.suggestedFilename()).toBe("swarm-front-normal.json");
    const outputPath = test.info().outputPath("export.json");
    await file.saveAs(outputPath);
    expect(JSON.parse(await readFile(outputPath, "utf8"))).toEqual(
      JSON.parse(stored!),
    );
    await settings.locator("#pt-cloud-settings").click();
    await expect(page.locator("#pt-cloud-state")).toContainText("未接続");
    if (path.startsWith("/front")) {
      await page
        .locator(
          "dialog[open]:has(#pt-cloud-state) [data-menu-back],dialog[open]:has(#pt-cloud-state) .dialog-close:visible",
        )
        .first()
        .click();
      await settings
        .locator("[data-menu-back]:visible,.dialog-close:visible")
        .first()
        .click();
      await expect(page.locator("#front-launch")).toBeVisible();
    }
  });
}

test("タスク復帰で設定を保ち、全画面要求の拒否後も次のタップで再試行する", async ({
  page,
}) => {
  await page.addInitScript(() => {
    let full = false;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => (full ? document.documentElement : null),
    });
    let allow = true;
    let requests = 0;
    Element.prototype.requestFullscreen = async () => {
      requests++;
      document.documentElement.dataset.fullRequests = String(requests);
      if (!allow) throw Error("gesture required");
      full = true;
      document.dispatchEvent(new Event("fullscreenchange"));
    };
    Object.defineProperty(screen.orientation, "lock", {
      value: async () => {},
    });
    window.addEventListener("test-switch-task", () => {
      full = false;
      allow = false;
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: false,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    window.addEventListener("test-allow-full", () => {
      allow = true;
    });
  });
  await page.goto("/front.html?solo=1");
  await openPrepSettings(page);
  const setting = page.locator("dialog[open]:has(#settings-preferences)");
  await expect(setting).toBeVisible();
  await page.evaluate(() =>
    window.dispatchEvent(new Event("test-switch-task")),
  );
  await expect(page.locator("html")).toHaveAttribute("data-full-requests", "2");
  await page.evaluate(() => window.dispatchEvent(new Event("test-allow-full")));
  await setting.locator("#preferences-heading").tap();
  await expect(page.locator("html")).toHaveAttribute("data-full-requests", "3");
  await expect(setting).toBeVisible();
});
test("生存戦の一時停止から共通設定を開き、同じ戦闘に戻る", async ({ page }) => {
  await page.goto("/front.html?solo=1");
  await page.locator("#front-launch").click();
  await page
    .getByRole("button", { name: /^新規獲得/ })
    .first()
    .click();
  await page.locator("#pause").click();
  await page.locator("#front-settings").click();
  const settings = page.locator("dialog[open]:has(#settings-preferences)");
  await expect(settings.locator("#pt-cloud-settings")).toBeDisabled();
  await settings.locator("[data-preference=frameRate]").selectOption("30");
  await settings
    .locator(".dialog-close:visible,[data-menu-back]:visible")
    .first()
    .click();
  await expect(page.locator("#front-resume")).toBeVisible();
  await page.locator("#front-resume").click();
  await expect(page.locator("#controls")).toBeVisible();
});
