import { expect, it } from "vitest";
import { resourceFrame, shortageNote } from "../src/client/resource-frame";

it("残高不足は「あと」＋不足分の札として見える文字で出し、足りていれば何も出さない", () => {
  expect(shortageNote("coins", 300, 500)).toContain("あと");
  expect(shortageNote("coins", 300, 500)).toContain(">200<");
  expect(shortageNote("tickets", 3, 10)).toContain('data-resource="tickets"');
  expect(shortageNote("coins", 500, 500)).toBe("");
  expect(resourceFrame("coins", 1500)).toContain("1,500");
});
