// PC内にあるビルドと、毎回新しく作るChromeの領域だけを使用する。
// 途中の戦果は通常の集計関数に合成入力を渡す。戦闘または実機の合格には数えない。
import { strict as assert } from "node:assert";
import fs from "node:fs";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
const dev = process.argv[3] === "dev";
const server = dev
  ? await createServer({
      envDir: false,
      server: {
        host: "127.0.0.1",
        port: Number(process.argv[2]),
        strictPort: true,
        hmr: false,
      },
      optimizeDeps: { entries: ["index.html", "front.html", "lobby.html"] },
    })
  : (await import("./preview-onboarding.mjs")).server;
if (dev) await server.listen();

const port = server.httpServer.address().port;
const origin = "http://127.0.0.1:" + port;
const out = "dist-validation/menu-guide-" + port;
fs.mkdirSync(out, { recursive: true });
const checks = [],
  errors = [],
  layoutIssues = [];
const matrix = ["matrix", "voices", "later-matrix"].includes(process.argv[4]);
const check = (name, details = {}) => {
  checks.push({ name, ...details });
  console.log(name);
};
const uiKey = "swarm-front-menu-guide-v1";
const progress = "swarm-front-shared-progress-v3";

// storageStateは空のブラウザを作るときだけ指定。既存のプロフィールは開かない。
async function fixtures() {
  const loader = dev
    ? server
    : await createServer({
        configFile: false,
        envDir: false,
        appType: "custom",
        optimizeDeps: { noDiscovery: true, include: [] },
        server: { middlewareMode: true, watch: null, hmr: false },
      });
  try {
    const p = await loader.ssrLoadModule("/src/client/progression-save.ts");
    const b = await loader.ssrLoadModule("/src/shared/buddy-progression.ts");
    return (stage, pending = true, guided = true) => {
      const data = new Map();
      const store = {
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => data.set(k, v),
      };
      let save = p.initializeProgress("normal", store);
      for (let i = 1; i <= stage; i++) {
        save = p.grantResult(
          save,
          {
            run: "guide-ui-st" + i,
            buddyId: save.buddies?.selected ?? null,
            stage: i,
            difficulty: "normal",
            win: true,
            time: 60,
            kills: 10,
            missions: [true, true, true],
            weapons: [],
            collected: 0,
          },
          () => 0.5,
        );
        save = p.prepareChoice(save, () => 0.5);
        if (i < stage || !pending) save = p.chooseReward(save, false);
        if (i === 1 && stage > 1)
          save.buddies = b.chooseStarterBuddy(b.freshBuddyProgress(), "tatara");
      }
      if (stage === 3) save.powder = 100;
      p.persistProgress(save, store);
      const seen = [
        "ftue:c7",
        "ftue:opening",
        "ftue:start",
        "offer",
        "ftue:tutorial-campaign",
      ];
      if (guided) seen.push("ftue:loop");
      data.set("swarm-front-tutorial-v1", JSON.stringify({ version: 1, seen }));
      if (guided) data.set(uiKey, "paused");
      data.set("swarm-front-player-name-v1", "案内検証");
      return {
        cookies: [],
        origins: [
          {
            origin,
            localStorage: [...data].map(([name, value]) => ({ name, value })),
          },
        ],
      };
    };
  } finally {
    if (!dev) await loader.close();
  }
}

let browser, ctx, page;
async function open(state, w = 844, h = 390) {
  await ctx?.close();
  ctx = await browser.newContext({
    viewport: { width: w, height: h },
    isMobile: true,
    hasTouch: true,
    locale: "ja-JP",
    deviceScaleFactor: 1,
    storageState: state,
  });
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    return u.origin === origin ? route.continue() : route.abort();
  });
  page = await ctx.newPage();
  page.setDefaultTimeout(14000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.guideAudio = [];
    window.guidePlayers = [];
    window.Audio = class extends window.Audio {
      constructor(...args) {
        super(...args);
        window.guidePlayers.push(this);
        for (const kind of ["playing", "ended", "pause", "error"])
          this.addEventListener(kind, () =>
            window.guideAudio.push([
              kind,
              this.dataset.tutorialVoice || "other",
              this.currentTime,
            ]),
          );
      }
    };
  });
  await page.goto(origin, { waitUntil: "domcontentloaded", timeout: 60000 });
}
const wait = (ms) => page.waitForTimeout(ms);
const snap = (name) => page.screenshot({ path: out + "/" + name + ".png" });
const tap = (selector) => page.locator(selector).tap();
const read = (key) => page.evaluate((k) => localStorage.getItem(k), key);
const lobby = () => page.frameLocator("#live-lobby");
async function title() {
  await page.locator(".title-entry-start").waitFor({ timeout: 35000 });
  await wait(450);
  await tap(".title-entry-start");
}
async function checkStep(id, shot = id, collect = false) {
  const target = page.locator('.menu-guide[data-step="' + id + '"] .mg-panel');
  await target.waitFor();
  await wait(collect ? 200 : 440);
  const geometry = await page.evaluate(() => {
    const get = (q) => document.querySelector(q).getBoundingClientRect();
    const ring = get(".mg-ring"),
      card = get(".mg-panel"),
      skip = get(".mg-skip");
    const intersects = (a, b) =>
      a.left < b.right &&
      b.left < a.right &&
      a.top < b.bottom &&
      b.top < a.bottom;
    const controls = [
      ...document.querySelectorAll(".menu-guide button"),
    ].filter((b) => b.offsetWidth);
    const center = document.elementFromPoint(
      ring.x + ring.width / 2,
      ring.y + ring.height / 2,
    );
    const resultButton =
      document.querySelector(".pt-result > aside") &&
      document.querySelector(
        document.querySelector(".menu-guide").dataset.step === "result-later"
          ? "#pt-result-loop-later"
          : "#pt-result-retry",
      );
    const bounds = resultButton?.getBoundingClientRect();
    const column = resultButton?.parentElement.getBoundingClientRect();
    return {
      w: innerWidth,
      h: innerHeight,
      hits: controls.every((b) => {
        const r = b.getBoundingClientRect();
        return (
          r.height >= 44 &&
          b.contains(
            document.elementFromPoint(
              r.left + r.width / 2,
              r.top + r.height / 2,
            ),
          )
        );
      }),
      offscreen:
        card.x < 0 ||
        card.y < 0 ||
        card.bottom > innerHeight + 1 ||
        card.right > innerWidth + 1,
      overlap:
        intersects(ring, card) ||
        intersects(skip, card) ||
        intersects(skip, ring),
      center: center?.tagName,
      blocked:
        !center ||
        !!center.closest(".menu-guide") ||
        !!(
          resultButton &&
          (!resultButton.contains(center) ||
            bounds.top < column.top - 1 ||
            bounds.bottom > column.bottom + 1)
        ),
      // 吹き出しの三角形は枠外に出す装飾。文字と操作部品は全て枠内のこと。
      clipped:
        [...document.querySelectorAll(".mg-panel > *")].some((n) => {
          const r = n.getBoundingClientRect();
          return (
            r.width > 0 &&
            (r.left < card.left ||
              r.right > card.right ||
              n.scrollWidth > n.clientWidth + 1)
          );
        }) ||
        ring.right > innerWidth + 2 ||
        ring.left < -2,
      caption: document.querySelector(".mg-panel p").textContent,
    };
  });
  await snap(shot);
  check(shot, geometry);
  if (
    !geometry.hits ||
    geometry.offscreen ||
    geometry.overlap ||
    geometry.blocked ||
    geometry.clipped
  ) {
    if (!collect) assert.fail(JSON.stringify(geometry));
    layoutIssues.push(shot);
  }
  if (matrix && !collect) {
    for (const [width, height] of [
      [480, 270],
      [531, 300],
      [568, 320],
      [620, 390],
      [621, 390],
      [640, 360],
      [700, 390],
      [701, 390],
      [844, 370],
      [844, 371],
      [844, 340],
      [915, 412],
      [1024, 768],
      [1280, 800],
    ]) {
      await page.setViewportSize({ width, height });
      await checkStep(id, shot + "-" + width + "x" + height, true);
    }
    await page.setViewportSize({ width: 844, height: 390 });
    await wait(330);
  }
}
async function resumeAfterLoad() {
  await page.locator(".mg-resume").waitFor({ timeout: 30000 });
  await wait(280);
  await tap(".mg-resume");
}
async function start() {
  await open();
  await title();
  await tap('[data-first-choice="skip"]');
  await tap("#pt-offer-later");
  await page.locator("#player-name").fill("案内検証");
  assert.equal(await page.locator(".mg-panel:visible").count(), 0);
  await tap("#player-name-form .primary");
  await checkStep("lobby-sortie");
  assert.equal(
    await page.locator(".mg-sound").getAttribute("aria-pressed"),
    "false",
  );
  const before = await read(progress);
  const base = await lobby().locator("#btn-sortie").boundingBox();
  await page.touchscreen.tap(base.x + base.width / 2, base.y + base.height / 2);
  await wait(380);
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await tap(".mg-sound");
  await page.waitForFunction(() =>
    window.guideAudio.some(
      (e) => e[0] === "playing" && e[1] === "menu-guide-welcome",
    ),
  );
  await snap("voice");
  await tap(".mg-pause");
  await page.locator(".mg-resume").waitFor();
  assert.equal(await read(uiKey), "paused");
  assert(
    await page.evaluate(() =>
      window.guidePlayers
        .filter((p) => p.dataset.tutorialVoice === "menu-guide-welcome")
        .every((p) => p.paused && !p.hasAttribute("src")),
    ),
  );
  await tap(".mg-resume");
  await wait(450);
  assert.equal(
    await page.evaluate(
      () =>
        window.guideAudio.filter(
          (e) => e[0] === "playing" && e[1] === "menu-guide-welcome",
        ).length,
    ),
    1,
  );
  assert.equal(await read(progress), before);
  check("中断・再開と対象外タップ", {
    audio: await page.evaluate(() => window.guideAudio),
  });
  await lobby().locator(".next-op").tap();
  await checkStep("gear");
  await tap(".mg-skip");
  assert.equal(await read(uiKey), "skipped");
  assert.equal(await page.locator(".menu-guide").count(), 0);
  assert(await page.locator("#pt-start").isEnabled());
  assert.equal(await read(progress), before);
  check("同じ出撃準備でスキップ");
  await page.reload({ waitUntil: "domcontentloaded" });
  await title();
  await lobby().locator(".next-op").waitFor();
  await wait(600);
  assert.equal(await page.locator(".menu-guide").count(), 0);
  await lobby().locator('.z5card[data-open="scr-tutorial"]').tap();
  await page.locator("dialog.tutorial-guide[open]").waitFor();
  // ダイアログ自体は演出中にも存在する。入力禁止が解けるまではタップしない。
  const transition =
    ".split-shutter,.menu-route-shutter,.menu-card-transition,.title-cutin-freeze,[data-title-cutin-pending]";
  await page.waitForFunction(
    (selector) => !document.querySelector(selector),
    transition,
  );
  await tap("#tutorial-menu-resume");
  // シャッターの影に複製された表示用のダイアログを除き、実画面が閉じたことを確認。
  await page.waitForFunction(
    () => !document.querySelector("dialog.tutorial-guide[open]"),
  );
  await checkStep("lobby-sortie", "replay");
  await page.keyboard.press("Escape");
  await page.locator(".menu-guide").waitFor({ state: "detached" });
  assert.equal(await read(uiKey), "skipped");
  assert.equal(await read(progress), before);
  check("スキップ後の再訪と手動再表示");
}
async function afterStage1(fixture) {
  await open(fixture(1));
  await resumeAfterLoad();
  if (process.argv[4] === "voices") await tap(".mg-sound");
  await checkStep("result-buddy");
  await tap("#pt-result-retry");
  await checkStep("buddy-pick");
  assert.equal(await page.locator(".bd-starter-card").count(), 7);
  await page.locator(".bd-starter-card").nth(1).tap();
  await checkStep("buddy-confirm");
  const before = await read(progress);
  await tap(".mg-alt");
  await checkStep("buddy-pick", "rechoose");
  assert.equal(await read(progress), before);
  await page.locator(".bd-starter-card").nth(5).tap();
  await tap('[data-bd="starter-confirm"]');
  await checkStep("gear-supply");
  const joined = await read(progress);
  assert(JSON.parse(joined).buddies.starterChosen);
  await tap("#pt-loop-option");
  await checkStep("supply");
  await tap("[data-supply-continue]");
  await checkStep("gear", "gear2");
  assert.equal(await read(progress), joined);
  if (process.argv[4] === "voices") {
    const spoken = await page.evaluate(() =>
      window.guideAudio
        .filter(([type, id]) => type === "playing" && id !== "other")
        .map(([, id]) => id),
    );
    assert.deepEqual(spoken, ["menu-guide-cleared", "menu-guide-buddy"]);
    check("初回戦果・加入案内の二重再生なし", { spoken });
  }
  check("加入後に抽選なしでST2");
}
async function exceptions(fixture) {
  await open(fixture(1, false, false));
  await title();
  await lobby().locator(".next-op").waitFor();
  await wait(450);
  const existing = await read(progress);
  assert.equal(await read(uiKey), null);
  assert.equal(await page.locator(".menu-guide").count(), 0);
  await lobby().locator('.z5card[data-open="scr-formation"]').tap();
  await page.locator("#pt-base-buddy").waitFor();
  assert.equal(await read(progress), existing);
  assert.equal(await page.locator(".menu-guide").count(), 0);
  check("既存進行を模した初期状態では自動案内なし");
  await open(fixture(0, false, true));
  await title();
  await resumeAfterLoad();
  await checkStep("lobby-sortie", "resumed-lobby");
  const before = await read(progress);
  await lobby().locator(".next-op").tap();
  await checkStep("gear", "before-disable");
  await page.locator("#pt-start").evaluate((el) => {
    el.disabled = true;
  });
  await page.locator(".menu-guide").waitFor({ state: "detached" });
  assert(await page.locator("#pt-start").isDisabled());
  assert.equal(await read(progress), before);
  check("対象無効時に暗転解除、無効のまま維持");
  await open(fixture(1));
  await resumeAfterLoad();
  await page.locator("#pt-result-retry").evaluate((el) => el.remove());
  await page.locator(".menu-guide").waitFor({ state: "detached" });
  assert(await page.locator("#pt-result-ftue-original").isEnabled());
  check("対象欠落時も通常画面に戻る");
}
async function trainingAndVoice() {
  await open();
  await title();
  await tap('[data-first-choice="skip"]');
  await tap("#pt-offer-training");
  await page.locator("#training-exit").waitFor({ timeout: 45000 });
  assert.equal(await page.locator(".menu-guide").count(), 0);
  await snap("training");
  await tap("#training-exit");
  await page.locator("#player-name").fill("訓練検証");
  await page.setViewportSize({ width: 829, height: 144 });
  await wait(480);
  await snap("keyboard");
  for (const q of ["#player-name", "#player-name-form .primary"]) {
    const r = await page.locator(q).boundingBox();
    assert(r.y >= 0 && r.y + r.height <= 144, q + " " + JSON.stringify(r));
  }
  await tap("#player-name-form .primary");
  await page.setViewportSize({ width: 844, height: 390 });
  await checkStep("lobby-sortie", "after-training");
  check("基礎訓練と名前入力には案内を重ねない");
  await tap(".mg-pause");
  await page.locator(".mg-resume").waitFor();
  const before = await read(progress);
  await page.reload({ waitUntil: "domcontentloaded" });
  await title();
  await resumeAfterLoad();
  assert.equal(await read(progress), before);
  assert.equal(
    await page.locator(".mg-sound").getAttribute("aria-pressed"),
    "false",
  );
  check("中断後の再読み込みから手動で再開");
  let failed = 0;
  await page.route("**/assets/01-*.wav", (r) => {
    failed++;
    return r.abort("failed");
  });
  await tap(".mg-sound");
  await wait(900);
  assert.equal(failed, 1);
  await checkStep("lobby-sortie", "offline-caption");
  await lobby().locator(".next-op").tap();
  await checkStep("gear", "offline-gear");
  check("冒頭音声が読めない場合も字幕で進行");
}
async function laterStages(fixture) {
  await open(fixture(2));
  await resumeAfterLoad();
  await checkStep("result-next");
  await tap("#pt-result-retry");
  await checkStep("gear-growth");
  await tap(".mg-alt");
  await checkStep("gear", "gear3");
  assert.equal(await page.locator("#pt-stage").inputValue(), "3");
  check("育成を後回しにしてST3へ");
  await open(fixture(3));
  await resumeAfterLoad();
  await checkStep("result-workshop");
  const before = await read(progress);
  await tap(".mg-alt");
  await checkStep("result-later");
  await tap("#pt-result-loop-later");
  await checkStep("return-lobby");
  await tap("#ui [data-menu-back]");
  // 保存された戦果から直接開始した文脈では、ここが最初のタイトル表示。
  await page
    .locator(
      ".title-entry-start, .menu-guide[data-step=lobby-survival] .mg-panel:visible",
    )
    .first()
    .waitFor();
  if (await page.locator(".title-entry-start").isVisible()) await title();
  await checkStep("lobby-survival");
  await lobby().locator(".next-op").tap();
  await tap("#pt-loop-later");
  await checkStep("lobby-complete");
  await tap(".mg-sound");
  await lobby().locator(".next-op").tap();
  const finish = page.getByRole("dialog", { name: "案内は以上です。" });
  await finish.waitFor();
  await page.waitForFunction(() =>
    window.guideAudio.some(
      (e) => e[0] === "playing" && e[1] === "menu-guide-complete",
    ),
  );
  await wait(6500);
  assert(await finish.isVisible());
  await snap("finished");
  const advance = finish.getByRole("button", { name: "ST4の出撃準備へ" });
  for (const [width, height] of [
    [480, 270],
    [1280, 576],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await wait(220);
    assert(
      await finish.evaluate((d) => {
        const r = d.getBoundingClientRect();
        return (
          d.matches(":modal") &&
          d.scrollHeight <= d.clientHeight + 1 &&
          r.top >= 0 &&
          r.bottom <= innerHeight &&
          r.left >= 0 &&
          r.right <= innerWidth
        );
      }),
    );
    await advance.tap({ trial: true });
    await snap("finish-" + width);
  }
  await advance.tap();
  await finish.waitFor({ state: "detached" });
  // 演出用に一時複製される出撃ボタンが消えてから、実画面を操作できることを確認。
  await page.locator(".split-shutter").waitFor({ state: "detached" });
  await page.locator("#pt-start").tap({ trial: true });
  assert(await page.locator("#pt-start").isEnabled());
  await snap("finish-dismissed");
  assert.equal(await read(uiKey), "finished");
  assert.equal(
    await page.evaluate(
      () =>
        window.guideAudio.filter(
          (e) => e[0] === "playing" && e[1] === "menu-guide-complete",
        ).length,
    ),
    1,
  );
  assert.equal(await page.locator("#pt-stage").inputValue(), "4");
  assert.equal(await read(progress), before);
  check("工房・生存を後回しにして初回案内を完了", {
    audio: await page.evaluate(() => window.guideAudio),
  });
}
try {
  const fixture = await fixtures();
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-angle=d3d11", "--disable-background-networking"],
  });
  const which = process.argv[4] || "all";
  if (which === "all" || which === "intro" || which === "matrix") await start();
  if (["all", "st1", "matrix", "voices"].includes(which))
    await afterStage1(fixture);
  if (["all", "later", "later-matrix"].includes(which))
    await laterStages(fixture);
  if (which === "all" || which === "exceptions") await exceptions(fixture);
  if (which === "all" || which === "training") await trainingAndVoice();
  assert.deepEqual(errors, []);
  assert.deepEqual(layoutIssues, []);
} catch (e) {
  errors.push(String(e).slice(0, 1200));
  console.error(errors);
  if (page) {
    await snap("error").catch(() => {});
    console.log(
      await page
        .evaluate(() => [
          document.body.dataset.screen,
          document.body.innerText.slice(-320),
          window.guideAudio?.slice(-10),
        ])
        .catch(() => {}),
    );
  }
  process.exitCode = 1;
} finally {
  fs.writeFileSync(
    out + "/results.json",
    JSON.stringify({ checks, errors }, null, 2),
  );
  // ブラウザーが終了待ちになる前に、この試験だけのページとローカル接続を片付ける。
  try {
    await ctx?.close();
    await browser?.close();
  } finally {
    const closed = server.close();
    server.httpServer?.closeAllConnections();
    await closed;
  }
  console.log("確認用ブラウザーとサーバーを終了");
}
