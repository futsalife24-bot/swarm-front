import {
  loadProgress,
  persistProgress,
  validateProgress,
  newSaveKey,
  type ProgressSave,
} from "./progression-save";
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
  const link = JSON.parse(raw) as Link;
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
/**
 * The cloud version this device's progress was really based on. The server uses
 * it to refuse uploads which would erase a reward the device never took in.
 */
function basisOf(link: Link) {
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
 * 接続先の保管庫と、この端末の進行が同じものだと確かめられていない。
 * 「端末をクラウドへ保存」は、サーバーが受け付けて synced が入るまで未確認のまま。
 */
export function cloudLinkUnsettled() {
  const link = readLink();
  return !!link && (link.blocked === true || !link.synced);
}
/** クラウドに、この端末がまだ見ていない保存がある。 */
export async function cloudHasNewer(code: string) {
  const remote = await inspectCloud(code);
  return readLink()?.version !== remote.version;
}
export async function createCloudSave() {
  assertSaveWriter(localStorage);
  if (readLink()) throw Error("既にクラウド保存を利用しています。");
  const save = loadProgress("normal");
  if (!save) throw Error("先に通常プレイを開始してください。");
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
  writeLink({
    code: data.code,
    version: data.version,
    synced: JSON.stringify(save),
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
    if (!link.pending && snapshot === link.synced) {
      announce("saved");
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
        link.blocked = true;
        writeLink(link);
      }
      throw error;
    }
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
  if (same && local && !uploaded && !previous.blocked)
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
  const undo = remember([localKey, KEY, BACKUP, older(BACKUP), SYNCED_BACKUP]);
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
      if (!link || link.blocked) return;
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
