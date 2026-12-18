# バディ接地移動の試作（ヒトミ先行）2026-12-05

本人決定（2026-12-05 22:23）に基づく試作の記録。新方式を有効化したのはヒトミだけで、他6体は従来の直接代入のまま。

## 1. ヒトミ Follow クリップの地面速度（実測）

- 対象: `public/assets/buddy/hitomi.glb`（凍結GLB＝ゲームGLB、SHA256 `a5eb8cdf930977c9c08d96ef5cde78aa1bb6e7308d5c35f1dd6774a3beb0a42a`、1,576,624バイト）の `Follow`。
- 測定: `node scripts/measure-buddy-ground-speed.mjs public/assets/buddy/hitomi.glb Follow --json`（記録: [hitomi-follow-ground-speed.json](hitomi-follow-ground-speed.json)）。
  - ヒトミは脚の骨を持たない（骨6本: Root / Head_0 / bone_2 / Tail_0 / bone_4 / bone_5）。そのため骨ではなく、120fps で CPU スキニングした全16,027頂点を使い、床（全周期の最下点）から体高の1.5%以内を「接地」とみなして、接地が続く区間の前方軸（+Z）の変位を追う（§M3残差の考え方: 接地中に後ろへ流れる速さ＝地面速度）。
- 結果:

| 項目 | 値 |
| --- | --- |
| クリップ長 / 周期 | 2.0秒 / 1.0秒（2周期） |
| 体高（Idle 0秒） | 0.6958 単位（ブリーフの 0.698 と一致） |
| 接地の割合 | 100%（全フレームで約470〜500頂点が接地、離地なし） |
| 地面速度 | **-0.0012 単位/s（-0.0017 H/s）＝ 約0** |
| 1周期の進み / 歩数 | 約0 / 0 |

- 閾値を 0.5%・1.5%・3%・6% に変えても |地面速度| ≤ 0.011 単位/s（≤ 0.016 H/s）。
- 方法の妥当性（比較、読み取りのみ）: タタラ 0.232 単位/s（0.352 H/s）、ヨスガ 0.122 単位/s（0.158 H/s）と非ゼロが出る。ツギホは約0。
- 結論: ヒトミの Follow は接地部を地面に貼り付けたまま体を揺らす「その場」クリップで、**歩幅が無い**。巡航 5.6 単位/s を実測値で割ると約4,700倍になり、再生倍率の基準として使えない。

## 2. 再生倍率（暫定）

- `src/client/buddy-gait.ts`: 実測が 0.05 H/s 未満の個体は「歩幅なし」とみなし、暫定基準＝巡航速度（巡航で等倍）で `倍率 = 実移動速度 ÷ 基準` とする。クランプ 0.6〜1.5。
- 歩幅のある移動クリップへ差し替えれば、実測値がそのまま基準になる（コード変更不要、`BUDDY_FOLLOW_GAIT` の値だけ更新）。

## 3. 巡航速度（「移」軸）

`BUDDY_RANK_TABLE.cruiseSpeed`（`src/shared/buddy-roster.ts`、換算は1か所）: S 6.3 / A 5.6 / B 4.9 / C 4.2 / D 3.5 単位/s（兵士の巡航 7 の 0.9〜0.5 倍）。ヒトミ（移A）は 5.6 単位/s ＝ 8.0 H/s。

## 4. 実ブラウザ確認

`scripts/check-buddy-ground-hitomi.mjs`（ローカル Vite・実 Chrome headless）。証跡はリポジトリ外 `C:\Users\futsa\bibi-bridge\outbox\buddy-ground-hitomi-evidence\`（スクリーンショット14枚・canvas 録画 webm・results.json）。
