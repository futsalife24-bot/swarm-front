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

export function median(values) {
  return percentile(values, 0.5);
}

const round = (x, digits = 2) =>
  x === null || !Number.isFinite(x) ? null : Number(x.toFixed(digits));

/** 1試行のフレーム間隔(ms)とCPU処理時間(ms)から指標を作る。 */
export function summarizeTrial(frames, cpu) {
  const total = frames.reduce((sum, x) => sum + x, 0);
  const p95 = percentile(frames, 0.95);
  const p99 = percentile(frames, 0.99);
  return {
    frames: frames.length,
    fpsAvg: round(total > 0 ? (frames.length * 1000) / total : null, 1),
    // 下位fpsは遅い側のフレーム時間の逆数。
    fpsLow5: round(p95 ? 1000 / p95 : null, 1),
    fpsLow1: round(p99 ? 1000 / p99 : null, 1),
    frameMs: {
      p50: round(percentile(frames, 0.5)),
      p95: round(p95),
      p99: round(p99),
      max: round(frames.length ? Math.max(...frames) : null),
    },
    stalls50: frames.filter((x) => x > 50).length,
    cpuMs: {
      p50: round(percentile(cpu, 0.5)),
      p95: round(percentile(cpu, 0.95)),
    },
  };
}

const SUMMARY_KEYS = [
  "fpsAvg",
  "fpsLow5",
  "fpsLow1",
  "frameMs.p50",
  "frameMs.p95",
  "frameMs.p99",
  "frameMs.max",
  "stalls50",
  "cpuMs.p50",
  "cpuMs.p95",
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

/** 同じ条件の記録同士だけを比較するためのキー。 */
export function conditionsKey(c) {
  return [
    c.scenario,
    `${c.viewport[0]}x${c.viewport[1]}`,
    `w${c.warmup}`,
    `s${c.samples}`,
    `gpu-${c.gpu}`,
    `q${c.quality}`,
    `fr${c.frameRate}`,
  ].join("|");
}

/** history.jsonl の行から、同じ条件・同じマシンの直前の記録を返す。 */
export function findPrevious(historyLines, key, machineId) {
  for (let i = historyLines.length - 1; i >= 0; i--) {
    let row;
    try {
      row = JSON.parse(historyLines[i]);
    } catch {
      continue;
    }
    if (row?.conditionsKey === key && row?.machineId === machineId) return row;
  }
  return null;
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
