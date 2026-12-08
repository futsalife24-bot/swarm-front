// 定点計測（scripts/perf-baseline.mjs）の集計。ブラウザ・ゲーム本体には依存しない純関数だけを置く。

/** 最近傍順位法。anomalyTestP95（src/shared/game.ts）と同じ定義。 */
export function percentile(values, p) {
  const xs = values.filter((x) => Number.isFinite(x));
  if (!xs.length) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[
    Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))
  ];
}

/** 中央値。個数が偶数なら中央2値の平均。 */
export function median(values) {
  const xs = values.filter((x) => Number.isFinite(x));
  if (!xs.length) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const round = (x, digits = 2) =>
  x === null || !Number.isFinite(x) ? null : Number(x.toFixed(digits));

/**
 * 1試行の指標。intervals は rAF の呼び出し間隔(ms)、work は1フレームぶんの処理時間(ms)。
 * rafFps は rAF の回数から出した値で、表示の更新頻度に縛られる（本番の描画上限の検証ではない）。
 */
export function summarizeTrial(intervals, work) {
  const total = intervals.reduce((sum, x) => sum + x, 0);
  const p95 = percentile(intervals, 0.95);
  const p99 = percentile(intervals, 0.99);
  return {
    frames: intervals.length,
    rafFpsAvg: round(total > 0 ? (intervals.length * 1000) / total : null, 1),
    // 下位の値は、遅い側の rAF 間隔の逆数。
    rafFpsLow5: round(p95 ? 1000 / p95 : null, 1),
    rafFpsLow1: round(p99 ? 1000 / p99 : null, 1),
    rafIntervalMs: {
      p50: round(percentile(intervals, 0.5)),
      p95: round(p95),
      p99: round(p99),
      max: round(intervals.length ? Math.max(...intervals) : null),
    },
    stalls50: intervals.filter((x) => x > 50).length,
    frameWorkMs: {
      p50: round(percentile(work, 0.5)),
      p95: round(percentile(work, 0.95)),
    },
  };
}

export const SUMMARY_KEYS = [
  "rafFpsAvg",
  "rafFpsLow5",
  "rafFpsLow1",
  "rafIntervalMs.p50",
  "rafIntervalMs.p95",
  "rafIntervalMs.p99",
  "rafIntervalMs.max",
  "stalls50",
  "frameWorkMs.p50",
  "frameWorkMs.p95",
  "drawCalls",
  "triangles",
  "geometries",
  "textures",
  "heapBytes",
];
const get = (o, key) => key.split(".").reduce((v, k) => v?.[k], o);

/** 試行ごとの値の中央値を代表値にする。 */
export function summarizeTrials(trials) {
  const out = {};
  for (const key of SUMMARY_KEYS) {
    const values = trials
      .map((t) => get(t, key))
      .filter((x) => Number.isFinite(x));
    out[key] = values.length ? round(median(values)) : null;
  }
  return out;
}

/**
 * 同じ条件の記録同士だけを比較するためのキー。場面の版・シード・敵数・演出数・試行数を含む。
 * どれかを変えた記録は、別の条件として前回比較の対象にならない。
 */
export function conditionsKey(c) {
  return [
    `${c.scenario}@v${c.scenarioVersion}`,
    `${c.viewport[0]}x${c.viewport[1]}`,
    `seed${c.seed}`,
    `e${c.enemies}`,
    `fx${c.effectsPerFrame}`,
    `w${c.warmup}`,
    `s${c.samples}`,
    `t${c.trials}`,
    `gpu-${c.gpu}`,
    `q${c.quality}`,
    `rfr${c.rendererFrameRate}`,
  ].join("|");
}

/** 表示の更新頻度(Hz)がこの差以内なら同じ表示条件とみなす。 */
export const REFRESH_TOLERANCE_HZ = 2;

/** rAF の間隔(ms)の並びから表示の更新頻度(Hz)を見積もる。 */
export function refreshHz(idleIntervals) {
  const m = median(idleIntervals.filter((x) => x > 0));
  return m ? round(1000 / m, 1) : null;
}

const major = (version) => /^(\d+)/.exec(String(version ?? ""))?.[1] ?? null;

/**
 * 履歴の1行を今回の前回値として使えるか。使えない場合は理由を返す。
 * 情報が欠けている行（実GPUや更新頻度が無い）は、同じ条件とみなさない。
 */
export function comparability(row, current) {
  if (row?.conditionsKey !== current.conditionsKey)
    return { ok: false, reason: "計測条件が違う" };
  if (row.machineId !== current.machineId)
    return { ok: false, reason: "マシンが違う" };
  if (row.official !== true) return { ok: false, reason: "正式な記録ではない" };
  if (row.dirty) return { ok: false, reason: "未コミットの版の記録" };
  if (!row.gpuRenderer || !current.gpuRenderer)
    return { ok: false, reason: "実GPUの情報がない" };
  if (row.gpuRenderer !== current.gpuRenderer)
    return { ok: false, reason: "実GPUが違う" };
  if (!Number.isFinite(row.refreshHz) || !Number.isFinite(current.refreshHz))
    return { ok: false, reason: "表示の更新頻度の情報がない" };
  if (Math.abs(row.refreshHz - current.refreshHz) > REFRESH_TOLERANCE_HZ)
    return { ok: false, reason: "表示の更新頻度が違う" };
  const notes = [];
  if (row.browser !== current.browser) {
    notes.push(
      `Chrome の版が前回と違う（${row.browser ?? "不明"} → ${current.browser ?? "不明"}）`,
    );
    if (major(row.browser) !== major(current.browser))
      notes.push("Chrome のメジャー版が違うため、差は参考値として扱う");
  }
  return { ok: true, notes };
}

/**
 * history.jsonl の行から、今回と比較できる直前の記録を返す。
 * skipped は、今回より前にあって使わなかった行の理由ごとの件数（条件違い・マシン違いは数えない）。
 */
export function findPrevious(historyLines, current) {
  const skipped = {};
  for (let i = historyLines.length - 1; i >= 0; i--) {
    let row;
    try {
      row = JSON.parse(historyLines[i]);
    } catch {
      continue;
    }
    const result = comparability(row, current);
    if (result.ok) return { row, notes: result.notes, skipped };
    if (result.reason !== "計測条件が違う" && result.reason !== "マシンが違う")
      skipped[result.reason] = (skipped[result.reason] ?? 0) + 1;
  }
  return { row: null, notes: [], skipped };
}

/**
 * 1試行の素材の状態から、正式な記録に使えない理由を返す（空なら使える）。
 * 計測開始時点で読み込みが終わっていない、読み込みに失敗した、計測中に読み込みが走った、のどれも不可。
 */
export function assetProblems(assets) {
  if (!assets) return ["素材の状態を記録できなかった"];
  const problems = [];
  if (assets.settled === false)
    problems.push("素材の読み込み待ちが上限までに終わらなかった");
  if (assets.pendingAtStart > 0)
    problems.push(`計測開始時に読み込み中の素材が${assets.pendingAtStart}件`);
  else if (assets.pendingMax > 0)
    problems.push(`計測中に素材の読み込みが発生（最大${assets.pendingMax}件）`);
  if (assets.fetchedDuringMeasure?.length)
    problems.push(
      `計測中に新しい取得が${assets.fetchedDuringMeasure.length}件`,
    );
  if (assets.errors?.length)
    problems.push(`素材の読み込み失敗が${assets.errors.length}件`);
  if (assets.failedRequests?.length)
    problems.push(`取得に失敗した素材が${assets.failedRequests.length}件`);
  return problems;
}

/** 計測対象か計測スクリプトに未コミットの差分がある回の理由。この理由だけの回は参考比較をする。 */
export const DIRTY_REASON =
  "計測対象または計測スクリプトに未コミットの差分がある";

/** 記録を正式な履歴に入れない理由を集める（空なら正式）。 */
export function exclusionReasons({ dirty, errors, trials, expectedTrials }) {
  const reasons = [];
  if (dirty) reasons.push(DIRTY_REASON);
  if (errors?.length) reasons.push(`実行エラーが${errors.length}件`);
  if (trials.length !== expectedTrials)
    reasons.push(
      `試行が${expectedTrials}回そろっていない（${trials.length}回）`,
    );
  trials.forEach((trial, index) => {
    for (const problem of assetProblems(trial.assets))
      reasons.push(`試行${index + 1}: ${problem}`);
  });
  return reasons;
}

export function compareSummaries(previous, current) {
  if (!previous) return null;
  const out = {};
  for (const key of SUMMARY_KEYS) {
    const a = previous[key],
      b = current[key];
    out[key] = Number.isFinite(a) && Number.isFinite(b) ? round(b - a) : null;
  }
  return out;
}
