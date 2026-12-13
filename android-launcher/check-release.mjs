import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { unstable_readConfig } from "wrangler";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

// 公開先へは接続しない。実際の署名済み APK とその場でビルドした配信物を使う。
const apk = resolve(process.argv[2] ?? "");
assert.ok(apk.endsWith(".apk"), "署名済み APK のパスが必要です");
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const tools = join(process.env.ANDROID_HOME, "build-tools", "35.0.0");
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 4_000_000 });
const signed = run(
  "java",
  "-jar",
  join(tools, "lib/apksigner.jar"),
  "verify",
  "--print-certs",
  apk,
);
const digests = [
  ...signed.matchAll(
    /^Signer #\d+ certificate SHA-256 digest: ([a-f0-9]{64})\r?$/gim,
  ),
];
assert.equal(digests.length, 1);
assert.match(signed, /^Signer #1 certificate DN: CN=SWARM FRONT\r?$/m);
const digest = digests[0][1].toUpperCase().match(/../g).join(":");
const aapt = (what, ...args) =>
  run(
    join(tools, process.platform === "win32" ? "aapt2.exe" : "aapt2"),
    "dump",
    what,
    apk,
    ...args,
  );
const id = "com.melosalife24.swarmfront.launcher";
const origin = "https://swarm-front.melosalife-24.workers.dev";
const badging = aapt("badging");
assert.equal(badging.match(/package: name='([^']+)'/)[1], id);
assert.match(badging, /^application-label:'SWARM FRONT\.'\r?$/m);
assert.doesNotMatch(badging, /application-debuggable/);
const relation = ["delegate_permission/common.handle_all_urls"];
const manifest = aapt("xmltree", "--file", "AndroidManifest.xml");
assert.match(manifest, /:screenOrientation\([^)]+\)=6\b/); // sensorLandscape
assert.match(manifest, /"com\.android\.chrome"/);
assert.match(manifest, /"asset_statements"/);
assert.doesNotMatch(
  manifest,
  /android\.intent\.(action\.VIEW|category\.BROWSABLE)/,
);
const values = aapt("resources");
assert.equal(values.match(/string\/origin\s+\(\) "(.+)"/)[1], origin);
assert.deepEqual(
  JSON.parse(values.match(/string\/asset_statements\s+\(\) "(.+)"/)[1]),
  [{ relation, target: { namespace: "web", site: origin } }],
);
const assetsPath = "/.well-known/assetlinks.json";
const expected = [
  {
    relation,
    target: {
      namespace: "android_app",
      package_name: id,
      sha256_cert_fingerprints: [digest],
    },
  },
];
const source = readFileSync("public" + assetsPath, "utf8");
assert.deepEqual(JSON.parse(source), expected);
const config = unstable_readConfig({ config: "wrangler.production.jsonc" });
const assets = config.assets;
assert.equal(readFileSync(join(assets.directory, assetsPath), "utf8"), source);
const options = convertV4MiniflareOptions({
  cf: false,
  host: "127.0.0.1",
  port: 0,
  compatibilityDate: config.compatibility_date,
  modules: true,
  script: "export default {fetch() {return new Response(null, {status: 418})}}",
  assets: {
    directory: resolve(assets.directory),
    routerConfig: { has_user_worker: true },
    run_worker_first: assets.run_worker_first,
    assetConfig: { not_found_handling: assets.not_found_handling },
  },
});
options.workers[0].dev.unsafeRegisterWorker = false;
options.logRequests = false;
const server = new Miniflare(options);
try {
  for (const headers of [
    { Accept: "application/json" },
    { "Sec-Fetch-Mode": "navigate" },
  ]) {
    const r = await server.dispatchFetch(origin + assetsPath, {
      redirect: "manual",
      headers,
    });
    assert.equal(r.status, 200);
    assert.equal(r.headers.has("location"), false);
    assert.equal(
      r.headers.get("content-type")?.split(";")[0],
      "application/json",
    );
    assert.equal(await r.text(), source);
  }
  console.log(
    "正式署名・アプリ識別名・配信設定が一致。ローカルで HTTP 200、JSON、転送なし。",
  );
} finally {
  await server.dispose();
}
