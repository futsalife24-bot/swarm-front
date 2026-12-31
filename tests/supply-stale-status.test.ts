import { describe, expect, it } from "vitest";
import { createSupplyService } from "../src/client/supply-service";
import { memoryLocal, supplyWorld } from "./supply-harness";

const KEY = "swarm-front-supply-cloud-v1";
const LEGACY = "swarm-front-supply-link-v1";

/**
 * 応答の到着を試験が決める。サーバーの処理は送った順に済ませ、応答だけを止めるので、
 * 「古い照会の応答が後から届く」順序反転をそのまま再現できる。
 */
async function setup(tickets = 0) {
  const world = supplyWorld();
  const code = await world.createVault();
  const local = memoryLocal();
  let cloud = code;
  /** 止める通信の終わりの文字。 */
  let hold = "";
  const held: (() => void)[] = [];
  const sent: string[] = [];
  const request = (async (url: string, init: RequestInit) => {
    sent.push(String(url));
    const wait = hold && String(url).endsWith(hold);
    const response = await world.request(url, init);
    if (wait) {
      hold = "";
      await new Promise<void>((resolve) => held.push(resolve));
    }
    return response;
  }) as typeof fetch;
  if (tickets)
    local.setItem(LEGACY, JSON.stringify(await world.legacyAccount(tickets)));
  const open = () => createSupplyService(local, request, () => cloud);
  return {
    world,
    local,
    open,
    /** 送った要求の終わりの名前（initialize・draw・migrate など）。 */
    sent: (action: string) => sent.filter((url) => url.endsWith(`/${action}`)),
    switchCloud(next: string) {
      cloud = next;
    },
    /** 次の1回だけ応答を止め、サーバー側の処理が済むまで待つ。 */
    async stall<T>(action: string, start: () => Promise<T>) {
      hold = action;
      const pending = start();
      while (!held.length) await new Promise((r) => setTimeout(r, 0));
      const release = held.shift()!;
      return () => {
        release();
        return pending;
      };
    },
    saved: (key = KEY) => JSON.parse(local.getItem(key)!).request,
  };
}
/** 1回引き、受領の応答だけを失った状態。 */
async function waitingAck(p: Awaited<ReturnType<typeof setup>>) {
  const service = p.open();
  await service.status();
  const first = (await service.draw(1)).pending!.requestId;
  const finish = await p.stall("/ack", () => service.acknowledge(first));
  expect(p.saved()).toMatchObject({ requestId: first, phase: "ack" });
  return { first, finish };
}

describe("古い補給照会の応答", () => {
  it("待つ間に始まった次の補給を消さない（照会→受領→次の抽選→照会の応答）", async () => {
    const p = await setup();
    const { first, finish } = await waitingAck(p);
    // 受領待ちを見て送った古い照会。サーバーは「保留なし」と答え、応答だけが遅れる。
    const old = await p.stall("/daily", () => p.open().status());
    await finish();
    const page = p.open();
    const next = (await page.draw(1)).pending!.requestId;
    expect(next).not.toBe(first);
    expect((await old()).pending).toBeNull();
    expect(p.saved()).toMatchObject({ requestId: next, phase: "draw" });
    // 応答を失っても、同じ要求IDで再開できる。
    expect((await p.open().draw(1)).pending!.requestId).toBe(next);
    expect((await p.open().status()).tickets).toBe(8);
  });

  it("次の補給も受領待ちなら、前の補給の応答では片付けない", async () => {
    const p = await setup();
    const { finish } = await waitingAck(p);
    const old = await p.stall("/daily", () => p.open().status());
    await finish();
    const page = p.open();
    const next = (await page.draw(1)).pending!.requestId;
    const ack = await p.stall("/ack", () => page.acknowledge(next));
    await old();
    expect(p.saved()).toMatchObject({ requestId: next, phase: "ack" });
    await ack();
    expect(p.saved()).toBeUndefined();
  });

  it("重なった照会のどちらが先に戻っても、済んだ受領待ちだけを片付ける", async () => {
    const p = await setup();
    await waitingAck(p);
    const slow = await p.stall("/daily", () => p.open().status());
    await p.open().status();
    expect(p.saved()).toBeUndefined();
    await slow();
    expect(p.saved()).toBeUndefined();
    expect((await p.open().status()).tickets).toBe(9);
  });

  it("待つ間に別のクラウド保存へ替わったら、新しい口座の要求に触れない", async () => {
    const p = await setup();
    await waitingAck(p);
    const old = await p.stall("/daily", () => p.open().status());
    p.switchCloud(await p.world.createVault());
    const page = p.open();
    await page.status();
    const next = (await page.draw(1)).pending!.requestId;
    const before = p.local.getItem(KEY);
    await old();
    expect(p.local.getItem(KEY)).toBe(before);
    expect(p.saved()).toMatchObject({ requestId: next, phase: "draw" });
  });
});

describe("古い画面の受領確認", () => {
  it("別の画面が始めた次の補給を、自分の受領待ちで上書きしない", async () => {
    const p = await setup();
    const old = p.open();
    await old.status();
    const first = (await old.draw(1)).pending!.requestId;
    // 別の画面が同じ補給を受け取り、次を引いた。
    const other = p.open();
    await other.status();
    await other.acknowledge(first);
    const next = (await other.draw(1)).pending!.requestId;
    const state = await old.acknowledge(first);
    expect(state.pending!.requestId).toBe(next);
    expect(p.saved()).toMatchObject({ requestId: next, phase: "draw" });
  });

  it("口座が替わった後は、前の口座の受領確認を新しい口座へ送らない", async () => {
    const p = await setup();
    const old = p.open();
    await old.status();
    const first = (await old.draw(1)).pending!.requestId;
    p.switchCloud(await p.world.createVault());
    await p.open().status();
    const before = p.local.getItem(KEY);
    const requests = p.world.requests;
    await expect(old.acknowledge(first)).rejects.toThrow("切り替わりました");
    expect(p.local.getItem(KEY)).toBe(before);
    expect(p.world.requests).toBe(requests);
  });
});

describe("確かめた口座と抽選先", () => {
  it("S2 残高を確かめた後に口座が替わったら、新しい口座へ抽選を送らない", async () => {
    const p = await setup();
    const page = p.open();
    await page.status();
    p.switchCloud(await p.world.createVault());
    await expect(page.draw(1)).rejects.toThrow("切り替わりました");
    expect(p.sent("draw")).toEqual([]);
    expect(page.pendingRequest()).toBeUndefined();
    // 開き直して確かめ直せば、同じ画面でも引ける。
    expect((await page.status()).tickets).toBe(10);
    expect((await page.draw(1)).tickets).toBe(9);
  });
  it("S3 同じ口座なら、応答を失った抽選を同じ要求で続けられる", async () => {
    const p = await setup();
    const page = p.open();
    await page.status();
    const lost = await p.stall("/draw", () => page.draw(1));
    const { requestId } = p.saved();
    const again = p.open();
    await again.status();
    expect(again.pendingRequest()).toMatchObject({ requestId, phase: "draw" });
    expect((await again.draw(1)).pending!.requestId).toBe(requestId);
    await lost();
    await again.acknowledge(requestId);
    expect((await again.status()).tickets).toBe(9);
  });
});

describe("旧補給口座の古い照会", () => {
  it("待つ間に始まった補給があれば移行せず、その要求を残す", async () => {
    const p = await setup(5);
    const old = await p.stall("/initialize", () => p.open().status());
    const page = p.open();
    const id = (await page.draw(1)).pending!.requestId;
    // 応答時の最新の保存を見て、移行せず同じ口座で続ける。
    expect((await old()).pending!.requestId).toBe(id);
    expect(p.saved(LEGACY)).toMatchObject({ requestId: id, phase: "draw" });
    await page.acknowledge(id);
    expect((await p.open().status()).tickets).toBe(4);
    expect(p.local.getItem(LEGACY)).toBeNull();
  });

  it("S1 待つ間に選んだ保存が替わったら、残高をどこへも移さず接続情報を残す", async () => {
    const p = await setup(5);
    const link = p.local.getItem(LEGACY);
    const old = await p.stall("/initialize", () => p.open().status());
    const other = await p.world.createVault();
    p.switchCloud(other);
    await expect(old()).rejects.toThrow("切り替わりました");
    expect(p.sent("migrate")).toEqual([]);
    expect(p.local.getItem(LEGACY)).toBe(link);
    // 新しい保存の口座には、何も届いていない。
    expect(p.sent("initialize").filter((url) => url.includes("/cloud/"))).toEqual(
      [],
    );
    // 開き直せば、選んでいる保存へ1回だけ移る。
    expect((await p.open().status()).tickets).toBe(5);
    expect(p.sent("migrate")).toHaveLength(1);
    expect(p.local.getItem(LEGACY)).toBeNull();
  });

  it("別の画面が移行を終えていれば、消えた接続情報を書き戻さない", async () => {
    const p = await setup(5);
    const old = await p.stall("/initialize", () => p.open().status());
    await p.open().status();
    expect(p.local.getItem(LEGACY)).toBeNull();
    expect((await old()).tickets).toBe(5);
    expect(p.local.getItem(LEGACY)).toBeNull();
  });
});
