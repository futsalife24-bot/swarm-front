import type { BuddyCare, BuddyCareKind } from "../shared/buddy-progression";
import { BUDDY_ASSETS } from "./buddy-assets";
import {
  BUDDY_CARE_ACTIONS,
  buddyCareReaction,
  buddyCareStage,
  type BuddyCareReaction,
} from "./buddy-care";
import type { mountOrihaPlaza } from "./buddy-care-scene";
import { getMenuReducedMotion, menuMotion, menuTicker } from "./menu-effects";
import "./buddy-care.css";

export interface BuddyCareActions {
  read(): BuddyCare | undefined;
  care(kind: BuddyCareKind): BuddyCare;
  celebrate(): boolean;
}

export function mountBuddyCare(actions: BuddyCareActions) {
  const element = document.createElement("section");
  element.className = "bd-care";
  element.setAttribute("aria-label", "オリハのお世話広場");
  const portrait = `${import.meta.env.BASE_URL}assets/buddy/portraits/${BUDDY_ASSETS.oriha.portrait}`;
  element.innerHTML = `
    <div class="bd-care-meter">
      <h2>オリハ</h2>
      <div class="bd-care-readout">
        <span><span class="bd-care-heart" aria-hidden="true">♥</span> なつき度</span>
        <strong data-care-points>0</strong>
        <small data-care-level></small>
      </div>
      <progress max="1" value="0" aria-label="次のなつき段階まで"></progress>
      <small data-care-next></small>
    </div>
    <button type="button" class="bd-care-grow" data-bd="tab" data-tab="roster" data-id="oriha">育成する</button>
    <div class="bd-care-stage" data-render="loading">
      <canvas class="bd-care-canvas" aria-hidden="true"></canvas>
      <img class="bd-care-portrait" src="${portrait}" alt="" draggable="false">
      <button type="button" class="bd-care-tap" aria-label="オリハに触れる"></button>
      <span class="bd-care-dish" aria-hidden="true" hidden><i></i><i></i><i></i></span>
      <div class="bd-care-effects" aria-hidden="true"></div>
    </div>
    <p class="bd-care-error" role="alert" hidden></p>
    <div class="bd-care-actions">${Object.entries(BUDDY_CARE_ACTIONS)
      .map(
        ([key, { label }]) =>
          `<button type="button" data-care-kind="${key}"><strong>${label}</strong><small hidden>お世話中</small></button>`,
      )
      .join("")}</div>
    <span class="bd-care-status" role="status"></span>`;
  const stage = element.querySelector<HTMLElement>(".bd-care-stage")!;
  const canvas = element.querySelector("canvas")!;
  const portraitImage = element.querySelector("img")!;
  const effects = element.querySelector<HTMLElement>(".bd-care-effects")!;
  const dish = element.querySelector<HTMLElement>(".bd-care-dish")!;
  const points = element.querySelector<HTMLElement>("[data-care-points]")!;
  const level = element.querySelector<HTMLElement>("[data-care-level]")!;
  const next = element.querySelector<HTMLElement>("[data-care-next]")!;
  const bar = element.querySelector("progress")!;
  const buttons = [
    ...element.querySelectorAll<HTMLButtonElement>("[data-care-kind]"),
  ];
  const tap = element.querySelector<HTMLButtonElement>(".bd-care-tap")!;
  const error = element.querySelector<HTMLElement>(".bd-care-error")!;
  const status = element.querySelector<HTMLElement>(".bd-care-status")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let scene: ReturnType<typeof mountOrihaPlaza> | undefined;
  let active = false;
  let destroyed = false;
  let loading = false;
  let locked = false;
  let affinity = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let showingEffect: BuddyCareReaction | undefined;

  function showMeter(value: number, animate = false) {
    const view = buddyCareStage(value);
    menuTicker(points, animate ? affinity : value, value);
    level.textContent = `段階 ${view.stage}`;
    bar.value = view.progress;
    next.textContent = view.remaining
      ? `次の段階まで ${view.remaining}`
      : "最高段階";
    affinity = value;
    scene?.setStage(view.stage);
  }

  function burst(kind: "heart" | "confetti", count: number, calm: boolean) {
    for (let i = 0; i < count; i++) {
      const piece = document.createElement("i");
      piece.className = `bd-care-${kind}`;
      piece.textContent = kind === "heart" ? "♥" : "";
      effects.append(piece);
      const angle = i * 2.4;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      if (calm) {
        piece.style.left = `calc(50% + ${x * 26}px)`;
        piece.style.top = `calc(47% + ${y * 18}px)`;
        const fade = piece.animate(
          [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }],
          600,
        );
        fade.onfinish = () => piece.remove();
      } else {
        menuMotion(
          piece,
          [
            { opacity: 0, transform: "translate(-50%, -50%) scale(.4)" },
            { opacity: 1, offset: 0.22 },
            {
              opacity: 0,
              transform: `translate(${x * 68}px,${y * 30 - 35}px) rotate(${i * 49}deg)`,
            },
          ],
          700,
          () => piece.remove(),
          1,
          { delay: i * 24, fill: "backwards" },
        );
      }
    }
  }

  function buttonsState() {
    for (const button of buttons) {
      const own = button.dataset.careKind === showingEffect;
      button.disabled = locked || timer !== undefined;
      button.querySelector("small")!.hidden = !own;
    }
    tap.disabled = locked || timer !== undefined;
  }

  function play(kind: BuddyCareReaction, stageUp = false) {
    const calm = reduced.matches || getMenuReducedMotion();
    const plan = buddyCareReaction(kind, buddyCareStage(affinity).stage);
    if (!calm) {
      scene?.react(kind);
      if (stage.dataset.render !== "model")
        menuMotion(portraitImage, [{ opacity: 0.64 }, { opacity: 1 }], 440);
    }
    dish.hidden = calm || !plan.dish;
    const hearts = plan.hearts || (calm ? 1 : 0);
    if (hearts) burst("heart", hearts, calm);
    if ((kind === "celebrate" || stageUp) && !calm)
      burst("confetti", 12, false);
    showingEffect = kind;
    timer = setTimeout(
      () => {
        timer = undefined;
        showingEffect = undefined;
        dish.hidden = true;
        buttonsState();
        if (kind !== "celebrate") celebrate();
      },
      kind === "tap" ? 380 : plan.duration,
    );
    buttonsState();
  }

  function showError(value: unknown) {
    error.textContent =
      value instanceof Error ? value.message : "お世話を保存できません。";
    error.hidden = false;
  }

  function celebrate() {
    if (
      !active ||
      locked ||
      timer !== undefined ||
      stage.dataset.render === "loading"
    )
      return;
    try {
      if (actions.celebrate()) {
        status.textContent = "オリハの成長をお祝いしました。";
        play("celebrate");
      }
    } catch (value) {
      showError(value);
    }
  }

  function ready(render: "model" | "portrait") {
    stage.dataset.render = render;
    celebrate();
  }

  for (const button of buttons) {
    button.onclick = () => {
      if (!active || locked || timer !== undefined) return;
      const kind = button.dataset.careKind as BuddyCareKind;
      error.hidden = true;
      try {
        const previous = affinity;
        const entry = actions.care(kind);
        const stageUp =
          buddyCareStage(entry.affinity).stage > buddyCareStage(previous).stage;
        showMeter(entry.affinity, true);
        status.textContent = stageUp
          ? `なつき度の段階が ${buddyCareStage(entry.affinity).stage} に上がりました。`
          : `${BUDDY_CARE_ACTIONS[kind].label}。なつき度 ${entry.affinity}。`;
        play(kind, stageUp);
      } catch (value) {
        showError(value);
      }
    };
  }
  tap.onclick = () => {
    if (active && !locked && timer === undefined) play("tap");
  };

  function hide() {
    active = false;
    scene?.setActive(false);
    effects.replaceChildren();
    dish.hidden = true;
  }

  return {
    element,
    show(isLocked: boolean) {
      active = true;
      locked = isLocked;
      showMeter(actions.read()?.affinity ?? 0);
      buttonsState();
      if (scene) scene.setActive(true);
      else if (!loading) {
        loading = true;
        void import("./buddy-care-scene")
          .then(({ mountOrihaPlaza }) => {
            if (destroyed) return;
            scene = mountOrihaPlaza(
              canvas,
              dish,
              () => ready("model"),
              () => ready("portrait"),
            );
            scene.setStage(buddyCareStage(affinity).stage);
            scene.setActive(active);
          })
          .catch(() => ready("portrait"));
      }
      celebrate();
    },
    hide,
    destroy() {
      destroyed = true;
      hide();
      clearTimeout(timer);
      scene?.dispose();
      element.remove();
    },
  };
}
