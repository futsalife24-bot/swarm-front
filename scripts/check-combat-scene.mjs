// Deterministic visual fixture. Real renderer, HUD, enemy models, hit and chain
// events. Only this isolated browser has the staged lineup and upgrade levels.
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
const origin = process.env.ORIGIN ?? "http://127.0.0.1:5186";
assert.equal(new URL(origin).hostname, "127.0.0.1");
const out = process.argv[2] ?? "dist-validation/combat-scene";
mkdirSync(out, { recursive: true });
const styles = [
  ...readFileSync("src/client/front-app.ts", "utf8").matchAll(
    /^import "(.+\.css)";$/gm,
  ),
].map((m) => new URL(m[1], origin + "/src/client/front-app.ts").pathname);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=d3d11"],
});
const page = await browser.newPage({
  viewport: { width: 844, height: 390 },
  serviceWorkers: "block",
  hasTouch: true,
});
const errors = [],
  checks = [];
page.on("pageerror", (e) => {
  console.error(e.message);
  errors.push(e.message);
});
page.on("console", (m) => {
  if (m.text().startsWith("QA ")) console.log(m.text().slice(0, 190));
});
await page.route("**/src/client/front-app.ts*", (r) =>
  r.fulfill({
    status: 200,
    contentType: "text/javascript",
    body: "export {};",
  }),
);
const shot = (name) => page.screenshot({ path: out + "/" + name + ".png" });
try {
  await page.goto(origin + "/front", { waitUntil: "networkidle" });
  await page.evaluate(async (css) => {
    for (const path of css) await import(path);
    const [
      { Renderer },
      { prepareBattle },
      game,
      front,
      combat,
      { hudMarkup },
      { Minimap },
      { frontUpgradeStrip },
    ] = await Promise.all([
      import("/src/client/render.ts"),
      import("/src/client/battle-loading.ts"),
      import("/src/shared/game.ts"),
      import("/src/shared/front-run.ts"),
      import("/src/shared/front-combat.ts"),
      import("/src/client/hud.ts"),
      import("/src/client/minimap.ts"),
      import("/src/client/front-upgrade-ui.ts"),
    ]);
    const id = "local";
    const {
      createBuddyBattleState,
      equipBattleBuddy,
      activateBuddySkill,
      tickBuddyCombat,
      BUDDY_COMBAT,
    } = await import("/src/shared/buddy-combat.ts");
    const { placeControls, defaultLayout, updateScopeButtons } =
      await import("/src/client/layout.ts");
    const $ = (sel) => document.querySelector(sel);
    $("#boot-screen")?.remove();
    $("#portrait")?.remove();
    for (const sel of ["#pause", "#controls", "#minimap"])
      $(sel).hidden = false;
    $("#swap").hidden = true;
    const renderer = new Renderer(
      $("#world"),
      front.FRONT_RUN_CONFIG.enemyCap + 1,
    );
    const map = new Minimap();
    const create = (runId) => {
      const run = front.createFrontRun({
        runId,
        mode: "survival",
        fusion: true,
        survivalBuildVersion: 1,
        seed: 145,
        players: [{ id }],
      });
      const offer = run.upgrades[id].offer;
      if (
        !front.chooseFrontUpgrade(run, id, {
          runId,
          requestId: "init",
          offerId: offer.id,
          revision: offer.revision,
          cardId: offer.defaultCardId,
        })
      )
        throw Error("初期カードの選択に失敗");
      return run;
    };
    let run = create("warmup"),
      w = run.world,
      p = w.players[0];
    console.log("QA " + w.phase);
    await prepareBattle(
      renderer,
      w,
      id,
      () => false,
      () => {},
    );
    const draw = (dt = 1 / 30, playing = true) => {
      const info = { ...front.getFrontRunView(run, id), ...preview };
      $("#hud").innerHTML = w.front
        ? hudMarkup(w, id, "", info.maxHp, undefined, {
            mission: "生存戦 · 2:00",
            detail: "経験値 " + info.xp,
            weapon: "強化 " + info.picks,
            help: "",
          })
        : hudMarkup(w, id, "");
      if (w.front)
        $(".weapon-hud")?.insertAdjacentHTML(
          "beforeend",
          frontUpgradeStrip(info, "/"),
        );
      map.draw(w, id, 0, performance.now());
      renderer.render(w, id, dt, 0, -0.132, undefined, playing);
    };
    let preview;
    function setup(stage, level = 1) {
      run = create("stage-" + stage + "-" + level + "-" + innerWidth);
      w = run.world;
      p = w.players[0];
      Object.assign(p, { x: 0, y: 0, z: 8, yaw: 0 });
      const layout = defaultLayout();
      placeControls(layout);
      updateScopeButtons(layout, {
        visible: true,
        available: true,
        scoped: false,
      });
      w.time = 120;
      const r = w.front.players[id];
      const card =
        stage === "freeze"
          ? "frost-rounds"
          : stage === "burn"
            ? "fire-rounds"
            : "chain-lightning";
      for (const key of Object.keys(r.levels)) r.levels[key] = 0;
      const selected = stage === "hit" ? "blast-core" : card;
      r.levels[selected] = level;
      r.elementOrder = stage === "hit" ? [] : [card];
      preview = {
        levels: { ...r.levels },
        elementOrder: r.elementOrder,
        picks: level,
      };
      const lineup = [
        ["ant", 0.4, -2],
        ["spitter", 3.1, -3.5],
        ["spider", 6, -6],
        ["crawler", 1.3, -8],
        ["crawler", -3.6, -5.8],
        ["spitter", -7.4, -6],
      ];
      for (const [kind, x, z] of lineup) {
        const e = game.spawn(w, kind, x, z);
        e.active = true;
        if (stage === "chain") e.hp = 12;
      }
      tick(28);
    }
    function strike(stage) {
      const r = w.front.players[id];
      if (stage === "chain" || stage === "mix") r.lightningHits = 2;
      if (stage === "mix") {
        r.levels["fire-rounds"] = 2;
        r.levels["frost-rounds"] = 1;
        r.elementOrder.push("fire-rounds", "frost-rounds");
        preview = {
          levels: { ...r.levels },
          elementOrder: r.elementOrder,
          picks: 6,
        };
      }
      const origin = combat.beginFrontShot(w, p);
      const target = w.enemies[0],
        visual = combat.frontShotVisual(w, id);
      game.event(w, {
        type: "shot",
        owner: id,
        weapon: "rifle",
        x: p.x,
        y: 1.45,
        z: p.z,
        tx: target.x,
        ty: 1,
        tz: target.z,
        frontShotVisual: visual,
      });
      combat.frontManualHit(
        w,
        target,
        stage === "chain" ? 250 : 5,
        id,
        origin.id,
        0,
        "rifle",
        0,
        visual,
      );
      w.enemies = w.enemies.filter((e) => e.hp > 0);
      for (const e of w.enemies) if (e.hurt > 0) e.hurt -= 0.03;
      w.time += 0.033;
      draw();
      return {
        events: w.events.map((e) => e.frontEffect ?? e.type),
        kills: p.kills,
        objects: renderer.combat.items.length,
        mark: $(".combat-mark:not([hidden])")?.dataset.mark,
        streak: $(".combat-combo:not([hidden]) b")?.textContent,
        active: renderer.feedback.streak,
        frame: renderer.renderer.info.render.frame,
      };
    }
    function tick(n, playing = true) {
      for (let i = 0; i < n; i++) {
        if (playing) {
          w.time += 1 / 30;
          for (const e of w.enemies) e.hurt = Math.max(0, e.hurt - 1 / 30);
        }
        draw(1 / 30, playing);
      }
      return {
        live: !!$(".combat-feedback:not([hidden])"),
        objects: renderer.combat.items.length,
      };
    }
    async function buddy() {
      w = game.createWorld("team-" + innerWidth, 71, 1);
      game.addPlayer(w, id);
      game.addPlayer(w, "ally");
      game.start(w);
      w.time = 5;
      p = w.players[0];
      Object.assign(p, { x: 0, y: 0, z: 8, yaw: 0 });
      w.buddies = createBuddyBattleState(w);
      equipBattleBuddy(w.buddies, p, "hitomi");
      w.buddies.entries[id].chargeCycleStartedAt =
        w.time - BUDDY_COMBAT.stageSeconds * 3;
      game.spawn(w, "ant", 3, -2).active = true;
      draw();
      await renderer.prepareBuddies(w);
      game.event(w, { type: "kill", owner: "ally", x: 4, y: 1, z: 0 });
      tick(1);
      const other = renderer.feedback.streak;
      if (!activateBuddySkill(w, w.buddies, id)) throw Error("スキル発動失敗");
      for (let i = 0; i < 36 && !renderer.feedback.support; i++) {
        w.time += 1 / 30;
        tickBuddyCombat(w, w.buddies, {}, 1 / 30);
        draw();
      }
      tick(3);
      return { other, label: renderer.feedback.support };
    }
    window.review = { setup, strike, tick, buddy };
  }, styles);
  for (const [width, height] of [
    [844, 390],
    [640, 360],
    [1280, 582],
  ]) {
    await page.setViewportSize({ width, height });
    for (const [name, level] of [
      ["hit", 1],
      ["chain", 3],
      ...(width === 844
        ? [
            ["freeze", 3],
            ["burn", 3],
            ["chain", 1],
            ["mix", 3],
          ]
        : []),
    ]) {
      await page.evaluate(
        ([stage, rank]) => window.review.setup(stage, rank),
        [name, level],
      );
      const frame = await page.evaluate(
        (stage) => window.review.strike(stage),
        name,
      );
      if (name === "hit") {
        // A wide blast may put a number anywhere. Check actual paint order
        // at the control centres without changing the user's layout.
        const covered = await page.evaluate(() => {
          const probe = document
            .querySelector(".damage-number")
            .cloneNode(true);
          probe.style.pointerEvents = "auto";
          document.querySelector("#damage").append(probe);
          try {
            return ["#scope", "#fire", ".vitals", "#minimap"].filter((sel) => {
              const el = document.querySelector(sel);
              const r = el.getBoundingClientRect();
              const x = r.x + r.width / 2,
                y = r.y + r.height / 2;
              probe.style.transform = `translate(-50%,-50%) translate(${x}px,${y}px)`;
              const previous = el.style.pointerEvents;
              el.style.pointerEvents = "auto";
              const stack = document.elementsFromPoint(x, y);
              el.style.pointerEvents = previous;
              return (
                !stack.includes(el) || stack.indexOf(probe) < stack.indexOf(el)
              );
            });
          } finally {
            probe.remove();
          }
        });
        assert.deepEqual(covered, []);
      }
      const bounds = await page.evaluate(() => {
        const box = (sel) =>
          document.querySelector(sel)?.getBoundingClientRect();
        const marker = box(".combat-feedback"),
          cross = box(".crosshair"),
          combo = box(".combat-combo");
        const close = (a, b) => Math.abs(a - b) < 2;
        const overlap = [
          "#fire",
          "#jump",
          "#scope",
          "#reload",
          "#pause",
          ".weapon-hud",
        ].filter((sel) => {
          const b = box(sel);
          return (
            b &&
            combo?.width &&
            b.width &&
            combo.right > b.left &&
            combo.left < b.right &&
            combo.top < b.bottom &&
            combo.bottom > b.top
          );
        });
        const numbers = [...document.querySelectorAll("#damage .damage-number")]
          .filter((el) => Number(el.style.opacity) > 0)
          .map((el) => el.getBoundingClientRect());
        const collisions = numbers.filter((a, i) =>
          numbers.some(
            (b, j) =>
              j > i &&
              a.left < b.right &&
              a.right > b.left &&
              a.top < b.bottom - 2 &&
              a.bottom > b.top + 2,
          ),
        ).length;
        return {
          collisions,
          numbers: numbers.length,
          aligned:
            !!marker &&
            !!cross &&
            close(marker.x, cross.x + cross.width / 2) &&
            close(marker.y, cross.y + cross.height / 2),
          overlap,
          tag: document.querySelector(".combat-mark")?.style.transform,
        };
      });
      console.log(width, name, level, JSON.stringify({ frame, bounds }));
      checks.push({ width, name, level, frame, bounds });
      await shot(width + "-" + name + "-" + level);
      if (name === "mix") {
        assert.ok(
          frame.events.includes("freeze") &&
            frame.events.includes("burn") &&
            frame.events.includes("chain-lightning"),
        );
      }
      if (name === "freeze" || name === "burn" || name === "mix") {
        await page.evaluate(() => window.review.tick(4));
        await shot(width + "-" + name + "-tail");
      }
      assert.ok(bounds.aligned);
      assert.deepEqual(bounds.overlap, []);
      assert.equal(bounds.collisions, 0);
      assert.equal(frame.mark, name === "chain" ? "kill" : "hit");
      if (name === "chain") {
        assert.equal(bounds.numbers, frame.kills);
        assert.equal(Number(frame.streak), frame.kills);
        assert.equal(
          frame.events.filter((e) => e === "chain-lightning").length,
          level + 1,
        );
      }
      assert.equal(
        (await page.evaluate(() => window.review.tick(1, false))).live,
        false,
      );
      const settled = await page.evaluate(() => window.review.tick(71));
      assert.equal(settled.live, false);
      assert.equal(settled.objects, 0);
    }
    const support = await page.evaluate(() => window.review.buddy());
    assert.equal(support.other, 0);
    assert.equal(support.label, "ヒトミ　大目玉の閃光");
    checks.push({ width, support });
    await shot(width + "-support");
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reduced = await page.evaluate(() => {
    window.review.setup("chain", 3);
    const frame = window.review.strike("chain");
    return {
      frame,
      transform: document.querySelector(".combat-mark").style.transform,
    };
  });
  assert.equal(reduced.transform, "");
  assert.equal(reduced.frame.kills, 5);
  checks.push({ reduced });
  if (process.argv.includes("--frames")) {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await captureFrames(page);
  }
  assert.deepEqual(errors, []);
} catch (e) {
  await shot("failure").catch(() => {});
  throw e;
} finally {
  writeFileSync(
    out + "/scene.json",
    JSON.stringify({ checks, errors }, null, 2),
  );
  await browser.close();
}

// Optional 30 fps review recording. These captions belong to the recording only.
async function captureFrames(page) {
  mkdirSync(out + "/frames", { recursive: true });
  const takes = [
    ["hit", 1, "命中の手応え", "hit-shot"],
    ["burn", 3, "火炎弾　Lv.3", "hit-shot"],
    ["freeze", 3, "氷結弾　Lv.3", "hit-shot"],
    ["chain", 1, "連鎖雷　Lv.1", "arc-three"],
    ["chain", 3, "連鎖雷　Lv.3", "arc-five"],
    ["mix", 3, "火炎・氷結・電撃", "mixed"],
    ["buddy", 1, "ヒトミの援護", null],
  ];
  const sounds = [];
  let index = 0;
  for (const [i, [kind, level, label, sfx]] of takes.entries()) {
    await page.evaluate(
      async ({ kind, level, label, i, total }) => {
        if (kind === "buddy") await window.review.buddy();
        else window.review.setup(kind, level);
        const panel =
          document.querySelector("#review-take") ??
          document.createElement("aside");
        panel.id = "review-take";
        panel.style.cssText =
          "position:fixed;z-index:30;left:21%;bottom:26px;padding:9px 62px 10px 16px;border-left:4px solid var(--gold);background:linear-gradient(100deg,rgba(4,18,28,.95) 42%,transparent);color:white;font:bold 22px/1.3 system-ui;pointer-events:none";
        const note = document.createElement("small");
        note.style.cssText =
          "display:block;font-size:12px;letter-spacing:.12em;color:var(--gold);margin-bottom:4px";
        note.textContent =
          i +
          1 +
          " / " +
          total +
          "　" +
          (kind === "buddy" ? "進撃" : "生存戦") +
          "　試験用の配置";
        panel.replaceChildren(note, label);
        document.body.append(panel);
      },
      { kind, level, label, i, total: takes.length },
    );
    for (let f = 0; f < 45; f++) {
      if (sfx && (f === 9 || (kind === "hit" && f === 23))) {
        await page.evaluate((name) => window.review.strike(name), kind);
        sounds.push({ frame: index, sfx });
      } else await page.evaluate(() => window.review.tick(1));
      await page.screenshot({
        type: "jpeg",
        quality: 95,
        path: out + "/frames/" + String(index++).padStart(4, "0") + ".jpg",
      });
    }
    console.log("収録", label, index);
  }
  writeFileSync(out + "/sounds.json", JSON.stringify(sounds, null, 2));
}
