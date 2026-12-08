// 実行: node --test scripts/perf-baseline-stats.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compareSummaries,
  conditionsKey,
  findPrevious,
  percentile,
  summarizeTrial,
  summarizeTrials,
} from "./perf-baseline-stats.mjs";

test("percentile は最近傍順位法（anomalyTestP95 と同じ）", () => {
  const xs = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentile(xs, 0.95), 95);
  assert.equal(percentile(xs, 0.99), 99);
  assert.equal(percentile(xs, 0.5), 50);
  assert.equal(percentile([7], 0.95), 7);
  assert.equal(percentile([], 0.95), null);
  assert.equal(percentile([3, NaN, 1], 1), 3);
});

test("summarizeTrial は平均fps・下位fps・長い停止を出す", () => {
  const frames = [...Array(98).fill(16), 50, 100];
  const s = summarizeTrial(frames, Array(100).fill(4));
  assert.equal(s.frames, 100);
  assert.equal(s.fpsAvg, Number(((100 * 1000) / (98 * 16 + 150)).toFixed(1)));
  assert.equal(s.frameMs.p95, 16);
  assert.equal(s.frameMs.p99, 50);
  assert.equal(s.fpsLow1, 20);
  assert.equal(s.frameMs.max, 100);
  assert.equal(s.stalls50, 1);
  assert.equal(s.cpuMs.p95, 4);
});

test("summarizeTrials は試行間の中央値", () => {
  const t = (fps, calls) => ({
    fpsAvg: fps,
    drawCalls: calls,
    frameMs: { p95: fps / 2 },
  });
  const s = summarizeTrials([t(50, 10), t(60, 30), t(40, 20)]);
  assert.equal(s.fpsAvg, 50);
  assert.equal(s.drawCalls, 20);
  assert.equal(s["frameMs.p95"], 25);
  assert.equal(s.heapBytes, null);
});

test("同じ条件・同じマシンの直前記録だけを比較対象にする", () => {
  const key = conditionsKey({
    scenario: "dense",
    viewport: [844, 390],
    warmup: 180,
    samples: 600,
    gpu: "native",
    quality: 1,
    frameRate: 60,
  });
  assert.equal(key, "dense|844x390|w180|s600|gpu-native|q1|fr60");
  const lines = [
    JSON.stringify({
      conditionsKey: key,
      machineId: "a",
      summary: { fpsAvg: 1 },
    }),
    "壊れた行",
    JSON.stringify({
      conditionsKey: key,
      machineId: "b",
      summary: { fpsAvg: 2 },
    }),
    JSON.stringify({
      conditionsKey: "other",
      machineId: "a",
      summary: { fpsAvg: 3 },
    }),
  ];
  assert.equal(findPrevious(lines, key, "a").summary.fpsAvg, 1);
  assert.equal(findPrevious(lines, key, "c"), null);
  const d = compareSummaries(
    { fpsAvg: 50, drawCalls: 10 },
    { fpsAvg: 55.5, drawCalls: 8 },
  );
  assert.equal(d.fpsAvg, 5.5);
  assert.equal(d.drawCalls, -2);
  assert.equal(d.triangles, null);
  assert.equal(compareSummaries(null, {}), null);
});
