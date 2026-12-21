const layerShift = [-14, 6, 24] as const;

// The original 2.1 s motion at 0.7x speed takes 3.0 s per round trip.
export const SURVIVAL_CARD_AUTO_PERIOD_MS = 3000;
export const SURVIVAL_CARD_AUTO_PHASE = (2 * Math.PI) / 3;
const AUTO_TILT = 0.9;
const INPUT_RESPONSE_MS = 45;
const RELEASE_MS = 280;

type TiltState = {
  value: number;
  target: number | null;
  lastFrame: number;
  releaseAt: number | null;
  releaseFrom: number;
};

function reducedMotion() {
  return (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.dataset.menuReducedMotion === "true"
  );
}

function viewportFor(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  return (
    target
      .closest<HTMLElement>('.sc-card[data-size="L"]')
      ?.querySelector<HTMLElement>(".sc-parallax-viewport") ?? null
  );
}

export function setSurvivalCardTilt(viewport: HTMLElement, tilt: number) {
  const art = viewport.querySelector<HTMLElement>(".sc-parallax");
  const card = viewport.closest<HTMLElement>('.sc-card[data-size="L"]');
  if (!art || art.children.length !== 3 || !card) return;
  const s = reducedMotion() ? 0 : Math.max(-1, Math.min(1, tilt));
  card.style.setProperty("--sc-tilt-angle", `${(12 * s).toFixed(2)}deg`);
  layerShift.forEach((shift, index) => {
    (art.children[index] as HTMLElement).style.transform =
      `translateX(${((s * shift * 100) / 352).toFixed(4)}%)`;
  });
}

/** 3択の親に一度だけ付ける。既存のbuttonのクリック処理はそのまま使う。 */
export function installSurvivalCardParallax(root: HTMLElement) {
  const states = new WeakMap<HTMLElement, TiltState>();
  const viewports = () => [
    ...root.querySelectorAll<HTMLElement>(
      '.rebuild-selection .rebuild-cards .sc-card[data-size="L"] .sc-parallax-viewport',
    ),
  ];
  const automatic = (time: number, index: number) =>
    AUTO_TILT *
    Math.sin(
      (2 * Math.PI * time) / SURVIVAL_CARD_AUTO_PERIOD_MS +
        index * SURVIVAL_CARD_AUTO_PHASE,
    );
  const stateFor = (viewport: HTMLElement, time: number) => {
    let state = states.get(viewport);
    if (!state) {
      state = {
        value: automatic(time, viewports().indexOf(viewport)),
        target: null,
        lastFrame: time,
        releaseAt: null,
        releaseFrom: 0,
      };
      states.set(viewport, state);
    }
    return state;
  };
  let frame = 0;
  const tick = (time: number) => {
    frame = 0;
    const current = viewports();
    if (document.hidden || reducedMotion() || !current.length) return;
    current.forEach((viewport, index) => {
      const state = stateFor(viewport, time);
      const auto = automatic(time, index);
      if (state.target !== null) {
        const elapsed = Math.max(0, time - state.lastFrame);
        state.value +=
          (state.target - state.value) *
          (1 - Math.exp(-elapsed / INPUT_RESPONSE_MS));
      } else if (state.releaseAt !== null) {
        const t = Math.min(1, (time - state.releaseAt) / RELEASE_MS);
        const blend = t * t * (3 - 2 * t);
        state.value = state.releaseFrom * (1 - blend) + auto * blend;
        if (t === 1) state.releaseAt = null;
      } else {
        state.value = auto;
      }
      state.lastFrame = time;
      setSurvivalCardTilt(viewport, state.value);
    });
    frame = requestAnimationFrame(tick);
  };
  const resume = () => {
    if (!frame && !document.hidden && !reducedMotion() && viewports().length)
      frame = requestAnimationFrame(tick);
  };
  const move = (event: PointerEvent) => {
    const viewport = viewportFor(event.target);
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0) return;
    const target = (2 * (event.clientX - rect.left)) / rect.width - 1;
    if (!viewports().includes(viewport)) {
      setSurvivalCardTilt(viewport, target);
      return;
    }
    const state = stateFor(viewport, performance.now());
    state.target = Math.max(-1, Math.min(1, target));
    state.releaseAt = null;
    resume();
  };
  const release = (viewport: HTMLElement) => {
    const state = states.get(viewport);
    if (!state) {
      setSurvivalCardTilt(viewport, 0);
      return;
    }
    state.target = null;
    state.releaseAt = performance.now();
    state.releaseFrom = state.value;
    resume();
  };
  root.addEventListener("pointerdown", move, { passive: true });
  root.addEventListener("pointermove", move, { passive: true });
  root.addEventListener("pointerout", (event) => {
    if (event.pointerType !== "mouse") return;
    const viewport = viewportFor(event.target);
    if (!viewport) return;
    const card = viewport.closest<HTMLElement>(".sc-card");
    if (
      card &&
      !(
        event.relatedTarget instanceof Node &&
        card.contains(event.relatedTarget)
      )
    )
      release(viewport);
  });
  root.addEventListener("pointercancel", (event) => {
    const viewport = viewportFor(event.target);
    if (viewport) release(viewport);
  });
  root.addEventListener("pointerup", (event) => {
    if (event.pointerType === "mouse") return;
    const viewport = viewportFor(event.target);
    if (viewport) release(viewport);
  });
  const reset = () => {
    if (reducedMotion()) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      root
        .querySelectorAll<HTMLElement>(".sc-parallax-viewport")
        .forEach((viewport) => {
          states.delete(viewport);
          setSurvivalCardTilt(viewport, 0);
        });
    } else resume();
  };
  new MutationObserver(resume).observe(root, {
    childList: true,
    subtree: true,
  });
  window
    .matchMedia("(prefers-reduced-motion: reduce)")
    .addEventListener("change", reset);
  window.addEventListener("swarm-motion-preference", reset);
  document.addEventListener("visibilitychange", reset);
  resume();
}
