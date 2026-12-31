import { MAPS, type StagePlan } from "../shared/stages";
import { menuDialog } from "./menu-ui";
import { playerName, editPlayerName } from "./player-profile";
import { returnToTitle } from "./title-entry";
import { titleActionBlocked, titleDialogPresent } from "./title-motion";
import { STAGE_REQUIREMENTS, type UnlockState } from "./unlock-stage";
import { lastTicketCount } from "./supply-menu";

const routes: Record<string, string> = {
  "scr-solo": "solo",
  "scr-coop": "coop",
  "scr-formation": "open-armory",
  "scr-archive": "open-bestiary",
  "scr-settings": "home-settings",
  "scr-tutorial": "home-tutorial",
  "scr-decisions": "changelog",
  "scr-supply": "home-supply",
  "scr-mission": "home-missions",
  "scr-workshop": "home-workshop",
  "scr-box": "pt-supply-box",
  "scr-care": "pt-buddy-care",
  "scr-defense": "pt-daily-defense",
  "scr-install": "install",
};
function profile() {
  const d = menuDialog(
    "プロフィール",
    '<p>ユーザー名</p><h3 dir="auto" style="overflow-wrap:anywhere"></h3><button class="primary">名前を変更</button>',
    "PROFILE",
  );
  const refresh = () => {
    d.querySelector("h3")!.textContent = playerName() || "未登録";
  };
  refresh();
  d.querySelector<HTMLButtonElement>("button.primary")!.onclick = () =>
    void editPlayerName().then(refresh);
}

type Options = {
  stage: StagePlan;
  coins: number;
  powder: number;
  unlock: UnlockState;
  /** 最初の一周ガイドの次の一手。案内中だけ「次の作戦」の枠を押せるようにする。 */
  guide?: {
    heading: string;
    label: string;
    note: string;
    run: () => void;
    ready: (card: HTMLElement) => void;
  };
  /** 進撃へ同行する相棒の名前。未選択・同行なしは null。 */
  sortieBuddy: string | null;
  supply: () => void;
  missions: () => void;
  workshop: () => void;
};
let unmount: (() => void) | undefined;
// The game owns progression, unlocks and actions. The scene only renders the home view.
export function mountLiveLobby(root: HTMLElement, options: Options) {
  unmount?.();
  const home = root.querySelector<HTMLElement>(".home-command")!;
  // The orientation guard owns the body's direct children, including #ui.
  const legacy = root.querySelectorAll<HTMLElement>(
    ":scope > .title, :scope > .home-command, :scope > .home-footer",
  );
  // ロビーの読み込み中も旧ホームを描画しない。遷移演出用の位置は保つ。
  legacy.forEach((section) => {
    section.style.visibility = "hidden";
    section.inert = true;
  });
  const controls = root.querySelector<HTMLElement>(".home-utilities")!;
  const entries = options.unlock.entries;
  for (const [id, action, access] of [
    ["home-supply", options.supply, entries.supply],
    ["home-missions", options.missions, entries.weekly],
    ["home-workshop", options.workshop, entries.workshop],
  ] as const) {
    const proxy = document.createElement("button");
    proxy.hidden = true;
    proxy.id = id;
    proxy.disabled = !access.open;
    proxy.title = access.reason;
    proxy.onclick = action;
    controls.append(proxy);
  }
  const frame = document.createElement("iframe");
  frame.title = "作戦ロビー";
  frame.id = "live-lobby";
  frame.style.cssText =
    "position:fixed;inset:0;width:100%;height:100%;border:0;z-index:25;pointer-events:auto;visibility:hidden;background:#040911";
  frame.style.setProperty("-webkit-tap-highlight-color", "transparent");
  const retry = document.createElement("button");
  retry.textContent = "ロビーを読み込めませんでした。再試行";
  retry.style.cssText =
    "position:fixed;inset:0;margin:auto;width:fit-content;height:fit-content;z-index:25";
  retry.onclick = () => mountLiveLobby(root, options);
  const failed = () => {
    if (!home.isConnected || clean.signal.aborted) return;
    frame.remove();
    document.body.append(retry);
  };
  const clean = new AbortController();
  const observer = new MutationObserver(() => {
    if (
      home.isConnected ||
      document.documentElement.hasAttribute("data-title-cutin-pending")
    )
      return;
    dispose();
  });
  function dispose() {
    observer.disconnect();
    clean.abort();
    frame.remove();
    retry.remove();
    for (const id of ["home-supply", "home-missions", "home-workshop"])
      controls.querySelector("#" + id)?.remove();
    if (unmount === dispose) unmount = undefined;
  }
  unmount = dispose;
  observer.observe(root, { childList: true });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-title-cutin-pending"],
  });
  frame.onload = () => {
    const doc = frame.contentDocument;
    if (!home.isConnected || clean.signal.aborted) return;
    if (!doc?.documentElement.dataset.lobbyReady) return failed();
    const set = (selector: string, value: string) =>
      doc.querySelectorAll(selector).forEach((el) => (el.textContent = value));
    const name = () => set("#player-name", playerName() || "未登録");
    name();
    window.addEventListener("player-name-changed", name, {
      signal: clean.signal,
    });
    const { stage } = options;
    set(".no-en", "進撃・次の作戦 / " + stage.id);
    set(".no-name", stage.name);
    set(".no-sub", MAPS[stage.map].name);
    const waves = doc.createElement("b");
    waves.textContent = stage.waves.length + " WAVES";
    doc.querySelector(".no-sub")?.append(waves);
    set("#buddy-sortie", "出撃の相棒：" + (options.sortieBuddy ?? "なし"));
    const { guide } = options;
    const card = doc.querySelector<HTMLElement>(".next-op");
    if (guide && card) {
      set(".no-en", guide.heading);
      set(".no-name", guide.label);
      set(".no-sub", guide.note);
      card.setAttribute("role", "button");
      card.tabIndex = 0;
      card.style.cursor = "pointer";
      const run = () => {
        if (home.isConnected && !titleActionBlocked(root)) guide.run();
      };
      card.onclick = run;
      card.onkeydown = (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        run();
      };
    }
    const refreshBalance = () => {
      set('[data-cur="coins"]', options.coins.toLocaleString("ja-JP"));
      set('[data-cur="shards"]', options.powder.toLocaleString("ja-JP"));
    };
    refreshBalance();
    document.addEventListener("close", refreshBalance, {
      capture: true,
      signal: clean.signal,
    });
    set(
      '[data-cur="tickets"]',
      lastTicketCount()?.toLocaleString("ja-JP") ?? "—",
    );
    const refreshNotices = () => {
      for (const [route, id] of [
        ["scr-mission", "pt-weekly-missions"],
        ["scr-box", "pt-supply-box"],
        ["scr-care", "pt-buddy-care"],
      ]) {
        const source = home.querySelector<HTMLElement>("#" + id);
        const badge = source?.querySelector<HTMLElement>(
          ".weekly-notification",
        );
        const active = !!badge && !badge.hidden;
        const item = doc.querySelector<HTMLElement>(
          `#menu-overlay [data-open="${route}"]`,
        )!;
        item.toggleAttribute("data-notice", active);
        if (source?.ariaLabel) item.ariaLabel = source.ariaLabel;
        if (route === "scr-mission")
          doc.getElementById("mission-dot")!.hidden = !active;
      }
    };
    const notices = new MutationObserver(refreshNotices);
    notices.observe(home.querySelector(".home-challenges")!, {
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "aria-label"],
    });
    clean.signal.addEventListener("abort", () => notices.disconnect());
    refreshNotices();
    for (const b of doc.querySelectorAll<HTMLButtonElement>("[data-open]")) {
      const target = root.querySelector<HTMLButtonElement>(
        "#" + routes[b.dataset.open!],
      );
      if (!target) b.hidden = true;
      b.disabled = !target || target.disabled;
      if (b.disabled) b.title = target?.title || "未解放";
      b.onclick = () => target?.click();
    }
    // ロビーとメニューの両方で、閉じた施設の英字欄を解放条件に使う。
    for (const [route, entry] of [
      ["scr-formation", "base"],
      ["scr-supply", "supply"],
      ["scr-workshop", "workshop"],
    ] as const) {
      if (entries[entry].open) continue;
      for (const button of doc.querySelectorAll<HTMLButtonElement>(
        `[data-open="${route}"]:disabled`,
      )) {
        const hint = button.querySelector(".z5c-en, .sup-en, .mi-en");
        if (!hint) continue;
        button.title = entries[entry].reason;
        button.classList.add("facility-locked");
        hint.className = "unlock-note";
        hint.textContent = `ST${STAGE_REQUIREMENTS[entry]}クリア後`;
      }
    }
    // Native dialog focus restoration stops at the iframe. Remember its control
    // before the parent dialog hides it and use the menu toggle for closed items.
    const burger = doc.getElementById("btn-burger")!;
    let returnFocus: HTMLElement | null = null;
    doc.addEventListener(
      "click",
      () => {
        const focused = doc.querySelector<HTMLElement>(":focus");
        returnFocus = focused?.closest("#menu-overlay") ? burger : focused;
      },
      { capture: true, signal: clean.signal },
    );
    const syncCover = () => {
      const covered = titleDialogPresent();
      if (doc.body.inert === covered) return;
      doc.body.inert = covered;
      if (covered) return;
      if (
        home.isConnected &&
        (document.activeElement === frame ||
          document.activeElement === document.body)
      )
        returnFocus?.focus({ preventScroll: true });
      returnFocus = null;
    };
    const covers = new MutationObserver(syncCover);
    covers.observe(document.body, { childList: true });
    clean.signal.addEventListener("abort", () => covers.disconnect());
    syncCover();
    doc.getElementById("player-card")!.onclick = () => {
      if (home.isConnected && !titleActionBlocked(root)) profile();
    };
    doc.getElementById("ticker")!.onclick = () =>
      root.querySelector<HTMLButtonElement>("#changelog")?.click();
    const back = doc.getElementById("return-title")!;
    back.onclick = () => {
      const bounds = back.getBoundingClientRect();
      burger.click();
      if (home.isConnected && !titleActionBlocked(root))
        returnToTitle(root, bounds);
    };
    frame.style.visibility = "visible";
    frame.dataset.ready = "true";
    if (card) guide?.ready(card);
  };
  frame.src = import.meta.env.BASE_URL + "lobby.html";
  frame.onerror = failed;
  document.body.append(frame);
}
