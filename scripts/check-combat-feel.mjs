// Run against the local Vite server in a fresh profile. No live saves or network rooms.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, expect } from "@playwright/test";

const origin = process.env.ORIGIN ?? "http://127.0.0.1:5186";
assert.equal(new URL(origin).hostname, "127.0.0.1");
const out = process.argv[2] ?? "dist-validation/combat-feel";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-angle=d3d11"],
});
const errors = [],
  results = [];
const page = await browser.newPage({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  serviceWorkers: "block",
});
page.setDefaultTimeout(25000);
page.on("pageerror", (e) => {
  console.error(e.message.slice(0, 220));
  errors.push(e.message);
});
page.on("response", (r) => {
  if (r.status() >= 400 && r.url().startsWith(origin))
    console.error(r.status(), new URL(r.url()).pathname.slice(-115));
});
page.on("console", (m) => {
  if (m.type() === "error") console.error(m.text().slice(0, 200));
});
const shot = (name) =>
  page.screenshot({ path: out + "/" + name + ".png", timeout: 12000 });
async function reports() {
  await page.goto(origin + "/front", {
    waitUntil: "domcontentloaded",
    timeout: 90000,
  });
  await page.locator(".title-entry-start").click();
  await page.locator("#solo").waitFor();
  console.log("ローカルのタイトル画面を通過");
  const kinds = ["ant", "spider", "crawler", "spitter"];
  await page.evaluate(
    async (list) => {
      const { openBestiary } = await import("/src/client/bestiary.ts");
      openBestiary({
        encounters: Object.fromEntries(list.map((k) => [k, "solo"])),
        clearedStages: 99,
        voiceVolume: 0,
      });
    },
    [...kinds, "hornet"],
  );
  const dialog = page.locator(".bestiary");
  const motion = dialog.locator("button[data-motion=impact]");
  const viewport = dialog.locator(".enemy-viewport");
  await dialog.locator("[data-enemy=hornet]").click();
  await expect(motion).toBeHidden();
  for (const [width, height] of [
    [844, 390],
    [640, 360],
    [1280, 582],
  ]) {
    await page.setViewportSize({ width, height });
    for (const kind of kinds) {
      await dialog.locator("[data-enemy=" + kind + "]").click();
      await expect(viewport).toHaveAttribute("data-asset", "ready", {
        timeout: 45000,
      });
      await expect(motion).toBeVisible();
      await motion.click();
      await expect(viewport).toHaveAttribute("data-motion", "impact");
      await expect(dialog.locator(".motion-status")).toContainText("被弾");
      const detail = await dialog.evaluate((el) => {
        const buttons = Array.from(
          el.querySelectorAll(".motion-buttons button:not([hidden])"),
        );
        const cr = el
          .querySelector(".enemy-viewport canvas")
          .getBoundingClientRect();
        return {
          title: el.querySelector("h3")?.textContent,
          buttons: buttons.length,
          canvas: [cr.width, cr.height],
          fits: buttons.every((b) => {
            const r = b.getBoundingClientRect();
            return (
              r.x >= 0 &&
              r.right <= innerWidth &&
              r.bottom <= innerHeight &&
              r.top >= cr.bottom - 1 &&
              r.width >= b.scrollWidth - 1
            );
          }),
        };
      });
      await page.waitForTimeout(440);
      if (width === 844 || kind === "crawler")
        await shot("report-" + width + "-" + kind);
      results.push({ width, kind, ...detail });
      console.log(width, kind, JSON.stringify(detail));
      assert.equal(detail.buttons, 4);
      assert.ok(detail.canvas.every((n) => n > 30));
      assert.ok(detail.fits);
      for (const mode of ["move", "attack", "idle"]) {
        await dialog.locator("button[data-motion=" + mode + "]").click();
        await expect(viewport).toHaveAttribute("data-motion", mode);
      }
    }
  }
  await dialog.getByRole("button", { name: "戻る", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}
try {
  await reports();
  assert.deepEqual(errors, []);
} catch (e) {
  await shot("failed").catch(() => {});
  console.log(
    await page
      .locator("body")
      .innerText()
      .then((s) => s.slice(0, 190))
      .catch(() => ""),
  );
  throw e;
} finally {
  writeFileSync(
    out + "/report.json",
    JSON.stringify({ results, errors }, null, 2),
  );
  await browser.close();
}
