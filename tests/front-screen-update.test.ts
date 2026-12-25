import { afterEach, beforeEach, expect, it, vi } from "vitest";

// 案内の見た目（CSS）と画面の要素は実ブラウザで確認する。ここでは出す条件だけを確かめる。
vi.mock("../src/client/exit-confirmation", () => ({
  reloadAuthorizedGameDocument: vi.fn(),
}));
import { reloadAuthorizedGameDocument } from "../src/client/exit-confirmation";
import { noteOutdatedScreen } from "../src/client/screen-outdated";
import {
  installScreenUpdateNotice,
  SCREEN_CHECK_MS,
  screenOutdated,
} from "../src/client/screen-update";
import { SCREEN_VERSION, screenVersion } from "../src/shared/screen-version";

type Node = {
  className: string;
  textContent: string;
  children: Node[];
  onclick?: () => void;
};
let body: Node[];
let page: EventTarget & { hidden: boolean };
let answer: unknown;
let asked: number;

const reply = (value: unknown, ok = true) =>
  (async () => ({ ok, json: async () => value })) as unknown as typeof fetch;

beforeEach(() => {
  vi.useFakeTimers();
  body = [];
  asked = 0;
  answer = { screen: SCREEN_VERSION };
  page = Object.assign(new EventTarget(), {
    hidden: false,
    querySelector: () => body[0] ?? null,
    createElement: () => {
      const node: any = {
        className: "",
        textContent: "",
        children: [],
        setAttribute() {},
        append: (...nodes: Node[]) => node.children.push(...nodes),
        remove: () => (body = body.filter((n) => n !== node)),
      };
      return node;
    },
    body: { append: (node: Node) => body.push(node) },
  });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("fetch", async () => {
    asked++;
    return { ok: true, json: async () => answer };
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("サーバーの世代が上の時だけ古いと判断し、確かめられない時は求めない", async () => {
  expect(await screenOutdated(reply({ screen: SCREEN_VERSION + 1 }))).toBe(
    true,
  );
  expect(await screenOutdated(reply({ screen: SCREEN_VERSION }))).toBe(false);
  // 前の版のサーバーへ戻した時に、読み込み直しを求め続けない。
  expect(await screenOutdated(reply({ screen: SCREEN_VERSION - 1 }))).toBe(
    false,
  );
  expect(await screenOutdated(reply({ ok: true }))).toBe(false);
  expect(await screenOutdated(reply({ screen: 99 }, false))).toBe(false);
  expect(
    await screenOutdated((async () => {
      throw Error("offline");
    }) as unknown as typeof fetch),
  ).toBe(false);
});

it("名乗りの値を安全に読む", () => {
  for (const value of [undefined, null, "", "x", "-1", -1, 1.5, NaN, {}, []])
    expect(screenVersion(value)).toBe(0);
  expect(screenVersion("2")).toBe(2);
  expect(screenVersion(3)).toBe(3);
});

it("最新の画面では何も出さず、古い画面には一度だけ案内を出す", async () => {
  installScreenUpdateNotice();
  page.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(0);
  expect(asked).toBe(0); // 起動直後は聞かない
  await vi.advanceTimersByTimeAsync(SCREEN_CHECK_MS);
  expect(asked).toBe(1);
  expect(body).toEqual([]);

  answer = { screen: SCREEN_VERSION + 1 };
  page.hidden = true;
  await vi.advanceTimersByTimeAsync(SCREEN_CHECK_MS);
  expect(asked).toBe(1); // 隠れている間は聞かない
  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(0);
  expect(asked).toBe(2);
  expect(body).toHaveLength(1);
  const [text, reload, later] = body[0].children;
  expect(text.textContent).toContain("再読み込み");
  expect(reloadAuthorizedGameDocument).not.toHaveBeenCalled();
  reload.onclick!();
  expect(reloadAuthorizedGameDocument).toHaveBeenCalledTimes(1);

  noteOutdatedScreen(426);
  expect(body).toHaveLength(1);
  later.onclick!();
  expect(body).toEqual([]);
  noteOutdatedScreen(409);
  expect(body).toEqual([]);
  noteOutdatedScreen(426);
  expect(body).toEqual([]); // 「あとで」の直後は出し直さない
  await vi.advanceTimersByTimeAsync(SCREEN_CHECK_MS - 1);
  noteOutdatedScreen(426);
  expect(body).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  noteOutdatedScreen(426);
  expect(body).toHaveLength(1);
});
