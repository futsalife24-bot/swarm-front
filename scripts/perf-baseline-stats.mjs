// 定点計測（scripts/perf-baseline.mjs）の集計。ブラウザ・ゲーム本体には依存しない純関数だけを置く。

/**
 * 記録の形式。正式な記録の条件（何を確かめてから履歴に入れるか）を変えたら上げる。
 * 前回値に使うのは同じ形式の行だけ。/3 から、必須モデルの準備確認と、終わっていない取得の確認が入る。
 * /4 から、基本武器・持っている武器・敵モデル・表示地形が空でないことと、必須の敵種が登録されていることの確認が入る。
 */
export const FORMAT = "swarm-perf-baseline/4";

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

/** 試行ごとの更新頻度(Hz)の代表値。ほかの指標と同じ中央値（偶数なら中央2値の平均）。 */
export function representativeRefreshHz(perTrial) {
  return round(median(perTrial), 1);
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
  if (row.format !== FORMAT) return { ok: false, reason: "記録の形式が違う" };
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
 * 描画できる三角形の数。メッシュがあり、材質があり、頂点座標（position）を持つものだけを数える。
 * インデックス付きでも、3 頂点すべてが実在する頂点座標を指す三角形だけを数える
 * （頂点座標が無い・範囲外を指すインデックスは、個数があっても描けないので 0 枚）。
 * three.js の Object3D（traverse を持つもの）をそのまま渡す。0 なら「空のモデル」。
 */
export function drawableTriangles(root) {
  let triangles = 0;
  root?.traverse?.((o) => {
    if (!o.isMesh || !o.geometry || !o.material) return;
    const positions = o.geometry.attributes?.position?.count ?? 0;
    if (!(positions >= 3)) return;
    const index = o.geometry.index;
    if (!index) {
      triangles += Math.floor(positions / 3);
      return;
    }
    const ids = index.array;
    const count = Math.min(index.count ?? 0, ids?.length ?? 0);
    for (let i = 0; i + 2 < count; i += 3)
      if (ids[i] < positions && ids[i + 1] < positions && ids[i + 2] < positions)
        triangles++;
  });
  return triangles;
}

/** この場面の兵士が読み込む基本武器。loadStandardTrooper が読む 3 本。 */
export const BASE_WEAPONS = ["rifle", "shotgun", "rocket"];
const SOLDIER_ASSET =
  "兵士と武器 assets/characters/swarm-soldier.glb・assets/weapons/realism-v2/*_0.glb";
const EMPTY_MODEL = "描画できるメッシュが無い（空のモデル）";
const WAITING = "準備が終わっていない（代替表示のまま）";

/**
 * 場面から読んだ必須モデルの状態（snapshot）から、組み込まれていないものを返す（空なら全部そろっている）。
 * failed は待っても直らないもの（取り付け失敗・空のモデル・登録が無い）。それ以外は準備がまだ終わっていないもの。
 *
 * snapshot:
 *   soldiers     [{ error, ready, heldWeapons: [三角形数…] }]  画面にいる兵士
 *   baseWeapons  { rifle, shotgun, rocket: 三角形数 } | null     読み込み済みの基本武器（null はまだ読めていない）
 *   enemies      [{ kind, error, ready, triangles }]            本体に登録されている敵モデル
 *   terrain      { map, state, error, triangles } | null        表示中の地形（null は未選択）
 *   distant      { map, state, error } | null                   表示中の遠景（null は表示なし）
 * requiredEnemyModels: 登録されているはずの敵の種類。登録から欠けていれば理由に出す。
 */
export function modelProblems(snapshot, requiredEnemyModels) {
  const out = [];
  const add = (asset, error, ready, waiting) => {
    if (error)
      out.push({
        asset,
        reason: "取り付け失敗（代替表示）: " + error,
        failed: true,
      });
    else if (!ready) out.push({ asset, reason: waiting, failed: false });
    return !error && ready;
  };
  const empty = (asset) =>
    out.push({ asset, reason: EMPTY_MODEL, failed: true });
  const soldiers = snapshot?.soldiers ?? [];
  if (!soldiers.length)
    out.push({
      asset: SOLDIER_ASSET,
      reason: "兵士の表示がまだ作られていない",
      failed: false,
    });
  let soldierReady = false;
  for (const soldier of soldiers) {
    if (!add(SOLDIER_ASSET, soldier.error, soldier.ready, WAITING)) continue;
    soldierReady = true;
    const held = soldier.heldWeapons ?? [];
    if (!held.length)
      out.push({
        asset: "兵士が持っている武器",
        reason: "武器がまだ取り付けられていない",
        failed: false,
      });
    held.forEach((triangles, index) => {
      if (!(triangles > 0)) empty(`兵士が持っている武器 ${index + 1}本目`);
    });
  }
  // 基本武器は兵士と一緒に読み込まれる。兵士が組み込まれたのに読めていなければ、まだ確かめられていない。
  if (soldierReady) {
    if (!snapshot.baseWeapons)
      out.push({
        asset: "基本武器 assets/weapons/realism-v2/*_0.glb",
        reason: "状態をまだ読めていない",
        failed: false,
      });
    else
      for (const name of BASE_WEAPONS)
        if (!(snapshot.baseWeapons[name] > 0))
          empty(`基本武器 assets/weapons/realism-v2/${name}_0.glb`);
  }
  const enemies = snapshot?.enemies ?? [];
  for (const kind of requiredEnemyModels ?? [])
    if (!enemies.some((e) => e.kind === kind))
      out.push({
        asset: "敵モデル " + kind,
        reason: "本体の登録に無い（このモデルは読み込まれない）",
        failed: true,
      });
  for (const enemy of enemies) {
    const asset = "敵モデル " + enemy.kind;
    if (add(asset, enemy.error, enemy.ready, WAITING) && !(enemy.triangles > 0))
      empty(asset);
  }
  const terrain = snapshot?.terrain;
  if (!terrain)
    out.push({
      asset: "地形",
      reason: "表示する地形がまだ選ばれていない",
      failed: false,
    });
  else {
    const state = (label, s) =>
      add(
        label,
        s.state === "error" ? s.error || "読み込み失敗" : "",
        s.state === "ready",
        `準備が終わっていない（${s.state}）`,
      );
    const asset = "地形 MAP_" + terrain.map;
    if (state(asset, terrain) && !(terrain.triangles > 0)) empty(asset);
    if (snapshot.distant)
      state("遠景 MAP_" + snapshot.distant.map, snapshot.distant);
  }
  return out;
}

/**
 * 1試行の素材の状態から、正式な記録に使えない理由を返す（空なら使える）。
 * 計測開始時点で読み込みが終わっていない、読み込みに失敗した、計測中に読み込みが走った、
 * 必須モデルが計測の開始時か終了時に組み込まれていない、試行の終わりまで終わらない取得がある、のどれも不可。
 */
export function assetProblems(assets) {
  if (!assets) return ["素材の状態を記録できなかった"];
  const problems = [];
  // 取得できたこと（HTTP 200）と、モデルを画面に組み込めたことは別。モデルの状態は場面から直接読む。
  for (const [when, list] of [
    ["開始", assets.modelsAtStart],
    ["終了", assets.modelsAtEnd],
  ]) {
    if (!Array.isArray(list))
      problems.push(`計測${when}時の必須モデルの状態を記録できなかった`);
    else
      for (const m of list)
        problems.push(
          `計測${when}時に必須モデルが組み込まれていない（${m.asset}: ${m.reason}）`,
        );
  }
  if (!Array.isArray(assets.unfinishedRequests))
    problems.push("終わっていない取得の有無を記録できなかった");
  else if (assets.unfinishedRequests.length)
    problems.push(
      `試行の終わりまで終わらなかった取得が${assets.unfinishedRequests.length}件`,
    );
  // 取り付け失敗で待ちを打ち切った回は、上の必須モデルの理由だけを出す（上限まで待ったわけではない）。
  if (assets.settled === false && !assets.stoppedOnModelFailure)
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
export function exclusionReasons({
  dirty,
  errors,
  trials,
  expectedTrials,
  testOptions,
}) {
  const reasons = [];
  if (dirty) reasons.push(DIRTY_REASON);
  // 素材を差し替える・止める指定を付けた実行は、素材の確認を通っても正式にしない。
  if (testOptions?.length)
    reasons.push(
      `検証用の指定を付けた実行（${testOptions.map((x) => "--" + x).join("、")}）`,
    );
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
