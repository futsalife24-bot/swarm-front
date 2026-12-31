import { createServer } from "vite";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { sourceFingerprint } from "./build-identity.mjs";
import { expectBuddySkillInWorld } from "./buddy-skill-check.mjs";
import {
  chooseStarter,
  expectVoiceGuidedStart,
  openFromMenu,
  openGear,
  passTitle,
  PROGRESS_KEY,
  REAL_AUDIO,
  settle,
  sortie,
  sourceHead,
  startNew,
  startPilot,
  stopPilot,
  TUTORIAL_KEY,
} from "./first-loop-helpers.mjs";
import {
  failureNote,
  guardPage,
  keepFailureScreen,
  localOnlyArgs,
  ownServer,
  redact,
} from "./local-test-guard.mjs";

const phase = process.argv.includes("--baseline") ? "before" : "after";
const out = `dist-validation/first-ten-minutes/${phase}-victory`;
fs.mkdirSync(out, { recursive: true });
const record = {
  startedAt: new Date().toISOString(),
  head: sourceHead(),
  humanParticipants: 0,
  fixture: false,
  defaultEquipment: true,
  viewport: { width: 844, height: 390 },
  realAudio: REAL_AUDIO,
  samples: [],
  passed: false,
};
// 配信版の検査が使う、実際の初勝利の保存。途中で失敗した回の古い保存を残さない。
const victorySave = `${out}/real-victory-save.json`;
fs.rmSync(victorySave, { force: true });
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, strictPort: true },
});
await server.listen();
const target = ownServer(server);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=d3d11", ...localOnlyArgs(target)],
});
const page = await browser.newPage({
  viewport: record.viewport,
  serviceWorkers: "block",
});
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (e) => errors.push(redact(e.message)));
let guard;
try {
  guard = await guardPage(page, target);
  await page.goto(target.origin);
  await startNew(page, { name: "通常入力検証" });
  await openGear(page);
  assert.equal(await page.locator("#pt-stage").inputValue(), "1");
  await sortie(page);
  record.voiceGuidedStart = await expectVoiceGuidedStart(page);
  const firstRun = await page.evaluate(() => window.__playtest.world.run);
  // State reads are cloned diagnostics; only normal input events affect combat.
  await startPilot(page);
  const deadline = Date.now() + 600000;
  let nextSample = 0;
  let lastTime = -1,
    lastAdvance = Date.now();
  while (Date.now() < deadline) {
    if (await page.locator("#pt-intro-skip").isVisible())
      await page.locator("#pt-intro-skip").click();
    const s = await page.evaluate((run) => {
      const s = window.__playtest;
      return {
        screen: s.screen,
        sameRun: s.world?.run === run,
        stoppingGuide: !!document.querySelector("#pt-tutorial-skip"),
        time: s.world?.time,
        hp: s.world?.players[0].hp,
        kills: s.world?.totalKills,
        wave: s.world?.wave,
        phase: s.world?.phase,
        paused: s.paused,
        modalCount: s.modalCount,
        encounter: s.encounterActive,
        hidden: document.hidden,
        dialog: !!document.querySelector("dialog[open]"),
      };
    }, firstRun);
    // 初戦の最後まで、同じ戦闘のまま、旧来の停止ダイアログが一度も出ない。
    assert(s.sameRun, "初戦の途中で別の戦闘に入れ替わった");
    assert(!s.stoppingGuide, "音声案内の初戦に停止ダイアログが出た");
    assert(Number.isFinite(s.time), "初戦の途中で戦闘時間を読めなくなった");
    if (Date.now() > nextSample) {
      record.samples.push(s);
      console.log(JSON.stringify(s));
      nextSample = Date.now() + 15000;
    }
    if (s.screen === "collection") {
      record.victory = s;
      break;
    }
    if (s.time !== lastTime) {
      lastTime = s.time;
      lastAdvance = Date.now();
    }
    assert(
      Date.now() - lastAdvance < 30000,
      `Combat stalled: ${JSON.stringify({ ...s, errors })}`,
    );
    assert.notEqual(s.screen, "down", `Pilot defeated: ${JSON.stringify(s)}`);
    await page.waitForTimeout(250);
  }
  assert(record.victory, "Normal input pilot must reach collection");
  await stopPilot(page);
  await page.screenshot({ path: `${out}/victory.png` });
  await page.locator("#pt-end-collection").click();
  if (await page.locator("#pt-confirm").isVisible())
    await page.locator("#pt-confirm").click();
  await page.locator("#pt-result-retry").waitFor();
  await page.screenshot({ path: `${out}/result.png` });
  const reward = await page.evaluate(
    () => window.__playtest.save.result.weapons[0].id,
  );
  // 相棒を選ぶ前の、実際の初勝利の保存。配信版の検査がこの続きから始める。
  const victory = await page.evaluate(
    ([progress, tutorial]) => ({
      progress: localStorage.getItem(progress),
      tutorial: localStorage.getItem(tutorial),
      run: window.__playtest.save.result.run,
      tickets: window.__playtest.save.buddies?.tickets ?? null,
    }),
    [PROGRESS_KEY, TUTORIAL_KEY],
  );
  assert.equal(victory.run, firstRun, "戦果は、いま戦った初戦のもの");
  assert.equal(victory.tickets, 2, "初勝利で募集券2枚を受け取る");
  // 外部は遮断済み。相棒の選択は、クラウドも補給も無しで主ボタンから進む。
  await settle(page);
  assert.match(
    await page.locator("#pt-result-retry").innerText(),
    /最初のバディを選ぶ/,
  );
  await page.locator("#pt-result-retry").click();
  await chooseStarter(page, "tatara");
  await page.locator("#pt-start:visible").first().waitFor();
  await settle(page);
  assert.equal(await page.locator("#pt-stage").inputValue(), "2");
  await page.screenshot({ path: `${out}/next-operation.png` });
  await page.locator('[data-gear-slot="1"]').click();
  await page.locator(`[data-row="${reward}"] [data-detail]`).click();
  await openFromMenu(page, "title");
  await page.reload();
  await passTitle(page);
  await openGear(page);
  assert.equal(await page.locator("#pt-stage").inputValue(), "2");
  await sortie(page);
  await page.waitForFunction(() => window.__playtest.screen === "battle");
  const redeployed = await page.evaluate(() => {
    const { world, save } = window.__playtest;
    return {
      stage: world.solo.stage,
      weapon: world.players[0].weapons[1].id,
      buddies: JSON.stringify(world.buddies ?? null),
      supply: save.receipts.filter((r) => r.startsWith("supply:")).length,
    };
  });
  assert.equal(redeployed.stage, 2);
  assert.equal(redeployed.weapon, reward);
  assert.match(redeployed.buddies, /"tatara"/);
  assert.equal(redeployed.supply, 0);
  await page.screenshot({ path: `${out}/redeploy.png` });
  // 選んだ相棒の固有スキルを、実際のST2で使う。
  await page.locator(".operation-cue").waitFor({ state: "detached" });
  record.skill = await expectBuddySkillInWorld(page);
  assert.deepEqual(errors, []);
  record.equippedReward = reward;
  record.redeployedStage = redeployed.stage;
  record.source = sourceFingerprint();
  await guard.finish();
  record.passed = true;
  fs.writeFileSync(
    victorySave,
    JSON.stringify(
      {
        kind: "real-stage1-victory",
        source: record.source,
        run: victory.run,
        tickets: victory.tickets,
        skill: record.skill,
        progress: victory.progress,
        tutorial: victory.tutorial,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS normal input victory, rewards, buddy, equip, reload, ST2 redeploy and buddy skill",
  );
} catch (e) {
  record.failure = failureNote(e);
  if (keepFailureScreen())
    await page.screenshot({ path: `${out}/failure.png` }).catch(() => {});
  process.exitCode = 1;
  console.error(record.failure);
} finally {
  record.network = guard?.summary();
  record.pageErrors = errors;
  record.finishedAt = new Date().toISOString();
  fs.writeFileSync(`${out}/checks.json`, JSON.stringify(record, null, 2));
  await browser.close();
  await server.close();
}
