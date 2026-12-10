// 実行: node --test scripts/perf-baseline-stats.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  assetProblems,
  BASE_WEAPONS,
  comparability,
  compareSummaries,
  conditionsKey,
  drawableTriangles,
  exclusionReasons,
  findPrevious,
  FORMAT,
  median,
  modelProblems,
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
  assert.equal(FORMAT, "swarm-perf-baseline/4");
  for (const format of [
    "swarm-perf-baseline/1",
    "swarm-perf-baseline/2",
    "swarm-perf-baseline/3",
    "swarm-perf-baseline/5",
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
    row({ format: "swarm-perf-baseline/3", summary: { rafFpsAvg: 2 } }),
    row({ format: "swarm-perf-baseline/1", summary: { rafFpsAvg: 3 } }),
  );
  const found = findPrevious(history, current);
  assert.equal(found.row.summary.rafFpsAvg, 1);
  assert.deepEqual(found.skipped, { 記録の形式が違う: 2 });
  assert.equal(
    findPrevious(lines(row({ format: "swarm-perf-baseline/3" })), current).row,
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

// ここから下は、必須モデルの判定（実ブラウザを使わずに確かめられる部分）。
const triangle = (indexed = false) => {
  const g = new T.BufferGeometry();
  g.setAttribute(
    "position",
    new T.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3),
  );
  if (indexed) g.setIndex([0, 1, 2, 2, 1, 0]);
  return g;
};

test("drawableTriangles は、材質があり空でないジオメトリのメッシュだけを数える", () => {
  assert.equal(drawableTriangles(undefined), 0);
  assert.equal(drawableTriangles(new T.Group()), 0);
  // glTF の空のシーン（ノードだけでメッシュが無い）
  const nodesOnly = new T.Group().add(new T.Object3D(), new T.Bone());
  assert.equal(drawableTriangles(nodesOnly), 0);
  // メッシュはあるがジオメトリが空
  const hollow = new T.Group().add(
    new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial()),
  );
  assert.equal(drawableTriangles(hollow), 0);
  // 頂点が2つ以下（三角形にならない）
  const line = new T.BufferGeometry();
  line.setAttribute("position", new T.BufferAttribute(new Float32Array(6), 3));
  assert.equal(
    drawableTriangles(new T.Mesh(line, new T.MeshBasicMaterial())),
    0,
  );
  // 線・点はメッシュではない
  assert.equal(drawableTriangles(new T.Line(triangle())), 0);
  const ok = new T.Group().add(
    new T.Group().add(new T.Mesh(triangle(), new T.MeshBasicMaterial())),
    new T.Mesh(triangle(true), new T.MeshBasicMaterial()),
    new T.InstancedMesh(triangle(), new T.MeshBasicMaterial(), 4),
  );
  assert.equal(drawableTriangles(ok), 1 + 2 + 1);
});

// 頂点座標（POSITION）が無く法線とインデックス [0,1,2] だけを持つ glTF（第4ラウンドの再現素材と同じ構成）。
const glbWithoutPosition = () => {
  const bin = Buffer.alloc(36 + 8); // NORMAL 3 要素 × 12 バイト + インデックス 3 個 × 2 バイト（4 バイト境界まで埋める）
  [0, 0, 1, 0, 0, 1, 0, 0, 1].forEach((v, i) => bin.writeFloatLE(v, i * 4));
  [0, 1, 2].forEach((v, i) => bin.writeUInt16LE(v, 36 + i * 2));
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    materials: [{}],
    meshes: [
      {
        primitives: [
          { attributes: { NORMAL: 0 }, indices: 1, material: 0, mode: 4 },
        ],
      },
    ],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 6 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: "VEC3" },
      { bufferView: 1, componentType: 5123, count: 3, type: "SCALAR" },
    ],
  };
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (type, body) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(body.length, 0);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, body]);
  };
  const glb = Buffer.concat([
    header,
    chunk(0x4e4f534a, text),
    chunk(0x004e4942, bin),
  ]);
  return glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length);
};

test("インデックス付きでも参照できる頂点座標が無いメッシュは 0 枚（空のモデル）", async () => {
  const material = new T.MeshBasicMaterial();
  // 頂点座標が無く、法線とインデックスだけ
  const normalsOnly = new T.BufferGeometry();
  normalsOnly.setAttribute(
    "normal",
    new T.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3),
  );
  normalsOnly.setIndex([0, 1, 2]);
  assert.equal(drawableTriangles(new T.Mesh(normalsOnly, material)), 0);
  // 頂点座標が 2 つ以下（インデックスが 3 個あっても三角形にならない）
  const short = new T.BufferGeometry();
  short.setAttribute("position", new T.BufferAttribute(new Float32Array(6), 3));
  short.setIndex([0, 1, 1]);
  assert.equal(drawableTriangles(new T.Mesh(short, material)), 0);
  // インデックスが頂点座標の範囲外を指す三角形は数えない（範囲内の 1 枚だけ）
  const outside = triangle();
  outside.setIndex([0, 1, 2, 0, 1, 3, 5, 6, 7]);
  assert.equal(drawableTriangles(new T.Mesh(outside, material)), 1);
  // 正常なメッシュと混ざっていても、頂点座標の無いメッシュは足さない
  assert.equal(
    drawableTriangles(
      new T.Group().add(
        new T.Mesh(normalsOnly, material),
        new T.Mesh(triangle(true), material),
      ),
    ),
    2,
  );

  // 実際の GLTFLoader で読んだ場合も 0 枚になり、武器・地形とも「空のモデル」として打ち切り対象になる
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const gltf = await new GLTFLoader().parseAsync(glbWithoutPosition(), "");
  let meshes = 0;
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    assert.equal(o.geometry.attributes.position, undefined);
    assert.equal(o.geometry.index.count, 3);
  });
  assert.equal(meshes, 1);
  assert.equal(drawableTriangles(gltf.scene), 0);

  const weapon = readyScene();
  weapon.baseWeapons.rifle = drawableTriangles(gltf.scene);
  assert.deepEqual(modelProblems(weapon, REQUIRED), [
    {
      asset: "基本武器 assets/weapons/realism-v2/rifle_0.glb",
      reason: "描画できるメッシュが無い（空のモデル）",
      failed: true,
    },
  ]);
  const terrain = readyScene();
  terrain.terrain.triangles = drawableTriangles(gltf.scene);
  assert.deepEqual(modelProblems(terrain, REQUIRED), [
    {
      asset: "地形 MAP_7",
      reason: "描画できるメッシュが無い（空のモデル）",
      failed: true,
    },
  ]);
});

const REQUIRED = [
  "harrow",
  "calyx",
  "crawler",
  "ant",
  "spider",
  "spitter",
  "hornet",
  "boss",
];
const readyScene = () => ({
  soldiers: [{ error: "", ready: true, heldWeapons: [4200, 3100] }],
  baseWeapons: { rifle: 4200, shotgun: 3100, rocket: 5300 },
  enemies: REQUIRED.map((kind) => ({
    kind,
    error: "",
    ready: true,
    triangles: 900,
  })),
  terrain: { map: 7, state: "ready", error: "", triangles: 120000 },
  distant: { map: 7, state: "ready", error: "" },
});
const failedOnly = (list) =>
  list.map((m) => `${m.asset}: ${m.reason}${m.failed ? "" : "（待ち）"}`);

test("必須モデルがすべてそろった場面は、理由が出ない", () => {
  assert.deepEqual(BASE_WEAPONS, ["rifle", "shotgun", "rocket"]);
  assert.deepEqual(modelProblems(readyScene(), REQUIRED), []);
  // 遠景を表示しない地形（洞窟など）も同じ
  assert.deepEqual(
    modelProblems({ ...readyScene(), distant: null }, REQUIRED),
    [],
  );
});

test("空の基本武器・空の持っている武器は、兵士が組み込み済みでも理由が出る", () => {
  for (const name of BASE_WEAPONS) {
    const scene = readyScene();
    scene.baseWeapons[name] = 0;
    assert.deepEqual(modelProblems(scene, REQUIRED), [
      {
        asset: `基本武器 assets/weapons/realism-v2/${name}_0.glb`,
        reason: "描画できるメッシュが無い（空のモデル）",
        failed: true,
      },
    ]);
  }
  const held = readyScene();
  held.soldiers[0].heldWeapons = [4200, 0];
  assert.deepEqual(failedOnly(modelProblems(held, REQUIRED)), [
    "兵士が持っている武器 2本目: 描画できるメッシュが無い（空のモデル）",
  ]);
  // 値が無い・数でない場合も空として扱う
  const missing = readyScene();
  delete missing.baseWeapons.rocket;
  missing.baseWeapons.rifle = NaN;
  assert.equal(modelProblems(missing, REQUIRED).length, 2);
  // まだ読めていない・まだ持っていない間は「待ち」で、正式にはならないが打ち切りもしない
  const early = { ...readyScene(), baseWeapons: null };
  early.soldiers[0].heldWeapons = [];
  assert.deepEqual(failedOnly(modelProblems(early, REQUIRED)), [
    "兵士が持っている武器: 武器がまだ取り付けられていない（待ち）",
    "基本武器 assets/weapons/realism-v2/*_0.glb: 状態をまだ読めていない（待ち）",
  ]);
});

test("空の地形は、準備完了でも理由が出る", () => {
  const scene = readyScene();
  scene.terrain.triangles = 0;
  assert.deepEqual(modelProblems(scene, REQUIRED), [
    {
      asset: "地形 MAP_7",
      reason: "描画できるメッシュが無い（空のモデル）",
      failed: true,
    },
  ]);
  assert.deepEqual(
    failedOnly(
      modelProblems(
        {
          ...readyScene(),
          terrain: { map: 7, state: "loading", error: "", triangles: 0 },
        },
        REQUIRED,
      ),
    ),
    ["地形 MAP_7: 準備が終わっていない（loading）（待ち）"],
  );
  assert.deepEqual(
    failedOnly(modelProblems({ ...readyScene(), terrain: null }, REQUIRED)),
    ["地形: 表示する地形がまだ選ばれていない（待ち）"],
  );
});

test("必須の敵種が登録から欠けていれば、残りが正常でも名前付きで理由が出る", () => {
  for (const kind of REQUIRED) {
    const scene = readyScene();
    scene.enemies = scene.enemies.filter((e) => e.kind !== kind);
    assert.deepEqual(modelProblems(scene, REQUIRED), [
      {
        asset: "敵モデル " + kind,
        reason: "本体の登録に無い（このモデルは読み込まれない）",
        failed: true,
      },
    ]);
  }
  // 登録が空（走査が何事もなく終わる場合）は、8 種すべてが出る
  assert.deepEqual(
    modelProblems({ ...readyScene(), enemies: [] }, REQUIRED).map(
      (m) => m.asset,
    ),
    REQUIRED.map((kind) => "敵モデル " + kind),
  );
  // 登録はあるが中身が空・取り付け失敗・準備中
  const scene = readyScene();
  scene.enemies[2].triangles = 0;
  scene.enemies[3] = {
    kind: "ant",
    error: "Error: x",
    ready: false,
    triangles: 0,
  };
  scene.enemies[4] = { kind: "spider", error: "", ready: false, triangles: 0 };
  assert.deepEqual(failedOnly(modelProblems(scene, REQUIRED)), [
    "敵モデル crawler: 描画できるメッシュが無い（空のモデル）",
    "敵モデル ant: 取り付け失敗（代替表示）: Error: x",
    "敵モデル spider: 準備が終わっていない（代替表示のまま）（待ち）",
  ]);
  // 一覧に無い種類が登録に増えた場合は、準備と中身だけを確かめる（欠けとは扱わない）
  const extra = readyScene();
  extra.enemies.push({ kind: "new", error: "", ready: true, triangles: 10 });
  assert.deepEqual(modelProblems(extra, REQUIRED), []);
});

test("兵士の取り付け失敗・準備中は従来どおりで、武器の確認は兵士がそろってから", () => {
  const failed = readyScene();
  failed.soldiers = [
    {
      error: "Error: Trooper rig bone missing: Root",
      ready: false,
      heldWeapons: [],
    },
  ];
  failed.baseWeapons = null;
  assert.deepEqual(modelProblems(failed, REQUIRED), [
    {
      asset:
        "兵士と武器 assets/characters/swarm-soldier.glb・assets/weapons/realism-v2/*_0.glb",
      reason: "取り付け失敗（代替表示）: Error: Trooper rig bone missing: Root",
      failed: true,
    },
  ]);
  assert.deepEqual(
    failedOnly(modelProblems({ ...readyScene(), soldiers: [] }, REQUIRED)),
    [
      "兵士と武器 assets/characters/swarm-soldier.glb・assets/weapons/realism-v2/*_0.glb: 兵士の表示がまだ作られていない（待ち）",
    ],
  );
});

test("空の武器・空の地形・登録の無い敵種は、検証用の指定が無くても正式にしない", () => {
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
  const cases = [
    [
      (s) => (s.baseWeapons.rifle = 0),
      /基本武器 .*rifle_0\.glb: 描画できるメッシュが無い/,
    ],
    [(s) => (s.terrain.triangles = 0), /地形 MAP_7: 描画できるメッシュが無い/],
    [(s) => s.enemies.splice(2, 1), /敵モデル crawler: 本体の登録に無い/],
  ];
  for (const [breakIt, expected] of cases) {
    const scene = readyScene();
    breakIt(scene);
    const problems = modelProblems(scene, REQUIRED);
    const trial = {
      assets: { ...assets, modelsAtStart: problems, modelsAtEnd: problems },
    };
    const reasons = exclusionReasons({
      dirty: false,
      errors: [],
      trials: [trial, trial, trial],
      expectedTrials: 3,
      testOptions: [],
    });
    assert.equal(reasons.length, 6);
    assert.match(
      reasons[0],
      /^試行1: 計測開始時に必須モデルが組み込まれていない/,
    );
    assert.match(reasons[0], expected);
    assert.match(
      reasons[1],
      /^試行1: 計測終了時に必須モデルが組み込まれていない/,
    );
  }
});
