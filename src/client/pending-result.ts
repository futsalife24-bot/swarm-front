/**
 * 未保存の戦果の控え。このタブの控え（1枠）と、適用しなかった控えの保管（端末・3件まで）。
 * 控えは本人のもの。自動で消さず、上書きもしない。置き場が無ければ元の場所に残す。
 */
import { SaveConflictError, type ProgressSave } from "./progression-save";
import {
  recoverUnsavedResult,
  RecoveryHeldError,
  type RecoveryIssue,
} from "./save-recovery";

export const PENDING_RESULT_KEY = "swarm-front-pending-result-v3";
const HELD_PREFIX = "swarm-front-held-result-v1-";
export const HELD_LIMIT = 3;
const RETRIES = 3;

export interface PendingResult {
  base: ProgressSave;
  pending: ProgressSave;
  /** 前版の控えには無い。 */
  issued?: RecoveryIssue;
}
type Local = Pick<Storage, "getItem" | "setItem">;
type Session = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const slots = Array.from({ length: HELD_LIMIT }, (_, n) => `${HELD_PREFIX}${n + 1}`);

/** 保管中の控え。中身が読めない枠も、消さずに文字列のまま返す。 */
export function heldResults(local: Local): string[] {
  try {
    return slots.flatMap((slot) => local.getItem(slot) ?? []);
  } catch {
    return [];
  }
}
/** 空いた枠へ保管し、読み戻して確かめる。満杯・容量不足なら false で、既存の枠は変えない。 */
export function holdResult(journal: string, reason: string, local: Local) {
  try {
    for (const slot of slots) {
      const raw = local.getItem(slot);
      if (raw === null) continue;
      try {
        if (JSON.parse(raw).journal === journal) return true;
      } catch {
        /* 読めない枠も使用中のまま残す。 */
      }
    }
    const free = slots.find((slot) => local.getItem(slot) === null);
    if (!free) return false;
    const entry = JSON.stringify({ at: Date.now(), reason, journal });
    local.setItem(free, entry);
    return local.getItem(free) === entry;
  } catch {
    return false;
  }
}

export function pendingJournal(session: Session) {
  try {
    return session.getItem(PENDING_RESULT_KEY);
  } catch {
    return null;
  }
}
export function forgetPendingResult(session: Session) {
  try {
    session.removeItem(PENDING_RESULT_KEY);
  } catch {
    /* 反映は台帳で1回だけになり、保管は同じ控えを重ねない。残っても害はない。 */
  }
}
/**
 * 新しい控えをこのタブへ置く。1文字でも違う控えが残っていれば先に保管へ移し、
 * 移せなければ古い方を残して false を返す（新しい方は画面に残っている）。
 * 中身を比べて「新しい方が全部含む」とは判断しない。見落とした項目の分だけ失うため。
 */
export function stashPendingResult(
  recovery: PendingResult,
  session: Session,
  local: Local,
) {
  const journal = JSON.stringify(recovery);
  try {
    const older = session.getItem(PENDING_RESULT_KEY);
    if (
      older !== null &&
      older !== journal &&
      !holdResult(older, "次の未保存の戦果が発生したため保管しました。", local)
    )
      return false;
    session.setItem(PENDING_RESULT_KEY, journal);
    return session.getItem(PENDING_RESULT_KEY) === journal;
  } catch {
    return false;
  }
}

export type PendingOutcome =
  | { kind: "none" }
  | { kind: "recovered"; save: ProgressSave; base: ProgressSave }
  /** 適用しなかった。stored が false なら端末へ保管できず、元の場所に残っている。 */
  | { kind: "held"; reason: string; stored: boolean; journal: string }
  /** 端末へ書けなかった等。控えは残っており、もう一度試せる。 */
  | { kind: "failed"; reason: string; journal: string };

/** 控え1件を最新の保存へ反映する。どの結果でも例外にせず、起動や操作を止めない。 */
export function settleJournal(journal: string, local: Local): PendingOutcome {
  let recovery: PendingResult;
  const held = (reason: string): PendingOutcome => ({
    kind: "held",
    reason,
    stored: holdResult(journal, reason, local),
    journal,
  });
  try {
    recovery = JSON.parse(journal) as PendingResult;
    if (!recovery?.base || !recovery.pending) throw Error();
  } catch {
    return held("未保存の戦果の控えを読めません。");
  }
  for (let attempt = 1; ; attempt++)
    try {
      const save = recoverUnsavedResult(
        recovery.base,
        recovery.pending,
        local,
        recovery.issued,
      );
      return { kind: "recovered", save, base: recovery.base };
    } catch (error) {
      if (error instanceof RecoveryHeldError) return held(error.message);
      // 判定の後に別の保存が割り込んだ。最新を読み直して、もう一度判定する。
      if (error instanceof SaveConflictError && attempt < RETRIES) continue;
      return { kind: "failed", reason: (error as Error).message, journal };
    }
}
/** このタブに残った控えを片付ける。反映か保管が確かめられた時だけ、元の控えを消す。 */
export function settlePendingResult(
  session: Session,
  local: Local,
  /** 控えを消す前に、反映した保存について端末へ記録しておくこと。 */
  recovered: (save: ProgressSave, base: ProgressSave) => void = () => {},
): PendingOutcome {
  const journal = pendingJournal(session);
  if (journal === null) return { kind: "none" };
  const outcome = settleJournal(journal, local);
  if (outcome.kind === "recovered") recovered(outcome.save, outcome.base);
  if (outcome.kind === "recovered" || (outcome.kind === "held" && outcome.stored))
    forgetPendingResult(session);
  return outcome;
}
