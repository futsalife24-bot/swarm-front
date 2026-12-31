// 端末とは USB のポート転送でつなぐ。配布用ビルドだけをローカルで開く。
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { preview } from "vite";

const port = Number(process.argv[2] || 49313);
const outDir = resolve(process.argv[3] || "dist");
if (
  !Number.isInteger(port) ||
  port < 1024 ||
  port > 65535 ||
  !existsSync(resolve(outDir, "index.html")) ||
  !existsSync(resolve(outDir, "lobby.html")) ||
  !existsSync(resolve(outDir, "asset-download-manifest.json")) ||
  existsSync(resolve(outDir, "package.json"))
) {
  throw new Error("ゲームのビルドと確認用ポートを指定してください。");
}

export const server = await preview({
  configFile: false,
  envDir: false,
  build: { outDir },
  preview: {
    host: "127.0.0.1",
    port,
    strictPort: true,
    cors: false,
    headers: {
      "Content-Security-Policy":
        "connect-src 'self' data: blob:; frame-src 'self' blob:; form-action 'none'",
      "Cache-Control": "no-store",
    },
  },
  plugins: [
    {
      name: "local-solo-only",
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.headers.host !== "127.0.0.1:" + port)
            return res.writeHead(403).end();
          if (
            req.url?.startsWith("/api/") ||
            !["GET", "HEAD"].includes(req.method)
          ) {
            return res.writeHead(503).end();
          }
          next();
        });
      },
    },
  ],
});
server.printUrls();
