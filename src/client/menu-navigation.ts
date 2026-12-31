import { navigateMenu } from "./menu-route";
import type { BattleCheckpoint } from "./battle-checkpoint";
import {
  captureMenuCard,
  menuCardForDestination,
  type MenuCardPicture,
} from "./menu-card-transition";
import "./menu-navigation.css";

const destinations = {
  base: "基地",
  gear: "出撃準備",
  armory: "武器一覧",
  workshop: "工房",
  supply: "補給",
  voiceShop: "ショップ",
  report: "エネミーレポート",
  settings: "設定・操作",
  title: "タイトル",
} as const;
export type MenuDestination = keyof typeof destinations;

/** 場所の表示名の唯一の正（基地カード・見出し・案内文はここから読む）。 */
export function destinationLabel(destination: MenuDestination) {
  return destinations[destination];
}

export function readMenuDestination(
  value: string | null,
): MenuDestination | undefined {
  if (value && Object.hasOwn(destinations, value))
    return value as MenuDestination;
}

/** 前回の画面を指すURLは、中断した作戦の選択に割り込ませない。 */
export function campaignEntry(search: string, checkpoint?: BattleCheckpoint) {
  if (checkpoint) return { resume: true };
  const query = new URLSearchParams(search);
  return {
    menu: readMenuDestination(query.get("menu")),
    base: query.get("base") === "1",
    solo: query.get("solo") === "1",
  };
}

export function visitCampaignMenu(
  destination: MenuDestination,
  picture?: MenuCardPicture,
) {
  const id = menuCardForDestination(destination);
  navigateMenu(
    import.meta.env.BASE_URL + "?base=1&menu=" + destination,
    id ? { id, picture } : undefined,
  );
}

type MenuNavigation = {
  go: (destination: MenuDestination, source?: MenuCardPicture) => void;
  back: () => void;
  enabled?: (destination: MenuDestination) => boolean;
};

const exitGuards = new WeakMap<Element, (proceed: () => void) => void>();
export function guardMenuExit(
  panel: Element,
  guard: (proceed: () => void) => void,
) {
  exitGuards.set(panel, guard);
}

function openDrawer(
  trigger: HTMLButtonElement,
  current: MenuDestination | undefined,
  options: MenuNavigation,
) {
  const drawer = document.createElement("dialog");
  drawer.className = "menu-navigation-drawer";
  drawer.setAttribute("aria-label", "サイドメニュー");
  drawer.innerHTML =
    '<header><h2>メニュー</h2><button type="button" data-drawer-close aria-label="メニューを閉じる">×</button></header><nav aria-label="主要画面"></nav>';
  const nav = drawer.querySelector("nav")!;
  const close = () => drawer.close();
  for (const [key, label] of Object.entries(destinations)) {
    const destination = key as MenuDestination;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.menuDestination = destination;
    button.textContent = label;
    if (destination === current) button.setAttribute("aria-current", "page");
    if (options.enabled && !options.enabled(destination))
      button.disabled = true;
    button.onclick = () => {
      const source = menuCardForDestination(destination)
        ? captureMenuCard(button)
        : undefined;
      close();
      if (destination === current) return;
      // Release native modal focus and run each menu's existing cleanup.
      document
        .querySelectorAll<HTMLDialogElement>("dialog[open]")
        .forEach((d) => d.close());
      const proceed = () => options.go(destination, source);
      const panel = trigger.closest("section");
      const guard = panel && exitGuards.get(panel);
      if (guard) guard(proceed);
      else proceed();
    };
    nav.append(button);
  }
  drawer.querySelector<HTMLButtonElement>("[data-drawer-close]")!.onclick =
    close;
  drawer.addEventListener("click", (event) => {
    const rect = drawer.getBoundingClientRect();
    if (
      event.target === drawer &&
      (event.clientX < rect.left ||
        event.clientY < rect.top ||
        event.clientX >= rect.right ||
        event.clientY >= rect.bottom)
    )
      close();
  });
  let start: Touch | undefined;
  drawer.addEventListener(
    "touchstart",
    (event) => {
      start = event.touches[0];
    },
    { passive: true },
  );
  drawer.addEventListener(
    "touchend",
    (event) => {
      const end = event.changedTouches[0];
      if (
        start &&
        end &&
        start.clientX - end.clientX > 48 &&
        Math.abs(start.clientY - end.clientY) < 48
      )
        close();
      start = undefined;
    },
    { passive: true },
  );
  drawer.addEventListener(
    "close",
    () => {
      trigger.setAttribute("aria-expanded", "false");
      drawer.remove();
    },
    { once: true },
  );
  document.body.append(drawer);
  trigger.setAttribute("aria-expanded", "true");
  drawer.showModal();
}

const existingBack = [
  "#report-close",
  ".dialog-close",
  "#workshop-back",
  "#layout-cancel",
  "#pt-daily-home",
  "#regear",
  "#front-settings-back",
  "#front-dialog-back",
  "#base-back",
  "#front-back",
  "#buddy-back",
  "#pt-genres",
  "#armory-home",
  "#home",
  "#leave-lobby",
  "#front-leave",
].join(",");
const menus = new Set([
  "title",
  "gear",
  "armory",
  "base",
  "buddy",
  "supply",
  "voiceShop",
  "workshop",
  "accessories",
  "growth",
  "prep",
  "rooms",
  "lobby",
  "result",
  "daily-result",
  "settings",
  "anomaly-test",
]);

/** Attach to the actual header after a menu renderer replaces its content. */
export function installMenuNavigation(
  ui: HTMLElement,
  options: MenuNavigation,
) {
  let menuContext = false;
  let active:
    | {
        header: HTMLElement;
        frame: HTMLElement;
        back: HTMLButtonElement;
        toggle: HTMLButtonElement;
      }
    | undefined;
  const align = () => {
    if (!active || !active.header.getClientRects().length) return;
    const { header, frame, back, toggle } = active;
    const viewportWidth = document.documentElement.clientWidth;
    const frameBounds = frame.getBoundingClientRect();
    const rowBounds = header.getBoundingClientRect();
    const backWidth = back.offsetWidth;
    const toggleWidth = toggle.offsetWidth;
    header.style.setProperty(
      "--menu-navigation-frame-left",
      `${frameBounds.left}px`,
    );
    header.style.setProperty(
      "--menu-navigation-frame-right",
      `${viewportWidth - frameBounds.right}px`,
    );
    header.style.setProperty(
      "--menu-navigation-header-left",
      `${rowBounds.left}px`,
    );
    header.style.setProperty(
      "--menu-navigation-header-right",
      `${viewportWidth - rowBounds.right}px`,
    );
    header.style.setProperty("--menu-navigation-back-width", `${backWidth}px`);
    header.style.setProperty(
      "--menu-navigation-toggle-width",
      `${toggleWidth}px`,
    );
    // Inline padding can change the row height when a tool group wraps.
    const { top, height } = header.getBoundingClientRect();
    header.style.setProperty(
      "--menu-navigation-row-center",
      `${top + height / 2}px`,
    );
  };
  // Updating header padding can resize the observed row. Write on the next frame.
  let alignmentFrame = 0;
  const sizes = new ResizeObserver(() => {
    if (alignmentFrame) return;
    alignmentFrame = requestAnimationFrame(() => {
      alignmentFrame = 0;
      align();
    });
  });
  const ensureHeader = () => {
    const screen = document.body.dataset.screen ?? "";
    // The same layout editor is reachable from settings and from a live battle.
    if (screen !== "layout")
      menuContext =
        menus.has(screen) || !!ui.querySelector(".front-result-panel");
    if (!menuContext || ui.hidden) return;
    const modal = Array.from(
      document.querySelectorAll<HTMLDialogElement>("dialog[open]"),
    ).at(-1);
    if (!modal && screen === "title") return;
    if (
      modal &&
      (modal.querySelector(
        "#pt-save-conflict, #pt-save-retry, #pt-export-unsaved, [data-voice-shop-confirm]",
      ) ||
        !modal.matches(".menu-dialog,.bestiary") ||
        !modal.querySelector(
          ":scope > header > :is(.dialog-close,#report-close)",
        ))
    )
      return;
    const header =
      modal?.querySelector<HTMLElement>(":scope > header") ??
      ui.querySelector<HTMLElement>(
        ":scope > section > header,.result-summary > header",
      );
    if (!header) return;
    if (header.classList.contains("menu-navigation-header")) return header;
    const frame = modal ?? header.closest<HTMLElement>("#ui > section");
    if (!frame) return;
    const current = modal?.matches(".bestiary")
      ? "report"
      : modal?.querySelector("#settings-preferences,#volume")
        ? "settings"
        : ui.querySelector(".weapon-workshop")
          ? "workshop"
          : (readMenuDestination(screen) ??
            (screen === "prep" ? "gear" : undefined));
    const source = (modal ?? ui).querySelector<HTMLButtonElement>(existingBack);
    const back = document.createElement("button");
    back.type = "button";
    back.dataset.menuBack = "";
    back.textContent = "‹ 戻る";
    back.setAttribute("aria-label", "戻る");
    back.onclick = () => (source ? source.click() : options.back());
    const restoreFocus = modal && document.activeElement === source;
    if (source) source.hidden = true;
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.dataset.menuToggle = "";
    toggle.textContent = "☰";
    toggle.setAttribute("aria-label", "サイドメニューを開く");
    toggle.setAttribute("aria-haspopup", "dialog");
    toggle.setAttribute("aria-expanded", "false");
    toggle.onclick = () => openDrawer(toggle, current, options);
    frame.classList.add("menu-navigation-panel");
    header.classList.add("menu-navigation-header");
    if (modal && typeof HTMLElement.prototype.showPopover === "function") {
      // A top-layer descendant stays interactive in the native modal without
      // inheriting the dialog's clipping or entrance transform.
      const navigation = document.createElement("div");
      navigation.className = "modal-menu-navigation";
      navigation.popover = "manual";
      navigation.append(back, toggle);
      header.prepend(navigation);
      navigation.showPopover();
    } else {
      header.prepend(back);
      header.append(toggle);
    }
    if (restoreFocus) back.focus({ preventScroll: true });
    return header;
  };
  const render = () => {
    const header = ensureHeader();
    if (header === active?.header) return;
    sizes.disconnect();
    active = undefined;
    if (!header) return;
    const frame = header.closest<HTMLElement>(".menu-navigation-panel")!;
    const back = header.querySelector<HTMLButtonElement>("[data-menu-back]")!;
    const toggle =
      header.querySelector<HTMLButtonElement>("[data-menu-toggle]")!;
    active = { header, frame, back, toggle };
    for (const element of [frame, header, back, toggle]) {
      sizes.observe(element, { box: "border-box" });
    }
    align();
  };
  const observer = new MutationObserver(render);
  observer.observe(ui, { childList: true });
  observer.observe(document.body, {
    childList: true,
    attributes: true,
    attributeFilter: ["data-screen"],
  });
  // Native dialogs may enter the top layer after a fullscreen request settles.
  document.addEventListener("toggle", render, true);
  window.addEventListener("resize", align);
  document.addEventListener(
    "animationend",
    (event) => {
      if (
        active &&
        (event.target === active.frame || event.target === active.header)
      )
        align();
    },
    true,
  );
  document.addEventListener(
    "scroll",
    (event) => {
      if (
        active &&
        (event.target === ui ||
          event.target === active.frame ||
          event.target === active.header.parentElement)
      )
        align();
    },
    true,
  );
  render();
}
