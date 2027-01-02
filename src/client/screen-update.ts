import {
  RELOAD_MESSAGE,
  SCREEN_VERSION,
  screenVersion,
} from "../shared/screen-version";
import { reloadAuthorizedGameDocument } from "./exit-confirmation";
import "./screen-update.css";
import { SCREEN_OUTDATED_EVENT } from "./screen-outdated";

/** 開いたままの画面が確かめ直す間隔。画面へ戻った時も、これより短い間隔では聞かない。 */
export const SCREEN_CHECK_MS = 30 * 60 * 1000;

/** サーバーが、この画面より新しい世代を求めているか。確かめられない時は求めていない扱い。 */
export async function screenOutdated(request: typeof fetch = fetch) {
  try {
    const response = await request("/api/health", {
      cache: "no-store",
      credentials: "same-origin",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { screen?: unknown };
    return screenVersion(body.screen) > SCREEN_VERSION;
  } catch {
    return false;
  }
}

function showNotice(onLater: () => void) {
  if (document.querySelector(".screen-update")) return;
  const notice = document.createElement("div");
  notice.className = "screen-update";
  notice.setAttribute("role", "status");
  const text = document.createElement("p");
  text.textContent = RELOAD_MESSAGE;
  const reload = document.createElement("button");
  reload.type = "button";
  reload.className = "primary";
  reload.textContent = "再読み込み";
  reload.onclick = () => reloadAuthorizedGameDocument();
  const later = document.createElement("button");
  later.type = "button";
  later.textContent = "あとで";
  later.onclick = () => {
    notice.remove();
    onLater();
  };
  notice.append(text, reload, later);
  document.body.append(notice);
}

/**
 * 古い画面に再読み込みを求める。勝手には読み込み直さない。
 * 戦闘・読み込み・戦果回収の間は隠し（screen-update.css）、メニューへ戻ると見える。
 */
export function installScreenUpdateNotice() {
  // 起動した直後の画面は最新なので、ここでは聞かない。
  let checkedAt = Date.now();
  // 「あとで」の間は、保存や補給が断られるたびに出し直さない。
  let quietUntil = 0;
  const show = () => {
    if (Date.now() < quietUntil) return;
    showNotice(() => {
      checkedAt = Date.now();
      quietUntil = checkedAt + SCREEN_CHECK_MS;
    });
  };
  const check = async () => {
    if (document.hidden || Date.now() - checkedAt < SCREEN_CHECK_MS) return;
    checkedAt = Date.now();
    if (await screenOutdated()) show();
  };
  window.addEventListener(SCREEN_OUTDATED_EVENT, show);
  document.addEventListener("visibilitychange", () => void check());
  setInterval(() => void check(), SCREEN_CHECK_MS);
}
