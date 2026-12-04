import { afterEach, expect, it, vi } from "vitest";
import { ENEMIES } from "../src/shared/defs";
import { REPORTLESS_ENEMIES } from "../src/shared/enemy-identity";
import { developerProgress } from "../src/client/developer-mode";
import { freshProgress } from "../src/client/progression-save";
import {
  BUDDY_IDS,
  freshBuddyProgress,
  validBuddyProgress,
} from "../src/shared/buddy-progression";

afterEach(() => vi.unstubAllGlobals());

it("unlocks CALYX and every report enemy in the developer sandbox", () => {
  const save = developerProgress();
  expect(save.encounters.calyx).toBe("solo");
  for (const kind of [...Object.keys(ENEMIES), "worm"])
    expect(save.encounters[kind], kind).toBe(
      (REPORTLESS_ENEMIES as readonly string[]).includes(kind)
        ? undefined
        : "solo",
    );
});

it("owns every buddy at initial growth in the developer sandbox", () => {
  const buddies = developerProgress().buddies!;
  expect(validBuddyProgress(buddies)).toBe(true);
  expect(Object.keys(buddies.owned).sort()).toEqual([...BUDDY_IDS].sort());
  for (const id of BUDDY_IDS)
    expect(buddies.owned[id], id).toEqual({ xp: 0, breakthrough: 0 });
  expect(buddies.starterChosen).toBe(true);
  expect(buddies.selected).toBe(BUDDY_IDS[0]);
  const fresh = freshBuddyProgress();
  expect({ ...buddies, owned: {}, selected: null, starterChosen: false }).toEqual(
    fresh,
  );
  expect(freshProgress("normal").buddies?.owned ?? {}).toEqual({});
});

it("keeps developer encounters disposable and normal progress locked", () => {
  const read = vi.fn(() => {
    throw new Error("unexpected save read");
  });
  const write = vi.fn(() => {
    throw new Error("unexpected save write");
  });
  vi.stubGlobal("localStorage", { getItem: read, setItem: write });
  const normal = freshProgress("normal");
  const first = developerProgress();
  first.encounters.calyx = "coop";
  expect(developerProgress().encounters.calyx).toBe("solo");
  expect(normal.encounters).toEqual({});
  expect(read).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});
