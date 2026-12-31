// 配信版（vite preview・4173）だけを確かめる。今のソースから作った本番ビルドでなければ始めない。
// 合成した旧保存と、実際のST1初勝利の保存は、券の枚数も案内も違うため別の場合として確かめる。
import { chromium, expect } from "@playwright/test";
import fs from "node:fs";
import {
  sourceFingerprint,
  verifyBuildIdentity,
  verifyServedEntry,
} from "./build-identity.mjs";
import { expectBuddySkillOnScreen } from "./buddy-skill-check.mjs";
import {
  failureNote,
  guardPage,
  keepFailureScreen,
  localOnlyArgs,
  productionTarget,
  redact,
} from "./local-test-guard.mjs";
import {
  chooseStarter,
  expectStoppingGuide,
  lobby,
  lobbyReady,
  openFromMenu,
  passTitle,
  PROGRESS_KEY,
  REAL_AUDIO,
  settle,
  stage1ClearedSave,
  TUTORIAL_KEY,
} from "./first-loop-helpers.mjs";

/** 開発版の検査が残した、実際の初勝利の保存。今のソースで取ったものだけを使う。 */
function realVictorySave() {
  const file =
    "dist-validation/first-ten-minutes/after-victory/real-victory-save.json";
  let saved;
  try {
    saved = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    throw Error(
      "実際のST1初勝利の保存がありません。check-first-victory.mjs を先に合格させてください",
    );
  }
  if (
    saved.kind !== "real-stage1-victory" ||
    saved.source !== sourceFingerprint() ||
    saved.tickets !== 2 ||
    !(saved.skill?.hits > 0 && saved.skill.expectedLoss > 0)
  )
    throw Error(
      "実際のST1初勝利の保存が今のソースのものではありません。check-first-victory.mjs をやり直してください",
    );
  return saved;
}

const identity = verifyBuildIdentity();
// 対象は毎回明示する。開発版の5196や公開版は、起動前に拒否する。
if (!process.env.ORIGIN)
  throw Error("ORIGIN に配信版の確認先（http://127.0.0.1:4173）を指定してください");
const target = productionTarget(process.env.ORIGIN, identity.files);
await verifyServedEntry(target);
const victory = realVictorySave();
const cases = [
  {
    name: "old-save",
    label: "合成した旧保存（ST1クリア・券0・案内の記録なし）",
    storage: { [PROGRESS_KEY]: await stage1ClearedSave() },
    tickets: 0,
    stoppingGuide: true,
  },
  {
    name: "real-victory",
    label: "実際のST1初勝利の保存（券2・音声案内済み）",
    storage: {
      [PROGRESS_KEY]: victory.progress,
      [TUTORIAL_KEY]: victory.tutorial,
    },
    tickets: 2,
    stoppingGuide: false,
  },
];

const out = "dist-validation/buddy-production";
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  channel: "msedge",
  args: ["--use-angle=d3d11", ...localOnlyArgs(target)],
});
const results = [],
  errors = [];
let page, guard;
try {
  for (const [width, height] of [
    [844, 390],
    [640, 360],
  ])
    for (const entry of cases) {
      page = await browser.newPage({
        viewport: { width, height },
        serviceWorkers: "block",
      });
      page.setDefaultTimeout(60000);
      page.on("pageerror", (e) => errors.push(redact(e.message)));
      // 初回会敵は敵種ごとに入る。各操作の前に既存のスキップを実操作する。
      await page.addLocatorHandler(page.locator("#pt-intro-skip"), async () => {
        await page.locator("#pt-intro-skip").click();
      });
      await page.addInitScript((storage) => {
        localStorage.setItem("swarm-front-player-name-v1", "公開バディ検証");
        for (const [key, value] of Object.entries(storage))
          if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      }, entry.storage);
      guard = await guardPage(page, target);
      await page.goto(target.origin, { timeout: 120000 });
      const tap = async (selector) => {
        await settle(page);
        await page.locator(selector).click();
      };
      const shot = async (name) => {
        await settle(page);
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        await page.screenshot({
          path: `${out}/${width}-${entry.name}-${name}.png`,
        });
      };
      // 開発版だけにある入口が、配信版に出ていないこと。
      expect(
        await page.evaluate(() => [
          "__playtest" in window,
          "swarmBuddyReview" in window,
          !!document.querySelector('script[src*="/@vite/"]'),
        ]),
      ).toEqual([false, false, false]);
      await passTitle(page);
      await lobbyReady(page);
      if (entry.stoppingGuide) {
        await lobby(page).locator('.z5card[data-open="scr-formation"]').click();
        await tap("#pt-base-buddy");
      } else {
        // 実際の初勝利の続きは、ロビーの「次へ」がそのまま相棒選びを指す。
        await expect(lobby(page).locator(".next-op .no-name")).toHaveText(
          "バディを選ぶ",
        );
        await lobby(page).locator(".next-op").click();
      }
      // 実戦に出せる既存7体だけが選べる。ロビー展示の34体は混ざらない。
      await expect(page.locator('[data-bd="starter-pick"]')).toHaveCount(7);
      await shot("starter");
      await chooseStarter(page, "tatara");
      if (!entry.stoppingGuide) {
        // 選んだ後は、次の作戦（ST2）の出撃準備へ進む。招集画面へは基地から入り直す。
        await page.locator("#pt-start:visible").first().waitFor();
        expect(await page.locator("#pt-stage").inputValue()).toBe("2");
        await openFromMenu(page, "base");
        await tap("#pt-base-buddy");
      }
      await expect(page.locator("#bd-detail-name")).toContainText("同行中");
      await tap("#bd-tab-recruit");
      // 券の枚数は保存どおり。0枚では引けず、初勝利の2枚なら引ける（ここでは引かない）。
      const draw = page.locator('[data-bd="draw"]');
      if (entry.tickets) {
        await expect(draw).toBeEnabled();
        await expect(draw).toHaveText("1回招集する");
      } else {
        await expect(draw).toBeDisabled();
        await expect(draw).toContainText("足りません");
      }
      const saved = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).buddies,
        PROGRESS_KEY,
      );
      expect(saved.tickets).toBe(entry.tickets);
      expect(saved.selected).toBe("tatara");
      const odds = (await page.locator(".bd-percent").allInnerTexts()).map(
        (t) => Number.parseFloat(t),
      );
      expect(odds).toHaveLength(7);
      expect(Math.abs(odds.reduce((a, b) => a + b, 0) - 100)).toBeLessThan(1);
      await shot("recruit");
      await openFromMenu(page, "gear");
      await expect(page.locator("#pt-stage")).toHaveValue("2");
      await tap("#pt-start");
      console.log(`${width} ${entry.name}: 出撃準備`);
      await page
        .getByRole("button", { name: "タップで戦場へ" })
        .click({ timeout: 120000 });
      // 案内の記録が無い旧保存だけ、停止ダイアログが出る。配信版の時間は相棒のチャージで見る。
      const guide = entry.stoppingGuide
        ? await expectStoppingGuide(page)
        : null;
      await page.locator(".operation-cue").waitFor({ state: "detached" });
      const skill = await expectBuddySkillOnScreen(page);
      await expect(page.locator("#pt-tutorial-skip")).toHaveCount(0);
      console.log(`${width} ${entry.name}: 固有スキルの発動と再使用待ち`);
      const glyph = await page.locator("#buddy").evaluate((button) => {
        const b = button.getBoundingClientRect(),
          g = button.querySelector(".bd-skill-icon").getBoundingClientRect();
        return { button: b.width, glyphWidth: g.width, glyphHeight: g.height };
      });
      expect(glyph.button).toBeGreaterThanOrEqual(44);
      expect(glyph.glyphWidth / glyph.button).toBeCloseTo(0.56, 1);
      expect(glyph.glyphHeight / glyph.button).toBeCloseTo(0.56, 1);
      await shot("battle");
      await tap("#pause");
      await tap("#pt-retire");
      await tap("#pt-confirm");
      await expect(page.locator("#buddy")).toBeHidden();
      // リタイアは初クリアではないため、主ボタンは「装備変更・再出撃」のまま。
      await expect(page.locator("#pt-result-retry")).toContainText("再出撃");
      await tap("#pt-result-retry");
      await settle(page);
      await openFromMenu(page, "base");
      await tap("#pt-base-buddy");
      await expect(page.locator("#bd-detail-name")).toContainText("同行中");
      results.push({
        case: entry.name,
        label: entry.label,
        width,
        height,
        tickets: entry.tickets,
        stoppingGuide: guide,
        skill,
        glyph,
        retireHidden: true,
        selectionKept: true,
        devEntryAbsent: true,
        network: await guard.finish(),
      });
      console.log(JSON.stringify(results.at(-1)));
      await page.close();
      page = null;
    }
  expect(errors).toEqual([]);
} catch (error) {
  errors.push(failureNote(error));
  if (page && keepFailureScreen())
    await page.screenshot({ path: out + "/failure.png" }).catch(() => {});
  process.exitCode = 1;
  console.error(errors.at(-1));
} finally {
  fs.writeFileSync(
    out + "/results.json",
    JSON.stringify(
      {
        origin: target.origin,
        browser: browser.version(),
        build: {
          kind: identity.kind,
          head: identity.head,
          builtAt: identity.builtAt,
          source: identity.source,
          files: Object.keys(identity.files).length,
        },
        skillEffect:
          "敵の体力への効果は、同じソースの開発版（check-first-victory）で確認。配信版は表示だけ。",
        realAudio: REAL_AUDIO,
        conditions:
          "隔離保存。旧保存は合成、初勝利は開発版で実際に戦って得た保存。所持/HP/敵/時間や配信JSの変更なし。外部通信は遮断。通常ソロ操作。",
        networkAtEnd: guard?.summary(),
        results,
        errors,
      },
      null,
      2,
    ),
  );
  await browser.close();
}
