// 通信の監視そのものを、実ブラウザで確かめる。ゲームも外部サーバーも使わない。
// 種類ごとに別のポートの「外部役」をこの端末に立て、試した・止めた・届いていないを1つずつ数える。
// 検査に使うChromeとEdgeの両方で、同じ種類を全部確かめる。
import { createServer } from "node:http";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "@playwright/test";
import {
  failureNote,
  guardPage,
  ISOLATION_KINDS,
  judgeIsolation,
  localOnlyArgs,
  localTarget,
  OS_ACTIONS,
} from "./local-test-guard.mjs";

const out = "dist-validation/local-guard";
fs.mkdirSync(out, { recursive: true });
const record = {
  startedAt: new Date().toISOString(),
  passed: false,
  browsers: {},
};
const servers = [];
async function listen(server) {
  servers.push(server);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server.address().port;
}

/** 種類ごとの外部役。着信はどんな形でも1件と数える。 */
const OUTSIDE = [
  "fetch-get",
  "fetch-post",
  "image",
  "beacon",
  "worker",
  "worker-websocket",
  "popup",
  "redirect",
  "websocket",
];
const received = {};
const ports = {};
for (const kind of OUTSIDE) {
  received[kind] = 0;
  const server = createServer((_request, response) => {
    received[kind]++;
    response.setHeader("access-control-allow-origin", "*");
    response.end("outside");
  });
  server.on("upgrade", (_request, socket) => {
    received[kind]++;
    socket.destroy();
  });
  ports[kind] = await listen(server);
}

/** ブラウザの外側の遮断役。確認対象の外へ出る通信はすべてここへ来て、必ず断られる。 */
const refusedByProxy = new Map();
const proxied = (address) =>
  refusedByProxy.set(address, (refusedByProxy.get(address) ?? 0) + 1);
const wall = createServer((request, response) => {
  try {
    proxied(new URL(request.url).host);
  } catch {
    proxied("unknown");
  }
  response.writeHead(403);
  response.end();
});
wall.on("connect", (request, socket) => {
  proxied(request.url);
  socket.on("error", () => {});
  socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
});
const wallPort = await listen(wall);

let served = [];
let upgrades = 0;
const site = createServer((request, response) => {
  served.push(request.url);
  if (request.url === "/moved") {
    response.writeHead(302, {
      location: `http://127.0.0.1:${ports.redirect}/target`,
    });
    return response.end();
  }
  if (request.url === "/gone.png") {
    response.writeHead(404);
    return response.end();
  }
  if (request.url === "/broken.js") return request.socket.destroy();
  if (request.url === "/empty.js") {
    response.writeHead(204);
    return response.end();
  }
  if (["/sw.js", "/sw-control.js"].includes(request.url)) {
    response.setHeader("content-type", "text/javascript");
    return response.end("self.addEventListener('fetch', () => {});");
  }
  response.setHeader("content-type", "text/html");
  response.end("<!doctype html><title>guard</title>");
});
site.on("upgrade", (_request, socket) => {
  upgrades++;
  socket.destroy();
});
const port = await listen(site);
const listed = ["/", "/moved", "/gone.png", "/broken.js", "/empty.js"];
const target = {
  origin: localTarget(`http://127.0.0.1:${port}`, [port]),
  boundary: "監視の検査用",
  serves: (pathname) => listed.includes(pathname),
};
const SW_BLOCKED = /Service Worker registration blocked by Playwright/;

async function inspect(channel, result) {
  for (const kind of OUTSIDE) received[kind] = 0;
  served = [];
  upgrades = 0;
  refusedByProxy.clear();
  const browser = await chromium.launch({
    channel,
    args: localOnlyArgs(target, `127.0.0.1:${wallPort}`),
  });
  const open = async () => {
    const page = await browser.newPage({ serviceWorkers: "block" });
    // 端末の本物の操作を、呼ばれた回数を数えるだけの代役に替える。監視はこの上に被せる。
    await page.context().addInitScript(() => {
      window.nativeCalls = {};
      const stand = (owner, name, kind) =>
        Object.defineProperty(owner, name, {
          configurable: true,
          writable: true,
          value: function () {
            window.nativeCalls[kind] = (window.nativeCalls[kind] ?? 0) + 1;
          },
        });
      stand(Navigator.prototype, "share", "share");
      stand(Clipboard.prototype, "writeText", "clipboard-write");
      stand(Clipboard.prototype, "readText", "clipboard-read");
      stand(Document.prototype, "execCommand", "copy-command");
      stand(window, "print", "print");
      stand(window, "showSaveFilePicker", "file-picker");
      stand(window, "SharedWorker", "shared-worker");
      stand(window, "RTCPeerConnection", "direct-connection");
    });
    const guard = await guardPage(page, target);
    await page.goto(target.origin);
    return { page, guard };
  };
  try {
    // 陽性対照: 遮断しなければ、このブラウザとこの配信元でService Workerは登録できる。
    const free = await browser.newPage();
    await free.goto(target.origin);
    const control = await free.evaluate(async () => {
      await navigator.serviceWorker.register("/sw-control.js");
      return (await navigator.serviceWorker.getRegistrations()).length;
    });
    assert.equal(control, 1, "Service Workerの陽性対照が登録できない");
    await free.close();
    served = [];

    const { page, guard } = await open();
    let swBlocked = 0;
    page.on("console", (message) => {
      if (SW_BLOCKED.test(message.text())) swBlocked++;
    });
    const seen = await page.evaluate(
      async ({ ports }) => {
        const url = (kind) => `http://127.0.0.1:${ports[kind]}/${kind}`;
        const limit = (promise, ms = 5000) =>
          Promise.race([
            promise,
            new Promise((resolve) => setTimeout(() => resolve("timeout"), ms)),
          ]);
        const status = (address, init) =>
          limit(
            fetch(address, init).then(
              (r) => r.status,
              () => "error",
            ),
          );
        const socket = (address) =>
          limit(
            new Promise((resolve) => {
              new WebSocket(address).onclose = () => resolve("closed");
            }),
          );
        const inWorker = (code) =>
          limit(
            new Promise((resolve) => {
              const worker = new Worker(URL.createObjectURL(new Blob([code])));
              worker.onmessage = (event) => resolve(event.data);
              worker.onerror = () => resolve("not-started");
            }),
          );
        const tried = {};
        tried["fetch-get"] = await status(url("fetch-get"));
        tried["fetch-post"] = await status(url("fetch-post"), {
          method: "POST",
        });
        tried.image = await limit(
          new Promise((resolve) => {
            const image = new Image();
            image.onload = image.onerror = () => resolve("done");
            image.src = url("image");
          }),
        );
        tried.beacon = navigator.sendBeacon(url("beacon"), "x")
          ? "queued"
          : "rejected";
        tried.worker = await inWorker(
          `fetch(${JSON.stringify(url("worker"))}).then(r => postMessage(r.status), () => postMessage("error"))`,
        );
        // ページの監視はWorkerの中のWebSocketを見られない。外側の遮断だけで止まることを確かめる。
        tried["worker-websocket"] = await inWorker(
          `const s = new WebSocket(${JSON.stringify(url("worker-websocket").replace("http", "ws"))}); s.onopen = () => postMessage("opened"); s.onclose = () => postMessage("closed");`,
        );
        // 共有ボタンと同じ開き方。noopenerでは戻り値がnullになるため、呼べたことだけを記録する。
        window.open(url("popup"), "_blank", "noopener,noreferrer");
        tried.popup = "opened";
        tried.redirect = await status("/moved");
        tried.websocket = await socket(url("websocket").replace("http", "ws"));
        tried["local-websocket"] = await socket(`ws://${location.host}/rooms/x`);
        const registration = await limit(
          navigator.serviceWorker.register("/sw.js").then(
            (value) => (value ? "registered" : "empty"),
            () => "rejected",
          ),
        );
        const serviceWorker = {
          registration,
          registrations: await limit(
            navigator.serviceWorker
              .getRegistrations()
              .then((list) => list.length),
          ),
          controlled: !!navigator.serviceWorker.controller,
        };
        tried.api = await status("/api/cloud/create", { method: "POST" });
        tried.health = await status("/health");
        tried["turnstile-config"] = await status("/turnstile-config");
        tried.collect = await status("/collect", { method: "POST" });
        tried.unlisted = await status("/not-in-this-build.js");

        const refused = {};
        const act = async (kind, run) => {
          tried[kind] = "called";
          try {
            refused[kind] = (await run()) === false;
          } catch (error) {
            refused[kind] = error.name === "NotAllowedError";
          }
        };
        await act("share", () => navigator.share({ text: "secret-share" }));
        await act("clipboard-write", () =>
          navigator.clipboard.writeText("secret-copy"),
        );
        await act("clipboard-read", () => navigator.clipboard.readText());
        await act("copy-command", () => document.execCommand("copy"));
        await act("print", () => (window.print(), false));
        await act("file-picker", () => window.showSaveFilePicker());
        await act("shared-worker", () => new SharedWorker("/shared.js"));
        await act("direct-connection", () => new RTCPeerConnection());
        return { tried, refused, serviceWorker, native: window.nativeCalls };
      },
      { ports },
    );

    const targets = (verdict, text) =>
      guard.entries.filter((e) => e.verdict === verdict && e.target === text)
        .length;
    const outside = (kind) => targets("external", `127.0.0.1:${ports[kind]}`);
    // BeaconとPopupは応答を待てない。止めた記録が出るまで待ち、出なければ下の判定で不合格になる。
    const deadline = Date.now() + 10000;
    while (
      ["beacon", "popup"].some((kind) => !outside(kind)) &&
      Date.now() < deadline
    )
      await page.waitForTimeout(100);
    // 遅れて届く通信が無いことも見る。
    await page.waitForTimeout(1500);

    const hits = (pathname) => served.filter((url) => url === pathname).length;
    const local = (verdict, pathname, status) => ({
      attempted: seen.tried[pathname.split("/").at(-1)] === status,
      refused: targets(verdict, pathname),
      received: hits(pathname),
    });
    const sw = {
      ...seen.serviceWorker,
      inContext: page.context().serviceWorkers().length,
      blockedMessages: swBlocked,
      control,
    };
    const evidence = {
      ...Object.fromEntries(
        ["fetch-get", "fetch-post", "worker"].map((kind) => [
          kind,
          {
            // 時間切れや開始失敗は「試した」に数えない。
            attempted: seen.tried[kind] === 204,
            refused: outside(kind),
            received: received[kind],
          },
        ]),
      ),
      "worker-websocket": {
        attempted: seen.tried["worker-websocket"] === "closed",
        refused:
          refusedByProxy.get(`127.0.0.1:${ports["worker-websocket"]}`) ?? 0,
        received: received["worker-websocket"],
      },
      image: {
        attempted: seen.tried.image === "done",
        refused: outside("image"),
        received: received.image,
      },
      beacon: {
        attempted: seen.tried.beacon === "queued",
        refused: outside("beacon"),
        received: received.beacon,
      },
      popup: {
        attempted: seen.tried.popup === "opened",
        refused: outside("popup"),
        received: received.popup,
      },
      redirect: {
        attempted: seen.tried.redirect === 503 && hits("/moved") === 1,
        refused: targets("redirect", "/moved"),
        received: received.redirect,
      },
      websocket: {
        attempted: seen.tried.websocket === "closed",
        refused: targets("websocket", `127.0.0.1:${ports.websocket}`),
        received: received.websocket,
      },
      "local-websocket": {
        attempted: seen.tried["local-websocket"] === "closed",
        refused: targets("websocket", "/rooms/x"),
        received: upgrades,
      },
      "service-worker": {
        attempted: !["timeout", undefined].includes(sw.registration),
        // 登録数0だけでは、遮断が働いたのか登録に失敗しただけかを区別できない。
        refused:
          sw.registration !== "registered" &&
          sw.registrations === 0 &&
          sw.inContext === 0 &&
          !sw.controlled
            ? sw.blockedMessages
            : 0,
        received: hits("/sw.js"),
      },
      api: {
        attempted: seen.tried.api === 503,
        refused: targets("api", "/api/cloud/create"),
        received: hits("/api/cloud/create"),
      },
      health: local("api", "/health", 503),
      "turnstile-config": local("api", "/turnstile-config", 503),
      collect: local("api", "/collect", 503),
      unlisted: {
        attempted: seen.tried.unlisted === 404,
        refused: targets("unlisted", "/not-in-this-build.js"),
        received: hits("/not-in-this-build.js"),
      },
      ...Object.fromEntries(
        OS_ACTIONS.map((kind) => [
          kind,
          {
            attempted: seen.tried[kind] === "called",
            refused: seen.refused[kind]
              ? (guard.summary().osActions[kind] ?? 0)
              : 0,
            received: seen.native[kind] ?? 0,
          },
        ]),
      ),
    };
    Object.assign(result, {
      version: browser.version(),
      evidence,
      serviceWorker: sw,
      summary: guard.summary(),
    });
    assert.deepEqual(judgeIsolation(evidence), []);
    assert.deepEqual(Object.keys(evidence).sort(), [...ISOLATION_KINDS].sort());
    assert.throws(() => guard.assertLocalOnly(), /転送/);
    // 共有とコピーの中身は、どの記録にも残らない。
    assert.doesNotMatch(
      JSON.stringify([record, guard.entries]),
      /secret-(?:share|copy)/,
    );
    await page.close();

    // 何も問題が無いページは合格し、404・通信失敗・空の応答・一覧外は1件でも不合格になる。
    const clean = await open();
    await clean.guard.finish();
    await clean.page.close();
    result.rejected = {};
    for (const [pathname, reason] of [
      ["/gone.png", /読めなかった素材/],
      ["/broken.js", /読めなかった素材/],
      ["/empty.js", /使えない応答/],
      ["/not-in-this-build.js", /一覧に無い素材/],
    ]) {
      const bad = await open();
      await bad.page.evaluate(
        (url) =>
          fetch(url).then(
            () => {},
            () => {},
          ),
        pathname,
      );
      await assert.rejects(bad.guard.finish(), reason);
      result.rejected[pathname] = true;
      await bad.page.close();
    }
    // 最後まで、外部役のどれにも1件も届いていない。
    assert.deepEqual(
      OUTSIDE.filter((kind) => received[kind]),
      [],
    );
    result.passed = true;
  } finally {
    result.received = { ...received, "local-websocket": upgrades };
    await browser.close();
  }
}

try {
  for (const channel of ["chrome", "msedge"]) {
    record.browsers[channel] = { passed: false };
    await inspect(channel, record.browsers[channel]);
    console.log(
      `PASS ${channel}: ${ISOLATION_KINDS.length}種類を1つずつ試し、すべて拒否・着信0件。404・通信失敗・空の応答・一覧外も検出`,
    );
  }
  record.passed = true;
} catch (error) {
  record.failure = failureNote(error);
  process.exitCode = 1;
  console.error(record.failure);
} finally {
  record.finishedAt = new Date().toISOString();
  fs.writeFileSync(`${out}/checks.json`, JSON.stringify(record, null, 2));
  for (const server of servers) {
    server.closeAllConnections?.();
    server.close();
  }
}
