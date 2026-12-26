import {
  GEAR_PIECES_ENABLED,
  GEAR_PIECES_RELEASED,
  GEAR_RULES,
} from "./balance-config";

/**
 * ギア片の台帳（土台）。付与・交換・支出は純粋関数で、GEAR_PIECES_ENABLED が
 * false の間は本番経路から何も変えない。検証は端末の保存前とサーバーで共用する。
 */
export const GEAR_SLOTS = ["move", "skill", "support"] as const;
export type GearSlot = (typeof GEAR_SLOTS)[number];
export const GEAR_SLOT_NAMES: Record<GearSlot, string> = {
  move: "動き",
  skill: "技",
  support: "支え",
};
/** 12種の仮ID（3枠×4種）。配布開始前なので、正式な種類が決まれば変えてよい。 */
export const GEAR_KINDS = GEAR_SLOTS.flatMap((slot) =>
  ([1, 2, 3, 4] as const).map((n) => `${slot}-${n}` as const),
);
export type GearKind = (typeof GEAR_KINDS)[number];
export const gearSlotOf = (kind: GearKind) => kind.split("-")[0] as GearSlot;

/** すべて任意項目。残高は保存せず累計から求める。 */
export interface GearLedger {
  earned?: number;
  exchanged?: number;
  compensated?: number;
  spent?: number;
  /** Lv1〜6。未所持は欄なし。 */
  levels?: Partial<Record<GearKind, number>>;
  /** 支出によらず渡したギアの累計費用。変換だけが決める。 */
  granted?: number;
  /** 以下は受け皿だけ。変換・開設の処理はまだ無い。 */
  migration?: Record<string, unknown>;
  accessoryCutoff?: number;
  pastRuns?: string[];
  presets?: Record<string, Partial<Record<GearSlot, GearKind>>>;
}
export interface GearSave {
  gear?: GearLedger;
  receipts: string[];
}

const count = (v: unknown): v is number =>
  Number.isSafeInteger(v) && (v as number) >= 0;
const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
export const isGearKind = (v: unknown): v is GearKind =>
  (GEAR_KINDS as readonly unknown[]).includes(v);
export const isGearReceipt = (id: string) =>
  id.startsWith("gear-") || id.startsWith("powder-comp:");

export type CompensationType = "start" | "mod" | "late" | "migrate" | "melt";
export interface GearReceipt {
  type: "win" | "exchange" | "migration" | CompensationType;
  currency: "gear" | "powder";
  amount: number;
  target: string;
  /**
   * 重複判定の鍵。額と通貨は含めない。同じ勝利への gear-win と late は
   * 同じ鍵になり、どちらか1件しか持てない。
   */
  key: string;
}
const TARGET = "([a-zA-Z0-9:_-]{1,120})";
const AMOUNT = "([1-9][0-9]{0,8})";
const WIN = new RegExp(`^gear-win:${AMOUNT}:${TARGET}$`);
const EXCHANGE = new RegExp(`^gear-ex:${AMOUNT}:${TARGET}$`);
const COMPENSATION = new RegExp(
  `^(gear|powder)-comp:(start|mod|late|migrate|melt):${AMOUNT}:${TARGET}$`,
);
export const GEAR_MIGRATION_RECEIPT = "gear-migration:1";

/** 形式に合わないIDは null。 */
export function parseGearReceipt(id: string): GearReceipt | null {
  if (id === GEAR_MIGRATION_RECEIPT)
    return {
      type: "migration",
      currency: "gear",
      amount: 0,
      target: "1",
      key: "migration:1",
    };
  let m = WIN.exec(id);
  if (m)
    return {
      type: "win",
      currency: "gear",
      amount: Number(m[1]),
      target: m[2],
      key: `win:${m[2]}`,
    };
  m = EXCHANGE.exec(id);
  if (m)
    return {
      type: "exchange",
      currency: "gear",
      amount: Number(m[1]),
      target: m[2],
      key: `exchange:${m[2]}`,
    };
  m = COMPENSATION.exec(id);
  if (!m) return null;
  const type = m[2] as CompensationType;
  return {
    type,
    currency: m[1] as "gear" | "powder",
    amount: Number(m[3]),
    target: m[4],
    key: `${type === "late" ? "win" : type}:${m[4]}`,
  };
}
/** サーバーだけが付ける受領。普通の保存で増えてはならない。 */
const serverOnly = (r: GearReceipt) =>
  r.type !== "win" && r.type !== "exchange";
const hasReceiptKey = (receipts: readonly string[], key: string) =>
  receipts.some((id) => parseGearReceipt(id)?.key === key);

export const gearCumulativeCost = (level: number) =>
  GEAR_RULES.cumulativeCost[level];
export const gearBalance = (gear: GearLedger | undefined) =>
  (gear?.earned ?? 0) +
  (gear?.exchanged ?? 0) +
  (gear?.compensated ?? 0) -
  (gear?.spent ?? 0);

/** 台帳のつじつま。問題があれば理由、無ければ null。旧保存（項目なし）は正。 */
export function gearLedgerProblem(save: {
  gear?: unknown;
  receipts?: unknown;
}): string | null {
  const gear = save.gear === undefined ? {} : save.gear;
  if (!isObject(gear)) return "gearの形式";
  const g = gear as GearLedger;
  for (const k of [
    "earned",
    "exchanged",
    "compensated",
    "spent",
    "granted",
  ] as const)
    if (g[k] !== undefined && !count(g[k])) return `gear.${k}の値`;
  if (g.levels !== undefined && !isObject(g.levels)) return "gear.levelsの形式";
  let cost = 0;
  for (const [kind, level] of Object.entries(g.levels ?? {})) {
    if (
      !isGearKind(kind) ||
      !count(level) ||
      level < 1 ||
      level > GEAR_RULES.maxLevel
    )
      return "gear.levelsの値";
    cost += gearCumulativeCost(level);
  }
  if (
    (g.migration !== undefined && !isObject(g.migration)) ||
    (g.presets !== undefined && !isObject(g.presets)) ||
    (g.accessoryCutoff !== undefined && !count(g.accessoryCutoff)) ||
    (g.pastRuns !== undefined &&
      (!Array.isArray(g.pastRuns) ||
        g.pastRuns.some((id) => typeof id !== "string")))
  )
    return "gearの移行項目の形式";

  const totals = { win: 0, exchange: 0, compensation: 0 };
  const keys = new Set<string>();
  const receipts = Array.isArray(save.receipts) ? save.receipts : [];
  for (const id of receipts) {
    if (typeof id !== "string" || !isGearReceipt(id)) continue;
    const r = parseGearReceipt(id);
    if (!r) return "ギア片の受領IDの形式";
    if (keys.has(r.key)) return "ギア片の受領IDの重複";
    keys.add(r.key);
    if (r.currency === "powder") continue;
    if (r.type === "win") totals.win += r.amount;
    else if (r.type === "exchange") totals.exchange += r.amount;
    else totals.compensation += r.amount;
  }
  if ((g.earned ?? 0) !== totals.win) return "勝利の累計";
  if ((g.exchanged ?? 0) !== totals.exchange) return "交換の累計";
  if ((g.compensated ?? 0) !== totals.compensation) return "補償の累計";
  if (gearBalance(g) < 0) return "ギア片の残高";
  if (cost !== (g.spent ?? 0) + (g.granted ?? 0)) return "ギア費用の累計";
  return null;
}

/** キーの並びに左右されない比較用の文字列。 */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join()}]`;
  if (isObject(value))
    return `{${Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join()}}`;
  return JSON.stringify(value) ?? "null";
}
const gearReceipts = (save: Record<string, unknown>) =>
  (Array.isArray(save.receipts) ? save.receipts : []).filter(
    (id): id is string => typeof id === "string" && isGearReceipt(id),
  );
const doneRecords = (save: Record<string, unknown>) => {
  const done = isObject(save.goal) ? save.goal.done : undefined;
  return (Array.isArray(done) ? done : []).filter(isObject);
};

/** 現行保存から、ギア片の記録と完成記録が失われていないか。 */
export function preservesGearLedger(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
) {
  const before = gearReceipts(previous),
    after = new Set(gearReceipts(next));
  if (before.some((id) => !after.has(id))) return false;
  const a = (isObject(previous.gear) ? previous.gear : {}) as GearLedger,
    b = (isObject(next.gear) ? next.gear : {}) as GearLedger;
  for (const k of ["earned", "exchanged", "compensated", "spent"] as const)
    if ((b[k] ?? 0) < (a[k] ?? 0)) return false;
  for (const [kind, level] of Object.entries(a.levels ?? {}))
    if ((b.levels?.[kind as GearKind] ?? 0) < level) return false;
  // 変換の結果は、変換の受領IDが同じ保存で初めて加わる時だけ変わってよい。
  const migrating =
    after.has(GEAR_MIGRATION_RECEIPT) &&
    !before.includes(GEAR_MIGRATION_RECEIPT);
  if (
    !migrating &&
    ((a.granted ?? 0) !== (b.granted ?? 0) ||
      canonical(a.migration) !== canonical(b.migration))
  )
    return false;
  const records = new Map(doneRecords(next).map((r) => [r.id, canonical(r)]));
  return doneRecords(previous).every((r) => records.get(r.id) === canonical(r));
}

/**
 * サーバーだけが付ける受領と変換の結果が、端末からの保存で増えていないか。
 * クラウドの内容を端末へ採用する保存では正当に増えるため、サーバー側でだけ使う。
 */
export function addsServerOnlyGear(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
) {
  const before = new Set(gearReceipts(previous));
  const a = (isObject(previous.gear) ? previous.gear : {}) as GearLedger,
    b = (isObject(next.gear) ? next.gear : {}) as GearLedger;
  // granted は受領IDなしでもつじつまが合うため、IDとは別に見る。
  return (
    (b.granted ?? 0) !== (a.granted ?? 0) ||
    (b.migration !== undefined &&
      canonical(b.migration) !== canonical(a.migration)) ||
    gearReceipts(next).some((id) => {
      const r = parseGearReceipt(id);
      return !before.has(id) && (!r || serverOnly(r));
    })
  );
}

/**
 * 端末から届いた保存が、今は受け付けないギア片の記録を新しく持ち込んでいないか。
 * サーバーの保存の入口（通常保存・初回登録）すべてで使う。初回登録では previous を {} にする。
 * 配布を始める前は、保存済みの台帳・受領ID・完成記録と同じものだけを通す。
 * 配布を始めた後に止めた間（RELEASED だけ true）は、止める前に得た未同期の分を受け取る。
 * 失われた記録は preservesGearLedger が断る。
 */
export function addsRefusedGear(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
  accepts = GEAR_PIECES_ENABLED || GEAR_PIECES_RELEASED,
) {
  if (addsServerOnlyGear(previous, next)) return true;
  if (accepts) return false;
  const receipts = new Set(gearReceipts(previous));
  const done = new Set(doneRecords(previous).map(canonical));
  return (
    (next.gear !== undefined &&
      canonical(next.gear) !== canonical(previous.gear)) ||
    gearReceipts(next).some((id) => !receipts.has(id)) ||
    doneRecords(next).some((r) => !done.has(canonical(r)))
  );
}

/**
 * 進撃勝利1回の付与。ソロ・協力・未保存戦果の回復が共用する。
 * 同じ作戦の再送と、過去分の補い（late）が済んだ作戦では増えない。
 */
export function grantGearWin<T extends GearSave>(
  save: T,
  run: string,
  enabled = GEAR_PIECES_ENABLED,
): T {
  if (!enabled) return save;
  const id = `gear-win:${GEAR_RULES.winPieces}:${run}`;
  const receipt = parseGearReceipt(id);
  if (!receipt) throw Error("ギア片の作戦IDが不正です");
  if (hasReceiptKey(save.receipts, receipt.key)) return save;
  return {
    ...save,
    gear: {
      ...save.gear,
      earned: (save.gear?.earned ?? 0) + receipt.amount,
    },
    receipts: [...save.receipts, id],
  };
}

function assertEnabled(enabled: boolean) {
  if (!enabled) throw Error("ギア片はまだ利用できません");
}
/** 武装片→ギア片（1対1）。逆方向は無い。同じ操作IDの再送は量によらず無視する。 */
export function exchangePowderForGear<T extends GearSave & { powder: number }>(
  save: T,
  amount: number,
  operationId: string,
  enabled = GEAR_PIECES_ENABLED,
): T {
  assertEnabled(enabled);
  const receipt = count(amount)
    ? parseGearReceipt(`gear-ex:${amount}:${operationId}`)
    : null;
  if (!receipt) throw Error("交換の量か操作IDが不正です");
  if (hasReceiptKey(save.receipts, receipt.key)) return save;
  if (save.powder < amount) throw Error("武装片が不足しています");
  return {
    ...save,
    powder: save.powder - amount,
    gear: { ...save.gear, exchanged: (save.gear?.exchanged ?? 0) + amount },
    receipts: [...save.receipts, `gear-ex:${amount}:${operationId}`],
  };
}

/** ギアの製作（Lv0→1）と強化。ギア片の使い道はこれだけ。 */
export function upgradeGear<T extends GearSave>(
  save: T,
  kind: GearKind,
  enabled = GEAR_PIECES_ENABLED,
): T {
  assertEnabled(enabled);
  if (!isGearKind(kind)) throw Error("ギアの種類が不正です");
  const level = save.gear?.levels?.[kind] ?? 0;
  if (level >= GEAR_RULES.maxLevel) throw Error("ギアは強化上限です");
  const cost = gearCumulativeCost(level + 1) - gearCumulativeCost(level);
  if (gearBalance(save.gear) < cost) throw Error("ギア片が不足しています");
  return {
    ...save,
    gear: {
      ...save.gear,
      spent: (save.gear?.spent ?? 0) + cost,
      levels: { ...save.gear?.levels, [kind]: level + 1 },
    },
  };
}
