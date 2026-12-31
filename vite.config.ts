import { execFileSync } from "node:child_process";
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { generateChangelog } from "./scripts/automatic-changelog.mjs";
import { assetDownloadManifestPlugin } from "./scripts/asset-download-manifest.mjs";
import { buildIdentityPlugin } from "./scripts/build-identity.mjs";
import { prepareLobbySoldier } from "./scripts/lobby-soldier-models.mjs";

// 公開ディレクトリには配信用の可逆圧縮データだけを生成する。
prepareLobbySoldier(fileURLToPath(new URL(".", import.meta.url)));

export default defineConfig({
  plugins: [assetDownloadManifestPlugin(), buildIdentityPlugin()],
  define: {
    __SWARM_BUILD__: JSON.stringify(
      execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    ),
    __AUTO_CHANGELOG__: JSON.stringify(
      generateChangelog(fileURLToPath(new URL(".", import.meta.url))),
    ),
  },
  server: {
    host: "127.0.0.1",
    port: 5186,
    strictPort: true,
    // 画面の実行に使わない記録・制作元まで監視すると、起動時の最初の応答が大きく遅れる。
    watch: {
      ignored: [
        "docs",
        "evidence",
        "design",
        "assets",
        "assets-src",
        "dist-validation",
      ].map(
        (dir) =>
          fileURLToPath(new URL(`./${dir}/`, import.meta.url)).replaceAll(
            "\\",
            "/",
          ) + "**",
      ),
    },
    fs: { deny: ["**/.dev.vars*", "**/.env*", "**/*.{crt,pem}", "**/.git/**"] },
  },
  build: {
    target: ["es2022", "safari16.3"],
    cssTarget: "es2022",
    rollupOptions: {
      input: {
        lobby: fileURLToPath(new URL("./lobby.html", import.meta.url)),
        legacy: fileURLToPath(new URL("./index.html", import.meta.url)),
        front: fileURLToPath(new URL("./front.html", import.meta.url)),
      },
    },
  },
});
