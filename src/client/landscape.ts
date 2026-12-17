let landscapeRequest: Promise<void> | undefined;
let fullscreenRequest: Promise<void> | undefined;

/** Let entry animation measure the viewport after the initiating touch settles. */
export async function waitForFullscreenTransition() {
  try {
    await fullscreenRequest;
  } catch {
    // A rejected fullscreen request still leaves a usable windowed menu.
  }
}

/** A title tap requests fullscreen and then the native orientation lock.
 * A browser may leave either request pending. In that case animate in the
 * current viewport; the title tracks subsequent changes while it plays.
 */
export async function waitForTitleViewport() {
  if (!landscapeRequest) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      landscapeRequest,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 1200);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Keep native dialogs above an in-flight fullscreen transition from the same tap. */
export function showModalAfterFullscreen(dialog: HTMLDialogElement) {
  const show = () => {
    if (dialog.isConnected && !dialog.open) dialog.showModal();
  };
  if (fullscreenRequest) void fullscreenRequest.then(show, show);
  else show();
}

// CSS blocks portrait before JavaScript loads; inert also blocks keyboard focus.
export function installLandscapeGuard(onPortrait: () => void) {
  // スクロールは各パネル内だけ。戻る・再起動で文書全体のずれを持ち越さない。
  if ("scrollRestoration" in window.history)
    window.history.scrollRestoration = "manual";
  const portrait = matchMedia("(orientation: portrait)");
  // Only actual fullscreen display replaces DOM fullscreen. Installed apps
  // may still use standalone (e.g. before their manifest update is applied).
  const appFullscreen = matchMedia("(display-mode: fullscreen)");
  const gate = document.getElementById("portrait")!;
  const sync = () => {
    const portraitMenu = "dialog[data-portrait-menu][open]";
    const hasPortraitMenu = document.body.querySelector(
      ":scope > " + portraitMenu,
    );
    for (const child of document.body.children) {
      if (child instanceof HTMLElement && child !== gate)
        child.inert =
          portrait.matches &&
          !child.matches(portraitMenu) &&
          !(hasPortraitMenu && child.matches(".menu-navigation-drawer"));
    }
    if (portrait.matches) onPortrait();
  };
  let locking: Promise<boolean> | undefined;
  const lock = (): Promise<boolean> => {
    if (locking) return locking;
    const orientation = window.screen.orientation as ScreenOrientation & {
      lock?: (orientation: "landscape") => Promise<void>;
    };
    locking = (async () => {
      try {
        if (!orientation?.lock) return false;
        await orientation.lock("landscape");
        return true;
      } catch {
        return false;
      }
    })();
    void locking.finally(() => {
      locking = undefined;
    });
    return locking;
  };
  let enteredFullscreen = false;
  let restoreOnReturn = false;
  let lastFullscreenAttempt = -Infinity;
  const enterLandscape = async (fromGesture: boolean) => {
    // Request synchronously within the user's normal start gesture. Awaiting
    // a failed lock first can consume the activation needed for fullscreen.
    if (
      !appFullscreen.matches &&
      !document.fullscreenElement &&
      navigator.maxTouchPoints > 0
    ) {
      try {
        if (fromGesture) lastFullscreenAttempt = performance.now();
        fullscreenRequest = document.documentElement.requestFullscreen?.({
          navigationUI: "hide",
        });
        await fullscreenRequest;
        if (document.fullscreenElement) enteredFullscreen = true;
      } catch {
        // Installed apps can allow locking without browser fullscreen.
      } finally {
        fullscreenRequest = undefined;
      }
    }
    const locked = await lock();
    document.getElementById("landscape-status")!.textContent = locked
      ? ""
      : "このブラウザでは画面を自動で切り替えられません。画面回転ロックを解除して、端末を横向きにしてください。";
    sync();
  };
  const start = (fromGesture = true) => {
    landscapeRequest ??= enterLandscape(fromGesture).finally(() => {
      landscapeRequest = undefined;
    });
    return landscapeRequest;
  };
  // Fullscreen needs a real user gesture. Touch pointerup also covers combat
  // controls that cancel pointerdown and therefore never produce a click.
  // Do not cancel/consume the gameplay event or retry in an unbounded timer.
  const keepFullscreen = (event: Event) => {
    if (!event.isTrusted || document.hidden || navigator.maxTouchPoints === 0)
      return;
    const onTitle =
      event.target instanceof Element && !!event.target.closest(".title-entry");
    if (appFullscreen.matches || document.fullscreenElement) {
      if (event.type === "click" && portrait.matches) void start();
      return;
    }
    // Let the title click both start the game and enter fullscreen. Rotating
    // on pointerup can change the hit target before its click is dispatched.
    if (event.type === "pointerup" && onTitle) return;
    // Coalesce pointerup + compatibility click, including rejected requests.
    if (performance.now() - lastFullscreenAttempt < 500) return;
    void start();
  };
  const bindGestures = (doc: Document) => {
    doc.addEventListener("pointerup", keepFullscreen, { capture: true });
    doc.addEventListener("click", keepFullscreen, { capture: true });
  };
  bindGestures(document);
  // Trusted gestures inside the same-origin lobby do not bubble to this document.
  document.addEventListener(
    "load",
    ({ target }) => {
      if (
        target instanceof HTMLIFrameElement &&
        target.id === "live-lobby" &&
        target.contentDocument
      )
        bindGestures(target.contentDocument);
    },
    true,
  );
  document.getElementById("landscape-start")!.onclick = () => void start();
  portrait.addEventListener("change", sync);
  document.addEventListener("fullscreenchange", () => {
    if (!document.hidden) void lock();
  });
  const restoreDisplay = () => {
    if (document.hidden) return;
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    sync();
    if (restoreOnReturn) {
      restoreOnReturn = false;
      // Chrome may permit restoration or require a fresh gesture. The regular
      // trusted tap handler remains available immediately after a rejection.
      void start(false);
    } else {
      void lock();
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      restoreOnReturn =
        enteredFullscreen ||
        appFullscreen.matches ||
        !!document.fullscreenElement;
      lastFullscreenAttempt = -Infinity;
    } else restoreDisplay();
  });
  window.addEventListener("pageshow", restoreDisplay);
  sync();
  void lock();
}
