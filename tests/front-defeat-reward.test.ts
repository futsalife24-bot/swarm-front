import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addPlayer,
  createWorld,
  neutral,
  start,
  step,
} from "../src/shared/game";
import { campaignNumber, SOLO_STAGE_IDS } from "../src/shared/campaign";
import {
  DEFEAT_PLAN,
  DEFEAT_PLANS,
  defeatReward,
} from "../src/shared/defeat-reward";
import { victoryCoins, type Difficulty } from "../src/shared/progression";
import { initSolo } from "../src/shared/solo-progression";
import { stageFor, waveCount } from "../src/shared/stages";
import {
  readBattleCheckpoint,
  writeBattleCheckpoint,
} from "../src/client/battle-checkpoint";
import { grantDefeat } from "../src/client/defeat-result";
import { advanceDownMarkup } from "../src/client/advance-pause-ui";
import {
  blankLevels,
  freshProgress,
  loadProgress,
  persistProgress,
  validateProgress,
  type ProgressSave,
} from "../src/client/progression-save";
import { recoverUnsavedResult } from "../src/client/save-recovery";
import { memoryLocal } from "./supply-harness";

const DIFFICULTIES: Difficulty[] = ["normal", "medium"];

function battle(stage = 1, run = "defeat-run") {
  const world = createWorld(run, 17, campaignNumber(stage));
  initSolo(world, stage, "normal", false, blankLevels());
  addPlayer(world, "solo");
  start(world);
  step(world, { solo: neutral() });
  return world;
}
const plannedOf = (world: ReturnType<typeof battle>) =>
  stageFor(world).waves.reduce((n, w) => n + waveCount(w), 0);

describe("敗北で渡す量", () => {
  it("倒れた出撃はゼロ、リタイアは従来の進捗コインを渡す", () => {
    expect(DEFEAT_PLAN).toBe("zero");
    for (const stage of SOLO_STAGE_IDS)
      for (const difficulty of DIFFICULTIES)
        for (const planned of [1, 32, 107, 176])
          for (let kills = 0; kills <= planned; kills++) {
            expect(
              defeatReward({
                stage,
                difficulty,
                kills,
                planned,
                retired: false,
              }),
            ).toEqual({ coins: 0, powder: 0 });
            expect(
              defeatReward({
                stage,
                difficulty,
                kills,
                planned,
                retired: true,
              }),
            ).toEqual({
              coins: Math.floor(
                ((victoryCoins(stage, difficulty) * kills) / planned) * 0.5,
              ),
              powder: 0,
            });
          }
  });

  it.each(Object.entries(DEFEAT_PLANS))(
    "%s: 倒すほど減らず、勝利の量は超えない",
    (_name, plan) => {
      for (const stage of SOLO_STAGE_IDS)
        for (const difficulty of DIFFICULTIES) {
          let last = { coins: 0, powder: 0 };
          for (let kills = 0; kills <= 50; kills++) {
            const now = defeatReward(
              { stage, difficulty, kills, planned: 50, retired: false },
              plan,
            );
            expect(now.coins).toBeGreaterThanOrEqual(last.coins);
            expect(now.powder).toBeGreaterThanOrEqual(last.powder);
            expect(now.coins).toBeLessThan(victoryCoins(stage, difficulty));
            expect(now.powder).toBeLessThan(2 + campaignNumber(stage));
            last = now;
          }
        }
    },
  );

  it("最低量は倒れた出撃だけに付き、すぐリタイアしても稼げない", () => {
    const input = { stage: 1, difficulty: "normal", kills: 0, planned: 32 };
    const plan = DEFEAT_PLANS.halfWithFloor;
    expect(defeatReward({ ...input, retired: false } as never, plan)).toEqual({
      coins: 10,
      powder: 1,
    });
    expect(defeatReward({ ...input, retired: true } as never, plan)).toEqual({
      coins: 0,
      powder: 0,
    });
  });
});

describe("敗北の保存", () => {
  it("倒れた時点で報酬ゼロの記録を保存し、結果を見る前に閉じても残る", () => {
    const local = memoryLocal();
    const save = freshProgress("normal");
    save.coins = 77;
    save.powder = 9;
    persistProgress(save, local);
    const world = battle();
    world.solo!.plannedKills = 16;
    expect(writeBattleCheckpoint(world, save, local)).toBe(true);
    world.players[0].hp = 0;

    const settled = grantDefeat(save, world, false);
    persistProgress(settled, local);

    // ここで画面を閉じた。中断保存が残っていても、同じ出撃は再開も再受領もできない。
    const reopened = loadProgress("normal", local)!;
    expect(reopened.coins).toBe(save.coins);
    expect(reopened.powder).toBe(save.powder);
    expect(reopened.result).toMatchObject({
      win: false,
      coins: 0,
      powder: 0,
      choice: "normal",
    });
    expect(reopened.result).not.toHaveProperty("defeatPowder");
    expect(reopened.receipts).toContain(world.run);
    expect(readBattleCheckpoint(reopened, local)).toBeNull();
    expect(grantDefeat(reopened, world, false)).toBe(reopened);
    expect(grantDefeat(reopened, world, true)).toBe(reopened);
  });

  it("中断した作戦を終える時も、中断までの分を1回だけ渡す", () => {
    const local = memoryLocal();
    const save = freshProgress("normal");
    persistProgress(save, local);
    const world = battle();
    world.solo!.plannedKills = 8;
    writeBattleCheckpoint(world, save, local);
    const checkpoint = readBattleCheckpoint(save, local)!;
    const ended = grantDefeat(save, checkpoint.world, true);
    expect(ended.coins - save.coins).toBe(
      Math.floor(((100 * 8) / plannedOf(world)) * 0.5),
    );
    expect(grantDefeat(ended, checkpoint.world, true)).toBe(ended);
  });

  it("武装片を渡す設定でも、以前の版が読める形で保存する", () => {
    const save = freshProgress("normal");
    const world = battle(10);
    world.solo!.plannedKills = plannedOf(world);
    const next = grantDefeat(save, world, false, DEFEAT_PLANS.half);
    expect(next.powder).toBe(save.powder + 6);
    expect(next.result).toMatchObject({ powder: 0, defeatPowder: 6 });
    expect(validateProgress(structuredClone(next))).toEqual(next);
    // 今の設定では、保存の形そのものが変わらない。
    expect(grantDefeat(save, world, false).result).not.toHaveProperty(
      "defeatPowder",
    );
    for (const defeatPowder of [-1, 1.5, "6"]) {
      const broken = structuredClone(next) as ProgressSave;
      broken.result!.defeatPowder = defeatPowder as number;
      expect(() => validateProgress(broken)).toThrow("報酬保存");
    }
  });

  it("別の画面の保存と重なっても、敗北の報酬を1回だけ合流させる", () => {
    const local = memoryLocal();
    const base = freshProgress("normal");
    persistProgress(base, local);
    const other = structuredClone(base);
    other.coins += 50;
    persistProgress(other, local);
    const world = battle(10);
    world.solo!.plannedKills = plannedOf(world);
    const lost = grantDefeat(base, world, false, DEFEAT_PLANS.half);
    expect(() => persistProgress(lost, local)).toThrow();
    const merged = recoverUnsavedResult(base, lost, local);
    expect(merged.coins).toBe(other.coins + lost.result!.coins);
    expect(merged.powder).toBe(other.powder + 6);
    const again = recoverUnsavedResult(base, lost, local);
    expect([again.coins, again.powder]).toEqual([merged.coins, merged.powder]);
  });

  it("報酬ゼロの敗北も、別画面の保存へ出撃記録を1回だけ合流させる", () => {
    const local = memoryLocal();
    const base = freshProgress("normal");
    base.coins = 77;
    base.powder = 9;
    persistProgress(base, local);
    const other = structuredClone(base);
    other.coins += 50;
    persistProgress(other, local);
    const world = battle();
    world.solo!.plannedKills = 16;
    world.players[0].hp = 0;
    const lost = grantDefeat(base, world, false);
    expect(lost.result).toMatchObject({ win: false, coins: 0, powder: 0 });
    expect(() => persistProgress(lost, local)).toThrow();
    const merged = recoverUnsavedResult(base, lost, local);
    expect([merged.coins, merged.powder]).toEqual([other.coins, other.powder]);
    expect(merged.receipts).toContain(world.run);
    expect(merged.result?.run).toBe(world.run);
    const again = recoverUnsavedResult(base, lost, local);
    expect(again.receipts.filter((run) => run === world.run)).toHaveLength(1);
  });

  it("倒れた時は、画面を出す前に保存する", () => {
    const app = readFileSync("src/client/playtest-app.ts", "utf8");
    const body = app.slice(
      app.indexOf("function defeatChoice()"),
      app.indexOf("function downScreen()"),
    );
    expect(body).toContain("settleDefeat(downScreen);");
    expect(body.indexOf("settleDefeat")).toBeLessThan(
      body.indexOf("discardCheckpoint"),
    );
  });

  it("ダウン画面は、保存が済んでいることを伝える", () => {
    const markup = advanceDownMarkup({ stageLabel: "前哨掃討", kills: 0 });
    expect(markup).toContain('id="pt-defeat"');
    expect(markup).toContain("敗北を記録しました");
    expect(markup).not.toContain("まだ敗北は確定していません");
  });
});
