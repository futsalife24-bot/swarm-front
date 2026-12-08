# PWA横向き全画面（2026-09-13）

## 出撃ページから入れたアプリで横向き案内が毎回出る件（2026-12-08、PR #519）

本人報告（2026-12-08）: マルチタスク画面のアイコンを直すために入れ直した後、アプリを開くたびに縦向き案内（「端末を横向きにしてお楽しみください」）が出る。それまでは自動で横向きになっていた。

### 確認済みの事実
- `front.html`（本番 `/front`、タイトル「SWARM FRONT · 改装版」）には、2026-10-02 の追加以来 `<link rel="manifest">` が無かった（`git log -S 'rel="manifest"'`、本番 `/front` の配信HTMLで確認）。manifest 参照は `index.html`（`/`）だけ。
- 本人のスクリーンショットはタイトル「SWARM FRONT · 改装版」と配信ドメインを表示する上部帯つき。縦向き案内は `src/client/landscape.css` の `@media (orientation: portrait)` だけで表示され、端末の保存（localStorage/IndexedDB/SW）には依存しない。
- PR #519 は `front.html` に `/` と同じ manifest 参照・`mobile-web-app-capable`・apple-touch-icon を加えた。manifest に `id` が無いため、`/` と `/front` のどちらから入れてもアプリIDはオリジンのルート（start_url `/`、fullscreen、landscape）になる。

### 原因（有力な仮説。端末では未確認）
入れ直しが manifest の無い出撃ページ（`/front?solo=1` 等）から行われ、manifest の横向き・全画面設定を持たない登録になったため、OS が起動時に横向きへ回さず、全画面でないため `screen.orientation.lock` も効かず案内に止まった、という説明が画像・配信・Gitの証拠と整合する。本人端末でのインストール元、ホーム画面の登録形式（WebAPK かショートカットか）、起動時の向き固定APIの実際の結果は取得していない。

### 自動横向きの確認範囲
PC（Meloso PC、Chrome 158.0.8127.108）の同等経路で確かめた範囲と、Android 実機でしか分からない範囲を分けて記録する。証拠・スクリプトはジョブフォルダ `D:\bibi-bridge\work\swarm-pwa-gate-20261208\`（第2ラウンド `r2\`、第3ラウンド `r3\`、監査判定 `audit-r2-verdict.md`）。PR #519 のビルドと、その `front.html` から manifest 関連8行だけを除いた「従来版」をローカル配信して切り替えた。

**PC の同等経路で確認済み**（新規の一時プロファイル、開始時の localStorage・SW・Cache・IndexedDB が空）
- 修正版を `/front?solo=1` から登録（CDP の `PWA.install` / `PWA.launch`）: manifest を認識し、アプリID `/`、インストール不可理由なし。起動すると `/` が `display-mode: standalone` の窓で開き（PC Chrome は fullscreen を standalone で扱う）、横長の窓では初回・再起動とも縦向き案内は出ない。
- 従来版で `/` から登録したアプリ（以前の正常な経路に相当）は、修正版への切替後も同じアプリIDで起動し、案内なしで開いた。
- 従来版の `/front?solo=1`（manifest なし）からの登録は CDP では作れなかった（`PWA.install` が失敗）。
- 旧 `/front?solo=1` の URL を直接開く経路（Chrome の `--app`、ショートカット相当。第2ラウンド監査が追加）: 縦長の窓（506×782）では、修正版への切替後も初回・再起動とも案内が残った。第3ラウンドの移行試験でも、従来版で同じ経路を縦長の窓で開くと案内が出ることを再確認した（`r3\evidence\A1-old-icon-portrait-gate.png`）。
- PC では縦長の窓は常に縦向き扱いで、修正版のアプリ窓でも縦長（501×860）にすると案内が出る。`screen.orientation.lock("landscape")` は `NotSupportedError`、manifest の `orientation` も適用されない。このため PC では「縦に持ったまま起動して OS が横向きへ回す」ことを確かめられず、旧 URL 直接起動の案内が修正版で消えるかどうかも PC では判別できない。

**Android 実機でしか分からない範囲（未確認）**
- 修正版の manifest から作ったアイコンを縦持ちで起動したとき、OS が初回・再起動とも横向きへ回すこと（本人の「それまでは自動で横になってた」状態に戻るか）。
- WebAPK の作成・更新。manifest なしで作られた既存アイコン（本人の今のアイコン）が、修正版公開後に manifest を持つ登録へ更新されるかどうか。Chromium は Android で WebAPK とショートカットを区別しており、manifest なしで作られた登録は manifest の追加では自動で切り替わらない可能性がある（資料上の挙動で、実機では未確認）。
- 本人の今のアイコンの登録形式（WebAPK かショートカットか）とインストール元。
- 旧アイコンと新アイコンで同じ保存が見えるかどうか（Chrome タブ・ショートカット・WebAPK 間の保存共有）。ホーム画面アイコン削除時の保存への影響。

### 旧アイコンで案内が残る場合の対応案（本人の受入判断待ち。まだ案内していない）
修正版を公開しても、旧出撃ページ由来の今のアイコンでは案内が残る可能性がある。下の手順は再インストールでもサイトデータ削除でもなく、同じサイトにアイコンを1つ追加するだけで、旧アイコンと元の保存は消さない（「公開後の利用」の方針どおり、再インストールやサイトデータ削除は案内しない）。案内するか、どの文面にするかは本人が決める。

0. 前提: 旧アイコンのアンインストール、ホーム画面からの削除、サイトデータ削除はしない。旧アイコンでも端末を横向きにすれば案内は消えて遊べる（PC で横長の窓にして確認）。旧アイコンと新アイコンは同時に開かず、片方を閉じてからもう片方を開く。
1. 移植可能な控えを書き出す: 旧アイコンを横向きで開き、出撃準備の「戻る」→「基地」→ 右上の ☰ →「設定・操作」→「現在の保存を書き出す」で JSON（`swarm-front-normal.json`）を端末に保存する。元の保存と同じ内容であることを確認済み。現行のゲームにはこの JSON を取り込む機能はないため、控えは保管用（下の 4 で保存が失われた場合の資料）。
2. 新アイコンを追加する: Chrome で `https://swarm-front.melosalife-24.workers.dev/`（`/`）を開き、ホームの「ホーム画面に追加」ボタン（Chrome が追加できると判断した時だけ出る既存ボタン）か Chrome のメニューから追加する。
3. 同じ保存が見えるかを確かめる（上書き前の確認）: 新アイコンから起動し、基地 →「武器一覧」の上部に出るコイン・武装片・素材・育成ポイントと、基地の「武器一覧」カードの所持数（「◯丁を所持」）を、旧アイコンの同じ画面と比べる。全部同じなら同じ保存が見えているので、そのまま新アイコンで遊ぶ（何もコピー・上書きしない）。
4. 見えない場合（新アイコンが別の保存領域で、初期状態の数になっている場合）: 新アイコンでは遊び進めずに、既存のクラウド引き継ぎで復元する。
   - 対象者の条件: 通信できること。旧アイコンでゲームを開いて保存を読めること（保存エラー画面が出ていないこと）。旧アイコンでクラウド保存をまだ作っていない場合は作成できること（作成回数には上限があり、上限時は「作成回数の上限です。翌日お試しください」が出る）。
   - 旧アイコン: 1 と同じ「設定・操作」→「クラウド引き継ぎ」→「クラウド保存を有効にする」（既に有効なら不要）→「同期済み」の表示を確認 →「コードを表示」でコードを控える（コードは本人用の秘密の鍵。他人に渡さない）。
   - 新アイコン: ☰ →「設定・操作」→「クラウド引き継ぎ」→「別端末のコード」にコードを入れる →「入力した保存を確認」。比較画面に「この端末」と「クラウド」のクリア数・武器数・コインと最終同期時刻が並ぶ。クラウド側が旧アイコンの数と一致しない、または迷う場合は「何も変更せず戻る」（何も変わらない）。一致していれば「クラウドを採用」。新アイコンの採用前の保存は端末内の控えキー（`swarm-front-before-cloud-restore-v1`）に残る。
   - 採用後: 新アイコンで 3 の数が旧アイコンと一致することを確かめる。旧アイコンと新アイコンは同じクラウド保存に接続されるため、以後は新アイコンだけで遊ぶ（両方で遊ぶと既存の競合検出により「別端末の更新あり」になる。この競合の動作は今回は試験していない）。
   - クラウド保存を作ると、旧アイコンの保存のうち週間ミッションの記録（`weekly`・`weeklyPending`）と保存の版数（`revision`）がサーバーの確認結果で更新される。進行と武器は変わらないことを確認済み。作成前の厳密な状態は 1 の JSON 控えに残る。
5. 旧アイコンは、新アイコンで保存を確認できた後も残す。消すかどうか、消し方は Android 実機で保存への影響を確かめてから本人が決める。

### 旧版から新版への移行試験（2026-12-08、PC、第3ラウンド）
スクリプト・ログ・画像は `D:\bibi-bridge\work\swarm-pwa-gate-20261208\r3\`（`scripts\migration-check.mjs`、`evidence\migration-check.json|log`、`evidence\*.png`）。結果は 15 項目すべて合格。
- 保存: ゲーム本体の進行関数（`grantResult`・`prepareChoice`・`chooseReward`・`unlockSkill`・`allocate`）で作った、作戦4つクリア・武器11丁（ロック1丁）・コイン520・育成（最大HP 1・照準 1）入りのテスト保存（`r3\scripts\gen-progress-save.r3.ts`）。
- 旧アイコン: 従来版を配信中に、旧 `/front?solo=1` を Chrome の `--app` で開いた窓（プロファイル A）。新アイコン: 修正版を配信中に `/` を `--app` で開いた窓（プロファイル B、A とは別の保存領域）。クラウド API はローカルの実 Worker（`wrangler dev --local`）へ中継し、応答は作っていない。
- 確認した内容: 旧アイコンの縦長の窓で案内が出る／旧アイコンの設定から書き出した JSON が元の保存と一致／旧アイコンでクラウド保存を作成（進行・武器は不変）／新アイコンには旧保存が見えない／新アイコンの比較画面に両方の要約（この端末: クリア 0・武器 3丁・コイン 0、クラウド: クリア 4・武器 11丁・コイン 520）が並ぶ／「何も変更せず戻る」で新アイコンの保存・控え・接続情報が変わらない／「クラウドを採用」後に進行（クリア・ミッション・育成・解放・ポイント・素材・コイン・武装片・戦果）と武器（ID・種類・レア度・性能・効果・数・ロック・装備）が旧アイコンと一致し、採用前の保存が控えキーに残る／開き直した新アイコンの基地に「11丁を所持」／移行後も旧アイコンの保存が残る。
- 未実施: Android 実機での同じ試験。JSON 控えからの取り込み（現行のゲームに取り込み機能がない）。

### 公開時の受入条件
根拠: 本人の判断（2026-12-08 23:33）。第2ラウンド監査の不合格を受けた選択肢のうち「第3ラウンドを出す（復旧の道筋と移行の試験まで作って、監査を通してから公開する）」が選ばれた。
1. PR #519 の第3ラウンド独立監査が合格していること。マージと本番反映は合格の後に行う。
2. 監査の対象に、上記の復旧の道筋（旧アイコン・元の保存を残す手順、同じ保存が見える場合の確認方法、見えない場合のクラウド引き継ぎによる復元）と、旧版から新版への移行試験が含まれていること。
3. 受入の範囲は「PC の同等経路で確認済み」の項目。「Android 実機でしか分からない範囲」は未確認のまま残り、公開で解決したとは扱わない。本人判断の文面は実機確認を公開の条件に含めていない。実機確認を公開の前後どちらで誰が行うか、旧アイコンの利用者へ上の対応案を案内するか・その文面は、本人判断として残す。

## 実機報告による回帰修正（現行、2026-09-13）
ユーザー実機ではPWA起動後にステータスバーが常駐。旧実装はstandalone/minimal-ui/iOSホーム画面起動も全画面と同一視し、必要なrequestFullscreenまで止めていた。実機のdisplay-mode値は未取得だが、この条件では非全画面PWAを全画面に戻せないことをコードで確認。

src/client/landscape.tsで省略条件を実際の(display-mode: fullscreen)またはdocument.fullscreenElementのみに限定。旧manifestのstandalone起動やfullscreen非対応へのフォールバックでは通常タップから全画面に入り、全画面中は再要求しない。manifestのfullscreen/landscape設定は維持。端末の設定更新を待つ間も操作から全画面に入れる。

scripts/check-pwa-fullscreen.mjsの期待値も修正。真のfullscreenでは要求0、その他3条件では最初の操作で要求1回・全画面中の画面移動で追加なし・解除後射撃で合計2回。前回の「全条件で要求0」検証は非全画面の見落としであり、実機改善の証明になっていなかった。

今回差分: dist-validation/pwa-fullscreen/regression.patch。branch/base/headは下記から変更なし、既存差分保持。実機確認は未実施。DOM全画面が必要な端末では切り替え案内が出る可能性は残る。

回帰修正版を公開済み: Version 7be0b569-3739-4c79-9a88-d1ee27c786d2。型/client build/Worker dry-run、修正したPWA4表示条件、実Chrome全画面開始・解除後復帰が成功。公開版でも4条件の操作/復帰、実SWのmanifest更新とオフライン起動成功。配信HTML/JS/CSS/manifest/sw一致・health正常。証拠: dist-validation/pwa-fullscreen/checks.json、published.json、regression-release.json。これらの4表示条件はエミュレーションであり、Android/iOS実機のバー非表示の成功証明ではない。

以下は前回公開の履歴（standalone等を抑止した記述は上記で訂正）。

実装・ローカル検証完了。初回deployは自動承認レビューが今回の公開明示承認不足として拒否。その後ユーザーの「承認します」を受けて既存Workerへ公開済み。

## 変更
- public/manifest.webmanifest: displayをstandaloneからfullscreenへ。orientation: landscapeと既存start_url/scopeを維持。
- src/client/landscape.ts: display-modeのfullscreen/standalone/minimal-uiとiOS navigator.standaloneを判定し、アプリのウィンドウではrequestFullscreenを呼ばない。PWA全画面ではdocument.fullscreenElementがnullでも正常なので、通常操作からDOM全画面へ入り直さない。起動・復帰時の横向きロックは維持。
- public/sw.js: manifestをネットワーク優先・通信失敗時キャッシュへ。以前のstandalone設定がキャッシュに固定されることを防止。保存データの削除なし。
- e2e/pwa.spec.ts: 新displayの期待値へ更新。
- scripts/check-pwa-fullscreen.mjs: 表示条件・操作・復帰・古いmanifestキャッシュ・オフライン起動の検証。

## 検証と証拠
- npm run typecheck、npm run build成功。既存の大きなJS chunk警告あり。
- npm run server:build:production成功。初回sandbox内実行は権限制限で失敗、許可された昇格dry-runで成功。
- node scripts/check-pwa-fullscreen.mjs成功。4表示条件のエミュレーションで武器庫→準備→戦闘→復帰→射撃後のrequestFullscreen呼出し0、横向きlock、ページ例外0。実Service Workerで古いmanifest更新とオフライン起動成功。
- node scripts/check-fullscreen-keep.mjs成功。ブラウザAPI成功/拒否条件、実Chrome全画面開始・準備/射撃タップ復帰。
- dist-validation/pwa-fullscreen/checks.json、battle.png（目視済み）、tracked.patch、landscape.patch。既存ブラウザ検証はdist-validation/fullscreen-keep/checks.json。
- Android/iOSの実インストール・システムバー・通知の表示は未検証。iOS等のfullscreen/向き固定非対応はWeb側から強制できない。変更済みe2e/pwa.spec.ts自体は未実行、今回の配布版用スクリプトで実SWの起動・キャッシュ更新を確認。

## 公開後の利用
オンラインで起動・一度閉じてホーム画面から起動。既存インストールのmanifest反映には端末側の更新待ちがあり得る。再インストールやサイトデータ削除はセーブ消失の可能性があるため案内しない。通常ブラウザのOS全画面通知を消す変更ではない。

branch: codex/home-armory。base/head: 4186f25f7c9695f95ea897ad182db5f85fac3091。commit/mergeなし。既存の多数の未コミット・未追跡差分を保持。
公開Version: 6fb5a9eb-b657-4db7-acfe-888e6d574874。
公開URL: https://swarm-front.melosalife-24.workers.dev
配信JS/CSS/manifest/swのローカル配布物とのバイト一致・health 200 / ok:trueを確認。証拠: dist-validation/pwa-fullscreen/release.json。公開検証は初回sandboxネットワーク制限により失敗し、許可された昇格で実施。
公開版の4表示条件でも全画面要求0・横向きlock・武器庫/準備/射撃/復帰・ページ例外0、古いmanifest更新、実SWのオフライン起動が成功。証拠: dist-validation/pwa-fullscreen/published.json、published-battle.png。実Android/iOSのインストール後の挙動は引き続き未確認。

参考: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/display
