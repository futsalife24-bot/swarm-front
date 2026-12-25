import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_DELIVERED } from "../server/supply-vault";
import {
  chooseStarterBuddy,
  freshBuddyProgress,
} from "../src/shared/buddy-progression";
import { hasFirstSupplyTen } from "../src/shared/supply-contract";
import {
  allWeapons,
  dismantle,
  freshProgress,
  loadProgress,
  persistProgress,
  type ProgressSave,
} from "../src/client/progression-save";
import {
  applySupplyReceipt,
  missingSupply,
} from "../src/client/supply-rewards";
import {
  createSupplyService,
  type SupplyError,
} from "../src/client/supply-service";
import { cloudLinkUnsettled } from "../src/client/cloud-save";
import { memoryLocal, supplyWorld } from "./supply-harness";

const CLOUD_LINK = "swarm-front-cloud-link-v1";

/** ST1を勝ち、最初のバディを選んだ直後の進行。 */
function firstWin(starter = true): ProgressSave {
  const save = freshProgress("normal");
  save.missions["1:normal"] = [true, false, false];
  if (starter)
    save.buddies = chooseStarterBuddy(
      save.buddies ?? freshBuddyProgress(),
      "yosuga",
    );
  return save;
}
const pulled = (save: ProgressSave) =>
  allWeapons(save)
    .map((w) => w.id)
    .filter((id) => id.startsWith("supply_"))
    .sort();

type World = ReturnType<typeof supplyWorld>;
/** 1台の端末。補給画面（supply-menu.ts）と同じ順で保存・受領・取り戻しをする。 */
function device(world: World, code: string, save: ProgressSave) {
  const local = memoryLocal();
  persistProgress({ ...structuredClone(save), revision: 0 }, local);
  const service = createSupplyService(local, world.request, () => code);
  const progress = () => loadProgress("normal", local)!;
  return {
    local,
    service,
    progress,
    async draw(count: 1 | 10, ack = true) {
      const { pending } = await service.draw(count);
      persistProgress(applySupplyReceipt(progress(), pending!), local);
      if (ack) await service.acknowledge(pending!.requestId);
      return pending!;
    },
    async open() {
      const state = await service.status();
      const missing = missingSupply(progress(), state.delivered);
      if (missing.length) {
        const ids = missing.map((r) => r.requestId);
        let next = progress();
        for (const receipt of await service.receipts())
          if (ids.includes(receipt.requestId))
            next = applySupplyReceipt(next, receipt);
        persistProgress(next, local);
      }
      return { state, restored: missing.length };
    },
  };
}

describe("初回10連を失わない・二重に渡さない", () => {
  it("受領後に端末の保存が10連の前へ戻っても、同じ中身を1回だけ取り戻す", async () => {
    const world = supplyWorld();
    const before = firstWin();
    const code = await world.createVault(before);
    const phone = device(world, code, before);
    await phone.open();
    await phone.draw(10);
    const original = pulled(phone.progress());
    expect(original.length).toBeGreaterThan(0);

    // 端末の故障・保存の消去・クラウドの採用で、10連の前の保存に戻った。
    const again = device(world, code, before);
    expect(hasFirstSupplyTen(again.progress().receipts)).toBe(false);
    const { state, restored } = await again.open();
    expect(restored).toBe(1);
    expect(pulled(again.progress())).toEqual(original);
    expect(again.progress().powder).toBe(phone.progress().powder);
    expect(again.progress().buddies).toEqual(phone.progress().buddies);
    expect(hasFirstSupplyTen(again.progress().receipts)).toBe(true);
    // 券は増えない。取り戻しは引き直しではない。
    expect(state.tickets).toBe((await phone.service.status()).tickets);
    const settled = JSON.stringify(again.progress());
    expect((await again.open()).restored).toBe(0);
    expect(JSON.stringify(again.progress())).toBe(settled);
  });

  it("分解・使用したあとの進行には何も戻さない", async () => {
    const world = supplyWorld();
    const code = await world.createVault(firstWin());
    const phone = device(world, code, firstWin());
    await phone.open();
    await phone.draw(10);
    persistProgress(
      dismantle(phone.progress(), pulled(phone.progress())),
      phone.local,
    );
    const after = JSON.stringify(phone.progress());
    expect((await phone.open()).restored).toBe(0);
    expect(JSON.stringify(phone.progress())).toBe(after);
  });

  it("保存の直後・受領確認の前に閉じても、再開で二重に入らない", async () => {
    const world = supplyWorld();
    const code = await world.createVault(firstWin());
    const phone = device(world, code, firstWin());
    await phone.open();
    const receipt = await phone.draw(10, false);
    const saved = JSON.stringify(phone.progress());
    const { state, restored } = await phone.open();
    expect(state.pending).toEqual(receipt);
    expect(restored).toBe(0);
    expect(applySupplyReceipt(phone.progress(), state.pending!)).toEqual(
      phone.progress(),
    );
    await phone.service.acknowledge(receipt.requestId);
    expect((await phone.open()).restored).toBe(0);
    expect(JSON.stringify(phone.progress())).toBe(saved);
  });

  it("2つのタブで同時に押しても1回分だけ引き、1回分だけ入る", async () => {
    const world = supplyWorld();
    const code = await world.createVault(firstWin());
    const phone = device(world, code, firstWin());
    const second = createSupplyService(phone.local, world.request, () => code);
    const before = (await phone.service.status()).tickets;
    await second.status();
    const [a, b] = [await phone.service.draw(10), await second.draw(10)];
    expect(b).toEqual(a);
    expect(a.tickets).toBe(before - 10);
    for (const pending of [a.pending!, b.pending!])
      persistProgress(
        applySupplyReceipt(phone.progress(), pending),
        phone.local,
      );
    await phone.service.acknowledge(a.pending!.requestId);
    await second.acknowledge(a.pending!.requestId);
    expect((await phone.open()).restored).toBe(0);
    expect(new Set(pulled(phone.progress())).size).toBe(
      pulled(phone.progress()).length,
    );
    expect(
      phone.progress().receipts.filter((id) => id.startsWith("supply:")),
    ).toHaveLength(1);
  });

  it("もう1台で引いた分が、遅れている端末にも同じ中身で入る", async () => {
    const world = supplyWorld();
    const code = await world.createVault(firstWin());
    const phone = device(world, code, firstWin());
    const tablet = device(world, code, firstWin());
    await phone.open();
    await phone.draw(10);
    await tablet.open();
    expect(pulled(tablet.progress())).toEqual(pulled(phone.progress()));
    expect(tablet.progress().receipts).toEqual(phone.progress().receipts);
  });

  it("端末だけで遊んだあとにクラウド保存を作っても初回10枚が入る", async () => {
    const world = supplyWorld();
    const save = firstWin();
    let code: string | null = null;
    const local = memoryLocal();
    const service = createSupplyService(local, world.request, () => code);
    const error = (await service.status().catch((e) => e)) as SupplyError;
    expect(error.cloudRequired).toBe(true);
    expect(world.requests).toBe(0);
    code = await world.createVault(save);
    expect((await service.status()).tickets).toBeGreaterThanOrEqual(10);
  });

  it("バディが含まれる補給は、最初のバディを選ぶまで取り戻しを待つ", async () => {
    // 0.946〜0.95 がバディの枠。
    const world = supplyWorld(undefined, () => 0.947);
    const code = await world.createVault(firstWin());
    const phone = device(world, code, firstWin());
    await phone.open();
    const receipt = await phone.draw(10);
    expect(receipt.rewards.some((r) => r.type === "buddy")).toBe(true);
    const old = device(world, code, firstWin(false));
    await expect(old.open()).rejects.toThrow("初回バディ");
    expect(missingSupply(old.progress(), [receipt])).toHaveLength(1);
    persistProgress(
      {
        ...old.progress(),
        buddies: chooseStarterBuddy(freshBuddyProgress(), "yosuga"),
      },
      old.local,
    );
    expect((await old.open()).restored).toBe(1);
  });

  it("回数の無い旧い受領記録も受け取り済みとして扱う", () => {
    const requestId = "11111111-1111-4111-8111-111111111111";
    const save = firstWin();
    save.receipts.push(`supply:${requestId}`);
    expect(missingSupply(save, [{ requestId, count: 10 }])).toEqual([]);
    expect(missingSupply(save, undefined)).toEqual([]);
  });

  it("控えは決めた件数までで、抽選IDの再使用は断り続ける", async () => {
    const world = supplyWorld();
    const save = firstWin();
    for (let stage = 1; stage <= 25; stage++)
      save.missions[`${stage}:normal`] = [true, true, true];
    const code = await world.createVault(save);
    const phone = device(world, code, save);
    await phone.open();
    const first = await phone.draw(1);
    for (let i = 0; i < MAX_DELIVERED; i++) await phone.draw(1);
    const receipts = await phone.service.receipts();
    expect(receipts).toHaveLength(MAX_DELIVERED);
    expect(receipts.some((r) => r.requestId === first.requestId)).toBe(false);
    const [, id, token] = code.split("-");
    const reused = await world.request(`/api/supply/cloud/${id}/draw`, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ requestId: first.requestId, count: 1 }),
    });
    expect(reused.status).toBe(409);
  });

  it("控えは引き継ぎコードを持つ本人だけが読める", async () => {
    const world = supplyWorld();
    const code = await world.createVault(firstWin());
    const phone = device(world, code, firstWin());
    await phone.open();
    await phone.draw(10);
    const id = code.split("-")[1];
    const response = await world.request(`/api/supply/cloud/${id}/receipts`, {
      headers: { Authorization: "Bearer " + "0".repeat(64) },
    });
    expect(response.status).toBe(401);
  });
});

describe("断られた抽選で補給が止まらない", () => {
  it("別の端末が先に引いて券が足りない時、要求を残さず単発を引ける", async () => {
    const world = supplyWorld();
    const code = await world.createVault(firstWin());
    const phone = device(world, code, firstWin());
    const tablet = device(world, code, firstWin());
    await phone.open();
    await tablet.open();
    await phone.draw(10);
    const error = (await tablet.service
      .draw(10)
      .catch((e) => e)) as SupplyError;
    expect(error.message).toContain("足りません");
    expect(error.settled).toBe(true);
    expect(tablet.service.pendingRequest()).toBeUndefined();
    await tablet.open();
    const left = (await tablet.service.status()).tickets;
    expect(left).toBeGreaterThan(0);
    await tablet.draw(1);
    expect((await tablet.service.status()).tickets).toBe(left - 1);
  });

  it("結果が分からない失敗では要求を残し、同じ抽選へ戻る", async () => {
    const world = supplyWorld();
    const code = await world.createVault(firstWin());
    const local = memoryLocal();
    let lose = false;
    const service = createSupplyService(
      local,
      (async (url: string, init: RequestInit) => {
        const response = await world.request(url, init);
        if (lose) throw Error("応答だけを喪失");
        return response;
      }) as typeof fetch,
      () => code,
    );
    await service.status();
    lose = true;
    await expect(service.draw(10)).rejects.toThrow("喪失");
    lose = false;
    const id = service.pendingRequest()!.requestId;
    expect((await service.draw(10)).pending!.requestId).toBe(id);
  });
});

describe("別の保管庫の補給を取り戻さない", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("接続先と端末の進行が食い違っている間は、未確認と答える", () => {
    const local = memoryLocal();
    vi.stubGlobal("localStorage", local);
    const link = {
      code: `SF1-${"a".repeat(32)}-${"b".repeat(64)}`,
      version: 1,
      synced: "",
    };
    expect(cloudLinkUnsettled()).toBe(false);
    local.setItem(CLOUD_LINK, JSON.stringify({ ...link, blocked: true }));
    expect(cloudLinkUnsettled()).toBe(true);
    local.setItem(CLOUD_LINK, JSON.stringify({ ...link, blocked: false }));
    expect(cloudLinkUnsettled()).toBe(false);
  });
  it("補給画面は、問い合わせの前と後の両方で食い違いを確かめる", () => {
    const menu = readFileSync("src/client/supply-menu.ts", "utf8");
    const body = menu.slice(
      menu.indexOf("const restoreDelivered"),
      menu.indexOf("const refresh"),
    );
    const asked = body.indexOf("service.receipts()");
    expect(body.slice(0, asked)).toContain("if (cloudLinkUnsettled())");
    expect(body.slice(asked, body.indexOf("persistProgress"))).toContain(
      "cloudLinkUnsettled() || transferCode() !== code",
    );
  });
});
