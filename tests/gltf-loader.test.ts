import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createGltfLoader } from "../src/client/gltf-loader";

async function parseAsset(path: string) {
  const bytes = readFileSync(path);
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString()) as {
    extensionsUsed?: string[];
  };
  const gltf = await createGltfLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  return { scene: gltf.scene, extensionsUsed: json.extensionsUsed ?? [] };
}

describe("共通GLBローダー", () => {
  it("meshopt圧縮済みの敵GLBを読み込める", async () => {
    const { scene, extensionsUsed } = await parseAsset(
      "public/assets/enemies/foundry_zero_motion_v4.glb",
    );
    expect(extensionsUsed).toContain("EXT_meshopt_compression");
    expect(scene.children.length).toBeGreaterThan(0);
  });

  it("非圧縮のバディGLBを読み込める", async () => {
    const { scene, extensionsUsed } = await parseAsset(
      "public/assets/buddy/yosuga-v5.glb",
    );
    expect(extensionsUsed).not.toContain("EXT_meshopt_compression");
    expect(scene.children.length).toBeGreaterThan(0);
  });
});
