/**
 * 初回起動のデータ保存の選択（2026-11-28 本人指示）。
 *
 * 初回はチュートリアルに入る前に、現行の兵士モデルなどを含むデータを
 * 先に保存するか選べるようにする。保存したファイルは sw.js が
 * preload キャッシュ（swarm-front-preload-v1）から返すため、保存後は
 * 読み込みを待たずに現行モデルで遊べる。完了・明示的な開始は tutorial-flags の
 * `ftue:download-choice` に残し、2回目以降は出さない。失敗しても
 * 「このまま始める」で必ず先へ進める（締め出さない）。
 *
 * 配置先: src/client/first-launch-download.ts（新規ファイル）
 */
import {
  AssetDownloadStore,
  downloadSetBytes,
  formatDownloadBytes,
  selectedAssets,
  type DownloadManifest,
} from "./asset-download";
import { closeMenuDialog, menuDialog } from "./menu-ui";
import { isFirstPlayCheckActive } from "./first-play-check";
import { hasSeen, markSeen, type TutorialFlag } from "./tutorial-flags";
import "./first-launch-download.css";

/** 初回起動の選択をした記録。既存プレイヤーの記録には自動で足さない。 */
export const FIRST_LAUNCH_DOWNLOAD_FLAG: TutorialFlag = "ftue:download-choice";

/** 推奨データ＝ゲーム本体＋共通データ（現行の兵士モデルを含む）。 */
export const RECOMMENDED_DOWNLOAD_PACKS: ReadonlySet<string> = new Set([
  "app",
  "common",
]);

export function needsFirstLaunchDownloadChoice() {
  return !hasSeen(FIRST_LAUNCH_DOWNLOAD_FLAG);
}

const errorText = (error: unknown) =>
  error instanceof DOMException && error.name === "QuotaExceededError"
    ? "保存容量が足りません。端末の空き容量を確保して再開してください。完了済みのデータは残っています。"
    : error instanceof TypeError
      ? "通信できませんでした。接続を確認して再開してください。"
      : error instanceof Error
        ? error.message
        : "保存できませんでした。通信・空き容量を確認してください.";

/**
 * 表示中の選択セッション。開始経路が重なっても（タイトル ready の再入など）、
 * ダイアログと完了コールバックは1回だけにするための冪等ガード。
 */
let activeFirstLaunchSession: { dialog: HTMLDialogElement } | undefined;

export function openFirstLaunchDownload(onDone: () => void) {
  if (activeFirstLaunchSession) return activeFirstLaunchSession.dialog;
  const d = menuDialog(
    "はじめる前のデータ保存",
    `<p class="first-download-intro">チュートリアルや序盤で使う、現行の兵士モデルなどのデータを先に保存できます。保存しておくと、読み込みを待たずに現行モデルで遊べます。</p>
    <div class="first-download-choices">
      <button type="button" class="first-download-choice" data-first-choice="recommended" disabled>
        <strong>推奨データをダウンロードしてから始める</strong>
        <small data-first-size="recommended">サイズを確認しています…</small>
      </button>
      <button type="button" class="first-download-choice" data-first-choice="all" disabled>
        <strong>すべてダウンロードする</strong>
        <small data-first-size="all">サイズを確認しています…</small>
      </button>
      <button type="button" class="first-download-choice" data-first-choice="skip">
        <strong>今すぐ始める</strong>
        <small>ダウンロードせずに始めます。あとから設定の「データを事前ダウンロード」でも保存でき、保存後は現行モデルに切り替わります。</small>
      </button>
    </div>
    <div class="first-download-progress" hidden>
      <progress max="1" value="0" aria-label="保存の進み具合"></progress>
      <p class="first-download-status" role="status" aria-live="polite"></p>
      <div class="first-download-actions">
        <button type="button" data-first-retry hidden>再試行</button>
        <button type="button" data-first-proceed hidden>このまま始める</button>
      </div>
    </div>`,
    "FIRST LAUNCH / DOWNLOAD",
  );
  d.classList.add("first-download-dialog", "is-screen-dialog");
  d.setAttribute("data-portrait-menu", "");
  activeFirstLaunchSession = { dialog: d };
  // 選択するまで閉じない。「今すぐ始める」は通信なしでも常に選べる。
  d.querySelector(".dialog-close")?.remove();
  d.addEventListener("cancel", (event) => event.preventDefault());
  const status = d.querySelector<HTMLElement>(".first-download-status")!;
  const progress = d.querySelector<HTMLProgressElement>("progress")!;
  const progressBox = d.querySelector<HTMLElement>(".first-download-progress")!;
  const retry = d.querySelector<HTMLButtonElement>("[data-first-retry]")!;
  const proceed = d.querySelector<HTMLButtonElement>("[data-first-proceed]")!;
  const choices = [
    ...d.querySelectorAll<HTMLButtonElement>("[data-first-choice]"),
  ];
  const choice = (name: string) =>
    choices.find((b) => b.dataset.firstChoice === name)!;
  const revealFailure = () => {
    const body = d.querySelector<HTMLElement>(".menu-dialog-body")!;
    const guide = d.querySelector<HTMLElement>(".reading-guide");
    // The guide takes space after its resize callback; reserve it before scrolling.
    if (guide && body.scrollHeight > body.clientHeight) guide.hidden = false;
    body.scrollTop = body.scrollHeight;
    retry.focus({ preventScroll: true });
  };
  const lifetime = new AbortController();
  let transfer: AbortController | undefined,
    manifest: DownloadManifest | undefined,
    store: AssetDownloadStore | undefined,
    pendingIds: ReadonlySet<string> | undefined,
    finished = false;
  const finish = (record = true) => {
    if (finished) return;
    finished = true;
    // 完了または明示的に始めた時だけ記録する。読み込み途中の再訪で再提示する。
    if (record) markSeen(FIRST_LAUNCH_DOWNLOAD_FLAG);
    if (activeFirstLaunchSession?.dialog === d)
      activeFirstLaunchSession = undefined;
    lifetime.abort();
    transfer?.abort();
    closeMenuDialog(d);
    onDone();
  };
  d.addEventListener(
    "close",
    () => {
      if (activeFirstLaunchSession?.dialog === d)
        activeFirstLaunchSession = undefined;
      lifetime.abort();
      transfer?.abort();
    },
    { once: true },
  );
  const startDownload = async (ids: ReadonlySet<string>) => {
    if (!manifest || !store || transfer || finished) return;
    pendingIds = ids;
    for (const b of choices) b.disabled = true;
    progressBox.hidden = false;
    retry.hidden = true;
    proceed.hidden = false;
    proceed.textContent = "中断して始める";
    const control = new AbortController();
    transfer = control;
    status.textContent = "保存しています。画面を開いたままお待ちください。";
    try {
      await store.download(
        selectedAssets(manifest, ids),
        control.signal,
        (p) => {
          progress.max = p.totalBytes || 1;
          progress.value = p.bytes;
          status.textContent = `保存 ${p.completed}/${p.total} 件 · ${formatDownloadBytes(p.bytes)} / ${formatDownloadBytes(p.totalBytes)}`;
        },
        // 初回プレイ確認モードでは、保存済みの端末でもダウンロードが
        // 実際に走るようにする（本人の指摘 2026-11-29）。キャッシュは
        // 消さず、検証済みの同一バイトを書き戻すだけなので無害。
        { ignoreSaved: isFirstPlayCheckActive() },
      );
      finish();
    } catch (error) {
      // Escの連打など cancel を止められない閉じ方では lifetime も中断済み。
      // 選択済みとは記録せず、次の処理へは進める（締め出さない）。
      if (control.signal.aborted) return finish(!lifetime.signal.aborted);
      transfer = undefined;
      status.textContent = errorText(error);
      retry.hidden = false;
      retry.textContent = "再試行";
      proceed.hidden = false;
      proceed.textContent = "このまま始める";
      revealFailure();
    }
  };
  const loadManifest = async () => {
    try {
      if (
        !isSecureContext ||
        !("caches" in globalThis) ||
        !("serviceWorker" in navigator)
      )
        throw new Error(
          "このブラウザーでは事前保存を利用できません。対応ブラウザーで開いてください。",
        );
      if (!store)
        store = new AssetDownloadStore(
          new URL(import.meta.env.BASE_URL, location.href),
        );
      const result = await store.manifest(lifetime.signal);
      if (finished) return;
      manifest = result.manifest;
      d.querySelector<HTMLElement>(
        '[data-first-size="recommended"]',
      )!.textContent =
        `約${formatDownloadBytes(downloadSetBytes(manifest, RECOMMENDED_DOWNLOAD_PACKS))}（ゲーム本体＋共通データ。現行の兵士モデルを含みます）`;
      d.querySelector<HTMLElement>('[data-first-size="all"]')!.textContent =
        `約${formatDownloadBytes(downloadSetBytes(manifest, new Set(manifest.packs.map((p) => p.id))))}（全データ） · Wi-Fi環境推奨`;
      for (const b of choices) b.disabled = false;
      if (result.offline) {
        progressBox.hidden = false;
        status.textContent =
          "前回の保存対象を表示しています。最新版の確認には通信が必要です。";
      }
    } catch (error) {
      if (finished || lifetime.signal.aborted) return;
      progressBox.hidden = false;
      status.textContent = `${errorText(error)} ダウンロードは、あとから設定の「データを事前ダウンロード」でも行えます。`;
      retry.hidden = false;
      retry.textContent = "サイズの確認を再試行";
      proceed.hidden = false;
      proceed.textContent = "このまま始める";
      revealFailure();
    }
  };
  choice("recommended").onclick = () =>
    void startDownload(RECOMMENDED_DOWNLOAD_PACKS);
  choice("all").onclick = () => {
    if (manifest) void startDownload(new Set(manifest.packs.map((p) => p.id)));
  };
  choice("skip").onclick = () => {
    finish();
  };
  retry.onclick = () => {
    retry.hidden = true;
    if (pendingIds) void startDownload(pendingIds);
    else void loadManifest();
  };
  proceed.onclick = () => {
    if (transfer) transfer.abort();
    else finish();
  };
  void loadManifest();
  return d;
}
