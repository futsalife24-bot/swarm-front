import { describe, expect, it } from "vitest";
import { BUDDY_ASSETS } from "../src/client/buddy-assets";
import {
  BUDDY_SKILL_RECOVERY,
  sampleBuddySkillPose,
} from "../src/client/buddy-skill-motion";

// 段階1の解放（跳躍は従来の短押し相当）。チャージ周回は未設定。
const cast = {
  skillStartedAt: 10,
  skillImpactAt: 10.65,
  skillStage: 1,
};
const rest = {
  casting: false,
  charging: false,
  clipProgress: 0,
  jump: 0,
  scaleY: 1,
  scaleXZ: 1,
  giant: 1,
};

describe("バディ発動の絶対時刻モーション", () => {
  it("変形の強さだけを変え、跳躍と抑制モードの上限を守る", () => {
    const standard = sampleBuddySkillPose("tatara", cast, 10.08);
    const subtle = sampleBuddySkillPose("tatara", cast, 10.08, false, "subtle");
    const strong = sampleBuddySkillPose("tatara", cast, 10.08, false, "strong");
    expect(subtle.scaleY).toBeGreaterThan(standard.scaleY);
    expect(strong.scaleY).toBeLessThan(standard.scaleY);
    expect(subtle.jump).toBe(standard.jump);
    expect(sampleBuddySkillPose("tatara", cast, 10.35, true, "strong")).toEqual(
      sampleBuddySkillPose("tatara", cast, 10.35, true),
    );
  });
  it("タタラは屈んでから跳び、衝撃より前に頂点を越えて接地する", () => {
    const crouch = sampleBuddySkillPose("tatara", cast, 10.08);
    expect(crouch.jump).toBe(0);
    expect(crouch.scaleY).toBeLessThan(0.8);
    const peakAt = 10 + 0.65 * 0.62;
    const peak = sampleBuddySkillPose("tatara", cast, peakAt);
    expect(peakAt).toBeLessThan(cast.skillImpactAt);
    expect(peak.jump).toBeCloseTo(1.05);
    expect(sampleBuddySkillPose("tatara", cast, 10.6).jump).toBeLessThan(
      peak.jump,
    );
    const impact = sampleBuddySkillPose("tatara", cast, cast.skillImpactAt);
    expect(impact.jump).toBe(0);
    expect(impact.scaleY).toBeCloseTo(0.76);
    expect(impact.clipProgress).toBeCloseTo(0.65);
  });

  it("回復終了では高さ・scaleが完全復帰し、古いsnapshotは再発動しない", () => {
    expect(sampleBuddySkillPose("tatara", cast, 10.75).casting).toBe(true);
    expect(
      sampleBuddySkillPose(
        "tatara",
        cast,
        cast.skillImpactAt + BUDDY_SKILL_RECOVERY,
      ),
    ).toEqual(rest);
    expect(sampleBuddySkillPose("tatara", cast, 300)).toEqual(rest);
    expect(sampleBuddySkillPose("tatara", undefined, 10)).toEqual(rest);
    expect(sampleBuddySkillPose("tatara", {}, 10)).toEqual(rest);
    expect(sampleBuddySkillPose("tatara", cast, 9)).toEqual(rest);
  });

  it("同じ時刻はフレーム履歴によらず同じ姿勢で、段階による強化も有限", () => {
    const time = 10 + 0.65 * 0.62;
    const full = { ...cast, skillStage: 3 };
    const before = sampleBuddySkillPose("tatara", full, time);
    for (let i = 0; i < 100; i++)
      sampleBuddySkillPose("tatara", full, 10 + i / 150);
    expect(sampleBuddySkillPose("tatara", full, time)).toEqual(before);
    expect(before.jump).toBeCloseTo(1.5);
    expect(
      sampleBuddySkillPose("tatara", { ...full, skillStage: 100 }, time),
    ).toEqual(before);
    expect(
      sampleBuddySkillPose("tatara", { ...full, skillStage: NaN }, time).jump,
    ).toBeCloseTo(1.05);
    expect(
      sampleBuddySkillPose(
        "tatara",
        { ...cast, skillImpactAt: Infinity },
        time,
      ),
    ).toEqual(rest);
    expect(sampleBuddySkillPose("tatara", cast, NaN)).toEqual(rest);
  });

  it("自動チャージの構えは段階1から段階に応じて深まり、前回の解放段階を使わない", () => {
    const idle = {
      skillStartedAt: -1,
      skillImpactAt: -1,
      chargeCycleStartedAt: 20,
    };
    // 段階0（溜め途中）は通常姿勢。
    expect(sampleBuddySkillPose("tatara", idle, 27)).toEqual(rest);
    const first = sampleBuddySkillPose("tatara", idle, 28.5);
    const stale = sampleBuddySkillPose(
      "tatara",
      { ...idle, skillStage: 3 },
      28.5,
    );
    expect(first).toEqual(stale);
    expect(first.charging).toBe(true);
    expect(first.jump).toBe(0);
    const second = sampleBuddySkillPose("tatara", idle, 36.5);
    expect(second.scaleY).toBeLessThan(first.scaleY);
    // 段階が上がる瞬間も連続（跳ねない）。
    const before = sampleBuddySkillPose("tatara", idle, 35.999);
    const after = sampleBuddySkillPose("tatara", idle, 36.001);
    expect(Math.abs(before.scaleY - after.scaleY)).toBeLessThan(0.002);
    // MAX でも有限で、軽減設定では脈動しない。
    const max = sampleBuddySkillPose("tatara", idle, 100, true);
    expect(sampleBuddySkillPose("tatara", idle, 100.05, true)).toEqual(max);
    expect(
      sampleBuddySkillPose(
        "tatara",
        { ...idle, chargeCycleStartedAt: undefined },
        40,
      ),
    ).toEqual(rest);
  });

  it("軽減設定では跳躍・変形を抑え、他3体には跳躍を追加しない", () => {
    const time = 10 + 0.65 * 0.62;
    expect(sampleBuddySkillPose("tatara", cast, time, true).jump).toBeCloseTo(
      1.05 * 0.15,
    );
    expect(
      sampleBuddySkillPose("tatara", cast, 10.08, true).scaleY,
    ).toBeGreaterThan(0.9);
    for (const kind of Object.keys(
      BUDDY_ASSETS,
    ) as (keyof typeof BUDDY_ASSETS)[]) {
      if (kind === "tatara") continue;
      const state = { ...cast, skillImpactAt: 10.35 };
      for (let i = 0; i < 55; i++) {
        const pose = sampleBuddySkillPose(kind, state, 10 + i / 100);
        expect(pose.jump).toBe(0);
        expect(pose.clipProgress).toBeGreaterThanOrEqual(0);
        expect(pose.clipProgress).toBeLessThanOrEqual(1);
      }
      expect(sampleBuddySkillPose(kind, state, 11)).toEqual(rest);
    }
  });
});

describe("ツギホの巨大化（描画スケール）", () => {
  const smash = (stage: number) => ({
    skillStartedAt: 10,
    skillImpactAt: 10.8,
    skillStage: stage,
    giantUntil: 10.8 + BUDDY_SKILL_RECOVERY + (4 * stage) / 3,
  });
  it.each([
    [1, 1.6],
    [2, 1.8],
    [3, 2.0],
  ])(
    "段階%iは叩き潰しまでに%s倍へ大きくなり、終わりで等倍へ戻る",
    (stage, scale) => {
      const s = smash(stage);
      expect(sampleBuddySkillPose("tsugiho", s, 9.99).giant).toBe(1);
      expect(sampleBuddySkillPose("tsugiho", s, 10).giant).toBe(1);
      const mid = sampleBuddySkillPose("tsugiho", s, 10.4).giant;
      expect(mid).toBeGreaterThan(1);
      expect(mid).toBeLessThan(scale);
      expect(sampleBuddySkillPose("tsugiho", s, 10.8).giant).toBeCloseTo(scale);
      // 着弾後の casting が終わっても巨大化は保持する。
      const held = sampleBuddySkillPose("tsugiho", s, 11.2);
      expect(held.casting).toBe(false);
      expect(held.giant).toBeCloseTo(scale);
      const shrinking = sampleBuddySkillPose("tsugiho", s, s.giantUntil - 0.1);
      expect(shrinking.giant).toBeGreaterThan(1);
      expect(shrinking.giant).toBeLessThan(scale);
      expect(sampleBuddySkillPose("tsugiho", s, s.giantUntil).giant).toBe(1);
    },
  );
  it("他の個体・欠損値・未発動では巨大化しない", () => {
    expect(sampleBuddySkillPose("tatara", smash(3), 11).giant).toBe(1);
    expect(
      sampleBuddySkillPose("tsugiho", { ...smash(3), giantUntil: NaN }, 11)
        .giant,
    ).toBe(1);
    expect(
      sampleBuddySkillPose("tsugiho", { ...smash(3), skillStartedAt: -1 }, 11)
        .giant,
    ).toBe(1);
    expect(sampleBuddySkillPose("tsugiho", undefined, 11).giant).toBe(1);
  });
});
