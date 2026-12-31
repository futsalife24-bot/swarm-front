import type { Sound } from "./audio";
import type { TutorialVoice } from "./tutorial-voice";
import { defaultStore } from "./tutorial-flags";
import welcome from "./assets/menu-guide/01.wav?url";
import complete from "./assets/menu-guide/03.wav?url";
import buddy from "./assets/tutorial-voice/tut-buddy-menu.mp3?inline";
import cleared from "./assets/tutorial-voice/tut2-first-clear.mp3?inline";
import "./menu-guide.css";

const lines = {
  welcome: [welcome, "ようこそ。管制AIです。初回案内を開始します。"],
  cleared: [cleared, "初戦闘、終了。よくやりました。"],
  buddy: [
    buddy,
    "バディの編成です。最初のバディを一体、選んでください。選んだバディは、進撃作戦に同行します。",
  ],
  complete: [complete, "案内は以上です。必要なときは、いつでも見直せます。"],
} as const;
type Line = keyof typeof lines;
type State = "idle" | "active" | "paused" | "skipped" | "finished";
const key = "swarm-front-menu-guide-v1";

export interface MenuHint {
  id: string;
  title: string;
  text: string;
  target: HTMLElement | null;
  line?: Line;
  alternative?: { label: string; show: () => void };
}

// 進行データには触れない。閉じたページを開き直しただけでは暗転・発話しない。
export function restoredGuide(value: string | null): State {
  if (value === "active" || value === "paused") return "paused";
  return value === "skipped" || value === "finished" ? value : "idle";
}

function initialState(): State {
  try {
    return restoredGuide(defaultStore()?.getItem(key) ?? null);
  } catch {
    return "idle";
  }
}

export class MenuGuide {
  private state = initialState();
  private voice = false;
  private readonly spoken = new Set<Line>();
  private playing?: Line;
  private release?: () => void;

  constructor(
    private sound: Sound,
    private tutorial: TutorialVoice,
  ) {}

  get active() {
    return this.state === "active";
  }
  get paused() {
    return this.state === "paused";
  }
  get available() {
    return this.active || this.paused;
  }

  private set(state: State) {
    this.state = state;
    try {
      defaultStore()?.setItem(key, state);
    } catch {
      // 空き容量がないときも、この起動中は中断・スキップできる。
    }
  }

  start() {
    this.leave();
    this.spoken.clear();
    this.set("active");
  }

  startNew() {
    if (this.state === "idle") this.start();
  }

  skip() {
    this.leave();
    this.set("skipped");
  }

  leave() {
    this.release?.();
    this.release = undefined;
    this.silence();
  }

  /** 一周の実際の出口からのみ。途中離脱・スキップ時には完了音声を出さない。 */
  finish() {
    if (!this.active) return;
    this.leave();
    this.set("finished");
    // 画面遷移中に読み逃さないよう、本人が閉じるまで中央に残す。
    const panel = document.createElement("dialog");
    panel.className = "menu-guide-finish";
    panel.setAttribute("aria-labelledby", "mg-finish-title");
    panel.setAttribute("aria-describedby", "mg-finish-note");
    panel.innerHTML = `
      <div><span aria-hidden="true">✓</span> 管制AI　最初の一周 完了</div>
      <h2 id="mg-finish-title">案内は以上です。</h2>
      <p id="mg-finish-note">ロビーの「チュートリアル」から見直せます。</p>
      <button type="button" autofocus>ST4の出撃準備へ</button>`;
    document.body.append(panel);
    const mute = () => this.silence();
    panel.querySelector("button")!.onclick = () => this.leave();
    panel.onclose = () => this.leave();
    this.release = () => {
      document.removeEventListener("visibilitychange", mute);
      window.removeEventListener("pagehide", mute);
      panel.onclose = null;
      panel.close();
      panel.remove();
    };
    document.addEventListener("visibilitychange", mute);
    window.addEventListener("pagehide", mute);
    panel.showModal();
    this.speak("complete");
  }

  private speak(line?: Line) {
    if (!this.voice || !line || this.spoken.has(line) || document.hidden)
      return;
    this.spoken.add(line);
    this.tutorial.stop();
    const played = this.sound.playTutorialVoice(
      { id: "menu-guide-" + line, url: lines[line][0] },
      () => {
        this.playing = undefined;
      },
    );
    if (played) this.playing = line;
  }

  private silence() {
    if (this.playing) this.sound.stopTutorialVoice();
    this.playing = undefined;
  }

  /** 既存のボタンの上に穴を開ける。入力の転送や、対象の有効化はしない。 */
  show(hint: MenuHint) {
    this.leave();
    if (!this.available) return;
    const { target, line } = hint;
    if (
      !target?.isConnected ||
      target.matches(":disabled, [aria-disabled=true]")
    ) {
      this.set("paused");
      return;
    }
    const doc = target.ownerDocument;
    const frame = doc.defaultView?.frameElement;
    const clean = new AbortController();
    const { signal } = clean;
    const layer = document.createElement("aside");
    layer.className = "menu-guide";
    layer.dataset.step = hint.id;
    layer.setAttribute("aria-label", "管制AIの案内");
    layer.innerHTML = `
      <div class="mg-shade"></div><div class="mg-ring"></div>
      <button type="button" class="mg-skip">スキップ</button>
      <div class="mg-safe">
        <div class="mg-panel">
          <div class="mg-heading"><strong>管制AI</strong><span></span></div>
          <p role="status"></p><small></small>
          <div class="mg-actions"><button type="button" class="mg-sound"></button><button type="button" class="mg-pause">中断</button><button type="button" class="mg-alt"></button></div>
        </div>
        <button type="button" class="mg-resume">案内を再開</button>
      </div>`;
    const part = <T extends HTMLElement = HTMLElement>(sel: string) =>
      layer.querySelector<T>(sel)!;
    const panel = part(".mg-panel");
    const sound = part(".mg-sound");
    const note = part("small");
    const alt = part(".mg-alt");
    const resume = part(".mg-resume");
    part(".mg-heading span").textContent = hint.title;
    part("p").textContent = hint.text;
    alt.hidden = !hint.alternative;
    if (hint.alternative) {
      alt.textContent = hint.alternative.label;
      alt.onclick = hint.alternative.show;
    }
    const voiceLabel = () => {
      sound.textContent = this.voice ? "音声 ON" : "音声 OFF";
      sound.setAttribute("aria-pressed", String(this.voice));
      note.textContent = this.voice && line ? lines[line][1] : "";
    };
    sound.onclick = () => {
      this.voice = !this.voice;
      voiceLabel();
      if (this.voice) this.speak(line);
      else this.silence();
      schedule();
    };
    voiceLabel();
    let animation = 0;
    let shown = false;
    const pause = () => {
      this.silence();
      this.set("paused");
      schedule();
    };
    part(".mg-skip").onclick = () => this.skip();
    part(".mg-pause").onclick = pause;
    resume.onclick = () => {
      this.set("active");
      if (line && this.voice) this.spoken.add(line);
      schedule();
    };
    // 画面を覆う演出の間はゲーム側も入力を保留している。押せる時だけ案内を見せる。
    const blocked = () =>
      document.hidden ||
      innerWidth < innerHeight ||
      !!document.querySelector(
        "dialog[open],.title-entry,.split-shutter,.menu-card-transition,.title-cutin-freeze,.armory-tour",
      );
    const update = () => {
      animation = 0;
      layer.hidden = blocked();
      if (layer.hidden) {
        this.silence();
        return;
      }
      // 戦果の左列は低い横画面で縦にスクロールする。枠を測る前に実ボタンを露出させる。
      if (this.active && target.matches(".pt-result > aside > button"))
        target.scrollIntoView({
          block: "nearest",
          inline: "nearest",
          behavior: "instant",
        });
      const rect = target.getBoundingClientRect();
      if (
        !target.isConnected ||
        frame?.isConnected === false ||
        !rect.width ||
        !rect.height ||
        target.matches(":disabled, [aria-disabled=true]") ||
        target.closest("[inert],[hidden]") ||
        doc.defaultView?.getComputedStyle(target).visibility === "hidden"
      ) {
        this.set("paused");
        this.leave();
        return;
      }
      layer.classList.toggle("mg-paused", this.paused);
      if (this.paused) return;
      if (!shown) {
        shown = true;
        this.speak(line);
      }
      place(layer, panel, rect, frame?.getBoundingClientRect());
    };
    function schedule() {
      if (!animation && !signal.aborted)
        animation = requestAnimationFrame(update);
    }
    const keys = (event: KeyboardEvent) => {
      if (!this.active || layer.hidden || blocked()) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.skip();
      } else if (event.key === "Tab") {
        const items = [
          ...(target.matches("button,[tabindex]")
            ? [target]
            : Array.from(
                target.querySelectorAll<HTMLElement>("button:enabled"),
              )),
          ...Array.from(
            layer.querySelectorAll<HTMLButtonElement>("button:not([hidden])"),
          ).filter((b) => b.offsetWidth),
        ];
        const at = items.indexOf(event.target as HTMLElement);
        event.preventDefault();
        items[
          (at + (event.shiftKey ? -1 : 1) + items.length) % items.length
        ]?.focus();
      } else if (
        !target.contains(event.target as Node) &&
        !layer.contains(event.target as Node)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    for (const d of new Set([document, doc])) {
      d.addEventListener("keydown", keys, { capture: true, signal });
      d.addEventListener("scroll", schedule, { capture: true, signal });
    }
    const hide = () => {
      if (this.active) pause();
      layer.hidden = true;
    };
    document.addEventListener(
      "visibilitychange",
      () => (document.hidden ? hide() : schedule()),
      { signal },
    );
    window.addEventListener("pagehide", hide, { signal });
    window.addEventListener("pageshow", schedule, { signal });
    window.addEventListener("resize", schedule, { signal });
    const size = new ResizeObserver(schedule);
    size.observe(target);
    size.observe(panel);
    const watch = new MutationObserver(schedule);
    watch.observe(document.body, { childList: true });
    watch.observe(target, {
      attributes: true,
      attributeFilter: [
        "disabled",
        "aria-disabled",
        "hidden",
        "style",
        "class",
      ],
    });
    if (target.parentElement)
      watch.observe(target.parentElement, { childList: true });
    this.release = () => {
      clean.abort();
      cancelAnimationFrame(animation);
      size.disconnect();
      watch.disconnect();
      layer.remove();
    };
    layer.hidden = true;
    document.body.append(layer);
    schedule();
  }
}

// ロビーの実体は別フレーム。位置は画面ごとの固定値にしない。
function place(
  layer: HTMLElement,
  panel: HTMLElement,
  rect: DOMRect,
  frame?: DOMRect,
) {
  const safe = panel.parentElement!.getBoundingClientRect();
  const l = Math.max(0, rect.left + (frame?.left ?? 0) - 3);
  const t = Math.max(0, rect.top + (frame?.top ?? 0) - 3);
  const r = Math.min(innerWidth, rect.right + (frame?.left ?? 0) + 3);
  const b = Math.min(innerHeight, rect.bottom + (frame?.top ?? 0) + 3);
  for (const [key, value] of Object.entries({ l, t, r, b }))
    layer.style.setProperty("--mg-" + key, value + "px");
  const { width, height } = panel.getBoundingClientRect();
  const left = l - width - 18;
  const right = r + 18;
  const above = t - height - 14;
  const below = b + 14;
  let x = Math.min(
    safe.right - width,
    Math.max(safe.left, (l + r - width) / 2),
  );
  let y = Math.min(
    safe.bottom - height,
    Math.max(safe.top, (t + b - height) / 2),
  );
  let side = "";
  if (left >= safe.left) {
    x = left;
    side = "right";
  } else if (right + width <= safe.right) {
    x = right;
    side = "left";
  } else if (above >= safe.top || layer.dataset.step === "buddy-pick") {
    y = above;
    side = "bottom";
  } else {
    y = Math.min(below, safe.bottom - height);
    side = "top";
  }
  if (y < safe.top + 48 && x + width > safe.right - 112) {
    if (side === "left" || side === "right") y = safe.top + 52;
    else x = safe.right - 112 - width;
  }
  panel.style.left = Math.max(0, x - safe.left) + "px";
  panel.style.top = Math.max(0, y - safe.top) + "px";
  panel.dataset.arrow = side;
  const vertical = side === "left" || side === "right";
  const tip = vertical ? (t + b) / 2 - y : (l + r) / 2 - x;
  panel.style.setProperty(
    "--tip",
    Math.max(10, Math.min((vertical ? height : width) - 22, tip - 6)) + "px",
  );
}
