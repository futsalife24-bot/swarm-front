import { describe, expect, it } from "vitest";
import { freshProgress, type ProgressSave } from "../src/client/progression-save";
import { freshBuddyProgress } from "../src/shared/buddy-progression";
import { BRANCH_15, BRANCH_3, SOLO_STAGE_IDS } from "../src/shared/campaign";
import { firstVictoryRoute, nextFtueStep, type FtueNextStep } from "../src/client/ftue";
import {
  unlockState,
  type UnlockEntry,
} from "../src/client/unlock-stage";

type Fixture = {
  name: string;
  save: ProgressSave | null;
  claimable?: boolean;
  expected: FtueNextStep;
  entrance: UnlockEntry;
};

function saveAtStage(stage: number, mode: "normal" | "test" = "normal") {
  const save = freshProgress(mode);
  for (let index = 1; index <= stage; index += 1)
    save.missions[`${index}:normal`] = [true, false, false];
  return save;
}

function stage1Buddy() {
  const save = saveAtStage(1);
  save.buddies = freshBuddyProgress();
  save.buddies.starterChosen = true;
  return save;
}

function supplyDone() {
  const save = stage1Buddy();
  save.receipts.push("supply:123e4567-e89b-42d3-a456-426614174000:10");
  return save;
}

const fixtures: readonly Fixture[] = [
  {
    name: "no save",
    save: null,
    expected: {
      kind: "solo",
      label: "solo advance （進撃）",
      destination: "solo",
    },
    entrance: "solo",
  },
  {
    name: "not started",
    save: saveAtStage(0),
    expected: {
      kind: "solo",
      label: "solo advance （進撃）",
      destination: "solo",
    },
    entrance: "solo",
  },
  {
    name: "ST1 not cleared",
    save: saveAtStage(0),
    expected: {
      kind: "solo",
      label: "solo advance （進撃）",
      destination: "solo",
    },
    entrance: "solo",
  },
  {
    name: "first buddy not chosen",
    save: saveAtStage(1),
    expected: {
      kind: "buddy",
      label: "最初のバディを選ぶ",
      destination: "base → buddy card",
    },
    entrance: "buddy",
  },
  {
    name: "first 10-pull not done",
    save: stage1Buddy(),
    expected: {
      kind: "supply",
      label: "初回補給10連",
      destination: "base → supply pod",
    },
    entrance: "supply",
  },
  {
    name: "claimable supply box after 10-pull",
    save: supplyDone(),
    claimable: true,
    expected: {
      kind: "supplyBox",
      label: "支給ボックス",
      destination: "supplyBox",
    },
    entrance: "supplyBox",
  },
  {
    name: "everything done",
    save: supplyDone(),
    expected: { kind: "none", label: null, destination: null },
    entrance: "title",
  },
  {
    name: "existing player with cleared save and no buddy record",
    save: (() => {
      const save = saveAtStage(1);
      delete save.buddies;
      return save;
    })(),
    expected: {
      kind: "buddy",
      label: "最初のバディを選ぶ",
      destination: "base → buddy card",
    },
    entrance: "buddy",
  },
  {
    name: "test save before ST1",
    save: saveAtStage(0, "test"),
    expected: {
      kind: "solo",
      label: "solo advance （進撃）",
      destination: "solo",
    },
    entrance: "solo",
  },
];

describe("nextFtueStep (C-6 F5)", () => {
  it("matches every §4-4 state table row", () => {
    for (const fixture of fixtures) {
      const actual = nextFtueStep(fixture.save, {
        supplyBoxClaimable: fixture.claimable,
      });
      expect(actual, fixture.name).toEqual(fixture.expected);
    }
  });

  it("judges the first 10-pull only from supply receipts", () => {
    const save = stage1Buddy();
    save.receipts.push("login:day1");
    expect(nextFtueStep(save).kind).toBe("supply");
    // 単発だけでは初回10連を実施済みにしない
    save.receipts.push("supply:123e4567-e89b-42d3-a456-426614174001:1");
    expect(nextFtueStep(save).kind).toBe("supply");
    save.receipts.push("supply:123e4567-e89b-42d3-a456-426614174000:10");
    expect(nextFtueStep(save).kind).toBe("none");
    // 旧形式（回数なし）は判別不能のため実施済み扱い（後方互換）
    const legacy = stage1Buddy();
    legacy.receipts.push("supply:123e4567-e89b-42d3-a456-426614174002");
    expect(nextFtueStep(legacy).kind).toBe("none");
  });

  it("does not mutate its inputs", () => {
    const save = supplyDone();
    const before = JSON.stringify(save);
    nextFtueStep(save, { supplyBoxClaimable: true });
    expect(JSON.stringify(save)).toBe(before);
  });

  it("keeps every next-step entrance open under U0", () => {
    for (const fixture of fixtures) {
      const state = unlockState(fixture.save, { seen: [] });
      expect(
        state.entries[fixture.entrance].open,
        `${fixture.name}: ${fixture.entrance}`,
      ).toBe(true);
    }
  });
});

describe("firstVictoryRoute (C-6 F6)", () => {
  const base = {
    normalMode: true,
    developerMode: false,
    firstVictory: true,
    stage: 1,
    firstBuddyChosen: false,
    hasNextStage: true,
    workshopNext: false,
  };

  it("routes first victory to buddy, then to the next operation", () => {
    expect(firstVictoryRoute(base)).toBe("buddy");
    expect(firstVictoryRoute({ ...base, firstBuddyChosen: true })).toBe("next");
    // ST1で選ばずに進んだ人にも、ST3までは選択を先に出す。
    expect(firstVictoryRoute({ ...base, stage: 3 })).toBe("buddy");
  });

  it("leaves ST4 and later, 3-A and the 15 branch on the ordinary retry button", () => {
    const targets = SOLO_STAGE_IDS.filter((id) => id > 3);
    expect(targets).toEqual(expect.arrayContaining([4, BRANCH_3, BRANCH_15]));
    for (const stage of targets)
      for (const firstBuddyChosen of [false, true])
        for (const workshopNext of [false, true])
          expect(
            firstVictoryRoute({ ...base, stage, firstBuddyChosen, workshopNext }),
            `save id ${stage}`,
          ).toBe("none");
  });

  it("opens the workshop once when the loop guide asks for it", () => {
    expect(
      firstVictoryRoute({
        ...base,
        stage: 3,
        firstBuddyChosen: true,
        workshopNext: true,
      }),
    ).toBe("workshop");
  });

  it("keeps the ordinary retry button outside a first normal victory", () => {
    for (const override of [
      { firstVictory: false },
      { normalMode: false },
      { developerMode: true },
      { firstBuddyChosen: true, hasNextStage: false },
    ])
      expect(firstVictoryRoute({ ...base, ...override })).toBe("none");
  });
});