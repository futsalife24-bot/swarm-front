import { afterEach, expect, it, vi } from "vitest";
import { BUDDY_LINK_ENABLED } from "../src/shared/balance-config";
import { STARTERS } from "../src/shared/defs";
import { neutral, plannedEnemyHp } from "../src/shared/game";
import { localCreationKey } from "./credentials";
import { mkdirSync, writeFileSync } from "node:fs";
const endpoint = process.env.SWARM_BUDDY_SERVER ?? "http://127.0.0.1:8821";
const clients: Client[] = [];
class Client {
  ws: WebSocket;
  messages: any[] = [];
  id = "";
  token = "";
  closed?: { code: number; reason: string };
  constructor(code: string, token = "", screen?: number) {
    this.ws = new WebSocket(`${endpoint.replace("http", "ws")}/rooms/${code}`);
    this.ws.onopen = () => this.send({ type: "hello", token, screen });
    this.ws.onclose = ({ code, reason }) => (this.closed = { code, reason });
    this.ws.onmessage = (event) => {
      const message = JSON.parse(String(event.data));
      this.messages.push(message);
      if (message.type === "welcome") {
        this.id = message.id;
        this.token = message.token;
      }
    };
    clients.push(this);
  }
  send(value: unknown) {
    this.ws.send(JSON.stringify(value));
  }
  async wait(predicate: (value: any) => boolean, after = 0) {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const message = this.messages.slice(after).find(predicate);
      if (message) return message;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw Error(
      `応答待ち期限: ${this.messages
        .slice(-2)
        .map((m) => m.type + ":" + (m.reason ?? ""))
        .join(",")}`,
    );
  }
}
afterEach(() => clients.splice(0).forEach((client) => client.ws.close()));

it("実Workerで最後の接続が切れても再接続時に武器連動の設定が保たれる", async () => {
  const response = await fetch(`${endpoint}/rooms`, {
    method: "POST",
    headers: { "X-Room-Creation-Key": localCreationKey() },
    body: JSON.stringify({ name: "相棒武器連動の再接続検証", listed: false }),
  });
  expect(response.status).toBe(200);
  const { code } = (await response.json()) as { code: string };
  const client = new Client(code);
  await client.wait((m) => m.type === "welcome");
  client.send({
    type: "equip",
    weapons: STARTERS.slice(0, 2),
    buddy: { id: "tsugiho", level: 40, power: { link: 14, gearBonus: 1 } },
  });
  const equipped = await client.wait(
    (m) => m.members?.[0]?.buddy?.id === "tsugiho",
  );
  const preparation = {
    stage: equipped.stage,
    preparationGeneration: equipped.preparationGeneration,
  };
  client.send({ type: "ready", ready: true, ...preparation });
  await client.wait((m) => m.members?.[0]?.ready);
  client.send({ type: "start", ...preparation });
  const battle = await client.wait((m) => m.world?.phase === "battle");
  const power = BUDDY_LINK_ENABLED
    ? { link: 1, gearBonus: 0, linkBudget: 0, medicBudget: 0 }
    : undefined;
  expect(battle.world.buddies.entries[client.id].power).toEqual(power);

  await new Promise<void>((resolve) => {
    client.ws.addEventListener("close", () => resolve(), { once: true });
    client.ws.close();
  });
  const restored = new Client(code, client.token);
  await restored.wait((m) => m.type === "welcome");
  expect(restored.id).toBe(client.id);
  const resumed = await restored.wait((m) => m.world?.phase === "battle");
  expect(resumed.world.run).toBe(battle.world.run);
  expect(Object.keys(resumed.world.buddies.entries)).toEqual([client.id]);
  expect(resumed.world.buddies.entries[client.id]).toMatchObject({
    buddyId: "tsugiho",
    level: 40,
  });
  expect(resumed.world.buddies.entries[client.id].power).toEqual(power);
});

it("実Workerで4人の装備を同期し、発動・変更拒否・同一所有者再接続・チャージ保持を確認", async () => {
  const response = await fetch(`${endpoint}/rooms`, {
    method: "POST",
    headers: { "X-Room-Creation-Key": localCreationKey() },
    body: JSON.stringify({ name: "バディ戦闘接続検証", listed: false }),
  });
  expect(response.status).toBe(200);
  const { code } = (await response.json()) as { code: string };
  const peers: Client[] = [];
  for (const id of ["tatara", "yosuga", "tobari", "oriha"]) {
    const c = new Client(code);
    peers.push(c);
    await c.wait((m) => m.type === "welcome");
    c.send({
      type: "equip",
      weapons: STARTERS.slice(0, 2),
      // 端末が連動値を名乗っても、サーバーは装備から自分で計算する。
      buddy: { id, level: 1, power: { link: 14 }, link: 14 },
    });
    await c.wait((m) =>
      m.members?.some((p: any) => p.id === c.id && p.buddy?.id === id),
    );
  }
  const a = peers[0];
  const equipped = await a.wait(
    (m) => m.members?.length === 4 && m.members.every((p: any) => p.buddy),
  );
  for (const c of peers)
    c.send({
      type: "ready",
      ready: true,
      stage: equipped.stage,
      preparationGeneration: equipped.preparationGeneration,
    });
  const prepared = await a.wait(
    (m) => m.members?.length === 4 && m.members.every((p: any) => p.ready),
  );
  a.send({
    type: "start",
    stage: prepared.stage,
    preparationGeneration: prepared.preparationGeneration,
  });
  const battle = await a.wait(
    (m) => m.type === "state" && m.world.phase === "battle",
  );
  expect(Object.keys(battle.world.buddies.entries)).toHaveLength(4);
  expect(
    Object.values(battle.world.buddies.entries)
      .map((b: any) => b.buddyId)
      .sort(),
  ).toEqual(["oriha", "tatara", "tobari", "yosuga"]);
  const powers = Object.values(battle.world.buddies.entries).map(
    (b: any) => b.power,
  );
  if (BUDDY_LINK_ENABLED) {
    expect(powers.map((power) => power?.link)).toEqual([1, 1, 1, 1]);
    expect(battle.world.buddies.medicCap).toBeCloseTo(
      plannedEnemyHp(battle.world) / 4,
      1, // 通信では小数2桁に丸まる
    );
    expect(battle.world.buddies.medicSpent).toBe(0);
  } else {
    expect(powers).toEqual([undefined, undefined, undefined, undefined]);
    expect(battle.world.buddies.medicCap).toBeUndefined();
    expect(battle.world.buddies.medicSpent).toBeUndefined();
  }
  const guardian = peers[2];
  // 自動チャージで段階1（8秒）が溜まるまで待ってから押す。
  const firstCycle = (
    await a.wait((m) =>
      Number.isFinite(
        m.world?.buddies?.entries[guardian.id]?.chargeCycleStartedAt,
      ),
    )
  ).world.buddies.entries[guardian.id].chargeCycleStartedAt;
  await a.wait((m) => m.world?.time >= firstCycle + 8.05);
  guardian.send({
    type: "input",
    input: { ...neutral(), buddySkill: true, seq: 1 },
  });
  const cast = await a.wait(
    (m) => m.world?.buddies?.buffs[guardian.id]?.guardUntil > m.world?.time,
  );
  const readyAt = cast.world.buddies.entries[guardian.id].chargeCycleStartedAt;
  expect(readyAt).toBeGreaterThan(firstCycle);
  expect(cast.world.buddies.buffs[guardian.id].guardUntil).toBeGreaterThan(
    cast.world.time,
  );
  guardian.send({
    type: "equip",
    weapons: STARTERS.slice(0, 2),
    buddy: { id: "oriha", level: 40 },
  });
  guardian.ws.close();
  await a.wait((m) =>
    m.world?.players.some((p: any) => p.id === guardian.id && !p.connected),
  );
  const restored = new Client(code, guardian.token);
  const welcome = await restored.wait((m) => m.type === "welcome");
  expect(welcome.id).toBe(guardian.id);
  const resumed = await restored.wait((m) =>
    m.world?.players.some((p: any) => p.id === guardian.id && p.connected),
  );
  expect(Object.keys(resumed.world.buddies.entries)).toHaveLength(4);
  expect(resumed.world.run).toBe(battle.world.run);
  expect(resumed.world.buddies.entries[guardian.id].buddyId).toBe("tobari");
  expect(resumed.world.buddies.entries[guardian.id].power).toEqual(
    BUDDY_LINK_ENABLED
      ? { link: 1, gearBonus: 0, linkBudget: 0, medicBudget: 0 }
      : undefined,
  );
  expect(resumed.world.buddies.entries[guardian.id].chargeCycleStartedAt).toBe(
    readyAt,
  );
  restored.send({
    type: "input",
    input: { ...neutral(), buddySkill: true, seq: 1 },
  });
  const offset = a.messages.length;
  await a.wait((m) => m.world?.time > resumed.world.time + 0.15, offset);
  const latest = a.messages.findLast((m) => m.world);
  // 段階0の押下は発動せず、周回もやり直さない。
  expect(latest.world.buddies.entries[guardian.id].chargeCycleStartedAt).toBe(
    readyAt,
  );
  mkdirSync("dist-validation/buddy-network", { recursive: true });
  writeFileSync(
    "dist-validation/buddy-network/results.json",
    JSON.stringify(
      {
        endpoint,
        clients: 4,
        ids: ["tatara", "yosuga", "tobari", "oriha"],
        observed: {
          fourOwners: true,
          authoritativeSkill: true,
          battleEquipRejected: true,
          sameOwnerReconnected: true,
          noDuplicate: true,
          chargePreserved: true,
          weaponLinkEnabled: BUDDY_LINK_ENABLED,
        },
        transport:
          "実ローカルWorkerとWebSocket。UI・インターネット回線・実スマホは未確認。",
        chargeCycleStartedAt: readyAt,
      },
      null,
      2,
    ),
  );
});

it("実Workerで自動チャージを溜め、旧buddyChargeを無視して押下で全段階を解放する", async () => {
  const response = await fetch(`${endpoint}/rooms`, {
    method: "POST",
    headers: { "X-Room-Creation-Key": localCreationKey() },
    body: JSON.stringify({ name: "バディ自動チャージ通信検証", listed: false }),
  });
  expect(response.status).toBe(200);
  const { code } = (await response.json()) as { code: string };
  const peers: Client[] = [];
  for (let i = 0; i < 2; i++) {
    const client = new Client(code);
    peers.push(client);
    await client.wait((m) => m.type === "welcome");
    client.send({
      type: "equip",
      weapons: STARTERS.slice(0, 2),
      buddy: { id: "tatara", level: 1 },
    });
    await client.wait((m) =>
      m.members?.some((p: any) => p.id === client.id && p.buddy),
    );
  }
  const [holding, legacy] = peers;
  const equipped = await holding.wait(
    (m) => m.members?.length === 2 && m.members.every((p: any) => p.buddy),
  );
  for (const client of peers)
    client.send({
      type: "ready",
      ready: true,
      stage: equipped.stage,
      preparationGeneration: equipped.preparationGeneration,
    });
  await holding.wait(
    (m) => m.members?.length === 2 && m.members.every((p: any) => p.ready),
  );
  holding.send({
    type: "start",
    stage: equipped.stage,
    preparationGeneration: equipped.preparationGeneration,
  });
  await holding.wait((m) => m.world?.phase === "battle");
  // 旧クライアントの長押し送信は無視される（発動もチャージのやり直しもしない）。
  let seq = 1;
  const keepHeld = setInterval(
    () =>
      legacy.send({
        type: "input",
        input: { ...neutral(), seq: ++seq, buddyCharge: true },
      }),
    100,
  );
  let start = 0;
  try {
    const started = await holding.wait((m) =>
      peers.every((client) =>
        Number.isFinite(
          m.world?.buddies?.entries[client.id]?.chargeCycleStartedAt,
        ),
      ),
    );
    start = started.world.buddies.entries[holding.id].chargeCycleStartedAt;
    await holding.wait((m) => m.world?.time >= start + 8.05);
    const charged = await holding.wait((m) => m.world?.time >= start + 16.05);
    for (const client of peers) {
      const buddy = charged.world.buddies.entries[client.id];
      expect(buddy.lastSkillAt).toBe(-1);
      expect(buddy.skillPending).toBe(false);
    }
  } finally {
    clearInterval(keepHeld);
  }
  const offset = holding.messages.length;
  holding.send({
    type: "input",
    input: { ...neutral(), seq: ++seq, buddySkill: true },
  });
  // A later sample before the next simulation tick must not erase the press.
  holding.send({ type: "input", input: { ...neutral(), seq: ++seq } });
  const windup = await holding.wait(
    (m) => m.world?.buddies?.entries[holding.id]?.skillPending,
    offset,
  );
  const buddy = windup.world.buddies.entries[holding.id];
  expect(buddy.skillStage).toBe(2);
  expect(buddy.lastSkillAt).toBe(-1);
  expect(buddy.skillImpactAt - buddy.skillStartedAt).toBeCloseTo(0.65);
  expect(buddy.chargeCycleStartedAt).toBe(buddy.skillStartedAt);
  const impact = await holding.wait(
    (m) =>
      m.world?.buddies?.entries[holding.id]?.lastSkillAt >=
      buddy.skillImpactAt - 1e-8,
    offset,
  );
  expect(impact.world.buddies.entries[holding.id].skillPending).toBe(false);
  expect(impact.world.buddies.entries[holding.id].chargeCycleStartedAt).toBe(
    buddy.chargeCycleStartedAt,
  );
});

it("実Workerで旧装備パケットは選択を保持し、null解除と不正level拒否を区別", async () => {
  const response = await fetch(`${endpoint}/rooms`, {
    method: "POST",
    headers: { "X-Room-Creation-Key": localCreationKey() },
    body: JSON.stringify({ name: "バディ装備互換検証", listed: false }),
  });
  expect(response.status).toBe(200);
  const { code } = (await response.json()) as { code: string };
  const c = new Client(code);
  await c.wait((m) => m.type === "welcome");
  c.send({
    type: "equip",
    weapons: STARTERS.slice(0, 2),
    buddy: { id: "oriha", level: 40 },
  });
  const selected = await c.wait((m) => m.members?.[0]?.buddy?.level === 40);
  c.send({ type: "equip", weapons: STARTERS.slice(1, 3) });
  const legacy = await c.wait(
    (m) => m.preparationGeneration > selected.preparationGeneration,
  );
  expect(legacy.members[0].buddy).toEqual({ id: "oriha", level: 40 });
  c.send({ type: "equip", weapons: STARTERS.slice(0, 2), buddy: null });
  const cleared = await c.wait(
    (m) => m.preparationGeneration > legacy.preparationGeneration,
  );
  expect(cleared.members[0].buddy).toBeUndefined();
  c.send({
    type: "equip",
    weapons: STARTERS.slice(0, 2),
    buddy: { id: "oriha", level: 41 },
  });
  await c.wait(
    (m) => m.type === "error" && m.reason === "バディ装備が不正です",
  );
});

it("実Workerで新しいバディの名前を受け付け、古い画面だけに再読み込みを求める", async () => {
  const response = await fetch(`${endpoint}/rooms`, {
    method: "POST",
    headers: { "X-Room-Creation-Key": localCreationKey() },
    body: JSON.stringify({ name: "新しいバディの名前の検証", listed: false }),
  });
  expect(response.status).toBe(200);
  const { code } = (await response.json()) as { code: string };
  const equip = (id: string) => ({
    type: "equip",
    weapons: STARTERS.slice(0, 2),
    buddy: { id, level: 12 },
  });
  const [host, mate] = [new Client(code, "", 1), new Client(code, "", 1)];
  const old = new Client(code);
  for (const c of [host, mate, old]) await c.wait((m) => m.type === "welcome");
  // 7体だけの部屋では、古い画面も今までどおり居られる。
  mate.send(equip("oriha"));
  await old.wait((m) => m.members?.some((p: any) => p.buddy?.id === "oriha"));
  expect(old.closed).toBeUndefined();

  host.send(equip("golem"));
  const reload = await old.wait((m) => m.type === "notice");
  expect(reload.reason).toContain("再読み込み");
  await vi.waitFor(() => expect(old.closed?.code).toBe(4010), 5000);
  expect(old.messages.some((m) => m.type === "error")).toBe(false);
  // 読み込み直した画面は、同じ人として部屋へ戻れる。
  const back = new Client(code, old.token, 1);
  await back.wait((m) => m.type === "welcome");
  expect(back.id).toBe(old.id);
  // 後から来た古い画面は、席を取る前に断る。
  const late = new Client(code);
  await late.wait((m) => m.type === "notice");
  expect(late.id).toBe("");
  back.send(equip("yosuga"));

  const full = await mate.wait(
    (m) =>
      m.members?.length === 3 && m.members.every((p: any) => p.buddy?.level),
  );
  expect(full.members.map((p: any) => p.buddy.id).sort()).toEqual([
    "golem",
    "oriha",
    "yosuga",
  ]);
  const preparation = {
    stage: full.stage,
    preparationGeneration: full.preparationGeneration,
  };
  for (const c of [host, mate, back])
    c.send({ type: "ready", ready: true, ...preparation });
  await host.wait((m) => m.members?.every((p: any) => p.ready));
  host.send({ type: "start", ...preparation });
  // 能力の無い子は同行なし。ほかの人の相棒と戦闘は止まらない。
  const battle = await mate.wait((m) => m.world?.phase === "battle");
  expect(Object.keys(battle.world.buddies.entries).sort()).toEqual(
    [mate.id, back.id].sort(),
  );
  await mate.wait((m) => m.world?.time > battle.world.time + 0.5);
});
