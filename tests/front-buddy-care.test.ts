import { describe, expect, it } from "vitest";
import {
  buddyCareReaction,
  buddyCareStage,
  orihaCareDue,
  queueOrihaCelebration,
  readBuddyCare,
  recordOrihaCare,
  takeOrihaCelebration,
} from "../src/client/buddy-care";
import {
  freshProgress,
  loadProgress,
  persistProgress,
  validateProgress,
} from "../src/client/progression-save";
import {
  buddyXpForLevel,
  chooseStarterBuddy,
  freshBuddyProgress,
} from "../src/shared/buddy-progression";
import { validCloudSave } from "../server/player-vault";

const time = Date.parse("2026-11-25T14:59:45.000Z");
function orihaSave() {
  return {
    ...freshProgress("normal"),
    buddies: chooseStarterBuddy(freshBuddyProgress(), "oriha"),
  };
}

describe("オリハのお世話", () => {
  it("餌・遊び・なでるの反応とポイントを分ける", () => {
    expect(buddyCareReaction("feed", 0)).toMatchObject({
      motion: "Follow",
      dish: true,
    });
    expect(buddyCareReaction("play", 0)).toMatchObject({
      motion: "Display",
      hops: 1,
    });
    expect(buddyCareReaction("pet", 0)).toMatchObject({
      motion: "Coil",
      hearts: 4,
    });
    expect(buddyCareReaction("play", 2).hops).toBe(2);
    expect(buddyCareReaction("pet", 2).hearts).toBe(7);
    const fed = recordOrihaCare(orihaSave(), "feed", time);
    const played = recordOrihaCare(fed.save, "play", time + 1000);
    const petted = recordOrihaCare(played.save, "pet", time + 2000);
    expect([
      fed.entry.affinity,
      played.entry.affinity,
      petted.entry.affinity,
    ]).toEqual([3, 5, 6]);
    expect(petted.entry.counts).toEqual({ feed: 1, play: 1, pet: 1 });
    expect(petted.save.buddies!.owned).toEqual(orihaSave().buddies.owned);
  });

  it("段階は累計から求め、両方の境界で次の表示へ切り替わる", () => {
    expect(buddyCareStage(0)).toEqual({ stage: 0, remaining: 18, progress: 0 });
    expect(buddyCareStage(17)).toEqual({
      stage: 0,
      remaining: 1,
      progress: 17 / 18,
    });
    expect(buddyCareStage(18)).toEqual({
      stage: 1,
      remaining: 18,
      progress: 0,
    });
    expect(buddyCareStage(35)).toEqual({
      stage: 1,
      remaining: 1,
      progress: 17 / 18,
    });
    expect(buddyCareStage(36)).toEqual({ stage: 2, remaining: 0, progress: 1 });
  });

  it("間に別の操作や保存の読み直しがあっても同じ種類だけ目減りする", () => {
    const fed = recordOrihaCare(orihaSave(), "feed", time);
    const played = recordOrihaCare(fed.save, "play", time + 1000);
    const reloaded = JSON.parse(JSON.stringify(played.save));
    const repeated = recordOrihaCare(reloaded, "feed", time + 29_999);
    const onTime = recordOrihaCare(reloaded, "feed", time + 30_000);
    expect(repeated.entry.affinity).toBe(6);
    expect(onTime.entry.affinity).toBe(8);
    const petted = recordOrihaCare(repeated.save, "pet", time + 31_000);
    const again = recordOrihaCare(petted.save, "pet", time + 32_000);
    expect(again.entry.affinity).toBe(7);
    expect(again.entry.counts.pet).toBe(2);
  });

  it("日課は所持時のみ、日本時間の午前0時に点灯を戻す", () => {
    const save = orihaSave();
    expect(orihaCareDue(undefined, time)).toBe(false);
    expect(orihaCareDue(save.buddies, time)).toBe(true);
    const fed = recordOrihaCare(save, "feed", time);
    expect(fed.entry.lastCareDay).toBe("2026-11-25");
    expect(orihaCareDue(fed.save.buddies, time + 14_999)).toBe(false);
    expect(orihaCareDue(fed.save.buddies, time + 15_000)).toBe(true);
  });

  it("壊れた記録を初期状態で扱い、端末保存とクラウドの検査を往復する", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
    };
    const invalid = JSON.parse(JSON.stringify(orihaSave()));
    invalid.buddies.care = { oriha: { affinity: -10, counts: [] } };
    expect(validateProgress(invalid)).toBe(invalid);
    expect(validCloudSave(invalid)).toBe(true);
    expect(readBuddyCare(invalid.buddies)).toBeUndefined();
    const { save, entry } = recordOrihaCare(invalid, "play", time);
    persistProgress(save, storage);
    const parsed = loadProgress("normal", storage)!;
    expect(readBuddyCare(parsed.buddies)).toEqual(entry);
    const cloud = JSON.parse(JSON.stringify(parsed));
    expect(validCloudSave(cloud)).toBe(true);
    expect(readBuddyCare(validateProgress(cloud).buddies)).toEqual(entry);
    expect(cloud.buddies.owned.oriha).toEqual({ xp: 0, breakthrough: 0 });
  });

  it("レベル上昇と突破を一度だけ祝い、育成データや日課は変えない", () => {
    const before = orihaSave();
    const leveled = structuredClone(before);
    leveled.buddies.owned.oriha!.xp = buddyXpForLevel(10);
    const queued = queueOrihaCelebration(before, leveled);
    expect(readBuddyCare(queued.buddies)?.celebrationPending).toBe(true);
    expect(orihaCareDue(queued.buddies, time)).toBe(true);
    const consumed = takeOrihaCelebration(queued);
    expect(consumed.buddies!.owned).toEqual(leveled.buddies.owned);
    expect(takeOrihaCelebration(consumed)).toBe(consumed);
    expect(queueOrihaCelebration(consumed, consumed)).toBe(consumed);
    const broken = structuredClone(consumed);
    broken.buddies!.owned.oriha!.breakthrough = 1;
    expect(
      readBuddyCare(queueOrihaCelebration(consumed, broken).buddies)
        ?.celebrationPending,
    ).toBe(true);
  });
});
