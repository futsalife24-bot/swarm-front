import { expect, test } from "@playwright/test";

test.use({
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 844 },
});

for (const scenario of [
  "回転が遅れる出撃ページ",
  "縦長のままの初回起動",
  "最初から横長の起動",
]) {
  test(scenario + "でも1タップで点が広がりきる", async ({ page }) => {
    const first = scenario === "縦長のままの初回起動";
    const rotate = scenario === "回転が遅れる出撃ページ";
    if (!rotate && !first)
      await page.setViewportSize({ width: 844, height: 390 });
    await page.addInitScript(() => {
      // A rejected request leaves a normal browser viewport. Actual OS bars
      // and the launcher are outside these emulated orientation scenarios.
      Element.prototype.requestFullscreen = () =>
        Promise.reject(new Error("unavailable"));
      Object.defineProperty(screen.orientation, "lock", {
        configurable: true,
        value: () => Promise.reject(new Error("unavailable")),
      });
    });
    await page.goto(first ? "/" : "/front.html");
    await page.locator("#boot-screen").waitFor({ state: "detached" });
    const entry = page.locator("dialog.title-entry");
    const button = entry.getByRole("button");
    await expect(button).toBeVisible();
    const log = await entry.evaluateHandle((dialog) => {
      const dot = dialog.querySelector<HTMLElement>(".title-entry-dot")!;
      const result = {
        largestScale: 0,
        expansionFinished: false,
        ready: false,
      };
      const animate = dot.animate.bind(dot);
      dot.animate = (...args) => {
        const animation = animate(...args);
        const sample = () => {
          const transform = getComputedStyle(dot).transform;
          if (transform !== "none")
            result.largestScale = Math.max(
              result.largestScale,
              new DOMMatrix(transform).a,
            );
          if (animation.playState === "running" || animation.pending)
            requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
        animation.addEventListener("finish", () => {
          const transform = getComputedStyle(dot).transform;
          if (transform !== "none" && new DOMMatrix(transform).a > 2)
            result.expansionFinished = true;
        });
        return animation;
      };
      dialog.addEventListener("swarm-title-ready", () => {
        result.ready = true;
      });
      return result;
    });
    const ready = await entry.evaluateHandle(dialog => ({
      done: new Promise<void>(resolve =>
        dialog.addEventListener("swarm-title-ready", () => resolve(), { once: true })
      ),
    }));
    await button.tap();
    if (rotate) {
      // Resize after the start gesture, while the returning-player iris runs.
      await expect
        .poll(() => log.evaluate((v) => v.largestScale))
        .toBeGreaterThan(0);
      await page.setViewportSize({ width: 844, height: 390 });
    }
    // Rendering a new landscape WebGL viewport can stall the software GPU.
    // The title-ready event is the application's completion signal.
    await ready.evaluate(state => state.done);
    await ready.dispose();
    await expect(entry).toHaveCount(0);
    const result = await log.jsonValue();
    expect(result.largestScale).toBeGreaterThan(2);
    expect(result.expansionFinished).toBe(true);
    expect(result.ready).toBe(true);
    await log.dispose();
  });
}
