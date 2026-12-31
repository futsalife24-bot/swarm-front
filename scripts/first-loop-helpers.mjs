// 初回導線の実ブラウザ試験で共通に使う、現行の入口操作。
// 保存・戦闘・時間は書き換えず、画面のボタンだけを押す。
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { holdBattle, watchBattle } from "./battle-watch.mjs";

export const PROGRESS_KEY = "swarm-front-shared-progress-v3";
export const TUTORIAL_KEY = "swarm-front-tutorial-v1";
const click = (locator, options) => locator.click(options);

/** git archiveの展開先でも動くよう、取得できない時はその旨を残す。 */
export function sourceHead() {
  if (process.env.SOURCE_HEAD) return process.env.SOURCE_HEAD;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown (not a git checkout)";
  }
}

/**
 * 新規の初戦: 案内は音声の経路だけで、停止ダイアログが出ず、同じ戦闘が最後まで進み続ける。
 * 音声が実際に聞こえるかは、ここでは確かめない（REAL_AUDIO）。
 */
export async function expectVoiceGuidedStart(page, { press = click } = {}) {
  await page.locator("#controls:visible").waitFor();
  const flags = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("swarm-front-tutorial-v1") ?? "null")
        ?.seen ?? [],
  );
  assert(
    flags.includes("ftue:tutorial-sortie"),
    "新規の初戦は音声案内の経路に入る",
  );
  const watched = await watchBattle(page, { press });
  assert.equal(watched.source, "world", "新規の初戦は戦闘時間で確かめる");
  return watched;
}
/** 各検査の記録に添える。音の再生は自動では判定していない。 */
export const REAL_AUDIO = "未確認（音声の経路に入ったことだけを確認）";

/**
 * 旧保存の初戦: 停止ダイアログが必ず出て、読む間は戦闘が止まる。
 * 閉じた後は、同じ戦闘が続けて進む。配信版では相棒のチャージの進みで代わりに見る。
 */
export async function expectStoppingGuide(page, press = click) {
  const skip = page.locator("#pt-tutorial-skip");
  await skip.waitFor();
  const text = await page.locator("dialog[open]").last().innerText();
  assert.match(text, /全WAVE.*クリア/);
  assert.match(text, /タッチ.*左スティック.*右側.*射撃/);
  assert.match(text, /PC.*WASD.*右ドラッグ.*左クリック/);
  const after = await holdBattle(page);
  await press(skip);
  await skip.waitFor({ state: "detached" });
  const resumed = await watchBattle(page, { press, after, advances: 6 });
  return { heldAt: after.time, ...resumed };
}

/** 通常の入力イベントだけで操縦する。戦闘の状態は読むだけで、書き換えない。 */
export const startPilot = (page) =>
  page.evaluate(async () => {
    const { pilot } = await import("/tests/bot.ts");
    clearInterval(window.testPilot);
    window.testPilot = setInterval(() => {
      const s = window.__playtest;
      if (s.screen !== "battle" || s.modalCount || s.encounterActive) return;
      const i = pilot(s.world, "solo");
      const yaw = Math.atan2(
        Math.sin(i.yaw - s.input.yaw),
        Math.cos(i.yaw - s.input.yaw),
      );
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          pointerType: "mouse",
          buttons: 2,
          movementX: yaw / 0.003,
          movementY: -(i.pitch - s.input.pitch) / 0.0025,
        }),
      );
      for (const [code, on] of [
        ["KeyW", i.mz > 0.2],
        ["KeyS", i.mz < -0.2],
        ["KeyD", i.mx > 0.2],
        ["KeyA", i.mx < -0.2],
        ["Space", i.dodge],
      ])
        window.dispatchEvent(
          new KeyboardEvent(on ? "keydown" : "keyup", { code }),
        );
      document.querySelector("#world").dispatchEvent(
        new PointerEvent(i.fire ? "pointerdown" : "pointerup", {
          bubbles: true,
          pointerType: "mouse",
          button: 0,
        }),
      );
    }, 50);
  });
/** 操縦を止め、押したままのキーと射撃を離す。 */
export const stopPilot = (page) =>
  page.evaluate(() => {
    clearInterval(window.testPilot);
    for (const code of ["KeyW", "KeyS", "KeyD", "KeyA", "Space"])
      window.dispatchEvent(new KeyboardEvent("keyup", { code }));
    document.querySelector("#world").dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        pointerType: "mouse",
        button: 0,
      }),
    );
  });

/** 画面切替の幕は、覆っている間のタップを意図的に受けない。 */
export const settle = (page) =>
  page.waitForFunction(
    () => !document.querySelector(".split-shutter,.menu-route-shutter"),
  );

export async function lobbyReady(page) {
  await page
    .locator('#live-lobby[data-ready="true"]')
    .waitFor({ state: "visible", timeout: 180000 });
  await settle(page);
}

/** 新規の端末: 一括保存は「あとで」、訓練は「あとで」、名前を付けてロビーへ。 */
export async function startNew(page, { name, press = click } = {}) {
  await page.locator("#home-settings").waitFor({ timeout: 180000 });
  const title = page.locator(".title-entry-start");
  if (await title.isVisible()) await press(title);
  await page.locator(".first-download-dialog").waitFor();
  assert.equal(
    await page.evaluate((key) => localStorage.getItem(key), PROGRESS_KEY),
    null,
    "開始を選ぶ前に進行を作らない",
  );
  await press(
    page.locator('.first-download-dialog [data-first-choice="skip"]'),
  );
  await press(page.locator("#pt-offer-later"));
  if (name) {
    await page.locator("#player-name").fill(name);
    await press(page.locator("#player-name-form button[type=submit]"));
  }
  await lobbyReady(page);
}

/** 保存がある端末の再起動。タイトルが出れば押して進む。 */
export async function passTitle(page, press = click) {
  const title = page.locator(".title-entry-start");
  const shown = await title
    .waitFor({ state: "visible", timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  if (shown) await press(title);
}

export const lobby = (page) => page.frameLocator("#live-lobby");

/** ロビーの「ソロ」→「進撃」→ 出撃準備。 */
export async function openGear(page, press = click) {
  await lobbyReady(page);
  await press(lobby(page).locator("#btn-sortie"));
  await settle(page);
  await press(
    page.locator(
      'dialog.operation-picker-dialog[open] [data-operation="advance"]',
    ),
  );
  await page.locator("#pt-start:visible").first().waitFor();
  await settle(page);
}

/** 画面右上のサイドメニューから移動する。 */
export async function openFromMenu(page, destination, press = click) {
  await settle(page);
  await press(page.locator("#ui [data-menu-toggle]"));
  await press(
    page.locator(
      `.menu-navigation-drawer [data-menu-destination="${destination}"]`,
    ),
  );
  if (destination === "title") await lobbyReady(page);
  else await settle(page);
}

export async function sortie(page, press = click) {
  await settle(page);
  await press(page.locator("#pt-start"));
  await press(page.locator("#pt-enter:visible").first(), { timeout: 180000 });
}

/**
 * ST1クリア直後・バディ未選択・招集チケット0の保存。配信版には開発用の読込みが無いため、
 * 候補のソースから新規保存を作り、ST1の達成だけを足す。戦闘の確認には使わない。
 */
export async function stage1ClearedSave() {
  const { build } = await import("esbuild");
  const { outputFiles } = await build({
    stdin: {
      contents:
        'export { freshProgress } from "./src/client/progression-save.ts";',
      resolveDir: process.cwd(),
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    define: { "import.meta.env": "{}" },
    loader: { ".css": "empty" },
    write: false,
  });
  const { freshProgress } = await import(
    `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
  );
  const save = freshProgress("normal");
  save.armoryMigration = 1;
  save.missions["1:normal"] = [true, false, false];
  return JSON.stringify(save);
}

export async function chooseStarter(page, id, press = click) {
  await settle(page);
  await press(page.locator(`[data-bd="starter-pick"][data-id="${id}"]`));
  await press(page.locator('[data-bd="starter-confirm"]'));
}
