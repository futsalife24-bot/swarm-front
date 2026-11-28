// 初回起動のデータ保存の選択（2026-11-28）の実ブラウザ確認。
// 配置先: scripts/check-first-launch-download.mjs（新規ファイル）
// 前提: npm run build 済み（dist/ と dist/asset-download-manifest.json があること）。
// scripts/check-asset-download.mjs と同じく、本番ビルド＋実Service Worker＋
// 一時プロファイルで確認する。未実行の下書き: 初回実行時にセレクタの実在を確認すること。
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import {
  readFileSync,
  existsSync,
  statSync,
  createReadStream,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

// Production build, real service worker + CacheStorage, isolated temporary profile.
const root = path.resolve("dist"),
  out =
    process.env.SWARM_PWA_OUTPUT ??
    "dist-validation/first-launch-download-20261128";
mkdirSync(out, { recursive: true });
const manifest = JSON.parse(
  readFileSync(path.join(root, "asset-download-manifest.json"), "utf8"),
);
const formatBytes = (bytes) => `${(bytes / 1_000_000).toFixed(1)} MB`;
const packBytes = (ids) =>
  manifest.packs
    .filter((p) => ids.includes(p.id))
    .flatMap((p) => p.assets)
    .reduce((sum, a) => sum + a.bytes, 0);
const recommendedBytes = packBytes(["app", "common"]);
const allIds = manifest.packs.map((p) => p.id);
const allBytes = packBytes(allIds);
const allFiles = new Set(
  manifest.packs.flatMap((p) => p.assets.map((a) => a.url)),
).size;
const soldier = manifest.packs
  .find((p) => p.id === "common")
  .assets.find((a) => a.url.includes("swarm-soldier.glb"));
assert.ok(soldier, "common パックに現行兵士モデルが無い");
const origin = "http://127.0.0.1:5187",
  errors = [];
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".glb": "model/gltf-binary",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".ttf": "font/ttf",
};
const server = createServer(async (req, res) => {
  const url = new URL(req.url, origin),
    relative =
      decodeURIComponent(url.pathname).replace(/^\//, "") || "index.html";
  const file = path.resolve(root, relative);
  if (
    !file.startsWith(root + path.sep) ||
    !existsSync(file) ||
    !statSync(file).isFile()
  ) {
    res.writeHead(404);
    res.end();
    return;
  }
  // 進捗表示を目視できるよう、明示ダウンロードだけ少し遅らせる。
  if (url.searchParams.has("__swarm_asset"))
    await new Promise((r) => setTimeout(r, 25));
  if (res.destroyed) return;
  res.setHeader(
    "content-type",
    mime[path.extname(file)] ?? "application/octet-stream",
  );
  res.setHeader("content-length", statSync(file).size);
  res.setHeader("cache-control", "no-store");
  const stream = createReadStream(file);
  stream.on("error", () => res.destroy());
  res.on("close", () => stream.destroy());
  stream.pipe(res);
});
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(5187, "127.0.0.1", resolve);
});
const browser = await chromium.launch({
  channel: "chrome",
  args: process.platform === "win32" ? ["--use-angle=d3d11"] : [],
});
const results = {
  revision: manifest.revision,
  recommendedBytes,
  allBytes,
  started: new Date().toISOString(),
};
const newPage = async () => {
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  return { context, page };
};
const enterTitle = async (page) => {
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await page.locator("#home-settings").waitFor({ timeout: 60000 });
  if (await page.locator(".title-entry-start").isVisible()) {
    await page.locator(".title-entry-start").click();
    await page.locator(".title-entry-start").waitFor({ state: "hidden" });
  }
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
};
const flagSeen = (page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem("swarm-front-tutorial-v1");
    return !!raw && JSON.parse(raw).seen.includes("ftue:download-choice");
  });
try {
  // 1) 新規プロファイル: チュートリアル接続の前に3択が出て、サイズが実測と一致する。
  {
    const { context, page } = await newPage();
    await enterTitle(page);
    const dialog = page.locator(":root > body > .first-download-dialog");
    await dialog.waitFor({ timeout: 60000 });
    results.dialogShown = true;
    const recommendedText = await page
      .locator('[data-first-size="recommended"]')
      .textContent();
    assert.ok(
      recommendedText.includes(`約${formatBytes(recommendedBytes)}`),
      recommendedText,
    );
    const allText = await page.locator(':root > body > .first-download-dialog [data-first-size="all"]').textContent();
    assert.ok(allText.includes(`約${formatBytes(allBytes)}`), allText);
    assert.ok(allText.includes("Wi-Fi"), allText);
    results.sizesShown = { recommendedText, allText };
    await page.screenshot({ path: `${out}/choices-844.png` });
    // スキップ: 記録され、再読み込みでは二度と出ない。
    await page.locator(':root > body > .first-download-dialog [data-first-choice="skip"]').click();
    await dialog.waitFor({ state: "detached" });
    assert.equal(await flagSeen(page), true);
    results.skipRecorded = true;
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("#home-settings").waitFor({ timeout: 60000 });
    await page.waitForTimeout(3000);
    assert.equal(await page.locator(":root > body > .first-download-dialog").count(), 0);
    results.notShownAgain = true;
    await context.close();
  }
  // 2) 推奨を選ぶ: 進捗が出て、完了後に兵士モデルが preload に入り、次へ進む。
  {
    const { context, page } = await newPage();
    await enterTitle(page);
    const dialog = page.locator(":root > body > .first-download-dialog");
    await dialog.waitFor({ timeout: 60000 });
    await page.locator(':root > body > .first-download-dialog [data-first-choice="recommended"]').click();
    await page
      .locator(":root > body > .first-download-dialog .first-download-status")
      .getByText(/^保存 \d+\//)
      .waitFor({ timeout: 120000 });
    results.progressShown = true;
    await dialog.waitFor({ state: "detached", timeout: 900000 });
    assert.equal(await flagSeen(page), true);
    results.recommendedSaved = await page.evaluate(
      async (url) =>
        !!(await (await caches.open("swarm-front-preload-v1")).match(url)),
      new URL(soldier.url, origin).href,
    );
    assert.equal(results.recommendedSaved, true);
    await context.close();
  }
  // 3) 設定の一括ダウンロード: ボタンにサイズとWi-Fi注記、保存後は「すべて保存済み」。
  {
    const { context, page } = await newPage();
    await enterTitle(page);
    const dialog = page.locator(":root > body > .first-download-dialog");
    await dialog.waitFor({ timeout: 60000 });
    await page.locator(':root > body > .first-download-dialog [data-first-choice="skip"]').click();
    await dialog.waitFor({ state: "detached" });
    // 選択の続きは基礎訓練の接続へ進むため、設定の確認は入り直してから行う。
    // 選択は記録済みなので、初回ダイアログは二度と出ない。
    await enterTitle(page);
    await page.locator("#home-settings").click();
    const button = page.locator("[data-download-menu]");
    if (!(await button.isVisible())) {
      const tab = page.getByRole("tab", { name: /保存/ });
      if (await tab.count()) await tab.click();
    }
    await button.click();
    await page.waitForFunction(
      () => document.querySelectorAll(".download-pack").length >= 10,
    );
    const allButton = page.locator("[data-download-all]");
    await allButton.waitFor();
    const label = await allButton.textContent();
    assert.ok(label.includes(`約${formatBytes(allBytes)}`), label);
    assert.ok(
      (await page.locator(".download-dialog").textContent()).includes(
        "Wi-Fi環境を推奨",
      ),
    );
    results.settingsAllButton = label;
    await allButton.click();
    await page.waitForFunction(
      () =>
        document
          .querySelector("[data-download-all]")
          .textContent.includes("すべて保存済み"),
      undefined,
      { timeout: 600000 },
    );
    results.settingsAllSaved = await page.evaluate(
      async () =>
        (await (await caches.open("swarm-front-preload-v1")).keys()).length,
    );
    assert.equal(results.settingsAllSaved, allFiles);
    await context.close();
  }
  results.pageErrors = errors;
  assert.equal(errors.length, 0);
  results.pass = true;
  console.log(JSON.stringify(results));
} catch (error) {
  results.pass = false;
  results.error = String(error);
  results.pageErrors = errors;
  throw error;
} finally {
  writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2));
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
