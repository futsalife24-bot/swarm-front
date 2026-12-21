import { test, expect, type Page } from "@playwright/test";

test.use({ hasTouch: true, isMobile: true });

const panels = [".vitals", ".mission-hud", ".weapon-hud", ".radar-panel"];
const settingsKey = "swarm-front-environment-preferences-v1";

async function enterFrontBattle(page: Page) {
  await page.goto("/front?solo=1", { waitUntil: "domcontentloaded" });
  await page.locator(".front-prep").waitFor();
  await page.locator("#front-launch").tap();
  const card = page.locator('.sc-card[data-size="L"][data-card]').first();
  await card.waitFor();
  await card.tap();
  await expect(page.locator("#controls")).toBeVisible();
  await page.waitForFunction(
    () => document.body.classList.contains("hud-settling"),
    null,
    {
      timeout: 15000,
    },
  );
  await expect(page.locator("body")).not.toHaveClass(/hud-settling/, {
    timeout: 10000,
  });
}

async function enterPlaytestBattle(page: Page) {
  await page.goto("/?solo=1", { waitUntil: "domcontentloaded" });
  await page.evaluate(async () => {
    const { initializeProgress, persistProgress } =
      await import("/src/client/progression-save.ts");
    const { ENEMY_REPORT_NAMES } =
      await import("/src/shared/enemy-identity.ts");
    const save = initializeProgress("normal");
    for (const key of Object.keys(ENEMY_REPORT_NAMES))
      save.encounters[key] = "solo";
    save.tutorials.push("combat");
    persistProgress(save);
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("#pt-start").tap();
  const nameDialog = page.locator("dialog[open] #player-name-form");
  if (await nameDialog.isVisible()) {
    await nameDialog.locator("input").fill("検証");
    await nameDialog.locator("button").tap();
  }
  await page.waitForTimeout(1800);
  if (!(await page.locator("#pt-enter").count()))
    await page.locator("#pt-start").tap();
  await page.locator("#pt-enter").tap({ timeout: 80000 });
  if (await page.locator("#pt-tutorial-skip").isVisible())
    await page.locator("#pt-tutorial-skip").tap();
  await page.locator(".weapon-hud").waitFor();
  await expect(page.locator("body")).not.toHaveClass(/hud-settling/, {
    timeout: 10000,
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    const open = page.locator("dialog[open]").first();
    if (!(await open.count())) break;
    const skip = open.locator("#pt-intro-skip, #pt-tutorial-skip");
    if (await skip.isVisible()) await skip.tap();
    else await open.locator(".dialog-close").tap();
  }
  await expect(page.locator("dialog[open]")).toHaveCount(0);
}

test("4枚の透過を保存し、再読込後も入場の終点へ反映する", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await enterFrontBattle(page);
  const standby = await page.evaluate(() => {
    const front = document.querySelector<HTMLElement>(
      '.weapon-card[data-position="front"]',
    )!;
    const back = document.querySelector<HTMLElement>(
      '.weapon-card[data-position="back"]',
    )!;
    return {
      count: document.querySelectorAll(".weapon-hud > .weapon-card").length,
      backName: back.querySelector(".weapon-name")?.textContent,
      backVisible: getComputedStyle(back).display !== "none",
      offsetY: back.getBoundingClientRect().y - front.getBoundingClientRect().y,
    };
  });
  expect(standby.count).toBe(2);
  expect(standby.backName).toBe("予備武器なし");
  await expect(page.locator(".weapon-back-ammo")).toHaveText("予備武器なし");
  expect(standby.backVisible).toBe(true);
  expect(standby.offsetY).toBeGreaterThan(5);
  const readOpacities = () =>
    page.evaluate(
      (selectors) =>
        selectors.map((selector) =>
          Number(getComputedStyle(document.querySelector(selector)!).opacity),
        ),
      panels,
    );
  expect(await readOpacities()).toEqual([0.6, 0.6, 0.6, 0.6]);
  await page.locator("#pause").tap();
  await page.locator("#front-settings").tap();
  const range = page.locator("#front-setting-hudTransparency");
  await expect(range).toHaveValue("40");
  await range.press("End");
  await range.press("ArrowLeft");
  await expect(range).toHaveValue("70");
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).hudTransparency,
      settingsKey,
    ),
  ).toBe(70);
  expect(await readOpacities()).toEqual([0.3, 0.3, 0.3, 0.3]);
  await page.locator("#front-settings-back").tap();
  await page.locator("#front-resume").tap();

  const entryEnd = await page.evaluate((selectors) => {
    document.body.classList.add("hud-settling");
    const result = selectors.map((selector) => {
      const element = document.querySelector<HTMLElement>(selector)!;
      const animation = element
        .getAnimations()
        .find((item) =>
          (item as CSSAnimation).animationName.startsWith("c4-page-"),
        )!;
      animation.pause();
      const style = getComputedStyle(element);
      animation.currentTime =
        (parseFloat(style.animationDelay) +
          parseFloat(style.animationDuration)) *
        1000;
      return Number(getComputedStyle(element).opacity);
    });
    document.body.classList.remove("hud-settling");
    return result;
  }, panels);
  expect(entryEnd).toEqual([0.3, 0.3, 0.3, 0.3]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () =>
      document.documentElement.style.getPropertyValue("--c4-panel-opacity") ===
      "0.3",
  );
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).hudTransparency,
      settingsKey,
    ),
  ).toBe(70);
});

test("裏カードの残弾は実射撃後の切替に追随し、狭幅でも前面や操作器を覆わない", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await enterPlaytestBattle(page);
  const weapon = page.locator(".weapon-hud");
  const label = page.locator(".weapon-back-ammo");
  await expect(label).toHaveText(/予備 残弾 7 \/ 7/);

  await page.locator("#swap").tap();
  await expect(weapon).toHaveAttribute("data-weapon-slot", "1");
  await page.waitForTimeout(600);
  const beforeAmmo = Number(await weapon.getAttribute("data-ammo"));
  const fire = (await page.locator("#fire").boundingBox())!;
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: fire.x + fire.width / 2, y: fire.y + fire.height / 2, id: 0 },
    ],
  });
  await page.waitForTimeout(750);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  const afterAmmo = Number(await weapon.getAttribute("data-ammo"));
  expect(afterAmmo).toBeLessThan(beforeAmmo);
  const firedLine = (await page
    .locator('.weapon-card[data-position="front"] .ammo-line b')
    .textContent())!
    .trim()
    .replace(/\s+/g, " ");

  await page.locator("#swap").tap();
  await expect(weapon).toHaveAttribute("data-weapon-slot", "0");
  await expect(label).toHaveText(`予備 残弾 ${firedLine}`);
  await expect(
    page.locator('.weapon-card[data-position="back"] .ammo-line b'),
  ).toHaveText(firedLine);
  await expect(label).toHaveCount(1);
  await page.waitForTimeout(600);
  for (const [width, height] of [
    [844, 390],
    [640, 360],
  ]) {
    await page.setViewportSize({ width, height });
    const boxes = await page.evaluate(() => {
      const rect = (selector: string) =>
        document.querySelector(selector)!.getBoundingClientRect();
      const rear = rect('.weapon-card[data-position="back"]');
      const label = rect(".weapon-back-ammo");
      return {
        labelX: label.x,
        labelRight: label.right,
        labelY: label.y,
        labelBottom: label.bottom,
        rearX: rear.x,
        rearRight: rear.right,
        rearBottom: rear.bottom,
        frontAmmoBottom: rect('.weapon-card[data-position="front"] .ammo-line')
          .bottom,
        scopeY: rect("#scope").y,
        swapY: rect("#swap").y,
      };
    });
    expect(boxes.labelX).toBeGreaterThan(boxes.rearX);
    expect(boxes.labelRight).toBeLessThan(boxes.rearRight);
    expect(boxes.labelBottom).toBeLessThanOrEqual(boxes.rearBottom);
    expect(boxes.labelY).toBeGreaterThan(boxes.frontAmmoBottom);
    expect(boxes.labelBottom).toBeLessThan(Math.min(boxes.scopeY, boxes.swapY));
  }
});

test("実際の武器切替で2枚が前後を交換し、ポーズ・入場中も最新表示になる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await enterPlaytestBattle(page);
  const weapon = page.locator(".weapon-hud");
  await expect(weapon).toHaveAttribute("data-weapon-slot", "0");
  const before = await page.evaluate(() => {
    const cards = document.querySelectorAll<HTMLElement>(
      ".weapon-hud > .weapon-card",
    );
    const front = document.querySelector<HTMLElement>(
      '.weapon-card[data-position="front"]',
    )!;
    const back = document.querySelector<HTMLElement>(
      '.weapon-card[data-position="back"]',
    )!;
    window.__weaponFront = front;
    window.__weaponBack = back;
    return {
      count: cards.length,
      slots: [front.dataset.weaponSlot, back.dataset.weaponSlot],
      names: [
        front.querySelector(".weapon-name")!.textContent,
        back.querySelector(".weapon-name")!.textContent,
      ],
      y: [front.getBoundingClientRect().y, back.getBoundingClientRect().y],
      background: [
        getComputedStyle(front).backgroundImage,
        getComputedStyle(back).backgroundImage,
      ],
      others: [".vitals", ".mission-hud", ".radar-panel"].map(
        (selector) =>
          getComputedStyle(document.querySelector(selector)!).transform,
      ),
    };
  });
  expect(before.count).toBe(2);
  expect(before.slots).toEqual(["0", "1"]);
  expect(before.names[0]).toContain("1/2");
  expect(before.names[1]).toContain("2/2");
  expect(before.y[1] - before.y[0]).toBeGreaterThan(5);
  expect(before.background[0]).toBe(before.background[1]);
  await page.locator("#swap").tap();
  await expect(weapon).toHaveAttribute("data-weapon-slot", "1");
  await page.waitForTimeout(650);
  const after = await page.evaluate(() => {
    const weapon = document.querySelector<HTMLElement>(".weapon-hud")!;
    const front = weapon.querySelector<HTMLElement>(
      ':scope > .weapon-card[data-position="front"]',
    )!;
    const back = weapon.querySelector<HTMLElement>(
      ':scope > .weapon-card[data-position="back"]',
    )!;
    return {
      frontWasBack: front === window.__weaponBack,
      backWasFront: back === window.__weaponFront,
      slots: [front.dataset.weaponSlot, back.dataset.weaponSlot],
      names: [
        front.querySelector(".weapon-name")!.textContent,
        back.querySelector(".weapon-name")!.textContent,
      ],
      y: [front.getBoundingClientRect().y, back.getBoundingClientRect().y],
      z: [getComputedStyle(front).zIndex, getComputedStyle(back).zIndex],
      animation: getComputedStyle(weapon).animationName,
      opacity: Number(getComputedStyle(weapon).opacity),
      others: [".vitals", ".mission-hud", ".radar-panel"].map(
        (selector) =>
          getComputedStyle(document.querySelector(selector)!).transform,
      ),
    };
  });
  expect(after.frontWasBack).toBe(true);
  expect(after.backWasFront).toBe(true);
  expect(after.slots).toEqual(["1", "0"]);
  expect(after.names[0]).toContain("2/2");
  expect(after.names[1]).toContain("1/2");
  expect(after.y[1] - after.y[0]).toBeGreaterThan(5);
  expect(after.z).toEqual(["2", "1"]);
  expect(after.animation).toBe("none");
  expect(after.opacity).toBe(0.6);
  expect(after.others).toEqual(before.others);
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--c4-panel-opacity", "0.3"),
  );
  expect(
    await weapon.evaluate((el) => Number(getComputedStyle(el).opacity)),
  ).toBe(0.3);
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--c4-panel-opacity", "0.6"),
  );

  await page.locator("#pause").tap();
  await expect(page.locator("#pt-resume")).toBeVisible();
  const rapid = await page.evaluate(async () => {
    const { renderSortieHud } = await import("/src/client/sortie-hud-c4.ts");
    const host = document.querySelector<HTMLElement>("#hud")!;
    const render = (slot: number, ammo: number) => {
      const next = document.createElement("div");
      next.innerHTML = host.innerHTML;
      const weapon = next.querySelector<HTMLElement>(".weapon-hud")!;
      weapon.dataset.weaponSlot = String(slot);
      weapon.dataset.ammo = String(ammo);
      const front = weapon.querySelector<HTMLElement>(
        '.weapon-card[data-position="front"]',
      )!;
      const back = weapon.querySelector<HTMLElement>(
        '.weapon-card[data-position="back"]',
      )!;
      front.dataset.weaponSlot = String(slot);
      back.dataset.weaponSlot = String(1 - slot);
      front.querySelector(".weapon-name")!.textContent = `検証用 ${slot}`;
      back.querySelector(".weapon-name")!.textContent = `検証用 ${1 - slot}`;
      front.querySelector(".ammo-line b")!.textContent = `${ammo} / 32`;
      renderSortieHud(host, next.innerHTML);
    };
    document.body.classList.add("hud-settling");
    render(0, 32);
    render(1, 7);
    render(0, 32);
    render(1, 7);
    const weapon = document.querySelector<HTMLElement>(".weapon-hud")!;
    const front = weapon.querySelector<HTMLElement>(
      '.weapon-card[data-position="front"]',
    )!;
    const back = weapon.querySelector<HTMLElement>(
      '.weapon-card[data-position="back"]',
    )!;
    const entryAnimation = getComputedStyle(weapon).animationName;
    const beforeAmmo = front.getAnimations();
    render(1, 6);
    const afterAmmo = front.getAnimations();
    const result = {
      slot: weapon.dataset.weaponSlot,
      frontSlot: front.dataset.weaponSlot,
      backSlot: back.dataset.weaponSlot,
      frontName: front.querySelector(".weapon-name")!.textContent,
      backName: back.querySelector(".weapon-name")!.textContent,
      ammo: weapon.dataset.ammo,
      sameFrontAfterAmmo:
        front === weapon.querySelector('.weapon-card[data-position="front"]'),
      sameCards: [front, back].every(
        (card) => card === window.__weaponFront || card === window.__weaponBack,
      ),
      cardCount: weapon.querySelectorAll(":scope > .weapon-card").length,
      entryAnimation,
      sameAnimationsAfterAmmo:
        beforeAmmo.length === afterAmmo.length &&
        beforeAmmo.every((animation, index) => animation === afterAmmo[index]),
    };
    document.body.classList.remove("hud-settling");
    return result;
  });
  expect(rapid.slot).toBe("1");
  expect(rapid.frontSlot).toBe("1");
  expect(rapid.backSlot).toBe("0");
  expect(rapid.frontName).toBe("検証用 1");
  expect(rapid.backName).toBe("検証用 0");
  expect(rapid.ammo).toBe("6");
  expect(rapid.sameFrontAfterAmmo).toBe(true);
  expect(rapid.sameCards).toBe(true);
  expect(rapid.cardCount).toBe(2);
  expect(rapid.entryAnimation).toBe("c4-page-y");
  expect(rapid.sameAnimationsAfterAmmo).toBe(true);
});

for (const source of ["OS", "ゲーム内"] as const) {
  test(`${source}の動き軽減では武器切替を即時表示する`, async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    if (source === "OS") await page.emulateMedia({ reducedMotion: "reduce" });
    else
      await page.addInitScript(() =>
        localStorage.setItem("swarm-front-menu-reduced-motion-v1", "true"),
      );
    await enterPlaytestBattle(page);
    await page.locator("#swap").tap();
    await expect(page.locator(".weapon-hud")).toHaveAttribute(
      "data-weapon-slot",
      "1",
    );
    const state = await page.locator(".weapon-hud").evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        name: el.querySelector(
          '.weapon-card[data-position="front"] .weapon-name',
        )!.textContent,
        animation: style.animationName,
        opacity: Number(style.opacity),
        transform: style.transform,
        transition: getComputedStyle(
          el.querySelector('.weapon-card[data-position="front"]')!,
        ).transitionDuration,
      };
    });
    expect(state.name).toContain("2/2");
    expect(state.animation).toBe("none");
    expect(state.opacity).toBe(0.6);
    expect(state.transform).toContain("matrix3d");
    expect(
      state.transition.split(",").every((part) => parseFloat(part) === 0),
    ).toBe(true);
  });
}
