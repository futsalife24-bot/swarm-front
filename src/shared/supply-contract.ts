import { validNewWeapon, type NewWeapon } from "./progression";
import { isKnownBuddyId, type KnownBuddyId } from "./buddy-progression";

/** サーバーが券消費と同時に確定した報酬。表示側で再抽選しない。 */
export type SupplyReward =
  | { type: "weapon"; weapon: NewWeapon }
  | { type: "buddy"; buddyId: KnownBuddyId }
  | { type: "shard"; amount: number };

export interface SupplyReceipt {
  version: 1;
  requestId: string;
  count: 1 | 10;
  createdAt: number;
  rewards: SupplyReward[];
}

export interface SupplySnapshot {
  credited?: { past: number; recent: number };
  tickets: number;
  day: string;
  pending: SupplyReceipt | null;
  /** 受け取り済みの補給。端末の進行に無いものは receipts で取り戻す。 */
  delivered?: { requestId: string; count: 1 | 10 }[];
}

export const supplyRequestId = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
    value,
  );

export function validSupplyReceipt(value: unknown): value is SupplyReceipt {
  if (!value || typeof value !== "object") return false;
  const r = value as SupplyReceipt;
  if (
    r.version !== 1 ||
    !supplyRequestId(r.requestId) ||
    (r.count !== 1 && r.count !== 10) ||
    !Number.isSafeInteger(r.createdAt) ||
    r.createdAt < 0 ||
    !Array.isArray(r.rewards) ||
    r.rewards.length !== r.count
  )
    return false;
  const ids = new Set<string>();
  return r.rewards.every((reward) => {
    if (!reward || typeof reward !== "object") return false;
    if (reward.type === "weapon") {
      if (!validNewWeapon(reward.weapon) || ids.has(reward.weapon.id))
        return false;
      ids.add(reward.weapon.id);
      return true;
    }
    if (reward.type === "buddy") return isKnownBuddyId(reward.buddyId);
    return (
      reward.type === "shard" &&
      Number.isSafeInteger(reward.amount) &&
      reward.amount > 0 &&
      reward.amount <= 1_000_000
    );
  });
}

/** 受領記録には回数を含める。単発（:1）と10連（:10）を表示判定で分けるため。 */
export const supplyReceiptKey = (receipt: SupplyReceipt) =>
  `supply:${receipt.requestId}:${receipt.count}`;

/** 回数を含まない旧形式の受領記録キー（二重付与防止の照合用）。 */
export const legacySupplyReceiptKey = (receipt: SupplyReceipt) =>
  `supply:${receipt.requestId}`;

/**
 * 初回10連を実施済みとみなせるか。
 * 新形式は :10 の記録がある場合のみ。単発（:1）だけでは実施済みにしない。
 * 旧形式（回数なし）は単発か10連か判別できないため、従来どおり実施済みとして扱う
 * （案内を再表示して既実施者を迷わせないための後方互換）。
 */
export const hasFirstSupplyTen = (receipts: readonly string[] | undefined) =>
  (receipts ?? []).some(
    (receipt) =>
      /^supply:[a-f0-9-]{36}:10$/.test(receipt) ||
      /^supply:[a-f0-9-]{36}$/.test(receipt),
  );

export function validSupplyCredit(value: unknown): boolean {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const credit = value as { past?: number; recent?: number };
  return [credit.past, credit.recent].every(
    (n) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0,
  );
}
