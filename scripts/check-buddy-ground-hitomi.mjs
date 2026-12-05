// バディ接地移動の試作（ヒトミ先行）の実ブラウザ確認。ローカル Vite（開発サーバー）専用。
// 使い方: ORIGIN=http://127.0.0.1:5197 EVIDENCE_DIR=<Viteの監視外> node scripts/check-buddy-ground-hitomi.mjs
// - ヒトミを初回バディに選んだ通常セーブを用意して出撃する（既存の check-buddy-*-game と同じ入り方）。
// - 兵士を歩かせてヒトミの追従（位置・速度・Idle/Follow・Follow 再生倍率）を標本化する。
// - スキルを射程外で発動し、最寄りの敵へ歩いて近づいてから発動することを確かめる。
// 証跡（スクリーンショット・録画・results.json）は EVIDENCE_DIR へ書く。
import { chromium, errors as playwrightErrors, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const origin = process.env.ORIGIN ?? "http://127.0.0.1:5197";
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error("Local only");
const out = process.env.EVIDENCE_DIR;
if (!out) throw Error("EVIDENCE_DIR が必要です（Vite の監視範囲の外）");
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.TEST_BROWSER_CHANNEL ?? "chrome",
  args: ["--use-angle=d3d11"],
});
const viewport = { width: 1280, height: 720 };
// 録画は Playwright の recordVideo（ffmpeg が要る）ではなく、ページ内の MediaRecorder で
// ゲーム画面の canvas を webm に録る（追加のダウンロードをしない）。
const context = await browser.newContext({ viewport, serviceWorkers: "block" });
const startRecording = () =>
  page.evaluate(() => {
    const canvas = [...document.querySelectorAll("canvas")].sort(
      (a, b) => b.width * b.height - a.width * a.height,
    )[0];
    if (!canvas || !window.MediaRecorder) return false;
    const chunks = [];
    const rec = new MediaRecorder(canvas.captureStream(30), {
      mimeType: "video/webm",
      videoBitsPerSecond: 4_000_000,
    });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.start(500);
    window.__rec = { rec, chunks };
    return true;
  });
const stopRecording = () =>
  page.evaluate(async () => {
    const r = window.__rec;
    if (!r) return null;
    await new Promise((resolve) => {
      r.rec.onstop = resolve;
      r.rec.stop();
    });
    const blob = new Blob(r.chunks, { type: "video/webm" });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  });
const page = await context.newPage();
const errors = [];
const result = { origin, samples: {}, shots: [] };
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(60000);
const shot = async (name) => {
  const file = path.join(out, `${name}.png`);
  await page.screenshot({ path: file });
  result.shots.push(path.basename(file));
};
const sample = () =>
  page.evaluate(async () => {
    const { buddyFollowRawRate, buddyFollowTimeScale } =
      await import("/src/client/buddy-gait.ts");
    const w = window.testWorld,
      p = w.players[0],
      b = w.buddies.entries.solo,
      e = window.testView.buddies.entries.get("solo");
    const speed = Math.hypot(b.vx ?? 0, b.vz ?? 0);
    return {
      t: +w.time.toFixed(3),
      player: { x: +p.x.toFixed(3), z: +p.z.toFixed(3) },
      buddy: { x: +b.x.toFixed(3), z: +b.z.toFixed(3) },
      shown: e.position
        ? { x: +e.position.x.toFixed(3), z: +e.position.z.toFixed(3) }
        : null,
      gap: +Math.hypot(b.x - p.x, b.z - p.z).toFixed(3),
      speed: +speed.toFixed(3),
      motion: e.motion,
      timeScale: +(
        e.actions?.get("Follow")?.getEffectiveTimeScale() ?? 0
      ).toFixed(3),
      expectedScale: +buddyFollowTimeScale("hitomi", speed).toFixed(3),
      rawRate: +buddyFollowRawRate("hitomi", speed).toFixed(3),
      relocatedAt: b.relocatedAt ?? null,
      relocateReason: b.relocateReason ?? null,
      approach: !!b.skillApproach,
      pending: !!b.skillPending,
      skillStartedAt: b.skillStartedAt,
      lastSkillAt: b.lastSkillAt,
      weakened: w.enemies.filter((e) => e.hp > 0 && (e.weakUntil ?? 0) > w.time)
        .length,
      sealed: w.time < (b.sealedUntil ?? 0),
    };
  });
const sampleFor = async (seconds, every = 100) => {
  const rows = [];
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    rows.push(await sample());
    await page.waitForTimeout(every);
  }
  return rows;
};

try {
  await page.route("**/buddy-seed", (r) =>
    r.fulfill({ contentType: "text/html", body: "<html></html>" }),
  );
  await page.goto(origin + "/buddy-seed");
  await page.evaluate(async () => {
    const { freshProgress, newSaveKey } =
      await import("/src/client/progression-save.ts");
    const { freshBuddyProgress, chooseStarterBuddy } =
      await import("/src/shared/buddy-progression.ts");
    const { ENEMY_REPORT_NAMES } =
      await import("/src/shared/enemy-identity.ts");
    const s = freshProgress("normal");
    s.buddies = chooseStarterBuddy(freshBuddyProgress(), "hitomi");
    s.encounters = Object.fromEntries(
      Object.keys(ENEMY_REPORT_NAMES).map((id) => [id, "solo"]),
    );
    localStorage.setItem(newSaveKey("normal"), JSON.stringify(s));
    localStorage.setItem("swarm-front-player-name-v1", "ヒトミ接地検証");
  });
  for (const [file, extra] of [
    [
      "render.ts",
      "const r=Renderer.prototype.render;Renderer.prototype.render=function(...a){if(a[0]){window.testWorld=a[0];window.testView=this;const q=a[0].players[0];if(q){q.safe=999;q.hp=Math.max(q.hp,120);}}return r.apply(this,a)};",
    ],
    [
      "input.ts",
      "const r=Controls.prototype.read;Controls.prototype.read=function(...a){window.testControls=this;return r.apply(this,a)};",
    ],
  ])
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
  await page.goto(origin + "/", { timeout: 120000 });
  const tap = async (sel) => {
    await page.waitForFunction(
      () => !document.querySelector(".split-shutter,.menu-route-shutter"),
    );
    await page.locator(sel).click();
  };
  await tap(".title-entry-start");
  await tap("#solo");
  // 作戦選択は演出の途中だとクリックが空振りするので、次の画面が出るまで押し直す。
  const next = page
    .locator("#pt-confirm:visible, #pt-offer-later:visible, #pt-start:visible")
    .first();
  for (let i = 0; i < 6; i++) {
    if (await page.locator('[data-operation="advance"]:visible').count())
      await tap('[data-operation="advance"]');
    if (
      await next
        .waitFor({ timeout: 8000 })
        .then(() => true)
        .catch(() => false)
    )
      break;
  }
  if (await page.locator("#pt-confirm:visible").count())
    await tap("#pt-confirm");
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
  const guide = await page
    .locator("#pt-tutorial-skip")
    .waitFor({ state: "visible", timeout: 30000 })
    .then(() => true)
    .catch((error) => {
      if (error instanceof playwrightErrors.TimeoutError) return false;
      throw error;
    });
  if (guide) await tap("#pt-tutorial-skip");
  await page.waitForFunction(
    () =>
      window.testWorld?.phase === "battle" &&
      window.testWorld.buddies?.entries.solo?.buddyId === "hitomi" &&
      window.testView?.buddies?.entries.get("solo")?.model,
  );
  await page.locator(".operation-cue").waitFor({ state: "detached" });
  // 検証中はスキルを勝手に溜めない（段階0から）。
  await page.evaluate(() => {
    const w = window.testWorld;
    w.buddies.entries.solo.chargeCycleStartedAt = w.time;
  });

  result.recording = await startRecording();
  // スキル: 射程外の最寄りの敵へ近づいてから発動。敵の座標は書き換えても
  // 敵側の内部状態で戻るため、出撃直後に「最寄りの敵が射程外 6〜30m」の瞬間を待って押す。
  await page.evaluate(() => {
    const w = window.testWorld;
    w.buddies.entries.solo.chargeCycleStartedAt = w.time - 24.1; // 段階3
  });
  const reach = await page.evaluate(async () => {
    const { buddySkillReach } = await import("/src/shared/buddy-combat.ts");
    return buddySkillReach("hitomi", 3);
  });
  // 述語は同期関数にする（async だと Promise が真とみなされ待たない）。
  // 画面に映るよう、最寄りの敵がカメラ前方（兵士の向きから±45°）にいる場面を優先する。
  const ready = (front) =>
    page.waitForFunction(
      ([reach, front]) => {
        const w = window.testWorld,
          p = w.players[0],
          b = w.buddies.entries.solo;
        const e = w.enemies
          .filter((e) => e.hp > 0)
          .sort(
            (a, c) =>
              Math.hypot(a.x - b.x, a.z - b.z) -
              Math.hypot(c.x - b.x, c.z - b.z),
          )[0];
        if (!e) return false;
        const d = Math.hypot(e.x - b.x, e.z - b.z);
        const dx = e.x - p.x,
          dz = e.z - p.z;
        const ahead =
          (dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw)) /
          Math.max(1e-6, Math.hypot(dx, dz));
        return d > reach + 3 && d < 20 && (!front || ahead > 0.7);
      },
      [reach, front],
      { timeout: 45000, polling: 50 },
    );
  await ready(false);
  // 画面に映すため、兵士（カメラ）を最寄りの敵へ向ける（入力側の yaw を設定）。
  result.skillInFront = await page.evaluate(() => {
    const w = window.testWorld,
      p = w.players[0],
      b = w.buddies.entries.solo;
    const e = w.enemies
      .filter((e) => e.hp > 0)
      .sort(
        (a, c) =>
          Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z),
      )[0];
    window.testControls.input.yaw = Math.atan2(e.x - p.x, -(e.z - p.z));
    return true;
  });
  await page.waitForTimeout(120);
  result.skillSetup = await page.evaluate(async () => {
    const { buddySkillReach } = await import("/src/shared/buddy-combat.ts");
    const w = window.testWorld,
      b = w.buddies.entries.solo;
    const near = w.enemies
      .filter((e) => e.hp > 0)
      .map((e) => ({
        id: e.id,
        kind: e.kind,
        d: +Math.hypot(e.x - b.x, e.z - b.z).toFixed(2),
      }))
      .sort((a, c) => a.d - c.d);
    return {
      t: w.time,
      reach: buddySkillReach("hitomi", 3),
      nearest: near[0],
      enemies: near.length,
    };
  });
  const pressAt = await page.evaluate(() => window.testWorld.time);
  await page.keyboard.down("KeyG");
  await page.waitForTimeout(60);
  await page.keyboard.up("KeyG");
  const approach = [];
  result.afterPress = await sample();
  approach.push(result.afterPress);
  let castShot = false;
  let pressShot = false;
  const end = Date.now() + 8000;
  let midShot = false;
  while (Date.now() < end) {
    const s = await sample();
    approach.push(s);
    if (!pressShot && s.approach) {
      await shot("05-skill-press");
      pressShot = true;
    } else if (!midShot && s.approach && s.speed > 1) {
      await shot("06-skill-approach");
      midShot = true;
    }
    // スクリーンショットに時間がかかるため、発動は skillStartedAt で検出する。
    if (!castShot && s.skillStartedAt >= pressAt) {
      await shot("07-skill-cast");
      castShot = true;
      result.atCast = await page.evaluate(() => {
        const w = window.testWorld,
          b = w.buddies.entries.solo;
        return {
          t: w.time,
          origin: b.skillOrigin,
          enemies: w.enemies
            .filter((e) => e.hp > 0)
            .map((e) => ({
              id: e.id,
              kind: e.kind,
              x: +e.x.toFixed(2),
              y: +e.y.toFixed(2),
              z: +e.z.toFixed(2),
              d: +Math.hypot(e.x - b.x, e.z - b.z).toFixed(2),
            }))
            .sort((a, c) => a.d - c.d)
            .slice(0, 4),
        };
      });
    }
    if (castShot && s.lastSkillAt >= pressAt) {
      approach.push(await sample()); // 着弾後の弱点露出の付与数
      break;
    }
    await page.waitForTimeout(80);
  }
  result.samples.approach = approach;
  result.skill = await page.evaluate((pressAt) => {
    const w = window.testWorld,
      b = w.buddies.entries.solo;
    const target = w.enemies
      .filter((e) => e.hp > 0)
      .sort(
        (a, c) =>
          Math.hypot(a.x - b.skillOrigin.x, a.z - b.skillOrigin.z) -
          Math.hypot(c.x - b.skillOrigin.x, c.z - b.skillOrigin.z),
      )[0];
    return {
      pressAt,
      skillStartedAt: b.skillStartedAt,
      lastSkillAt: b.lastSkillAt,
      skillStage: b.skillStage,
      origin: b.skillOrigin,
      timeToCast: b.skillStartedAt - pressAt,
      originToNearestEnemy: target
        ? Math.hypot(target.x - b.skillOrigin.x, target.z - b.skillOrigin.z)
        : null,
      time: w.time,
      weakened: w.enemies
        .filter((e) => (e.weakUntil ?? 0) > w.time)
        .map((e) => ({ id: e.id, kind: e.kind, weakUntil: e.weakUntil })),
    };
  }, pressAt);
  await page.waitForTimeout(600);
  await shot("08-after-skill");
  // 1. 停止中: 立ち位置の不感帯で止まり Idle。
  result.samples.idle = await sampleFor(2);
  await shot("01-idle");
  // 2. 前進（W）: 遅れてついてくる。先回りしない。
  await page.keyboard.down("KeyW");
  const walk = [];
  for (let i = 0; i < 4; i++) {
    walk.push(...(await sampleFor(0.75)));
    await shot(`02-walk-${i + 1}`);
  }
  await page.keyboard.up("KeyW");
  result.samples.walk = walk;
  // 3. 横移動（D）→ 停止して追いつく。
  await page.keyboard.down("KeyD");
  result.samples.strafe = await sampleFor(1.5);
  await shot("03-strafe");
  await page.keyboard.up("KeyD");
  result.samples.arrive = await sampleFor(3);
  await shot("04-arrive");
  // 後退（S）: 兵士がカメラ側へ戻り、ヒトミが画面内で遅れてついてくる様子を撮る。
  await page.keyboard.down("KeyS");
  const back = [];
  back.push(...(await sampleFor(0.6)));
  await shot("04b-backstep-1");
  back.push(...(await sampleFor(0.6)));
  await shot("04b-backstep-2");
  await page.keyboard.up("KeyS");
  back.push(...(await sampleFor(2.5)));
  await shot("04b-backstep-arrive");
  result.samples.backstep = back;

  const webm = await stopRecording();
  if (webm) {
    fs.writeFileSync(
      path.join(out, "hitomi-ground-walk-and-skill.webm"),
      Buffer.from(webm, "base64"),
    );
    result.video = "hitomi-ground-walk-and-skill.webm";
  }
  await tap("#pause");
  await tap("#pt-retire");
  await tap("#pt-confirm");
  await page.waitForFunction(() => window.testView.buddies.entries.size === 0);
  result.errors = errors;
} catch (error) {
  result.failure = String(error);
  result.errors = errors;
  await page
    .screenshot({ path: path.join(out, "failure.png") })
    .catch(() => {});
  throw error;
} finally {
  await page.close().catch(() => {});
  await context.close().catch(() => {});
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify(result, null, 2),
  );
  await browser.close();
}
console.log(
  JSON.stringify({
    shots: result.shots.length,
    video: result.video,
    skill: result.skill,
    errors: result.errors,
  }),
);
