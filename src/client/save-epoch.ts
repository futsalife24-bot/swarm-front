/**
 * 「今の保存が、どの進行の続きか」を表す印。別の進行に置き換わった時だけ変わる。
 *
 * ST1の初勝利前は受領記録が空で、中身だけでは同じ進行か判らない。未保存の戦果を
 * 別の進行へ合流させないために使う。通常の保存では変えない。
 *
 * 保存本体とは別の項目なので、書込みの途中で終わっても食い違わないよう、置き換えの前に
 * 「前後の保存の指紋」を書いておく。読む時は、今の保存がどちらと同じかで決める。
 * どちらとも違えば不明とし、不明を同じ進行とはみなさない。
 */
export const SAVE_EPOCH_KEY = "swarm-front-save-epoch-v1";

type Reader = Pick<Storage, "getItem">;
type Store = Pick<Storage, "getItem" | "setItem">;
interface Mark {
  epoch: string;
  moving?: { epoch: string; before: string; after: string };
}

/** 保存本文の指紋。改ざん対策ではなく、途中終了の前後を見分けるためだけに使う。 */
function fingerprint(raw: string | null) {
  if (raw === null) return "none";
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${raw.length}:${(b >>> 0).toString(16)}:${(a >>> 0).toString(16)}`;
}
const filled = (value: unknown): value is string =>
  typeof value === "string" && value !== "";

/** 壊れた印は無いものとして扱う（＝不明）。 */
function readMark(storage: Reader): Mark | null {
  try {
    const mark = JSON.parse(storage.getItem(SAVE_EPOCH_KEY) ?? "null") as Mark;
    if (!filled(mark?.epoch)) return null;
    const m = mark.moving;
    return m === undefined ||
      (filled(m?.epoch) && filled(m.before) && filled(m.after))
      ? mark
      : null;
  } catch {
    return null;
  }
}
const writeMark = (storage: Store, mark: Mark) =>
  storage.setItem(SAVE_EPOCH_KEY, JSON.stringify(mark));

function resolve(mark: Mark | null, raw: string | null) {
  if (!mark) return null;
  if (!mark.moving) return mark.epoch;
  const now = fingerprint(raw);
  if (now === mark.moving.after) return mark.moving.epoch;
  return now === mark.moving.before ? mark.epoch : null;
}

/** 今の保存の印。保存が無い時と、判らない時は null。 */
export function currentSaveEpoch(storage: Reader, saveKey: string) {
  const raw = storage.getItem(saveKey);
  return raw === null ? null : resolve(readMark(storage), raw);
}

/** 今の保存の印を確かめ、無ければ付ける。付けられなければ null。 */
export function ensureSaveEpoch(storage: Store, saveKey: string) {
  try {
    const raw = storage.getItem(saveKey);
    if (raw === null) return null;
    const mark = readMark(storage);
    const epoch = resolve(mark, raw) ?? crypto.randomUUID();
    if (mark?.epoch !== epoch || mark.moving) writeMark(storage, { epoch });
    return currentSaveEpoch(storage, saveKey) === epoch ? epoch : null;
  } catch {
    return null;
  }
}

/** 印の付いた進行が、この端末にあったか。 */
export const hasSaveEpoch = (storage: Reader) =>
  storage.getItem(SAVE_EPOCH_KEY) !== null;

/** 別の進行へ置き換える直前に呼ぶ。書けなければ例外になり、保存も始めない。 */
export function beginEpochChange(
  storage: Store,
  before: string | null,
  after: string,
) {
  writeMark(storage, {
    epoch: resolve(readMark(storage), before) ?? crypto.randomUUID(),
    moving: {
      epoch: crypto.randomUUID(),
      before: fingerprint(before),
      after: fingerprint(after),
    },
  });
}

/**
 * 途中のままの印を、今の保存に合わせて確定する。書けなくても保存は止めない。
 * 確定できないまま保存が進めば不明になり、合流を止める側へ倒れる。
 */
export function settleEpochChange(storage: Store, raw: string | null) {
  const mark = readMark(storage);
  if (!mark?.moving) return;
  const epoch = resolve(mark, raw);
  if (!epoch) return;
  try {
    writeMark(storage, { epoch });
  } catch {
    /* 指紋が残っているため、次に読む時も同じ判断になる。 */
  }
}
