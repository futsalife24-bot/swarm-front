// 実行: node --test scripts/perf-baseline-stats.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assetProblems,
  comparability,
  compareSummaries,
  conditionsKey,
  exclusionReasons,
  findPrevious,
  median,
  percentile,
  refreshHz,
  summarizeTrial,
  summarizeTrials,
} from "./perf-baseline-stats.mjs";

const conditions = {
  scenario: "dense",
  scenarioVersion: 1,
  viewport: [844, 390],
  seed: 4520,
  enemies: 97,
  effectsPerFrame: 12,
  warmup: 180,
  samples: 600,
  trials: 3,
  gpu: "native",
  quality: 1,
  rendererFrameRate: 60,
};
const key = conditionsKey(conditions);
const GPU = "ANGLE (Intel, Iris Xe, D3D11)";
const current = {
  conditionsKey: key,
  machineId: "a",
  gpuRenderer: GPU,
  refreshHz: 60,
  browser: "158.0.8127.108",
};
const row = (extra = {}) => ({
  official: true,
  dirty: false,
  conditionsKey: key,
  machineId: "a",
  gpuRenderer: GPU,
  refreshHz: 59.9,
  browser: "158.0.8127.108",
  summary: { rafFpsAvg: 1 },
  ...extra,
});
const lines = (...rows) => rows.map((r) => JSON.stringify(r));

test("percentile は最近傍順位法（anomalyTestP95 と同じ）", () => {
  const xs = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentile(xs, 0.95), 95);
  assert.equal(percentile(xs, 0.99), 99);
  assert.equal(percentile(xs, 0.5), 50);
  assert.equal(percentile([7], 0.95), 7);
  assert.equal(percentile([], 0.95), null);
  assert.equal(percentile([3, NaN, 1], 1), 3);
});

test("median は偶数個なら中央2値の平均", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([10, 20]), 15);
  assert.equal(median([5]), 5);
  assert.equal(median([NaN, 1, 3]), 2);
  assert.equal(median([]), null);
});

test("summarizeTrial は rAF の平均・下位・長い停止と処理時間を出す", () => {
  const intervals = [...Array(98).fill(16), 50, 100];
  const s = summarizeTrial(intervals, Array(100).fill(4));
  assert.equal(s.frames, 100);
  assert.equal(
    s.rafFpsAvg,
    Number(((100 * 1000) / (98 * 16 + 150)).toFixed(1)),
  );
  assert.equal(s.rafIntervalMs.p95, 16);
  assert.equal(s.rafIntervalMs.p99, 50);
  assert.equal(s.rafFpsLow1, 20);
  assert.equal(s.rafIntervalMs.max, 100);
  assert.equal(s.stalls50, 1);
  assert.equal(s.frameWorkMs.p95, 4);
});

test("summarizeTrials は試行間の中央値（偶数回は中央2値の平均）", () => {
  const t = (fps, calls) => ({
    rafFpsAvg: fps,
    drawCalls: calls,
    rafIntervalMs: { p95: fps / 2 },
  });
  const odd = summarizeTrials([t(50, 10), t(60, 30), t(40, 20)]);
  assert.equal(odd.rafFpsAvg, 50);
  assert.equal(odd.drawCalls, 20);
  assert.equal(odd["rafIntervalMs.p95"], 25);
  assert.equal(odd.heapBytes, null);
  const even = summarizeTrials([t(50, 10), t(60, 30), t(40, 20), t(70, 40)]);
  assert.equal(even.rafFpsAvg, 55);
  assert.equal(even.drawCalls, 25);
});

test("conditionsKey は場面の版・シード・敵数・演出数・試行数で変わる", () => {
  assert.equal(
    key,
    "dense@v1|844x390|seed4520|e97|fx12|w180|s600|t3|gpu-native|q1|rfr60",
  );
  for (const change of [
    { scenarioVersion: 2 },
    { seed: 1 },
    { enemies: 96 },
    { effectsPerFrame: 0 },
    { trials: 5 },
    { warmup: 0 },
    { samples: 300 },
    { viewport: [1280, 720] },
    { quality: 0.8 },
    { rendererFrameRate: 30 },
  ])
    assert.notEqual(conditionsKey({ ...conditions, ...change }), key);
});

test("refreshHz は rAF の間隔の中央値から出す", () => {
  assert.equal(refreshHz(Array(90).fill(16.667)), 60);
  assert.equal(refreshHz([8.3, 8.4, 8.3, 8.3, 50]), 120.5);
  assert.equal(refreshHz([]), null);
});

test("同じ条件・マシン・実GPU・更新頻度の正式な記録だけを前回値にする", () => {
  assert.deepEqual(comparability(row(), current), { ok: true, notes: [] });
  const reason = (extra, now = current) =>
    comparability(row(extra), now).reason;
  assert.equal(reason({ conditionsKey: "other" }), "計測条件が違う");
  assert.equal(reason({ machineId: "b" }), "マシンが違う");
  assert.equal(reason({ official: false }), "正式な記録ではない");
  // 旧形式（official の欄が無い）も正式とはみなさない。
  assert.equal(reason({ official: undefined }), "正式な記録ではない");
  assert.equal(reason({ dirty: true }), "未コミットの版の記録");
  assert.equal(reason({ gpuRenderer: null }), "実GPUの情報がない");
  assert.equal(
    reason({}, { ...current, gpuRenderer: null }),
    "実GPUの情報がない",
  );
  assert.equal(reason({ gpuRenderer: "ANGLE (NVIDIA)" }), "実GPUが違う");
  assert.equal(reason({ refreshHz: undefined }), "表示の更新頻度の情報がない");
  assert.equal(
    reason({}, { ...current, refreshHz: null }),
    "表示の更新頻度の情報がない",
  );
  assert.equal(reason({ refreshHz: 120 }), "表示の更新頻度が違う");
  assert.equal(comparability(row({ refreshHz: 61.9 }), current).ok, true);
});

test("Chrome の版が違う記録は比較するが、注意を付ける", () => {
  const minor = comparability(row({ browser: "158.0.8127.50" }), current);
  assert.equal(minor.ok, true);
  assert.equal(minor.notes.length, 1);
  assert.match(minor.notes[0], /158\.0\.8127\.50 → 158\.0\.8127\.108/);
  const majorChange = comparability(row({ browser: "157.0.1.2" }), current);
  assert.equal(majorChange.ok, true);
  assert.equal(majorChange.notes.length, 2);
  assert.match(majorChange.notes[1], /参考値/);
});

test("findPrevious は使える直前の行を返し、使わなかった理由を数える", () => {
  const history = [
    ...lines(row({ summary: { rafFpsAvg: 1 } })),
    "壊れた行",
    ...lines(
      row({ machineId: "b", summary: { rafFpsAvg: 2 } }),
      row({ conditionsKey: "other", summary: { rafFpsAvg: 3 } }),
      row({ dirty: true, summary: { rafFpsAvg: 4 } }),
      row({ gpuRenderer: "ANGLE (NVIDIA)", summary: { rafFpsAvg: 5 } }),
      row({ gpuRenderer: undefined, summary: { rafFpsAvg: 6 } }),
      row({ refreshHz: 144, summary: { rafFpsAvg: 7 } }),
    ),
  ];
  const found = findPrevious(history, current);
  assert.equal(found.row.summary.rafFpsAvg, 1);
  assert.deepEqual(found.skipped, {
    表示の更新頻度が違う: 1,
    実GPUの情報がない: 1,
    実GPUが違う: 1,
    未コミットの版の記録: 1,
  });
  const none = findPrevious(history, { ...current, machineId: "c" });
  assert.equal(none.row, null);
  assert.deepEqual(none.skipped, {});
  // 旧形式（/1）の行は条件キーが違うので前回値にならない。
  const legacy = lines({
    conditionsKey: "dense|844x390|w180|s600|gpu-native|q1|fr60",
    machineId: "a",
    dirty: false,
    gpuRenderer: GPU,
    summary: { fpsAvg: 59.4 },
  });
  assert.equal(findPrevious(legacy, current).row, null);
});

test("素材が揃っていない試行は理由が出る", () => {
  const ok = {
    settled: true,
    pendingAtStart: 0,
    pendingMax: 0,
    errors: [],
    fetchedDuringMeasure: [],
    failedRequests: [],
  };
  assert.deepEqual(assetProblems(ok), []);
  assert.deepEqual(assetProblems(undefined), ["素材の状態を記録できなかった"]);
  assert.match(assetProblems({ ...ok, settled: false })[0], /上限までに/);
  assert.match(assetProblems({ ...ok, pendingAtStart: 2 })[0], /開始時.*2件/);
  assert.match(assetProblems({ ...ok, pendingMax: 3 })[0], /計測中.*3件/);
  assert.match(
    assetProblems({ ...ok, fetchedDuringMeasure: ["/a.glb"] })[0],
    /新しい取得が1件/,
  );
  assert.match(assetProblems({ ...ok, errors: ["/a.glb"] })[0], /失敗が1件/);
  assert.match(
    assetProblems({ ...ok, failedRequests: ["/a.glb 404"] })[0],
    /取得に失敗した素材が1件/,
  );
});

test("未コミット・エラー・試行不足・素材不備の回は正式な記録にしない", () => {
  const assets = {
    settled: true,
    pendingAtStart: 0,
    pendingMax: 0,
    errors: [],
    fetchedDuringMeasure: [],
    failedRequests: [],
  };
  const base = {
    dirty: false,
    errors: [],
    trials: [{ assets }, { assets }, { assets }],
    expectedTrials: 3,
  };
  assert.deepEqual(exclusionReasons(base), []);
  assert.match(exclusionReasons({ ...base, dirty: true })[0], /未コミット/);
  assert.match(
    exclusionReasons({ ...base, errors: ["x"] })[0],
    /実行エラーが1件/,
  );
  assert.match(
    exclusionReasons({ ...base, trials: [{ assets }] })[0],
    /そろっていない/,
  );
  const broken = { ...assets, failedRequests: ["/a.glb 404"] };
  assert.deepEqual(
    exclusionReasons({
      ...base,
      trials: [{ assets }, { assets: broken }],
    }).slice(1),
    ["試行2: 取得に失敗した素材が1件"],
  );
});

test("compareSummaries は差を出し、片方に無い指標は null", () => {
  const d = compareSummaries(
    { rafFpsAvg: 50, drawCalls: 10 },
    { rafFpsAvg: 55.5, drawCalls: 8 },
  );
  assert.equal(d.rafFpsAvg, 5.5);
  assert.equal(d.drawCalls, -2);
  assert.equal(d.triangles, null);
  assert.equal(compareSummaries(null, {}), null);
});
