import "./title-entry.css";
import {
  rememberTitleEntryClick,
  titleEntryInputGate,
} from "./title-entry-input";
import { waitForFullscreenTransition } from "./landscape";

let shown = false;

export interface FirstTitleEntry {
  start: () => void;
  freeze: () => void;
  ready: (reduced: boolean) => void;
}

/** A single entry per document; direct operation/invitation/base links keep their route. */
export function mountTitleEntry(root: HTMLElement, first?: FirstTitleEntry) {
  if (shown) return;
  shown = true;
  const query = new URL(location.href).searchParams;
  if (
    ["solo", "coop", "frontRoom", "room", "base", "cards"].some((key) =>
      query.has(key),
    )
  )
    return;
  const logo = root.querySelector<SVGElement>(".title-logo svg");
  if (!logo) return;

  const entry = document.createElement("dialog");
  entry.className = "title-entry";
  entry.setAttribute("aria-label", "SWARM FRONT タイトル");
  const button = document.createElement("button");
  button.className = "title-entry-start";
  button.setAttribute("aria-label", "SWARM FRONT はじめる");
  const mark = document.createElement("span");
  mark.className = "title-entry-mark";
  mark.append(logo.cloneNode(true));
  const interference = document.createElement("span");
  interference.className = "title-entry-interference";
  interference.setAttribute("aria-hidden", "true");
  interference.append(logo.cloneNode(true));
  mark.append(interference);
  const prompt = document.createElement("span");
  prompt.className = "title-entry-prompt";
  prompt.textContent = "TAP START";
  prompt.setAttribute("aria-hidden", "true");
  const dot = document.createElement("span");
  dot.className = "title-entry-dot";
  dot.setAttribute("aria-hidden", "true");
  const dotCover = document.createElement("span");
  dotCover.className = "title-entry-dot-cover";
  dotCover.setAttribute("aria-hidden", "true");
  button.append(mark, prompt, dotCover, dot);
  const noise = document.createElement("span");
  if (first) {
    noise.className = "title-entry-noise";
    noise.setAttribute("aria-hidden", "true");
    button.append(noise);
  }
  entry.append(button);
  document.body.append(entry);
  const portrait = matchMedia("(orientation: portrait)");
  if (!portrait.matches) entry.showModal();
  let starting = false;
  let closed = false;
  let waitingFullscreen = false;
  const animations = new Set<Animation>();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const wantsReduced = () =>
    reduced.matches ||
    document.documentElement.dataset.menuReducedMotion === "true";
  const input = titleEntryInputGate(window, () => {
    document.removeEventListener("visibilitychange", visibility);
    document.removeEventListener("fullscreenchange", promote);
    portrait.removeEventListener("change", orientation);
    entry.close();
    entry.remove();
    entry.dispatchEvent(new Event("swarm-title-ready"));
    if (first && starting) {
      first.ready(wantsReduced());
      return;
    }
    root
      .querySelector<HTMLButtonElement>("#solo")
      ?.focus({ preventScroll: true });
  });
  const finish = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    for (const animation of animations) animation.cancel();
    animations.clear();
    window.removeEventListener("resize", interrupt);
    reduced.removeEventListener("change", interrupt);
    document.removeEventListener("swarm-motion-preference", interrupt);
    // Reveal the menu immediately, but retain the transparent modal until the
    // initiating key/gesture is released so input cannot leak into that menu.
    entry.style.opacity = "0";
    input.settle();
  };
  const interrupt = () => {
    if (starting && !waitingFullscreen) finish();
  };
  const visibility = () => {
    if (document.hidden) {
      input.interrupt();
      if (starting) finish();
    }
  };
  const promote = () => {
    if (portrait.matches || !entry.isConnected) return;
    // Fullscreen reorders the top layer even when the dialog was already open.
    if (entry.open) entry.close();
    entry.inert = false;
    entry.showModal();
  };
  const orientation = () => {
    if (portrait.matches) {
      if (entry.open) entry.close();
      entry.inert = true;
      input.interrupt();
      if (starting) finish();
    } else {
      promote();
    }
  };
  const animate = (
    element: HTMLElement,
    frames: Keyframe[],
    options: KeyframeAnimationOptions,
  ) => {
    const animation = element.animate(frames, options);
    animations.add(animation);
    return animation.finished;
  };
  const start = async () => {
    if (starting || closed) return;
    starting = true;
    first?.start();
    entry.classList.add("title-entry-starting");
    button.setAttribute("aria-disabled", "true");
    timeout = setTimeout(finish, first ? 2800 : 1400);
    try {
      waitingFullscreen = true;
      await waitForFullscreenTransition();
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      waitingFullscreen = false;
      if (closed) return;
      if (portrait.matches) {
        orientation();
        return;
      }
      promote();
      clearTimeout(timeout);
      timeout = setTimeout(finish, first ? 2600 : 1400);
      const reducedMotion = wantsReduced();
      if (!entry.animate || (reducedMotion && !first)) return;
      const box = mark.getBoundingClientRect();
      // Artwork coordinates: dot centre (2704, 2431), crop (469,1580,2322,937).
      const x = box.left + box.width * (2235 / 2322);
      const y = box.top + box.height * (851 / 937);
      const radius = box.width * (64 / 2322);
      const farthest = Math.hypot(
        Math.max(x, innerWidth - x),
        Math.max(y, innerHeight - y),
      );
      Object.assign(dot.style, {
        left: `${x}px`,
        top: `${y}px`,
        width: `${radius * 2}px`,
        height: `${radius * 2}px`,
        marginLeft: `${-radius}px`,
        marginTop: `${-radius}px`,
        opacity: "1",
      });
      // Hide the static artwork dot while its animated replacement contracts.
      Object.assign(dotCover.style, {
        left: `${x}px`,
        top: `${y}px`,
        width: `${radius * 2.3}px`,
        height: `${radius * 2.3}px`,
        marginLeft: `${-radius * 1.15}px`,
        marginTop: `${-radius * 1.15}px`,
        opacity: "1",
      });
      if (first) {
        dot.classList.add("title-entry-link-dot");
        if (reducedMotion) {
          entry.dataset.opening = "fade";
          await animate(noise, [{ opacity: 0 }, { opacity: 1 }], {
            duration: 400,
            fill: "forwards",
          });
          return;
        }
        const scale = (farthest * 0.72) / radius;
        entry.dataset.opening = "iris";
        await animate(
          dot,
          [
            { offset: 0, transform: "scale(1)" },
            { offset: 50 / 850, transform: "scale(1)", easing: "ease-in" },
            { offset: 548 / 850, transform: `scale(${scale * 0.63})` },
            { offset: 565 / 850, transform: `scale(${scale * 0.615})` },
            { offset: 594 / 850, transform: `scale(${scale * 0.615})` },
            { offset: 1, transform: `scale(${scale})` },
          ],
          { duration: 850, fill: "forwards" },
        );
        entry.dataset.opening = "freeze";
        first.freeze();
        await animate(entry, [{ opacity: 1 }, { opacity: 1 }], {
          duration: 500,
        });
        entry.dataset.opening = "noise";
        await animate(
          noise,
          [
            { offset: 0, opacity: 0.8, transform: "translateX(-7px)" },
            { offset: 0.08, opacity: 1, transform: "none" },
            { offset: 0.32, opacity: 0.85, transform: "translateX(6px)" },
            { offset: 0.42, opacity: 1, transform: "none" },
            { offset: 0.7, opacity: 0.9, transform: "translateX(-4px)" },
            { offset: 0.8, opacity: 1, transform: "none" },
            { offset: 1, opacity: 1, transform: "none" },
          ].map((frame) => ({ ...frame, easing: "steps(1, end)" })),
          { duration: 600, fill: "forwards" },
        );
        return;
      }
      await animate(
        dot,
        [{ transform: "scale(1)" }, { transform: "scale(.58)" }],
        {
          duration: 120,
          easing: "cubic-bezier(.4,0,.8,.4)",
          fill: "forwards",
        },
      );
      await animate(
        dot,
        [
          { transform: "scale(.58)" },
          { transform: `scale(${(farthest + 4) / radius})` },
        ],
        {
          duration: 680,
          easing: "cubic-bezier(.65,0,.2,1)",
          fill: "forwards",
        },
      );
      await animate(entry, [{ opacity: 1 }, { opacity: 0 }], {
        duration: 240,
        easing: "ease-out",
        fill: "forwards",
      });
    } catch {
      // Animation cancellation must never leave an unresponsive entry screen.
    } finally {
      finish();
    }
  };
  button.onclick = (event) => {
    if (event.detail > 0) rememberTitleEntryClick(root);
    void start();
  };
  button.onkeydown = (event) => {
    entry.classList.add("title-entry-keyboard");
    if (event.repeat) event.preventDefault();
  };
  button.onpointerdown = () => entry.classList.remove("title-entry-keyboard");
  entry.addEventListener("cancel", (event) => {
    event.preventDefault();
    void start();
  });
  window.addEventListener("resize", interrupt);
  document.addEventListener("visibilitychange", visibility);
  document.addEventListener("fullscreenchange", promote);
  portrait.addEventListener("change", orientation);
  reduced.addEventListener("change", interrupt);
  document.addEventListener("swarm-motion-preference", interrupt);
}
