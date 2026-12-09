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
  FORMAT,
  median,
  percentile,
  refreshHz,
  representativeRefreshHz,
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
  format: FORMAT,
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

test("試行ごとの更新頻度の代表値は中央値（偶数回は中央2値の平均）", () => {
  assert.equal(representativeRefreshHz([60, 62]), 61);
  assert.equal(representativeRefreshHz([59.8, 60.2, 144, 60]), 60.1);
  assert.equal(representativeRefreshHz([60, 59.9, 60.1]), 60);
  assert.equal(representativeRefreshHz([60, null, NaN]), 60);
  assert.equal(representativeRefreshHz([]), null);
  // 2試行が 60・62Hz のとき代表値は 61Hz。前回 59Hz との差は 2Hz で、比較できる。
  // 大きい側の 62Hz を代表値にすると差が 3Hz になり、比較から外れてしまう。
  const now = { ...current, refreshHz: representativeRefreshHz([60, 62]) };
  assert.equal(comparability(row({ refreshHz: 59 }), now).ok, true);
  assert.equal(
    comparability(row({ refreshHz: 59 }), { ...current, refreshHz: 62 }).reason,
    "表示の更新頻度が違う",
  );
});

test("記録の形式が違う行は前回値にしない（形式名だけが違う行も）", () => {
  assert.equal(FORMAT, "swarm-perf-baseline/3");
  for (const format of [
    "swarm-perf-baseline/1",
    "swarm-perf-baseline/2",
    "swarm-perf-baseline/4",
    undefined,
    null,
  ])
    assert.deepEqual(comparability(row({ format }), current), {
      ok: false,
      reason: "記録の形式が違う",
    });
  // ほかの項目がすべて今回と同じでも、形式が違えば選ばれない。古い正常行まで戻って選ぶ。
  const history = lines(
    row({ summary: { rafFpsAvg: 1 } }),
    row({ format: "swarm-perf-baseline/2", summary: { rafFpsAvg: 2 } }),
    row({ format: "swarm-perf-baseline/1", summary: { rafFpsAvg: 3 } }),
  );
  const found = findPrevious(history, current);
  assert.equal(found.row.summary.rafFpsAvg, 1);
  assert.deepEqual(found.skipped, { 記録の形式が違う: 2 });
  assert.equal(
    findPrevious(lines(row({ format: "swarm-perf-baseline/2" })), current).row,
    null,
  );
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
    unfinishedRequests: [],
    modelsAtStart: [],
    modelsAtEnd: [],
  };
  assert.deepEqual(assetProblems(ok), []);
  // 取得はすべて成功（HTTP 200）、読み込み中 0 件、読み込み失敗 0 件でも、必須モデルを組み込めていなければ不可。
  const soldier = {
    asset: "兵士と武器 assets/characters/swarm-soldier.glb",
    reason: "取り付け失敗（代替表示）: Error: Trooper rig bone missing: Root",
    failed: true,
  };
  assert.deepEqual(assetProblems({ ...ok, modelsAtStart: [soldier] }), [
    "計測開始時に必須モデルが組み込まれていない（兵士と武器 assets/characters/swarm-soldier.glb: 取り付け失敗（代替表示）: Error: Trooper rig bone missing: Root）",
  ]);
  assert.match(
    assetProblems({ ...ok, modelsAtEnd: [soldier] })[0],
    /^計測終了時に必須モデルが組み込まれていない/,
  );
  assert.equal(
    assetProblems({ ...ok, modelsAtStart: [soldier], modelsAtEnd: [soldier] })
      .length,
    2,
  );
  // 取り付け失敗で読み込み待ちを打ち切った回は、「上限までに終わらなかった」とは言わない。
  const stopped = assetProblems({
    ...ok,
    settled: false,
    stoppedOnModelFailure: true,
    modelsAtStart: [soldier],
  });
  assert.equal(stopped.length, 1);
  assert.match(stopped[0], /^計測開始時に必須モデルが組み込まれていない/);
  // モデルの状態や未完了の取得を記録できていない試行（旧い記録の形）も不可。
  assert.deepEqual(
    assetProblems({ ...ok, modelsAtStart: undefined, modelsAtEnd: null }),
    [
      "計測開始時の必須モデルの状態を記録できなかった",
      "計測終了時の必須モデルの状態を記録できなかった",
    ],
  );
  assert.deepEqual(assetProblems({ ...ok, unfinishedRequests: undefined }), [
    "終わっていない取得の有無を記録できなかった",
  ]);
  assert.deepEqual(
    assetProblems({ ...ok, unfinishedRequests: ["/assets/late.glb"] }),
    ["試行の終わりまで終わらなかった取得が1件"],
  );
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
    unfinishedRequests: [],
    modelsAtStart: [],
    modelsAtEnd: [],
  };
  const base = {
    dirty: false,
    errors: [],
    trials: [{ assets }, { assets }, { assets }],
    expectedTrials: 3,
  };
  assert.deepEqual(exclusionReasons(base), []);
  assert.match(exclusionReasons({ ...base, dirty: true })[0], /未コミット/);
  assert.deepEqual(exclusionReasons({ ...base, testOptions: [] }), []);
  // 検証用の指定を付けた実行は、素材の確認を全部通っても正式にしない。
  assert.deepEqual(
    exclusionReasons({
      ...base,
      testOptions: ["replace-asset", "stall-asset"],
    }),
    ["検証用の指定を付けた実行（--replace-asset、--stall-asset）"],
  );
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
  // 取得の異常が1つも無くても、必須モデルが代替表示のままの試行があれば正式にしない。
  const fallback = {
    ...assets,
    modelsAtStart: [
      {
        asset: "敵モデル crawler",
        reason: "準備が終わっていない（代替表示のまま）",
      },
    ],
  };
  assert.deepEqual(
    exclusionReasons({
      ...base,
      trials: [{ assets }, { assets }, { assets: fallback }],
    }),
    [
      "試行3: 計測開始時に必須モデルが組み込まれていない（敵モデル crawler: 準備が終わっていない（代替表示のまま））",
    ],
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
