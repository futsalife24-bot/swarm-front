import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUDDY_CAST } from "../src/client/lobby/buddyCast.js";

const root = join(import.meta.dirname, "..");
const attacks: Record<string, string> = {
  ham: "Attack_StepCross_Prototype",
  liger: "Attack_ClawRake_Prototype",
  nendoro: "Attack_ClayHammer_Prototype",
  shinryu: "Attack_RearDive_Prototype",
};

function readGltf(file: string) {
  const raw = readFileSync(join(root, "public/assets/lobby-buddy", file));
  const gltf = JSON.parse(
    raw.subarray(20, 20 + raw.readUInt32LE(12)).toString("utf8"),
  );
  return { raw, gltf };
}

function readFloatRows(raw: Buffer, gltf: any, index: number, width: number) {
  const accessor = gltf.accessors[index];
  const view = gltf.bufferViews[accessor.bufferView];
  const start =
    28 +
    raw.readUInt32LE(12) +
    (view.byteOffset ?? 0) +
    (accessor.byteOffset ?? 0);
  const stride = view.byteStride ?? width * 4;
  return Array.from({ length: accessor.count }, (_, row) =>
    Array.from({ length: width }, (_, column) =>
      raw.readFloatLE(start + row * stride + column * 4),
    ),
  );
}

describe("攻撃候補4体のクリップ", () => {
  for (const [id, name] of Object.entries(attacks)) {
    it(`${id}: ロビーの移動クリップを先に保ち、攻撃候補は最後にレビュー用として入る`, () => {
      const buddy = BUDDY_CAST.find((entry) => entry.id === id)!;
      const { animations } = readGltf(buddy.file).gltf;
      const names = animations.map((clip: { name: string }) => clip.name);
      expect(names).toContain(buddy.clip);
      expect(names.at(-1)).toBe(name);
      expect(
        names.filter((clip: string) => clip.startsWith("Attack")),
      ).toHaveLength(1);
      const {
        reviewOnly,
        anticipationEndSeconds,
        impactTimeSeconds,
        holdEndSeconds,
      } = animations.at(-1).extras;
      expect(reviewOnly).toBe(true);
      expect(anticipationEndSeconds).toBeLessThan(impactTimeSeconds);
      expect(impactTimeSeconds).toBeLessThan(holdEndSeconds);
    });
  }

  it("ライガーAは助走後に低く溜め、前へ飛びかかる", () => {
    const { raw, gltf } = readGltf("liger-walk.glb");
    const attack = gltf.animations.at(-1);
    const body = gltf.nodes.findIndex(
      (node: { name?: string }) => node.name === "body",
    );
    const channel = attack.channels.find(
      (entry: { target: { node: number; path: string } }) =>
        entry.target.node === body && entry.target.path === "translation",
    );
    expect(channel).toBeDefined();
    const sampler = attack.samplers[channel.sampler];
    const times = readFloatRows(raw, gltf, sampler.input, 1).map(
      (row) => row[0],
    );
    const positions = readFloatRows(raw, gltf, sampler.output, 3);
    const at = (time: number) => {
      const index = times.findIndex((value) => Math.abs(value - time) < 1e-4);
      expect(index).toBeGreaterThanOrEqual(0);
      return positions[index];
    };
    const start = at(0);
    const crouch = at(attack.extras.anticipationEndSeconds);
    const impact = at(attack.extras.impactTimeSeconds);
    expect(crouch[1] - start[1]).toBeLessThan(-0.05);
    expect(impact[1] - start[1]).toBeGreaterThan(0.08);
    expect(impact[2] - start[2]).toBeGreaterThan(0.4);
  });
});
