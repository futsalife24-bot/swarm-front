// 初回プレイ確認モード（2026-11-29）の実ブラウザ確認。
// 配置先: scripts/check-first-play-check.mjs（新規ファイル）
// 前提: npm run build 済み（dist/ があること）。
// 本番ビルド＋実Service Worker＋一時プロファイルで確認する。
// 管理者認証はこの確認専用サーバーが /api/developer/* を代行する
// （配信物には含めない。実際の認証は本番サーバー側）。
// 流れ: 実プロファイル作成 → 管理者モードから確認モード開始 →
// 初回ゲートとチュートリアル開始を確認 → リセットで再びゲート →
// 終了で実プロファイルがバイト単位で戻ることを確認。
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

const root = path.resolve("dist"),
  out =
    process.env.SWARM_PWA_OUTPUT ??
    "dist-validation/first-play-check-20261129";
mkdirSync(out, { recursive: true });
const origin = "http://127.0.0.1:5188",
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
const server = createServer((req, res) => {
  const url = new URL(req.url, origin);
  // 確認専用: 管理者セッションの代行（本番の認証方式は変えない）。
  if (url.pathname.startsWith("/api/developer/")) {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ authenticated: true }));
    return;
  }
  const relative =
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
  server.listen(5188, "127.0.0.1", resolve);
});
const browser = await chromium.launch({
  channel: "chrome",
  args: process.platform === "win32" ? ["--use-angle=d3d11"] : [],
});
const results = { started: new Date().toISOString() };
const context = await browser.newContext({
  viewport: { width: 844, height: 390 },
});
const page = await context.newPage();
page.on("pageerror", (error) => errors.push(error.message));

const STATE_KEY = "swarm-front-firstplay-check-v1";
const SNAPSHOT_KEY = "swarm-front-firstplay-snapshot-v1";
const PROGRESS_KEY = "swarm-front-shared-progress-v3";
const FLAGS_KEY = "swarm-front-tutorial-v1";

const storageMap = () =>
  page.evaluate(() => {
    const entries = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      entries[key] = localStorage.getItem(key);
    }
    return entries;
  });
const canonicalHash = (entries) =>
  page.evaluate(async (map) => {
    const canonical = JSON.stringify(
      Object.keys(map)
        .sort()
        .map((key) => [key, map[key]]),
    );
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(canonical),
    );
    return [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }, entries);
const enterTitle = async () => {
  await page.locator("#home-settings").waitFor({ timeout: 60000 });
  if (await page.locator(".title-entry-start").isVisible()) {
    await page.locator(".title-entry-start").click();
    await page.locator(".title-entry-start").waitFor({ state: "hidden" });
  }
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
};
const gateDialog = () =>
  page.locator(":root > body > .first-download-dialog");
const skipGate = async () => {
  const dialog = gateDialog();
  await dialog.waitFor({ timeout: 60000 });
  await page
    .locator(':root > body > .first-download-dialog [data-first-choice="skip"]')
    .click();
  await dialog.waitFor({ state: "detached" });
};
const expectTutorialConnection = async () => {
  const dialog = page.locator("body > .tutorial-connection");
  await dialog.waitFor({ timeout: 60000 });
  return dialog;
};

try {
  // 0) 実プロファイルを作る: 新規 → ゲートをスキップ → 訓練を断って進行を作成。
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await enterTitle(page);
  await skipGate();
  {
    const connection = await expectTutorialConnection();
    await page.waitForFunction(
      () =>
        !document.querySelector("#pt-offer-later")?.hasAttribute("disabled"),
      undefined,
      { timeout: 30000 },
    );
    await page.locator("#pt-offer-later").click();
    await connection.waitFor({ state: "detached" });
  }
  await page.waitForFunction(
    (key) => !!localStorage.getItem(key),
    PROGRESS_KEY,
    { timeout: 30000 },
  );
  results.realProfileCreated = true;
  // 再読み込みで既存プレイヤーのホームに着く（ゲートは二度と出ない）。
  await page.reload({ waitUntil: "domcontentloaded" });
  await enterTitle(page);
  await page.waitForTimeout(3000);
  assert.equal(await gateDialog().count(), 0);
  const baseline = await storageMap();
  assert.ok(baseline[PROGRESS_KEY], "実プロファイルの進行が無い");
  assert.ok(
    JSON.parse(baseline[FLAGS_KEY]).seen.includes("ftue:download-choice"),
    "実プロファイルの初回フラグが無い",
  );
  // 起動の冪等性: もう一度読み込んでも保存が変わらないことを先に確認する
  // （変わる場合は、終了後の全件比較ではなくキー単位の比較に切り替える）。
  await page.reload({ waitUntil: "domcontentloaded" });
  await enterTitle(page);
  const baseline2 = await storageMap();
  const sameMap = (a, b) =>
    JSON.stringify(
      Object.keys(a)
        .sort()
        .map((k) => [k, a[k]]),
    ) ===
    JSON.stringify(
      Object.keys(b)
        .sort()
        .map((k) => [k, b[k]]),
    );
  results.bootIdempotent = sameMap(baseline, baseline2);
  const real = results.bootIdempotent ? baseline : baseline2;
  results.realKeyCount = Object.keys(real).length;
  const realHash = await canonicalHash(real);

  // 1) 管理者モード → 設定 → 初回プレイ確認モードを開始。
  await page.goto(`${origin}/?developer=1`, {
    waitUntil: "domcontentloaded",
  });
  await enterTitle(page);
  await page.locator("#home-settings").click();
  const entry = page.locator("#pt-firstplay-entry");
  await entry.waitFor({ timeout: 30000 });
  results.settingsEntryShown = true;
  await entry.click();
  const confirm = page.locator("#pt-confirm");
  await confirm.waitFor({ timeout: 30000 });
  await confirm.click();
  // 通常プレイヤーとして再起動し、バナーが常時表示される。
  await page.waitForFunction(
    (key) => !!localStorage.getItem(key),
    STATE_KEY,
    { timeout: 30000 },
  );
  await page.locator("#firstplay-check-banner").waitFor({ timeout: 60000 });
  results.bannerShown = true;
  assert.ok(!page.url().includes("developer=1"), page.url());
  const during = await storageMap();
  // 本物の保存は退避の中にだけあり、作業側には出ていない。
  const snapshot = JSON.parse(during[SNAPSHOT_KEY]);
  assert.deepEqual(snapshot, real);
  const state = JSON.parse(during[STATE_KEY]);
  assert.equal(state.snapshotHash, realHash);
  assert.notEqual(during[PROGRESS_KEY], real[PROGRESS_KEY]);
  results.snapshotMatchesReal = true;
  await page.screenshot({ path: `${out}/banner-844.png` });
  // 初回導線: ゲートの3択が出て、スキップするとチュートリアルが最初から始まる。
  await enterTitle(page);
  await gateDialog().waitFor({ timeout: 60000 });
  results.gateShownInCheckMode = true;
  await page.screenshot({ path: `${out}/gate-844.png` });
  await skipGate();
  await expectTutorialConnection();
  results.tutorialFromStart = true;
  const sandboxFlags = JSON.parse(
    (await storageMap())[FLAGS_KEY],
  );
  assert.ok(sandboxFlags.seen.includes("ftue:download-choice"));
  results.sandboxFlagRecorded = true;

  // 2) バナーのリセット: 再びゲートから始まり、退避は無傷。
  await page.locator("#firstplay-check-banner [data-firstplay-reset]").click();
  await page.locator("#firstplay-check-banner").waitFor({ timeout: 60000 });
  await enterTitle(page);
  await gateDialog().waitFor({ timeout: 60000 });
  results.gateShownAfterReset = true;
  const duringReset = await storageMap();
  assert.deepEqual(JSON.parse(duringReset[SNAPSHOT_KEY]), real);
  results.snapshotIntactAfterReset = true;
  await skipGate();
  await expectTutorialConnection();

  // 3) バナーの終了: バナーが消え、本物の保存がそのまま戻る。
  await page.locator("#firstplay-check-banner [data-firstplay-exit]").click();
  await page.waitForFunction(
    (key) => !localStorage.getItem(key),
    STATE_KEY,
    { timeout: 30000 },
  );
  await enterTitle(page);
  await page.waitForTimeout(3000);
  assert.equal(await page.locator("#firstplay-check-banner").count(), 0);
  assert.equal(await gateDialog().count(), 0);
  const restored = await storageMap();
  assert.ok(!(SNAPSHOT_KEY in restored) && !(STATE_KEY in restored));
  if (results.bootIdempotent) {
    assert.deepEqual(restored, real);
    results.restoredByteIdentical = true;
  } else {
    // 起動のたびに変わるキーがあっても、本物の保存そのものは一致すること。
    assert.equal(restored[PROGRESS_KEY], real[PROGRESS_KEY]);
    assert.equal(restored[FLAGS_KEY], real[FLAGS_KEY]);
    for (const key of Object.keys(real))
      assert.ok(key in restored, `終了後にキーが消えた: ${key}`);
    results.restoredByteIdentical = false;
    results.restoredSaveMatches = true;
  }
  results.pageErrors = errors;
  assert.equal(errors.length, 0);
  results.pass = true;
  console.log(JSON.stringify(results));
} catch (error) {
  results.pass = false;
  results.error = String(error);
  results.pageErrors = errors;
  try {
    await page.screenshot({ path: `${out}/failure.png` });
  } catch {}
  throw error;
} finally {
  writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2));
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
