import { afterEach, describe, expect, it, vi } from "vitest";
import {
  chooseStarterBuddy,
  freshBuddyProgress,
} from "../src/shared/buddy-progression";
import { SCREEN_HEADER, SCREEN_VERSION } from "../src/shared/screen-version";
import { hasFirstSupplyTen } from "../src/shared/supply-contract";
import {
  initializeProgress,
  loadProgress,
  persistProgress,
} from "../src/client/progression-save";
import { createSupplyService } from "../src/client/supply-service";
import { memoryLocal, supplyWorld } from "./supply-harness";

// 演出だけを差し替える。抽選・端末保存・受領確認は実物を通す。
const reveal = vi.hoisted(() => ({
  close: undefined as undefined | (() => Promise<void>),
}));
vi.mock("../src/client/supply-presentation", async (original) => ({
  ...(await original<typeof import("../src/client/supply-presentation")>()),
  loadSupplyReveal: async () => ({
    createSupplyReveal: (_host: unknown, options: { onClose: never }) => {
      reveal.close = options.onClose;
      return {
        ready: Promise.resolve(),
        play: async () => {},
        destroy: () => {},
        state: () => ({ waiting: "final", effect: 0 }),
      };
    },
  }),
}));
vi.mock("../src/client/menu-effects", async (original) => ({
  ...(await original<typeof import("../src/client/menu-effects")>()),
  getMenuReducedMotion: () => true,
}));

const LINK = "swarm-front-cloud-link-v1";
const REQUEST = "swarm-front-supply-cloud-v1";

/** 受領確認の応答だけを、試験が決めるまで止める。 */
async function setup() {
  const world = supplyWorld();
  const local = memoryLocal();
  local.setItem(
    LINK,
    JSON.stringify({ code: await world.createVault(), version: 1, synced: "" }),
  );
  const save = initializeProgress("normal", local);
  save.buddies = chooseStarterBuddy(freshBuddyProgress(), "tatara");
  persistProgress(save, local);
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("location", { origin: "http://127.0.0.1", search: "" });
  vi.stubGlobal("document", {
    addEventListener: () => {},
    removeEventListener: () => {},
    body: {},
  });
  let answer: ((ok: boolean) => void) | undefined;
  const sent: string[] = [];
  /** 次の1回だけ応答を止める通信と、409で拒む通信の、終わりの名前。 */
  const control = { hold: "", refuse: "" };
  const held: (() => void)[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    sent.push(String(url));
    if (control.refuse && String(url).endsWith(control.refuse))
      return Response.json({ error: "補給を確定できません" }, { status: 409 });
    const response = await world.request(url, init);
    if (control.hold && String(url).endsWith(control.hold)) {
      control.hold = "";
      await new Promise<void>((resolve) => held.push(resolve));
    }
    if (!String(url).endsWith("/ack")) return response;
    const ok = await new Promise<boolean>((resolve) => (answer = resolve));
    if (!ok) throw Error("受領の応答を失いました");
    return response;
  });
  const { mountSupplyMenu } = await import("../src/client/supply-menu");
  const open = () => {
    const nodes = new Map<string, Record<string, unknown>>();
    const draws = ["1", "10"].map((supplyDraw) => ({
      dataset: { supplyDraw },
      disabled: true,
      onclick: null as null | (() => void),
    }));
    const advance = vi.fn();
    const menu = mountSupplyMenu(
      {
        innerHTML: "",
        querySelector: (selector: string) => {
          if (!nodes.has(selector))
            nodes.set(selector, { dataset: {}, replaceChildren: () => {} });
          return nodes.get(selector);
        },
        querySelectorAll: () => draws,
      } as unknown as HTMLElement,
      () => loadProgress("normal", local)!,
      () => {},
      () => {},
      () => 0,
      {
        firstTime: true,
        onFirstTenAcknowledged: advance,
        onContinue: () => {},
      },
    );
    return {
      menu,
      advance,
      draws,
      text: (selector: string) => nodes.get(selector)?.textContent,
      node: (selector: string) => nodes.get(selector)!,
    };
  };
  return {
    world,
    local,
    open,
    control,
    held,
    sent,
    draws: () => sent.filter((url) => url.endsWith("/draw")),
    /** 端末が選んでいるクラウド保存と、まだ送っていない単発の要求。 */
    selectCloud(code: string) {
      local.setItem(LINK, JSON.stringify({ code, version: 1, synced: "" }));
      const request = {
        vault: code.split("-")[1],
        request: { requestId: crypto.randomUUID(), count: 1, phase: "draw" },
      };
      local.setItem(REQUEST, JSON.stringify(request));
      return request;
    },
    /** 10連を引き、結果を閉じて、受領確認の応答待ちにする。 */
    async drawAndClose(page: ReturnType<typeof open>) {
      await vi.waitFor(() => expect(page.draws[1].disabled).toBe(false));
      reveal.close = undefined;
      page.draws[1].onclick!();
      await vi.waitFor(() =>
        expect(page.text("[data-supply-feedback]")).toBe(
          "確定した補給を保存しました。",
        ),
      );
      const closing = reveal.close!();
      await vi.waitFor(() => expect(answer).toBeDefined());
      return async (ok: boolean) => {
        answer!(ok);
        await closing;
      };
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("補給の受領確認が遅れた時", () => {
  it("画面に残っていれば、受領の後に出撃準備へ1回だけ進む", async () => {
    const p = await setup();
    const page = p.open();
    const respond = await p.drawAndClose(page);
    expect(page.advance).not.toHaveBeenCalled();
    await respond(true);
    expect(page.advance).toHaveBeenCalledTimes(1);
    expect(JSON.parse(p.local.getItem(REQUEST)!).request).toBeUndefined();
  });

  it("離れた後の成功では画面を動かさず、報酬の保存と受領は済ませる", async () => {
    const p = await setup();
    const page = p.open();
    const respond = await p.drawAndClose(page);
    page.menu.destroy();
    await respond(true);
    expect(page.advance).not.toHaveBeenCalled();
    const save = loadProgress("normal", p.local)!;
    expect(hasFirstSupplyTen(save.receipts)).toBe(true);
    expect(JSON.parse(p.local.getItem(REQUEST)!).request).toBeUndefined();
  });

  it("離れた後の失敗でも画面を動かさず、受領待ちとして残す", async () => {
    const p = await setup();
    const page = p.open();
    const respond = await p.drawAndClose(page);
    page.menu.destroy();
    await respond(false);
    expect(page.advance).not.toHaveBeenCalled();
    expect(
      hasFirstSupplyTen(loadProgress("normal", p.local)!.receipts),
    ).toBe(true);
    expect(JSON.parse(p.local.getItem(REQUEST)!).request.phase).toBe("ack");
  });

  it("入り直した画面を、前の画面の応答が動かさず、二重に受け取らない", async () => {
    const p = await setup();
    const first = p.open();
    const respond = await p.drawAndClose(first);
    first.menu.destroy();
    const saved = p.local.getItem("swarm-front-shared-progress-v3");
    const second = p.open();
    await vi.waitFor(() =>
      expect(second.node("[data-supply-refresh]").disabled).toBe(false),
    );
    await respond(true);
    expect(first.advance).not.toHaveBeenCalled();
    expect(second.advance).not.toHaveBeenCalled();
    expect(p.local.getItem("swarm-front-shared-progress-v3")).toBe(saved);
    // 券は10連の1回分だけ減っている。
    expect(second.text("[data-supply-count]")).toBe("0");
    second.menu.destroy();
  });
});

describe("再確認の応答を待つ間に、選んだクラウド保存が替わった時", () => {
  it.each([
    ["画面を離れていても", true],
    ["画面に残っていても", false],
  ])("S2 %s、替わった先の口座へ抽選を送らない", async (_label, leave) => {
    const p = await setup();
    const page = p.open();
    const ready = (of: typeof page) =>
      vi.waitFor(() =>
        expect(of.node("[data-supply-refresh]").disabled).toBe(false),
      );
    await ready(page);
    // Aに送っていない単発が残り、「前回の補給を再開」を押した。
    const { code } = JSON.parse(p.local.getItem(LINK)!);
    p.selectCloud(code);
    p.control.hold = "/daily";
    (page.node("[data-supply-recover]").onclick as () => void)();
    await vi.waitFor(() => expect(p.held).toHaveLength(1));
    if (leave) page.menu.destroy();
    const other = p.selectCloud(await p.world.createVault());
    p.held.shift()!();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(p.draws()).toEqual([]);
    expect(JSON.parse(p.local.getItem(REQUEST)!)).toEqual(other);
    page.menu.destroy();
    // Bを開き直しても、残高は減っていない。
    const second = p.open();
    await ready(second);
    expect(second.text("[data-supply-count]")).toBe("10");
    second.menu.destroy();
  });

  it("S3 同じ口座の画面に残っていれば、送っていなかった補給を再開する", async () => {
    const p = await setup();
    const page = p.open();
    await vi.waitFor(() =>
      expect(page.node("[data-supply-refresh]").disabled).toBe(false),
    );
    const { code } = JSON.parse(p.local.getItem(LINK)!);
    p.selectCloud(code);
    (page.node("[data-supply-recover]").onclick as () => void)();
    await vi.waitFor(() =>
      expect(page.text("[data-supply-feedback]")).toBe(
        "確定した補給を保存しました。",
      ),
    );
    expect(p.draws()).toHaveLength(1);
    page.menu.destroy();
  });

  it("S3 抽選が409で拒まれても、理由を示して退出でき、要求を残す", async () => {
    const p = await setup();
    const page = p.open();
    await vi.waitFor(() => expect(page.draws[1].disabled).toBe(false));
    p.control.refuse = "/draw";
    page.draws[1].onclick!();
    await vi.waitFor(() =>
      expect(page.text("[data-supply-feedback]")).toBe("補給を確定できません"),
    );
    expect(page.node("[data-supply-refresh]").disabled).toBe(false);
    expect(page.node("[data-supply-continue]").onclick).toBeTypeOf("function");
    expect(JSON.parse(p.local.getItem(REQUEST)!).request).toMatchObject({
      count: 10,
      phase: "draw",
    });
    page.menu.destroy();
  });
});

describe("第6稿: 保存と接続の対応・離れた画面・別の端末", () => {
  const ready = (page: { node: (selector: string) => Record<string, unknown> }) =>
    vi.waitFor(() =>
      expect(page.node("[data-supply-refresh]").disabled).toBe(false),
    );

  it("C2 保存と接続の対応が確かでない間は、通信も券の消費も保存もしない", async () => {
    const p = await setup();
    const link = JSON.parse(p.local.getItem(LINK)!);
    p.local.setItem(LINK, JSON.stringify({ ...link, blocked: true }));
    const saved = p.local.getItem("swarm-front-shared-progress-v3");
    const page = p.open();
    await vi.waitFor(() =>
      expect(page.text("[data-supply-feedback]")).toContain("対応を確認中"),
    );
    expect(p.sent).toEqual([]);
    expect(page.draws.every((button) => button.disabled)).toBe(true);
    expect(page.node("[data-supply-continue]").onclick).toBeTypeOf("function");
    expect(p.local.getItem("swarm-front-shared-progress-v3")).toBe(saved);
    page.menu.destroy();
    // 比較が済めば、券は10枚のまま使える。
    p.local.setItem(LINK, JSON.stringify(link));
    const again = p.open();
    await ready(again);
    expect(again.text("[data-supply-count]")).toBe("10");
    again.menu.destroy();
  });

  it.each(["/initialize", "/daily"])(
    "C3 %sの応答を待つ間に離れたら、続きの通信を始めない",
    async (action) => {
      const p = await setup();
      p.control.hold = action;
      const page = p.open();
      await vi.waitFor(() => expect(p.held).toHaveLength(1));
      page.menu.destroy();
      const sent = p.sent.length;
      p.held.shift()!();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(p.sent).toHaveLength(sent);
      expect(p.sent.at(-1)).toContain(action);
    },
  );

  it("抽選の応答を待つ間に端末の進行が別の保存へ替わったら、報酬を書かない", async () => {
    const p = await setup();
    const page = p.open();
    await vi.waitFor(() => expect(page.draws[0].disabled).toBe(false));
    p.control.hold = "/draw";
    page.draws[0].onclick!();
    await vi.waitFor(() => expect(p.held).toHaveLength(1));
    const first = p.local.getItem(LINK)!;
    p.selectCloud(await p.world.createVault());
    const saved = p.local.getItem("swarm-front-shared-progress-v3");
    p.held.shift()!();
    await vi.waitFor(() =>
      expect(page.text("[data-supply-feedback]")).toContain("切り替わりました"),
    );
    expect(p.local.getItem("swarm-front-shared-progress-v3")).toBe(saved);
    page.menu.destroy();
    // 元の保存へ戻れば、確定した補給はサーバーに未受領のまま残っている。
    p.local.setItem(LINK, first);
    const again = p.open();
    await ready(again);
    expect(again.node("[data-supply-recover]").hidden).toBe(false);
    expect(again.text("[data-supply-count]")).toBe("9");
    again.menu.destroy();
  });

  it("U2 別の端末で受け取った後は、残った要求を片付け、もう一度引ける", async () => {
    const p = await setup();
    const { code } = JSON.parse(p.local.getItem(LINK)!);
    const mine = p.selectCloud(code);
    const { requestId } = mine.request;
    // 同じ抽選を、別の端末が受領まで済ませている。
    const other = createSupplyService(memoryLocal(), p.world.request, () => code);
    await other.status();
    const [, id, token] = code.split("-");
    for (const [action, body] of [
      ["draw", { requestId, count: 1 }],
      ["ack", { requestId }],
    ] as const) {
      const response = await p.world.request(`/api/supply/cloud/${id}/${action}`, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          [SCREEN_HEADER]: String(SCREEN_VERSION),
        },
        body: JSON.stringify(body),
      });
      expect(response.status).toBe(200);
    }
    const saved = p.local.getItem("swarm-front-shared-progress-v3");
    const page = p.open();
    await ready(page);
    expect(page.node("[data-supply-recover]").hidden).toBe(false);
    expect(page.draws[0].disabled).toBe(true);
    (page.node("[data-supply-recover]").onclick as () => void)();
    await vi.waitFor(() =>
      expect(page.text("[data-supply-feedback]")).toContain(
        "受け取っていない補給はありません",
      ),
    );
    expect(page.text("[data-supply-feedback]")).toContain("残り9枚");
    expect(JSON.parse(p.local.getItem(REQUEST)!).request).toBeUndefined();
    expect(page.node("[data-supply-recover]").hidden).toBe(true);
    expect(page.draws[0].disabled).toBe(false);
    // 券は1枚だけ減り、報酬を二度入れていない。
    expect(page.text("[data-supply-count]")).toBe("9");
    expect(p.local.getItem("swarm-front-shared-progress-v3")).toBe(saved);
    page.menu.destroy();
  });
});

describe("第7稿: 補給と端末の進行の対応", () => {
  const SAVE = "swarm-front-shared-progress-v3";
  const LEGACY = "swarm-front-supply-link-v1";
  type Page = ReturnType<Awaited<ReturnType<typeof setup>>["open"]>;
  /** 旧補給口座（券10枚）だけを使う端末か、クラウド保存の口座を使う端末。 */
  async function device(kind: "旧口座" | "クラウド") {
    const p = await setup();
    if (kind === "旧口座") {
      p.local.removeItem(LINK);
      p.local.setItem(
        LEGACY,
        JSON.stringify(await p.world.legacyAccount(10)),
      );
    }
    return p;
  }
  /** 本人が別の進行を選んだ。口座の接続は同じまま。 */
  const switchProgress = (p: Awaited<ReturnType<typeof setup>>) =>
    persistProgress(loadProgress("normal", p.local)!, p.local, true);
  const supplies = (p: Awaited<ReturnType<typeof setup>>) =>
    loadProgress("normal", p.local)!.receipts.filter((id) =>
      id.startsWith("supply:"),
    );
  const acks = (p: Awaited<ReturnType<typeof setup>>) =>
    p.sent.filter((url) => url.endsWith("/ack"));
  const settled = (page: Page) =>
    vi.waitFor(() =>
      expect(page.node("[data-supply-refresh]").disabled).toBe(false),
    );
  const stored = (page: Page) =>
    vi.waitFor(() =>
      expect(page.text("[data-supply-feedback]")).toBe(
        "確定した補給を保存しました。",
      ),
    );
  /** 単発を引き、サーバーで確定した後の応答を止める。 */
  async function drawing(p: Awaited<ReturnType<typeof setup>>, page: Page) {
    await vi.waitFor(() => expect(page.draws[0].disabled).toBe(false));
    p.control.hold = "/draw";
    page.draws[0].onclick!();
    await vi.waitFor(() => expect(p.held).toHaveLength(1));
    return () => p.held.shift()!();
  }

  it("S4 旧口座で確定した補給を、替わった後の進行へ入れず、受領確認も送らない", async () => {
    const p = await device("旧口座");
    const first = p.open();
    const respond = await drawing(p, first);
    first.menu.destroy();
    respond();
    await new Promise((resolve) => setTimeout(resolve, 20));
    switchProgress(p);
    const saved = p.local.getItem(SAVE),
      link = p.local.getItem(LEGACY),
      sent = p.sent.length;
    expect(JSON.parse(link!).request.phase).toBe("draw");
    const page = p.open();
    await vi.waitFor(() =>
      expect(page.text("[data-supply-feedback]")).toContain("前の進行"),
    );
    expect(page.draws.every((button) => button.disabled)).toBe(true);
    expect(page.node("[data-supply-continue]").onclick).toBeTypeOf("function");
    expect(p.sent).toHaveLength(sent);
    expect(p.local.getItem(SAVE)).toBe(saved);
    expect(p.local.getItem(LEGACY)).toBe(link);
    page.menu.destroy();
  });

  it.each(["旧口座", "クラウド"] as const)(
    "S5 %sの抽選の応答を待つ間に進行が替わったら、書かず、受領確認も送らない",
    async (kind) => {
      const p = await device(kind);
      const page = p.open();
      const respond = await drawing(p, page);
      switchProgress(p);
      const saved = p.local.getItem(SAVE);
      respond();
      await vi.waitFor(() =>
        expect(page.text("[data-supply-feedback]")).toMatch(
          kind === "旧口座" ? /前の進行/ : /切り替わりました/,
        ),
      );
      expect(p.local.getItem(SAVE)).toBe(saved);
      expect(acks(p)).toEqual([]);
      page.menu.destroy();
    },
  );

  it("S6 同じクラウド保存を選び直した後は、開き直した画面で1回だけ受け取る", async () => {
    const p = await device("クラウド");
    const first = p.open();
    const respond = await drawing(p, first);
    switchProgress(p);
    respond();
    await vi.waitFor(() =>
      expect(first.text("[data-supply-feedback]")).toContain("切り替わりました"),
    );
    expect(supplies(p)).toEqual([]);
    first.menu.destroy();
    for (let n = 0; n < 2; n++) {
      const page = p.open();
      await settled(page);
      expect(page.text("[data-supply-count]")).toBe("9");
      (page.node("[data-supply-recover]").onclick as () => void)();
      await stored(page);
      expect(supplies(p)).toHaveLength(1);
      page.menu.destroy();
    }
  });

  it("S7 同じ進行のまま再読込すれば、旧口座の未受領を1回だけ受け取る", async () => {
    const p = await device("旧口座");
    const first = p.open();
    const respond = await drawing(p, first);
    first.menu.destroy();
    respond();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(supplies(p)).toEqual([]);
    for (let n = 0; n < 2; n++) {
      const page = p.open();
      await settled(page);
      expect(page.text("[data-supply-count]")).toBe("9");
      (page.node("[data-supply-recover]").onclick as () => void)();
      await stored(page);
      expect(supplies(p)).toHaveLength(1);
      page.menu.destroy();
    }
  });

  it("演出の間に、受領の記録が無い進行へ替わったら、受領確認を送らない", async () => {
    const p = await device("クラウド");
    const before = loadProgress("normal", p.local)!;
    const page = p.open();
    await vi.waitFor(() => expect(page.draws[0].disabled).toBe(false));
    reveal.close = undefined;
    page.draws[0].onclick!();
    await stored(page);
    expect(supplies(p)).toHaveLength(1);
    before.revision = loadProgress("normal", p.local)!.revision;
    persistProgress(before, p.local, true);
    await reveal.close!();
    expect(acks(p)).toEqual([]);
    expect(page.text("[data-supply-feedback]")).toContain("送りませんでした");
    expect(page.node("[data-supply-refresh]").disabled).toBe(false);
    page.menu.destroy();
  });
});

describe("接続情報の破損", () => {
  const secret = `SF1-${"a".repeat(32)}-${"b".repeat(64)}`;
  it.each([
    ["クラウド", LINK],
    ["旧補給口座", "swarm-front-supply-link-v1"],
  ])(
    "%sの接続情報が壊れていても、その中身を画面に出さず、消さない",
    async (_label, key) => {
      const p = await setup();
      p.local.setItem(key, secret);
      const page = p.open();
      await vi.waitFor(() =>
        expect(page.text("[data-supply-feedback]")).toMatch(/読めません/),
      );
      expect(page.text("[data-supply-feedback]")).not.toMatch(/SF1|aaa|bbb/);
      expect(p.local.getItem(key)).toBe(secret);
      expect(page.node("[data-supply-continue]").onclick).toBeTypeOf(
        "function",
      );
      page.menu.destroy();
    },
  );
});
