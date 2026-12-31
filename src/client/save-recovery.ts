/**
 * 未保存だった戦果の復旧。judgeRecovery が全部の台帳を読んで結論を1つ出し、
 * 「正当な全部を1回で保存する」か「保存を一切変えない」かのどちらかだけにする。
 *
 * 判断の根拠は3つに限る。欠け方ごとの条件は足さない。
 * 1. 控えは信用しない。出撃前の保存に正規の受取りを1回当てた形になっているかを照合する。
 * 2. 受領の台帳は足すだけの記録なので、「受け取った」証明にはなるが「まだ受け取っていない」
 *    証明にはならない（最新の1件が欠けても古い記録は残る）。受領済みの戦闘へ足す根拠は、
 *    次戦が始まる前の表示中の戦果に限る。その戦果も、欠けていないと
 *    確かめられた時だけ根拠にする（intactShown）。
 * 3. 受領が無い戦闘に、形式を問わず痕跡が1つでもあれば、未受領とは言わない。
 *
 * 台帳と表示中の戦果が両方とも失われ、残高だけが残った保存は、端末の保存からは見分けられない。
 */
import { freshBuddyProgress, settleBuddyRun } from "../shared/buddy-progression";
import { BRANCH_15, campaignNumber } from "../shared/campaign";
import { grantGearWin } from "../shared/gear-ledger";
import { preservesGrowthSave } from "../shared/growth-save-guard";
import {
  missionKey,
  validNewWeapon,
  victoryCoins,
  type NewWeapon,
} from "../shared/progression";
import { recordSortieSet } from "../shared/sortie-set";
import { HARROW_BRANCH, STAGES, waveCount } from "../shared/stages";
import {
  BATTLE_CHECKPOINT_KEY,
  decodeBattleCheckpoint,
  startedAfter,
  type BattleCheckpoint,
} from "./battle-checkpoint";
import { queueOrihaCelebration } from "./buddy-care";
import { knownOperation } from "./next-operation";
import {
  allWeapons,
  bank,
  canSortie,
  creditedPowder,
  keepCollectedPowder,
  loadProgress,
  newSaveKey,
  persistProgress,
  recordCollectedPowder,
  validateProgress,
  weaponReceiptSnapshot,
  type ProgressSave,
  type Receipt,
} from "./progression-save";
import { currentSaveEpoch } from "./save-epoch";

/** 控えを作った画面が、どの保存のどの履歴を読んでいたか。epoch が判らなければ null。 */
export interface RecoveryIssue {
  key: string;
  epoch: string | null;
}
interface RecoveryHistory {
  issued?: RecoveryIssue;
  epoch: string | null;
  checkpoint?: BattleCheckpoint | null;
  checkpointUnreadable?: boolean;
  startedAfter?: string | null;
}
export type RecoveryVerdict =
  /** 未付与分を全部反映した保存。 */
  | { kind: "apply"; next: ProgressSave }
  /** 未付与分は無い。 */
  | { kind: "done" }
  /** 受取り済みか決められない（hold）／控えが不正か別の進行のもの（reject）。 */
  | { kind: "hold" | "reject"; reason: string };

/** 適用しなかった。保存は変わっておらず、控えは捨てずに保管する。 */
export class RecoveryHeldError extends Error {
  constructor(
    readonly kind: "hold" | "reject",
    message: string,
  ) {
    super(message);
    this.name = "RecoveryHeldError";
  }
}

const hold = (reason: string): RecoveryVerdict => ({ kind: "hold", reason });
const reject = (reason: string): RecoveryVerdict => ({ kind: "reject", reason });
const weaponMark = (run: string, id: string) =>
  `recovery-weapon:${JSON.stringify([run, id])}`;
const count = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;
const same = (x: unknown, y: unknown) =>
  JSON.stringify(x) === JSON.stringify(y);
/** 報酬に関わる相棒の記録だけ。選択中の相棒や演出の予約は比べない。 */
const buddyLedger = (b: ProgressSave["buddies"] = freshBuddyProgress()) => [
  b.runs,
  b.clearedStages,
  b.repeatUnits,
  b.tickets,
  b.fragments,
  b.owned,
];
const firstWeapon = (run: string, id: string) => id.startsWith(`${run}-first-`);

/** 1出撃で回収できる武器の上限。保証分を足しても、戦場から得る武器はこの数を超えない。 */
const COLLECT_LIMIT = 3;
/** 戦場から得た武器の数。初回クリアと広告の追加分は、回収の仕組みの外なので除く。 */
const fieldWeapons = (r: Receipt) =>
  r.weapons.filter(
    (w) => !firstWeapon(r.run, w.id) && !w.id.startsWith(`${r.run}-ad-`),
  ).length;
/**
 * 勝利時に決まる保証分の数。追加回収は武器と collected を同じだけ増やすため、
 * どの受取りを経ても変わらない。違っていれば、戦果のどこかが欠けている。
 */
const guaranteed = (r: Receipt) => fieldWeapons(r) - r.collected;

/** 項目の並びに依らない比較。acquired は受け取った保存ごとに付く番号なので比べない。 */
const ordered = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(ordered)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([key, value]) => [key, ordered(value)]),
        )
      : v;
const sameWeapon = (a: object | undefined, b: object) =>
  !!a &&
  same(
    ordered({ ...a, acquired: undefined }),
    ordered({ ...b, acquired: undefined }),
  );

/** 前版の敗北・リタイアが付けたコイン。撃破の割合に応じて、勝利の額の半分まで。 */
function oldDefeatCoins(r: Receipt) {
  const { waves } =
    r.stage === BRANCH_15 ? HARROW_BRANCH : STAGES[campaignNumber(r.stage) - 1];
  const planned = waves.reduce((n, w) => n + waveCount(w), 0);
  return Math.floor(
    ((victoryCoins(r.stage, r.difficulty) * Math.min(planned, r.kills)) /
      Math.max(1, planned)) *
      0.5,
  );
}

/**
 * later が earlier の続きか。通常の保存は persistProgress がこの条件を強制しているため、
 * 成り立たなければ、別の進行へ置き換わっている。
 */
function descends(earlier: ProgressSave, later: ProgressSave) {
  const received = new Set(later.receipts);
  return (
    (later.revision ?? 0) >= (earlier.revision ?? 0) &&
    earlier.receipts.every((id) => received.has(id)) &&
    preservesGrowthSave(
      earlier as unknown as Record<string, unknown>,
      later as unknown as Record<string, unknown>,
    )
  );
}

/** 控えの中で新しく増えた武器。 */
function gained(base: ProgressSave, pending: ProgressSave) {
  const had = new Set(allWeapons(base).map((w) => w.id));
  return allWeapons(pending)
    .map((w) => w.id)
    .filter((id) => !had.has(id))
    .sort();
}
/**
 * 控えの自己証明。戦果の申告と、base から pending への増え方が全部一致した時だけ null。
 * 控えを作るのは grantResult と appendCollected だけなので、正規の控えは必ず一致する。
 * 項目ごとの欠け方を数え上げず、増え方で照合するため、どの項目が欠けても同じ所で止まる。
 */
export function proofProblem(base: ProgressSave, pending: ProgressSave) {
  const bad = "戦果の内容と、控えに残った保存の増え方が一致しません。";
  const r = pending.result;
  if (!r) return bad;
  const ids = r.weapons.map((w) => w.id);
  const added = gained(base, pending);
  // 増えた武器は、武器庫の実体と戦果の一覧の実体が同じもの。IDだけの一致では受け取らない。
  const stored = new Map(allWeapons(pending).map((w) => [w.id, w]));
  if (
    r.weapons.some(
      (w) => added.includes(w.id) && !sameWeapon(stored.get(w.id), w),
    )
  )
    return bad;

  if (base.receipts.includes(r.run)) {
    // 受取り後の追加回収。同じ戦果が出撃側の保存に表示中でなければ、増え方を説明できない。
    const prior = base.result?.run === r.run ? base.result : undefined;
    if (!prior) return bad;
    const fixed = (x: Receipt) => [
      x.stage,
      x.difficulty,
      x.win,
      x.kills,
      x.missions,
      x.buddyId ?? null,
      x.first,
      x.coins,
      x.firstCoins,
    ];
    const before = new Set(prior.weapons.map((w) => w.id));
    const more = (r.powderCollected ?? 0) - (prior.powderCollected ?? 0);
    // 追加の回収は、勝った作戦の回収受付が開いている間だけ生まれる。
    const collecting =
      prior.win &&
      !prior.collectionDone &&
      prior.choice === "pending" &&
      !!base.missions[missionKey(r.stage, r.difficulty)]?.[0];
    return same(fixed(prior), fixed(r)) &&
      [...before].every((id) => ids.includes(id)) &&
      same(added, ids.filter((id) => !before.has(id)).sort()) &&
      r.collected - prior.collected === added.length &&
      more >= 0 &&
      (collecting || (!added.length && !more)) &&
      pending.powder - base.powder === more &&
      pending.coins === base.coins &&
      pending.points === base.points &&
      pending.materials === base.materials &&
      pending.branch === base.branch &&
      same(pending.missions, base.missions) &&
      same(buddyLedger(pending.buddies), buddyLedger(base.buddies))
      ? null
      : bad;
  }

  // 出撃前の保存で出撃できない作戦・難易度の戦果は、生まれない。
  // 前の戦果を受け取る途中の保存からも出撃できないため、戦果を外さずに確かめる。
  if (!canSortie(base, r.stage, r.difficulty))
    return "この戦果の作戦は、出撃前の保存ではまだ出撃できません。";
  const key = missionKey(r.stage, r.difficulty);
  const old = base.missions[key] ?? [false, false, false];
  const first = r.win && !old[0];
  const firstIds =
    first && r.stage === 21
      ? [0, 1, 2].map((i) => `${r.run}-first-${i}`)
      : [];
  const bonus = first && r.stage !== 21;
  const coins = victoryCoins(r.stage, r.difficulty);
  // 相棒の導入前に作られた控えには、前後どちらの保存にも相棒の記録が無い。
  const beforeBuddies =
    !base.buddies && !pending.buddies && r.buddyId === undefined;
  return r.first === first &&
    (r.win ? r.missions[0] : !r.missions.some(Boolean)) &&
    // 今の敗北は0。前版の敗北は、撃破数から決まる額と一致する時だけ認める。
    (r.win
      ? r.coins === coins
      : r.coins === 0 || r.coins === oldDefeatCoins(r)) &&
    r.firstCoins === (firstIds.length ? 500 : 0) &&
    pending.coins - base.coins === r.coins + r.firstCoins &&
    pending.powder - base.powder ===
      (r.win ? 2 + campaignNumber(r.stage) + (r.powderCollected ?? 0) : 0) &&
    pending.points ===
      (bonus ? Math.min(120, base.points + 3) : base.points) &&
    pending.materials - base.materials ===
      (bonus && r.stage <= 4 && r.difficulty === "normal" ? 1 : 0) &&
    (pending.branch === base.branch || (r.win && r.stage === 3)) &&
    same(
      pending.missions,
      r.win
        ? { ...base.missions, [key]: old.map((v, i) => v || r.missions[i]) }
        : base.missions,
    ) &&
    (r.win || !ids.length) &&
    same(added, [...ids].sort()) &&
    same(
      ids.filter((id) => firstWeapon(r.run, id)).sort(),
      firstIds,
    ) &&
    (beforeBuddies ||
      same(
        buddyLedger(pending.buddies),
        buddyLedger(
          settleBuddyRun(base.buddies ?? freshBuddyProgress(), {
            run: r.run,
            stage: r.stage,
            win: r.win,
            buddyId: r.buddyId ?? null,
            repeatUnits: 1,
          }),
        ),
      ))
    ? null
    : bad;
}

/** 控えだけを見て判る不正。正しければ null。 */
export function journalProblem(base: ProgressSave, pending: ProgressSave) {
  const unreadable = "未保存の戦果の控えを読めません。";
  try {
    validateProgress(base);
    validateProgress(pending);
  } catch {
    return unreadable;
  }
  const r = pending.result;
  if (base.mode !== "normal" || pending.mode !== "normal" || !r)
    return "回復できる通常プレイの戦果がありません。";
  if (
    typeof r.run !== "string" ||
    !r.run ||
    typeof r.win !== "boolean" ||
    !count(r.kills) ||
    !Number.isFinite(r.time) ||
    !Array.isArray(r.missions) ||
    r.missions.length !== 3 ||
    r.missions.some((v) => typeof v !== "boolean") ||
    !r.weapons.every(validNewWeapon) ||
    new Set(r.weapons.map((w) => w.id)).size !== r.weapons.length
  )
    return unreadable;
  if (!knownOperation(r)) return "戦果の作戦と難易度を確認できません。";
  if (!descends(base, pending))
    return "未保存の戦果と、出撃前の記録がつながりません。";
  // 相棒の記録が一部だけ欠けた控えを受け取ると、後から正しい控えを反映できなくなる。
  if (
    pending.buddies &&
    (!pending.buddies.runs.includes(r.run) ||
      (r.buddyId && !pending.buddies.owned[r.buddyId]))
  )
    return "戦果に同行した相棒の記録が一致しません。";
  if (
    r.win &&
    r.buddyId === undefined &&
    (base.buddies?.selected || pending.buddies?.selected)
  )
    return "戦果に同行した相棒を確認できません。";
  try {
    return proofProblem(base, pending);
  } catch {
    // 正規の受取りを当て直せない控えは、一致しない控えと同じに扱う。
    return "戦果の内容を、出撃前の保存から確かめられません。";
  }
}

/** 控えが、今の保存と同じ進行のものか。同じだと言えなければ理由を返す。 */
function lineageProblem(
  base: ProgressSave,
  latest: ProgressSave,
  r: Receipt,
  { issued, epoch, checkpoint }: RecoveryHistory,
): RecoveryVerdict | null {
  const other =
    "今の保存は、この戦果とは別の進行です。別の進行へは反映しません。";
  if (issued === undefined) {
    if (!descends(base, latest)) return reject(other);
    // 初期状態は作り直しても同じになる。旧形式の初戦は同じ出撃の受領か、
    // 今の進行と一致する中断保存で結び付く場合に限る。後付けの印は使わない。
    if (base.receipts.length || latest.receipts.includes(r.run)) return null;
    const w = checkpoint?.world;
    if (
      w?.run === r.run &&
      w.solo?.stage === r.stage &&
      w.solo.difficulty === r.difficulty
    )
      return null;
    return hold(
      "旧形式の初戦です。同じ出撃の中断保存も受領記録も確認できません。",
    );
  }
  if (issued?.key !== newSaveKey("normal")) return reject(other);
  const known = typeof issued.epoch === "string" && issued.epoch !== "";
  if (known && epoch !== null && issued.epoch !== epoch) return reject(other);
  if (!descends(base, latest)) return reject(other);
  // 今の形式で印を確かめられなかった控えは、前版の控えとして扱わない。
  if (!known)
    return hold("この戦果を発行した時の、保存の履歴を確認できません。");
  return epoch === null
    ? hold("今の保存が、この戦果の続きかを確認できません。")
    : null;
}

/** 演出の予約まで含めた保存が、通常の保存と同じ検査を通る時だけ適用にする。 */
function finished(latest: ProgressSave, next: ProgressSave): RecoveryVerdict {
  next = queueOrihaCelebration(latest, next);
  validateProgress(next);
  return descends(latest, next)
    ? { kind: "apply", next }
    : hold("戦果を反映すると今の記録が失われるため、停止しました。");
}

function bankLate(next: ProgressSave, run: string, items: NewWeapon[]) {
  bank(
    next,
    items.map((w) => ({ ...structuredClone(w), acquired: next.serial++ })),
  );
  for (const w of items) next.receipts.push(weaponMark(run, w.id));
}

/** まだ受け取っていない戦果。通常の受取りと同じ額を、全部まとめて付ける。 */
function applyFresh(
  pending: ProgressSave,
  latest: ProgressSave,
  r: Receipt,
  collected: number,
  branch: boolean,
  now: number,
): RecoveryVerdict {
  if (r.buddyId && !latest.buddies?.owned[r.buddyId])
    return hold("同行した相棒が今の保存にいないため、反映を停止しました。");
  let next = structuredClone(latest);
  const key = missionKey(r.stage, r.difficulty);
  const old = next.missions[key] ?? [false, false, false];
  const first = r.win && !old[0];
  const items = r.weapons.filter(
    (w) => first || !firstWeapon(r.run, w.id),
  );
  // 敗北の17コインを持つ旧い控えだけは、その額を守る。今の敗北は0。
  const coins = r.win ? victoryCoins(r.stage, r.difficulty) : r.coins;
  const firstCoins = first && r.stage === 21 ? 500 : 0;
  // 付与額と記録額は、必ず同じ回収数から出す。
  const powder = r.win ? 2 + campaignNumber(r.stage) + collected : 0;

  next.receipts.push(r.run);
  next.coins += coins + firstCoins;
  next.powder += powder;
  if (r.win) {
    bankLate(next, r.run, items);
    next.weeklyPending = [
      ...new Set([...(next.weeklyPending ?? []), r.run]),
    ].slice(-128);
    next.missions[key] = old.map((v, i) => v || r.missions[i]);
    if (first && r.stage !== 21) {
      next.points = Math.min(120, next.points + 3);
      if (r.stage <= 4 && r.difficulty === "normal") next.materials++;
    }
    recordCollectedPowder(next, r.run, collected);
  }
  if (branch) next.branch = true;
  const history = weaponReceiptSnapshot(next);
  next.weaponReceipts = {
    ids: history.ids,
    runs: [...new Set([...history.runs, r.run])],
  };
  // 受取りの途中だった別の戦果は残す。
  if (next.result?.choice !== "pending") {
    if (next.result?.win) keepCollectedPowder(next, next.result.run);
    next.result = {
      ...structuredClone(r),
      weapons: structuredClone(items),
      first,
      coins,
      firstCoins,
      powder,
      powderCollected: collected,
      choice: "normal",
      collectionDone: true,
      bonus: [],
    };
  }
  next.buddies = settleBuddyRun(next.buddies ?? freshBuddyProgress(), {
    run: r.run,
    stage: r.stage,
    win: r.win,
    buddyId: r.buddyId ?? null,
    repeatUnits: 1,
  });
  if (r.win) next = recordSortieSet(grantGearWin(next, r.run), "win", now);
  return finished(latest, next);
}

/**
 * 旧版の復旧は、受領だけを済ませて相棒の分を入れなかった。この控えから作った旧版の印が
 * そのまま残り、相棒の記録が全部、出撃前と同じ時だけ「抜けている」と言い切れる。
 * 募集券や欠片だけが入っている保存もあるため、項目を選んで比べない。
 */
function buddyLeftByOldRecovery(
  base: ProgressSave,
  pending: ProgressSave,
  latest: ProgressSave,
  r: Receipt,
) {
  const before = base.result?.run === r.run ? base.result.weapons : [];
  const added = r.weapons
    .map((w) => w.id)
    .filter((id) => !before.some((w) => w.id === id))
    .sort();
  const mark = `recovery:${JSON.stringify([r.run, added, r.choice, r.collectionDone])}`;
  return (
    latest.receipts.includes(mark) &&
    !base.receipts.includes(r.run) &&
    !base.buddies?.runs.includes(r.run) &&
    !!pending.buddies?.runs.includes(r.run) &&
    same(buddyLedger(base.buddies), buddyLedger(latest.buddies))
  );
}

/**
 * 受領が無い保存に、この戦闘の痕跡が1つでも残っているか。印の形式は版ごとに違うため、
 * 知っている形式を数えず、この戦闘を指す記録なら全部「痕跡あり」とする。
 */
function traces(latest: ProgressSave, r: Receipt) {
  const quoted = JSON.stringify(r.run);
  const claimed = weaponReceiptSnapshot(latest);
  return (
    latest.receipts.some(
      (id) =>
        id !== r.run &&
        // recovery-powder:N:run、gear-win:N:run。
        (id.endsWith(`:${r.run}`) ||
          // 旧版の復旧印の両形式と、recovery-weapon。
          (id.startsWith("recovery") && id.includes(quoted))),
    ) ||
    !!latest.buddies?.runs.includes(r.run) ||
    !!latest.weeklyPending?.includes(r.run) ||
    // 同期の済んだ週間実績。サーバーから戻った分は、ここにだけ残る。
    !!latest.weekly?.campaign.includes(r.run) ||
    claimed.runs.includes(r.run) ||
    claimed.ids.some((id) => id.startsWith(`${r.run}-`)) ||
    r.weapons.some((w) => claimed.ids.includes(w.id))
  );
}

/**
 * 表示中の戦果が、差を足す根拠になるか。欠けた戦果を根拠にすると、受け取って解体した武器や
 * 使った武装片をもう一度足してしまう。発行と追加回収が必ず保つ関係だけで確かめる。
 */
function intactShown(
  live: Receipt,
  prior: Receipt | undefined,
  r: Receipt,
  late: number,
) {
  const ids = new Set(live.weapons.map((w) => w.id));
  return (
    // K1 保証分の数は、同じ戦果なら受取りの進み具合に依らず同じ。
    guaranteed(live) === guaranteed(r) &&
    // K2 控えを作った画面が見ていた戦果より、減っていない。
    (!prior ||
      (prior.weapons.every((w) => ids.has(w.id)) &&
        live.collected >= prior.collected &&
        (live.powderCollected ?? 0) >= (prior.powderCollected ?? 0))) &&
    // K3 足した後も、1出撃の回収の上限に収まる。
    live.collected + late <= COLLECT_LIMIT &&
    fieldWeapons(live) + late <= COLLECT_LIMIT &&
    // K4 回収数と合計は必ず一緒に書かれる。片方だけなら、その数は信用しない。
    (live.powderCollected === undefined || live.powder !== undefined)
  );
}

/**
 * 受取り済みの戦果。遅れて届いた差を足すのは、今の保存にその戦果が表示中の時だけ。
 * 次の戦果に替わった後は足すだけの台帳しか残らず、記録に無いことを未受領とは読めない。
 */
function applyLate(
  base: ProgressSave,
  pending: ProgressSave,
  latest: ProgressSave,
  r: Receipt,
  collected: number,
  branch: boolean,
): RecoveryVerdict {
  const live = latest.result?.run === r.run ? latest.result : undefined;
  // 控え自身が受取り済みと示している分。今の保存の記録が欠けていても、戻さない。
  const prior = base.receipts.includes(r.run) ? base.result : undefined;

  // 敗北と、相棒の導入前どうしの記録には、付け忘れるものが無い。
  const buddyDone =
    !r.win ||
    !!latest.buddies?.runs.includes(r.run) ||
    (!latest.buddies && !pending.buddies);
  if (
    !buddyDone &&
    !(live && buddyLeftByOldRecovery(base, pending, latest, r))
  )
    return hold("相棒の経験値を受け取り済みか確認できないため、停止しました。");

  const got = new Set([
    ...weaponReceiptSnapshot(latest).ids,
    ...(prior?.weapons.map((w) => w.id) ?? []),
  ]);
  const late = r.win
    ? r.weapons.filter(
        (w) =>
          !got.has(w.id) &&
          !latest.receipts.includes(weaponMark(r.run, w.id)) &&
          // 別の画面で初回クリアが済んでいた戦果には、初回報酬は付かない。
          !(live && !live.first && firstWeapon(r.run, w.id)),
      )
    : [];
  // 表示中の戦果を除いた、台帳だけで判る累計。
  const known = Math.max(
    creditedPowder({ ...latest, result: undefined }, r.run) ?? 0,
    prior?.powderCollected ?? 0,
  );
  const shown = live?.powderCollected;
  if (!live) {
    if (late.length || collected > known)
      return hold(
        "この戦果の表示が残っておらず、古い受領履歴だけでは追加の回収分を受け取り済みか確認できません。",
      );
    // K5 分岐が開いていない理由も、表示が残っていなければ判らない。
    if (branch)
      return hold(
        "この戦果の表示が残っておらず、分岐の記録を反映してよいか確認できません。",
      );
  } else {
    const facts = (x: Receipt) => [
      x.stage,
      x.difficulty,
      x.win,
      x.kills,
      x.buddyId ?? null,
    ];
    if (!same(facts(live), facts(r)))
      return hold("受取り済みの戦果と、控えの戦果の内容が一致しません。");
    if (late.some((w) => firstWeapon(r.run, w.id)))
      return hold("初回報酬の武器を受け取り済みか確認できません。");
    if (shown === undefined ? collected > known : known > shown)
      return hold("武装片の記録が食い違うため、停止しました。");
  }
  const extraPowder =
    shown === undefined ? 0 : Math.max(0, collected - shown);

  if (buddyDone && !late.length && !extraPowder && !branch)
    return { kind: "done" };
  if (live && !intactShown(live, prior, r, late.length))
    return hold(
      "表示中の戦果の一部が欠けているため、受け取り済みの分を確認できません。",
    );

  const next = structuredClone(latest);
  bankLate(next, r.run, late);
  next.powder += extraPowder;
  if (extraPowder) recordCollectedPowder(next, r.run, collected);
  if (branch) next.branch = true;
  if (!buddyDone)
    next.buddies = settleBuddyRun(next.buddies ?? freshBuddyProgress(), {
      run: r.run,
      stage: r.stage,
      win: r.win,
      buddyId: r.buddyId ?? null,
      repeatUnits: 1,
    });
  if (live)
    next.result = {
      ...structuredClone(live),
      weapons: structuredClone([...live.weapons, ...late]),
      collected: live.collected + late.length,
      ...(extraPowder
        ? {
            powderCollected: collected,
            powder: 2 + campaignNumber(live.stage) + collected,
          }
        : {}),
      choice: "normal",
      collectionDone: true,
      bonus: [],
    };
  return finished(latest, next);
}

/** 控えと最新の保存だけから結論を出す。何も書き換えない。 */
export function judgeRecovery(
  base: ProgressSave,
  pending: ProgressSave,
  latest: ProgressSave,
  history: RecoveryHistory,
  now = Date.now(),
): RecoveryVerdict {
  try {
    const problem = journalProblem(base, pending);
    if (problem) return reject(problem);
    const r = pending.result!;
    const lineage = lineageProblem(base, latest, r, history);
    if (lineage) return lineage;

    const collected = r.win ? (r.powderCollected ?? 0) : 0;
    const branch =
      r.win &&
      r.stage === 3 &&
      pending.branch &&
      !base.branch &&
      !latest.branch;
    if (latest.receipts.includes(r.run)) {
      const late = applyLate(base, pending, latest, r, collected, branch);
      // 受領済みだけなら保存しない。次戦の開始後は前戦がまだ表示中でも足さない。
      if (late.kind !== "apply") return late;
      // 防衛の入場保存から開始の印を残すまでの間も、控えより後の防衛を見落とさない。
      if (
        history.startedAfter === r.run ||
        (history.checkpoint &&
          history.checkpoint.world.training !== true &&
          history.checkpoint.world.run !== r.run) ||
        (latest.dailyDefense &&
          latest.dailyDefense.run !== base.dailyDefense?.run)
      )
        return hold(
          "次の作戦が始まっているため、前の戦果の追加分を保留しました。",
        );
      if (history.checkpointUnreadable)
        return hold(
          "中断保存から次の作戦の有無を確認できず、追加分を保留しました。",
        );
      return late;
    }

    if (traces(latest, r))
      return hold(
        "この戦果の受領記録が一部だけ残っているため、二重に受け取らないよう停止しました。",
      );
    return applyFresh(pending, latest, r, collected, branch, now);
  } catch {
    return hold("戦果と今の保存を照合できないため、反映を停止しました。");
  }
}

/**
 * 判定が「適用」なら1回で保存し、「済」ならそのまま返す。
 * 適用できない控えは RecoveryHeldError。保存が割り込めば SaveConflictError。
 */
export function recoverUnsavedResult(
  base: ProgressSave,
  pending: ProgressSave,
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
  issued?: RecoveryIssue,
): ProgressSave {
  const latest = loadProgress("normal", storage);
  if (!latest)
    throw new RecoveryHeldError(
      "hold",
      "最新の保存が見つかりません。未保存戦果を保持しています。",
    );
  let raw: string | null;
  let previousRun: string | null;
  try {
    raw = storage.getItem(BATTLE_CHECKPOINT_KEY);
    previousRun = startedAfter(storage);
  } catch {
    // 一時的な読取り失敗なら、有効な別戦の中断があるかもしれない。
    throw new RecoveryHeldError(
      "hold",
      "端末の作戦記録を読めず、戦果を保留しました。",
    );
  }
  let checkpoint: BattleCheckpoint | null = null;
  let checkpointUnreadable = false;
  try {
    checkpoint = decodeBattleCheckpoint(latest, raw);
  } catch {
    // 中断の原文は残す。履歴と台帳だけで確定できる未受領の戦果は復旧できる。
    checkpointUnreadable = true;
  }
  const verdict = judgeRecovery(base, pending, latest, {
    issued,
    epoch: currentSaveEpoch(storage, newSaveKey("normal")),
    checkpoint,
    checkpointUnreadable,
    startedAfter: previousRun,
  });
  if (verdict.kind === "done") return latest;
  if (verdict.kind !== "apply")
    throw new RecoveryHeldError(verdict.kind, verdict.reason);
  // 通常保存を書き換えると別の中断が失効する。未受領の本体も訓練中の追加分も再試行に回す。
  if (checkpoint && checkpoint.world.run !== pending.result!.run)
    throw new Error(
      "中断した作戦を終えてから、同じタブで読み込み直すと復元を再試行します。",
    );
  persistProgress(verdict.next, storage);
  return verdict.next;
}
