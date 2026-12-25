import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUDDY_CAST } from "../src/client/lobby/buddyCast.js";

const root = join(import.meta.dirname, "..");
const attacks: Record<string, string> = {
  ham: "Attack_StepCross_Prototype",
  liger: "Attack_ClawRake_Prototype",
  nendoro: "Attack_ClayHammer_Prototype",
  shinryu: "Attack_SerpentStrike_Prototype",
};

function readGltf(file: string) {
  const raw = readFileSync(join(root, "public/assets/lobby-buddy", file));
  return JSON.parse(
    raw.subarray(20, 20 + raw.readUInt32LE(12)).toString("utf8"),
  );
}

describe("攻撃候補4体のクリップ", () => {
  for (const [id, name] of Object.entries(attacks)) {
    it(`${id}: ロビーの移動クリップを先に保ち、攻撃候補は最後にレビュー用として入る`, () => {
      const buddy = BUDDY_CAST.find((entry) => entry.id === id)!;
      const { animations } = readGltf(buddy.file);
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
});
