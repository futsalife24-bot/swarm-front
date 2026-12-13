import "./screen-transition.css";
import { guardMenuTransitionInput } from "./menu-transition-input";
import {
  captureMenuCard,
  findMenuCard,
  menuCardForDestination,
  playMenuCardTransition,
  restoreMenuCard,
} from "./menu-card-transition";
import { isMenuCardRoutePending } from "./menu-route";
import { animateShutterStrip } from "./split-shutter-motion";
import {
  playTitleMenuCutin,
  TITLE_CUTIN_DURATION,
  TITLE_CUTIN_PREROLL,
  titleCutinRoute,
  type TitleCutinRoute,
  warmTitleMenuCutin,
} from "./title-menu-cutin";

const mounted = new WeakSet<HTMLElement>();
let prepareDialogShutter: (() => (() => boolean) | undefined) | undefined;
let queueCardRiser: ((reveal: () => void) => void) | undefined;

export function afterMenuCardTransition(reveal: () => void) {
  if (!queueCardRiser) return false;
  queueCardRiser(reveal);
  return true;
}

/**
 * R7 B: 画面型ダイアログ（設定・音声設定・サウンドテスト・作戦選択）の遷移。
 * 開く前の画面を撮って返す。返した関数を開いた時点で呼ぶとスプリットシャッターを1回再生する。
 * 撮れない（未対応・動きを減らす設定・非表示）ときは undefined。
 */
export function prepareScreenDialogShutter() {
  return prepareDialogShutter?.();
}
const menuSelector =
  ".home-command,.menu-screen,.front-settings,.layout-editor,.front-pause,.room-entry,.lobby,.front-lobby,.armory,.result";

// Each band has an inert style scope: the real page never sees copied
// IDs/dialogs, and changing body[data-screen] cannot restyle the outgoing view.
let cachedStyles = "";
let cachedSources: CSSStyleSheet[] = [];
let cachedSheet: CSSStyleSheet | undefined;
function snapshotStyles() {
  const sources = Array.from(document.styleSheets);
  if (
    cachedSheet &&
    sources.length === cachedSources.length &&
    sources.every((sheet, i) => sheet === cachedSources[i])
  )
    return cachedSheet;
  cachedSources = sources;
  const flatten = (sheet: CSSStyleSheet): string => {
    try {
      return Array.from(sheet.cssRules, (rule) => {
        if (rule instanceof CSSImportRule && rule.styleSheet) {
          const imported = flatten(rule.styleSheet);
          return rule.media.mediaText
            ? `@media ${rule.media.mediaText}{${imported}}`
            : imported;
        }
        return rule.cssText;
      }).join("\n");
    } catch {
      return "";
    }
  };
  const css = sources.map(flatten).join("\n").replaceAll(":root", "html");
  if (!cachedSheet || css !== cachedStyles) {
    cachedStyles = css;
    cachedSheet = new CSSStyleSheet();
    cachedSheet.replaceSync(css);
  }
  return cachedSheet;
}
function freeze(source: HTMLElement): HTMLElement {
  const bounds = source.getBoundingClientRect();
  const bottom = Math.min(innerHeight, bounds.bottom),
    top = Math.max(0, bounds.top);
  const originals: HTMLElement[] = [];
  const copies: HTMLElement[] = [];
  const cloneVisible = (node: Node): Node => {
    const clone = node.cloneNode(false);
    if (node instanceof Element) {
      originals.push(node as HTMLElement);
      copies.push(clone as HTMLElement);
    }
    if (
      node instanceof HTMLElement &&
      node !== source &&
      !node.matches("dialog[open]") &&
      !node.querySelector("dialog[open]")
    ) {
      const rect = node.getBoundingClientRect();
      if (
        (rect.height > 0 && (rect.top >= bottom || rect.bottom <= top)) ||
        node.hidden
      ) {
        const box = clone as HTMLElement;
        Object.assign(box.style, {
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          boxSizing: "border-box",
          overflow: "hidden",
        });
        return box;
      }
    }
    for (const child of node.childNodes) clone.appendChild(cloneVisible(child));
    return clone;
  };
  const copy = cloneVisible(source) as HTMLElement;
  originals.forEach((node, i) => {
    const clone = copies[i]!;
    clone.removeAttribute("autofocus");
    // The live screen owns the fixed corner controls throughout the transition.
    if (node.matches("[data-menu-back],[data-menu-toggle]"))
      clone.style.visibility = "hidden";
    for (const attribute of Array.from(clone.attributes))
      if (attribute.name.startsWith("on"))
        clone.removeAttribute(attribute.name);
    if (node instanceof HTMLMediaElement || node instanceof HTMLIFrameElement) {
      const still = document.createElement("div");
      still.style.width = `${node.clientWidth}px`;
      still.style.height = `${node.clientHeight}px`;
      clone.replaceWith(still);
    }
    if (node instanceof HTMLCanvasElement) {
      try {
        const image = document.createElement("img");
        image.src = node.toDataURL();
        image.style.width = `${node.clientWidth}px`;
        image.style.height = `${node.clientHeight}px`;
        clone.replaceWith(image);
      } catch {
        clone.remove();
      }
    }
    if (node instanceof HTMLInputElement) {
      clone.setAttribute("value", node.value);
      if (node.checked) clone.setAttribute("checked", "");
      else clone.removeAttribute("checked");
    }
    if (node instanceof HTMLSelectElement)
      for (const option of Array.from((clone as HTMLSelectElement).options))
        option.toggleAttribute("selected", option.value === node.value);
    if (node.scrollTop || node.scrollLeft) {
      clone.dataset.shutterTop = String(node.scrollTop);
      clone.dataset.shutterLeft = String(node.scrollLeft);
    }
  });
  return copy;
}

function mountFrozenScene(
  host: HTMLElement,
  sheet: CSSStyleSheet,
  scene: HTMLElement,
) {
  const shadow = host.attachShadow({ mode: "open" });
  shadow.adoptedStyleSheets = [sheet];
  const staticStyle = document.createElement("style");
  staticStyle.textContent =
    "html,body{width:100vw!important;height:100dvh!important;overflow:hidden!important}html{background:#080e13}*,*::before,*::after{animation:none!important;transition:none!important;pointer-events:none!important}dialog{z-index:10000}";
  shadow.append(staticStyle, scene);
  for (const scroll of shadow.querySelectorAll<HTMLElement>(
    "[data-shutter-top]",
  )) {
    scroll.scrollTop = Number(scroll.dataset.shutterTop);
    scroll.scrollLeft = Number(scroll.dataset.shutterLeft);
  }
}

/** Observe navigation without replaying clicks or delaying save/network actions. */
export function mountScreenTransitions(root: HTMLElement) {
  if (mounted.has(root)) return;
  mounted.add(root);
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const reduced = () =>
    preference.matches ||
    document.documentElement.dataset.menuReducedMotion === "true";
  const supported =
    typeof CSSStyleSheet !== "undefined" &&
    "replaceSync" in CSSStyleSheet.prototype &&
    "adoptedStyleSheets" in ShadowRoot.prototype;
  if (!supported) return;
  // Prepare shared CSS while the accepted title entry is idle, before a tap.
  setTimeout(() => {
    if (reduced() || document.hidden) return;
    snapshotStyles();
    // 初回のカットインの描画コスト（粒子・文字面・フォント）も同じ待機中に先に払う。
    warmTitleMenuCutin();
  }, 0);
  let overlay: HTMLElement | undefined;
  const inputGuard = guardMenuTransitionInput(() => !!overlay);
  let pending: MutationObserver | undefined;
  let active: MutationObserver | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let pendingExpiry: ReturnType<typeof setTimeout> | undefined;
  let animations: Animation[] = [];
  let stopCard: (() => void) | undefined;
  let stopRaise: (() => void) | undefined;
  let genreOrigin: string | undefined;
  const cardScroll = new Map<string, number>();
  const queuedRisers: (() => void)[] = [];
  const revealRisers = () => {
    queueCardRiser = undefined;
    queuedRisers.splice(0).forEach((reveal) => reveal());
  };
  const stopWatching = () => {
    pending?.disconnect();
    pending = undefined;
    clearTimeout(pendingExpiry);
  };
  const clear = () => {
    stopWatching();
    active?.disconnect();
    active = undefined;
    clearTimeout(expiry);
    animations.forEach((animation) => animation.cancel());
    animations = [];
    overlay?.remove();
    overlay = undefined;
    stopRaise?.();
    stopRaise = undefined;
    stopCard?.();
    revealRisers();
  };
  const currentDialog = () =>
    Array.from(
      document.querySelectorAll<HTMLDialogElement>(
        "dialog[open]:not(.title-entry)",
      ),
    ).at(-1);
  const identity = () => {
    const screen = root.querySelector(menuSelector);
    return `${screen?.className ?? ""}|${root.querySelector("h1")?.textContent ?? ""}`;
  };
  const buildScene = (dialog: HTMLDialogElement | undefined) => {
    const sheet = snapshotStyles();
    const scene = document.documentElement.cloneNode(false) as HTMLElement;
    const body = document.body.cloneNode(false) as HTMLElement;
    scene.append(body);
    const frozenRoot = freeze(root);
    body.append(frozenRoot);
    if (dialog) {
      // Keep the dialog's ancestor selectors and inherited typography intact.
      // Body-mounted dialogs already have the same ancestry in the snapshot.
      if (!root.contains(dialog)) body.append(freeze(dialog));
      const backdrop = document.createElement("div");
      const style = getComputedStyle(dialog, "::backdrop");
      Object.assign(backdrop.style, {
        position: "fixed",
        inset: "0",
        background: style.background,
        backdropFilter: style.backdropFilter,
        zIndex: "9999",
      });
      const frozenDialog = Array.from(body.querySelectorAll("dialog[open]")).at(
        -1,
      );
      frozenDialog?.before(backdrop);
    }
    // Native dialogs become static visual surfaces inside the inert shadow.
    for (const native of body.querySelectorAll<HTMLDialogElement>(
      "dialog[open]",
    )) {
      const original = native.id ? document.getElementById(native.id) : dialog;
      if (!original) continue;
      const rect = original.getBoundingClientRect();
      Object.assign(native.style, {
        position: "fixed",
        margin: "0",
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        boxSizing: "border-box",
        display: "block",
      });
    }
    return { sheet, scene };
  };
  const playShutter = (sheet: CSSStyleSheet, scene: HTMLElement) => {
    const layer = document.createElement("div");
    layer.className = "split-shutter";
    layer.setAttribute("aria-hidden", "true");
    layer.inert = true;
    // Share the native top layer without modal/focus/lifecycle side effects.
    layer.setAttribute("popover", "manual");
    document.body.append(layer);
    overlay = layer;
    inputGuard.captureHeld();
    try {
      layer.showPopover();
    } catch {
      /* Fixed stacking on older browsers. */
    }
    for (let i = 0; i < 6; i++) {
      const strip = document.createElement("div");
      strip.className = "split-shutter-strip";
      strip.style.clipPath = `inset(${(i * 100) / 6}% 0 ${100 - ((i + 1) * 100) / 6}% 0)`;
      layer.append(strip);
      mountFrozenScene(strip, sheet, scene.cloneNode(true) as HTMLElement);
      animations.push(animateShutterStrip(strip, i));
    }
    active = new MutationObserver(() => {
      if (!root.querySelector(menuSelector)) clear();
    });
    active.observe(root, { childList: true });
    expiry = setTimeout(clear, 550);
  };
  // R7: タイトル→メニューの遷移だけ、シャッターの代わりにカットインを1回再生する。
  // 押したタイトルのボタンで決まる。次の遷移へは持ち越さない。
  let titleRoute: TitleCutinRoute | undefined;
  const destinationName = () => {
    const heading =
      currentDialog()?.querySelector("h2") ?? root.querySelector("h1");
    return heading?.textContent?.trim() ?? "";
  };
  // タイトル経路: 遷移先の戻る・☰ が帯より先にタイトルの上へ出ないよう、帯が画面を覆い切るまで隠す
  // （CSS の html[data-title-cutin-pending]）。画面型ダイアログの戻る・☰ は top layer のポップオーバーで、
  // カットインの層より後に最前面へ出ることがある（層の出し直しは非同期の toggle イベント）。
  // 最後に隠した側だけが戻せる（前の遷移の後始末で、次の遷移の非表示を外さない）。
  let navHold: object | undefined;
  const hideNav = () => {
    const token = {};
    navHold = token;
    document.documentElement.setAttribute("data-title-cutin-pending", "");
    return () => {
      if (navHold !== token) return;
      navHold = undefined;
      document.documentElement.removeAttribute("data-title-cutin-pending");
    };
  };
  const playCutin = (
    sheet: CSSStyleSheet,
    scene: HTMLElement,
    route: TitleCutinRoute,
    behind?: HTMLElement,
  ) => {
    const hiddenNav = hideNav();
    const layer = document.createElement("div");
    layer.setAttribute("aria-hidden", "true");
    layer.inert = true;
    layer.setAttribute("popover", "manual");
    document.body.append(layer);
    overlay = layer;
    inputGuard.captureHeld();
    // 層より前に最前面へ出ていたもの（開いた直後の画面型ダイアログなど）は、もともと層の下にある。
    let under = new Set<Element>();
    try {
      under = new Set(document.querySelectorAll(":popover-open, dialog:modal"));
    } catch {
      /* Older selector support: treat everything as possibly above. */
    }
    const restack = () => {
      try {
        layer.hidePopover();
        layer.showPopover();
      } catch {
        /* Fixed stacking on older browsers. */
      }
    };
    try {
      layer.showPopover();
    } catch {
      /* Fixed stacking on older browsers. */
    }
    // 遷移先のダイアログの角ボタン（戻る・☰）は後から最前面に出る。
    // カットイン中はその上へ出し直し、帯が抜けるときに自然に見せる。
    // 出し直しは層全体を描き直すので、滑り込み中には行わない: 戻る・☰ は帯が覆い切るまで
    // 隠れている（hideNav）ので、ホールド開始で出し直す。層の下にあるものの通知では出し直さない。
    let covered = false;
    let restackOnCover = false;
    const raise = (event: Event) => {
      const target = event.target;
      if (
        target === layer ||
        (event as ToggleEvent).newState !== "open" ||
        !(target instanceof Element) ||
        under.has(target)
      )
        return;
      if (
        !covered &&
        target.querySelector("[data-menu-back],[data-menu-toggle]") &&
        !target.querySelector(
          ":scope > :not([data-menu-back],[data-menu-toggle])",
        )
      ) {
        restackOnCover = true;
        return;
      }
      restack();
    };
    document.addEventListener("toggle", raise, true);
    stopRaise = () => document.removeEventListener("toggle", raise, true);
    const showNav = () => {
      covered = true;
      if (restackOnCover && overlay === layer) restack();
      hiddenNav();
    };
    const freezeHost = document.createElement("div");
    // 実ロビーは帯が覆うまで別レイヤーで保持する。旧ホームの複製を重ねない。
    if (!document.querySelector("#live-lobby[data-ready]"))
      mountFrozenScene(freezeHost, sheet, scene);
    animations = playTitleMenuCutin(
      layer,
      freezeHost,
      route,
      route.name || destinationName(),
      behind,
      showNav,
    );
    void animations[0]!.finished.then(
      () => {
        if (overlay === layer) clear();
      },
      () => {},
    );
    active = new MutationObserver(() => {
      if (!root.querySelector(menuSelector)) clear();
    });
    active.observe(root, { childList: true });
    // 通常は帯の終了で外す。これは保険（初回描画で開始がずれた分も見込む）。
    expiry = setTimeout(
      clear,
      TITLE_CUTIN_PREROLL + TITLE_CUTIN_DURATION + 750,
    );
  };
  const capture = (event: Event) => {
    // The outgoing picture still covers the destination: never let another
    // activation hit a button the player cannot yet see.
    if (overlay || stopCard) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    clear();
    titleRoute = undefined;
    if (
      document.hidden ||
      isMenuCardRoutePending() ||
      document.querySelector(".title-entry") ||
      !root.querySelector(menuSelector)
    )
      return;
    const target = event.target instanceof Element ? event.target : null;
    const dialog = currentDialog();
    // These views own their transitions. A second shutter would duplicate the
    // outgoing modal and swallow the first tap on the newly visible controls.
    const skipShutter =
      target?.closest(
        "[data-menu-toggle],.menu-navigation-drawer,.weapon-detail-dialog,.weapon-workshop,.gear-weapon-list [data-row]",
      ) ||
      dialog?.matches(
        ".menu-navigation-drawer,.weapon-detail-dialog,.workshop-confirm",
      );
    if (!target || (!root.contains(target) && !dialog?.contains(target)))
      return;
    if (event instanceof KeyboardEvent && event.key !== "Escape") return;
    if (!(event instanceof KeyboardEvent) && !target.closest("button,a"))
      return;
    const button = target.closest<HTMLButtonElement>("button");
    const goBack =
      event instanceof KeyboardEvent ||
      !!button?.matches(
        "[data-menu-back],#pt-genres,#workshop-back,#buddy-back",
      );
    const drawerDestination = button?.dataset.menuDestination;
    const opener = button?.dataset.menuCardOpener;
    if (skipShutter && !drawerDestination && !opener && !goBack) return;
    if (
      button?.matches(
        "[data-front-slot],[data-equip],[data-lock],[data-accessory-equip],[data-accessory-lock],#base-upgrades,#base-fusions,#front-save-pool,[data-growth-plus],[data-growth-minus]",
      )
    )
      return;
    const before = identity();
    const oldFirst = root.firstElementChild;
    const oldCard = oldFirst?.getAttribute("data-menu-card-destination");
    const pressedCard = button?.dataset.menuCard;
    const picture = captureMenuCard(button);
    const drawerCard = drawerDestination
      ? menuCardForDestination(drawerDestination)
      : undefined;
    const lessMotion = reduced();
    // A first-visit guide can open synchronously with the destination. Commit
    // and open it normally, but let its own entrance follow the screen motion.
    if (pressedCard || drawerCard || opener)
      queueCardRiser = (reveal) => queuedRisers.push(reveal);
    const shutterOwned = new Set(
      document.querySelectorAll('dialog[data-motion="shutter"]'),
    );
    const frozen = lessMotion ? undefined : buildScene(dialog);
    // 動きを減らす設定では選ばない（通常の遷移に落とす）。
    if (frozen && !dialog && !goBack)
      titleRoute = titleCutinRoute(root, button);
    const start = () => {
      const nextDialog = currentDialog();
      // R7 B: 画面型ダイアログは開く側が明示的にシャッターを1回だけ再生する（R7-3）。
      // ここで重ねて再生しない。経路（サイドメニュー経由など）で動きを変えない（R7-2）。
      if (
        Array.from(
          document.querySelectorAll('dialog[data-motion="shutter"]'),
        ).some((node) => !shutterOwned.has(node))
      ) {
        stopWatching();
        revealRisers();
        return;
      }
      if (identity() === before && nextDialog === dialog) return;
      if (titleRoute) {
        const route = titleRoute;
        titleRoute = undefined;
        // R7 C の確認（せり上がり）と戦闘への移行はカットインにしない。
        const riser =
          identity() === before && nextDialog?.dataset.motion === "riser";
        if (!riser && frozen && root.querySelector(menuSelector)) {
          stopWatching();
          revealRisers();
          // 新しく開いたダイアログ（エネミーレポートなど）や差し替わった画面（基地など）は、
          // 凍結したタイトルの下で見えないので、帯が覆い切るまで描かない。
          playCutin(
            frozen.sheet,
            frozen.scene,
            route,
            nextDialog !== dialog
              ? nextDialog
              : identity() !== before
                ? root
                : undefined,
          );
          return;
        }
      }
      const nextFirst = root.firstElementChild;
      const nextCard = nextFirst?.getAttribute("data-menu-card-destination");
      const returningToGenres = !!root.querySelector(".pt-armory-genres");
      const returningToBase = !!root.querySelector(".pt-base-menu");
      const previousId =
        goBack && oldCard
          ? returningToGenres
            ? (genreOrigin ?? oldCard)
            : returningToBase && oldCard.startsWith("genre-")
              ? menuCardForDestination("armory")
              : oldCard
          : undefined;
      const landing = previousId && findMenuCard(root, previousId);
      const listFilter =
        !drawerCard &&
        oldCard &&
        oldFirst?.querySelector(".gear-weapon-list") &&
        nextFirst?.querySelector(".gear-weapon-list");
      const entering =
        !goBack && !listFilter && nextCard !== oldCard && nextCard;
      const cardId = landing ? previousId : entering;
      if (cardId && oldFirst !== nextFirst) {
        stopWatching();
        if (landing) {
          restoreMenuCard(landing, cardScroll.get(cardId));
          if (returningToGenres) genreOrigin = undefined;
        } else if (pressedCard === cardId && picture?.scrollTop !== undefined) {
          cardScroll.set(cardId, picture.scrollTop);
          if (cardId.startsWith("genre-")) genreOrigin = cardId;
        } else cardScroll.delete(cardId);
        if (frozen && !landing && pressedCard === cardId) {
          const original = findMenuCard(frozen.scene, cardId);
          if (original) original.style.visibility = "hidden";
        }
        stopCard = playMenuCardTransition({
          id: cardId,
          title: root.querySelector("h1")?.textContent ?? "",
          picture,
          landing: landing || undefined,
          drawBackdrop: frozen
            ? (backdrop) =>
                mountFrozenScene(backdrop, frozen.sheet, frozen.scene)
            : undefined,
          reduced: lessMotion,
          done: () => {
            stopCard = undefined;
            revealRisers();
          },
        });
        if (!stopCard) revealRisers();
        return;
      }
      // R7 C: 確認・一時停止の開閉は、そのパネルのせり上がりだけで表す。
      // 同じ画面の上での開閉に、画面全体のシャッターを重ねない（R7-1）。
      if (
        identity() === before &&
        (dialog?.dataset.motion === "riser" ||
          nextDialog?.dataset.motion === "riser")
      ) {
        clear();
        return;
      }
      // Do not cover a battle or its loading/choice UI.
      if (!root.querySelector(menuSelector)) {
        clear();
        return;
      }
      stopWatching();
      revealRisers();
      if (!skipShutter && frozen) playShutter(frozen.sheet, frozen.scene);
    };
    pending = new MutationObserver(() => {
      start();
      if (!pending) return;
      document.querySelectorAll("dialog").forEach((node) =>
        pending?.observe(node, {
          attributes: true,
          attributeFilter: ["open"],
        }),
      );
      // Equipment selection/sorting can replace the same screen's entire DOM.
      if (
        root.firstElementChild !== oldFirst &&
        identity() === before &&
        currentDialog() === dialog
      )
        clear();
    });
    pending.observe(root, { childList: true });
    pending.observe(document.body, { childList: true });
    // showModal() on an existing closed dialog only changes its open attribute.
    document
      .querySelectorAll("dialog")
      .forEach((node) =>
        pending?.observe(node, { attributes: true, attributeFilter: ["open"] }),
      );
    pendingExpiry = setTimeout(() => {
      titleRoute = undefined;
      clear();
    }, 900);
  };
  // R7 B: 画面型ダイアログを開く側が呼ぶ。開く前の画面を撮り、開いた時点で再生する。
  prepareDialogShutter = () => {
    if (
      reduced() ||
      document.hidden ||
      document.querySelector(".title-entry") ||
      !root.querySelector(menuSelector)
    )
      return undefined;
    const outgoing = Array.from(
      document.querySelectorAll<HTMLDialogElement>(
        "dialog[open]:not(.title-entry):not(.menu-navigation-drawer)",
      ),
    ).at(-1);
    const { sheet, scene } = buildScene(outgoing);
    // タイトルのボタンから開く画面型ダイアログ（作戦選択・設定）もカットインに差し替える。
    const route = outgoing ? undefined : titleRoute;
    titleRoute = undefined;
    // タイトル経路: ダイアログは呼び出し側がこの後に開くので、層を出す前から戻る・☰ を隠しておく
    // （カットインの再生中は playCutin が引き継ぐ）。再生されなかった場合はすぐ、開かれなかった場合も時間で戻す。
    let restoreNav = () => {};
    if (route) {
      const showNav = hideNav();
      const fallback = setTimeout(showNav, 2000);
      restoreNav = () => {
        clearTimeout(fallback);
        showNav();
      };
    }
    return () => {
      if (reduced() || document.hidden) {
        restoreNav();
        return false;
      }
      clear();
      // 裏で開いた画面型ダイアログは、帯が覆い切るまで描かない（初回の描画で滑り込みが飛ばないように）。
      if (route) playCutin(sheet, scene, route, currentDialog());
      else playShutter(sheet, scene);
      restoreNav();
      return true;
    };
  };
  document.addEventListener("click", capture, true);
  document.addEventListener("keydown", capture, true);
  // Card motion handles viewport changes itself after its initial fullscreen wait.
  const clearShutter = () => {
    if (!stopCard) clear();
  };
  window.addEventListener("resize", clearShutter);
  window.addEventListener("blur", clear);
  document.addEventListener("visibilitychange", clear);
  document.addEventListener("fullscreenchange", clearShutter);
  document.addEventListener("swarm-motion-preference", clear);
  preference.addEventListener("change", clear);
}
