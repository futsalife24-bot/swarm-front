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

test("実際の武器切替で右上だけめくり、ポーズ中の連続更新も最新表示になる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await enterPlaytestBattle(page);
  const weapon = page.locator(".weapon-hud");
  await expect(weapon).toHaveAttribute("data-weapon-slot", "0");
  const oldName = await page.locator(".weapon-name").textContent();
  await page.locator("#swap").tap();
  await expect(weapon).toHaveAttribute("data-weapon-slot", "1");
  expect(await page.locator(".weapon-name").textContent()).not.toBe(oldName);
  const motion = await page.evaluate(() => {
    const weapon = document.querySelector<HTMLElement>(".weapon-hud")!;
    const animation = weapon
      .getAnimations()
      .find(
        (item) => (item as CSSAnimation).animationName === "c4-weapon-swap",
      )!;
    animation.pause();
    const others = [".vitals", ".mission-hud", ".radar-panel"].map(
      (selector) =>
        getComputedStyle(document.querySelector(selector)!).transform,
    );
    const samples = [0, 0.2, 0.4, 0.6, 0.8, 1].map((progress) => {
      animation.currentTime = 850 * progress;
      const style = getComputedStyle(weapon);
      const matrix = new DOMMatrix(style.transform);
      return {
        angle: (Math.atan2(-matrix.m13, matrix.m11) * 180) / Math.PI,
        opacity: Number(style.opacity),
        others: [".vitals", ".mission-hud", ".radar-panel"].map(
          (selector) =>
            getComputedStyle(document.querySelector(selector)!).transform,
        ),
      };
    });
    return {
      samples,
      others,
      origin: getComputedStyle(weapon).transformOrigin,
    };
  });
  expect(motion.samples[0].angle).toBeCloseTo(102, 1);
  expect(motion.samples.at(-1)!.angle).toBeCloseTo(-18, 1);
  for (let index = 1; index < motion.samples.length; index++)
    expect(motion.samples[index].angle).toBeLessThan(
      motion.samples[index - 1].angle,
    );
  for (const sample of motion.samples)
    expect(sample.others).toEqual(motion.others);
  expect(motion.samples.at(-1)!.opacity).toBeCloseTo(0.6, 3);
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--c4-panel-opacity", "0.3"),
  );
  expect(
    await weapon.evaluate((el) => Number(getComputedStyle(el).opacity)),
  ).toBe(0.3);
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--c4-panel-opacity", "0.6"),
  );
  expect(motion.origin.split(" ").map(parseFloat)[0]).toBeCloseTo(
    await weapon.evaluate((el) => (el as HTMLElement).offsetWidth),
    1,
  );

  await page.locator("#pause").tap();
  await expect(page.locator("#pt-resume")).toBeVisible();
  const rapid = await page.evaluate(async () => {
    const { renderSortieHud } = await import("/src/client/sortie-hud-c4.ts");
    const host = document.querySelector<HTMLElement>("#hud")!;
    const render = (slot: number, name: string) => {
      const next = document.createElement("div");
      next.innerHTML = host.innerHTML;
      const weapon = next.querySelector<HTMLElement>(".weapon-hud")!;
      weapon.classList.remove("c4-weapon-swap");
      weapon.dataset.weaponSlot = String(slot);
      weapon.querySelector(".weapon-name")!.textContent = name;
      renderSortieHud(host, next.innerHTML);
      return document
        .querySelector<HTMLElement>(".weapon-hud")!
        .getAnimations()[0];
    };
    document.body.classList.add("hud-settling");
    const first = render(0, "検証用 0");
    const second = render(1, "検証用 1");
    const weapon = document.querySelector<HTMLElement>(".weapon-hud")!;
    const result = {
      sameAnimation: first === second,
      currentTime: Number(second.currentTime),
      slot: weapon.dataset.weaponSlot,
      name: weapon.querySelector(".weapon-name")!.textContent,
      animation: getComputedStyle(weapon).animationName,
    };
    document.body.classList.remove("hud-settling");
    return result;
  });
  expect(rapid.sameAnimation).toBe(false);
  expect(rapid.currentTime).toBeLessThan(850);
  expect(rapid.slot).toBe("1");
  expect(rapid.name).toBe("検証用 1");
  expect(rapid.animation).toBe("c4-weapon-swap");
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
        name: el.querySelector(".weapon-name")!.textContent,
        animation: style.animationName,
        opacity: Number(style.opacity),
        transform: style.transform,
      };
    });
    expect(state.name).toContain("2/2");
    expect(state.animation).toBe("none");
    expect(state.opacity).toBe(0.6);
    expect(state.transform).toContain("matrix3d");
  });
}
