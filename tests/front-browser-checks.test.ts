// 実ブラウザ検査の「判定」だけを、ブラウザを開かずに確かめる。偽の合格を拒否できることが目的。
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  holdBattle,
  judgeBattleHold,
  judgeBattleWatch,
  WATCH,
  watchBattle,
} from "../scripts/battle-watch.mjs";
import {
  buildIdentityPlugin,
  IDENTITY_FILE,
  verifyBuildIdentity,
  verifyServedEntry,
} from "../scripts/build-identity.mjs";
import {
  enemyInReach,
  expectBuddySkillInWorld,
  expectBuddySkillOnScreen,
  judgeRecharge,
  judgeSkillScreen,
  judgeSkillUse,
  readSkill,
} from "../scripts/buddy-skill-check.mjs";
import { BUDDY_COMBAT } from "../src/shared/buddy-combat";
import { productionTarget } from "../scripts/local-test-guard.mjs";

const at = (time: number | null, extra = {}) => ({
  guide: false,
  intro: false,
  dialog: false,
  screen: "battle",
  source: "world",
  run: "run-1",
  time,
  phase: "battle",
  held: false,
  ...extra,
});
/** 0.5秒ごとに0.5秒進む、正常な戦闘。 */
const running = (count: number, from = 1) =>
  Array.from({ length: count }, (_, i) => at(from + i * 0.5));
const enough = WATCH.advances + 1;

describe("P1-4 初戦の監視の判定", () => {
  it("同じ戦闘が複数の区間で進み、最後まで動いていれば合格する", () => {
    expect(judgeBattleWatch(running(enough))).toMatchObject({ ok: true });
    expect(judgeBattleWatch(running(enough - 1))).toMatchObject({
      ok: false,
      final: false,
    });
  });
  it.each([
    ["時間がずっと読めない", running(enough).map((s) => ({ ...s, time: null })), "読めない"],
    [
      "時間が途中で欠ける",
      running(enough).map((s, i) => (i === 5 ? { ...s, time: undefined } : s)),
      "読めない",
    ],
    ["NaNになる", [...running(3), at(Number.NaN)], "読めない"],
    [
      "1から1.05へ進んだだけで止まる",
      [at(1), ...Array.from({ length: 20 }, () => at(1.05))],
      "進まない",
    ],
    [
      "進んだ後に止まる",
      [...running(enough - 1), at(6), at(6), at(6)],
      "進まない",
    ],
    [
      "最後の標本で停止案内が出る",
      [...running(enough), at(7, { guide: true, dialog: true, held: true })],
      "停止ダイアログ",
    ],
    [
      "別の戦闘に入れ替わる",
      [...running(5), at(4, { run: "run-2" })],
      "別の戦闘",
    ],
    ["戦闘を特定できない", running(enough).map((s) => ({ ...s, run: null })), "特定"],
    ["時間が戻る", [...running(5), at(1)], "戻った"],
    [
      "紹介以外の理由で止まる",
      [...running(3), at(2, { held: true }), at(2, { held: true })],
      "紹介以外",
    ],
    ["戦闘が終わっている", [...running(3), at(3, { phase: "defeat" })], "続いていない"],
    ["戦闘画面ではない", [...running(3), at(3, { screen: "result" })], "戦闘画面"],
  ])("%s場合は、増やしても合格にならない不合格にする", (_label, samples, reason) => {
    const verdict = judgeBattleWatch(samples as never);
    expect(verdict).toMatchObject({ ok: false, final: true });
    expect(verdict.reason).toContain(reason);
  });
  it("会敵の紹介で止まる間は停止に数えず、閉じた後に動き直すまで合格にしない", () => {
    const intro = { intro: true, dialog: true, held: true };
    const shown = [
      ...running(enough),
      at(6, intro),
      at(6, intro),
      at(6, intro),
    ];
    expect(judgeBattleWatch(shown)).toMatchObject({ ok: false, final: false });
    expect(judgeBattleWatch([...shown, ...running(3, 6)])).toMatchObject({
      ok: false,
      final: false,
    });
    expect(judgeBattleWatch([...shown, ...running(4, 6)])).toMatchObject({
      ok: true,
    });
  });
  it("案内を閉じた後は、閉じる前と同じ戦闘の続きであることを求める", () => {
    const after = at(8, { guide: true, dialog: true, held: true });
    const options = { after, advances: 6 };
    expect(judgeBattleWatch(running(7, 8), options)).toMatchObject({ ok: true });
    expect(judgeBattleWatch(running(7, 2), options).reason).toContain("戻った");
    expect(
      judgeBattleWatch(
        running(7, 8).map((s) => ({ ...s, run: "run-2" })),
        options,
      ).reason,
    ).toContain("別の戦闘");
    expect(
      judgeBattleWatch(
        Array.from({ length: 6 }, () => at(8)),
        options,
      ).reason,
    ).toContain("進まない");
  });
  it("案内を読む間は、時間が読めて、まったく進まないことを求める", () => {
    const held = (time: number | null) =>
      at(time, { guide: true, dialog: true, held: true });
    expect(judgeBattleHold([held(3), held(3), held(3)])).toBeNull();
    expect(judgeBattleHold([held(null), held(null), held(null)])).toContain(
      "読めない",
    );
    expect(judgeBattleHold([held(3), held(3), held(3.05)])).toContain("進んで");
    expect(judgeBattleHold([held(3), held(3), at(3)])).toContain("表示され続け");
  });
});

describe("P1-4 画面からの採取", () => {
  /** 決めた標本を順に返し、尽きたら最後の標本を返し続けるページ。 */
  const pageOf = (samples: unknown[]) => {
    const pressed = vi.fn(async () => {});
    let index = 0;
    return {
      pressed,
      page: {
        evaluate: vi.fn(
          async () => samples[Math.min(index++, samples.length - 1)],
        ),
        locator: () => ({ click: pressed }),
        waitForTimeout: vi.fn(async () => {}),
      } as never,
    };
  };
  it("進み続ける戦闘は合格し、紹介だけを閉じる", async () => {
    const intro = at(2, { intro: true, dialog: true, held: true });
    const { page, pressed } = pageOf([
      ...running(3),
      intro,
      ...running(enough + 3, 2),
    ]);
    expect(await watchBattle(page)).toMatchObject({ source: "world", from: 1 });
    expect(pressed).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["時間が読めないまま", [at(null)], "読めない"],
    ["微増の後に止まったまま", [at(1), at(1.05)], "進まない"],
    ["停止案内が出たまま", [at(1), at(1, { guide: true })], "停止ダイアログ"],
    [
      "紹介が閉じないまま",
      [at(1), at(1, { intro: true, dialog: true, held: true })],
      "足りない",
    ],
  ])("%sなら、時間切れを待っても合格にしない", async (_label, samples, reason) => {
    const { page } = pageOf(samples);
    await expect(watchBattle(page)).rejects.toThrow(reason);
  });
  it("案内を閉じても戦闘が再開しなければ不合格にする", async () => {
    const held = at(3, { guide: true, dialog: true, held: true });
    const after = await holdBattle(pageOf([held]).page);
    await expect(
      watchBattle(pageOf([at(3)]).page, { after, advances: 6 }),
    ).rejects.toThrow("進まない");
  });
});

describe("P1-6 固有スキルの判定", () => {
  /** 段階2の威力は40・半径3、通常攻撃は14。 */
  const NUMBERS = {
    id: "tatara",
    attack: 14,
    damage: [20, 40, 60],
    radius: [2.5, 3, 4],
    delay: BUDDY_COMBAT.castDuration.tatara,
  };
  const button = (state: string, stage: number) => ({
    hidden: false,
    state,
    stage,
    text: state === "active" ? "発動" : state === "unavailable" ? "—" : String(stage),
    disabled: state !== "ready",
  });
  type Foe = { id: number; hp: number; distance?: number; seen?: boolean };
  const sample = (extra: any = {}, enemies: Foe[] = [{ id: 1, hp: 100 }]) => ({
    run: "run-1",
    time: 19.9,
    screen: "battle",
    intro: false,
    button: button("ready", 2),
    enemies: enemies.map((e) => ({ distance: 1, seen: true, ...e })),
    ...extra,
    buddy: {
      id: "tatara",
      visible: true,
      startedAt: -1,
      stage: 0,
      lastSkillAt: -1,
      lastAttackAt: 5,
      chargeFrom: 4,
      charge: 2,
      ...extra.buddy,
    },
  });
  const casting = { startedAt: 20, stage: 2, charge: 0, chargeFrom: 20 };
  /** 押す前 → 発動 → 着弾の直前 → 着弾の直後。敵の並びは後ろの3つに渡す。 */
  const cast = (
    atCast: Foe[],
    before: Foe[],
    after: Foe[],
    { landed = {}, ...changes }: any = {},
  ) => {
    const busy = { button: button("active", 0) };
    return [
      sample({}, atCast),
      sample({ ...busy, time: 20.02, buddy: { ...casting, ...changes } }, atCast),
      sample({ ...busy, time: 20.62, buddy: { ...casting, ...changes } }, before),
      sample(
        {
          ...busy,
          time: 20.66,
          buddy: { ...casting, lastSkillAt: 20.65, ...changes, ...landed },
        },
        after,
      ),
    ];
  };
  const foe = (hp: number, extra: Partial<Foe> = {}) => ({ id: 1, hp, ...extra });
  const judge = (samples: unknown) =>
    judgeSkillUse(samples as never, NUMBERS) as any;

  it("発動から着弾までの体力を比べ、技の威力どおり減った範囲内の敵だけを認める", () => {
    expect(judge(cast([foe(100)], [foe(100)], [foe(60)]))).toMatchObject({
      used: true,
      startedAt: 20,
      stage: 2,
      hits: [{ id: 1, loss: 40 }],
      reason: null,
    });
    // 着弾より前に減った分は、技の効果に数えない。
    expect(judge(cast([foe(100)], [foe(60)], [foe(60)])).hits).toEqual([]);
    // 減ったが、技の威力ではない。
    expect(judge(cast([foe(100)], [foe(100)], [foe(90)])).hits).toEqual([]);
  });
  it.each([
    ["発動した時から範囲外", { distance: 3.5 }, { distance: 3.5 }],
    ["着弾の時に範囲外", {}, { distance: 3.5 }],
    ["着弾の直前に範囲へ入った", { distance: 9 }, {}],
    ["射線が通らない", { seen: false }, { seen: false }],
    ["射線を測れていない", { seen: undefined }, { seen: undefined }],
  ])("K1 %s敵の体力が減っても、効果と認めない", (_label, early, late) => {
    const verdict = judge(
      cast([foe(100, early)], [foe(100, late)], [foe(60, late)]),
    );
    expect(verdict.hits).toEqual([]);
    expect(verdict.reason).toContain("敵がいない");
  });
  it("K2 標本から消えた敵は件数だけを残し、効果に数えない", () => {
    expect(judge(cast([foe(40)], [foe(40)], []))).toMatchObject({
      used: true,
      hits: [],
      vanished: 1,
    });
  });
  it("K3 途中で相棒か戦闘が入れ替わった標本は、体力が減っていても認めない", () => {
    const samples = cast([foe(100)], [foe(100)], [foe(60)]);
    for (const index of [1, 2, 3]) {
      const other = structuredClone(samples);
      other[index].buddy.id = "yosuga";
      expect(judge(other)).toMatchObject({ used: false });
      const battle = structuredClone(samples);
      battle[index].run = "run-2";
      expect(judge(battle)).toMatchObject({ used: false });
    }
  });
  it("発動していない・着弾を採れていない・チャージが減らない標本は認めない", () => {
    const idle = [foe(100)];
    expect(judge([sample(), sample()])).toMatchObject({ used: false });
    expect(judge(cast(idle, idle, idle).slice(0, 3)).reason).toContain("着弾");
    expect(judge(cast(idle, idle, [foe(60)], { charge: 2 }))).toMatchObject({
      used: false,
    });
    expect(judge(cast(idle, idle, [foe(60)], { chargeFrom: 4 }))).toMatchObject({
      used: false,
    });
    expect(judge(cast(idle, idle, [foe(60)], { stage: 0 }))).toMatchObject({
      used: false,
    });
    expect(judge([{ run: "run-1", enemies: [] }])).toMatchObject({ used: false });
  });
  it("着弾と同じ区間の通常攻撃1発を、スキルの効果と取り違えない", () => {
    const attack = { landed: { lastAttackAt: 20.65 } };
    const hits = (hp: number) =>
      judge(cast([foe(100)], [foe(100)], [foe(hp)], attack)).hits;
    expect(hits(86)).toEqual([]);
    expect(hits(60)).toHaveLength(1);
    expect(hits(46)).toHaveLength(1);
  });
  it.each([
    ["K5 発動より前の着弾", 20.64, 19, "着弾時間と合わない"],
    ["K6 発動の直後の着弾", 20, 20.02, "着弾時間と合わない"],
    ["遅すぎる着弾", 20.62, 21.4, "着弾時間と合わない"],
    ["直前の標本より前の着弾", 20.66, 20.65, "標本の間"],
    ["時間を読めない標本", undefined, 20.65, "標本の間"],
  ])("%sは、体力が減っていても認めない", (_label, time, lastSkillAt, reason) => {
    const samples = cast([foe(100)], [foe(100)], [foe(60)], {
      landed: { lastSkillAt },
    });
    samples[2].time = time as number;
    samples[3].time = Math.max(20.7, lastSkillAt);
    const verdict = judge(samples);
    expect(verdict.used).toBe(false);
    expect(verdict.reason).toContain(reason);
  });
  it.each([2, 3])("K7 着弾までの%i番目の標本で発動が入れ替われば認めない", (index) => {
    const samples = cast([foe(100)], [foe(100)], [foe(60)]);
    samples[index].buddy.startedAt = 20.3;
    expect(judge(samples).reason).toContain("発動が入れ替わった");
  });

  /** 着弾の後、溜め直して使えるようになるまで。 */
  const after = (time: number, state: string, extra: any = {}) =>
    sample({
      time,
      button: button(state, state === "ready" ? 1 : 0),
      ...extra,
      buddy: {
        ...casting,
        lastSkillAt: 20.65,
        charge: state === "ready" ? 1 : 0,
        ...extra.buddy,
      },
    });
  const landed = () => cast([foe(100)], [foe(100)], [foe(60)]);
  const recharged = () => [
    ...landed(),
    after(21, "cooldown"),
    after(24, "cooldown"),
    after(27.9, "cooldown"),
    after(28, "ready"),
  ];
  const recharge = (samples: unknown) =>
    judgeRecharge(
      samples as never,
      { run: "run-1", startedAt: 20 } as never,
      "tatara",
    ) as any;
  it.each([
    ["最初の標本より前", 20.01, 20.02, false],
    ["発動直前の標本より前", 20.01, 20.02, true],
    ["発動直前の標本と同時", 20, 20.02, false],
    ["発動直後の標本より後", 19.9, 19.99, false],
  ] as const)("K16 発動時刻が%sなら、着弾も再使用も認めない", (_label, before, castTime, earlier) => {
    const samples = recharged();
    samples[0].time = before;
    samples[1].time = castTime;
    if (earlier) samples.unshift(sample());
    const reason = expect.stringContaining("発動時刻");
    expect.soft(judge(samples)).toMatchObject({ used: false, reason });
    expect.soft(recharge(samples)).toMatchObject({ ok: false, final: true, reason });
  });
  it("発動直後の標本と同時の発動と、1フレーム遅れの表示を認める", () => {
    const samples = recharged();
    samples.splice(1, 0, sample({ time: 20, buddy: casting }));
    expect(judge(samples).hits).toEqual([{ id: 1, loss: 40 }]);
    expect(recharge(samples)).toEqual({ ok: true, readyAfter: 8 });
  });
  it("発動から再使用できるまで、全部の標本が同じ発動の溜め直しなら認める", () => {
    expect(recharge(recharged())).toEqual({ ok: true, readyAfter: 8 });
    // まだ溜まっていないだけなら、待てば合格になり得る。
    expect(recharge(recharged().slice(0, -1))).toMatchObject({
      ok: false,
      final: false,
    });
  });
  it.each([
    ["K8 別の戦闘に替わった", { run: "run-2" }, "入れ替わった"],
    ["K9 別の相棒に替わった", { buddy: { id: "yosuga" } }, "入れ替わった"],
    ["もう一度発動した", { buddy: { startedAt: 24 } }, "入れ替わった"],
    ["K11 一度だけ使用可能に戻った", { button: button("ready", 1) }, "8秒"],
    ["K12 操作できない表示になった", { button: button("unavailable", 0) }, "使えない状態"],
    ["ボタンが消えた", { button: { ...button("cooldown", 0), hidden: true } }, "消えた"],
    ["時間を読めない", { time: undefined }, "時間"],
  ])("待つ途中の1つの標本だけ%s時は、最後が使用可能でも不合格にする", (_label, change, reason) => {
    const samples = recharged();
    samples[5] = after(24, "cooldown", change);
    expect(recharge(samples)).toMatchObject({ ok: false, final: true });
    expect(recharge(samples).reason).toContain(reason);
  });
  it("発動しても使用可能の表示が続く時と、会敵の紹介で止まった時を分ける", () => {
    const stale = recharged();
    for (const index of [1, 2, 3]) stale[index].button = button("ready", 2);
    expect(recharge(stale).reason).toContain("使用可能の表示のまま");
    // 紹介の間は戦闘ごと止まり、操作できない表示になる。
    const paused = recharged();
    paused[5] = after(24, "unavailable", { intro: true });
    expect(recharge(paused)).toMatchObject({ ok: true });
  });

  describe("操作から再使用までの検査", () => {
    /** 読取りの種類ごとに、決めた標本を返すページ。押せた後だけ、溜め直しの状態になる。 */
    const skillPage = (takes: unknown[][]) => {
      let fired = false;
      const queue = [...takes];
      const page = {
        evaluate: vi.fn(async (read: unknown, arg?: unknown) => {
          if (arg === "tatara") return NUMBERS;
          if (read === readSkill) return fired ? after(21, "cooldown") : sample();
          if (String(read).includes("skillSamples.splice"))
            return queue.shift() ?? [];
        }),
        locator: () => ({ isVisible: async () => false }),
        keyboard: { press: vi.fn(async () => {}) },
        waitForTimeout: vi.fn(async () => {}),
      };
      return { page: page as never, fire: () => void (fired = true) };
    };
    it("押せて、着弾し、溜め直した時だけ合格する", async () => {
      const { page, fire } = skillPage([landed(), recharged().slice(4)]);
      expect(
        await expectBuddySkillInWorld(page, { press: async () => fire() }),
      ).toMatchObject({ hits: 1, expectedLoss: 40, readyAgainAfter: 8 });
    });
    it("K13 途中の離脱を次の成功で取り消さない", async () => {
      const bad = landed();
      bad[2].screen = "result";
      const { page, fire } = skillPage([bad, [], landed(), recharged().slice(4)]);
      await expect(
        expectBuddySkillInWorld(page, { press: async () => fire() }),
      ).rejects.toThrow("戦闘画面");
    });
    it("K13 採取停止時に届いた画面離脱も両版で検出する", async () => {
      const world = skillPage([landed(), recharged().slice(4), [after(28.1, "ready", { screen: "result" })]]);
      await expect(
        expectBuddySkillInWorld(world.page, { press: async () => world.fire() }),
      ).rejects.toThrow("戦闘画面");
      const screen = skillPage([[...shown, view(9, "ready", 1)], [{ ...view(9.1, "ready", 1), screen: "result" }]]);
      await expect(
        expectBuddySkillOnScreen(screen.page, { press: async () => screen.fire() }),
      ).rejects.toThrow("戦闘画面");
    });
    it("K10 ボタン操作が失敗したら、状態が変わっていても効果ありにしない", async () => {
      const { page } = skillPage([landed(), landed(), landed()]);
      await expect(
        expectBuddySkillInWorld(page, {
          press: async () => {
            throw Error("覆われていて押せない");
          },
        }),
      ).rejects.toThrow("操作失敗 → 操作失敗 → 操作失敗");
    });
    it("着弾の後に別の戦闘へ替わったら、検査全体を不合格にする", async () => {
      const rest = recharged()
        .slice(4)
        .map((s) => ({ ...s, run: "run-2" }));
      const { page, fire } = skillPage([landed(), rest]);
      await expect(
        expectBuddySkillInWorld(page, { press: async () => fire() }),
      ).rejects.toThrow("入れ替わった");
    });
  });
  it("射線の通る敵が範囲の中にいて、相棒が見えている時だけ押す", () => {
    expect(enemyInReach(sample(), 3)).toBe(true);
    expect(enemyInReach(sample(), 1)).toBe(false);
    expect(enemyInReach(sample({ buddy: { visible: false } }), 3)).toBe(false);
    expect(enemyInReach(sample({}, [foe(100, { seen: false })]), 3)).toBe(false);
  });

  const view = (
    at: number,
    state: string,
    stage: number,
    text = "",
    name = "タタラ",
  ) => ({
    at,
    screen: "battle",
    button: {
      hidden: false,
      state,
      stage,
      text: text || String(stage),
      disabled: state !== "ready",
      label: `${name}の固有スキル 烈火掌 段階${stage}/3`,
    },
  });
  const shown = [
    view(0, "ready", 1),
    view(0.2, "active", 0, "発動"),
    view(1, "cooldown", 0),
  ];
  it.each([
    ["K13 戦闘画面を離れる", { screen: "result" }, {}, "戦闘画面"],
    ["K13 紹介中に戦闘画面を離れる", { screen: "result", intro: true }, {}, "戦闘画面"],
    ["K13 紹介中にボタンが消える", { intro: true }, { hidden: true }, "消えた"],
    ["K14 待機中に段階2で操作可能", {}, { stage: 2, text: "2", disabled: false }, "操作可否"],
    ["K14 待機中に段階だけ上がる", {}, { stage: 2, text: "2" }, "操作可否"],
    ["K14 待機中に操作可能", {}, { disabled: false }, "操作可否"],
    ["K15 待機中に再発動", {}, button("active", 0), "再発動"],
    ["K15 待機中に発動の文字だけ復活", {}, { text: "発動" }, "操作可否"],
  ] as const)("%sなら、両版とも途中の1標本で不合格にする", (_label, change, fields, reason) => {
    const world = recharged();
    Object.assign(world[5], change);
    Object.assign(world[5].button, fields);
    expect.soft(recharge(world)).toMatchObject({
      ok: false, final: true, reason: expect.stringContaining(reason),
    });
    const middle = { ...view(4, "cooldown", 0), ...change };
    Object.assign(middle.button, fields);
    const screen = [...shown, middle, view(6, "cooldown", 0), view(9, "ready", 1)];
    expect.soft(judgeSkillScreen(screen, "タタラ")).toContain(reason);
  });
  it("両版とも同じ発動・復帰の連続表示は認め、復帰後の逆戻りを認めない", () => {
    const world = [...recharged(), after(28.1, "ready")];
    const screen = [shown[0], shown[1], view(0.5, "active", 0, "発動"),
      shown[2], view(9, "ready", 1), view(9.1, "ready", 1)];
    expect(recharge(world)).toEqual({ ok: true, readyAfter: 8 });
    expect(judgeSkillScreen(screen, "タタラ")).toBeNull();
    expect(recharge([...world, after(28.2, "cooldown")])).toMatchObject({ ok: false, final: true });
    expect(judgeSkillScreen([...screen, view(9.2, "cooldown", 0)], "タタラ")).toContain("逆戻り");
  });
  it("発動より前の待機と、着弾前の画面離脱も見逃さない", () => {
    const world = landed();
    world[2].screen = "result";
    expect(judge(world)).toMatchObject({ used: false });
    const screen = [shown[0], view(0.1, "cooldown", 0), ...shown.slice(1), view(9, "ready", 1)];
    expect(judgeSkillScreen(screen, "タタラ")).toContain("発動の表示");
  });
  it("配信版の表示は、使用可能→発動→再使用待ち→再使用可能の順を求める", () => {
    const ready = view(9, "ready", 1);
    expect(judgeSkillScreen([...shown, ready], "タタラ")).toBeNull();
    expect(judgeSkillScreen(shown, "タタラ")).toContain("戻らない");
    expect(judgeSkillScreen([shown[0], shown[2], ready], "タタラ")).toContain(
      "発動の表示",
    );
    expect(judgeSkillScreen([shown[0], shown[1], ready], "タタラ")).toContain(
      "再使用待ち",
    );
    expect(judgeSkillScreen(shown.slice(1), "タタラ")).toContain("押す前");
    expect(judgeSkillScreen(shown, "ヨスガ")).toContain("別の相棒");
  });
  it.each([
    ["K11 発動の直後に一度だけ使用可能へ戻った", view(1.5, "ready", 1), "8秒"],
    ["K12 待つ間に操作できない表示が出た", view(1.5, "unavailable", 0, "—"), "使えない状態"],
  ])("%s表示は、その後8秒待っていても不合格にする", (_label, middle, reason) => {
    const samples = [...shown, middle, view(2, "cooldown", 0), view(9, "ready", 1)];
    expect(judgeSkillScreen(samples, "タタラ")).toContain(reason);
  });
  it("会敵の紹介で止まっている間の表示は、待ち時間の状態に数えない", () => {
    const paused = { ...view(1.5, "unavailable", 0, "—"), intro: true };
    expect(
      judgeSkillScreen([...shown, paused, view(9, "ready", 1)], "タタラ"),
    ).toBeNull();
  });
  it.each([1, 2, 3])("K3 %i番目の標本から別の相棒の表示になれば不合格にする", (from) => {
    const samples = [...shown, view(9, "ready", 1)].map((s, i) =>
      i < from
        ? s
        : view(s.at, s.button.state, s.button.stage, s.button.text, "ヨスガ"),
    );
    expect(judgeSkillScreen(samples, "タタラ")).toContain("別の相棒");
  });
  it.each([
    [3, false],
    [7.2, false],
    [8, false],
    [8.1, true],
    [8.2, true],
  ])("K4 発動0.2秒・使用可能%s秒の表示を、8秒の溜め直しと認めるか: %s", (at, ok) => {
    const verdict = judgeSkillScreen([...shown, view(at, "ready", 1)], "タタラ");
    if (ok) expect(verdict).toBeNull();
    else expect(verdict).toContain("8秒");
  });
});

describe("P1-6 本番ビルドの識別", () => {
  let root = "";
  const put = (file: string, text: string) => {
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  const COMMIT = "a".repeat(40);
  const at = (sha: string) => () => sha;
  const verify = (sha = COMMIT) => verifyBuildIdentity(root, at(sha));
  /** Viteが呼ぶ順に、記録用プラグインだけを動かす。 */
  const build = ({
    isProduction = true,
    outDir = "dist",
    error = undefined as unknown,
    head = COMMIT,
  } = {}) => {
    const plugin = buildIdentityPlugin(at(head));
    plugin.configResolved({ root, base: "/", isProduction, build: { outDir } });
    plugin.buildStart();
    plugin.closeBundle.handler(error);
  };
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "swarm-build-"));
    put("src/client/app.ts", "export const a = 1;");
    put("index.html", "<title>source</title>");
    put("dist/index.html", "<title>built</title>");
    put("dist/assets/app.js", "const a=1;");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("今のソースから作った本番ビルドだけを受け付け、配信物には何も足さない", () => {
    build();
    const identity = verify();
    expect(Object.keys(identity.files)).toEqual([
      "/assets/app.js",
      "/index.html",
    ]);
    expect(readFileSync(join(root, "dist/index.html"), "utf8")).toBe(
      "<title>built</title>",
    );
  });
  it.each([
    ["記録が無い", () => {}, "記録がありません"],
    ["開発用のビルド", () => build({ isProduction: false }), "本番用"],
    [
      "ビルドの後にソースが変わった",
      () => {
        build();
        put("src/client/app.ts", "export const a = 2;");
      },
      "今のソース",
    ],
    [
      "ビルドの後にソースが増えた",
      () => {
        build();
        put("src/client/new.ts", "");
      },
      "今のソース",
    ],
    [
      "distが差し替わった",
      () => {
        build();
        put("dist/assets/app.js", "const a=2;");
      },
      "記録と一致しません",
    ],
    [
      "distに余分なファイルがある",
      () => {
        build();
        put("dist/assets/old.js", "");
      },
      "記録と一致しません",
    ],
    [
      "開発用の処理が残っている",
      () => {
        put("dist/assets/app.js", "window.__playtest=1");
        build();
      },
      "開発用の処理",
    ],
    [
      "作り直しに失敗した",
      () => {
        build();
        build({ error: Error("failed") });
      },
      "記録がありません",
    ],
  ])("%s場合は、ブラウザを開く前に止める", (_label, prepare, reason) => {
    prepare();
    expect(() => verify()).toThrow(reason);
  });
  it("I1 ビルドの後にコミットが変わった時と、Git履歴が無い時は、ソースが同じでも拒否する", () => {
    build();
    expect(() => verify("b".repeat(40))).toThrow("コミットを照合できません");
    // このフォルダーにはGit履歴が無い。両方とも「不明」で一致しても合格にしない。
    expect(() => verifyBuildIdentity(root)).toThrow("コミットを照合できません");
    const unknown = "unknown (not a git checkout)";
    build({ head: unknown });
    expect(() => verify(unknown)).toThrow("コミットを照合できません");
  });
  it("dist以外への出力では、記録を書き換えない", () => {
    build();
    const before = readFileSync(join(root, IDENTITY_FILE), "utf8");
    build({ outDir: "dist-pages" });
    expect(readFileSync(join(root, IDENTITY_FILE), "utf8")).toBe(before);
  });
  it("同じポートで別の内容が配信されていれば拒否する", async () => {
    build();
    const target = productionTarget(
      "http://127.0.0.1:4173",
      verify().files,
    );
    const serve = (text: string, status = 200) =>
      vi.fn(async () => new Response(text, { status }));
    await expect(
      verifyServedEntry(target, serve("<title>built</title>") as never),
    ).resolves.toBeUndefined();
    await expect(
      verifyServedEntry(
        target,
        serve('<script src="/@vite/client"></script>') as never,
      ),
    ).rejects.toThrow("一致しません");
    await expect(
      verifyServedEntry(
        target,
        vi.fn(async () => {
          throw Error("refused");
        }) as never,
      ),
    ).rejects.toThrow("接続できません");
  });
});
