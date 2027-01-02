import {
  loadProgress,
  persistProgress,
  validateProgress,
  newSaveKey,
  type ProgressSave,
} from "./progression-save";
import {
  currentSaveEpoch,
  ensureSaveEpoch,
  SAVE_EPOCH_KEY,
} from "./save-epoch";
import { assertSaveWriter } from "./save-writer";
import { clearBattleCheckpoint } from "./battle-checkpoint";
import {
  AdoptionLossError,
  adoptionLosses,
  sameProgress,
} from "./cloud-adoption";
import { SCREEN_HEADER, SCREEN_VERSION } from "../shared/screen-version";
import { noteOutdatedScreen } from "./screen-outdated";

const KEY = "swarm-front-cloud-link-v1";
/** 採用で置き換えた、この端末にだけあった進行（直近2回分）。 */
const BACKUP = "swarm-front-before-cloud-restore-v1";
/** 採用で置き換えた、クラウドへ送信済みだった進行（直近1回分）。 */
const SYNCED_BACKUP = "swarm-front-before-cloud-restore-synced-v1";
/** 端末の保存で置き換えたクラウドの進行（直近2回分）。 */
const REPLACED = "swarm-front-before-cloud-overwrite-v1";
const older = (key: string) => key + "-older";
interface Pending {
  mutation: string;
  version: number;
  basisVersion: number;
  save: ProgressSave;
}
interface Link {
  code: string;
  version: number;
  basisVersion?: number;
  synced: string;
  blocked?: boolean;
  pending?: Pending;
  /**
   * この接続と対応することを確かめた、端末の保存の履歴の印。作成・採用・同期が済んだ時に
   * 書く。前版の接続には無く、その場合は停止中でなければ従来どおり使う。
   */
  epoch?: string;
}
export interface CloudSnapshot {
  version: number;
  updatedAt: number;
  serverNow: number;
  save: ProgressSave;
  day: string;
  week: string;
  daily: { day: string; run: string; startedAt: number } | null;
}
export type CloudState =
  "unlinked" | "saved" | "pending" | "saving" | "offline" | "conflict";
let status: CloudState = "unlinked",
  busy = false,
  /** クラウド保存の作成を待っている間。応答が届くまで、保存と接続の対応は決まらない。 */
  creating = false,
  installed = false;
let syncPromise: Promise<void> | undefined;
let updatedAt = 0;
let lastError = "";
export function cloudStatus() {
  return { status, updatedAt };
}
function announce(next: CloudState) {
  status = next;
  window.dispatchEvent(new Event("swarm-cloud-status"));
}
function parseCode(code: string) {
  const match = /^SF1-([a-f0-9]{32})-([a-f0-9]{64})$/.exec(code.trim());
  if (!match) throw Error("引き継ぎコードの形式を確認してください。");
  return { code: match[0], id: match[1], token: match[2] };
}
function readLink(): Link | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  let link: Link;
  try {
    link = JSON.parse(raw) as Link;
  } catch {
    // JSON.parse の例外文には元の文字列（引き継ぎコード）の一部が入るため、そのまま投げない。
    throw Error("クラウド接続情報を読めません。");
  }
  if (typeof link?.code !== "string")
    throw Error("クラウド接続情報を読めません。");
  parseCode(link.code);
  if (
    !Number.isSafeInteger(link.version) ||
    link.version < 1 ||
    typeof link.synced !== "string"
  )
    throw Error("クラウド接続情報を読めません。");
  return link;
}
function putItem(key: string, raw: string | null) {
  if (localStorage.getItem(key) === raw) return;
  try {
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
  } catch {
    throw Error(
      "端末の空き容量が足りないため中止しました。空きを作ってから、もう一度お試しください。",
    );
  }
}
/** The number of copies stays fixed so that they never crowd out normal saving. */
function pushCopy(key: string, raw: string) {
  const latest = localStorage.getItem(key);
  if (latest === raw) return;
  if (latest !== null) putItem(older(key), latest);
  putItem(key, raw);
}
function remember(keys: string[]) {
  const before = keys.map((key) => [key, localStorage.getItem(key)] as const);
  return () => before.forEach(([key, raw]) => putItem(key, raw));
}
function writeLink(link: Link) {
  putItem(KEY, JSON.stringify(link));
}
/** 今の端末の保存の印。無ければ付ける。確かめられなければ undefined。 */
const markedEpoch = () =>
  ensureSaveEpoch(localStorage, newSaveKey("normal")) ?? undefined;
/** 通信を待つ間に、接続先も端末の進行も、別のものへ替わっていないか。 */
const unmoved = (code: string | undefined, epoch: string | undefined) =>
  readLink()?.code === code &&
  (currentSaveEpoch(localStorage, newSaveKey("normal")) ?? undefined) === epoch;
/** 接続を確かめた後に、端末の保存が別の進行へ替わったか、同じだと確かめられない。 */
const replaced = (link: Link) =>
  link.epoch !== undefined &&
  link.epoch !== currentSaveEpoch(localStorage, newSaveKey("normal"));
/** 本人が比較画面で選ぶまで、端末の保存をクラウドへ送ってはいけない接続。 */
const stopped = (link: Link) => !!link.blocked || replaced(link);
/**
 * The cloud version this device's progress was really based on. The server uses
 * it to refuse uploads which would erase a reward the device never took in.
 */
function basisOf(link: Link) {
  // 別の進行は、このクラウド保存のどの版も元にしていない。
  if (replaced(link)) return 0;
  if (link.basisVersion !== undefined) return link.basisVersion;
  // Older builds left this shape when a restore failed: `version` names a cloud
  // save that was never applied here, so the real basis is unknown.
  if (link.blocked && link.synced === "") return 0;
  return link.version;
}
async function call(
  code: string,
  action: "save" | "daily" | "weekly" | "delete",
  body?: unknown,
) {
  const { id, token } = parseCode(code);
  const serialized = body === undefined ? undefined : JSON.stringify(body);
  window.dispatchEvent(
    new CustomEvent("swarm-cloud-sync-trace", {
      detail: { phase: 2, bytes: serialized?.length ?? 0 },
    }),
  );
  const response = await fetch(`/api/cloud/${id}/${action}`, {
    method: body === undefined ? "GET" : "POST",
    cache: "no-store",
    credentials: "same-origin",
    signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: "Bearer " + token,
      [SCREEN_HEADER]: String(SCREEN_VERSION),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(serialized === undefined ? {} : { body: serialized }),
  });
  window.dispatchEvent(
    new CustomEvent("swarm-cloud-sync-trace", {
      detail: { phase: 3, status: response.status },
    }),
  );
  const data = await response.json();
  if (!response.ok) {
    lastError = data.error ?? "クラウドに接続できません。";
    noteOutdatedScreen(response.status);
    if (response.status === 409) announce("conflict");
    throw Object.assign(Error(data.error ?? "クラウドに接続できません。"), {
      status: response.status,
    });
  }
  return data;
}
export async function inspectCloud(code: string): Promise<CloudSnapshot> {
  const data = (await call(code, "save")) as CloudSnapshot;
  validateProgress(data.save);
  if (
    data.save.mode !== "normal" ||
    !Number.isSafeInteger(data.version) ||
    data.version < 1
  )
    throw Error("クラウド保存の形式が不正です。");
  return data;
}
export function transferCode() {
  return readLink()?.code ?? null;
}
/**
 * 補給が使ってよい接続先。補給券はクラウド保存ごとの財布なので、端末の保存と接続の対応が
 * 確かな時だけ返す。作成中・採用の途中終了・別の進行への置き換えでは、券を使わせない。
 */
export function supplyCode() {
  const link = readLink();
  if (!link) return null;
  if (creating || stopped(link))
    throw Error(
      "保存とクラウド保存の対応を確認中です。クラウド保存の比較を済ませてから補給を開いてください。",
    );
  return link.code;
}
export async function createCloudSave() {
  assertSaveWriter(localStorage);
  if (creating) throw Error("クラウド保存を作成しています。");
  if (readLink()) throw Error("既にクラウド保存を利用しています。");
  creating = true;
  try {
    return await performCreate();
  } finally {
    creating = false;
  }
}
async function performCreate() {
  const save = loadProgress("normal");
  if (!save) throw Error("先に通常プレイを開始してください。");
  const epoch = markedEpoch();
  // 印が無いと、応答を待つ間に別の進行へ替わったことを見分けられない。
  if (!epoch)
    throw Error(
      "端末の保存を確かめられないため、クラウド保存を作成できません。空き容量を確認してください。",
    );
  const response = await fetch("/api/cloud/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({ save }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error ?? "クラウド保存を作成できません。");
  parseCode(data.code);
  validateProgress(data.save);
  assertSaveWriter(localStorage);
  // 待つ間に別のクラウド保存を選んだなら、そちらを残す。作られた写しへは接続しない。
  if (!unmoved(undefined, epoch))
    throw Error(
      "クラウド保存の作成中に、端末の進行か接続先が替わりました。今の保存と接続は変えていません。",
    );
  writeLink({
    code: data.code,
    version: data.version,
    synced: JSON.stringify(save),
    epoch,
  });
  // Initialize credits queued wins on server time. Merge only that acknowledgement
  // so progress made while the create request was in flight is not overwritten.
  const latest = loadProgress("normal");
  if (latest) {
    const unchanged = JSON.stringify(latest) === JSON.stringify(save);
    const acknowledged = new Set(save.weeklyPending ?? []);
    latest.weekly = data.save.weekly;
    latest.weeklyPending = (latest.weeklyPending ?? []).filter(
      (run) => !acknowledged.has(run),
    );
    persistProgress(latest);
    const link = readLink()!;
    link.synced = JSON.stringify(
      unchanged
        ? latest
        : { ...save, weekly: data.save.weekly, weeklyPending: [] },
    );
    writeLink(link);
    window.dispatchEvent(new Event("swarm-cloud-progress"));
  }
  updatedAt = data.updatedAt;
  announce(
    JSON.stringify(loadProgress("normal")) === readLink()!.synced
      ? "saved"
      : "pending",
  );
  return data.code as string;
}
export function syncCloud(): Promise<void> {
  return (syncPromise ??= performCloudSync().finally(() => {
    syncPromise = undefined;
  }));
}
async function performCloudSync() {
  window.dispatchEvent(
    new CustomEvent("swarm-cloud-sync-trace", { detail: 0 }),
  );
  busy = true;
  try {
    assertSaveWriter(localStorage);
    const link = readLink();
    if (!link) {
      announce("unlinked");
      return;
    }
    if (link.blocked) {
      announce("conflict");
      return;
    }
    const save = loadProgress("normal");
    if (!save) return;
    const snapshot = JSON.stringify(save);
    const epoch = markedEpoch();
    if (!link.pending && snapshot === link.synced) {
      // 中身がクラウドと同じと確かめられた。印が壊れて付け直された後は、ここで揃う。
      try {
        writeLink({ ...link, epoch });
      } catch {
        /* 空きが無くても同期は済んでいる。印は次の同期でもう一度書く。 */
      }
      announce("saved");
      return;
    }
    // 端末の保存が別の進行に替わっている。前の進行の未確定の要求も含めて何も送らず、
    // 接続も書き換えない。どちらを残すかは、比較画面で本人が選ぶ。
    if (replaced(link)) {
      announce("conflict");
      return;
    }
    link.pending ??= {
      mutation: crypto.randomUUID(),
      version: link.version,
      basisVersion: link.basisVersion ?? link.version,
      save,
    };
    writeLink(link); // Retry the exact mutation after an ambiguous network failure.
    announce("saving");
    let data: CloudSnapshot;
    try {
      data = await call(link.code, "save", link.pending);
    } catch (error) {
      if ((error as { status?: number }).status === 409) {
        if (unmoved(link.code, epoch)) {
          link.blocked = true;
          writeLink(link);
        } else announce("pending");
      }
      throw error;
    }
    // 送った時の接続か進行ではなくなった。古い接続情報を書き戻さない。
    if (!unmoved(link.code, epoch))
      throw Error("同期の間に、端末の進行か接続先が替わりました。");
    const acknowledged = new Set(link.pending.save.weeklyPending ?? []);
    const latest = loadProgress("normal");
    const unchanged =
      latest && JSON.stringify(latest) === JSON.stringify(link.pending.save);
    if (
      latest &&
      (acknowledged.size ||
        JSON.stringify(latest.weekly) !== JSON.stringify(data.save.weekly))
    ) {
      latest.weekly = data.save.weekly;
      latest.weeklyPending = (latest.weeklyPending ?? []).filter(
        (run) => !acknowledged.has(run),
      );
      persistProgress(latest);
      window.dispatchEvent(new Event("swarm-cloud-progress"));
    }
    // Preserve newer local edits for the next sync rather than marking them uploaded.
    link.synced = JSON.stringify(unchanged ? latest : link.pending.save);
    link.version = data.version;
    link.basisVersion = undefined;
    link.pending = undefined;
    link.epoch = epoch;
    writeLink(link);
    updatedAt = data.updatedAt;
    announce(
      JSON.stringify(loadProgress("normal")) === link.synced
        ? "saved"
        : "pending",
    );
  } catch {
    if (status !== "conflict") announce("offline");
  } finally {
    busy = false;
    window.dispatchEvent(
      new CustomEvent("swarm-cloud-sync-trace", { detail: 1 }),
    );
  }
}

/**
 * Replace the device save with a cloud save the server returned just now.
 * Either everything is applied, or progress, copy and link all stay as they were.
 */
function applyCloud(
  code: string,
  remote: CloudSnapshot,
  expectedLocal: string | null,
  // Absent for a reward the server added on top of this very save.
  adoption?: { accepted: string[] },
) {
  assertSaveWriter(localStorage);
  if (busy) throw Error("同期が終わってから再試行してください。");
  if (creating)
    throw Error("クラウド保存の作成が終わってから再試行してください。");
  const localKey = newSaveKey("normal");
  if (localStorage.getItem(localKey) !== expectedLocal)
    throw Error("端末の進行が更新されました。比較し直してください。");
  validateProgress(remote.save);
  code = parseCode(code).code;
  if (remote.save.mode !== "normal") throw Error("通常保存ではありません。");
  const previous = readLink();
  const same = previous?.code === code;
  if (same && remote.version < previous.version)
    throw Error("クラウドの保存が更新されました。比較し直してください。");
  const local =
    expectedLocal === null ? null : (JSON.parse(expectedLocal) as ProgressSave);
  const uploaded = same && JSON.stringify(local) === previous.synced;
  // Without a conflict the device is simply ahead: the cloud save is an old one.
  if (same && local && !uploaded && !stopped(previous))
    throw Error(
      "この端末に、まだクラウドへ送っていない新しい進行があります。「今すぐ同期」のあとで比較し直してください。",
    );
  const losses = local ? adoptionLosses(local, remote.save) : [];
  if (
    losses.length &&
    JSON.stringify(adoption?.accepted) !== JSON.stringify(losses)
  )
    throw new AdoptionLossError(losses);
  const next = structuredClone(remote.save);
  next.revision = local?.revision ?? 0;
  // Restored in this order: the link may only be released after the progress.
  const undo = remember([
    localKey,
    SAVE_EPOCH_KEY,
    KEY,
    BACKUP,
    older(BACKUP),
    SYNCED_BACKUP,
  ]);
  try {
    if (adoption && local && !sameProgress(local, remote.save)) {
      // Switching devices every day must not push out progress that exists nowhere else.
      if (uploaded) putItem(SYNCED_BACKUP, expectedLocal);
      else pushCopy(BACKUP, expectedLocal!);
    }
    // If the page dies between the writes below, this link stops syncing and
    // never claims that the device already contains the cloud save.
    if (previous)
      writeLink({
        ...previous,
        blocked: true,
        basisVersion: same ? basisOf(previous) : 0,
      });
    persistProgress(next, localStorage, !!adoption);
    writeLink({
      code,
      version: remote.version,
      synced: JSON.stringify(next),
      epoch: markedEpoch(),
    });
  } catch (error) {
    try {
      undo();
    } catch {
      /* The blocked link above stays in place and still protects the cloud. */
    }
    throw error;
  }
  clearBattleCheckpoint();
  updatedAt = remote.updatedAt;
  announce("saved");
}
/** Fetch the cloud save again and require it to be the one that was compared. */
async function inspectCompared(code: string, version: number) {
  const latest = await inspectCloud(code);
  if (latest.version !== version)
    throw Error("クラウドの保存が更新されました。比較し直してください。");
  return latest;
}
/**
 * UI must preview both saves and explicitly confirm which to keep before calling.
 * Throws AdoptionLossError until `accepted` repeats exactly the losses it listed.
 */
export async function restoreCloud(
  code: string,
  compared: CloudSnapshot,
  expectedLocal: string | null,
  accepted: string[] = [],
) {
  assertSaveWriter(localStorage);
  applyCloud(
    code,
    await inspectCompared(code, compared.version),
    expectedLocal,
    { accepted },
  );
}
export async function keepLocalAfterConflict(expectedVersion: number) {
  assertSaveWriter(localStorage);
  if (busy) throw Error("同期が終わってから再試行してください。");
  const compared = localStorage.getItem(KEY);
  const link = readLink();
  if (!link) throw Error("クラウド保存がありません。");
  // A further remote change still produces a conflict; never fetch-and-overwrite blindly.
  const basisVersion = basisOf(link);
  const undoCopy = remember([REPLACED, older(REPLACED)]);
  if (expectedVersion !== basisVersion) {
    // The cloud holds progress this device never took in. Keep a copy of it.
    const remote = await inspectCompared(link.code, expectedVersion);
    assertSaveWriter(localStorage);
    if (busy || localStorage.getItem(KEY) !== compared)
      throw Error("同期の状態が変わりました。比較し直してください。");
    try {
      pushCopy(REPLACED, JSON.stringify(remote.save));
    } catch (error) {
      undoCopy();
      throw error;
    }
  }
  writeLink({
    ...link,
    basisVersion,
    version: expectedVersion,
    blocked: false,
    pending: undefined,
    synced: "",
    // 本人がこの端末の進行を選んだ。ここからは今の進行の接続として扱う。
    epoch: markedEpoch(),
  });
  // Leave the old conflict behind, or a failure before sending would look like one.
  announce("pending");
  await syncCloud();
  if (status === "conflict") {
    undoCopy();
    throw Error(lastError || "保存を比較し直してください。");
  }
}
export async function deleteCloudSave() {
  if (busy) throw Error("同期が終わってから再試行してください。");
  assertSaveWriter(localStorage);
  const undo = remember([KEY]);
  const link = readLink();
  if (!link) return;
  link.blocked = true;
  writeLink(link);
  try {
    await call(link.code, "delete", {});
  } catch (error) {
    assertSaveWriter(localStorage);
    // 401 means that no such cloud save is left, e.g. an earlier deletion went
    // through without its answer. Only then may this device forget the code.
    if ((error as { status?: number }).status !== 401) {
      // Nobody else changed the cloud: a failed deletion must not look like a conflict.
      undo();
      throw error;
    }
  }
  assertSaveWriter(localStorage);
  localStorage.removeItem(KEY);
  announce("unlinked");
}
export function installCloudSync() {
  if (installed) return;
  installed = true;
  try {
    const link = readLink();
    announce(
      !link
        ? "unlinked"
        : link.blocked
          ? "conflict"
          : JSON.stringify(loadProgress("normal")) === link.synced
            ? "saved"
            : stopped(link)
              ? "conflict"
              : "pending",
    );
  } catch {
    announce("offline");
  }
  window.addEventListener("online", () => void syncCloud());
  let timer: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener("swarm-progress-saved", () => {
    try {
      const link = readLink();
      if (!link || stopped(link)) return;
      announce("pending");
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void syncCloud(), 1500);
    } catch {
      announce("offline");
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void syncCloud();
  });
  setInterval(() => {
    if (!document.hidden) void syncCloud();
  }, 15000);
}

/** Call only after assets finish loading and the player taps to enter the battle. */
export async function admitDailyDefense(run: string, day: string) {
  await syncCloud();
  if (status === "pending") await syncCloud();
  if (busy || status !== "saved")
    throw Error("先にクラウドの同期を完了してください。");
  const link = readLink();
  if (!link) throw Error("防衛作戦にはクラウド保存が必要です。");
  const expected = localStorage.getItem(newSaveKey("normal"));
  if (!expected || JSON.stringify(loadProgress("normal")) !== link.synced)
    throw Error("未同期の進行があります。もう一度お試しください。");
  const snapshot = (await call(link.code, "daily", {
    run,
    day,
    version: link.version,
  })) as CloudSnapshot;
  applyCloud(link.code, snapshot, expected);
  return snapshot;
}

export async function claimCloudWeekly(id: string) {
  await syncCloud();
  if (status === "pending") await syncCloud();
  if (busy || status !== "saved")
    throw Error("先にクラウド同期を完了してください。");
  const link = readLink();
  if (!link) throw Error("クラウド保存を有効にしてください。");
  const expected = localStorage.getItem(newSaveKey("normal"));
  if (!expected || JSON.stringify(loadProgress("normal")) !== link.synced)
    throw Error("未同期の進行があります。もう一度お試しください。");
  const snapshot = (await call(link.code, "weekly", {
    id,
    version: link.version,
  })) as CloudSnapshot;
  applyCloud(link.code, snapshot, expected);
  return snapshot;
}
