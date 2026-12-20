import { test, expect } from "@playwright/test";

test.use({ hasTouch: true, isMobile: true });

for (const [width, height] of [
  [844, 390],
  [640, 360],
]) {
  test(`C4戦闘HUDの表示と操作領域：${width}×${height}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height });
    await page.goto("/front?solo=1", { waitUntil: "domcontentloaded" });
    await page.locator(".front-prep").waitFor();
    await page.locator("#front-launch").tap();
    const card = page.locator('.sc-card[data-size="L"][data-card]').first();
    await card.waitFor();
    await card.tap();
    await expect(page.locator("#controls")).toBeVisible();
    await expect(page.locator("#pause")).toBeVisible();
    await expect(page.locator("body")).not.toHaveClass(/hud-settling/, {
      timeout: 10000,
    });
    await page.evaluate(() => document.fonts.ready);

    const measured = await page.evaluate(() => {
      const box = (selector: string) => {
        const r = document.querySelector(selector)!.getBoundingClientRect();
        return {
          x: r.x,
          y: r.y,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        };
      };
      const fire = box("#fire");
      const hit = document
        .elementFromPoint(fire.x + fire.width / 2, fire.y + fire.height / 2)
        ?.closest("#fire");
      return {
        vitals: box(".vitals"),
        mission: box(".mission-hud"),
        weapon: box(".weapon-hud"),
        radar: box(".radar-panel"),
        scope: box("#scope"),
        controls: Object.fromEntries(
          ["#move", "#fire", "#dodge", "#reload", "#jump", "#pause"].map(
            (selector) => [selector, box(selector)],
          ),
        ),
        faceCount: document.querySelectorAll("#controls .c4-control-face")
          .length,
        sockets: document.querySelectorAll(
          ".hud-sockets .sc-card, .hud-sockets .hud-socket",
        ).length,
        panelFont: getComputedStyle(document.querySelector(".vitals")!)
          .fontFamily,
        panelTransform: getComputedStyle(document.querySelector(".vitals")!)
          .transform,
        missionTransform: getComputedStyle(
          document.querySelector(".mission-hud")!,
        ).transform,
        missionAngle: getComputedStyle(document.querySelector(".mission-hud")!)
          .getPropertyValue("--c4-tilt")
          .trim(),
        buttonTransform: getComputedStyle(document.querySelector("#fire")!)
          .transform,
        fontReady:
          document.fonts.check("700 12px C4Zen") &&
          document.fonts.check("700 12px C4Rajdhani"),
        fireHit: hit?.id === "fire",
      };
    });
    expect(measured.vitals.x).toBeGreaterThanOrEqual(0);
    expect(measured.weapon.right).toBeLessThanOrEqual(width);
    expect(measured.vitals.right).toBeLessThan(measured.mission.x);
    expect(measured.mission.right).toBeLessThan(measured.weapon.x);
    expect(measured.radar.bottom).toBeLessThan(measured.controls["#move"].y);
    expect(measured.scope.y - measured.weapon.bottom).toBeGreaterThan(10);
    for (const rect of Object.values(measured.controls))
      expect(rect.width).toBeGreaterThanOrEqual(44);
    expect(measured.faceCount).toBeGreaterThanOrEqual(6);
    expect(measured.sockets).toBe(6);
    expect(measured.panelFont).toContain("C4Zen");
    expect(measured.panelTransform).toContain("matrix3d");
    expect(measured.missionTransform).toContain("matrix3d");
    expect(measured.missionAngle).toBe("-18deg");
    const cdp = await page.context().newCDPSession(page);
    const { root } = await cdp.send("DOM.getDocument", { depth: 1 });
    const { nodeId } = await cdp.send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: ".mission-hud",
    });
    const { model } = await cdp.send("DOM.getBoxModel", { nodeId });
    const [
      topLeftX,
      topLeftY,
      topRightX,
      topRightY,
      bottomRightX,
      bottomRightY,
      bottomLeftX,
      bottomLeftY,
    ] = model.border;
    const topWidth = Math.hypot(topRightX - topLeftX, topRightY - topLeftY);
    const bottomWidth = Math.hypot(
      bottomRightX - bottomLeftX,
      bottomRightY - bottomLeftY,
    );
    expect(bottomWidth).toBeLessThan(topWidth * 0.93);
    expect(bottomLeftX).toBeGreaterThan(topLeftX + 5);
    expect(bottomRightX).toBeLessThan(topRightX - 5);
    expect(measured.buttonTransform).toBe("none");
    expect(measured.fontReady).toBe(true);
    expect(measured.fireHit).toBe(true);
    expect(errors).toEqual([]);
    await page.locator("#pause").tap();
    await expect(page.locator(".front-pause")).toBeVisible();
  });
}

test("OSの動き軽減設定でC4入場を即時配置する", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/front?solo=1", { waitUntil: "domcontentloaded" });
  await page.locator(".front-prep").waitFor();
  await page.locator("#front-launch").tap();
  const card = page.locator('.sc-card[data-size="L"][data-card]').first();
  await card.waitFor();
  await card.tap();
  await expect(page.locator("#controls")).toBeVisible();
  await expect(page.locator("body")).not.toHaveClass(/hud-settling/);
  await expect(page.locator(".vitals")).toBeVisible();
  expect(
    await page
      .locator(".vitals")
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("none");
});
