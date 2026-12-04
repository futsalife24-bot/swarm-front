import { chromium, expect } from "@playwright/test";
import fs from "node:fs";
import { localCreationKey } from "../tests/credentials.ts";
const origin = process.env.ORIGIN ?? "http://127.0.0.1:5196";
const endpoint = process.env.ENDPOINT ?? "http://127.0.0.1:8821";
const out = "dist-validation/buddy-product-coop";
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  channel: "msedge",
  args: ["--use-angle=d3d11"],
});
const pages = [],
  results = [],
  errors = [],
  connections = [];
let step = "two-product-buddies";
const missionFailed = (p) =>
  p.getByRole("heading", { name: "MISSION FAILED", exact: true });
const battleControls = (p) => p.locator('body[data-screen="battle"] #controls');
const screenState = (p) =>
  p.evaluate(() => ({
    screen: document.body.dataset.screen ?? "boot",
    heading: document.querySelector("#ui h1")?.textContent?.trim(),
    time:
      document.querySelector(".result-summary .stats b")?.textContent ??
      window.testWorld?.time ?? null,
  }));
const requireBattle = async (p) => {
  if (!(await battleControls(p).isVisible())) {
    throw new Error(
      `戦闘画面と #controls が必要です。${JSON.stringify(await screenState(p))}`,
    );
  }
};
const waitForBattle = async (p) => {
  await battleControls(p).or(missionFailed(p)).waitFor({ timeout: 120000 });
  await requireBattle(p);
};
const tap = async (p, target, screen) => {
  const locator = typeof target === "string" ? p.locator(target) : target;
  const checkTarget = async () => {
    const current = await screenState(p);
    if ((screen && current.screen !== screen) || !(await locator.isVisible())) {
      throw new Error(`${locator} を操作できません。${JSON.stringify(current)}`);
    }
  };
  await checkTarget();
  if (await p.locator(".split-shutter,.menu-route-shutter").count()) {
    await p.waitForFunction(
      () => !document.querySelector(".split-shutter,.menu-route-shutter"),
      null,
      { timeout: 5000 },
    );
    await checkTarget();
  }
  await locator.click({ timeout: 3000 });
};
const snap = (p) =>
  p.evaluate(() => ({
    run: window.testWorld?.run,
    time: window.testWorld?.time,
    localId: window.testOwner,
    players: window.testWorld?.players.map((p) => ({
      id: p.id,
      x: p.x,
      z: p.z,
      hp: p.hp,
      connected: p.connected,
    })),
    combat: window.testWorld?.buddies,
    entries: [...(window.testView?.buddies?.entries.values() ?? [])].map(
      (e) => ({
        key: e.key,
        owner: e.owner,
        kind: e.kind,
        loaded: !!e.model,
        visible: e.root.visible,
        motion: e.motion,
        error: e.error,
      }),
    ),
  }));
const startSortie = async () => {
  const response = await fetch(`${endpoint}/rooms`, {
    method: "POST",
    headers: { "X-Room-Creation-Key": localCreationKey() },
    body: JSON.stringify({ name: "バディ製品導線の隔離検査", listed: false }),
  });
  expect(response.status).toBe(200);
  const { code } = await response.json();
  for (const [width, height, buddyId] of [
    [844, 390, "tatara"],
    [640, 360, "tobari"],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      serviceWorkers: "block",
    });
    pages.push(p);
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("websocket", (ws) => {
      if (!ws.url().includes(":8821/rooms/")) return;
      const item = { buddyId, opened: Date.now(), events: [] };
      connections.push(item);
      const recordFrame = (direction) => ({ payload }) => {
        const event = {
          at: Date.now(),
          direction,
          type: Buffer.isBuffer(payload) ? "binary" : "non-json",
        };
        try {
          const message = JSON.parse(String(payload));
          event.type = typeof message?.type === "string" ? message.type : "json";
          if (typeof message?.reason === "string") event.reason = message.reason;
        } catch {}
        item.events.push(event);
      };
      ws.on("framereceived", recordFrame("received"));
      ws.on("framesent", recordFrame("sent"));
      ws.on("close", () =>
        item.events.push({ at: Date.now(), type: "closed" }),
      );
    });
    await p.route("**/buddy-seed", (r) =>
      r.fulfill({ contentType: "text/html", body: "<html></html>" }),
    );
    await p.goto(origin + "/buddy-seed");
    await p.evaluate(async (id) => {
      const { freshProgress, newSaveKey } =
        await import("/src/client/progression-save.ts");
      const { freshBuddyProgress, chooseStarterBuddy } =
        await import("/src/shared/buddy-progression.ts");
      const { ENEMY_REPORT_NAMES } =
        await import("/src/shared/enemy-identity.ts");
      const s = freshProgress("normal");
      s.buddies = chooseStarterBuddy(freshBuddyProgress(), id);
      s.encounters = Object.fromEntries(
        Object.keys(ENEMY_REPORT_NAMES).map((id) => [id, "solo"]),
      );
      localStorage.setItem(newSaveKey("normal"), JSON.stringify(s));
      localStorage.setItem("swarm-front-player-name-v1", "協力バディ検証" + id);
    }, buddyId);
    await p.route(/\/src\/client\/render\.ts(?:\?.*)?$/, async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        body:
          (await response.text()) +
          "\nconst r=Renderer.prototype.render;Renderer.prototype.render=function(...a){window.testWorld=a[0];window.testOwner=a[1];window.testView=this;return r.apply(this,a)};",
      });
    });
    await p.goto(origin + "/?coop=1", { timeout: 120000 });
    await p.locator("#room-join").waitFor();
    const joinScreen = (await screenState(p)).screen;
    await tap(p, ".coop-advanced summary", joinScreen);
    await p.locator("#endpoint").fill(endpoint);
    await p.locator("#endpoint").dispatchEvent("change");
    await p.locator("#room-id").fill(code);
    await tap(p, "#room-join", joinScreen);
    await p.locator("#begin").waitFor({ timeout: 120000 });
    if (pages.length === 1)
      await expect(p.locator("#begin")).toBeEnabled({ timeout: 120000 });
    console.log(`参加と実素材の準備 ${width} ${buddyId}`);
  }
  const [host] = pages;
  await Promise.all(
    pages.map((p) =>
      expect(p.locator(".squad-member .member-status.is-ready")).toHaveCount(2, {
        timeout: 120000,
      }),
    ),
  );
  await expect(host.locator("#begin")).toBeEnabled({ timeout: 120000 });
  await host.bringToFront();
  await tap(host, "#begin", "lobby");
  await Promise.all(pages.map(waitForBattle));
  return pages;
};
try {
  const [a, b] = await startSortie();
  for (const p of pages) {
    await expect
      .poll(
        async () => (await snap(p)).entries.filter((e) => e.loaded).length,
        { timeout: 60000 },
      )
      .toBe(2);
    await p.locator(".operation-cue").waitFor({ state: "detached" });
  }
  const initial = await Promise.all(pages.map(snap));
  expect(initial[0].run).toBe(initial[1].run);
  expect(initial[0].localId).not.toBe(initial[1].localId);
  expect(initial[0].entries.map((e) => e.kind).sort()).toEqual([
    "tatara",
    "tobari",
  ]);
  results.push({ type: "two-product-buddies", snapshots: initial });
  await Promise.all(
    pages.map((p, i) => p.screenshot({ path: `${out}/two-${i}.png` })),
  );
  await a.bringToFront();
  step = "button-skill-synced";
  // 自動チャージ：1段階（8秒）溜まるまで押せない。
  await expect(a.locator("#buddy")).toHaveAttribute("aria-disabled", "false", {
    timeout: 20000,
  });
  await tap(a, "#buddy", "battle");
  await expect
    .poll(
      async () =>
        (await snap(b)).combat.entries[initial[0].localId].lastSkillAt,
    )
    .toBeGreaterThanOrEqual(0);
  const used = (await snap(b)).combat.entries[initial[0].localId];
  // 未設定同士の一致で再接続確認が素通りしないよう、発動で周回が始まっていることを先に確かめる。
  expect(Number.isFinite(used.chargeCycleStartedAt)).toBe(true);
  expect(used.skillStage).toBeGreaterThanOrEqual(1);
  results.push({
    type: "button-skill-synced",
    chargeCycleStartedAt: used.chargeCycleStartedAt,
    skillStage: used.skillStage,
    lastSkillAt: used.lastSkillAt,
  });
  step = "product-reconnect";
  await a.reload();
  const resume = a.getByRole("button", { name: "進行中の部隊へ戻る" });
  await expect(resume).toBeVisible();
  await tap(a, resume);
  await waitForBattle(a);
  await expect
    .poll(async () => (await snap(a)).entries.filter((e) => e.loaded).length, {
      timeout: 60000,
    })
    .toBe(2);
  const restored = await snap(a);
  expect(restored.localId).toBe(initial[0].localId);
  // 再接続でチャージ周回（発動時に始まった周回）がリセットされず保持される。
  expect(restored.combat.entries[restored.localId].chargeCycleStartedAt).toBe(
    used.chargeCycleStartedAt,
  );
  expect(new Set(restored.entries.map((e) => e.owner)).size).toBe(2);
  results.push({
    type: "product-reconnect",
    chargeCycleKept: true,
    snapshot: restored,
  });
  await a.screenshot({ path: `${out}/reconnected.png` });

  step = "product-leave-result-return";
  await Promise.all(
    pages.map((p) => expect(missionFailed(p)).toBeVisible({ timeout: 60000 })),
  );
  await a.screenshot({ path: `${out}/mission-failed.png` });
  const failed = await screenState(a);
  // 共通ヘッダーの「戻る」は元の #regear のクリックを引き継ぐ。
  const regear = a.locator(".result-summary #regear");
  await expect(regear).toHaveText("同じ部隊のロビーへ戻る ↗");
  const lobbyMembers = a.locator(".lobby [data-fx-member]").filter({
    hasNot: a.getByText("切断中", { exact: true }),
  });
  const back = (await regear.isVisible())
    ? regear
    : a.locator(".result-summary [data-menu-back]");
  await tap(a, back, "result");
  await expect(a.locator(".lobby")).toBeVisible();
  await expect(lobbyMembers).toHaveCount(2);
  const memberIds = await lobbyMembers.evaluateAll((members) =>
    members.map((member) => member.dataset.fxMember).sort(),
  );
  expect(memberIds).toEqual(initial.map((snapshot) => snapshot.localId).sort());
  await a.screenshot({ path: `${out}/result-return.png` });
  results.push({ type: "product-leave-result-return", failed, memberIds });

  await Promise.all(pages.map((p) => p.close()));
  pages.length = 0;
  step = "product-leave";
  const [leaver, remaining] = await startSortie();
  await tap(leaver, "#pause", "battle");
  await tap(leaver, "#pause-leave", "battle");
  await tap(leaver, "#pause-quit", "battle");
  await expect.poll(async () => (await snap(leaver)).entries.length).toBe(0);
  await expect.poll(async () => (await snap(remaining)).entries.length).toBe(1);
  results.push({
    type: "product-leave",
    snapshots: await Promise.all(pages.map(snap)),
  });
  await Promise.all(
    pages.map((p, i) => p.screenshot({ path: `${out}/leave-${i}.png` })),
  );
  step = "page-errors";
  expect(errors).toEqual([]);
  console.log(JSON.stringify({ conditions: results.length, errors }));
} catch (error) {
  errors.push(`${step}: ${error}`);
  await Promise.all(
    pages.map(async (p, i) => {
      const state = await screenState(p).catch(String);
      const screenshot = `${out}/failure-${i}.png`;
      const diagnostic = `${step} player ${i}: ${JSON.stringify(state)} (${screenshot})`;
      errors.push(diagnostic);
      console.error(diagnostic);
      await p.screenshot({ path: screenshot, timeout: 5000 }).catch((failure) => {
        errors.push(`${screenshot}: ${failure}`);
      });
    }),
  );
  throw error;
} finally {
  fs.writeFileSync(
    `${out}/results.json`,
    JSON.stringify(
      {
        browser: browser.version(),
        conditions:
          "通常協力進撃。所持だけを隔離保存で準備。実World・表示の読取hook。HP・敵・時間の改変なし。",
        results,
        errors,
        connections,
      },
      null,
      2,
    ),
  );
  await browser.close();
}
