// ST3クリア後の4つの道を、同じ戦果から別々の新しい端末で始め、実画面の操作で最後まで確かめる。
//   workshop … 工房直行 → その場で実際の強化 → 再起動 → 生存（あとで） → 強化した武器でST4へ実際に出撃
//   browse   … 工房を開いて戻るだけ → 強化済みにならない
//   later    … あとで → 記録 → 通常のST4へ実際に出撃
//   retry    … 同じ面の再出撃 → ST3・同じ難易度で実際に出撃 → 「あとで」と記録しない
// ST1〜3の勝利は実際の保存処理を通した合成で、戦闘の勝敗や人の理解度の確認ではない。
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  failureNote,
  guardPage,
  keepFailureScreen,
  localOnlyArgs,
  ownServer,
  redact,
} from "./local-test-guard.mjs";
import {
  expectStoppingGuide,
  lobby,
  lobbyReady,
  openGear,
  passTitle,
  settle,
  sortie,
  sourceHead,
  startNew,
} from "./first-loop-helpers.mjs";

const out = "dist-validation/first-loop";
fs.mkdirSync(out, { recursive: true });
const record = {
  startedAt: new Date().toISOString(),
  head: sourceHead(),
  humanParticipants: 0,
  victories: "synthetic results through real persistence, no pickups",
  cases: [],
  passed: false,
};
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, strictPort: true },
});
await server.listen();
const target = ownServer(server);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=d3d11", ...localOnlyArgs(target)],
});
let page, guard;

/** 1つの道で使う画面操作。道ごとに新しい端末（コンテキスト）を渡す。 */
function screenTools(page, width, name) {
  return {
    page,
    shot: (step) =>
      page.screenshot({ path: `${out}/${width}-${name}-${step}.png` }),
    guide: async () => {
      const card = lobby(page).locator(".next-op");
      return {
        heading: await card.locator(".no-en").innerText(),
        label: await card.locator(".no-name").innerText(),
        note: await card.locator(".no-sub").innerText(),
      };
    },
    tapGuide: () => lobby(page).locator(".next-op").click(),
    progress: () =>
      page.evaluate(async () => {
        const { loadProgress } = await import("/src/client/progression-save.ts");
        const { readLoopActs } = await import("/src/client/loop-guide.ts");
        const save = loadProgress("normal");
        return {
          powder: save.powder,
          coins: save.coins,
          levels: Object.fromEntries(
            save.inventory.map((w) => [w.id, w.level ?? 1]),
          ),
          acts: readLoopActs(save),
        };
      }),
    restart: async () => {
      await page.reload();
      await passTitle(page);
      await lobbyReady(page);
    },
    /** 出撃準備で選ばれている面と難易度。 */
    operation: async () => {
      await page.locator("#pt-start:visible").first().waitFor();
      await settle(page);
      return [
        await page.locator("#pt-stage").inputValue(),
        await page.locator("#pt-difficulty").inputValue(),
      ];
    },
    /** 実際に戦場へ入り、始まった戦闘の面と難易度を返す。 */
    enterBattle: async () => {
      await sortie(page);
      // 初戦をまだ行っていない端末なので、停止ダイアログの経路に入る。
      await expectStoppingGuide(page);
      return page.evaluate(() => {
        const { world, screen } = window.__playtest;
        return {
          screen,
          stage: world.solo.stage,
          difficulty: world.solo.difficulty,
          phase: world.phase,
        };
      });
    },
    retire: async () => {
      const deadline = Date.now() + 30000;
      while (
        !(await page.evaluate(() => window.__playtest.paused)) &&
        Date.now() < deadline
      ) {
        const skip = page.locator("#pt-intro-skip");
        if (await skip.isVisible())
          await skip.click({ timeout: 2000 }).catch(() => {});
        await page
          .locator("#pause")
          .click({ timeout: 500 })
          .catch(() => {});
      }
      await page.locator("#pt-retire").click();
      await page.locator("#pt-confirm").click();
      await page.locator('body[data-screen="result"]').waitFor();
      await settle(page);
    },
  };
}

/** 新規開始から、ST3の戦果画面まで。3つの道で同じ内容になる。 */
async function reachStage3Result(page) {
  await startNew(page, { name: "一周検証" });
  await page.evaluate(async () => {
    const m = await import("/src/client/progression-save.ts");
    const { chooseStarterBuddy, freshBuddyProgress } = await import(
      "/src/shared/buddy-progression.ts"
    );
    let save = m.loadProgress("normal");
    for (const stage of [1, 2, 3]) {
      save = m.grantResult(
        save,
        {
          run: `first-loop-${stage}`,
          buddyId: save.buddies?.selected ?? null,
          stage,
          difficulty: "normal",
          win: true,
          time: 90,
          kills: 20,
          missions: [true, true, true],
          weapons: [],
          collected: 0,
        },
        () => 0.5,
      );
      save = m.prepareChoice(save, () => 0.5);
      // ST3は受取り前で保存し、再起動すると戦果画面から始まるようにする。
      if (stage < 3) save = m.chooseReward(save, false);
      if (stage === 1)
        save.buddies = chooseStarterBuddy(
          save.buddies ?? freshBuddyProgress(),
          "tatara",
        );
    }
    m.persistProgress(save);
  });
  await page.reload();
  await passTitle(page);
  await page.locator('body[data-screen="result"]').waitFor();
  await settle(page);
}

/** ST3の戦果: 工房・次の作戦・同じ面の3つが、スクロールなしで押せる。 */
async function resultButtons(page, width, height) {
  const boxes = [];
  for (const [selector, label] of [
    ["#pt-result-retry", /工房で武器を強化/],
    ["#pt-result-loop-later", /あとで.*次の作戦.*4/],
    ["#pt-result-ftue-original", /装備変更・再出撃/],
  ]) {
    const button = page.locator(selector);
    assert.match(await button.innerText(), label);
    const box = await button.boundingBox();
    assert(
      box &&
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= width &&
        box.y + box.height <= height &&
        box.height >= 36,
      `${selector} が画面内に収まる`,
    );
    assert(
      boxes.every((b) => b.y + b.height <= box.y || box.y + box.height <= b.y),
      `${selector} が他のボタンと重ならない`,
    );
    // 押せる位置の最前面が、そのボタン自身であること。
    assert(
      await button.evaluate((node) => {
        const r = node.getBoundingClientRect();
        return node.contains(
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        );
      }),
      `${selector} が覆われていない`,
    );
    boxes.push(box);
  }
  return boxes;
}

const WORKSHOP_GUIDE = {
  heading: "最初の一周・次へ",
  label: "工房で武器強化",
  note: "武装片4",
};
const NO_ACTS = {
  upgraded: false,
  "workshop-later": false,
  "survival-later": false,
};

/** 工房を開いて戻るだけ: 強化していないため、案内も保存も変わらない。 */
async function browsePath(tools, before) {
  const { page, guide, tapGuide, progress, restart, shot } = tools;
  await page.locator("#pt-result-retry").click();
  await page.locator("#workshop-level").waitFor();
  await settle(page);
  await page.locator("#ui [data-menu-back]").click();
  await lobbyReady(page);
  assert.deepEqual(await guide(), WORKSHOP_GUIDE);
  assert.deepEqual(await progress(), before);
  // ロビーの案内からも、同じ工房へ入れる。
  await tapGuide();
  await page.locator("#pt-loop-open").click();
  await page.locator("#workshop-level").waitFor();
  await settle(page);
  await page.locator("#ui [data-menu-back]").click();
  await lobbyReady(page);
  await restart();
  assert.deepEqual(await guide(), WORKSHOP_GUIDE);
  const after = await progress();
  assert.deepEqual(after, before);
  await shot("1-unchanged");
  return { after };
}

/** 工房直行: 戦果の主ボタンから入った工房で、戻らずにそのまま1回強化する。 */
async function workshopPath(tools, before) {
  const { page, guide, tapGuide, progress, restart, shot } = tools;
  await page.locator("#pt-result-retry").click();
  await page.locator("#workshop-level").waitFor();
  await settle(page);
  await shot("1-workshop");
  const weapon = await page.locator("#workshop-weapon").inputValue();
  await settle(page);
  await page.locator("#workshop-level").click();
  await page.locator("#workshop-status").getByText("保存しました").waitFor();
  await shot("2-upgraded");
  const result = page.locator(".workshop-growth-result");
  if (await result.isVisible()) await result.click();
  await page.locator("#ui [data-menu-back]").click();
  await lobbyReady(page);
  await restart();
  const after = await progress();
  assert.equal(after.powder, 8);
  assert.deepEqual(after.levels, { ...before.levels, [weapon]: 2 });
  assert.deepEqual(after.acts, { ...NO_ACTS, upgraded: true });
  assert.equal((await guide()).label, "生存に挑戦");

  // Escで閉じただけでは記録せず、「あとで」を選んだ時だけ進む。
  await tapGuide();
  await page.locator("#pt-loop-later").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("#pt-loop-later").waitFor({ state: "detached" });
  assert.equal((await guide()).label, "生存に挑戦");
  await tapGuide();
  await page.locator("#pt-loop-later").click();
  await lobbyReady(page);
  assert.deepEqual(await guide(), {
    heading: "一周の案内を完了",
    label: "進撃 ST4へ",
    note: "あとで：生存",
  });
  await shot("3-complete");
  await restart();
  assert.equal((await guide()).heading, "一周の案内を完了");
  await tapGuide();
  assert.deepEqual(await tools.operation(), ["4", "normal"]);
  const equipped = await page.evaluate(
    () => window.__playtest.save.soldiers[0].equipped,
  );
  assert(equipped.includes(weapon), "案内した強化は装備中の武器に入る");
  await restart();
  assert.match((await guide()).heading, /進撃・次の作戦/);
  await openGear(page);
  // 強化した武器を持って、次の作戦へ実際に出撃する。
  assert.deepEqual(await tools.operation(), ["4", "normal"]);
  const battle = await tools.enterBattle();
  assert.deepEqual(battle, {
    screen: "battle",
    stage: 4,
    difficulty: "normal",
    phase: "battle",
  });
  assert(
    await page.evaluate(
      (id) =>
        window.__playtest.world.players[0].weapons.some(
          (w) => w.id === id && w.level === 2,
        ),
      weapon,
    ),
    "強化した武器が戦闘に入る",
  );
  await shot("4-stage4");
  await tools.retire();
  return { weapon, battle, after };
}

/** あとで: 本人の選択だけを記録し、通常のST4へ実際に出撃する。 */
async function laterPath(tools, before) {
  const { page, guide, tapGuide, progress, restart, shot } = tools;
  await page.locator("#pt-result-loop-later").click();
  assert.deepEqual(await tools.operation(), ["4", "normal"]);
  const chosen = await progress();
  assert.deepEqual(chosen, {
    ...before,
    acts: { ...NO_ACTS, "workshop-later": true },
  });
  const battle = await tools.enterBattle();
  assert.deepEqual(battle, {
    screen: "battle",
    stage: 4,
    difficulty: "normal",
    phase: "battle",
  });
  await shot("1-stage4");
  await tools.retire();
  await restart();
  // リタイアでは報酬が増えず、「あとで」の選択は再起動しても残る。
  assert.deepEqual(await progress(), chosen);
  assert.equal((await guide()).label, "生存に挑戦");
  await tapGuide();
  await page.locator("#pt-loop-later").click();
  await lobbyReady(page);
  assert.deepEqual(await guide(), {
    heading: "一周の案内を完了",
    label: "進撃 ST4へ",
    note: "あとで：強化・生存",
  });
  await shot("2-complete");
  return { battle, after: await progress() };
}

/** 同じ面の再出撃: ST3・同じ難易度で実際に出撃し、「あとで」とは記録しない。 */
async function retryPath(tools, before) {
  const { page, guide, progress, restart, shot } = tools;
  await page.locator("#pt-result-ftue-original").click();
  assert.deepEqual(await tools.operation(), ["3", "normal"]);
  assert.deepEqual(await progress(), before);
  const battle = await tools.enterBattle();
  assert.deepEqual(battle, {
    screen: "battle",
    stage: 3,
    difficulty: "normal",
    phase: "battle",
  });
  await shot("1-stage3");
  await tools.retire();
  await restart();
  const after = await progress();
  assert.deepEqual(after, before);
  assert.deepEqual(await guide(), WORKSHOP_GUIDE);
  await shot("2-guide");
  return { battle, after };
}

try {
  for (const [width, height] of [
    [844, 390],
    [667, 375],
  ])
    for (const [name, run] of [
      ["workshop", workshopPath],
      ["browse", browsePath],
      ["later", laterPath],
      ["retry", retryPath],
    ]) {
      page = await browser.newPage({
        viewport: { width, height },
        serviceWorkers: "block",
      });
      page.setDefaultTimeout(60000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(redact(e.message)));
      guard = await guardPage(page, target);
      await page.goto(target.origin);
      await reachStage3Result(page);
      const tools = screenTools(page, width, name);
      const boxes = await resultButtons(page, width, height);
      await tools.shot("0-result");
      const before = await tools.progress();
      assert.equal(before.powder, 12);
      assert.deepEqual(before.acts, NO_ACTS);
      const outcome = await run(tools, before);
      assert.deepEqual(errors, []);
      record.cases.push({
        path: name,
        width,
        height,
        before,
        ...outcome,
        resultButtons: boxes,
        network: await guard.finish(),
      });
      console.log(`${width}x${height} ${name}: PASS`);
      await page.close();
      page = null;
    }
  record.passed = true;
  console.log("PASS workshop upgrade, explicit later and same-stage retry");
} catch (e) {
  record.failure = failureNote(e);
  record.networkAtFailure = guard?.summary();
  if (keepFailureScreen())
    await page?.screenshot({ path: `${out}/failure.png` }).catch(() => {});
  process.exitCode = 1;
  console.error(record.failure);
} finally {
  record.finishedAt = new Date().toISOString();
  fs.writeFileSync(`${out}/checks.json`, JSON.stringify(record, null, 2));
  await browser.close();
  await server.close();
}
