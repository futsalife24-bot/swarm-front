import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { afterEach, expect, test, vi } from "vitest";
import { decompressLobbyGzip } from "../src/client/lobby/gzip";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("標準APIと非対応時の両方で配信用M1を原本どおりに展開する", async () => {
  const source = readFileSync("assets-src/lobby-v20b/m1-standard.glb");
  const packed = gzipSync(source);
  const hash = createHash("sha256").update(source).digest("hex");
  const Native = DecompressionStream;
  const construct = vi.fn();
  vi.stubGlobal("DecompressionStream", class extends Native {
    constructor(format: CompressionFormat) {
      super(format);
      construct(format);
    }
  });
  for (const native of [true, false]) {
    if (!native) vi.stubGlobal("DecompressionStream", undefined);
    const glb = await decompressLobbyGzip(new Response(packed).body!);
    expect(glb.byteLength).toBe(source.length);
    expect(createHash("sha256").update(new Uint8Array(glb)).digest("hex")).toBe(hash);
  }
  expect(construct).toHaveBeenCalledExactlyOnceWith("gzip");
});

test.each([true, false])("破損データの展開失敗を呼び出し元へ返す（標準API %s）", async (native) => {
  if (!native) vi.stubGlobal("DecompressionStream", undefined);
  await expect(decompressLobbyGzip(new Response("broken").body!)).rejects.toThrow();
});
