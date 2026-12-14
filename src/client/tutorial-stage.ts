import "./tutorial-stage.css";
import type { Weapon } from "../shared/defs";
import { neutral } from "../shared/game";
import { maxHp, useMedkit } from "../shared/solo-progression";
import { createTrainingWorld, resetTargets } from "../shared/training";
import {
  clearTutorialLoot,
  placeKillTargets,
  placeSampleDrop,
  prepareTutorialHealth,
  stepTutorial,
  type TutorialArena,
} from "../shared/tutorial";
import { updateCooldowns } from "./hud";
import type { Controls } from "./input";
import { getMenuReducedMotion } from "./menu-effects";
import type { Renderer } from "./render";
import { markOperationFlag } from "./tutorial-flags";
import {
  TutorialRun,
  type TutorialAction,
  type TutorialStepId,
} from "./tutorial-run";
import {
  GATE_WAIT,
  GATE_WIPE,
  TutorialStageScenery,
  type TutorialZone,
} from "./tutorial-stage-scenery";
import type { TutorialVoice } from "./tutorial-voice";

const ZONES: Record<TutorialZone, { name: string; z: number }> = {
  dock: { name: "接続ドック", z: 39 },
  range: { name: "射撃レーン", z: 13 },
  movement: { name: "機動エリア", z: -10 },
  gate: { name: "仕掛けゲート", z: -18 },
  field: { name: "最終区画", z: -30 },
  finish: { name: "接続ドック", z: 38 },
};
const STEP_ZONE: Record<TutorialStepId, TutorialZone> = {
  T0: "dock",
  T1: "dock",
  T2: "dock",
  T3: "range",
  T4: "range",
  T5: "movement",
  T6: "movement",
  T7: "movement",
  T8: "field",
  T9: "field",
  T10: "field",
  T11: "finish",
};
const RANGE_TARGETS = [
  { x: 0, z: 2 },
  { x: -4, z: -3, y: 0.4 },
  { x: 4, z: -7, y: 0.85 },
  { x: -1.6, z: -12, y: 0.25 },
];
const FIELD_TARGETS = [
  { x: -5, z: -39 },
  { x: 0, z: -39 },
  { x: 5, z: -42 },
];

export class TutorialStage {
  readonly world;
  readonly run = new TutorialRun();
  private readonly scenery;
  private readonly panel: HTMLElement;
  private readonly start: HTMLButtonElement;
  private readonly skip: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly finish: HTMLButtonElement;
  private readonly title: HTMLElement;
  private readonly help: HTMLElement;
  private readonly transition: HTMLElement;
  private readonly countdown: HTMLElement;
  private readonly zoneLabel: HTMLElement;
  private readonly count: HTMLElement;
  private readonly cutin: HTMLElement;
  private readonly cutinTitle: HTMLElement;
  private readonly medkit =
    document.querySelector<HTMLButtonElement>("#revive")!;
  private readonly device = matchMedia("(pointer: coarse)").matches
    ? "touch"
    : "pc";
  private readonly events = new AbortController();
  private readonly reducedQuery = matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  private zone: TutorialZone = "dock";
  private arena: TutorialArena = "practice";
  private accumulator = 0;
  private paused = false;
  private gate?: { elapsed: number; actions: TutorialAction[] };
  private gateOpen = 0;

  constructor(
    root: HTMLElement,
    view: Renderer,
    private readonly controls: Controls,
    private readonly voice: TutorialVoice,
    weapons: Weapon[] | undefined,
    private readonly toSortie: boolean,
    onExit: (completed: boolean) => void,
  ) {
    this.world = createTrainingWorld(weapons, true);
    this.scenery = new TutorialStageScenery(view);
    root.innerHTML = `<section class="tutorial-stage-bar" data-zone="dock">
      <div class="tutorial-stage-location"><span id="tutorial-zone"></span><small id="tutorial-count"></small></div>
      <div class="tutorial-stage-instruction"><strong id="tutorial-step" role="status"></strong><span id="training-stats"></span></div>
      <div id="tutorial-transition" hidden>次は「体力」<small id="tutorial-countdown" role="timer"></small></div>
      <button id="tutorial-skip" type="button" hidden>この手順を飛ばす</button>
      <button id="tutorial-next" type="button" hidden>次へ</button>
      <button id="tutorial-finish" type="button" class="primary" hidden>${toSortie ? "出撃準備へ" : "訓練を終える"}</button>
    </section><div id="tutorial-cutin" class="tutorial-stage-cutin" role="status" aria-atomic="true" hidden>
      <strong>達成</strong><span id="tutorial-cutin-title"></span>
    </div><section id="tutorial-stage-panel" class="tutorial-stage-panel">
      <button id="training-start" class="primary" type="button">訓練を始める</button>
      <button id="training-exit" type="button">訓練を終了</button>
    </section>`;
    const find = <T extends HTMLElement>(id: string) =>
      root.querySelector<T>(`#${id}`)!;
    this.panel = find("tutorial-stage-panel");
    this.start = find("training-start");
    this.skip = find("tutorial-skip");
    this.next = find("tutorial-next");
    this.finish = find("tutorial-finish");
    this.title = find("tutorial-step");
    this.help = find("training-stats");
    this.transition = find("tutorial-transition");
    this.countdown = find("tutorial-countdown");
    this.zoneLabel = find("tutorial-zone");
    this.count = find("tutorial-count");
    this.cutin = find("tutorial-cutin");
    this.cutinTitle = find("tutorial-cutin-title");
    this.controls.ignoreUnstartedKeyRepeats = true;
    this.medkit.hidden = true;
    this.medkit.innerHTML = "<span>救急箱</span><small>1 / H</small>";
    this.medkit.setAttribute("aria-label", "救急箱で全快");
    this.place("dock");
    this.refreshBar();
    this.start.onclick = () => {
      this.paused = false;
      this.panel.hidden = true;
      this.apply(this.run.begin());
    };
    find<HTMLButtonElement>("training-exit").onclick = () => {
      this.apply(this.run.quit());
      onExit(false);
    };
    this.skip.onclick = () => this.apply(this.run.skip());
    this.next.onclick = () => this.apply(this.run.next());
    this.finish.onclick = () => onExit(true);
    this.medkit.addEventListener("pointerdown", () => this.heal(), {
      signal: this.events.signal,
    });
    this.medkit.addEventListener(
      "click",
      (event) => {
        if (event.detail === 0) this.heal();
      },
      { signal: this.events.signal },
    );
    this.start.focus({ preventScroll: true });
  }

  get playing() {
    return this.run.started && !this.run.done && !this.paused && !this.gate;
  }

  get canControl() {
    return this.playing && !this.run.waitingForNext;
  }

  private get reduced() {
    return this.reducedQuery.matches || getMenuReducedMotion();
  }

  pause() {
    if (!this.run.started || this.paused || this.run.done) return;
    this.paused = true;
    this.controls.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    this.panel.hidden = false;
    this.start.textContent = "訓練を再開";
    this.start.focus({ preventScroll: true });
  }

  heal() {
    if (this.run.step.id === "T10" && this.canControl && !document.hidden)
      useMedkit(this.world);
  }

  frame(dt: number, active: boolean) {
    const elapsed = active && !this.paused ? dt : 0;
    if (elapsed && this.gate) {
      this.gate.elapsed += elapsed;
      this.gateOpen = Math.max(
        0,
        Math.min(1, (this.gate.elapsed - GATE_WAIT) / GATE_WIPE),
      );
      if (this.gateOpen === 1) {
        const { actions } = this.gate;
        this.gate = undefined;
        this.voice.say("tut2-stage-shadow");
        this.apply(actions, "gate");
      }
    } else if (elapsed && this.playing) {
      const waiting = this.run.waitingForNext;
      const { yaw, pitch, seq } = this.controls.input;
      // 直前の回避やジャンプは終わらせる。帯の間に操作や手順の判定は行わない。
      const idle = waiting
        ? { ...neutral(), yaw, pitch, seq, cameraAim: true }
        : undefined;
      this.accumulator += elapsed;
      while (this.accumulator >= 0.05) {
        stepTutorial(
          this.world,
          idle ?? this.controls.read(),
          this.arena,
          0.05,
          this.practiceTargets(),
        );
        this.accumulator -= 0.05;
      }
      const firstTarget = this.run.step.id === "T8" && this.run.progress === 0;
      const actions = this.run.observe(this.world, yaw, elapsed);
      // すでに標的を倒せている場合、次の回収に古い案内が食い込まないようにする。
      if (firstTarget && this.run.progress > 0)
        this.voice.discardPending("tut2-stage-shadow", "tut-kill");
      if (!waiting && this.run.waitingForNext) {
        this.controls.enabled = false;
        this.controls.reset();
      }
      this.apply(actions, waiting ? "cut-in" : undefined);
    } else this.accumulator = 0;
    this.scenery.update(this.world, elapsed, this.gateOpen, this.reduced);
    this.refreshBar();
    updateCooldowns(this.world, "training", true);
  }

  private place(zone: TutorialZone) {
    this.zone = zone;
    this.accumulator = 0;
    this.controls.reset();
    this.controls.input.yaw = this.controls.input.pitch = 0;
    const player = this.world.players[0];
    Object.assign(player, {
      x: 0,
      z: ZONES[zone].z,
      y: 0,
      yaw: 0,
      pitch: 0,
      verticalSpeed: 0,
      evade: 0,
    });
    this.scenery.setZone(zone);
    this.scenery.snapPlayer(player);
    this.zoneLabel.textContent = ZONES[zone].name;
    this.zoneLabel.parentElement!.parentElement!.dataset.zone = zone;
  }

  private practiceTargets() {
    return this.zone === "range" ? RANGE_TARGETS : [];
  }

  private apply(actions: TutorialAction[], source?: "gate" | "cut-in") {
    if (!actions.length) return;
    const step = actions.find((a) => a.type === "step");
    const lines = actions.flatMap((a) =>
      a.type === "say" && a.id !== "tut-medkit" ? [a.id] : [],
    );
    for (const action of actions) {
      if (action.type === "achievement")
        markOperationFlag(`op:${action.operation}`);
    }
    if (step?.id === "T8" && source !== "gate") {
      this.place("gate");
      resetTargets(this.world, []);
      this.gate = { elapsed: 0, actions: actions.slice(actions.indexOf(step)) };
      const gateLines = [
        ...lines.filter((line) => line !== "tut-kill"),
        "tut2-stage-gate",
      ];
      if (source === "cut-in") this.voice.say(...gateLines);
      else this.voice.replace(...gateLines);
      return;
    }
    if (step && STEP_ZONE[step.id] !== this.zone)
      this.place(STEP_ZONE[step.id]);
    const arena = actions.find((a) => a.type === "arena");
    if (arena) {
      this.arena = arena.arena;
      if (this.arena === "kill") placeKillTargets(this.world, FIELD_TARGETS);
      else if (this.arena === "drop")
        placeSampleDrop(this.world, this.controls.input.yaw);
      else if (this.arena === "health") prepareTutorialHealth(this.world, []);
      else resetTargets(this.world, this.practiceTargets());
    }
    if (step?.id === "T10") lines.push("tut-medkit");
    if (step?.id === "T11" && this.toSortie) lines.push("tut2-to-sortie");
    if (!lines.length) return;
    // 回収中の発話と、遅れて始まった持ち帰りの説明は切らない。操作・進行は音声を待たない。
    if (
      (this.run.step.id === "T9" && this.run.waitingForNext) ||
      (step?.id === "T11" && this.voice.isPlaying("tut-drop-rule"))
    )
      this.voice.afterCurrent(...lines);
    else if (
      (this.run.waitingForNext && this.zone !== "field") ||
      this.run.done
    )
      this.voice.replace(...lines);
    else if (source || !step || step.id === "T1" || step.id === "T9")
      this.voice.say(...lines);
    else this.voice.replace(...lines);
  }

  private refreshBar() {
    const seconds = this.run.pickupSecondsLeft;
    this.transition.toggleAttribute("hidden", !seconds);
    if (seconds) {
      const text = this.paused ? "一時停止中" : `あと${seconds}秒で自動開始`;
      if (this.countdown.textContent !== text)
        this.countdown.textContent = text;
    }
    const [title, help = ""] = this.gate
      ? ["区画を移動", "扉が開くまでお待ちください"]
      : this.run.text(this.device).split("｜");
    if (this.title.textContent !== title) {
      this.title.textContent = title;
      if (!this.reduced && !seconds)
        this.title.animate(
          [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }],
          {
            duration: title.length * 80,
            easing: `steps(${title.length}, end)`,
          },
        );
    }
    const hp =
      this.run.step.id === "T10"
        ? `　HP ${Math.ceil(this.world.players[0].hp)} / ${maxHp(this.world)}`
        : "";
    if (this.help.textContent !== help + hp) this.help.textContent = help + hp;
    const count = this.run.number
      ? `${this.run.number} / ${this.run.total}`
      : "報酬なし · 失敗なし";
    if (this.count.textContent !== count) this.count.textContent = count;
    const cutinTitle = this.paused ? undefined : this.run.cutinTitle;
    if (cutinTitle && this.cutinTitle.textContent !== cutinTitle)
      this.cutinTitle.textContent = cutinTitle;
    this.cutin.toggleAttribute("hidden", !cutinTitle);
    this.skip.hidden = this.paused || !!this.gate || !this.run.canSkip;
    this.next.hidden = this.paused || this.run.manual !== "next";
    this.finish.hidden = this.run.manual !== "finish";
    this.medkit.hidden = this.run.step.id !== "T10";
    this.medkit.disabled =
      !this.canControl ||
      !this.world.solo?.medkit ||
      this.world.players[0].hp >= maxHp(this.world);
  }

  dispose() {
    this.controls.ignoreUnstartedKeyRepeats = false;
    this.events.abort();
    this.scenery.dispose();
    clearTutorialLoot(this.world);
  }
}
