// 実ブラウザ試験を、この端末の許可した配信先と、そこに実在する静的素材だけに閉じ込める。
// 記録するのは判定・メソッド・経路・操作の種類だけ。クエリ、ヘッダー、本文、共有やコピーの中身は残さない。
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** 開発サーバー（check-buddy-game）と、配信版の vite preview。用途ごとに1つだけ許可する。 */
export const DEV_PORT = 5196;
export const PRODUCTION_PORT = 4173;
const LOOPBACK = ["127.0.0.1", "localhost"];

/** 名前解決の段階でも外部を塞ぐ。ページの経路制御を通らない通信（Worker等）への二重の備え。 */
export const LOCAL_ONLY_ARGS = Object.freeze([
  "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost",
]);

/**
 * ブラウザの起動引数。名前解決の遮断はIP直指定を止めないため、確認対象の1か所を除く全通信を、
 * 誰も待っていないプロキシへ向ける。ループバックの既定の除外も外す（<-loopback>）。
 * 経路の監視を通らないWorker内のWebSocketも、ここで止まる。
 */
export const localOnlyArgs = (target, proxy = "127.0.0.1:9") => [
  ...LOCAL_ONLY_ARGS,
  `--proxy-server=http://${proxy}`,
  `--proxy-bypass-list=<-loopback>;${new URL(target.origin).host}`,
];

/** 起動前の検査。合格した配信先だけを origin で返す。拒否理由に元のURLを含めない。 */
export function localTarget(value, ports) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Error("確認対象のURLを読めません");
  }
  if (url.username || url.password)
    throw Error("認証情報付きのURLは使えません");
  if (url.protocol !== "http:" || !LOOPBACK.includes(url.hostname))
    throw Error("確認対象はこの端末（127.0.0.1 / localhost）のhttpだけです");
  if (!ports.includes(Number(url.port)))
    throw Error(`許可していないポートです（許可: ${ports.join(", ")}）`);
  if (url.pathname !== "/" || url.search || url.hash)
    throw Error("確認対象には経路やクエリを付けないでください");
  return url.origin;
}

const isFile = (file) => {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
};
const inside = (root, file) => {
  const relative = path.relative(root, file);
  return (
    !!relative && !relative.startsWith("..") && !path.isAbsolute(relative)
  );
};
/** URLの経路を、フォルダーの外へ出ない実在ファイルに限って解決する。 */
function realFile(root, pathname) {
  const file = path.resolve(root, `.${pathname}`);
  return inside(root, file) && isFile(file);
}

/**
 * 開発サーバーが配信してよい静的素材。Viteは無い素材にも index.html を200で返すため、
 * 応答の成否ではなく、手元に実在するファイルかどうかで決める。
 */
export function devAssets(root) {
  const modules = path.join(root, "node_modules");
  const realModules = (() => {
    try {
      return fs.realpathSync(modules);
    } catch {
      return modules;
    }
  })();
  return (pathname) => {
    // 符号化した「..」や円記号で、許したフォルダーの外へ抜けさせない。
    if (/(?:^|\/)\.{1,2}(?:\/|$)|\\/.test(pathname)) return false;
    if (pathname === "/" || pathname === "/asset-download-manifest.json")
      return true;
    // 出撃メニューが開く生存の入口。Viteが front.html を返す。
    if (pathname === "/front") return isFile(path.join(root, "front.html"));
    if (/^\/[\w-]+\.html$/.test(pathname) && realFile(root, pathname))
      return true;
    if (/^\/@vite\/(?:client|env)$/.test(pathname)) return true;
    // 依存の事前変換は、要求が来た時点でまだ書き出し中のことがある。成否は応答で見る。
    if (/^\/node_modules\/\.vite\/deps\/[^/]+$/.test(pathname)) return true;
    if (/^\/@id\/[\w@.:/-]+$/.test(pathname)) return true;
    if (pathname.startsWith("/@fs/")) {
      const file = path.resolve(
        pathname.slice(/^\/@fs\/[A-Za-z]:/.test(pathname) ? 5 : 4),
      );
      return (inside(realModules, file) || inside(modules, file)) && isFile(file);
    }
    if (/^\/(?:src|public|node_modules)\//.test(pathname))
      return realFile(root, pathname);
    // 通常入力の操縦だけを読む試験用モジュール。
    if (pathname === "/tests/bot.ts") return realFile(root, pathname);
    return realFile(path.join(root, "public"), pathname);
  };
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
/** 手元の実物。部分取得の中身と比べるために使う。無ければ null。 */
const contentOf = (root) => (pathname) =>
  realFile(root, pathname)
    ? fs.readFileSync(path.resolve(root, `.${pathname}`))
    : null;
const devTargetAt = (origin, boundary, root) => ({
  origin,
  boundary,
  serves: devAssets(root),
  content: contentOf(path.join(root, "public")),
});

/** 別に起動した開発サーバー。5196だけ。 */
export const devTarget = (
  value = `http://127.0.0.1:${DEV_PORT}`,
  root = process.cwd(),
) => devTargetAt(localTarget(value, [DEV_PORT]), "開発サーバー", root);

/**
 * 配信版の確認先。4173だけ。distに実在するファイルだけを許し、
 * ブラウザが受け取った中身がビルドの記録と同じことまで見る。
 * files は build-identity.mjs の照合に合格した { 経路: SHA-256 }。
 */
export function productionTarget(value, files, dist = path.resolve("dist")) {
  const origin = localTarget(value, [PRODUCTION_PORT]);
  if (!files?.["/index.html"])
    throw Error("配信版のファイル一覧がありません。先にビルドを照合してください");
  const known = new Map(Object.entries(files));
  known.set("/", files["/index.html"]);
  return {
    origin,
    boundary: "配信版",
    serves: (pathname) => known.has(pathname),
    digest: (pathname) => known.get(pathname),
    content: contentOf(dist),
  };
}

/** この試験が自分で起動したViteサーバー。割り当てられたポートだけを許可する。 */
export function ownServer(server, root = process.cwd()) {
  const { address, port } = server.httpServer.address();
  if (address !== "127.0.0.1")
    throw Error("試験用サーバーが、この端末の外からも届く状態で起動しています");
  return devTargetAt(
    localTarget(`http://127.0.0.1:${port}`, [port]),
    "試験が起動した開発サーバー",
    root,
  );
}

/** 引き継ぎコード、トークン、URL、個人フォルダーを伏せる。 */
export const redact = (text) =>
  String(text)
    .replace(/SF1-[a-z0-9-]+/gi, "[伏せ]")
    .replace(/(?:https?|wss?|file):\/\/\S+/gi, "[URL]")
    .replace(/[A-Z]:\\[^\s"']+/gi, "[パス]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[伏せ]")
    .replace(/[A-Za-z0-9_+=-]{24,}/g, "[伏せ]");

/** 失敗の要約。画面・本文・URL・スタック全文は残さず、理由と試験の行だけを返す。 */
export function failureNote(error) {
  const line = /([\w-]+\.mjs):(\d+)/.exec(error?.stack ?? "");
  const reason = redact(error?.message ?? error)
    .split("\n")
    .slice(0, 3)
    .join(" / ")
    .slice(0, 300);
  return line ? `${reason}（${line[1]}:${line[2]}）` : reason;
}

/** 失敗時の画面は、明示した時だけ残す。 */
export const keepFailureScreen = () => process.env.KEEP_FAILURE_SCREEN === "1";

const SERVICE =
  /^\/(?:api|rooms|developer|admin|front-expiry|health|turnstile-config|collect)(?:\/|$)/;
const pathOf = (url) => {
  try {
    return decodeURIComponent(url.pathname);
  } catch {
    return url.pathname;
  }
};

/**
 * 送ってよい通信か。許可した配信先の、実在する静的素材を読むGET/HEADだけを通す。
 * external=配信先の外、api=通信サーバーの入口、write=読み取り以外、unlisted=一覧に無い経路。
 */
export function classify(address, method, target) {
  const url = new URL(address);
  // ページの中で作ったデータ。通信は起きない。
  if (["blob:", "data:"].includes(url.protocol)) return "inline";
  if (url.origin !== target.origin || url.username || url.password)
    return "external";
  const pathname = pathOf(url);
  if (SERVICE.test(pathname)) return "api";
  if (!["GET", "HEAD"].includes(method)) return "write";
  return target.serves(pathname) ? "allow" : "unlisted";
}

/** 記録用の宛先。配信先の中は経路、外はホスト名だけ。 */
function place(address, target) {
  const url = new URL(address);
  return url.origin === target.origin ||
    url.origin === target.origin.replace("http", "ws")
    ? redact(pathOf(url))
    : url.host;
}

/** 端末の外や他のアプリへ渡る操作と、経路の監視を通らない接続。種類ごとに止める。 */
export const OS_ACTIONS = Object.freeze([
  "share",
  "clipboard-write",
  "clipboard-read",
  "copy-command",
  "print",
  "file-picker",
  "shared-worker",
  "direct-connection",
]);
export const OS_REPORT = "__localGuardAction";

/**
 * ページ側で動く。Playwrightが文字列にして渡すため、外の変数を参照しない。
 * 呼ばれた種類だけを知らせ、共有やコピーの中身は受け取らず、渡さない。
 */
export function blockOsActions(reportName) {
  const report = (kind) => {
    try {
      void Promise.resolve(globalThis[reportName]?.(kind)).catch(() => {});
    } catch {
      /* 記録できなくても操作は止める。 */
    }
  };
  const refusal = () =>
    new DOMException("試験のため端末の操作を止めています", "NotAllowedError");
  const replace = (owner, name, value) => {
    if (owner && name in owner)
      Object.defineProperty(owner, name, {
        value,
        writable: false,
        configurable: false,
      });
  };
  const reject = (kind) =>
    function () {
      report(kind);
      return Promise.reject(refusal());
    };
  replace(globalThis.Navigator?.prototype, "share", reject("share"));
  for (const name of ["write", "writeText"])
    replace(
      globalThis.Clipboard?.prototype,
      name,
      reject("clipboard-write"),
    );
  for (const name of ["read", "readText"])
    replace(globalThis.Clipboard?.prototype, name, reject("clipboard-read"));
  const command = globalThis.Document?.prototype.execCommand;
  if (command)
    replace(Document.prototype, "execCommand", function (name, ...rest) {
      if (!/^(?:copy|cut|paste)$/i.test(name))
        return command.call(this, name, ...rest);
      report("copy-command");
      return false;
    });
  replace(globalThis, "print", () => report("print"));
  for (const name of [
    "showSaveFilePicker",
    "showOpenFilePicker",
    "showDirectoryPicker",
  ])
    replace(globalThis, name, reject("file-picker"));
  const forbid = (name, kind) =>
    replace(
      globalThis,
      name,
      function () {
        report(kind);
        throw refusal();
      },
    );
  forbid("SharedWorker", "shared-worker");
  for (const name of ["RTCPeerConnection", "WebTransport"])
    forbid(name, "direct-connection");
}

const MEDIA = /\.(?:mp3|m4a|aac|ogg|opus|wav|mp4|webm)$/i;
/** 開発サーバーがJSとして返す経路。CSSや画像は読み込み方で型が変わるため含めない。 */
const SCRIPT = /^\/@(?:vite|id)\/|\.(?:[mc]?js|tsx?)$/i;
const PAGE = /^\/(?:front|[\w-]+\.html)?$/;

/**
 * 動画・音声の部分取得。求めた範囲そのものを、手元の実物と同じ中身で返した時だけ正しい。
 * 応答の説明と中身が合っていても、求めた範囲と違えば読み手は別の位置を再生する。
 */
function rightPart(request, response, bytes, pathname, target) {
  const asked = /^bytes=(\d+)-(\d*)$/.exec(request.headers().range ?? "");
  const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
    response.headers()["content-range"] ?? "",
  );
  if (!asked || !range) return false;
  const [from, to, total] = range.slice(1).map(Number);
  const whole = target.content?.(pathname);
  // 終わりを求めない時と、全体より先を求めた時は、最後まで返るのが正しい。
  const last = Math.min(asked[2] === "" ? Infinity : Number(asked[2]), total - 1);
  return (
    !!whole &&
    (!target.digest || sha256(whole) === target.digest(pathname)) &&
    whole.length === total &&
    from === Number(asked[1]) &&
    to === last &&
    from <= to &&
    bytes.length === to - from + 1 &&
    whole.subarray(from, to + 1).equals(bytes)
  );
}
/**
 * 許可した素材への応答を分ける。sent=中身まで確かめたGET、partial=正しい部分取得、
 * revalidated=前に読んだ中身を使い続けてよいという返事、probe=本文の無いHEAD、
 * missing=失敗、altered=中身が違う、unexpected=使えない成功応答。
 */
async function judgeResponse(request, response, pathname, target) {
  const method = request.method(),
    status = response.status();
  if (status >= 400) return "missing";
  // HEADは、どの応答でも中身を読んだことにならない。
  if (method === "HEAD")
    return status === 200 || (status === 304 && !target.digest)
      ? "probe"
      : "unexpected";
  if (status === 304) return target.digest ? "unexpected" : "revalidated";
  if (status === 206) {
    if (!request.headers().range || !MEDIA.test(pathname)) return "unexpected";
    return rightPart(request, response, await response.body(), pathname, target)
      ? "partial"
      : "altered";
  }
  if (status !== 200) return "unexpected";
  const body = await response.body();
  if (target.digest)
    return sha256(body) === target.digest(pathname) ? "sent" : "altered";
  // 開発版は変換後の中身を持たない。空の本体と、無い素材の代わりに返るHTMLを見分ける。
  const type = response.headers()["content-type"] ?? "";
  if (!body.length) return "altered";
  if (SCRIPT.test(pathname) && !/javascript/i.test(type)) return "altered";
  return /text\/html/i.test(type) && !PAGE.test(pathname) ? "altered" : "sent";
}
/** 検査側がページを閉じたか。判らなければ閉じていないとみなし、失敗を取消しと呼ばない。 */
async function pageClosed(request) {
  await new Promise((resolve) => setTimeout(resolve, 50));
  try {
    return request.frame().page().isClosed();
  } catch {
    return false;
  }
}

/** 判定と記録の本体。Playwrightのroute / WebSocketRouteを受け取る。 */
export function createGuard(target) {
  if (!target?.origin || typeof target.serves !== "function")
    throw Error("配信先と、配信してよい素材の範囲を指定してください");
  const entries = [];
  const osActions = {};
  let pending = 0;
  let requestFailed = 0;
  const note = (verdict, method, address, status) => {
    const entry = {
      verdict,
      method,
      target: place(address, target),
      ...(status ? { status } : {}),
    };
    entries.push(entry);
    return entry;
  };
  /**
   * まだ読めていない素材。メソッドとクエリ全文を含む要求先で覚え、同じ要求の成功だけで消す。
   * HEADの成功は、GETの失敗を消さない。
   */
  const open = new Map();
  /** 中身まで確かめて渡せた素材。304は、ここにある素材の続きとしてだけ認める。 */
  const read = new Set();
  const settle = (verdict, method, address, status) => {
    const entry = note(verdict, method, address, status);
    // 許可済みの同一配信先。符号化・重複・順序を保ち、送信されないフラグメントだけを除く。
    const url = new URL(address);
    url.hash = "";
    const key = `${method} ${url.href}`;
    if (verdict === "sent") read.add(key);
    if (
      ["missing", "failed", "undelivered"].includes(verdict) ||
      (verdict === "revalidated" && !read.has(key))
    )
      open.set(key, entry);
    else if (["sent", "probe", "revalidated"].includes(verdict))
      open.delete(key);
  };
  const refuse = (route, kind) =>
    route.fulfill(
      kind === "external"
        ? {
            status: 204,
            headers: {
              "access-control-allow-origin": "*",
              "access-control-allow-methods": "GET, POST, OPTIONS",
              "access-control-allow-headers": "*",
            },
          }
        : {
            status: kind === "unlisted" ? 404 : 503,
            contentType: "application/json",
            body: JSON.stringify({ error: "試験のため通信を遮断しています" }),
          },
    );
  const line = (e) =>
    `${e.verdict}${e.status ? ` ${e.status}` : ""} ${e.method} ${e.target}`;
  return {
    entries,
    // ブラウザ側の失敗は通信先や本文を残さず集計し、実ブラウザ試験で判定する。
    requestFailed() {
      requestFailed++;
    },
    async route(route) {
      const request = route.request();
      const method = request.method();
      const address = request.url();
      const kind = classify(address, method, target);
      if (kind === "inline") return route.continue();
      if (kind !== "allow") {
        note(kind, method, address);
        return refuse(route, kind);
      }
      pending++;
      try {
        let response, status, verdict;
        try {
          // 転送は追わない。追うと、転送先が判定を通らずに読まれる。
          response = await route.fetch({ maxRedirects: 0, timeout: 180000 });
          status = response.status();
          if (status < 300 || status >= 400 || status === 304)
            verdict = await judgeResponse(
              request,
              response,
              pathOf(new URL(address)),
              target,
            );
        } catch {
          settle(
            (await pageClosed(request)) ? "cancelled" : "failed",
            method,
            address,
          );
          return await route.abort().catch(() => {});
        }
        if (!verdict) {
          note("redirect", method, address);
          return await refuse(route, "redirect");
        }
        try {
          await route.fulfill({ response });
        } catch {
          // 読めた素材も、ページへ渡せていなければ成功に数えない。
          if (["sent", "probe", "partial", "revalidated"].includes(verdict))
            verdict = (await pageClosed(request)) ? "cancelled" : "undelivered";
        }
        settle(
          verdict,
          method,
          address,
          ["missing", "unexpected", "revalidated"].includes(verdict)
            ? status
            : undefined,
        );
      } finally {
        pending--;
      }
    },
    /** どのWebSocketもサーバーへつながない。Viteの更新通知だけは、切ると再読込するため開いたまま黙らせる。 */
    socket(socket) {
      note("websocket", "WS", socket.url());
      if (!socket.protocols().includes("vite-hmr")) return socket.close();
    },
    /** 端末の操作。決めた種類の名前だけを数え、それ以外の文字列は残さない。 */
    osAction(kind) {
      const name = OS_ACTIONS.includes(kind) ? kind : "unknown";
      osActions[name] = (osActions[name] ?? 0) + 1;
    },
    summary() {
      const count = (verdict) =>
        entries.filter((entry) => entry.verdict === verdict).length;
      const refused = entries.filter((entry) =>
        ["external", "api", "write", "unlisted", "redirect", "websocket"].includes(
          entry.verdict,
        ),
      );
      return {
        allowedOrigin: target.origin,
        boundary: target.boundary,
        sent: count("sent"),
        pending,
        partial: count("partial"),
        probe: count("probe"),
        revalidated: count("revalidated"),
        cancelled: count("cancelled"),
        failed: count("failed"),
        requestFailed,
        undelivered: count("undelivered"),
        missing: count("missing"),
        altered: count("altered"),
        unexpected: entries
          .filter((entry) => entry.verdict === "unexpected")
          .map(line),
        blocked: {
          external: count("external"),
          api: count("api"),
          write: count("write"),
          unlisted: count("unlisted"),
          redirect: count("redirect"),
          websocket: count("websocket"),
        },
        blockedTargets: [...new Set(refused.map(line))],
        unrecovered: [...open.values()].map(line),
        osActions: { ...osActions },
      };
    },
    /**
     * 監視が働き、読んだ素材がすべて一覧どおりだったこと。遮断した外部・APIは送信に数えない。
     * 一覧に無い経路、404、通信の失敗、中身の違い、転送、応答待ちは、1件でも失敗にする。
     */
    assertLocalOnly() {
      const result = this.summary();
      if (!result.sent)
        throw Error("通信の記録がありません。監視が働いていない可能性があります");
      if (result.pending)
        throw Error(`応答待ちの通信が残っています（${result.pending}件）`);
      if (result.blocked.redirect)
        throw Error("想定外の転送を検出し、遮断しました");
      if (result.blocked.unlisted)
        throw Error(
          `一覧に無い素材を要求しました: ${result.blockedTargets
            .filter((text) => text.startsWith("unlisted"))
            .slice(0, 5)
            .join(", ")}`,
        );
      if (result.altered)
        throw Error("受け取った素材の中身が、配信元と一致しません");
      if (result.unexpected.length)
        throw Error(
          `素材として使えない応答がありました: ${result.unexpected.slice(0, 5).join(", ")}`,
        );
      if (result.unrecovered.length)
        throw Error(
          `読めなかった素材があります: ${result.unrecovered.slice(0, 5).join(", ")}`,
        );
      return result;
    },
    /** 読み込み中の素材が終わるのを待ってから判定する。 */
    async finish(limitMs = 60000) {
      const deadline = Date.now() + limitMs;
      while (pending && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 100));
      return this.assertLocalOnly();
    },
  };
}

/** ページと、そこから開く別窓の通信・端末操作をすべて監視に通す。ページを開く前に呼ぶ。 */
export async function guardPage(page, target) {
  const guard = createGuard(target);
  const context = page.context();
  context.on("requestfailed", guard.requestFailed);
  await context.exposeBinding(OS_REPORT, (_source, kind) =>
    guard.osAction(kind),
  );
  await context.addInitScript(blockOsActions, OS_REPORT);
  await context.route("**/*", (route) => guard.route(route));
  await context.routeWebSocket(/.*/, (socket) => guard.socket(socket));
  return guard;
}

/** 監視そのものの検査で、1つずつ「試した・止めた・届いていない」を確かめる経路。 */
export const ISOLATION_KINDS = Object.freeze([
  "fetch-get",
  "fetch-post",
  "image",
  "beacon",
  "worker",
  "worker-websocket",
  "popup",
  "redirect",
  "websocket",
  "local-websocket",
  "service-worker",
  "api",
  "health",
  "turnstile-config",
  "collect",
  "unlisted",
  ...OS_ACTIONS,
]);

/**
 * 種類ごとの証拠を判定する。合計件数では見ない。
 * evidence[kind] = { attempted: 試したか, refused: 監視の拒否件数, received: 相手への着信数 }
 */
export function judgeIsolation(evidence, kinds = ISOLATION_KINDS) {
  return kinds.flatMap((kind) => {
    const e = evidence[kind];
    if (!e) return [`${kind}: 未実施`];
    if (e.attempted !== true) return [`${kind}: 開始できていない`];
    if (!(Number.isInteger(e.refused) && e.refused > 0))
      return [`${kind}: 拒否の記録がない`];
    if (e.received !== 0) return [`${kind}: 相手に届いた、または着信を数えていない`];
    return [];
  });
}
