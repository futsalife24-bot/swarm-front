/**
 * 初回プレイ確認モード（2026-11-29 本人指示）。
 *
 * 初めてプレイする人の導線（初回ダウンロードの3択→導入→チュートリアル→
 * 最初のメニュー）を、管理者が自分の端末でそのまま辿り直すための仕組み。
 * 管理者モードからのみ開始できる。通常プレイヤーの画面には何も出ない。
 *
 * 保存の分離方式:
 * - 開始時に localStorage の全項目（本モジュール自身の2キーを除く）を
 *   退避キーへ複写し、SHA-256 を記録してから作業側を空にする。ゲームは
 *   完全に新規のプロファイルとして起動する。
 * - 確認モード中の読み書きは通常のキー名のまま行われるが、本物のデータは
 *   退避の中にだけ存在し、一切触れられない。
 * - 「初回状態にリセット」は作業側だけを空にし直す（退避は保持）。
 * - 終了時は作業側を捨て、退避をそのまま書き戻し、ハッシュの一致を
 *   確認してから退避と状態を消す。終了処理が途中で止まっても、退避が
 *   残っている限り終了をやり直せる（冪等）。
 * - 退避は localStorage 内に置くため、タブを閉じても失われない。
 *   次回起動時に状態が残っていれば、バナーから終了して復元できる。
 *
 * ダウンロード済みファイル（Cache API）は共有のままで、消したり退避したり
 * しない（本物のプロファイルのキャッシュを壊さないため）。その代わり、
 * 確認モード中の初回ゲートのダウンロードは保存済み判定を使わず必ず通信で
 * 取り直す（first-launch-download.ts から ignoreSaved を渡す）。これにより
 * ダウンロードの所要時間・進捗・失敗分岐まで含めて導線を確認できる
 * （2026-11-29 本人指摘への対応。実測では、対策前に確認モードの推奨
 * ダウンロードが約0.5秒・通信0件で終わっていた）。
 */
import { navigateGameMenu } from "./exit-confirmation";
import "./first-play-check.css";

export const FIRST_PLAY_CHECK_STATE_KEY = "swarm-front-firstplay-check-v1";
export const FIRST_PLAY_CHECK_SNAPSHOT_KEY =
  "swarm-front-firstplay-snapshot-v1";
const OWN_KEYS: ReadonlySet<string> = new Set([
  FIRST_PLAY_CHECK_STATE_KEY,
  FIRST_PLAY_CHECK_SNAPSHOT_KEY,
]);

export interface FirstPlayCheckState {
  version: 1;
  startedAt: string;
  /** 退避した全項目の SHA-256（キーソート済み [key, value] 配列の JSON）。 */
  snapshotHash: string;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key"> & {
  readonly length: number;
};

const defaultStore = (): Store | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

/** 本モジュール自身の2キーを除いた全項目を読み取る。 */
export function collectFirstPlayEntries(
  store: Store,
): Record<string, string> {
  const entries: Record<string, string> = {};
  for (let index = 0; index < store.length; index++) {
    const key = store.key(index);
    if (!key || OWN_KEYS.has(key)) continue;
    const value = store.getItem(key);
    if (value !== null) entries[key] = value;
  }
  return entries;
}

export async function hashFirstPlayEntries(
  entries: Record<string, string>,
): Promise<string> {
  const canonical = JSON.stringify(
    Object.keys(entries)
      .sort()
      .map((key) => [key, entries[key]]),
  );
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonical),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function readState(store: Store): FirstPlayCheckState | undefined {
  try {
    const raw = store.getItem(FIRST_PLAY_CHECK_STATE_KEY);
    if (!raw) return undefined;
    const value = JSON.parse(raw) as FirstPlayCheckState;
    return value?.version === 1 && typeof value.snapshotHash === "string"
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}

function readSnapshot(
  store: Store,
): Record<string, string> | undefined {
  try {
    const raw = store.getItem(FIRST_PLAY_CHECK_SNAPSHOT_KEY);
    if (!raw) return undefined;
    const value = JSON.parse(raw) as Record<string, string>;
    return value && typeof value === "object" && !Array.isArray(value)
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}

/** 状態と退避の両方がそろっているときだけ「確認モード中」とみなす。 */
export function isFirstPlayCheckActive(
  store: Store | undefined = defaultStore(),
): boolean {
  if (!store) return false;
  return !!readState(store) && readSnapshot(store) !== undefined;
}

export interface EnterFirstPlayCheckResult {
  entered: boolean;
  keyCount: number;
  snapshotHash: string;
}

/**
 * 本物の保存を退避し、作業側を空にして確認モードを開始する。
 * 退避の書き込みが確認できるまでは作業側に一切触れない。既に確認モード中
 * なら、元の退避を守るため何もしない。
 */
export async function enterFirstPlayCheck(
  store: Store | undefined = defaultStore(),
): Promise<EnterFirstPlayCheckResult> {
  if (!store) throw new Error("保存領域を利用できませんでした。");
  const existing = readState(store);
  if (existing && readSnapshot(store) !== undefined)
    return {
      entered: false,
      keyCount: Object.keys(readSnapshot(store)!).length,
      snapshotHash: existing.snapshotHash,
    };
  const entries = collectFirstPlayEntries(store);
  const snapshotHash = await hashFirstPlayEntries(entries);
  const serialized = JSON.stringify(entries);
  try {
    store.setItem(FIRST_PLAY_CHECK_SNAPSHOT_KEY, serialized);
    if (store.getItem(FIRST_PLAY_CHECK_SNAPSHOT_KEY) !== serialized)
      throw new Error("保存データの退避を確認できませんでした。");
    const state: FirstPlayCheckState = {
      version: 1,
      startedAt: new Date().toISOString(),
      snapshotHash,
    };
    store.setItem(FIRST_PLAY_CHECK_STATE_KEY, JSON.stringify(state));
  } catch (error) {
    store.removeItem(FIRST_PLAY_CHECK_STATE_KEY);
    store.removeItem(FIRST_PLAY_CHECK_SNAPSHOT_KEY);
    throw error;
  }
  for (const key of Object.keys(entries)) store.removeItem(key);
  return { entered: true, keyCount: Object.keys(entries).length, snapshotHash };
}

/** 作業側だけを空に戻す。退避（本物の保存）は保持する。 */
export function resetFirstPlayCheck(
  store: Store | undefined = defaultStore(),
): boolean {
  if (!store || !isFirstPlayCheckActive(store)) return false;
  for (const key of Object.keys(collectFirstPlayEntries(store)))
    store.removeItem(key);
  return true;
}

export interface ExitFirstPlayCheckResult {
  exited: boolean;
  /** 書き戻した内容のハッシュが、開始時に記録した退避と一致したか。 */
  hashMatches: boolean;
  keyCount: number;
}

/**
 * 作業側を捨て、退避した本物の保存をそのまま書き戻して確認モードを終える。
 * 書き戻し後にハッシュを照合する。途中で止まっても退避が残る限り
 * やり直せる。
 */
export async function exitFirstPlayCheck(
  store: Store | undefined = defaultStore(),
): Promise<ExitFirstPlayCheckResult> {
  if (!store) throw new Error("保存領域を利用できませんでした。");
  const state = readState(store);
  const snapshot = readSnapshot(store);
  if (!state || !snapshot)
    return { exited: false, hashMatches: false, keyCount: 0 };
  for (const key of Object.keys(collectFirstPlayEntries(store)))
    store.removeItem(key);
  for (const [key, value] of Object.entries(snapshot))
    store.setItem(key, value);
  const restoredHash = await hashFirstPlayEntries(
    collectFirstPlayEntries(store),
  );
  const hashMatches = restoredHash === state.snapshotHash;
  store.removeItem(FIRST_PLAY_CHECK_SNAPSHOT_KEY);
  store.removeItem(FIRST_PLAY_CHECK_STATE_KEY);
  return {
    exited: true,
    hashMatches,
    keyCount: Object.keys(snapshot).length,
  };
}

const reloadAsNewPlayer = () =>
  navigateGameMenu(import.meta.env.BASE_URL, true);

/**
 * 確認モード中の常時表示バー。リセットと終了の導線をここに集約する
 * （確認モードは通常プレイヤーとして起動するため、設定画面の管理者
 * 導線には頼らない）。
 *
 * 画面型ダイアログ（モーダル）が開いている間も見えて押せるようにする。
 * モーダルの外の要素は最前面に描かれても押せなくなるため、開いている間は
 * バナーをダイアログの中へ移し、閉じたら body に戻して popover で出す。
 */
export function mountFirstPlayCheckBanner() {
  if (typeof document === "undefined") return;
  if (!isFirstPlayCheckActive()) return;
  if (document.getElementById("firstplay-check-banner")) return;
  const bar = document.createElement("div");
  bar.id = "firstplay-check-banner";
  bar.className = "firstplay-check-banner";
  const label = document.createElement("span");
  label.className = "firstplay-check-label";
  label.textContent = "初回プレイ確認モード";
  const reset = document.createElement("button");
  reset.type = "button";
  reset.dataset.firstplayReset = "";
  reset.textContent = "初回状態にリセット";
  reset.onclick = () => {
    if (resetFirstPlayCheck()) reloadAsNewPlayer();
  };
  const exit = document.createElement("button");
  exit.type = "button";
  exit.dataset.firstplayExit = "";
  exit.textContent = "確認を終了して戻る";
  exit.onclick = () => {
    exit.disabled = true;
    void exitFirstPlayCheck()
      .then(() => reloadAsNewPlayer())
      .catch(() => {
        exit.disabled = false;
      });
  };
  bar.append(label, reset, exit);
  document.body.append(bar);
  // モーダルダイアログが開くと、その外にある要素は（最前面に描かれても）
  // 押せなくなる。そこで、モーダルが開いている間はバナーをそのダイアログの
  // 中へ移して子要素として押せるようにし、閉じたら body に戻して popover で
  // 最前面に出し直す。ダイアログと一緒にバナーが消えた場合も body に戻す。
  const raise = () => {
    if (typeof bar.showPopover !== "function") return;
    try {
      if (bar.matches(":popover-open")) bar.hidePopover();
      bar.showPopover();
    } catch {
      // popover を使えない環境では通常の固定バーのままにする。
    }
  };
  const toBody = () => {
    if (bar.parentElement !== document.body) document.body.append(bar);
    if (typeof bar.showPopover === "function")
      bar.setAttribute("popover", "manual");
    raise();
  };
  const toDialog = (dialog: Element) => {
    try {
      if (bar.matches(":popover-open")) bar.hidePopover();
    } catch {
      // 状態確認だけなので失敗しても移し替えは続ける。
    }
    bar.removeAttribute("popover");
    dialog.append(bar);
  };
  toBody();
  const timer = setInterval(() => {
    if (!bar.isConnected) {
      toBody();
      return;
    }
    const open = document.querySelectorAll("dialog[open]:modal");
    const top = open[open.length - 1];
    if (top) {
      if (bar.parentElement !== top) toDialog(top);
    } else if (bar.parentElement !== document.body) {
      toBody();
    }
  }, 500);
}
