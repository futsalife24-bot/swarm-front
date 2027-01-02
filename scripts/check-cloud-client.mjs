import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=d3d11"],
});
const out = "dist-validation/cloud-client";
fs.mkdirSync(out, { recursive: true });
const errors = [];
async function device() {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const p = await context.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  // An HTTP proxy to the real local Worker; no API responses are fabricated.
  await p.route("**/api/cloud/**", async (route) => {
    const request = route.request();
    const response = await route.fetch({
      url: "http://127.0.0.1:8793" + new URL(request.url()).pathname,
      headers: {
        ...request.headers(),
        origin: "http://127.0.0.1:8793",
        host: "127.0.0.1:8793",
      },
    });
    await route.fulfill({ response });
  });
  await p.goto("http://127.0.0.1:5197");
  await p.waitForFunction(() => !!window.__playtest);
  return p;
}
try {
  const a = await device(),
    b = await device();
  const code = await a.evaluate(async () => {
    const save = await import("/src/client/progression-save.ts");
    save.initializeProgress("normal");
    const local = save.loadProgress("normal");
    local.receipts = ["offline-1", "offline-2", "offline-3"];
    local.weeklyPending = [...local.receipts];
    save.persistProgress(local);
    return (await import("/src/client/cloud-save.ts")).createCloudSave();
  });
  assert.equal(
    await a.evaluate(async () => {
      const s = (await import("/src/client/progression-save.ts")).loadProgress(
        "normal",
      );
      return s.weekly.campaign.length;
    }),
    3,
  );
  const coins = await a.evaluate(async () => {
    const save = await import("/src/client/progression-save.ts"),
      cloud = await import("/src/client/cloud-save.ts");
    const s = save.loadProgress("normal");
    s.coins += 12;
    save.persistProgress(s);
    await cloud.syncCloud();
    if (cloud.cloudStatus().status !== "saved")
      throw Error("first sync failed");
    return s.coins;
  });
  assert.equal(
    await b.evaluate(async (code) => {
      const cloud = await import("/src/client/cloud-save.ts");
      const remote = await cloud.inspectCloud(code);
      await cloud.restoreCloud(code, remote, null);
      return remote.save.coins;
    }, code),
    coins,
  );
  await b.evaluate(async () => {
    const save = await import("/src/client/progression-save.ts"),
      cloud = await import("/src/client/cloud-save.ts");
    const s = save.loadProgress("normal");
    s.coins += 15;
    for (const run of ["client-a", "client-b", "client-c"])
      s.receipts.push(run);
    s.weeklyPending = ["client-a", "client-b", "client-c"];
    save.persistProgress(s);
    await cloud.syncCloud();
  });
  assert.equal(
    await a.evaluate(async () => {
      const save = await import("/src/client/progression-save.ts"),
        cloud = await import("/src/client/cloud-save.ts");
      const s = save.loadProgress("normal");
      s.coins += 1;
      save.persistProgress(s);
      await cloud.syncCloud();
      return cloud.cloudStatus().status;
    }),
    "conflict",
  );
  const restored = await a.evaluate(async (code) => {
    const save = await import("/src/client/progression-save.ts"),
      cloud = await import("/src/client/cloud-save.ts");
    const remote = await cloud.inspectCloud(code);
    await cloud.restoreCloud(
      code,
      remote,
      localStorage.getItem(save.newSaveKey("normal")),
    );
    await cloud.syncCloud();
    const next = await cloud.claimCloudWeekly("campaign-3");
    return { coins: next.save.coins, claimed: next.save.weekly.claimed };
  }, code);
  assert.equal(restored.coins, coins + 15 + 150);
  assert.deepEqual(restored.claimed, ["campaign-3"]);
  // Device B has not observed the 150-coin grant. Explicit local adoption must
  // fail on every retry and leave cloud coins/claimed coherent.
  for (let retry = 0; retry < 2; retry++) {
    assert.equal(
      await b.evaluate(async (code) => {
        const cloud = await import("/src/client/cloud-save.ts");
        const remote = await cloud.inspectCloud(code);
        try {
          await cloud.keepLocalAfterConflict(remote.version);
          return "unexpected overwrite";
        } catch (error) {
          return error.message.includes("報酬を守る")
            ? "protected"
            : error.message;
        }
      }, code),
      "protected",
    );
  }
  assert.equal(
    await a.evaluate(
      async (code) =>
        (await (await import("/src/client/cloud-save.ts")).inspectCloud(code))
          .save.coins,
      code,
    ),
    restored.coins,
  );
  await b.evaluate(async (code) => {
    const c = await import("/src/client/cloud-save.ts"),
      s = await import("/src/client/progression-save.ts");
    await c.restoreCloud(
      code,
      await c.inspectCloud(code),
      localStorage.getItem(s.newSaveKey("normal")),
    );
  }, code);
  const daily = await a.evaluate(async (code) => {
    const c = await import("/src/client/cloud-save.ts"),
      remote = await c.inspectCloud(code);
    return c.admitDailyDefense(crypto.randomUUID(), remote.day);
  }, code);
  const protectedAdoption = async () =>
    b.evaluate(async (code) => {
      const c = await import("/src/client/cloud-save.ts"),
        remote = await c.inspectCloud(code);
      try {
        await c.keepLocalAfterConflict(remote.version);
        return false;
      } catch {
        return c.cloudStatus().status === "conflict";
      }
    }, code);
  assert.equal(await protectedAdoption(), true);
  await b.evaluate(async (code) => {
    const c = await import("/src/client/cloud-save.ts"),
      s = await import("/src/client/progression-save.ts");
    await c.restoreCloud(
      code,
      await c.inspectCloud(code),
      localStorage.getItem(s.newSaveKey("normal")),
    );
  }, code);
  await a.evaluate(async () => {
    const c = await import("/src/client/cloud-save.ts"),
      s = await import("/src/client/progression-save.ts"),
      r = await import("/src/shared/daily-rewards.ts"),
      p = await import("/src/shared/progression.ts");
    const local = s.loadProgress("normal"),
      run = local.dailyDefense.run;
    s.persistProgress(
      r.collectDefense(local, run, [
        p.rollWeapon(
          run + "-drop-1",
          1,
          "normal",
          false,
          local.serial,
          () => 0.1,
        ),
      ]),
    );
    await c.syncCloud();
  });
  assert.equal(await protectedAdoption(), true);
  const finalSave = await a.evaluate(
    async (code) =>
      (await (await import("/src/client/cloud-save.ts")).inspectCloud(code))
        .save,
    code,
  );
  assert.equal(finalSave.inventory.length, daily.save.inventory.length + 1);
  assert.equal(finalSave.coins, restored.coins);
  await a.evaluate(async () => {
    await (await import("/src/client/cloud-save.ts")).deleteCloudSave();
  });
  const recreated = await a.evaluate(async () => {
    const c = await import("/src/client/cloud-save.ts"),
      s = await import("/src/client/progression-save.ts");
    const before = s.loadProgress("normal");
    const code = await c.createCloudSave();
    const local = s.loadProgress("normal");
    const claimedAgain = await c.claimCloudWeekly("campaign-3");
    await c.deleteCloudSave();
    return {
      before: before.weekly,
      local: local.weekly,
      remote: claimedAgain.save.weekly,
      coins: claimedAgain.save.coins,
    };
  });
  assert.deepEqual(recreated.local, recreated.before);
  assert.deepEqual(recreated.remote, recreated.before);
  assert.equal(recreated.coins, finalSave.coins);
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    out + "/checks.json",
    JSON.stringify(
      {
        pass: true,
        checks: [
          "same code returns newer progress",
          "second device restore",
          "offline event queue acknowledgement",
          "pre-cloud wins credited during account creation",
          "repeated stale local adoption cannot erase weekly reward",
          "stale local adoption cannot erase daily guarantee or collected drop",
          "conflict fence",
          "explicit restore",
          "weekly reward",
          "delete cloud only",
          "delete and recreate preserves weekly progress and prevents duplicate reward",
        ],
        errors,
      },
      null,
      2,
    ),
  );
  console.log("CLOUD CLIENT PASS");
} finally {
  await browser.close();
}
