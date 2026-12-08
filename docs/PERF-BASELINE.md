# 定点計測（PC 固定場面ベンチ）

2026-12-08 追加。実 `Renderer` に毎回同じ密集場面を描かせ、同じ指標を同じ形式で記録し、同条件・同マシンの前回記録と自動比較する。**PC の実 Chrome での相対比較であり、スマホ実機の fps・発熱の保証ではない。** ゲーム本体のコードは変更しない。

## 実行

```
npm run perf:baseline                     # 既定: 3試行、準備180+計測600フレーム、844x390
npm run perf:baseline -- --out=D:/perf-baseline   # 履歴の置き場所を指定
npm run test:perf-baseline                # 集計関数の単体テスト（node --test）
```

依存は既存の `@playwright/test`（実 Chrome）・`esbuild`・`three`。ローカルの `public/` を自前の http サーバーで配信するため、dev サーバーや Worker は不要。

## 固定条件

- 場面 `dense-crawler-97`: `createFrontRun` のシード 4520、クローラー 97 体を格子配置、毎フレーム弾・火花 12 個。`Math.random` も固定シード。2026-10-23 の `check-play-polish-dense.mjs` と同じ配置。
- 描画品質 1、描画上限 60、844×390、Service Worker 無効、GPU は実機 GPU（swiftshader は約138万三角形の場面で 240 秒以内に終わらないため対象外）。
- 素材の読込完了（最大 30 秒）を待ってから計測。

## 記録

- `<out>/<UTC時刻>-<HEAD7桁>.json`（1 回分の全試行と代表値）と `<out>/history.jsonl`（1 行 1 回の要約）。既定 `<out>` は `dist-validation/perf-baseline/`（Git 管理外）。`last-scene.png` に場面の画像。
- 指標: fps 平均、下位 5%/1%（フレーム時間 p95/p99 の逆数）、フレーム時間 p50/p95/p99/最大、50ms 超の回数、CPU 処理時間 p50/p95、drawCalls、三角形数、geometries/textures、JS ヒープ（CDP）。代表値は試行間の中央値。
- 前回比較は `conditionsKey`（場面・画面・フレーム数・GPU・品質・上限）と `machineId`（ホスト名と CPU 名のハッシュ）が一致する直前の記録とだけ行う。`git.dirty` は `src`/`public` に未コミット差分があると true。

## 読み方（2026-12-08、i7-1265U / Iris Xe、main c900c47 で 3 回）

| 指標 | 1回目 | 2回目 | 3回目 |
|---|---:|---:|---:|
| fps 平均 | 59.4 | 60.0 | 59.8 |
| 下位1% fps | 43.3 | 54.6 | 44.8 |
| フレーム p95 ms | 19.6 | 17.1 | 18.2 |
| CPU p95 ms | 14.9 | 13.5 | 10.9 |
| drawCalls / 三角形 | 200 / 1,380,664 | 同 | 同 |

drawCalls・三角形数は版が同じなら完全一致するため、変化があれば描画内容の変化とみなせる。fps・フレーム時間・CPU 時間は同じ版でもノートPCで上記程度揺れる（下位1%で約±6fps、CPU p95 で約±2ms）ため、これを超える差だけを劣化候補として扱う。fps 平均は表示の 60Hz に張り付くので、余力の差は CPU p95 とフレーム p95/p99 で見る。
