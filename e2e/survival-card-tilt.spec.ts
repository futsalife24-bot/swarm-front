import { expect, test } from "@playwright/test";

test.use({ hasTouch: true });

test("三択カードの比率・左右傾き・指入力・選択", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/front.html");
  await page.locator("#solo").waitFor();
  const title = page.locator("dialog.title-entry[open]");
  if (await title.isVisible()) {
    await page.locator(".title-entry-start").click();
    await title.waitFor({ state: "hidden" });
  }
  await page.locator("#solo").click();
  // The title shutter deliberately discards input until its exit completes.
  await page.waitForTimeout(1800);
  await page.locator('[data-operation="survival"]').click();
  await page.waitForTimeout(1300);
  await expect(
    page.locator(".menu-card-transition, .split-shutter"),
  ).toHaveCount(0);
  await page.locator("#front-launch").click();
  const cards = page.locator('.sc-card[data-size="L"][data-card]');
  await expect(cards).toHaveCount(3, { timeout: 90000 });
  await page.mouse.move(2, 2);
  await page.waitForTimeout(300);

  const autoSamples = await page.evaluate(
    () =>
      new Promise<number[][]>((resolve) => {
        const cards = [
          ...document.querySelectorAll<HTMLElement>(
            '.rebuild-selection .sc-card[data-size="L"][data-card]',
          ),
        ];
        const samples: number[][] = [];
        const start = performance.now();
        const sample = (time: number) => {
          samples.push(
            cards.map((card) =>
              parseFloat(card.style.getPropertyValue("--sc-tilt-angle")),
            ),
          );
          if (time - start >= 3300) resolve(samples);
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }),
  );
  expect(autoSamples.length).toBeGreaterThan(45);
  for (const sample of autoSamples) {
    expect(Math.max(...sample) - Math.min(...sample)).toBeLessThanOrEqual(0.02);
  }
  for (let index = 0; index < 3; index++) {
    const angles = autoSamples.map((sample) => sample[index]);
    expect(Math.min(...angles)).toBeLessThan(-8);
    expect(Math.max(...angles)).toBeGreaterThan(8);
    let nearCenter = 0,
      longestCenter = 0;
    for (const angle of angles) {
      nearCenter = Math.abs(angle) < 1 ? nearCenter + 1 : 0;
      longestCenter = Math.max(longestCenter, nearCenter);
    }
    expect(longestCenter).toBeLessThan(10);
  }

  const read = () =>
    cards.first().evaluate((card) => {
      const viewport = card.querySelector(".sc-parallax-viewport")!;
      const bg = card.querySelector('.sc-parallax-layer[data-layer="bg"]')!;
      const mid = card.querySelector('.sc-parallax-layer[data-layer="mid"]')!;
      const fg = card.querySelector('.sc-parallax-layer[data-layer="fg"]')!;
      const rect = viewport.getBoundingClientRect();
      const matrix = new DOMMatrixReadOnly(getComputedStyle(card).transform);
      const shift = (layer: Element) =>
        new DOMMatrixReadOnly(getComputedStyle(layer).transform).m41;
      return {
        angleSign: matrix.m13,
        // 表示倍率を除いた原画上の距離で、主役・粒・背景の順を確認する。
        layerGap: ((shift(fg) - shift(bg)) * 352) / fg.clientWidth,
        subjectGap: ((shift(mid) - shift(fg)) * 352) / mid.clientWidth,
        subjectAbove:
          Number(getComputedStyle(mid).zIndex) >
          (Number(getComputedStyle(fg).zIndex) || 0),
        viewport: {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
        },
        transform: getComputedStyle(card).transform,
      };
    });

  for (const [width, height] of [
    [844, 390],
    [640, 360],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const layout = await cards.evaluateAll((elements) =>
      elements.map((element) => {
        const r = element.getBoundingClientRect();
        const face = element.querySelector(".sc-face")!;
        return {
          x: r.x,
          y: r.y,
          right: r.right,
          bottom: r.bottom,
          ratio: element.clientWidth / element.clientHeight,
          overflow: face.scrollHeight - face.clientHeight,
        };
      }),
    );
    expect(layout).toHaveLength(3);
    for (const card of layout) {
      expect(card.ratio).toBeCloseTo(63 / 88, 2);
      expect(card.x).toBeGreaterThanOrEqual(0);
      expect(card.y).toBeGreaterThanOrEqual(0);
      expect(card.right).toBeLessThanOrEqual(width);
      expect(card.bottom).toBeLessThanOrEqual(height);
      expect(card.overflow).toBe(0);
    }
    const viewport = (await read()).viewport;
    const y = viewport.y + viewport.height / 2;
    await page.mouse.move(viewport.x + viewport.width * 0.05, y);
    await page.waitForTimeout(150);
    const left = await read();
    await page.mouse.move(viewport.x + viewport.width * 0.95, y);
    await page.waitForTimeout(150);
    const right = await read();
    expect(left.angleSign).toBeGreaterThan(0.15);
    expect(right.angleSign).toBeLessThan(-0.15);
    expect(left.subjectAbove).toBe(true);
    expect(left.layerGap).toBeLessThan(-5);
    expect(right.layerGap).toBeGreaterThan(5);
    expect(left.subjectGap).toBeLessThan(-7);
    expect(right.subjectGap).toBeGreaterThan(7);
  }

  await page.setViewportSize({ width: 844, height: 390 });
  const viewport = (await read()).viewport;
  const y = viewport.y + viewport.height / 2;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.mouse.move(viewport.x + 8, y);
  await page.waitForTimeout(150);
  const reduced = await read();
  expect(reduced.transform).toBe("none");
  expect(reduced.layerGap).toBe(0);
  expect(reduced.subjectGap).toBe(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });

  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: viewport.x + 8, y, id: 1 }],
  });
  await page.waitForTimeout(150);
  expect((await read()).angleSign).toBeGreaterThan(0.15);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: viewport.x + viewport.width - 8, y, id: 1 }],
  });
  await page.waitForTimeout(150);
  expect((await read()).angleSign).toBeLessThan(-0.15);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect
    .poll(async () => Math.abs((await read()).angleSign), { timeout: 1500 })
    .toBeGreaterThan(0.08);
  await page.waitForTimeout(400);
  const resumed = await cards.evaluateAll((elements) =>
    elements.map((card) =>
      parseFloat((card as HTMLElement).style.getPropertyValue("--sc-tilt-angle")),
    ),
  );
  expect(Math.max(...resumed) - Math.min(...resumed)).toBeLessThanOrEqual(0.02);

  const second = await cards.nth(1).boundingBox();
  expect(second).not.toBeNull();
  await page.touchscreen.tap(
    second!.x + second!.width / 2,
    second!.y + second!.height / 2,
  );
  await expect(page.locator("#controls")).toBeVisible({ timeout: 15000 });
  expect(errors).toEqual([]);
});
