import { chromium, errors as playwrightErrors, expect } from "@playwright/test";
import fs from "node:fs";
const origin = process.env.ORIGIN ?? "http://127.0.0.1:5196";
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
  throw Error("Local fixture only");
const out = "dist-validation/buddy-charge-game";
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.TEST_BROWSER_CHANNEL ?? "chrome",
  args: ["--use-angle=d3d11"],
});
const results = [],
  errors = [];
let currentPage, currentKind;
try {
  for (const kind of ["tatara", "yosuga", "tobari", "oriha"]) {
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 },
      serviceWorkers: "block",
    });
    currentPage = page;
    currentKind = kind;
    console.log("開始: " + kind);
    page.setDefaultTimeout(60000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/buddy-seed", (r) =>
      r.fulfill({ contentType: "text/html", body: "<html></html>" }),
    );
    await page.goto(origin + "/buddy-seed");
    await page.evaluate(async (kind) => {
      const { freshProgress, newSaveKey } =
        await import("/src/client/progression-save.ts");
      const { freshBuddyProgress, chooseStarterBuddy } =
        await import("/src/shared/buddy-progression.ts");
      const { ENEMY_REPORT_NAMES } =
        await import("/src/shared/enemy-identity.ts");
      const s = freshProgress("normal");
      s.buddies = chooseStarterBuddy(freshBuddyProgress(), kind);
      s.encounters = Object.fromEntries(
        Object.keys(ENEMY_REPORT_NAMES).map((id) => [id, "solo"]),
      );
      localStorage.setItem(newSaveKey("normal"), JSON.stringify(s));
      localStorage.setItem("swarm-front-player-name-v1", "バディ戦闘検証");
    }, kind);
    for (const [file, extra] of [
      [
        "render.ts",
        "const r=Renderer.prototype.render;Renderer.prototype.render=function(...a){if(a[0]){window.testWorld=a[0];window.testView=this;if(a[0].players[0])a[0].players[0].safe=999;}return r.apply(this,a)};",
      ],
      [
        "input.ts",
        "const r=Controls.prototype.read;Controls.prototype.read=function(...a){window.testControls=this;return r.apply(this,a)};",
      ],
    ]) {
      await page.route(
        new RegExp("/src/client/" + file.replace(".", "\\.") + "(?:\\?.*)?$"),
        async (route) => {
          const response = await route.fetch();
          await route.fulfill({
            response,
            body: (await response.text()) + "\n" + extra,
          });
        },
      );
    }
    await page.goto(origin + "/", { timeout: 120000 });
    const tap = async (sel) => {
      await page.waitForFunction(
        () => !document.querySelector(".split-shutter,.menu-route-shutter"),
      );
      await page.locator(sel).click();
    };
    await tap(".title-entry-start");
    await tap("#solo");
    await tap('[data-operation="advance"]');
    if (await page.locator("#pt-confirm").count()) await tap("#pt-confirm");
    await page
      .locator("#pt-offer-later:visible, #pt-start:visible")
      .first()
      .waitFor();
    if (await page.locator("#pt-offer-later").isVisible())
      await tap("#pt-offer-later");
    await tap("#pt-start");
    await page
      .getByRole("button", { name: "タップで戦場へ" })
      .click({ timeout: 120000 });
    await expect(page.locator("#controls")).toBeVisible({ timeout: 120000 });
    const combatGuideAppeared = await page
      .locator("#pt-tutorial-skip")
      .waitFor({ state: "visible", timeout: 30000 })
      .then(() => true)
      .catch((error) => {
        if (error instanceof playwrightErrors.TimeoutError) return false;
        throw error;
      });
    if (combatGuideAppeared) await tap("#pt-tutorial-skip");
    console.log("戦闘開始: " + kind);
    await page.waitForFunction(
      () =>
        window.testWorld?.phase === "battle" &&
        window.testView?.buddies?.entries.get("solo")?.model,
    );
    await page.locator(".operation-cue").waitFor({ state: "detached" });
    // 1. 入力なしで自動チャージが進む（chargeCycleStartedAt 起点に段階が上がる）。
    const chargeOf = () =>
      page.evaluate(async () => {
        const { buddyChargeState } =
          await import("/src/shared/buddy-combat.ts");
        const w = window.testWorld,
          b = w.buddies.entries.solo;
        return {
          time: w.time,
          chargeCycleStartedAt: b.chargeCycleStartedAt,
          ...buddyChargeState(b, w.time),
          lastSkillAt: b.lastSkillAt,
          skillPending: b.skillPending,
          skillStartedAt: b.skillStartedAt,
          skillStage: b.skillStage,
          heldCharge: "skillCharge" in b || "skillReadyAt" in b,
          label: document.querySelector(".bd-skill-btn .bd-skill-sec")
            ?.textContent,
        };
      });
    const autoStart = await chargeOf();
    expect(Number.isFinite(autoStart.chargeCycleStartedAt)).toBe(true);
    expect(autoStart.heldCharge).toBe(false);
    await page.waitForFunction(
      (t) => window.testWorld.time > t + 0.5,
      autoStart.time,
    );
    const autoLater = await chargeOf();
    expect(autoLater.chargeCycleStartedAt).toBe(autoStart.chargeCycleStartedAt);
    expect(autoLater.stage + autoLater.progress).toBeGreaterThan(
      autoStart.stage + autoStart.progress,
    );
    expect(autoLater.lastSkillAt).toBe(-1);
    // 待ち時間短縮：2段階分（8秒×2＋α）を評価内で早送りする。
    const before = await page.evaluate(() => {
      const w = window.testWorld,
        p = w.players[0],
        b = w.buddies.entries.solo;
      p.hp = 40;
      p.safe = 999;
      b.chargeCycleStartedAt = w.time - 16.1;
      return { hp: p.hp, time: w.time, kind: b.buddyId };
    });
    await page.waitForFunction(
      () =>
        document.querySelector(".bd-skill-btn .bd-skill-sec")?.textContent ===
        "2",
    );
    const charged = await chargeOf();
    expect(charged.stage).toBe(2);
    expect(charged.label).toBe("2");
    // 2. 短押し（KeyG は keydown の瞬間に送られる）で溜まった段階を全部解放。
    await page.keyboard.down("KeyG");
    await page.waitForTimeout(80);
    await page.keyboard.up("KeyG");
    await page.waitForFunction(
      (t) =>
        window.testWorld.buddies.entries.solo.skillPending === true &&
        window.testWorld.buddies.entries.solo.skillStartedAt >= t,
      before.time,
    );
    const windup = await page.evaluate(() => ({
      ...window.testWorld.buddies.entries.solo,
    }));
    expect(windup.skillPending).toBe(true);
    expect(windup.skillStage).toBe(2);
    expect(windup.chargeCycleStartedAt).toBe(windup.skillStartedAt);
    expect(windup.lastSkillAt).toBe(-1);
    // 5. 発動直後（段階0）の再押下では二重発動しない。
    await page.keyboard.down("KeyG");
    await page.waitForTimeout(80);
    await page.keyboard.up("KeyG");
    await page.waitForFunction(
      () => window.testWorld.buddies.entries.solo.lastSkillAt >= 0,
    );
    const active = await page.evaluate(() => {
      const w = window.testWorld;
      return {
        buddy: structuredClone(w.buddies),
        motion: window.testView.buddies.entries.get("solo").motion,
      };
    });
    const cast = active.buddy.entries.solo;
    expect(cast.buddyId).toBe(kind);
    expect(cast.skillStartedAt).toBe(windup.skillStartedAt);
    expect(cast.chargeCycleStartedAt).toBe(windup.chargeCycleStartedAt);
    expect(cast.lastSkillAt + 1e-8).toBeGreaterThanOrEqual(windup.skillImpactAt);
    expect(cast.lastSkillAt - cast.skillStartedAt).toBeGreaterThanOrEqual(
      kind === "tatara" ? 0.64 : 0.34,
    );
    for (const [width, height] of [
      [844, 390],
      [640, 360],
    ]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({ path: `${out}/${kind}-${width}.png` });
    }
    if (kind === "yosuga") {
      await page.waitForFunction(
        () =>
          window.testWorld.time >
          window.testWorld.buddies.entries.solo.lastSkillAt + 5,
      );
      const hp = await page.evaluate(() => window.testWorld.players[0].hp);
      expect(hp).toBeGreaterThan(40);
    }
    const retryTime = await page.evaluate(() => {
      const w = window.testWorld;
      w.players[0].hp = 40;
      w.buddies.entries.solo.chargeCycleStartedAt = w.time; // 段階0から
      window.testControls.activateBuddySkill();
      return w.time;
    });
    await page.waitForFunction(
      (t) => window.testWorld.time > t + 0.1,
      retryTime,
    );
    const retry = await chargeOf();
    expect(retry.lastSkillAt).toBe(cast.lastSkillAt);
    expect(retry.skillStartedAt).toBe(cast.skillStartedAt);
    expect(retry.skillPending).toBe(false);
    // 3. 長押ししても何も溜まらない・発動しない（保持チャージは存在しない）。
    const skill = page.locator(".bd-skill-btn");
    const box = await skill.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const holdStart = await chargeOf();
    await page.mouse.down();
    await page.waitForTimeout(2100);
    const holding = await chargeOf();
    await page.mouse.up();
    await page.waitForTimeout(200);
    const released = await chargeOf();
    for (const s of [holding, released]) {
      expect(s.lastSkillAt).toBe(cast.lastSkillAt);
      expect(s.skillStartedAt).toBe(cast.skillStartedAt);
      expect(s.skillPending).toBe(false);
      expect(s.heldCharge).toBe(false);
      expect(s.chargeCycleStartedAt).toBe(holdStart.chargeCycleStartedAt);
      expect(s.stage).toBe(0);
    }
    // 段階が溜まった状態の長押し：押した瞬間に1回だけ発動し、押し続けても増えない。
    const stagedTime = await page.evaluate(() => {
      const w = window.testWorld;
      w.players[0].hp = 40;
      w.buddies.entries.solo.chargeCycleStartedAt = w.time - 16.1;
      return w.time;
    });
    await page.waitForFunction(
      () =>
        document
          .querySelector(".bd-skill-btn")
          ?.getAttribute("aria-disabled") === "false",
    );
    await page.mouse.down();
    await page.waitForFunction(
      (t) => window.testWorld.buddies.entries.solo.lastSkillAt > t,
      cast.lastSkillAt,
    );
    await page.waitForTimeout(2100);
    const longHold = await chargeOf();
    await page.mouse.up();
    await page.waitForTimeout(200);
    const longCast = await chargeOf();
    expect(longHold.skillStage).toBe(2);
    expect(longHold.skillStartedAt).toBeGreaterThanOrEqual(stagedTime);
    expect(longCast.skillStartedAt).toBe(longHold.skillStartedAt);
    expect(longCast.lastSkillAt).toBe(longHold.lastSkillAt);
    expect(longCast.chargeCycleStartedAt).toBe(longHold.skillStartedAt);
    expect(longCast.heldCharge).toBe(false);
    await tap("#pause");
    await tap("#pt-retire");
    await tap("#pt-confirm");
    await page.waitForFunction(
      () => window.testView.buddies.entries.size === 0,
    );
    results.push({
      kind,
      before,
      autoStart,
      autoLater,
      charged,
      windup,
      active,
      retry,
      holding,
      released,
      longHold,
      longCast,
      retireCleared: true,
    });
    console.log("成功: " + kind);
    await page.close();
    currentPage = null;
  }
  expect(errors).toEqual([]);
  console.log(JSON.stringify({ conditions: results.length, errors }));
} catch (error) {
  errors.push({
    kind: currentKind,
    error: String(error),
    state: await currentPage
      ?.evaluate(() => ({
        phase: window.testWorld?.phase,
        buddies: window.testWorld?.buddies,
        visuals: window.testView?.buddies
          ? [...window.testView.buddies.entries].map(([id, e]) => ({
              id,
              model: !!e.model,
              error: e.error,
            }))
          : null,
        body: document.body.className,
      }))
      .catch(() => null),
  });
  if (currentPage)
    await currentPage
      .screenshot({ path: out + "/failure.png" })
      .catch(() => {});
  throw error;
} finally {
  fs.writeFileSync(
    out + "/results.json",
    JSON.stringify({ results, errors }, null, 2),
  );
  await browser.close();
}
