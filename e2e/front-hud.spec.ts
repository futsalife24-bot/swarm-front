import { test, expect } from "@playwright/test";
import { CONTROL_IDS } from "../src/client/layout";

test.use({ hasTouch: true, isMobile: true });

const panels = [
  { selector: ".vitals", edge: "left", animation: "c4-page-y", angle: "18deg" },
  {
    selector: ".mission-hud",
    edge: "top",
    animation: "c4-page-mission",
    angle: "-18deg",
  },
  {
    selector: ".weapon-hud",
    edge: "right",
    animation: "c4-page-y",
    angle: "-18deg",
  },
  {
    selector: ".radar-panel",
    edge: "left",
    animation: "c4-page-y",
    angle: "18deg",
  },
] as const;

type Edge = "left" | "right" | "top" | "bottom";
const endpoints = (quad: number[], edge: Edge) => {
  const corners = [
    [quad[0], quad[1]],
    [quad[2], quad[3]],
    [quad[4], quad[5]],
    [quad[6], quad[7]],
  ];
  const [a, b] =
    edge === "left"
      ? [0, 3]
      : edge === "right"
        ? [1, 2]
        : edge === "top"
          ? [0, 1]
          : [3, 2];
  return [corners[a], corners[b]];
};
const length = (edge: number[][]) =>
  Math.hypot(edge[1][0] - edge[0][0], edge[1][1] - edge[0][1]);
const gap = (axis: number[][], far: number[][], vertical: boolean) => {
  const coordinate = vertical ? 0 : 1;
  return Math.abs(
    (far[0][coordinate] + far[1][coordinate]) / 2 -
      (axis[0][coordinate] + axis[1][coordinate]) / 2,
  );
};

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

    // Pause the real CSS animations at each phase and read projected border
    // quads. This checks both endpoints of the fixed hinge, not just a box.
    await page.evaluate((specs) => {
      document.body.classList.add("hud-settling");
      for (const spec of specs) {
        const element = document.querySelector<HTMLElement>(spec.selector)!;
        const animation = element
          .getAnimations()
          .find(
            (item) => (item as CSSAnimation).animationName === spec.animation,
          );
        if (!animation) throw Error(`${spec.selector} の入場演出がありません`);
        animation.pause();
      }
    }, panels);
    const { root: documentRoot } = await cdp.send("DOM.getDocument", {
      depth: 1,
    });
    const nodeIds = await Promise.all(
      panels.map(async (panel) => {
        const { nodeId } = await cdp.send("DOM.querySelector", {
          nodeId: documentRoot.nodeId,
          selector: panel.selector,
        });
        expect(nodeId).toBeTruthy();
        return nodeId;
      }),
    );
    const quads: Record<string, number[][]> = {};
    for (const [phase, progress] of [
      ["opening", 0],
      ["fold", 0.2],
      ["flat", 0.45],
      ["tilt", 0.66],
      ["settled", 1],
    ] as const) {
      await page.evaluate(
        ({ specs, progress }) => {
          for (const spec of specs) {
            const element = document.querySelector<HTMLElement>(spec.selector)!;
            const style = getComputedStyle(element);
            const animation = element
              .getAnimations()
              .find(
                (item) =>
                  (item as CSSAnimation).animationName === spec.animation,
              )!;
            animation.currentTime =
              (parseFloat(style.animationDelay) +
                parseFloat(style.animationDuration) * progress) *
              1000;
          }
        },
        { specs: panels, progress },
      );
      quads[phase] = [];
      for (const nodeId of nodeIds) {
        const { model } = await cdp.send("DOM.getBoxModel", { nodeId });
        quads[phase].push(model.border);
      }
    }
    for (const [index, panel] of panels.entries()) {
      const baseline = endpoints(quads.flat[index], panel.edge);
      const vertical = panel.edge !== "top";
      const other: Edge = vertical
        ? panel.edge === "left"
          ? "right"
          : "left"
        : "bottom";
      for (const phase of Object.keys(quads)) {
        const axis = endpoints(quads[phase][index], panel.edge);
        for (let point = 0; point < 2; point++)
          expect(
            Math.hypot(
              axis[point][0] - baseline[point][0],
              axis[point][1] - baseline[point][1],
            ),
          ).toBeLessThan(0.75);
        expect(
          Math.abs(axis[0][vertical ? 0 : 1] - axis[1][vertical ? 0 : 1]),
        ).toBeLessThan(0.5);
      }
      const flatFar = endpoints(quads.flat[index], other);
      const endAxis = endpoints(quads.settled[index], panel.edge);
      const endFar = endpoints(quads.settled[index], other);
      expect(length(endFar)).toBeLessThan(length(flatFar) * 0.99);
      expect(gap(endAxis, endFar, vertical)).toBeLessThan(
        gap(baseline, flatFar, vertical) * 0.99,
      );
      const origin = await page.locator(panel.selector).evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          coordinates: style.transformOrigin.split(" ").map(parseFloat),
          width: (element as HTMLElement).offsetWidth,
          angle: style.getPropertyValue("--c4-tilt").trim(),
        };
      });
      expect(origin.angle).toBe(panel.angle);
      expect(origin.coordinates[vertical ? 0 : 1]).toBeCloseTo(
        panel.edge === "right" ? origin.width : 0,
        1,
      );
    }

    // Every configurable control uses a flat materialization. Hidden optional
    // controls are revealed only for this synchronous style inspection.
    const controls = await page.evaluate((ids) => {
      const restored: HTMLElement[] = [];
      const data = ids.map((id) => {
        const host = document.getElementById(id)!;
        if (host.hidden) {
          host.hidden = false;
          restored.push(host);
        }
        const face =
          id === "buddy"
            ? host
            : host.querySelector<HTMLElement>(":scope > .c4-control-face")!;
        const animations = face.getAnimations();
        return {
          id,
          hasFace: !!face,
          hostTransform: getComputedStyle(host).transform,
          names: animations.map((item) => (item as CSSAnimation).animationName),
          keyframeTransforms: animations.flatMap(
            (item) =>
              item.effect
                ?.getKeyframes()
                .map((frame) => String(frame.transform ?? "")) ?? [],
          ),
        };
      });
      for (const host of restored) host.hidden = true;
      document.body.classList.remove("hud-settling");
      return data;
    }, CONTROL_IDS);
    for (const control of controls) {
      expect(control.hasFace, control.id).toBe(true);
      expect(control.hostTransform, control.id).toBe("none");
      expect(control.names, control.id).toContain(
        control.id === "buddy" ? "c4-buddy-materialize" : "c4-materialize",
      );
      expect(control.names, control.id).toContain("c4-holo-ripple");
      expect(control.keyframeTransforms, control.id).not.toEqual(
        expect.arrayContaining([
          expect.stringMatching(/rotate|perspective|matrix3d/i),
        ]),
      );
    }
    expect(errors).toEqual([]);
    await page.locator("#pause").tap();
    await expect(page.locator(".front-pause")).toBeVisible();
  });
}

async function enterAdvanceWithBuddy(
  page: import("@playwright/test").Page,
  gameReduced = false,
) {
  await page.goto("/?solo=1", { waitUntil: "domcontentloaded" });
  await page.locator("#pt-start").waitFor();
  await page.evaluate(async (gameReduced) => {
    const { initializeProgress, persistProgress } =
      await import("/src/client/progression-save.ts");
    const { chooseStarterBuddy, freshBuddyProgress } =
      await import("/src/shared/buddy-progression.ts");
    const { defaultLayout } = await import("/src/client/layout.ts");
    const save = initializeProgress("normal");
    save.buddies = chooseStarterBuddy(
      save.buddies ?? freshBuddyProgress(),
      "yosuga",
    );
    persistProgress(save);
    const layout = defaultLayout();
    layout.buttons.buddy = { x: 0.87, y: 0.68, size: 1.1, opacity: 0.7 };
    localStorage.setItem("swarm-front-controls-v1", JSON.stringify(layout));
    if (gameReduced)
      localStorage.setItem("swarm-front-menu-reduced-motion-v1", "true");
  }, gameReduced);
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
  await expect(page.locator("#buddy")).toBeVisible();
  await expect(page.locator("#buddy")).toHaveAttribute(
    "data-buddy-active",
    "true",
  );
}

test("保存配置の実戦バディは入場中も外周まで入力面を保つ", async ({ page }) => {
  await enterAdvanceWithBuddy(page);
  await page.evaluate(() => document.body.classList.add("hud-settling"));
  const measured = await page.evaluate(() => {
    const button = document.querySelector<HTMLElement>("#buddy")!;
    const animations = [button, ...button.children].flatMap((element) =>
      element.getAnimations(),
    );
    for (const animation of animations) animation.pause();
    const read = () => {
      const r = button.getBoundingClientRect();
      const points = {
        center: [r.x + r.width / 2, r.y + r.height / 2],
        left4: [r.x + 4, r.y + r.height / 2],
        right4: [r.right - 4, r.y + r.height / 2],
        top4: [r.x + r.width / 2, r.y + 4],
        bottom4: [r.x + r.width / 2, r.bottom - 4],
      };
      return {
        rect: { x: r.x, y: r.y, width: r.width, height: r.height },
        hits: Object.fromEntries(
          Object.entries(points).map(([name, [x, y]]) => [
            name,
            document.elementFromPoint(x, y)?.closest("#buddy") === button,
          ]),
        ),
        transform: getComputedStyle(button).transform,
        scale: getComputedStyle(button).scale,
        opacity: getComputedStyle(button).opacity,
      };
    };
    const phases = [];
    for (const progress of [0, 0.2, 0.45, 0.76, 1]) {
      for (const animation of animations) {
        const name = (animation as CSSAnimation).animationName;
        animation.currentTime =
          name === "c4-holo-ripple"
            ? 560 + 650 * progress
            : 480 + 900 * progress;
      }
      phases.push(read());
    }
    document.body.classList.remove("hud-settling");
    return { phases, settled: read() };
  });
  for (const phase of measured.phases) {
    expect(phase.hits).toEqual({
      center: true,
      left4: true,
      right4: true,
      top4: true,
      bottom4: true,
    });
    expect(phase.transform).toBe("none");
    expect(phase.scale).toBe("none");
    expect(Number(phase.opacity)).toBeCloseTo(0.7, 2);
    for (const key of ["x", "y", "width", "height"] as const)
      expect(phase.rect[key]).toBeCloseTo(measured.settled.rect[key], 1);
  }
  expect(measured.settled.hits.left4).toBe(true);
  const touchPoints = await page.evaluate(() => {
    const button = document.querySelector<HTMLElement>("#buddy")!;
    const r = button.getBoundingClientRect();
    (
      window as typeof window & { buddyTouchTargets: string[] }
    ).buddyTouchTargets = [];
    document.addEventListener("pointerdown", (event) => {
      (
        window as typeof window & { buddyTouchTargets: string[] }
      ).buddyTouchTargets.push(
        `${document.body.classList.contains("hud-settling")}:${(event.target as Element).closest("#buddy")?.id ?? "none"}`,
      );
    });
    document.body.classList.add("hud-settling");
    return {
      center: { x: r.x + r.width / 2, y: r.y + r.height / 2 },
      left4: { x: r.x + 4, y: r.y + r.height / 2 },
    };
  });
  await page.touchscreen.tap(touchPoints.center.x, touchPoints.center.y);
  await page.touchscreen.tap(touchPoints.left4.x, touchPoints.left4.y);
  const touchTargets = await page.evaluate(
    () =>
      (window as typeof window & { buddyTouchTargets: string[] })
        .buddyTouchTargets,
  );
  expect(touchTargets).toEqual(["true:buddy", "true:buddy"]);
});

for (const source of ["OS", "ゲーム内"] as const) {
  test(`保存配置の実戦バディは${source}の動き軽減で即時配置する`, async ({
    page,
  }) => {
    if (source === "OS") await page.emulateMedia({ reducedMotion: "reduce" });
    await enterAdvanceWithBuddy(page, source === "ゲーム内");
    const measured = await page.evaluate(() => {
      const button = document.querySelector<HTMLElement>("#buddy")!;
      const r = button.getBoundingClientRect();
      return {
        settling: document.body.classList.contains("hud-settling"),
        animation: getComputedStyle(button).animationName,
        rect: { x: r.x, y: r.y, width: r.width, height: r.height },
        left4:
          document
            .elementFromPoint(r.x + 4, r.y + r.height / 2)
            ?.closest("#buddy") === button,
      };
    });
    expect(measured.settling).toBe(false);
    expect(measured.animation).toBe("none");
    expect(measured.rect.width).toBeGreaterThan(50);
    expect(measured.left4).toBe(true);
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
