import { afterEach, describe, expect, it, vi } from "vitest";
import { maxHp, useMedkit } from "../src/shared/solo-progression";
import { resetTargets } from "../src/shared/training";
import type { Input } from "../src/shared/game";
import { TARGETS } from "../src/shared/training";
import {
  SAMPLE_DROP_ID,
  TUTORIAL_KILL_TARGETS,
  TUTORIAL_PLAYER,
  clearTutorialLoot,
  createTutorialWorld,
  placeKillTargets,
  placeSampleDrop,
  prepareTutorialHealth,
  stepTutorial,
} from "../src/shared/tutorial";
import {
  HIT_GOAL,
  KILL_GOAL,
  LOOK_GOAL_DEG,
  MOVE_GOAL_M,
  NUDGE_AFTER_S,
  PICKUP_HINT_AFTER_S,
  SKIP_AFTER_S,
  STEP_CUTIN_S,
  TUTORIAL_COURSES,
  TUTORIAL_STEPS,
  TutorialRun,
  lineSeconds,
  type TutorialAction,
} from "../src/client/tutorial-run";
import { TutorialVoice } from "../src/client/tutorial-voice";
import type { Sound } from "../src/client/audio";
import {
  TUTORIAL_FLAGS_KEY,
  clearTutorialSession,
  hasOperationFlag,
  markOperationFlag,
} from "../src/client/tutorial-flags";

const idle = (): Input => ({ mx: 0, mz: 0, yaw: 0, pitch: 0, seq: 0 });
const said = (actions: TutorialAction[]) =>
  actions.flatMap((a) => (a.type === "say" ? [a.id] : []));
const achieved = (actions: TutorialAction[]) =>
  actions.flatMap((a) => (a.type === "achievement" ? [a.operation] : []));

describe("tutorial world (W2)", () => {
  it("starts on the training range with durable targets and no loot", () => {
    const w = createTutorialWorld();
    expect(w.training).toBe(true);
    expect(w.enemies).toHaveLength(TARGETS.length);
    stepTutorial(w, idle(), "practice");
    expect(w.rewards).toEqual({});
    expect(w.drops).toEqual([]);
    expect(w.pending[TUTORIAL_PLAYER]).toEqual([]);
  });
  it("restores practice targets but lets kill targets stay down", () => {
    const w = createTutorialWorld();
    w.enemies[0].hp = 0;
    stepTutorial(w, idle(), "practice");
    expect(w.enemies).toHaveLength(TARGETS.length);
    placeKillTargets(w);
    expect(w.enemies).toHaveLength(TUTORIAL_KILL_TARGETS);
    expect(w.enemies.every((e) => e.hp < 1000)).toBe(true);
    w.enemies[0].hp = 0;
    stepTutorial(w, idle(), "kill");
    expect(w.enemies).toHaveLength(TUTORIAL_KILL_TARGETS - 1);
    // 撃破で落ちた物は残さない。
    expect(w.drops).toEqual([]);
  });
  it("lets the soldier collect only the sample weapon, never as a reward", () => {
    const w = createTutorialWorld();
    placeSampleDrop(w);
    expect(w.drops.map((d) => d.id)).toEqual([SAMPLE_DROP_ID]);
    const drop = w.drops[0];
    const p = w.players[0];
    p.x = drop.x;
    p.z = drop.z;
    stepTutorial(w, idle(), "drop");
    expect(w.pending[TUTORIAL_PLAYER]).toHaveLength(1);
    expect(w.drops).toEqual([]);
    expect(w.rewards).toEqual({});
    stepTutorial(w, idle(), "practice");
    expect(w.pending[TUTORIAL_PLAYER]).toEqual([]);
    placeSampleDrop(w);
    clearTutorialLoot(w);
    expect(w.drops).toEqual([]);
    expect(w.pending[TUTORIAL_PLAYER]).toEqual([]);
  });
});

function runTo(index: number) {
  const run = new TutorialRun(() => 0);
  const w = createTutorialWorld();
  run.begin();
  while (run.index < index) apply(run, w, skipNow(run));
  return { run, w };
}
function apply(
  run: TutorialRun,
  w: ReturnType<typeof createTutorialWorld>,
  a: TutorialAction[],
) {
  for (const action of a)
    if (action.type === "arena") {
      if (action.arena === "kill") placeKillTargets(w);
      else if (action.arena === "drop") placeSampleDrop(w);
      else if (action.arena === "health") prepareTutorialHealth(w);
      else resetTargets(w);
    }
  return a;
}
/** テスト用: 10秒待って「この手順を飛ばす」（T10 は「次へ」）。 */
function skipNow(run: TutorialRun) {
  run.elapsed = SKIP_AFTER_S;
  return run.step.id === "T10" ? run.next() : run.skip();
}
const finishCutin = (
  run: TutorialRun,
  w: ReturnType<typeof createTutorialWorld>,
) => run.observe(w, 0, STEP_CUTIN_S);

describe("tutorial run (W3)", () => {
  it("defines the 12 steps of the proposal", () => {
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual([
      "T0",
      "T1",
      "T2",
      "T3",
      "T4",
      "T5",
      "T6",
      "T7",
      "T8",
      "T9",
      "T10",
      "T11",
    ]);
  });
  it("opens without a cut-in, holds the attained step, and advances once on the clock", () => {
    const run = new TutorialRun(() => 0);
    const w = createTutorialWorld();
    expect(said(run.begin())).toEqual(["tut-intro", "tut-move"]);
    expect(run.step.id).toBe("T1");
    expect(run.cutinTitle).toBeUndefined();
    run.observe(w, 0, 0.1);
    w.players[0].z -= MOVE_GOAL_M / 2;
    run.observe(w, 0, 0.1);
    expect(run.text("pc")).toContain(`${MOVE_GOAL_M / 2}/${MOVE_GOAL_M}m`);
    w.players[0].z -= MOVE_GOAL_M / 2 + 0.1;
    const done = run.observe(w, 0, 0.1);
    expect(said(done)).toEqual(["tut-ack-1"]);
    expect(run.step.id).toBe("T1");
    expect(run.cutinTitle).toBe("移動");
    expect(run.waitingForNext).toBe(true);
    const progress = run.progress;
    w.players[0].z -= 20;
    expect(run.observe(w, Math.PI, STEP_CUTIN_S - 0.05)).toEqual([]);
    expect(run.progress).toBe(progress);
    expect(run.skip()).toEqual([]);
    expect(said(run.observe(w, Math.PI, 0.1))).toEqual(["tut-look"]);
    expect(run.step.id).toBe("T2");
    expect(run.cutinTitle).toBeUndefined();
    expect(run.waitingForNext).toBe(false);
    expect(run.observe(w, Math.PI, 0.1)).toEqual([]);
  });
  it("counts look rotation, hits, reload, swap, dodge and jump", () => {
    const { run, w } = runTo(2);
    run.observe(w, 0, 0.1);
    run.observe(w, ((LOOK_GOAL_DEG + 1) * Math.PI) / 180, 0.1);
    finishCutin(run, w);
    expect(run.step.id).toBe("T3");
    run.observe(w, 0, 0.1);
    for (let i = 0; i < HIT_GOAL; i++)
      w.events.push({
        id: 1000 + i,
        type: "hit",
        owner: TUTORIAL_PLAYER,
        x: 0,
        y: 0,
        z: 0,
      });
    run.observe(w, 0, 0.1);
    finishCutin(run, w);
    expect(run.step.id).toBe("T4");
    const p = w.players[0];
    run.observe(w, 0, 0.1);
    p.reload = 1;
    run.observe(w, 0, 0.1);
    expect(run.step.id).toBe("T4");
    p.reload = 0;
    run.observe(w, 0, 0.1);
    finishCutin(run, w);
    expect(run.step.id).toBe("T5");
    run.observe(w, 0, 0.1);
    p.slot = 1;
    run.observe(w, 0, 0.1);
    finishCutin(run, w);
    expect(run.step.id).toBe("T6");
    run.observe(w, 0, 0.1);
    p.evade = 0.2;
    run.observe(w, 0, 0.1);
    finishCutin(run, w);
    expect(run.step.id).toBe("T7");
    run.observe(w, 0, 0.1);
    p.y = 0.5;
    run.observe(w, 0, 0.1);
    finishCutin(run, w);
    expect(run.step.id).toBe("T8");
  });
  it("needs three kills, then the sample pickup with the drop rule", () => {
    const { run, w } = runTo(8);
    run.observe(w, 0, 0.1);
    for (let i = 0; i < KILL_GOAL; i++)
      w.events.push({
        id: 2000 + i,
        type: "kill",
        owner: TUTORIAL_PLAYER,
        x: 0,
        y: 0,
        z: 0,
      });
    run.observe(w, 0, 0.1);
    apply(run, w, finishCutin(run, w));
    expect(run.step.id).toBe("T9");
    run.observe(w, 0, 0.1);
    w.pending[TUTORIAL_PLAYER] = [w.drops[0].weapon];
    const picked = run.observe(w, 0, 0.1);
    expect(said(picked)).toEqual(["tut-drop-rule"]);
    expect(run.cutinTitle).toBe("回収");
    expect(finishCutin(run, w)).toEqual([]);
    expect(run.cutinTitle).toBeUndefined();
    expect(run.waitingForNext).toBe(true);
    expect(run.step.id).toBe("T9");
    run.observe(w, 0, lineSeconds("tut-drop-rule") - STEP_CUTIN_S + 0.1);
    expect(run.step.id).toBe("T10");
  });
  it("keeps the pickup rule visible until the original automatic transition", () => {
    const { run, w } = runTo(9);
    run.observe(w, 0, 0.1);
    expect(run.pickupSecondsLeft).toBe(0);
    expect(run.text("touch")).toContain("近づいて回収");
    w.pending[TUTORIAL_PLAYER] = [w.drops[0].weapon];
    const actions = run.observe(w, 0, 0.1);
    expect(achieved(actions)).toEqual(["pickup"]);
    expect(said(actions)).toEqual(["tut-drop-rule"]);
    const duration = lineSeconds("tut-drop-rule");
    expect(run.pickupSecondsLeft).toBe(Math.ceil(duration));
    expect(run.skip()).toEqual([]);
    expect(run.next()).toEqual([]);
    expect(finishCutin(run, w)).toEqual([]);
    expect(run.cutinTitle).toBeUndefined();
    for (const device of ["pc", "touch"] as const) {
      const text = run.text(device);
      expect(text).toContain("回収完了");
      expect(text).toContain("実戦で拾った武器");
      expect(text).toContain("作戦達成後");
      expect(text).toContain("数には限り");
      expect(text).not.toContain("近づいて回収");
    }
    const remaining = duration - STEP_CUTIN_S;
    expect(run.observe(w, 0, 0)).toEqual([]);
    expect(run.pickupSecondsLeft).toBe(Math.ceil(remaining));
    expect(run.observe(w, 0, remaining - 0.01)).toEqual([]);
    expect(run.pickupSecondsLeft).toBe(1);
    expect(run.step.id).toBe("T9");
    expect(said(run.observe(w, 0, 0.02))).toEqual(["tut-recover"]);
    expect(run.pickupSecondsLeft).toBe(0);
    expect(run.step.id).toBe("T10");
    expect(run.text("touch")).toContain("救急箱");
  });
  function cuePlayer() {
    const heard: string[] = [];
    let finish: () => void = () => {};
    const sound = {
      context: {},
      playTutorialVoice(clip: { id: string }, done: () => void) {
        heard.push(clip.id);
        finish = done;
        return true;
      },
      stopTutorialVoice: vi.fn(),
    };
    const voice = new TutorialVoice(sound as unknown as Sound);
    return { heard, sound, voice, finish: () => finish() };
  }
  it("only retires obsolete cues that have not started playing", () => {
    const { heard, sound, voice, finish } = cuePlayer();
    voice.say("tut2-stage-gate", "tut2-stage-shadow", "tut-kill", "tut-ack-1");
    voice.discardPending("tut2-stage-shadow", "tut-kill");
    expect(heard).toEqual(["tut2-stage-gate"]);
    expect(sound.stopTutorialVoice).not.toHaveBeenCalled();
    finish();
    expect(heard).toEqual(["tut2-stage-gate", "tut-ack-1"]);
  });
  it("speaks the pickup hint once if needed, never over a simultaneous pickup", () => {
    const { run, w } = runTo(9);
    expect(run.observe(w, 0, PICKUP_HINT_AFTER_S - 0.01)).toEqual([]);
    expect(said(run.observe(w, 0, 0.02))).toEqual(["tut-drop-hint"]);
    expect(run.observe(w, 0, 1)).toEqual([]);
    expect(run.waitingForNext).toBe(false);
    const fast = runTo(9);
    fast.run.observe(fast.w, 0, 0.1);
    fast.w.pending[TUTORIAL_PLAYER] = [fast.w.drops[0].weapon];
    const actions = fast.run.observe(fast.w, 0, PICKUP_HINT_AFTER_S);
    expect(said(actions)).toEqual(["tut-drop-rule"]);
    expect(achieved(actions)).toEqual(["pickup"]);
  });
  it("finishes the live pickup hint and the complete rule before any later cue", () => {
    const { heard, sound, voice, finish } = cuePlayer();
    voice.say("tut-drop-hint", "tut-nudge");
    voice.afterCurrent("tut-drop-rule");
    expect(voice.isPlaying("tut-drop-hint")).toBe(true);
    expect(heard).toEqual(["tut-drop-hint"]);
    finish();
    expect(voice.isPlaying("tut-drop-rule")).toBe(true);
    voice.say("tut-recover", "tut-medkit");
    voice.afterCurrent("tut-complete");
    expect(heard).toEqual(["tut-drop-hint", "tut-drop-rule"]);
    finish();
    expect(heard).toEqual(["tut-drop-hint", "tut-drop-rule", "tut-complete"]);
    finish();
    expect(voice.isPlaying("tut-complete")).toBe(false);
    expect(sound.stopTutorialVoice).not.toHaveBeenCalled();
  });
  it("does not replay muted guidance or advance while the game clock is paused", () => {
    const { run, w } = runTo(9);
    const sound = { context: {}, playTutorialVoice: vi.fn(() => false) };
    const voice = new TutorialVoice(sound as unknown as Sound);
    voice.say(...said(run.observe(w, 0, PICKUP_HINT_AFTER_S + 0.1)));
    w.pending[TUTORIAL_PLAYER] = [w.drops[0].weapon];
    voice.afterCurrent(...said(run.observe(w, 0, 0.1)));
    expect(sound.playTutorialVoice).toHaveBeenCalledTimes(2);
    expect(voice.isPlaying("tut-drop-rule")).toBe(false);
    const remaining = run.pickupSecondsLeft;
    for (let i = 0; i < 180; i++) expect(run.observe(w, 0, 0)).toEqual([]);
    expect(run.pickupSecondsLeft).toBe(remaining);
    expect(run.text("touch")).toContain("回収完了");
    voice.resume();
    expect(sound.playTutorialVoice).toHaveBeenCalledTimes(2);
    run.observe(w, 0, lineSeconds("tut-drop-rule") + 0.01);
    expect(run.step.id).toBe("T10");
  });
  it("never implies a pickup when skipping or quitting the step", () => {
    const { run, w } = runTo(9);
    run.observe(w, 0, SKIP_AFTER_S);
    expect(run.canSkip).toBe(true);
    expect(said(run.skip())).toEqual(["tut-recover"]);
    expect(run.pickupSecondsLeft).toBe(0);
    const other = runTo(9);
    other.run.observe(other.w, 0, 0.1);
    other.w.pending[TUTORIAL_PLAYER] = [other.w.drops[0].weapon];
    other.run.observe(other.w, 0, 0.1);
    expect(other.run.pickupSecondsLeft).toBeGreaterThan(0);
    expect(said(other.run.quit())).toEqual(["tut-skip"]);
    expect(other.run.pickupSecondsLeft).toBe(0);
    expect(other.run.observe(other.w, 0, 30)).toEqual([]);
  });
  it("plays both health lines and waits for a real medkit use", () => {
    const { run, w } = runTo(10);
    expect(run.manual).toBe("next");
    const second = run.observe(w, 0, lineSeconds("tut-recover") + 0.4);
    expect(said(second)).toEqual(["tut-medkit"]);
    run.observe(w, 0, lineSeconds("tut-medkit") + 1);
    expect(run.step.id).toBe("T10");
    stepTutorial(w, { ...idle(), revive: true }, "health");
    expect(w.players[0].hp).toBe(maxHp(w));
    expect(w.solo!.medkit).toBe(false);
    const cleared = run.observe(w, 0, 0.1);
    expect(achieved(cleared)).toEqual(["medkit"]);
    expect(said(cleared)).toEqual([]);
    expect(run.cutinTitle).toBe("体力");
    expect(run.manual).toBeUndefined();
    expect(run.next()).toEqual([]);
    const end = finishCutin(run, w);
    expect(said(end)).toEqual(["tut-complete"]);
    expect(end.some((a) => a.type === "complete")).toBe(true);
    expect(run.step.id).toBe("T11");
    expect(run.manual).toBe("finish");
    expect(run.done).toBe(true);
    expect(run.cutinTitle).toBeUndefined();
    expect(run.observe(w, 0, 2)).toEqual([]);
  });
  it("never repeats the previous acknowledgement", () => {
    const run = new TutorialRun(() => 0);
    const w = createTutorialWorld();
    run.begin();
    const acks: string[] = [];
    for (let i = 0; i < 3; i++) {
      run.observe(w, 0, 0.1);
      w.players[0].z -= 20;
      for (let hit = 0; hit < HIT_GOAL; hit++)
        w.events.push({
          id: 3000 + i * 10 + hit,
          type: "hit",
          owner: TUTORIAL_PLAYER,
          x: 0,
          y: 0,
          z: 0,
        });
      const a = said(run.observe(w, Math.PI, 0.1)).filter((id) =>
        id.startsWith("tut-ack"),
      );
      acks.push(...a);
      finishCutin(run, w);
    }
    expect(acks).toHaveLength(3);
    for (let i = 1; i < acks.length; i++) expect(acks[i]).not.toBe(acks[i - 1]);
  });
  it("nudges once after 20 seconds and offers a skip after 10", () => {
    const { run, w } = runTo(1);
    run.observe(w, 0, 0.1);
    expect(run.canSkip).toBe(false);
    run.observe(w, 0, SKIP_AFTER_S);
    expect(run.canSkip).toBe(true);
    expect(said(run.observe(w, 0, NUDGE_AFTER_S))).toEqual(["tut-nudge"]);
    expect(said(run.observe(w, 0, NUDGE_AFTER_S))).toEqual([]);
    expect(said(run.skip())).toEqual(["tut-look"]);
    expect(run.cutinTitle).toBeUndefined();
  });
  it("ends from the pause menu with the skip line", () => {
    const { run } = runTo(3);
    expect(said(run.quit())).toEqual(["tut-skip"]);
    expect(run.quit()).toEqual([]);
  });
  it("shows touch and PC instructions separately", () => {
    const { run } = runTo(3);
    expect(run.text("touch")).toContain("射撃ボタンを長押し");
    expect(run.text("pc")).toContain("左クリック長押し");
    expect(run.text("pc")).toContain(`0/${HIT_GOAL}`);
  });
});

describe("tutorial pickup and health regressions", () => {
  it("keeps the sample after T8 has fewer than four targets, then completes T9 through real movement and collection", () => {
    const { run, w } = runTo(8);
    // T8終了時には標的が0〜3体。旧実装では次tickでresetTargetsが武器を消した。
    w.enemies = [];
    apply(run, w, skipNow(run));
    run.observe(w, 0, 0);
    for (let i = 0; i < 20; i++) stepTutorial(w, idle(), "drop");
    expect(w.drops.map((d) => d.id)).toEqual([SAMPLE_DROP_ID]);
    expect(w.enemies).toEqual([]);
    for (let i = 0; i < 50 && w.drops.length; i++) {
      stepTutorial(w, { ...idle(), mz: 1 }, "drop");
      apply(run, w, run.observe(w, 0, 0.05));
    }
    expect(w.pending[TUTORIAL_PLAYER]).toHaveLength(1);
    expect(run.progress).toBe(1);
    apply(run, w, run.observe(w, 0, lineSeconds("tut-drop-rule") + 0.1));
    expect(run.step.id).toBe("T10");
    expect(w.rewards).toEqual({});
  });
  it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2])(
    "places a visible reachable sample ahead even at a wall (yaw %s)",
    (yaw) => {
      const w = createTutorialWorld();
      w.players[0].x = 22;
      w.players[0].z = -46;
      placeSampleDrop(w, yaw);
      const p = w.players[0],
        d = w.drops[0];
      expect(Math.hypot(d.x - p.x, d.z - p.z)).toBeCloseTo(6);
      expect(d.x).toBeGreaterThan(-23);
      expect(d.x).toBeLessThan(23);
      expect(d.z).toBeGreaterThan(-47);
      expect(d.z).toBeLessThan(23);
      for (let i = 0; i < 50 && w.drops.length; i++)
        stepTutorial(w, { ...idle(), yaw, mz: 1 }, "drop");
      expect(w.pending[TUTORIAL_PLAYER]).toHaveLength(1);
    },
  );
  it("uses real solo recovery capped at half, and a single full-health medkit without campaign spawns or rewards", () => {
    const w = createTutorialWorld();
    prepareTutorialHealth(w);
    expect(w.players[0].hp).toBe(maxHp(w) / 4);
    for (let i = 0; i < 800; i++) stepTutorial(w, idle(), "health");
    expect(w.players[0].hp).toBe(maxHp(w) / 2);
    expect(w.enemies).toHaveLength(TARGETS.length);
    expect(w.phase).toBe("battle");
    expect(w.wave).toBe(1);
    stepTutorial(w, { ...idle(), revive: true }, "health");
    expect(w.players[0].hp).toBe(maxHp(w));
    expect(w.solo!.medkit).toBe(false);
    w.players[0].hp = 20;
    expect(useMedkit(w)).toBe(false);
    expect(w.players[0].hp).toBe(20);
    expect(w.rewards).toEqual({});
    expect(w.drops).toEqual([]);
    expect(w.pending[TUTORIAL_PLAYER]).toEqual([]);
  });
});

describe("C-6 F2: training achievements", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    clearTutorialSession();
  });
  it("emits exactly one achievement action for each judged operation", () => {
    const run = new TutorialRun(() => 0);
    const w = createTutorialWorld();
    const p = w.players[0];
    run.begin();
    run.observe(w, 0, 0.1);
    p.z -= MOVE_GOAL_M + 0.1;
    expect(achieved(run.observe(w, 0, 0.1))).toEqual(["move"]);
    finishCutin(run, w);

    run.observe(w, 0, 0.1);
    expect(
      achieved(run.observe(w, ((LOOK_GOAL_DEG + 1) * Math.PI) / 180, 0.1)),
    ).toEqual(["look"]);
    finishCutin(run, w);

    run.observe(w, 0, 0.1);
    for (let i = 0; i < HIT_GOAL; i++)
      w.events.push({
        id: 1000 + i,
        type: "hit",
        owner: TUTORIAL_PLAYER,
        x: 0,
        y: 0,
        z: 0,
      });
    expect(achieved(run.observe(w, 0, 0.1))).toEqual(["fire"]);
    finishCutin(run, w);

    run.observe(w, 0, 0.1);
    p.reload = 1;
    run.observe(w, 0, 0.1);
    p.reload = 0;
    expect(achieved(run.observe(w, 0, 0.1))).toEqual(["reload"]);
    finishCutin(run, w);

    run.observe(w, 0, 0.1);
    p.slot = 1;
    expect(achieved(run.observe(w, 0, 0.1))).toEqual(["swap"]);
    finishCutin(run, w);

    run.observe(w, 0, 0.1);
    p.evade = 0.2;
    expect(achieved(run.observe(w, 0, 0.1))).toEqual(["dodge"]);
    finishCutin(run, w);

    run.observe(w, 0, 0.1);
    p.y = 0.5;
    expect(achieved(run.observe(w, 0, 0.1))).toEqual(["jump"]);

    apply(run, w, finishCutin(run, w));
    apply(run, w, run.observe(w, 0, 0.1));
    for (let i = 0; i < KILL_GOAL; i++)
      w.events.push({
        id: 2000 + i,
        type: "kill",
        owner: TUTORIAL_PLAYER,
        x: 0,
        y: 0,
        z: 0,
      });
    const killed = run.observe(w, 0, 0.1);
    expect(achieved(killed)).toEqual(["kill"]);
    apply(run, w, finishCutin(run, w));

    run.observe(w, 0, 0.1);
    w.pending[TUTORIAL_PLAYER] = [w.drops[0].weapon];
    expect(achieved(run.observe(w, 0, 0.1))).toEqual(["pickup"]);
    apply(run, w, run.observe(w, 0, lineSeconds("tut-drop-rule") + 0.1));
    expect(run.step.id).toBe("T10");

    stepTutorial(w, { ...idle(), revive: true }, "health");
    expect(achieved(run.observe(w, 0, 0.1))).toEqual(["medkit"]);
    finishCutin(run, w);
    expect(run.step.id).toBe("T11");
  });
  it("does not emit achievements for skipping or quitting", () => {
    const { run } = runTo(3);
    run.elapsed = SKIP_AFTER_S;
    expect(achieved(run.skip())).toEqual([]);
    expect(achieved(run.quit())).toEqual([]);
  });
  it("records through F1 helpers and keeps earned records after a midway exit", () => {
    const m = new Map<string, string>();
    const store = {
      m,
      getItem: (key: string) => m.get(key) ?? null,
      setItem: (key: string, value: string) => void m.set(key, value),
    };
    vi.stubGlobal("localStorage", store);
    expect(markOperationFlag("op:dodge")).toBe(true);
    expect(markOperationFlag("op:swap")).toBe(true);
    expect(hasOperationFlag("op:dodge", store)).toBe(true);
    expect(hasOperationFlag("op:swap", store)).toBe(true);
    expect(hasOperationFlag("op:move", store)).toBe(false);

    const { run } = runTo(3);
    run.elapsed = SKIP_AFTER_S;
    expect(achieved(run.skip())).toEqual([]);
    expect(achieved(run.quit())).toEqual([]);
    expect(hasOperationFlag("op:dodge", store)).toBe(true);
    expect([...m.keys()]).toEqual([TUTORIAL_FLAGS_KEY]);
  });
});

describe("C-6 F3: first-sortie short course", () => {
  it("keeps the full course unchanged and defines exactly the short course", () => {
    expect(TUTORIAL_COURSES.full).toBe(TUTORIAL_STEPS);
    expect(TUTORIAL_COURSES.first.map((step) => step.id)).toEqual([
      "T0",
      "T1",
      "T3",
      "T5",
      "T6",
      "T11",
    ]);
  });
  it("runs T1 -> T3 -> T5 -> T6 -> T11 with its own denominator", () => {
    const run = new TutorialRun(() => 0, "first");
    const w = createTutorialWorld();
    const seen: string[] = [];
    run.begin();
    seen.push(run.step.id);
    expect(run.total).toBe(5);
    while (!run.done) {
      apply(run, w, skipNow(run));
      if (seen[seen.length - 1] !== run.step.id) seen.push(run.step.id);
    }
    expect(seen).toEqual(["T1", "T3", "T5", "T6", "T11"]);
    expect(run.number).toBe(5);
    expect(run.observe(w, 0, 0)).toEqual([]);
  });
  it("prepares only the short course's existing voice lines", () => {
    const ids = new TutorialRun(() => 0, "first").voiceIds();
    for (const id of [
      "tut-intro",
      "tut-move",
      "tut-fire",
      "tut-swap",
      "tut-dodge",
      "tut-complete",
    ])
      expect(ids).toContain(id);
    for (const id of [
      "tut-look",
      "tut-reload",
      "tut-jump",
      "tut-kill",
      "tut-drop",
      "tut-drop-hint",
      "tut-recover",
      "tut-medkit",
    ])
      expect(ids).not.toContain(id);
  });
  it("records achievements through the same F2 path in the short course", () => {
    const run = new TutorialRun(() => 0, "first");
    const w = createTutorialWorld();
    run.begin();
    run.observe(w, 0, 0.1);
    w.players[0].z -= MOVE_GOAL_M + 0.1;
    expect(achieved(run.observe(w, 0, 0.1))).toEqual(["move"]);
  });
});
