# 戦闘の手応えと生存戦の増援　検証記録

2026年12月13日。PCでの実装・自己検証を記録した。独立監査の判定はまだない。[プレイ画面・仕様・映像](README.md)と[状態の索引](../../STATE.md)を併読する。

## 対象

- 既存リポジトリは [futsalife24-bot/swarm-front](https://github.com/futsalife24-bot/swarm-front)。開始時と実装保存後にGitHubで確認した `main` は `d94b5db3c59bdbc8fe904eb005c0e7c9e202792b`。
- 作業場所は `%USERPROFILE%\Documents\Codex\2026-10-02\github\swarm-rebuild-p1a\task-combat-feel-20261213`。既存作業ツリーのディレクトリ内に別の作業ツリーを用意した。専用ブランチは `codex/combat-feel-20261213`。初回実装 `fcee20be05add6cab24db5c9a4d7eb0f6c3b5ac7` と証拠の保存後、`be2825b2bc32ed3464057d77071447ce3373d89a` で画質切替時の粒子数を修正した。最終実装は `c4ff6145cfdd9bd9251bafaade3165f714ffc456`。ここで操作文字や体力が数字の手前に描かれるようにした。
- ゲーム本体18ファイル、検証用スクリプト・テスト8ファイル。対象箇所は `front.html` の表示順、 `src/client` の命中、音、表示、エネミーレポート、出撃時の案内、`src/shared/front-run.ts` の専用生存の増援。敵モデル、音声ファイル、セーブ、通信契約、カード抽選、ダメージ計算の変更はない。モデルIDと推論設定は未確認。
- 本人の判断待ちは独立監査の実施方法と外部反映範囲。元の作業ツリーにある `docs/HANDOVER.md` 第5節と共通指示に従う。対象の外部送信、独立監査依頼、push、PR、merge、本番公開、配信確認は未実施。自己検証だけで独立監査合格とは扱わない。

## 検証結果

| 項目 | 結果と範囲 |
|---|---|
| 型とビルド | `npm run typecheck`、最後の表示順の修正後の `npm run build`、共通の処理改修後の `npm run server:build` に成功。後者はローカルのドライラン。クライアントには実行時解決の素材URLと500kB超の分割ファイルの警告が残る。 |
| 関連テスト | 画質切替の修正後に13ファイル139件と、描画・バディなどの別の11ファイル86件が合格。合計225件。追加分は命中・表示19件、効果音5件、増援4件。最後の表示順の変更後は起動画面や描画などの7ファイル66件も合格。既出のテストを含むので225件には足していない。 |
| 全体テスト | 画質切替の追加テストを入れる前に `npm test -- --maxWorkers=4` で228ファイル、2,434件合格、7件失敗。全体実行中にダメージ数字の投影を調整したため、変更に合わせて関連テスト、型、描画、実プレイ、ビルドを再確認した。全体はその後再実行していない。 |
| 実通信 | 既存のテスト用WorkerをPC内で起動。専用生存9件とバディ3件が合格。進行・協力を含む28件は25件合格、3件失敗。重複する実行は合算しない。2人への大量出現予告と出現の配信は再確認で合格。 |
| 作戦演出 | `e2e/operation-cue.spec.ts` の11件合格。現行のタイトルを通ってから検証し、5サイズで高さ上限・縦横比・上下左右の中央位置・画像の選択を確認。旧テストは11月3日の中央配置変更 `745fc0ed` より前の上端位置を期待していた。射撃で結果演出を閉じないテストも追加。 |
| 製品向けビルドの操作 | PC版Chromeで640×360と844×390。生存準備、所持・未解放、カードから戻る、初期三択、武器固定、初弾、停止、退出まで確認。新規ブラウザーの保存内容と旧編成の値に変化なし。実利用者の保存は読んでいない。 |
| 通常プレイ | PC版Chromeの開発版で画面操作。照準と古い数字の重なりを修正後、16連続の試行で初弾の案内と数字の干渉0件。2回目の三択からの復帰、停止、退出を確認。実機での手動評価は未実施。 |
| 固定配置での描画 | 3サイズで命中、連鎖、援護、追加の属性別表示、動きの軽減を確認。数字を測定した10場面は互いの重なり0件。撃破5体では数字5つ。停止時に連続表示が隠れ、時間経過で効果の残りは0。 |
| エネミーレポート | 4種×3サイズで「被弾を見る」の実再生画面を開き、他の3動作へ切り替え、閉じるまで確認。対象外のHORNETではボタン非表示。 |
| 音 | ChromeのWeb Audioで効果音出力を取得、48kHz。端末のマイクやシステム音は使用していない。12条件すべて合格。重複した戦闘情報を再受信する模擬試験で過去の追加音が3音から0音に改善。消音、再開、再受信で出力0。追加音は最大3。試験映像は全315コマと音声を最後まで復号、音声の最大値は約−5.5dB。 |
| 差分 | `git diff --check` に問題なし。変更26ファイルのうち22ファイルは整形確認に合格。残る4ファイルの整形差分は元の版と1行ずつ一致。既存箇所の一括整形は避けた。 |

## 4分12秒の連続プレイと負荷

WindowsのChromeで844×390、タッチ操作ありの設定。開発版で新規の生存戦を始め、敵と経験値の位置を読み、キー入力とマウスで移動、照準、射撃を操作した。カードは実際の三択から誘爆核などを優先した。敵の位置や体力、抽選、経過時間は書き換えていない。試行ごとに選択や敵が変わるため、撃破数や連続数の差を調整の効果とはみなさない。

| 観測した項目 | [画質切替の修正前](long-before.json) | [修正後](long.json) |
|---|---:|---:|
| 戦闘時間 | 252.05秒 | 252.05秒 |
| 本人の撃破 / 最長連続 | 508 / 79 | 509 / 66 |
| 初期を含む三択の回数 | 13 | 13 |
| 2分 / 4分の増援 | 12 / 12 | 12 / 12 |
| 命中・撃破の印があるときの観測 | 8,188 | 7,586 |
| 照準中央24×24ピクセルに数字が重なった回数 | 0 | 0 |
| 演出数がその時点の上限を超えた観測 | 2 | 0 |
| ブラウザーで検出した例外 | 0 | 0 |

上表は描画処理を呼んだ時点での観測で、画面の実フレーム数や平均FPSの計測とは異なる。修正前は自動画質が下がった瞬間に古い粒子が残った。火炎の演出を重ねる再現テストで上限変更後に156個を確認。古い飾りの粒子から減らして、重要な演出と射撃用の空き24個を残すようにした。修正後の通しプレイでは10.05秒で上限が180から120になり、その時点で95個。全時間での最大126個には上限180の時点も含む。

通しプレイの[2分の増援](wave-2.png)・[4分の増援](wave-4.png)は画質切替の修正後、[52連続](combo-52.png)はその前の試行。いずれも表示順の最終修正より前。4分の場面ではスコープの文字に数字がかかっていた。最後に文字を手前に出し、実際の描画順を3サイズでスコープ、射撃、体力、ミニマップの4か所ずつ検査した。配布用ビルドでも844×390で9か所に数字を置き、表示順とスコープのオン・オフ、停止を確認した。

[同時に多くの音が鳴る条件](sound-limit.json)では既存の音が29、30、31、32と増えるたびに追加音は3、2、1、0に減少した。既存の敵の音2つを保ったまま合計を32に収め、停止中は0だった。低性能の実機で聞き取りやすいかは未確認。

## 通常プレイの映像と起動時の注意

最終実装で[通常の生存戦](survival-play.mp4)を録画した。PCのChrome、844×390。開発版のゲーム画面と、ゲーム内の効果音系統の最終出力を同じ試行で取得した。マイク、デスクトップ、他のアプリの音、BGMは収録していない。早送りや場面のつなぎ替えはない。録画時刻に合わせて毎秒30コマにそろえ、音声は開始時刻と計測した時計の差を合わせ、末尾の約0.05秒だけ音量を落とした。書き出したH.264映像497コマとAAC音声は16.57秒。全体を復号し、初弾、連続撃破、三択と復帰を静止画と音声で確認。元の画面取得間隔は95％が約50ミリ秒以内で、レベルアップ前後に最大約0.27秒空く。録画のコマ数はゲームのフレーム数と一致しない。

他の確認を並行していたとき、録画用の開発版で描画準備「GPU 5/15」のまま既存の60秒制限に一度達した。起動を単独で確認し、出撃ボタンを押す直前から初期三択まで約54秒、49秒、30秒で到達した。初回の録画では映像の取得間隔が最大2秒以上空いたため、収録用の処理で音声をまとめて取り込み、画面の保存を戦闘後に回して再収録した。ゲームの制限時間や画質設定は変えていない。配布用ビルドでは2サイズで出撃から退出まで成功した。準備が遅れた原因は特定できていない。

## 変更前でも再現した失敗

変更前のコードは同じ `main` のコミットから別ディレクトリに展開し、同じPCで実行した。以下の失敗に関する期待値や基準スナップショットは変更していない。

- `tests/game-step-equivalence.test.ts` で既存の戦闘結果と保存済みの期待値が4件不一致。`tests/encounter-film-assets.test.ts` でHARROWの会敵映像と現行モデルの対応が1件不一致。`tests/bgm-layout-return.test.ts` は旧画面の再現用処理で画面名の関数が未定義になるなど2件失敗。変更前のこの3ファイルは26件中19件合格、失敗7件のテスト名は今回と一致。
- 実通信は変更前後で個別のローカルWorkerを使い、同じ6条件を取り出して両方で3件合格・3件失敗。BASTIONの予告方向は期待値0.4、観測値は約0.405。進行情報を扱う再接続と死亡結果の2件は期待値4に対して1。別実行で時刻比較が1ミリ秒ずれた1件は再実行と変更前後の比較で通った。
- 整形差分が残るのは `src/client/structure-motion.ts`、`src/client/bestiary.ts`、`src/client/enemy-report-motion.ts`、`src/shared/front-run.ts`。この4ファイルで整形ツールが提案する追加行・削除行を変更前後で照合した。

## 再現手順

Windows、PowerShell、Node.js 24、Chromeを使用。依存関係とテスト用の環境設定はリポジトリの手順に従う。以下は作業ツリー直下から、確認済みの実装コミットで行う。

```powershell
npm run typecheck
npm test -- tests/front-combat-accents.test.ts tests/front-combat-feedback.test.ts tests/front-sweep-waves.test.ts tests/front-effects-reuse.test.ts tests/pleat-rig.test.ts tests/front-survival-spawns.test.ts tests/front-dedicated-survival-balance.test.ts tests/enemy-report-motion.test.ts tests/audio.test.ts tests/anomaly-audio-lifecycle.test.ts tests/css-hex-baseline.test.ts tests/front-operation-cue.test.ts tests/tutorial-flags.test.ts
npm test -- tests/clean-capture.test.ts tests/front-buddy-effects.test.ts tests/front-buddy-preparation.test.ts tests/front-expansion.test.ts tests/front-pixel-impact.test.ts tests/front-pixel-particles.test.ts tests/front-pixelfx-battle.test.ts tests/front-shot-origin.test.ts tests/front-viewport.test.ts tests/render.test.ts tests/structure-v2.test.ts
npm test -- tests/front-pwa-entry.test.ts tests/front-exit-confirmation.test.ts tests/asset-download-manifest.test.ts tests/clean-capture.test.ts tests/css-hex-baseline.test.ts tests/front-viewport.test.ts tests/front-combat-feedback.test.ts
npm run build
npm run server:build
npm run preview -- --port 5265 --strictPort
```

別の端末から配布用ビルドを確認する。

```powershell
$env:ORIGIN = 'http://127.0.0.1:5265'
$env:PRODUCTION = '1'
node scripts/check-survival-build.mjs dist-validation/solo
```

描画・音・報告書の検証は開発サーバー `npm run dev -- --port 5264 --strictPort` を使う。別の端末で次を実行する。映像用の静止画315枚も必要な場合は、描画のコマンド末尾に `--frames` を付ける。

```powershell
$env:ORIGIN = 'http://127.0.0.1:5264'
node scripts/check-combat-feel.mjs dist-validation/report
node scripts/check-combat-scene.mjs dist-validation/scene
node scripts/check-combat-mix.mjs dist-validation/mix
```

操作テストは `e2e/operation-cue.spec.ts` をローカル開発サーバーに向け、Chromeを1並列で使用。実通信は `wrangler.test.jsonc` によるテスト専用Workerと `vitest.front-survival-build-integration.config.ts`、`vitest.buddy-integration.config.ts`、`vitest.growth-integration.config.ts` を使用した。通常プレイでの移動と攻撃は新規の検証用ブラウザーで操作した一例で、個々の敵配置・カード・所要時間は試行ごとに変わる。

## 独立監査へ

希望名は「Swarm Front｜独立監査｜戦闘の手応えと生存戦の増援」。本人の指示を得た後、対象の差分と証拠を渡し、独立しての合否、対象コミット、必須修正と再現手順、任意の改善、検証範囲と限界を求める。

1. モデルの姿勢と実際の当たり判定のずれ、敵の予告と視認性、低画質での表示数、動きの軽減を確認する。
2. 協力時の本人と味方の区別、連続撃破の切替、バディの7種の技、同じ戦闘への復帰、効果音の枠と敵の予告音を確認する。
3. 2分・4分の出現位置、予告済みの増援と特殊増援、敵の上限、安全距離、保存からの復帰、2人への配信を確認する。
4. [別件のPR #521](https://github.com/futsalife24-bot/swarm-front/pull/521) は取り込んでいない。確認した先頭は `24a566b106c17f0d67174f4166127e67611c6a1c`。同PRの音と描画に関わる3ファイルの差分を `git apply --check` で照合したところ、変更前は適用可能、今回の `render.ts` と `combat-effects.ts` はそのまま適用できなかった。実際のマージ競合の確定判定ではない。将来合わせる場合は撃破演出の重複と予告音の発音制限を再確認する。
5. 実スマホの連続プレイ、長時間の発熱、実端末の音量、同時操作した複数端末での見え方、本人の遊び心地の評価、販売や継続率への影響は未確認。
