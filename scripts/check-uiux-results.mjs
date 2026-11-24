// 結果の表示fixture。攻略達成や通常戦闘の証明には使わない。ローカル専用。
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs";
const [
  origin = "http://127.0.0.1:5186",
  out = "dist-validation/base-decks/results",
] = process.argv.slice(2);
const appOrigin = new URL(origin).origin;
const rewardId = "uiux-result-fixture-rifle";
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=d3d11"],
});
const records = [];
try {
  for (const [width, height] of [
    [844, 390],
    [667, 375],
  ])
    for (const reducedMotion of ["no-preference", "reduce"]) {
      const p = await b.newPage({
          viewport: { width, height },
          reducedMotion,
          serviceWorkers: "block",
        }),
        errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultNavigationTimeout(90_000);
      await p.route(
        (url) => url.origin !== appOrigin,
        (route) => route.abort("blockedbyclient"),
      );
      await p.route(
        /\/src\/client\/playtest-app\.ts(?:\?.*)?$/,
        async (route) => {
          const response = await route.fetch();
          await route.fulfill({
            response,
            body:
              (await response.text()) +
              `\nwindow.uiuxResultFixture = (win, weapon) => {
                world.enemies = [];
                world.drops = [];
                if (win) {
                  world.phase = "victory";
                  world.time = 43;
                  world.totalKills = 19;
                  world.solo.powderCollected = 14;
                  world.rewards.solo = [weapon];
                  victory();
                } else defeatChoice();
              };`,
          });
        },
      );
      await p.goto(`${origin}/?solo=1`, { waitUntil: "domcontentloaded" });
      await p.locator("#pt-start").waitFor();
      await p.evaluate(async () => {
        const m = await import("/src/client/progression-save.ts"),
          defs = await import("/src/shared/defs.ts");
        const s = m.freshProgress("normal");
        s.encounters = Object.fromEntries(
          Object.keys(defs.ENEMIES).map((id) => [id, "solo"]),
        );
        s.tutorials = [
          "growth",
          "accessories",
          "gear",
          "armory",
          "base",
          "battle",
          "result",
        ];
        localStorage.setItem(m.newSaveKey("normal"), JSON.stringify(s));
        localStorage.setItem("swarm-front-player-name-v1", "結果画面検証");
      });
      await p.reload({ waitUntil: "domcontentloaded" });
      const capture = async (name, selector) => {
        await p.locator(selector).waitFor();
        const metric = await p.locator(selector).evaluate((e) => {
          const r = e.getBoundingClientRect(),
            hit = document.elementFromPoint(
              r.x + r.width / 2,
              r.y + r.height / 2,
            );
          return {
            inside:
              r.x >= 0 &&
              r.y >= 0 &&
              r.right <= innerWidth + 1 &&
              r.bottom <= innerHeight + 1,
            hit: !!hit && (hit === e || e.contains(hit)),
          };
        });
        await p.screenshot({
          path: `${out}/${width}-${reducedMotion}-${name}.jpg`,
          quality: 80,
        });
        assert.ok(metric.inside && metric.hit, name);
        return metric;
      };
      const launch = async () => {
        await p.locator("#pt-start").click();
        await p.locator("#pt-enter").click({ timeout: 90000 });
        if (await p.locator("#pt-tutorial-skip").isVisible())
          await p.locator("#pt-tutorial-skip").click();
        await p.locator("#controls").waitFor();
      };
      await launch();
      const before = await p.evaluate(() => window.__playtest.save);
      await p.evaluate(async (id) => {
        const { makeWeapon } = await import("/src/shared/progression.ts");
        const weapon = makeWeapon(
          id,
          "rifle",
          2,
          { power: 3, reload: 2, range: 1, rate: 1 },
          false,
          window.__playtest.save.serial,
        );
        window.uiuxResultFixture(true, weapon);
      }, rewardId);
      await capture("collection", "#pt-end-collection");
      const collected = await p.evaluate(() => window.__playtest.save);
      await p.evaluate(() => {
        window.clearResultScreens = [];
        const observer = new MutationObserver((entries) => {
          window.clearResultScreens.push(
            ...entries.map((entry) => entry.oldValue),
            document.body.dataset.screen,
          );
        });
        observer.observe(document.body, {
          attributes: true,
          attributeOldValue: true,
          attributeFilter: ["data-screen"],
        });
      });
      await p.locator("#pt-end-collection").click();
      await p.getByRole("heading", { name: "戦果", exact: true }).waitFor();
      await capture("victory", "#pt-result-retry");
      const screens = await p.evaluate(() => window.clearResultScreens);
      assert.ok(screens.includes("result") && !screens.includes("choice"));
      assert.equal(await p.locator("#pt-normal-reward").count(), 0);

      const confirmed = await p.evaluate(() => window.__playtest.save);
      const receipt = confirmed.result;
      const gain = receipt.coins + receipt.firstCoins;
      assert.equal(receipt.choice, "normal");
      assert.equal(collected.result.choice, "pending");
      assert.equal(collected.coins - before.coins, gain);
      assert.equal(collected.powder - before.powder, receipt.powder);
      assert.equal(confirmed.coins, collected.coins);
      assert.equal(confirmed.powder, collected.powder);
      assert.deepEqual(confirmed.inventory, collected.inventory);
      assert.equal(
        confirmed.inventory.filter((w) => w.id === rewardId).length,
        1,
      );

      const summary = p.locator(".pt-summary");
      const summaryText = await summary.innerText();
      assert.match(summaryText, /43秒/);
      assert.match(summaryText, /19撃破/);
      assert.match(summaryText, /補給券 最大\+\d+枚（見込み）/);
      for (const [kind, amount] of [
        ["coins", gain],
        ["powder", receipt.powder],
      ]) {
        const frame = summary.locator(
          `[data-resource="${kind}"][data-purpose="gain"]`,
        );
        assert.ok(await frame.locator("svg").isVisible());
        assert.equal(
          await frame.locator(".resource-amount").innerText(),
          `+${amount}`,
        );
      }
      const progress = await p.locator(".pt-result > aside").innerText();
      assert.match(progress, /初達成/);
      assert.match(progress, /1✓/);
      assert.match(
        await p.locator(".pt-reward-notes").innerText(),
        /初回.*星.*最高到達.*週.*当日/,
      );
      assert.deepEqual(
        await p
          .locator(".pt-result .pt-weapon-head .pt-stat-inner > span")
          .allTextContents(),
        ["特殊効果", "威力", "装弾", "装填", "射程", "連射"],
      );
      const row = p.locator(`[data-row="${rewardId}"]`);
      assert.ok((await row.locator(".gear-rarity").innerText()).trim());
      assert.ok((await row.locator(".pt-identity b").innerText()).trim());
      assert.match(await row.locator(".gear-level").innerText(), /Lv\d+/);
      assert.equal(await row.locator(".pt-stat-inner > span").count(), 6);
      assert.ok(await row.locator("[data-lock] img").isVisible());
      const weaponList = p.locator(".pt-result .gear-weapon-list");
      const horizontalOverflow = await weaponList.evaluate(
        (list) => list.scrollWidth - list.clientWidth,
      );
      if (horizontalOverflow > 1) {
        assert.ok(width < 844, "844px以上で全性能列を表示");
        await weaponList.hover();
        await p.mouse.wheel(horizontalOverflow + 20, 0);
        await p.waitForFunction(() => {
          const list = document.querySelector(".pt-result .gear-weapon-list");
          return list.scrollLeft >= list.scrollWidth - list.clientWidth - 1;
        });
        const trailingColumnsVisible = await row.evaluate((weapon) => {
          const lock = weapon
            .querySelector("[data-lock]")
            .getBoundingClientRect();
          const stats = [...weapon.querySelectorAll(".pt-stat-inner > span")];
          return stats
            .slice(-2)
            .every(
              (stat) => stat.getBoundingClientRect().right <= lock.left + 1,
            );
        });
        assert.ok(trailingColumnsVisible, "横スクロールで射程・連射が見える");
        await p.screenshot({
          path: `${out}/${width}-${reducedMotion}-victory-stats.jpg`,
          quality: 80,
        });
      }

      const menuToggle = p.locator("[data-menu-toggle]");
      await menuToggle.click();
      assert.equal(await menuToggle.getAttribute("aria-expanded"), "true");
      await p.getByRole("button", { name: "メニューを閉じる" }).click();
      await p.waitForFunction(
        () =>
          document
            .querySelector("[data-menu-toggle]")
            ?.getAttribute("aria-expanded") === "false",
      );
      if (reducedMotion === "reduce") {
        await p.locator("[data-menu-back]").click();
        await p.locator("#solo").waitFor();
      } else {
        await p
          .getByRole("button", { name: "装備変更・再出撃", exact: true })
          .click();
        await p.locator("#pt-start").waitFor();
      }
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.locator("#pt-start").waitFor();
      const reloaded = await p.evaluate(() => window.__playtest.save);
      assert.equal(reloaded.coins, confirmed.coins);
      assert.equal(reloaded.powder, confirmed.powder);
      assert.deepEqual(reloaded.inventory, confirmed.inventory);
      await launch();
      await p.evaluate(() => window.uiuxResultFixture(false));
      await capture("down", "#pt-defeat");
      await p.locator("#pt-defeat").click();
      await p.getByRole("heading", { name: "敗北", exact: true }).waitFor();
      await capture("defeat", "[data-menu-back]");
      await p.locator("[data-menu-back]").click();
      assert.deepEqual(errors, []);
      records.push({
        width,
        height,
        reducedMotion,
        fixture: true,
        collection: true,
        victory: true,
        screens,
        coins: gain,
        powder: receipt.powder,
        horizontalOverflow,
        rewardsPreservedOnReload: true,
        navigation: reducedMotion === "reduce" ? "back" : "retry",
        down: true,
        defeat: true,
        errors,
      });
      await p.close();
    }
} finally {
  await b.close();
  fs.writeFileSync(`${out}/checks.json`, JSON.stringify(records, null, 2));
}
console.log(
  `${records.length}条件で回収から戦果へ直接遷移。報酬表示・再読み込み・共通ナビ・敗北を確認。`,
);
