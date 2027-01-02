import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  blockOsActions,
  classify,
  createGuard,
  DEV_PORT,
  devAssets,
  devTarget,
  failureNote,
  guardPage,
  ISOLATION_KINDS,
  judgeIsolation,
  localOnlyArgs,
  localTarget,
  OS_ACTIONS,
  ownServer,
  PRODUCTION_PORT,
  productionTarget,
  redact,
} from "../scripts/local-test-guard.mjs";

const ORIGIN = "http://127.0.0.1:5196";
const CODE = `SF1-${"a".repeat(32)}-${"b".repeat(64)}`;
const LISTED = ["/", "/src/client/playtest-app.ts", "/assets/model.glb", "/moved"];
const TARGET = {
  origin: ORIGIN,
  boundary: "単体試験",
  serves: (path: string) => LISTED.includes(path),
};
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** 開発サーバーが付ける型。JSの経路だけがJSになる。 */
const typeOf = (url: string) => {
  const path = new URL(url).pathname;
  if (/\.(?:m?js|tsx?)$/.test(path)) return "text/javascript";
  return path === "/" ? "text/html" : "application/octet-stream";
};
/** Playwrightのrouteのうち、監視が使う部分だけ。 */
const fakeRoute = (
  url: string,
  method = "GET",
  status: number | "失敗" = 200,
  body = "中身",
  {
    headers = {},
    range,
    closed = false,
  }: {
    headers?: Record<string, string>;
    range?: string;
    closed?: boolean;
  } = {},
) => {
  const route = {
    request: () => ({
      url: () => url,
      method: () => method,
      headers: () => (range ? { range } : {}),
      frame: () => ({ page: () => ({ isClosed: () => closed }) }),
    }),
    fetch: vi.fn(async () => {
      if (status === "失敗") throw Error("net::ERR_CONNECTION_RESET");
      return {
        status: () => status,
        headers: () => ({ "content-type": typeOf(url), ...headers }),
        body: async () => Buffer.from(body),
      };
    }),
    fulfill: vi.fn(async () => {}),
    abort: vi.fn(async () => {}),
    continue: vi.fn(async () => {}),
  };
  return route;
};
const guardWith = async (...routes: ReturnType<typeof fakeRoute>[]) => {
  const guard = createGuard(TARGET);
  for (const route of routes) await guard.route(route as never);
  return guard;
};

describe("試験の接続先", () => {
  it("用途ごとに決めた1つのポートだけを受け付ける", () => {
    expect(devTarget().origin).toBe(`http://127.0.0.1:${DEV_PORT}`);
    expect(devTarget("http://localhost:5196").origin).toBe(
      "http://localhost:5196",
    );
    const files = { "/index.html": "a" };
    expect(productionTarget("http://127.0.0.1:4173/", files).origin).toBe(
      `http://127.0.0.1:${PRODUCTION_PORT}`,
    );
  });
  it("配信版の確認に、開発サーバーやファイル一覧の無いビルドを使えない", () => {
    expect(() =>
      productionTarget("http://127.0.0.1:5196", { "/index.html": "a" }),
    ).toThrow("4173");
    expect(() => devTarget("http://127.0.0.1:4173")).toThrow("5196");
    expect(() => productionTarget("http://127.0.0.1:4173", {})).toThrow("一覧");
  });
  it("自分で起動したサーバーは、割り当てられたポートとこの端末だけの待受けを確かめる", () => {
    const server = (address: string, port: number) => ({
      httpServer: { address: () => ({ address, port }) },
    });
    expect(ownServer(server("127.0.0.1", 61234)).origin).toBe(
      "http://127.0.0.1:61234",
    );
    expect(() => ownServer(server("0.0.0.0", 61234))).toThrow("外から");
  });
  it.each([
    ["公開版", "https://swarm-front.example.workers.dev/"],
    ["外部のhttp", "http://example.com:5196/"],
    ["似せたホスト名", "http://127.0.0.1.example.com:5196/"],
    ["社内のアドレス", "http://192.168.0.2:5196/"],
    ["許可していないポート", "http://127.0.0.1:8787/"],
    ["ポート省略", "http://127.0.0.1/"],
    ["https", "https://127.0.0.1:5196/"],
    ["認証情報付き", "http://user:secret-pass@127.0.0.1:5196/"],
    ["経路付き", "http://127.0.0.1:5196/api/cloud"],
    ["クエリ付き", "http://127.0.0.1:5196/?developer=1"],
    ["URLでない値", "secret-pass"],
    ["空", ""],
  ])("%sは起動前に拒否し、理由に元の値を含めない", (_label, value) => {
    let reason = "";
    try {
      localTarget(value, [5196]);
    } catch (error) {
      reason = (error as Error).message;
    }
    expect(reason).not.toBe("");
    expect(reason).not.toMatch(/secret-pass|example/);
  });
});

describe("配信してよい静的素材", () => {
  let root = "";
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "swarm-guard-"));
    for (const dir of ["src/client", "public/assets", "tests", "node_modules/three"])
      mkdirSync(join(root, dir), { recursive: true });
    for (const file of [
      "index.html",
      "front.html",
      "src/client/app.ts",
      "public/icon.png",
      "public/assets/a b.webp",
      "tests/bot.ts",
      "tests/secret.ts",
      "node_modules/three/three.js",
      ".dev.vars",
      "package.json",
    ])
      writeFileSync(join(root, file), "x");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("実在する素材と、開発サーバーが作る経路だけを通す", () => {
    const serves = devAssets(root);
    for (const path of [
      "/",
      "/index.html",
      "/front",
      "/src/client/app.ts",
      "/icon.png",
      "/assets/a b.webp",
      "/tests/bot.ts",
      "/node_modules/three/three.js",
      "/node_modules/.vite/deps/three.js",
      "/@vite/client",
      "/@id/__x00__vite/preload-helper.js",
      "/asset-download-manifest.json",
    ])
      expect(serves(path), path).toBe(true);
  });
  it("無い素材・フォルダーの外・秘匿ファイルは、Viteが200を返しても通さない", () => {
    const serves = devAssets(root);
    for (const path of [
      "/assets/missing.webp",
      "/src/client/missing.ts",
      "/src/../.dev.vars",
      "/../outside.txt",
      "/.dev.vars",
      "/package.json",
      "/tests/secret.ts",
      "/@fs/etc/passwd",
      "/lobby.html",
      "/health",
    ])
      expect(serves(path), path).toBe(false);
  });
});

describe("通信の判定", () => {
  it.each([
    ["/", "GET", "allow"],
    ["/src/client/playtest-app.ts?t=1", "GET", "allow"],
    ["/assets/model.glb", "HEAD", "allow"],
    ["/api/cloud/create", "POST", "api"],
    ["/api/supply/cloud/x/initialize", "GET", "api"],
    ["/rooms", "GET", "api"],
    ["/developer/session", "GET", "api"],
    ["/health", "GET", "api"],
    ["/turnstile-config", "GET", "api"],
    ["/collect", "GET", "api"],
    ["/__soldier-proof/a/b", "POST", "write"],
    ["/assets/not-listed.glb", "GET", "unlisted"],
    ["/healthy.js", "GET", "unlisted"],
  ])("配信先の %s（%s）は %s", (path, method, verdict) => {
    expect(classify(ORIGIN + path, method, TARGET)).toBe(verdict);
  });
  it.each([
    "https://project-hub.example.workers.dev/api/analytics/collect/swarm-front",
    "https://x.com/intent/post?text=a",
    "http://127.0.0.1:8787/api/cloud/create",
    "http://localhost:5196/",
    "http://user:pass@127.0.0.1:5196/",
  ])("%s は外部として止める", (url) => {
    expect(classify(url, "GET", TARGET)).toBe("external");
  });
});

describe("通信の監視と記録", () => {
  it("requestfailed は件数だけを別に残し、通信の判定を変えない", async () => {
    const context = Object.assign(new EventEmitter(), {
      exposeBinding: vi.fn(),
      addInitScript: vi.fn(),
      route: vi.fn(),
      routeWebSocket: vi.fn(),
    });
    const guard = await guardPage({ context: () => context } as never, TARGET);
    await guard.route(fakeRoute(`${ORIGIN}/`) as never);
    expect(guard.summary().requestFailed).toBe(0);
    context.emit("requestfailed", { url: () => "hidden-value" });
    context.emit("requestfailed", {});
    expect(await guard.finish()).toMatchObject({ sent: 1, failed: 0, requestFailed: 2 });
    expect(JSON.stringify([guard.entries, guard.summary()])).not.toContain("hidden-value");
  });
  it("止めた通信はサーバーへ届けず、許可した通信は転送を追わずに読む", async () => {
    const refused = [
      fakeRoute("https://x.com/intent/post?text=a", "GET"),
      fakeRoute(`${ORIGIN}/api/cloud/create`, "POST"),
      fakeRoute(`${ORIGIN}/upload`, "POST"),
    ];
    const page = fakeRoute(`${ORIGIN}/`);
    const guard = await guardWith(...refused, page);
    for (const route of refused) {
      expect(route.fetch).not.toHaveBeenCalled();
      expect(route.fulfill).toHaveBeenCalledTimes(1);
    }
    expect(page.fetch).toHaveBeenCalledWith(
      expect.objectContaining({ maxRedirects: 0 }),
    );
    expect(guard.assertLocalOnly()).toMatchObject({
      sent: 1,
      blocked: { external: 1, api: 1, write: 1, unlisted: 0, redirect: 0 },
    });
  });
  it.each([
    ["404の素材", fakeRoute(`${ORIGIN}/assets/model.glb`, "GET", 404), "読めなかった"],
    ["サーバーの失敗", fakeRoute(`${ORIGIN}/assets/model.glb`, "GET", 500), "読めなかった"],
    ["通信の失敗", fakeRoute(`${ORIGIN}/assets/model.glb`, "GET", "失敗"), "読めなかった"],
    ["一覧に無い素材", fakeRoute(`${ORIGIN}/assets/not-listed.glb`), "一覧に無い"],
    ["転送", fakeRoute(`${ORIGIN}/moved`, "GET", 302), "転送"],
  ])("%sが1件でもあれば、読めた素材があっても失敗にする", async (_label, bad, reason) => {
    const guard = await guardWith(fakeRoute(`${ORIGIN}/`), bad);
    expect(() => guard.assertLocalOnly()).toThrow(reason);
    await expect(guard.finish(0)).rejects.toThrow(reason);
  });
  it("一度失敗した素材を後で読めた時だけ、回復とみなす", async () => {
    const model = `${ORIGIN}/assets/model.glb`;
    const guard = await guardWith(
      fakeRoute(`${ORIGIN}/`),
      fakeRoute(model, "GET", 504),
      fakeRoute(`${model}?v=2`),
    );
    expect(() => guard.assertLocalOnly()).toThrow("読めなかった");
    await guard.route(fakeRoute(model) as never);
    expect(guard.assertLocalOnly()).toMatchObject({ missing: 1, unrecovered: [] });
    await guard.route(fakeRoute(model, "GET", 404) as never);
    expect(() => guard.assertLocalOnly()).toThrow("読めなかった");
  });
  it("転送と一覧外の応答はページへ渡さない", async () => {
    const moved = fakeRoute(`${ORIGIN}/moved`, "GET", 302);
    const unlisted = fakeRoute(`${ORIGIN}/no-such-file.js`);
    await guardWith(moved, unlisted);
    expect(moved.fulfill).toHaveBeenCalledWith(
      expect.objectContaining({ status: 503 }),
    );
    expect(unlisted.fetch).not.toHaveBeenCalled();
    expect(unlisted.fulfill).toHaveBeenCalledWith(
      expect.objectContaining({ status: 404 }),
    );
  });
  it("応答待ちが残っている間は合格にせず、終われば合格にする", async () => {
    const guard = createGuard(TARGET);
    await guard.route(fakeRoute(`${ORIGIN}/`) as never);
    let answer = (_value: unknown) => {};
    const slow = fakeRoute(`${ORIGIN}/assets/model.glb`);
    slow.fetch.mockImplementation(
      () => new Promise((resolve) => (answer = resolve as never)),
    );
    const running = guard.route(slow as never);
    expect(() => guard.assertLocalOnly()).toThrow("応答待ち");
    const finished = guard.finish(5000);
    answer({
      status: () => 200,
      headers: () => ({ "content-type": "model/gltf-binary" }),
      body: async () => Buffer.from("中身"),
    });
    await running;
    expect(await finished).toMatchObject({ sent: 2, pending: 0 });
  });
  it("配信版は、受け取った中身がビルドの記録と違えば失敗にする", async () => {
    const target = productionTarget("http://127.0.0.1:4173", {
      "/index.html": sha256("本番"),
    });
    const same = createGuard(target);
    await same.route(
      fakeRoute(`${target.origin}/`, "GET", 200, "本番") as never,
    );
    expect(same.assertLocalOnly()).toMatchObject({ sent: 1, altered: 0 });
    const other = createGuard(target);
    await other.route(
      fakeRoute(`${target.origin}/index.html`, "GET", 200, "本番") as never,
    );
    await other.route(
      fakeRoute(`${target.origin}/`, "GET", 200, "開発版") as never,
    );
    expect(() => other.assertLocalOnly()).toThrow("配信元と一致しません");
    await other.route(fakeRoute(`${target.origin}/@vite/client`) as never);
    expect(other.summary().blocked.unlisted).toBe(1);
  });
  describe("素材を読めたことにしない応答", () => {
    const model = `${ORIGIN}/assets/model.glb`;
    const page = () => fakeRoute(`${ORIGIN}/`);
    it("G1 GETの失敗は、HEADの成功では回復しない", async () => {
      const guard = await guardWith(
        page(),
        fakeRoute(model, "GET", 404),
        fakeRoute(model, "HEAD"),
      );
      expect(guard.summary()).toMatchObject({ sent: 1, probe: 1, missing: 1 });
      expect(() => guard.assertLocalOnly()).toThrow("読めなかった");
      await guard.route(fakeRoute(model) as never);
      expect(guard.assertLocalOnly()).toMatchObject({ unrecovered: [] });
    });
    it("G1 HEADだけの成功を、読めた記録に数えない", async () => {
      const guard = await guardWith(fakeRoute(model, "HEAD"));
      expect(() => guard.assertLocalOnly()).toThrow("記録がありません");
    });
    it("G1 記録では同じ伏せ字になる別の素材の成功で、失敗を消さない", async () => {
      const [lost, other] = ["a", "b"].map((c) => `/assets/${c.repeat(32)}.glb`);
      expect(redact(lost)).toBe(redact(other));
      const guard = createGuard({
        origin: ORIGIN,
        boundary: "単体試験",
        serves: () => true,
      });
      await guard.route(fakeRoute(ORIGIN + lost, "GET", 404) as never);
      await guard.route(fakeRoute(ORIGIN + other) as never);
      expect(() => guard.assertLocalOnly()).toThrow("読めなかった");
    });
    it.each([
      ["G3 本文の無い204", fakeRoute(model, "GET", 204, ""), "使えない応答"],
      ["G3 空の200", fakeRoute(model, "GET", 200, ""), "一致しません"],
      ["G5 範囲を求めていない206", fakeRoute(model, "GET", 206), "使えない応答"],
      [
        "G5 動画・音声以外の206",
        fakeRoute(model, "GET", 206, "中身", { range: "bytes=0-1" }),
        "使えない応答",
      ],
      [
        "無い素材の代わりに返るHTML",
        fakeRoute(model, "GET", 200, "<!doctype html>", {
          headers: { "content-type": "text/html" },
        }),
        "一致しません",
      ],
      [
        "JSでない型のモジュール",
        fakeRoute(`${ORIGIN}/src/client/playtest-app.ts`, "GET", 200, "x", {
          headers: { "content-type": "video/mp2t" },
        }),
        "一致しません",
      ],
    ])("%sは、他の素材が読めていても不合格にする", async (_label, bad, reason) => {
      const guard = await guardWith(page(), bad);
      expect(guard.summary().sent).toBe(1);
      expect(() => guard.assertLocalOnly()).toThrow(reason);
    });
    it("G4 ページへ渡せなかった素材は不合格。検査側が閉じた後の1件は取消しと記録する", async () => {
      const failing = (closed: boolean) => {
        const route = fakeRoute(model, "GET", 200, "中身", { closed });
        route.fulfill.mockRejectedValue(Error("Target closed"));
        return route;
      };
      const lost = await guardWith(page(), failing(false));
      expect(lost.summary()).toMatchObject({ sent: 1, undelivered: 1 });
      expect(() => lost.assertLocalOnly()).toThrow("読めなかった");
      const closed = await guardWith(page(), failing(true));
      expect(closed.assertLocalOnly()).toMatchObject({ sent: 1, cancelled: 1 });
    });
    it("G7 HEAD 304 counts as a probe, not as a revalidation", async () => {
      const g = await guardWith(page(), fakeRoute(model, "HEAD", 304, ""));
      expect(g.summary()).toMatchObject({ probe: 1, revalidated: 0 });
    });
    it("G8 別クエリの200で未取得の404→304を回復させず、同じ要求の成功を待つ", async () => {
      const first = `${model}?v=1&tag=hidden-value`;
      const other = `${model}?v=2&tag=hidden-value`;
      const guard = await guardWith(
        page(),
        fakeRoute(first),
        fakeRoute(other, "GET", 404),
        fakeRoute(other, "GET", 304, ""),
      );
      expect(() => guard.assertLocalOnly()).toThrow("読めなかった");
      expect(guard.summary().unrecovered).toEqual(["revalidated 304 GET /assets/model.glb"]);
      expect(JSON.stringify([guard.entries, guard.summary()])).not.toContain("hidden-value");
      await guard.route(fakeRoute(first) as never);
      expect(() => guard.assertLocalOnly()).toThrow("読めなかった");
      await guard.route(fakeRoute(other) as never);
      expect(guard.assertLocalOnly().unrecovered).toEqual([]);
    });
    it("G8 クエリの順序・重複・符号化も区別し、同じ全文の304だけで回復する", async () => {
      const url = `${model}?a=1&a=2&b=%20`;
      const guard = await guardWith(page(), fakeRoute(url), fakeRoute(url, "GET", 404));
      for (const query of ["b=%20&a=1&a=2", "a=1&b=%20", "a=1&a=2&b=+"]) {
        await guard.route(fakeRoute(`${model}?${query}`) as never);
        expect(() => guard.assertLocalOnly()).toThrow("読めなかった");
      }
      await guard.route(fakeRoute(url, "GET", 304, "") as never);
      expect(guard.assertLocalOnly()).toMatchObject({ revalidated: 1, unrecovered: [] });
    });
    it("G9 通常のTSを読めても未取得の ?raw の304は認めない", async () => {
      const script = `${ORIGIN}/src/client/playtest-app.ts`;
      const guard = await guardWith(fakeRoute(script), fakeRoute(`${script}?raw`, "GET", 304, ""));
      expect(() => guard.assertLocalOnly()).toThrow("読めなかった");
      expect(guard.summary().unrecovered).toEqual(["revalidated 304 GET /src/client/playtest-app.ts"]);
    });
    it("開発版の304は、同じ素材を先に読めている時だけ認める", async () => {
      const guard = await guardWith(
        page(),
        fakeRoute(model),
        fakeRoute(model, "GET", 404),
        fakeRoute(model, "GET", 304, ""),
      );
      expect(guard.assertLocalOnly()).toMatchObject({
        sent: 2,
        revalidated: 1,
        unrecovered: [],
      });
    });
    it.each([
      ["HEADの304だけ", [fakeRoute(`${ORIGIN}/`, "HEAD", 304, "")], "記録がありません"],
      ["GETの304だけ", [fakeRoute(`${ORIGIN}/`, "GET", 304, "")], "記録がありません"],
      [
        "読めていない素材の304",
        [page(), fakeRoute(model, "GET", 304, "")],
        "読めなかった",
      ],
      [
        "GETの404の後の、GETの304",
        [page(), fakeRoute(model, "GET", 404), fakeRoute(model, "GET", 304, "")],
        "読めなかった",
      ],
      [
        "GETの404の後の、HEADの304",
        [page(), fakeRoute(model, "GET", 404), fakeRoute(model, "HEAD", 304, "")],
        "読めなかった",
      ],
      [
        "HEADで確かめただけの素材の304",
        [page(), fakeRoute(model, "HEAD"), fakeRoute(model, "GET", 304, "")],
        "読めなかった",
      ],
    ])("G7 %sは、読めた記録にしない", async (_label, routes, reason) => {
      const guard = await guardWith(...routes);
      expect(() => guard.assertLocalOnly()).toThrow(reason);
    });

    describe("配信版", () => {
      const SOUND = "0123456789";
      let dist = "";
      beforeEach(() => {
        dist = mkdtempSync(join(tmpdir(), "swarm-dist-"));
        mkdirSync(join(dist, "assets"));
        writeFileSync(join(dist, "assets/voice.mp3"), SOUND);
      });
      afterEach(() => rmSync(dist, { recursive: true, force: true }));
      const serve = async (...args: any[]) => {
        const target = productionTarget(
          "http://127.0.0.1:4173",
          { "/index.html": sha256("本番"), "/assets/voice.mp3": sha256(SOUND) },
          dist,
        );
        const guard = createGuard(target);
        await guard.route(
          fakeRoute(`${target.origin}/`, "GET", 200, "本番") as never,
        );
        const [status, body, extra] = args;
        await guard.route(
          fakeRoute(
            `${target.origin}/assets/voice.mp3`,
            "GET",
            status,
            body,
            extra,
          ) as never,
        );
        return guard;
      };
      const part = (range: string) => ({
        range: "bytes=2-5",
        headers: { "content-range": range },
      });
      it("音声の部分取得は、実物の同じ範囲と一致した時だけ認める", async () => {
        const guard = await serve(206, "2345", part("bytes 2-5/10"));
        expect(guard.assertLocalOnly()).toMatchObject({ sent: 1, partial: 1 });
      });
      it.each([
        ["終わりを求めない", "bytes=6-", "6789", "bytes 6-9/10"],
        ["全体より先まで求めた", "bytes=6-99", "6789", "bytes 6-9/10"],
        ["最初の1バイト", "bytes=0-0", "0", "bytes 0-0/10"],
      ])("%s部分取得は、最後までの正しい中身なら認める", async (_label, range, body, answer) => {
        const guard = await serve(206, body, {
          range,
          headers: { "content-range": answer },
        });
        expect(guard.assertLocalOnly()).toMatchObject({ partial: 1 });
      });
      it.each([
        // 中身は応答の説明どおりで、求めた範囲とだけ違う。
        ["求めた範囲とずれた", "bytes=2-5", "3456", "bytes 3-6/10"],
        ["求めた範囲より短い", "bytes=2-5", "234", "bytes 2-4/10"],
        ["求めた範囲より長い", "bytes=2-5", "23456", "bytes 2-6/10"],
        ["終わりが始まりより前の", "bytes=2-5", "", "bytes 3-2/10"],
        ["終わりも始まりも前の", "bytes=3-2", "", "bytes 3-2/10"],
        ["最後まで求めて途中で切れた", "bytes=6-", "678", "bytes 6-8/10"],
        ["全体の外を指す", "bytes=10-12", "", "bytes 10-9/10"],
        ["読めない指定の", "bytes=-4", "6789", "bytes 6-9/10"],
        ["複数範囲を求めた", "bytes=0-1,4-5", "01", "bytes 0-1/10"],
      ])("G6 %s部分取得は不合格にする", async (_label, range, body, answer) => {
        const guard = await serve(206, body, {
          range,
          headers: { "content-range": answer },
        });
        expect(() => guard.assertLocalOnly()).toThrow("一致しません");
      });
      it.each([
        ["G2 中身が違う", 206, "9999", part("bytes 2-5/10"), "一致しません"],
        ["G2 範囲がずれている", 206, "2345", part("bytes 3-6/10"), "一致しません"],
        ["G2 全体の長さが違う", 206, "2345", part("bytes 2-5/99"), "一致しません"],
        ["G2 範囲の説明が無い", 206, "2345", { range: "bytes=2-5" }, "一致しません"],
        ["G5 範囲を求めていない", 206, "2345", {}, "使えない応答"],
        ["G5 配信版の304", 304, "", {}, "使えない応答"],
        ["G2 全体の中身が違う", 200, "012345678X", {}, "一致しません"],
      ])("%s応答は不合格にする", async (_label, status, body, extra, reason) => {
        const guard = await serve(status, body, extra);
        expect(() => guard.assertLocalOnly()).toThrow(reason);
      });
    });
  });
  it("記録が1件も無い時や、素材の範囲を渡さない時は、合格させない", () => {
    expect(() => createGuard(TARGET).assertLocalOnly()).toThrow("記録");
    expect(() => createGuard(ORIGIN as never)).toThrow("範囲");
  });
  it("WebSocketはどれもサーバーへつながない", () => {
    const guard = createGuard(TARGET);
    const socket = (url: string, protocols: string[]) => ({
      url: () => url,
      protocols: () => protocols,
      close: vi.fn(),
      connectToServer: vi.fn(),
    });
    const room = socket("ws://127.0.0.1:8787/rooms/x", []);
    const hmr = socket(`${ORIGIN.replace("http", "ws")}/?token=abc`, [
      "vite-hmr",
    ]);
    guard.socket(room as never);
    guard.socket(hmr as never);
    expect(room.close).toHaveBeenCalledTimes(1);
    expect(hmr.close).not.toHaveBeenCalled();
    for (const s of [room, hmr]) expect(s.connectToServer).not.toHaveBeenCalled();
    expect(guard.summary().blocked.websocket).toBe(2);
  });
  it("記録と失敗の要約に、秘匿値・クエリ・本文・個人フォルダーを残さない", async () => {
    const [, id] = CODE.split("-");
    const guard = await guardWith(
      fakeRoute(`${ORIGIN}/?key=hidden-value`),
      fakeRoute(`${ORIGIN}/api/cloud/${id}/save?key=hidden-value`),
      fakeRoute("https://example.com/path/hidden-value"),
    );
    guard.osAction("share");
    guard.osAction("hidden-value");
    const log = JSON.stringify([guard.entries, guard.summary()]);
    expect(log).not.toContain(id);
    expect(log).not.toContain("hidden-value");
    expect(guard.summary().osActions).toEqual({ share: 1, unknown: 1 });

    const error = Error(
      `failed ${CODE} Bearer ${"c".repeat(64)} http://127.0.0.1:5196/?q=1 C:\\Users\\someone\\a.txt a@example.com\n2\n3\n4行目`,
    );
    error.stack = `Error\n at file:///C:/Users/someone/scripts/check-first-loop.mjs:42:7`;
    const note = failureNote(error);
    expect(note).toContain("check-first-loop.mjs:42");
    expect(note).not.toMatch(/SF1|cccc|http|someone|@|4行目/);
    expect(redact("進撃 ST2 の表示が違う")).toBe("進撃 ST2 の表示が違う");
  });
});

describe("端末の操作の遮断", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("共有・コピー・印刷などを種類ごとに止め、中身を渡さず、元の処理を呼ばない", async () => {
    const native = vi.fn();
    class FakeNavigator {}
    class FakeClipboard {}
    class FakeDocument {}
    Object.defineProperty(FakeNavigator.prototype, "share", {
      configurable: true,
      value: native,
    });
    for (const name of ["write", "writeText", "read", "readText"])
      Object.defineProperty(FakeClipboard.prototype, name, {
        configurable: true,
        value: native,
      });
    const command = vi.fn(() => true);
    Object.defineProperty(FakeDocument.prototype, "execCommand", {
      configurable: true,
      value: command,
    });
    const page = {
      Navigator: FakeNavigator,
      Clipboard: FakeClipboard,
      Document: FakeDocument,
      DOMException: class extends Error {},
      report: vi.fn(),
      print: native,
      showSaveFilePicker: native,
      SharedWorker: native,
      RTCPeerConnection: native,
    } as Record<string, any>;
    // 遮断の設定は元に戻せない形で入るため、Nodeの本物ではなく写しに対して実行する。
    new Function(
      "globalThis",
      "Document",
      "DOMException",
      `(${blockOsActions})("report")`,
    )(page, FakeDocument, page.DOMException);

    const navigator = new FakeNavigator() as any;
    const clipboard = new FakeClipboard() as any;
    const document = new FakeDocument() as any;
    await expect(navigator.share({ text: "secret" })).rejects.toThrow("止めて");
    await expect(clipboard.writeText("secret")).rejects.toThrow("止めて");
    await expect(clipboard.readText()).rejects.toThrow("止めて");
    expect(document.execCommand("copy")).toBe(false);
    page.print();
    await expect(page.showSaveFilePicker()).rejects.toThrow("止めて");
    expect(() => new page.SharedWorker("/a.js")).toThrow("止めて");
    expect(() => new page.RTCPeerConnection()).toThrow("止めて");
    expect(native).not.toHaveBeenCalled();
    expect(command).not.toHaveBeenCalled();
    expect(document.execCommand("insertText", false, "a")).toBe(true);
    expect(page.report.mock.calls.map(([kind]: [string]) => kind).sort()).toEqual(
      [...OS_ACTIONS].sort(),
    );
    expect(JSON.stringify(page.report.mock.calls)).not.toContain("secret");
  });
});

describe("遮断の証拠の判定", () => {
  const full = () =>
    Object.fromEntries(
      ISOLATION_KINDS.map((kind) => [
        kind,
        { attempted: true, refused: 1, received: 0 },
      ]),
    ) as Record<string, any>;
  it("すべての種類で、試行・拒否・着信0が揃った時だけ合格する", () => {
    expect(judgeIsolation(full())).toEqual([]);
  });
  it("Worker内のWebSocketも、必ず確かめる種類に含める", () => {
    expect(ISOLATION_KINDS).toContain("worker-websocket");
  });
  it("起動引数は、確認対象の1か所だけをプロキシの例外にする", () => {
    const args = localOnlyArgs({ origin: "http://127.0.0.1:61234" });
    expect(args).toContain("--proxy-server=http://127.0.0.1:9");
    expect(args).toContain("--proxy-bypass-list=<-loopback>;127.0.0.1:61234");
    expect(args.some((arg) => arg.startsWith("--host-resolver-rules="))).toBe(
      true,
    );
  });
  it.each(["worker", "worker-websocket", "beacon", "share", "clipboard-write"])(
    "%s が未実施・開始失敗・拒否なし・着信ありなら、他が足りていても不合格",
    (kind) => {
      const { [kind]: _missing, ...rest } = full();
      expect(judgeIsolation(rest)).toEqual([`${kind}: 未実施`]);
      for (const broken of [
        { attempted: false, refused: 1, received: 0 },
        { attempted: true, refused: 0, received: 0 },
        { attempted: true, refused: 1, received: 1 },
        { attempted: true, refused: 1 },
      ]) {
        const evidence = full();
        evidence["fetch-get"].refused = 9;
        evidence[kind] = broken;
        expect(judgeIsolation(evidence)).toHaveLength(1);
      }
    },
  );
});

describe("実ブラウザ試験の入口", () => {
  const scripts = [
    "check-first-loop",
    "check-first-victory",
    "check-first-ten-minutes",
    "check-buddy-game",
    "check-buddy-production",
  ].map((name) => [name, readFileSync(`scripts/${name}.mjs`, "utf8")] as const);
  const source = Object.fromEntries(scripts);

  it.each(scripts)("%s は、配信先の検査と通信の監視を通る", (_name, source) => {
    expect(source).toMatch(/(?:devTarget|productionTarget|ownServer)\(/);
    // 名前解決だけでなく、確認対象の外へ出る通信そのものを塞ぐ。
    expect(source).toContain("...localOnlyArgs(target)");
    // 監視はページを開く前に入れる。
    const guards = source.split("await guardPage(page, target)").length - 1;
    const visits = source.split("page.goto(").length - 1;
    expect(guards).toBe(visits);
    expect(source.indexOf("guardPage(page, target)")).toBeLessThan(
      source.indexOf("page.goto("),
    );
    // 応答待ちまで含めた判定で終える。
    expect(source).toContain("await guard.finish()");
    // 失敗時に本文や画面を無条件で残さない。
    expect(source).not.toContain('locator("body").innerText()');
    expect(source).toMatch(/keepFailureScreen\(\)/);
  });
  it("新規の音声案内と旧保存の停止ダイアログを、それぞれ必須にする", () => {
    for (const name of [
      "check-first-victory",
      "check-first-ten-minutes",
      "check-buddy-game",
    ])
      expect(source[name], name).toContain("await expectVoiceGuidedStart(page");
    for (const name of [
      "check-first-ten-minutes",
      "check-buddy-production",
      "check-first-loop",
    ])
      expect(source[name], name).toContain("await expectStoppingGuide(page");
  });
  it("配信版の検査は、ビルドの照合を終えてからブラウザを開き、合成と実勝利の保存を分ける", () => {
    const production = source["check-buddy-production"];
    const launch = production.indexOf("chromium.launch(");
    for (const step of [
      "verifyBuildIdentity()",
      "productionTarget(process.env.ORIGIN",
      "await verifyServedEntry(target)",
      "realVictorySave()",
    ]) {
      expect(production.indexOf(step), step).toBeGreaterThan(-1);
      expect(production.lastIndexOf(step), step).toBeLessThan(launch);
    }
    expect(production).toContain('name: "old-save"');
    expect(production).toContain('name: "real-victory"');
    expect(production).not.toContain("5196)");
    expect(source["check-first-victory"]).toContain(
      "await expectBuddySkillInWorld(page",
    );
    expect(production).toContain("await expectBuddySkillOnScreen(page");
  });
  it("ST3の後の道を、別々の端末で確かめる", () => {
    const loop = source["check-first-loop"];
    for (const path of ["workshopPath", "browsePath", "laterPath", "retryPath"])
      expect(loop).toMatch(new RegExp(`\\["\\w+", ${path}\\]`));
  });
  it("工房直行の道は、入った工房から戻らずに強化し、その武器で次の戦闘に入る", () => {
    const loop = source["check-first-loop"];
    const path = loop.slice(
      loop.indexOf("async function workshopPath("),
      loop.indexOf("async function laterPath("),
    );
    const enter = path.indexOf('"#pt-result-retry"'),
      upgrade = path.indexOf('locator("#workshop-level").click()');
    expect(enter).toBeGreaterThan(-1);
    expect(upgrade).toBeGreaterThan(enter);
    expect(path.slice(enter, upgrade)).not.toContain("data-menu-back");
    expect(path.indexOf("await restart()")).toBeGreaterThan(upgrade);
    expect(path.indexOf("tools.enterBattle()")).toBeGreaterThan(upgrade);
  });
});
