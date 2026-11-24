import type { Family } from "../shared/defs";
import { waitForFullscreenTransition } from "./landscape";
import { guardMenuTransitionInput } from "./menu-transition-input";
import "./menu-card.css";

const baseCards: Readonly<Record<string, string>> = {
  armory: "menu-bukiichiran",
  accessories: "menu-accessory",
  growth: "menu-ikusei",
  buddy: "menu-buddy",
  supply: "menu-hokyu",
  voiceShop: "menu-shop",
  survivalCards: "menu-survival",
  workshop: "menu-koubou",
};
export function menuCardForDestination(
  screen: string,
  family?: Family | "all" | null,
) {
  return screen === "armory" && family && family !== "all"
    ? `genre-${family}`
    : baseCards[screen];
}

type CardRect = Pick<DOMRectReadOnly, "left" | "top" | "width" | "height">;
export type MenuCardPicture = {
  rect: CardRect;
  title: string;
  detail?: string;
  status?: string;
  scrollTop?: number;
};

export function findMenuCard(root: HTMLElement, id: string) {
  return root.querySelector<HTMLButtonElement>(
    `button[data-menu-card="${CSS.escape(id)}"]`,
  );
}

export function captureMenuCard(
  button: Element | null | undefined,
): MenuCardPicture | undefined {
  if (!button) return;
  const rect = button.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const card = button.hasAttribute("data-menu-card");
  return {
    rect: {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    },
    title:
      button.querySelector("strong")?.textContent?.trim() ??
      button.textContent?.trim() ??
      "",
    detail: button.querySelector(":scope > span")?.textContent ?? undefined,
    status: button.querySelector(":scope > small")?.textContent ?? undefined,
    scrollTop: card ? button.parentElement?.scrollTop : undefined,
  };
}

export function restoreMenuCard(card: HTMLElement, scrollTop?: number) {
  if (
    card.parentElement &&
    typeof scrollTop === "number" &&
    Number.isFinite(scrollTop)
  )
    card.parentElement.scrollTop = scrollTop;
  // The header can take a different amount of space after changing documents.
  card.scrollIntoView({ block: "nearest", inline: "nearest" });
}

export function prefersLessMenuMotion() {
  return (
    matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.dataset.menuReducedMotion === "true"
  );
}

type CardTransition = {
  id: string;
  title: string;
  picture?: MenuCardPicture;
  landing?: HTMLElement;
  drawBackdrop?: (backdrop: HTMLElement) => void;
  reduced: boolean;
  done?: () => void;
};

function drawMenuCardMotion(layer: HTMLElement, options: CardTransition) {
  const { id, title, landing, reduced } = options;
  const picture = landing ? captureMenuCard(landing) : options.picture;
  const backdrop = document.createElement("div");
  backdrop.classList.add("menu-card-transition-backdrop");
  layer.append(backdrop);
  document.body.append(layer);
  try {
    layer.showPopover();
  } catch {
    // Older browsers can still draw the fixed layer.
  }
  if (!reduced) options.drawBackdrop?.(backdrop);
  const duration = reduced ? 100 : 350;
  const animationList: Animation[] = [];
  const animate = (
    element: HTMLElement,
    id: string,
    frames: Keyframe[],
    easing = "linear",
  ) => {
    const animation = element.animate(frames, {
      duration,
      easing,
      fill: "both",
    });
    animation.id = id;
    animationList.push(animation);
    return animation;
  };
  if (reduced) {
    animate(layer, "menu-card-reduced-fade", [{ opacity: 1 }, { opacity: 0 }]);
  } else {
    const rect = picture?.rect;
    const width = rect?.width || Math.min(240, innerWidth / 2);
    const height = rect?.height || 100;
    const left = rect?.left ?? (innerWidth - width) / 2;
    const top = rect?.top ?? (innerHeight - height) / 2;
    const card = document.createElement("div");
    card.className = "field-card";
    card.dataset.menuCard = id;
    Object.assign(card.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
    });
    const heading = document.createElement("strong");
    heading.textContent = picture?.title || title;
    card.append(heading);
    if (picture?.detail) {
      const detail = document.createElement("span");
      detail.textContent = picture.detail;
      if (id.startsWith("genre-")) detail.className = "field-card-status";
      card.append(detail);
    }
    if (picture?.status) {
      const status = document.createElement("small");
      status.textContent = picture.status;
      if (!id.startsWith("genre-")) status.className = "field-card-status";
      card.append(status);
    }
    if (landing) backdrop.before(card);
    else backdrop.after(card);

    const cover = `translate(${-left}px,${-top}px) scale(${innerWidth / width},${innerHeight / height})`;
    animate(
      card,
      landing ? "menu-card-collapse" : "menu-card-expand",
      [landing ? cover : "none", landing ? "none" : cover].map((transform) => ({
        transform,
      })),
      "cubic-bezier(.65,0,.25,1)",
    );
    animate(
      landing ? backdrop : layer,
      "menu-card-crossfade",
      landing
        ? [{ opacity: 1 }, { opacity: 0, offset: 0.35 }, { opacity: 0 }]
        : [{ opacity: 1 }, { opacity: 1, offset: 0.68 }, { opacity: 0 }],
    );
  }
  return animationList;
}

/** Pictures and input blocking belong to the effect. The menu renderer runs independently. */
export function playMenuCardTransition(options: CardTransition) {
  const { landing, reduced, done } = options;
  if (document.hidden || typeof Element.prototype.animate !== "function")
    return;
  const layer = document.createElement("div");
  layer.className = "menu-card-transition";
  layer.inert = true;
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("popover", "manual");
  const restoreVisibility = landing?.style.visibility;
  const landingScroll = landing?.parentElement?.scrollTop;
  let active = true;
  let frame = 0;
  let animations: Animation[] = [];
  const releaseInput = guardMenuTransitionInput(() => active);
  releaseInput.captureHeld();
  const listeners = new AbortController();
  const cancel = () => {
    if (!active) return;
    active = false;
    listeners.abort();
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
    animations.forEach((animation) => animation.cancel());
    layer.remove();
    if (landing && !reduced) landing.style.visibility = restoreVisibility ?? "";
    if (landing?.isConnected) restoreMenuCard(landing, landingScroll);
    releaseInput();
    done?.();
  };
  let timeout = setTimeout(cancel, 1200);
  const { signal } = listeners;
  window.addEventListener("blur", cancel, { signal });
  window.addEventListener("pagehide", cancel, { signal });
  document.addEventListener("visibilitychange", cancel, { signal });
  document.addEventListener("swarm-motion-preference", cancel, { signal });
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener(
    "change",
    cancel,
    { signal },
  );
  const start = () => {
    if (!active) return;
    clearTimeout(timeout);
    timeout = setTimeout(cancel, 1200);
    if (landing) {
      restoreMenuCard(landing, landingScroll);
      if (!reduced) landing.style.visibility = "hidden";
    }
    animations = drawMenuCardMotion(layer, options);
    animations[0]!.finished.then(cancel, cancel);
    window.addEventListener("resize", cancel, { signal });
    document.addEventListener("fullscreenchange", cancel, { signal });
  };
  // Fullscreen can resolve before its viewport event is delivered. Start on
  // the next paint so this event settles before the effect measures the screen.
  void waitForFullscreenTransition().then(() => {
    if (active) frame = requestAnimationFrame(start);
  });
  return cancel;
}
