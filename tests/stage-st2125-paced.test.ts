import { expect, it } from "vitest";
import { settings, victoryCoins } from "../src/shared/progression";
import { STAGES, waveCount } from "../src/shared/stages";

const pacedStages = [
  {
    number: 21,
    saveId: 22,
    name: "残響の街区",
    map: 0,
    waves: [
      { troops: { crawler: 28, ant: 15 }, bosses: [], interval: 0.96 },
      {
        troops: { spider: 24, spitter: 16, bastion: 2 },
        bosses: [],
        interval: 1.03,
      },
      { troops: { hornet: 16, ant: 11, calyx: 4 }, bosses: [], interval: 1.03 },
    ],
    total: 116,
    timeLimit: 554,
    coins: 500,
  },
  {
    number: 22,
    saveId: 23,
    name: "蒼鉄再侵攻",
    map: 2,
    waves: [
      { troops: { ant: 16, spitter: 9, calyx: 1 }, bosses: [], interval: 1.02 },
      {
        troops: { spider: 12, hornet: 10 },
        bosses: ["crown", "worm"],
        interval: 1.3,
      },
    ],
    total: 50,
    timeLimit: 506,
    coins: 520,
  },
  {
    number: 23,
    saveId: 24,
    name: "白嶺の反攻",
    map: 4,
    waves: [
      { troops: { hornet: 23, spitter: 10 }, bosses: [], interval: 0.8 },
      {
        troops: { ant: 18, spider: 12, calyx: 3, bastion: 2 },
        bosses: [],
        interval: 0.89,
      },
      {
        troops: { crawler: 15, hornet: 11 },
        bosses: ["worm"],
        interval: 1.3,
      },
    ],
    total: 95,
    timeLimit: 578,
    coins: 540,
  },
  {
    number: 24,
    saveId: 25,
    name: "最後の形成炉",
    map: 3,
    waves: [
      {
        troops: { crawler: 20, spider: 10, calyx: 3 },
        bosses: [],
        interval: 0.77,
      },
      {
        troops: { ant: 17, spitter: 7, bastion: 2 },
        bosses: [],
        interval: 1.07,
      },
      {
        troops: { hornet: 12, spitter: 5 },
        bosses: ["worm", "crown"],
        interval: 1.3,
      },
    ],
    total: 78,
    timeLimit: 618,
    coins: 560,
  },
  {
    number: 25,
    saveId: 26,
    name: "異翼の決戦",
    map: 3,
    waves: [
      { troops: { ant: 27, spider: 12, calyx: 3 }, bosses: [], interval: 1.06 },
      {
        troops: { hornet: 13, spitter: 16, bastion: 2 },
        bosses: [],
        interval: 0.95,
      },
      {
        troops: { crawler: 17, spitter: 10 },
        bosses: ["harrow"],
        interval: 1.3,
      },
    ],
    total: 101,
    timeLimit: 602,
    coins: 580,
  },
] as const;

it.each(pacedStages)(
  "ST$number keeps its paced roster, timing and normal rewards",
  ({ number, saveId, name, map, waves, total, timeLimit, coins }) => {
    const stage = STAGES[number - 1];
    expect(stage.id).toBe(number);
    expect(stage.name).toBe(name);
    expect(stage.map).toBe(map);
    expect(stage.waves).toHaveLength(waves.length);
    for (const [index, expected] of waves.entries())
      expect(stage.waves[index]).toEqual({ ...expected, guards: 3 });
    expect(
      stage.waves.reduce((count, wave) => count + waveCount(wave), 0),
    ).toBe(total);
    expect(settings(saveId, "normal").timeLimit).toBe(timeLimit);
    expect(settings(saveId, "normal").enemyCap).toBe(120);
    expect(victoryCoins(saveId, "normal")).toBe(coins);
  },
);
