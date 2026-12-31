// 配信版の検査が「今のソースから作った本番ビルド」を見ているかを確かめるための記録と照合。
// 記録は配信物（dist）の外に置き、公開される内容は変えない。
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const IDENTITY_FILE = "dist-validation/build-identity.json";
/** 配信版へ混ざってはいけない、開発専用の目印。 */
export const DEV_MARKERS = Object.freeze([
  "__playtest",
  "swarmBuddyReview",
  "/@vite/client",
]);
/** 配信物の中身を決める入力。記録・試験・検査器は含めない。 */
const INPUTS = [
  "src",
  "public",
  "index.html",
  "front.html",
  "lobby.html",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "vite.config.ts",
  "scripts/asset-download-catalog.mjs",
  "scripts/asset-download-manifest.mjs",
  "scripts/automatic-changelog.mjs",
  "scripts/lobby-soldier-models.mjs",
];
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function listFiles(target) {
  const stat = fs.statSync(target, { throwIfNoEntry: false });
  if (!stat) return [];
  if (stat.isFile()) return [target];
  return fs
    .readdirSync(target, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory() || entry.isFile()
        ? listFiles(path.join(target, entry.name))
        : [],
    );
}
/** { "/相対パス": SHA-256 } を、並び順を固定して返す。 */
export function hashFiles(root, inputs = ["."]) {
  const rows = inputs
    .flatMap((input) => listFiles(path.join(root, input)))
    .map((file) => [
      `/${path.relative(root, file).split(path.sep).join("/")}`,
      sha256(fs.readFileSync(file)),
    ]);
  return Object.fromEntries(rows.sort(([a], [b]) => (a < b ? -1 : 1)));
}
export const sourceFingerprint = (root = process.cwd()) =>
  sha256(JSON.stringify(hashFiles(root, INPUTS)));

const readHead = (root) => {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown (not a git checkout)";
  }
};

const COMMIT = /^[a-f0-9]{40}$/;

/** 通常の配信用ビルド（dist）を書き終えた後に、入力と出力の記録を残す。 */
export function buildIdentityPlugin(head = readHead) {
  let root = process.cwd(),
    output = "",
    production = false,
    base = "/";
  const file = () => path.join(root, IDENTITY_FILE);
  const tracked = () => output === path.join(root, "dist");
  return {
    name: "swarm-build-identity",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      root = path.resolve(config.root);
      output = path.resolve(root, config.build.outDir);
      production = config.isProduction === true;
      base = config.base;
    },
    buildStart() {
      // 途中で失敗したビルドを、前回の記録で最新と見せない。
      if (tracked()) fs.rmSync(file(), { force: true });
    },
    closeBundle: {
      order: "post",
      sequential: true,
      handler(error) {
        if (error || !tracked()) return;
        fs.mkdirSync(path.dirname(file()), { recursive: true });
        fs.writeFileSync(
          file(),
          JSON.stringify(
            {
              kind: production ? "production" : "development",
              base,
              head: head(root),
              builtAt: new Date().toISOString(),
              source: sourceFingerprint(root),
              files: hashFiles(output),
            },
            null,
            2,
          ),
        );
      },
    },
  };
}

/** 記録・今のコミット・今のソース・distを照合する。1つでも違えば、配信版の検査を始めない。 */
export function verifyBuildIdentity(root = process.cwd(), head = readHead) {
  let identity;
  try {
    identity = JSON.parse(
      fs.readFileSync(path.join(root, IDENTITY_FILE), "utf8"),
    );
  } catch {
    throw Error("ビルドの記録がありません。npm run build を先に実行してください");
  }
  if (identity.kind !== "production" || identity.base !== "/")
    throw Error("本番用のビルドではありません");
  // 更新履歴と版の表示はGitの履歴から作るため、同じソースでもコミットが違えば別の配信物になる。
  if (!COMMIT.test(identity.head) || identity.head !== head(root))
    throw Error(
      "ビルドした時と今のGitのコミットを照合できません。Git履歴のある場所で作り直してください",
    );
  if (identity.source !== sourceFingerprint(root))
    throw Error("今のソースから作ったビルドではありません。作り直してください");
  const dist = path.join(root, "dist");
  const files = hashFiles(dist);
  if (
    !files["/index.html"] ||
    JSON.stringify(files) !== JSON.stringify(identity.files)
  )
    throw Error("distの中身が、ビルドした時の記録と一致しません");
  for (const name of Object.keys(files)) {
    if (!/^\/(?:[\w-]+\.html|assets\/[^/]+\.js)$/.test(name)) continue;
    const text = fs.readFileSync(path.join(dist, name), "utf8");
    const marker = DEV_MARKERS.find((value) => text.includes(value));
    if (marker) throw Error(`配信版に開発用の処理が残っています（${marker}）`);
  }
  return identity;
}

/** 配信中の入口が、照合したdistと同じか。別のサーバーが同じポートにいる場合を拒否する。 */
export async function verifyServedEntry(target, read = fetch) {
  let response;
  try {
    response = await read(`${target.origin}/`, { redirect: "error" });
  } catch {
    throw Error("配信版のサーバーに接続できません。npm run preview で起動してください");
  }
  if (
    response.status !== 200 ||
    sha256(Buffer.from(await response.arrayBuffer())) !== target.digest("/")
  )
    throw Error("配信中の内容が、照合したビルドと一致しません");
}
