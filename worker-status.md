# FOUNDRY ZERO のジャンプ踏みつけ予備動作 作業記録

- GitHub: https://github.com/futsalife24-bot/swarm-front
- 作業場所: D:/CodexWorkspaceBacking/bibi-bridge/20261127-fz-leap-windup/swarm-front
- 作業ブランチ: feat/foundry-zero-leap-windup

## Step 0 作業場所の準備

- 2026-11-27 02:25 +09:00。Windows PowerShell 7.6.5 で Git 2.56.0.windows.4、Node.js 24.19.0、npm 11.17.0 の起動を確認。brief.md は UTF-8 で読んだ。
- 指定のドナーチェックアウトから D ドライブにローカルクローンを作成。指定 origin から取得した最新 main ad7fe8cf10d7aa90785e778278b2146e9c1ebe17 を基点に、差分のない作業ブランチを作成。前回までの作業記録は下に保持した。
- 支給の foundry_zero_motion_v4.glb は 2,002,768 bytes。配置前に SHA-256 65349bdad86d6d7c22dd2c946ce328e689d4c3c8fc6fbb04d9256526a9771c32 が指定値と一致した。
- 実行モデル ID と推論設定は未確認。

- 最初のコミット 75447538 を作成して origin/feat/foundry-zero-leap-windup へ push。ローカルとリモート追跡ブランチの同一 SHA を確認した。

- package.json と package-lock.json が起点 main と一致し、D ドライブに npm ci で依存を導入できた。

## Step 1 支給 v4 のローカル候補

- 入力GLBの SHA-256 を使用直前に再照合。前回と同じ正規の scripts/optimize-enemy-glb.mjs --meshopt を実行。依存の導入中だったため、ロックファイルと最適化に使うスクリプト2本のハッシュが一致する前回クローンの導入済み依存を使用した。
- ローカル候補は public/assets/enemies/foundry_zero_motion_v4.glb、1946436 bytes、SHA-256 f5d2ae50a587d23f8f6c45b250e44fcbcf1a942d0e8242d0eed6be51e8fc8b67、src/client/enemy-motion-assets.ts の参照は ?rev=f5d2ae50a587d23f。v3 の置き方は PR #482 の前例どおり保持。ゲームの数値・ロジックは一切変更していない。
- 支給 v4 と最適化済み v4 の全クリップはバイト単位で一致。v3 と比較し、他4クリップ、Leap の時刻キーと着地・回復の姿勢は一致した。
- 離陸後の0.9667〜1.2333秒で42トラックに各5キー、計210件の姿勢データ差を確認。例えば0.9667秒のルートYは v3 の -0.35012 から v4 の -0.60480 へ変わっている。v3 原本と配信用の最適化 v3 の両方で同じ差を確認した。親フォルダーの evidence/motion-differences-originals.json と evidence/motion-differences.json に記録した。
- 作業ブリーフの飛行中の姿勢が同一という記載に関わるため、採用仕様は本人確認待ち。変更はローカル候補として検証を継続する。

## Step 2 会敵映像のローカル再収録

- 会敵映像には待機モーションが映り、Leap は登場しない。鮮度チェックがモデルのパスと SHA-256 まで照合するため、前回と同じ正規の脚本 scripts/current-encounters.html で支給 v4 の FOUNDRY ZERO のみを再収録。
- 収録先は従来の public/assets/encounters/report-v3/boss-20261126.mp4。1280×720・30fps・11秒、330フレームを全デコード。凍結ワールドと待機モーションを確認した。再収録で MP4 のバイト列が変わり、SHA-256 608962b2789889d5272d173100bb60741d26f3e8fb58f23b794d5c74fe97a829 に対応する ?v=608962b27898 へ参照を更新した。
- docs/evidence/encounter-films-boss-20261126/manifest.json と同フォルダーの確認画像を正規エンコーダーで再生成し、収録に使った v4 と映像ファイルを照合した。生メタデータは親フォルダーの evidence/boss-recording.json。
- 初回は Vite の依存探索中に収録ページが応答しなかった。収録画面・収録受信処理はそのまま使い、ローカル起動時のファイル監視と依存探索を絞って復旧した。

## Step 3 Chrome での実挙動

- Chrome 158.0.8127.88、1280×720、隔離したローカル Worker と Vite。ANOMALYテストで FOUNDRY ZERO を1体出撃させ、反復の foundry-leap を通常操作で開始。実際の描画用ボーン行列と戦闘イベントを、攻撃開始からの同じ時刻で記録した。
- 開始時に Leap の再生を始め、Leap 単体の部位高さは0.05秒から低下。実際の合成姿勢は既存の移行ブレンドで開始時から0.10秒まで約0.028m上がり、0.15秒時点では開始時より低い。そこから0.9秒まで連続して深く沈む。0.3秒の描画変位は -0.20m、0.6秒では -0.44m。開始直後から単調に沈む条件はこの試行で未達。
- 最深の -0.65m と飛行フェーズへの移行、Leap の再生位置が0.90秒で一致した。次の0.95秒の描画フレームでは戦闘上の高さが約1.45mに達した。開始時と最深フレームを画像でも確認した。
- 2.45秒は飛行中かつ着地イベント0件。2.50秒に着地ポーズ、戦闘上の高さ0m、予告円の消失、着地イベント1件を同じ描画フレームで確認した。この計測で画面例外は0件。
- 根拠は親フォルダーの evidence/anomaly-results.json と evidence/anomaly-*.png。計測器の初回はスキンに含まれないルートを直接参照し失敗したため、実際に使う胴体の描画行列を読み取る方式に修正して再計測した。

- 再出撃では0.05秒の時点から描画姿勢が低下し、0.90秒の最深点まで連続して沈んだ。溜めの立ち上がりは直前の合成姿勢によって違いがあり、即時の沈み込みをすべての試行では確認できなかった。両試行の実測値は evidence/initial-gameplay-anomaly-results.json と evidence/anomaly-results.json。
- 再出撃でも離陸0.90秒、着地2.50秒と画面例外0件を確認。エネミーレポートで v4 の攻撃プレビューを復帰まで再生し、11秒の会敵映像を再生した。画像は evidence/report-leap.png と evidence/report-film.png。

## Step 4 型チェック・単体テスト・ビルド

- 支給版を使った作業ツリーの npm run typecheck が成功。既存の期待値のまま全単体テストを開始した。

- 作業コミット 12bc978e の npm run build:production が成功。dist 内の v4 の SHA-256 は最適化済みファイルと一致し、v4 と会敵映像の版付きURLを生成済み JavaScript で確認した。

- 全単体は218ファイル、2,307件中2,302件合格。失敗は既知の5件で、実行エラー0件。テスト期待値の差分は0件。
  1. tests/encounter-film-assets.test.ts の配信モデルと収録記録の比較。HARROW の不一致のみ。FOUNDRY ZERO のモデル・映像ファイルと manifest は個別にも照合した。
  2. tests/game-step-equivalence.test.ts の通常・2人・HARROWの波。
  3. 同テストの通常・全種を直接配置。
  4. 同テストの通常・高低差・全種を直接配置。
  5. 同テストの通常・洞窟・全種を直接配置。
- tests/foundry-attacks.test.ts 24/24件、tests/structure-motion.test.ts 21/21件、tests/enemy-report-motion.test.ts 15/15件合格。全件の結果は親フォルダーの evidence/feature-unit.json と evidence/feature-unit.log。

## Step 5 PR と公開の状態

- 支給 v4 の候補コミットは 12bc978e。実装候補と検証記録は作業ブランチに保存する。
- 本人判断待ちの理由は、離陸直後0.9667〜1.2333秒の姿勢差と、既存の姿勢移行によって一部の出撃で始動直後に胴体が一時的に上がること。支給版を採用するか、予備動作だけの修正版を使うかが決まれば再開できる。
- mainのマージコミット、公開記録PR、本番Versionは未作成。マージ済みmainの型・単体・ビルド、dry-run、Wranglerデプロイ、稼働版と正常性・配信SHA-256の照合が残っている。

- 実装の[下書きPR #486](https://github.com/futsalife24-bot/swarm-front/pull/486) を作成。支給候補、Chromeの挙動差と計測値、既知の単体失敗を記載し、採用判断待ち。

---

# FOUNDRY ZERO の踏みつけ調整 作業記録

- GitHub: https://github.com/futsalife24-bot/swarm-front
- 作業場所: C:/Users/futsa/bibi-bridge/work/20261126-foundry-zero-leap-tune/swarm-front
- 作業ブランチ: feat/foundry-zero-leap-tune
- 依頼範囲: Leap の調整、会敵映像の再収録、実機検証、PR・マージ・本番公開

## Step 0 作業場所の準備

- Windows PowerShell 7.6.5 で Git 2.56.0.windows.4、Node.js 24.19.0、npm 11.17.0 の動作を確認。`rg` と `gh` も利用可能。
- 指定のドナーチェックアウトからクローンを作成。
- 支給GLBのサイズ 2,002,768 bytes と SHA-256 `6bf87c1a7145bd6b6bbf5ecbec7efd0b47bb6f967c6bc04342910e01966cd73f` が一致。
- GitHub取得の初回は `No space left on device`。容量のあるドライブへ切り替え、最新mainの取得を完了。
- 作業パスは指定どおり。クローンの実体をDドライブに置き、ジャンクションで接続した。初回クローンと失敗した取得の一時ファイルは退避済み。
- origin/main を取得し、基点 `0be557784b61d1db42742d4e32aadd19670580c0` から作業ブランチ作成。最新mainに同名の追跡済み記録があったため、既存記録を残し今回の記録を先頭に追記。

- ロックされた依存関係を `npm ci` で導入。作業ツリーに配置する前に package.json と package-lock.json が取得済みmainと一致することを確認した。

## Step 1 踏みつけの調整

| 項目 | 変更前 | 変更後 |
| --- | ---: | ---: |
| 頂点 peak | 6m | 12m |
| 着地攻撃半径 radius | 5.5m | 11m |
| 着地 impact | 1.7秒 | 2.5秒 |
| 全長 duration | 2.5秒 | 3.3秒 |

- 溜め `wind` 0.9秒、発動距離 `minRange/range` 16〜36m、専用クールダウン `cooldown` 11秒、共通クールダウン `sharedCooldown` 2.5秒、着地後の復帰0.8秒、基礎ダメージは従来どおり。Barrageと炉心バーストも従来どおり。
- 飛行は0.8秒から1.6秒へ。放物線、着地判定、テレグラフ、ANOMALYテストの完了は共有定数に追随する。

- 最初のコミット 6ceac652 を作成し、作業ブランチをoriginへpush済み。

## Step 2 GLBと会敵映像

- `scripts/optimize-enemy-glb.mjs --meshopt` で最適化し、`public/assets/enemies/foundry_zero_motion_v3.glb` に配置。1,946,112 bytes、SHA-256 `a0c8f6b0fbb4af0c9e430154f07e376ed557bca7cb87fdfc543be4f85062c5ee`、`?rev=a0c8f6b0fbb4af0c`。
- v2とv3のIdle / Locomotion / Attack / Barrageのデータが同一。Leapの43トラックはポーズと補間を保持し、溜め0.9秒、着地2.5秒、終端3.3秒の時刻キーを確認。最適化後も全アニメーションのサンプルがv3原本と一致した。
- `structure-motion.ts` の再生時刻は技の経過時間と1対1。 `hound-motion.ts` がLeapのルートYの正の値を0に制限し、溜めと着地の沈み込みを保つことを確認。
- `render.ts` の予告円、`releaseFoundryGroundHit`、レポートの攻撃プレビューは共有定数を参照。旧値を個別に持っていた踏みつけテスト2箇所を更新。既存テストの距離選択、ダメージ、壁と視線、固定着地点、発生回数の確認を維持。

- 正規収録画面 `scripts/current-encounters.html` でFOUNDRY ZEROのみ再収録し、`scripts/encode-current-encounters.mjs ffmpeg --only=boss --date=20261126` で同日版を生成。1280×720、30fps、11秒の330フレーム。凍結したWorld、待機モーション、全フレームのデコード、使用したv3のSHA-256を確認。
- 映像は `public/assets/encounters/report-v3/boss-20261126.mp4?v=c2260114462b`。待機クリップが同一のため再収録後の映像バイト列も一致した。証拠 `docs/evidence/encounter-films-boss-20261126/manifest.json` に収録したv3を記録。鮮度テストの期待値と映像URLは従来のまま。

## Step 3 挙動の確認

- `tests/foundry-attacks.test.ts` は24/24件合格。溜め0.9秒の後に飛行を開始し、空中1.6秒・攻撃開始2.5秒で着地イベントを一度だけ発生。
- ロック距離36mの中点は前進18m、放物線の高さ12m。ロックした着地点に一致し、復帰0.8秒で完了。
- 着地点から10mのプレイヤーは被弾し、12mのプレイヤーは被弾しない。境界の10.99m / 11.01mも同様。従来と同じダメージ、壁に遮られる場合の判定、視線が通る円外の扱いを確認。
- 選択範囲16〜36mとその直外、および専用クールダウン11秒と従来の体力・サイズ補正、着地後の共通クールダウン2.5秒を確認。ANOMALYテストの反復と巡回も合格。

- Chrome（1280×720）のANOMALYテストでFOUNDRY ZEROを1体出撃させ、反復で踏みつけを駆動。離陸0.90秒、頂点1.70秒で12.00m、着地2.50秒。実際の予告円の半径は11mで、頂点の画面でも円の拡大を確認した。
- 着地直前2.45秒は高さ約1.45mで飛行ポーズ。2.50秒のフレームで高さ0m、予告円の消失、着地イベント1件、Leapの着地キーと同時であることを確認。画面と時系列は親フォルダーの `evidence` に保存。

- エネミーレポートでv3モデルが読み込まれ、攻撃プレビューの飛行と復帰、11秒の会敵映像の実再生を確認。最終Chrome検証の画面例外は0件。配信参照のGLBと映像はともにローカルHTTP 200。

## Step 4 型チェック・単体テスト・本番ビルド

- 変更側の型チェックが成功。

- 全単体の初回は2,307件中2,301件合格、失敗6件。既知のHARROW映像1件と戦闘再現性4件に加え、作戦17の通常入力テストで敗北した。
- 失敗時の記録はプレイヤーHP 0、着地点から6.44m、FOUNDRY ZEROはLeapの復帰中。攻略テストの操縦役は従来の炉心バーストとHARROWの警告に対応していたが、Leapの固定着地点に対応していなかった。
- `tests/bot.ts` の既存の予告円回避へ、ゲームが表示するLeapの中心・半径・着地までの時間を追加。勝利・制限時間・撃破数の期待値、装備、ゲーム状態は従来どおり。作戦17の個別テストと全件を再検証。

- 作戦17の再実行は1/1件合格。修正後の全単体テストを開始。

- 全単体の再検証は2,307件中2,302件合格、失敗5件、実行エラー0件。作戦17を含む攻略テスト35件が合格。失敗内訳は次のとおり。
  1. `tests/encounter-film-assets.test.ts` の `every report film matches the shipped model, name and encoded video`。HARROWのモデル不一致のみ。
  2. `tests/game-step-equivalence.test.ts` の通常・2人・HARROWの波。
  3. 同テストの通常・全種を直接配置。
  4. 同テストの通常・高低差・全種を直接配置。
  5. 同テストの通常・洞窟・全種を直接配置。
- `npm run build:production` が成功。型・単体・ビルドのログと実画面の証拠は親フォルダーの `evidence` に保存。

## Step 5 PR・マージ・本番公開

- [実装PR #482](https://github.com/futsalife24-bot/swarm-front/pull/482) を作成。変更値、会敵映像、ANOMALY実画面、単体と既知の失敗を本文へ記載。

- PR #482を通常マージ。公開元はマージコミット `e5d87cc51289304121d8a9b629e84e4d31ef0721`。PRの最終ツリーと完全一致し、ローカルmainとorigin/mainを同じコミットに同期。
- 公開前に既存Workerの版 `1897b4c2-945f-4fed-821c-c6e52c46854f` が100%配信中と確認。11月26日23:40 JST時点のアカウント全体は当日225リクエスト、エラー0件。契約の再読取りはAPI 403と管理画面のブラウザー接続不可。本人が確認済みの無料契約の記録（`docs/FREE-TIER.md`）と今回の既存Workerへの公開範囲を確認した。

- マージ済みmainの型チェックが成功。

- マージ済みmainの全単体は2,307件中2,302件合格。既知の失敗5件、実行エラー0件。

- マージ済みmainの本番用ビルドが成功。

- `wrangler.production.jsonc` を使用した公開前のdry-runが成功。

- 2026-11-27 JSTに既存Workerへ公開。`wrangler deploy --config wrangler.production.jsonc` が成功し、Version `ce7eaf56-9639-451c-a39f-44a75a9f9675` を返した。

- 本番の配信設定を読み戻し、Version `ce7eaf56-9639-451c-a39f-44a75a9f9675` が100%配信中と確認。

- `/api/health` はHTTP 200。新規・更新アップロード16件を含む配信32ファイルのSHA-256が本番用ビルドと一致。v3 GLB、会敵映像、保存用manifest、HTML・JS・CSS・サービスワーカーを照合。本番Chromeでタイトルを開き、同じ公開ビルドの取得と画面例外0件を確認。証拠は親フォルダーの `evidence/production-delivery.json`。

- 初回の配信照合でJS1件が不一致。正規のURLを再取得して一致を確認し、同じVersionのまま対象全件の照合を完了。

## 完了時点

- 本番の稼働版と照合を完了。残る単体の失敗は上記の既知5件。直接の契約情報は再取得できなかったため、公開前に用いた契約記録と当日利用量をStep 5に記載。
- 公開記録の差分はこの作業記録と `docs/STATE.md`。実行モデルID・推論設定は未確認。

---

# FOUNDRY ZERO 攻撃追加 進捗

## 作業場所の準備

- 2026-11-26 JST。作業ブリーフと `design.md` 全文を確認。指定ドナーから作業フォルダー内にクローンを作成。
- Windows、PowerShell 7.6.5、Git 2.56.0、Node.js 24.19.0、npm 11.17.0、ripgrep 15.2.0 の動作を確認。
- 入力 `foundry_zero_motion_v2.glb` が 2,002,680 bytes で、SHA256 が指定値 `b6f6fcb40be8cc68b6aed302a61bd1640a8ccbfd7fdee3cec8caf0c3a7d78f93` と一致。
- GitHub: https://github.com/futsalife24-bot/swarm-front
- 作業場所: `C:/Users/futsa/bibi-bridge/work/20261126-foundry-zero-attacks/swarm-front`
- 実行モデル ID・推論設定は取得できず未確認。
- 作業ブランチ: feat/foundry-zero-attacks。起点: c424b1afaa6da9d5d17e71998b76c1b513671321。
- 先行の作業記録を下部に保存。

- 最初のコミット `fddcbfae` を `origin/feat/foundry-zero-attacks` に push 済み。npm ci 完了。

## Step 1 設計と現行コードの照合

- `boss`（胴節なし）の基礎値、炉心バースト（溜め3.1秒、半径7m、視線、サイズ倍率）、頭部HPのフェイズ分け、製造、移動の停止距離を確認。現行のバースト射程判定は厳密に28m未満。設計の「28m以内」に合わせ、FOUNDRY ZEROの境界だけ28mを含める。
- 現行 main には既に ANOMALY テストの指定技の開始・完了があり、`foundry-burst` が登録済み。新2技は同じ駆動に接続する。指定技は sequence と repeat の両方で距離を読み替え、ロック先には実際の標的を使う。
- BASTION は敵に専用状態を持つ。LEAPER は権威側で空中高度を進めるが、現行は正弦曲線と障害物判定を使う。踏みつけは設計どおり放物線と `foundrySafePoint` による着地確定を組み合わせる。
- 既存会敵映像のテストはモデルのパスとハッシュを照合する。FOUNDRY ZEROだけ現行モデルで正規に再収録する。

## Step 2 戦闘と表示の実装

- 近距離は掃射、16〜36mは使用できる踏みつけ、続いて視線の通る28m以内は炉心バーストの順。専用クールダウンとフェイズ3の0.8倍、着地の合法点・予告円・範囲判定、掃射の固定扇と15発を敵の専用状態に接続。
- ANOMALYテストは既存の指定技の仕組みで開始・完了を記録する。協力戦闘は実行中の状態が届くよう既存のオブジェクト形式を使い、通信のタプル定義は維持した。
- 支給GLBの掃射は片道。往復の設計に合わせ、クライアントで後半を逆再生し、両端の弾に姿勢を合わせる。Leapの焼き込み上昇分は再生時に除き、溜めと着地の沈み込みおよび権威側の放物線を使う。GLBの原本・既存3クリップには手を加えていない。
- アセット `public/assets/enemies/foundry_zero_motion_v2.glb` は既存ツールの `--meshopt` で最適化済み。1,945,776 bytes、`?rev=55e81edead76da050`。
- 変更前に対象2ファイルを実行。24件中19件合格、指定の5件が失敗。会敵映像の最初の不一致はHARROWのモデル。
- エネミーレポートの解説と攻撃プレビューを2技の追加に合わせて更新した。実機能の単体、実画面、会敵映像の再収録へ進む。

## Step 3 アセットと会敵映像

- Meshoptの展開後データを照合。Idle／Locomotion／Attack各63チャンネルは現行v1と一致し、新2クリップを含む全5本が最適化前後で一致。動作の追加は Leap 2.5秒、Barrage 2.1秒。
- 既存の会敵収録画面でFOUNDRY ZEROのみ再収録し、`scripts/encode-current-encounters.mjs ffmpeg --only=boss --date=20261126` で符号化。1280×720、30fps、11秒、330フレーム。凍結したWorld、全フレームのデコード、待機アニメーション、出荷GLBの一致を確認。
- 映像 `public/assets/encounters/report-v3/boss-20261126.mp4?v=c2260114462b`、証拠 `docs/evidence/encounter-films-boss-20261126/manifest.json`。既存の鮮度チェックにこの記録を追加し、過去の収録記録を保持した。
- 実際の ANOMALY テスト画面とレポートをChromeで確認中。

- 初回の実画面では、テスト用の既存出現位置が壁の外（中心から70m）で、掃射が視線条件を満たせなかった。FOUNDRY ZEROのテスト出現位置を場内（35m）へ調整。通常戦闘と同じ視線判定で、距離の読み替えだけで試せる。
- 全単体の初回では、新技が優先されるため既存の炉心バースト確認2件が旧設定のままでは発動しなかった。距離と専用クールダウンの試験条件を調整し、狙点・視線・ダメージなどの既存の判定は維持。レポートの未採用の読み上げ原稿は新しい説明の正本を参照するよう揃えた。

## Step 4 実装の検証

- 修正後の関連5ファイルは93件すべて合格。新規のFOUNDRY ZERO検証23件で、距離・優先順位、クールダウン、着地、15連射、指定技と順番の反復、協力の状態送信を確認。
- 実画面の掃射は2回完了して30発を観測した。2基が展開し、胴と弾の向きが左、右、左へ動く。GLBの `Blender +Y / glTF -Z` と戦闘の向きの対応は画面で確認できた。

- 踏みつけも実画面で2回完了。溜め、空中、着地硬直を確認。両クリップを0・25・50・75・100％の5時点ずつ描画し、モデルの接合・動きを目視した。
- 証拠は親フォルダーの `foundry-ui-evidence/`。掃射の展開・端・折り返し、踏みつけの予告円と空中、各5時点の `pose-sheet.png`、ブラウザー観測の `results.json` を保存。
- 型チェックと本番ビルドは成功。全単体は2,304件中2,299件合格。失敗は指定された既知の5件だけ。
  1. `tests/encounter-film-assets.test.ts` — `every report film matches the shipped model, name and encoded video`（HARROWのモデル）
  2. `tests/game-step-equivalence.test.ts` — 通常・2人・HARROWの波
  3. `tests/game-step-equivalence.test.ts` — 通常・全種を直接配置
  4. `tests/game-step-equivalence.test.ts` — 通常・高低差・全種を直接配置
  5. `tests/game-step-equivalence.test.ts` — 通常・洞窟・全種を直接配置
- 実装 `018b5803` をGitHubへ保存。

## Step 5 PR、マージ、公開

- 変更PR [#474](https://github.com/futsalife24-bot/swarm-front/pull/474) を通常マージし、手元の `main` をマージ対象へ同期。マージコミット `d2f01b440e27d445ee6f3a3e80ec8b2abe6c8019` で公開手順を開始。

- エネミーレポートを実Chromeで開き、FOUNDRY ZEROの新モデル・解説・攻撃プレビューを確認。会敵ムービーは11秒、1280×720の実再生も確認した。
- 実画面の踏みつけでは、停留時に着地姿勢がカメラ前を覆う場面を確認。後退と回避で着地点から15.4m離れた試行では被害0。着地後の機体の姿勢も撮影。

- マージ済み `main` の型チェックと全単体を通過。2,304件中2,299件合格、既知5件と一致。公開用のビルドを開始。

- マージ済み `main` からの本番ビルドが成功。

- `wrangler.production.jsonc` の dry-run が成功。本番Workerへの公開を進める。

- 既存の本番Workerへ公開。マージ済み `main` `d2f01b440e27d445ee6f3a3e80ec8b2abe6c8019` を使用。本番 Version `81ab3a3c-cf96-4c58-93d1-4317d8a21eed` の100％配信をWranglerで読み戻した。

- 新GLB、新しい会敵映像、HTML、JS、CSS、サービスワーカーを含む31ファイルのSHA256が本番ビルドと一致。 `/api/health` はHTTP 200。本番Chromeでタイトルを表示し、同じビルドを取得。画面例外0件。配信照合は親フォルダー `foundry-production-delivery.json`、画面は `foundry-ui-evidence/production-title.png`。

## 実装仕様と設計との照合

| 技 | 優先条件と効果 | クールダウン |
| --- | --- | --- |
| マシンガン掃射 | 13m以内・視線ありが最優先。0.6秒で狙いを固定し、1.5秒で15発。各弾55m/s、各3ダメージ。左右16度を往復 | 発動から8秒×サイズ係数、終了から共通2秒 |
| ジャンプ踏みつけ | 次に16〜36mで選択。合法な着地先を0.9秒予告、0.8秒の放物線で最大約6m上昇。半径5.5mで視線が通る対象に40×サイズ係数。着地後0.8秒硬直 | 発動から11秒×サイズ係数、着地から共通2.5秒 |
| 炉心バースト | 次に28m以内・視線ありで選択。生存者を多く捉える点に3.1秒溜め、半径7m | 3秒×サイズ係数 |

- 新2技の専用クールダウンはフェイズ3で0.8倍。いずれも使えなければ接近する。
- 設計書との照合で行った調整は、炉心バーストの28m境界を含めること、ANOMALYテスト内の出現位置を場内35mへ移すこと、指定した順番でも新技の距離を読み替えること。支給モーションの片道掃射を描画時に折り返し、踏みつけの見た目の高さを戦闘の放物線と同期した。
- 実画面は手元のChromeでANOMALY反復・回避・レポート、本番Chromeで公開版のタイトルを確認。スマホ実機と本番の管理者画面からの出撃は未検証。

<!-- 以前の作業記録 -->

# 生存モード専用武器表示名変更 作業記録

- 日時: 2026-11-26（Asia/Tokyo）
- 作業ブランチ: `feat/survival-weapon-rename`（基準: `origin/main` の `f675609a`）

## Step 0 環境と準備

- git: 2.56.0.windows.4
- node: v24.19.0
- npm: 11.17.0
- ドナーチェックアウト `C:/Users/futsa/Documents/Codex/swarm-release-20261120/swarm-front` から `swarm-front` を作成し、origin を `https://github.com/futsalife24-bot/swarm-front.git` に設定して fetch 済み。
- 最新 `origin/main` から `feat/survival-weapon-rename` を作成済み。
- リポジトリ指示 `AGENTS.md` を確認済み。
- 使用モデルID・推論設定: 未確認（この実行環境から取得不能）

## Step 1 生存モード専用武器の洗い出し

- 生存モード専用と断定できる武器は1種のみ。

| 内部ID | 旧表示名 | 定義場所 |
| --- | --- | --- |
| `front-survival-<runIdハッシュ>-<ownerハッシュ>`（出撃ごとに生成） | 生存戦ライフル | `src/shared/front-weapon.ts` で基準武器 `STARTERS[0]`（`kind: rifle`）を複製して生成。表示名の定義と切替は `src/shared/defs.ts` の `FRONT_SURVIVAL_WEAPON_NAME` / `stats()` |

- 専用判定は `src/shared/defs.ts` の `FRONT_SURVIVAL_WEAPON_ID_PREFIX`（`front-survival-`）で行う。表示名は専用武器のみ `stats()` 内で上書きされ、通常モードの武器定義と分かれている。
- その他の専用武器は見つからなかった。`FRONT_SURVIVAL_BASE_IDS` は武器ではなく生存カードの基礎候補IDのため対象外。
- 現行表示名の直接参照は `src/shared/defs.ts`、`tests/front-survival-build.test.ts`、`scripts/check-survival-build.mjs`、歴史的証拠 `docs/evidence/survival-build-20261104/README.md`。

## Step 2 表示名の変更

- 変更した武器:

| 旧表示名 | 新表示名 |
| --- | --- |
| 生存戦ライフル | SVR-0 ヴァリアブル |

- 実装変更: `src/shared/defs.ts` の `FRONT_SURVIVAL_WEAPON_NAME` のみ変更。内部ID生成・`FRONT_SURVIVAL_WEAPON_ID_PREFIX`・セーブデータ関連の識別子は未変更。
- 旧表示名を検証している `tests/front-survival-build.test.ts` と現行の実ブラウザ検証スクリプト `scripts/check-survival-build.mjs` の期待値を新表示名へ合わせた。
- 変更しなかった武器: なし。生存モード専用と断定できる武器は生存ライフル1種のみで、命名が曖昧な専用武器・通常モードと表示名が共用の専用武器は見つからなかった。
- 歴史的証拠 `docs/evidence/survival-build-20261104/README.md` の当時記録は変更していない。

## Step 3 検証

- 型チェック `npm run typecheck`: 合格。
- 単体テスト `npm test`: 2,281件中2,276件合格、失敗5件。失敗はブリーフ指定の既知5件のみで、新規失敗なし。
  1. `tests/encounter-film-assets.test.ts` / `every report film matches the shipped model, name and encoded video`
  2. `tests/game-step-equivalence.test.ts` / `通常・2人・HARROWの波`
  3. `tests/game-step-equivalence.test.ts` / `通常・全種を直接配置`
  4. `tests/game-step-equivalence.test.ts` / `通常・高低差・全種を直接配置`
  5. `tests/game-step-equivalence.test.ts` / `通常・洞窟・全種を直接配置`
- 本番ビルド `npm run build:production`: 合格。既存のチャンクサイズ警告・`new URL('./assets/', import.meta.url)` の解決警告が出たが、ビルドは成功。

## 現在の状態

## Step 4 PR

- PR: [#473 生存モード専用武器の表示名を変更](https://github.com/futsalife24-bot/swarm-front/pull/473)
- base: `main`（`f675609aacd7e2186a3b40a503a56c8aaf51f226`）
- head: `feat/survival-weapon-rename`（`07c652463ee2ec3ee081b2134be6b4c3ef773996`）
- GitHubの照合結果: mergeable。

## 現在の状態

- PR作成まで完了。次は main へマージし、マージ済み main で検証と本番デプロイを実施する。

## 続行ブリーフによる採用・公開

- 2026-11-27 02:59 +09:00。`brief2.md` と既存の作業記録を UTF-8 で確認。指定クローンの `feat/foundry-zero-leap-windup` は `cc295aa8` で開始時点に未コミット差分なし。動作候補は `12bc978e`。実行モデル ID・推論設定は未確認。
- コーディネーターの採用判断を受領。0.9〜1.3秒は深い沈み込みから離陸姿勢へつなぐ承認済み設計。飛行・回復のキーポーズは v3 とベイク誤差の範囲で一致し、1.3秒以降の1,807サンプルはバイト単位で一致するとの照合結果を確認し、支給 v4 を採用した。
- 始動直後の一時上昇は直前の姿勢から移行する既存のブレンドによる既存挙動として記録済み。支給 v4 の Leap クリップ自体は開始時から沈む。続行工程でコードの数値は一切変更していない。
- `origin/main` の `ad7fe8cf` と PR #486 の基点が一致。GitHub上で必須チェック・保護ルールの指定はなく、候補は競合なし。基点からのコード差分は GLB と会敵映像の参照だけで、戦闘ロジック・ゲームの数値・テストの差分は0件。
- 収録マニフェストと確認画像は実装PR #486 に含まれる。最適化済み v4 と会敵映像の SHA-256 はマニフェストと一致。公開後に PR #483 と同様の記録PRへ検証結果をまとめる。
- 2026-11-27 03:03 +09:00。[PR #486](https://github.com/futsalife24-bot/swarm-front/pull/486) の本文に採用判断を追記して Ready に変更。通常マージのコミットは `1bc3405a0255689e116fabb63c2535c8d3968009`、採用記録を含む PR HEAD は `7481e02c272f653395d048504f9370cd7772b510`。ローカル main と origin/main の一致、候補からの実装・テスト・収録証拠の追加差分0件を確認。
- 2026-11-27 03:04 +09:00。マージ済み main で `npm run typecheck` が成功。全単体テストを開始した。
- 2026-11-27 03:09 +09:00。マージ済み main の全単体は218ファイル、2,307件中2,302件合格。失敗は既知の5件のみ、実行エラー0件。
  1. `tests/encounter-film-assets.test.ts` の配信モデルと収録記録の比較（HARROW のみ）。
  2. `tests/game-step-equivalence.test.ts` の通常・2人・HARROWの波。
  3. 同テストの通常・全種を直接配置。
  4. 同テストの通常・高低差・全種を直接配置。
  5. 同テストの通常・洞窟・全種を直接配置。
- 2026-11-27 03:09 +09:00。踏みつけ24件、構造体モーション21件、エネミーレポートのモーション15件がすべて合格。全件の結果は親フォルダーの `evidence/merge-unit.json` と `evidence/merge-unit.log`。
- 2026-11-27 03:10 +09:00。同コミットの `npm run build:production` が成功。`dist` の最適化済み v4 は候補と同じ SHA-256 `f5d2ae50a587d23f8f6c45b250e44fcbcf1a942d0e8242d0eed6be51e8fc8b67`。生成済み JavaScript に公開ソース SHA と v4・会敵映像の版付きURLを確認。
- 2026-11-27 03:10 +09:00。`wrangler.production.jsonc` を使う `wrangler deploy --dry-run` が成功。型・単体・本番ビルド・dry-run の順で確認した。
- 2026-11-27 03:11 +09:00。マージ済み main `1bc3405a0255689e116fabb63c2535c8d3968009` を `wrangler.production.jsonc` で既存の本番 Worker にデプロイ。Wrangler が本番 Version `f109c249-cccb-46b6-8b6a-156b3eae9aeb` を返した。稼働版と配信を照合する。
- `wrangler deployments status` で本番 Version `f109c249-cccb-46b6-8b6a-156b3eae9aeb` の100%配信を読み戻した。デプロイの記録は親フォルダーの `evidence/wrangler-deploy.log` と `evidence/wrangler-after-deploy.json`。
- 2026-11-27 03:12 +09:00。[本番](https://swarm-front.melosalife-24.workers.dev/) の `/api/health` は HTTP 200。配信された最適化済み `foundry_zero_motion_v4.glb` は 1946436 bytes、SHA-256 `f5d2ae50a587d23f8f6c45b250e44fcbcf1a942d0e8242d0eed6be51e8fc8b67` で本番ビルドと一致。会敵映像・起動HTML・JS・CSS等を含む配信32ファイルを照合し、生成済み JS のソース SHA も一致。証拠は親フォルダーの `evidence/production-delivery.json`。
- 本番Chromeでタイトル画面と対象ビルドの読み込みを確認。画面例外0件。画像は親フォルダーの `evidence/production-title.png`。
- 2026-11-27 03:13 +09:00。前回分の Windows スケジュール済みタスク `bibi-fz-leap-windup-sol-20261127` を登録解除し、同名の登録が0件になったことを確認。
- 2026-11-27 03:15 +09:00。[公開記録PR #487](https://github.com/futsalife24-bot/swarm-front/pull/487) を作成。`docs/STATE.md` と本記録に採用判断、マージ、公開、配信照合を保存。収録マニフェストと確認画像は実装PR #486 に収録済み。公開の残作業は0件。単体の既知5件は上記のとおり。
