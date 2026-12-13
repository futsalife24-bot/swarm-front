import { MAPS, type StagePlan } from "../shared/stages";
import { menuDialog } from "./menu-ui";
import { playerName, editPlayerName } from "./player-profile";
import { returnToTitle } from "./title-entry";
import type { UnlockState } from "./unlock-stage";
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
  supply: () => void;
  missions: () => void;
  workshop: () => void;
};
let unmount: (() => void) | undefined;
// The game owns progression, unlocks and actions. The scene only renders the home view.
export function mountLiveLobby(root: HTMLElement, options: Options) {
  unmount?.();
  const home = root.querySelector<HTMLElement>(".home-command")!;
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
    root.inert = false;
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
    if (!doc?.documentElement.dataset.lobbyReady || !home.isConnected) {
      dispose();
      return;
    }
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
    doc.querySelector(".no-sub")!.append(waves);
    set('[data-cur="coins"]', options.coins.toLocaleString("ja-JP"));
    set('[data-cur="shards"]', options.powder.toLocaleString("ja-JP"));
    set(
      '[data-cur="tickets"]',
      lastTicketCount()?.toLocaleString("ja-JP") ?? "—",
    );
    const badge = home.querySelector<HTMLElement>(
      "#pt-weekly-missions .weekly-notification",
    );
    doc.getElementById("mission-dot")!.hidden = !badge || badge.hidden;
    for (const b of doc.querySelectorAll<HTMLButtonElement>("[data-open]")) {
      const target = root.querySelector<HTMLButtonElement>(
        "#" + routes[b.dataset.open!],
      );
      b.disabled = !target || target.disabled;
      if (b.disabled) b.title = target?.title || "未解放";
      b.onclick = () => target?.click();
    }
    doc.getElementById("player-card")!.onclick = profile;
    doc.getElementById("ticker")!.onclick = () =>
      root.querySelector<HTMLButtonElement>("#changelog")?.click();
    doc.getElementById("return-title")!.onclick = () => {
      doc.getElementById("btn-burger")!.click();
      returnToTitle(root);
    };
    frame.style.visibility = "visible";
    frame.dataset.ready = "true";
    root.inert = true;
  };
  frame.src = import.meta.env.BASE_URL + "lobby.html";
  document.body.append(frame);
}
