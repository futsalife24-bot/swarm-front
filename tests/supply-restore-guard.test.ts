import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  chooseStarterBuddy,
  freshBuddyProgress,
} from "../src/shared/buddy-progression";
import {
  cloudLinkUnsettled,
  inspectCloud,
  keepLocalAfterConflict,
  restoreCloud,
} from "../src/client/cloud-save";
import { AdoptionLossError } from "../src/client/cloud-adoption";
import {
  allWeapons,
  freshProgress,
  loadProgress,
  newSaveKey,
  persistProgress,
  type ProgressSave,
} from "../src/client/progression-save";
import { applySupplyReceipt } from "../src/client/supply-rewards";
import { createSupplyService } from "../src/client/supply-service";
import { memoryLocal, supplyWorld } from "./supply-harness";

const LINK = "swarm-front-cloud-link-v1";
type World = ReturnType<typeof supplyWorld>;

function firstWin(coins = 0): ProgressSave {
  const save = freshProgress("normal");
  save.missions["1:normal"] = [true, false, false];
  save.coins += coins;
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

/** 10連を受領済みの保管庫。クラウドの保存には、まだその10連が入っていない。 */
async function drawnVault(world: World, save: ProgressSave) {
  const code = await world.createVault(save);
  const local = memoryLocal();
  persistProgress({ ...structuredClone(save), revision: 0 }, local);
  const service = createSupplyService(local, world.request, () => code);
  await service.status();
  const { pending } = await service.draw(10);
  const next = applySupplyReceipt(loadProgress("normal", local)!, pending!);
  await service.acknowledge(pending!.requestId);
  return { code, weapons: pulled(next) };
}
const settle = async () => {
  for (let i = 0; i < 60; i++) await new Promise((r) => setTimeout(r, 0));
};

/** 端末1台。補給画面は本物の mountSupplyMenu を、最小の画面部品で開く。 */
function terminal(world: World, save: ProgressSave) {
  const local = memoryLocal();
  persistProgress({ ...structuredClone(save), revision: 0 }, local);
  const state = {
    online: true,
    before: (_url: string, _init?: RequestInit) => {},
  };
  // 書き込み権（タブ間の排他）はここでは見ないので、別の保存領域にしておく。
  const win = { dispatchEvent: () => true, localStorage: {} };
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    addEventListener() {},
    removeEventListener() {},
  });
  vi.stubGlobal("fetch", (async (url: string, init?: RequestInit) => {
    if (!state.online) throw new TypeError("Failed to fetch");
    state.before(String(url), init);
    return world.request(url, init);
  }) as typeof fetch);
  const progress = () => loadProgress("normal", local)!;
  return {
    local,
    state,
    progress,
    link: (code: string, extra: object = {}) =>
      local.setItem(
        LINK,
        JSON.stringify({
          code,
          version: 1,
          synced: JSON.stringify(progress()),
          ...extra,
        }),
      ),
    async open() {
      const parts = new Map<string, Record<string, unknown>>();
      const host = {
        innerHTML: "",
        querySelector: (key: string) => {
          if (!parts.has(key))
            parts.set(key, { dataset: {}, replaceChildren() {} });
          return parts.get(key);
        },
        querySelectorAll: () => [],
      };
      const menu = mountSupplyMenu(
        host as unknown as HTMLElement,
        progress,
        () => {},
        () => {},
      );
      await settle();
      menu.destroy();
      return String(parts.get("[data-supply-feedback]")?.textContent);
    },
  };
}

// 補給画面は読み込む時に document を使うので、代わりを置いてから読む。
let mountSupplyMenu: typeof import("../src/client/supply-menu").mountSupplyMenu;
beforeAll(async () => {
  vi.stubGlobal("document", { addEventListener() {} });
  ({ mountSupplyMenu } = await import("../src/client/supply-menu"));
});
afterEach(() => vi.unstubAllGlobals());

describe("補給の取り戻しは、自分の保管庫と確かめられた時だけ", () => {
  it("端末とクラウドがそろっていれば1回だけ戻す", async () => {
    const world = supplyWorld();
    const save = firstWin();
    const vault = await drawnVault(world, save);
    const t = terminal(world, save);
    t.link(vault.code);
    expect(await t.open()).toContain("1回分を、この進行へ戻しました");
    expect(pulled(t.progress())).toEqual(vault.weapons);
    const once = JSON.stringify(t.progress());
    await t.open();
    expect(JSON.stringify(t.progress())).toBe(once);
  });

  it("他人の保存の採用に失敗しても、相手の補給は入らない", async () => {
    const world = supplyWorld();
    const theirs = await drawnVault(world, firstWin());
    const mine = firstWin(777);
    mine.receipts.push("supply:11111111-1111-4111-8111-111111111111:10");
    const t = terminal(world, mine);
    const own = await world.createVault(mine);
    t.link(own);
    await expect(
      restoreCloud(
        theirs.code,
        await inspectCloud(theirs.code),
        t.local.getItem(newSaveKey("normal")),
      ),
    ).rejects.toThrow();
    await t.open();
    expect(pulled(t.progress())).toEqual([]);
    expect(t.progress().coins).toBe(mine.coins);
  });

  it("以前の版が残した他人への接続は、上書きが受け付けられるまで入れない", async () => {
    const world = supplyWorld();
    const theirs = await drawnVault(world, firstWin());
    const mine = firstWin(777);
    mine.receipts.push("supply:11111111-1111-4111-8111-111111111111:10");
    const t = terminal(world, mine);
    t.link(theirs.code, { synced: "", blocked: true });
    expect(await t.open()).toContain("食い違い");
    // 「端末をクラウドへ保存」の送信だけが通信で失敗する。
    t.state.before = (url, init) => {
      if (url.endsWith("/save") && init?.method === "POST")
        throw new TypeError("Failed to fetch");
    };
    await keepLocalAfterConflict(1);
    expect(JSON.parse(t.local.getItem(LINK)!).blocked).toBe(false);
    t.state.before = () => {};
    expect(cloudLinkUnsettled()).toBe(true);
    expect(await t.open()).toContain("食い違い");
    expect(pulled(t.progress())).toEqual([]);
    expect(t.progress().coins).toBe(mine.coins);
  });

  it("問い合わせの途中で食い違い・接続先の変更が起きたら入れない", async () => {
    for (const change of [
      (link: Record<string, unknown>) => ({ ...link, blocked: true }),
      (link: Record<string, unknown>) => ({
        ...link,
        code: `SF1-${"c".repeat(32)}-${"d".repeat(64)}`,
      }),
    ]) {
      const world = supplyWorld();
      const save = firstWin();
      const vault = await drawnVault(world, save);
      const t = terminal(world, save);
      t.link(vault.code);
      let asked = 0;
      t.state.before = (url) => {
        if (!url.endsWith("/receipts")) return;
        asked++;
        t.local.setItem(
          LINK,
          JSON.stringify(change(JSON.parse(t.local.getItem(LINK)!))),
        );
      };
      await t.open();
      expect(asked).toBe(1);
      expect(pulled(t.progress())).toEqual([]);
    }
  });

  it("クラウドに新しい保存がある端末は、先に採用してから戻す", async () => {
    const world = supplyWorld();
    const save = firstWin();
    const vault = await drawnVault(world, save);
    const [, id, token] = vault.code.split("-");
    const grown = structuredClone(save);
    grown.coins += 50;
    const saved = await world.request(`/api/cloud/${id}/save`, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        mutation: crypto.randomUUID(),
        version: 1,
        basisVersion: 1,
        save: grown,
      }),
    });
    expect(saved.status).toBe(200);
    const t = terminal(world, save);
    t.link(vault.code);
    expect(await t.open()).toContain("保存を比較");
    expect(pulled(t.progress())).toEqual([]);
    await restoreCloud(
      vault.code,
      await inspectCloud(vault.code),
      t.local.getItem(newSaveKey("normal")),
    );
    expect(await t.open()).toContain("1回分を、この進行へ戻しました");
    expect(pulled(t.progress())).toEqual(vault.weapons);
  });

  it("消える記録を承知でクラウドを採用した後も、同じ10連が1回だけ戻る", async () => {
    const world = supplyWorld();
    const save = firstWin();
    const vault = await drawnVault(world, save);
    const t = terminal(world, save);
    t.link(vault.code);
    await t.open();
    expect(pulled(t.progress())).toEqual(vault.weapons);
    const powder = t.progress().powder;
    t.link(vault.code, { blocked: true });
    const adopt = async (accepted: string[]) =>
      restoreCloud(
        vault.code,
        await inspectCloud(vault.code),
        t.local.getItem(newSaveKey("normal")),
        accepted,
      );
    const refused = await adopt([]).catch((error) => error);
    expect(refused).toBeInstanceOf(AdoptionLossError);
    await adopt((refused as AdoptionLossError).losses);
    expect(pulled(t.progress())).toEqual([]);
    expect(await t.open()).toContain("1回分を、この進行へ戻しました");
    await t.open();
    expect(pulled(t.progress())).toEqual(vault.weapons);
    expect(t.progress().powder).toBe(powder);
  });
});
