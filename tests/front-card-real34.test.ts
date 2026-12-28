import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  frontUpgradeCardMarkup,
  frontUpgradeDetails,
} from "../src/client/front-upgrade-ui";
import { SURVIVAL_CARD_LAYER_IDS } from "../src/client/survival-card-art";
import { createFrontRun, getFrontRunView } from "../src/shared/front-run";
import {
  FRONT_UPGRADE_CATALOG,
  FRONT_UPGRADE_IDS,
  isFrontFusion,
  type FrontUpgradeId,
} from "../src/shared/front-upgrades";

interface SourceCard {
  id: string;
  name: string;
  family: string;
  fusion: boolean;
}
const cards = JSON.parse(
  readFileSync(
    new URL("../assets-src/survival-card-real34/cards.json", import.meta.url),
    "utf8",
  ),
) as SourceCard[];

describe("採用済み三択カード34種", () => {
  it("素材ID・名称・分類を本体定義と照合し、全層を三択へ表示する", () => {
    const ids = cards.map((card) => card.id);
    expect(ids).toHaveLength(34);
    expect(new Set(ids).size).toBe(34);
    expect([...ids].sort()).toEqual([...FRONT_UPGRADE_IDS].sort());
    expect([...SURVIVAL_CARD_LAYER_IDS].sort()).toEqual([...ids].sort());
    const view = getFrontRunView(
      createFrontRun({ runId: "card-art", seed: 1, players: [{ id: "p" }] }),
      "p",
    );
    view.growthVersion = 3;
    let totalBytes = 0;
    for (const card of cards) {
      const id = card.id as FrontUpgradeId;
      expect(FRONT_UPGRADE_CATALOG[id].name).toBe(card.name);
      expect(FRONT_UPGRADE_CATALOG[id].family).toBe(card.family);
      expect(isFrontFusion(id)).toBe(card.fusion);
      const markup = frontUpgradeCardMarkup(view, id, "/game/");
      expect(markup).toContain(`data-card="${id}"`);
      expect(markup).toContain(card.name);
      view.levels[id] = 1;
      const owned = frontUpgradeDetails(view, "/game/");
      view.levels[id] = 0;
      expect(owned).toContain(`data-upgrade="${id}"`);
      expect(owned).not.toContain("data-card=");
      for (const layer of ["bg", "mid", "fg"]) {
        const path = `rebuild/card-art/real34/${id}-${layer}.png`;
        expect(markup).toContain(`data-layer="${layer}" src="/game/${path}"`);
        expect(owned).toContain(`data-layer="${layer}" src="/game/${path}"`);
        const png = readFileSync(new URL(`../public/${path}`, import.meta.url));
        expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
          352, 320,
        ]);
        expect([png[24], png[25]]).toEqual([8, 6]); // 8bit RGBA
        totalBytes += png.byteLength;
      }
    }
    expect(totalBytes).toBe(4_194_135);
  });
});
