import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addPlayer,
  createWorld,
  neutral,
  start,
  step,
} from "../src/shared/game";
import { campaignNumber } from "../src/shared/campaign";
import { initSolo } from "../src/shared/solo-progression";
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
} from "../src/client/progression-save";
import { recoverUnsavedResult } from "../src/client/save-recovery";
import { issuedBy, memoryLocal } from "./supply-harness";

function battle(stage = 1, run = "defeat-run") {
  const world = createWorld(run, 17, campaignNumber(stage));
  initSolo(world, stage, "normal", false, blankLevels());
  addPlayer(world, "solo");
  start(world);
  step(world, { solo: neutral() });
  return world;
}

describe("敗北・リタイアの報酬ゼロ", () => {
  it.each([
    ["倒れた", 0],
    ["途中リタイア", 100],
  ])("%s出撃はコイン・武装片・武器を増やさない", (_label, hp) => {
    const save = freshProgress("normal");
    save.coins = 77;
    save.powder = 9;
    const world = battle(2);
    world.solo!.plannedKills = 9999;
    world.solo!.powderCollected = 12;
    world.players[0].hp = hp;
    const next = grantDefeat(save, world);
    expect([next.coins, next.powder, next.points]).toEqual([77, 9, 0]);
    expect(next.inventory).toEqual(save.inventory);
    expect(next.missions).toEqual(save.missions);
    expect(next.result).toMatchObject({
      win: false,
      coins: 0,
      powder: 0,
      weapons: [],
      choice: "normal",
    });
    expect(save.receipts).toEqual([]);
  });

  it("倒れた時点の保存だけで、再起動後の再開と再受領を防ぐ", () => {
    const local = memoryLocal();
    const save = freshProgress("normal");
    persistProgress(save, local);
    const world = battle();
    expect(writeBattleCheckpoint(world, save, local)).toBe(true);
    world.players[0].hp = 0;
    persistProgress(grantDefeat(save, world), local);
    const reopened = loadProgress("normal", local)!;
    expect(reopened.receipts).toContain(world.run);
    expect(readBattleCheckpoint(reopened, local)).toBeNull();
    expect(grantDefeat(reopened, world)).toBe(reopened);
  });

  it("別画面の保存と重なっても、敗北の記録を1回だけ合流させる", () => {
    const local = memoryLocal();
    const base = freshProgress("normal");
    persistProgress(base, local);
    const other = structuredClone(base);
    other.coins += 50;
    persistProgress(other, local);
    const world = battle();
    const lost = grantDefeat(base, world);
    expect(() => persistProgress(lost, local)).toThrow();
    const issued = issuedBy(local);
    recoverUnsavedResult(base, lost, local, issued);
    const merged = recoverUnsavedResult(base, lost, local, issued);
    expect([merged.coins, merged.powder]).toEqual([other.coins, other.powder]);
    expect(merged.receipts.filter((run) => run === world.run)).toHaveLength(1);
  });

  it("画面を出す前に保存し、文言は報酬ゼロと一致する", () => {
    const app = readFileSync("src/client/playtest-app.ts", "utf8");
    const choice = app.slice(
      app.indexOf("function defeatChoice()"),
      app.indexOf("function downScreen()"),
    );
    expect(choice).toContain('setScreen("field-defeat")');
    expect(choice).toContain("settleDefeat(() => presentFieldDefeat(ended))");
    expect(choice).toContain('showOperationCue("adv-failed", { key, ownedByField: true })');
    expect(choice).toContain('sound.announce("adv-failed", key)');
    expect(choice).toContain("settleDefeat(downScreen);"); // テスト等は元の画面
    expect(app).not.toContain("進捗コイン");
    expect(app).toContain("終了するとコイン・武装片は入りません");
    const down = advanceDownMarkup({ stageLabel: "前哨掃討", kills: 0 });
    expect(down).toContain('id="pt-defeat"');
    expect(down).toContain("敗北を記録しました");
    expect(down).toContain("コイン・武装片は入りません");
  });
});
