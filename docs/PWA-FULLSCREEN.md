# PWA横向き全画面（2026-09-13）

## 出撃ページから入れたアプリで横向き案内が毎回出る件（2026-12-08、PR #519）

本人報告（2026-12-08）: マルチタスク画面のアイコンを直すために入れ直した後、アプリを開くたびに縦向き案内（「端末を横向きにしてお楽しみください」）が出る。それまでは自動で横向きになっていた。

### 確認済みの事実
- `front.html`（本番 `/front`、タイトル「SWARM FRONT · 改装版」）には、2026-10-02 の追加以来 `<link rel="manifest">` が無かった（`git log -S 'rel="manifest"'`、本番 `/front` の配信HTMLで確認）。manifest 参照は `index.html`（`/`）だけ。
- 本人のスクリーンショットはタイトル「SWARM FRONT · 改装版」と配信ドメインを表示する上部帯つき。縦向き案内は `src/client/landscape.css` の `@media (orientation: portrait)` だけで表示され、端末の保存（localStorage/IndexedDB/SW）には依存しない。
- PR #519 は `front.html` に `/` と同じ manifest 参照・`mobile-web-app-capable`・apple-touch-icon を加えた。manifest に `id` が無いため、`/` と `/front` のどちらから入れてもアプリIDはオリジンのルート（start_url `/`、fullscreen、landscape）になる。

### 原因（有力な仮説。端末では未確認）
入れ直しが manifest の無い出撃ページ（`/front?solo=1` 等）から行われ、manifest の横向き・全画面設定を持たない登録になったため、OS が起動時に横向きへ回さず、全画面でないため `screen.orientation.lock` も効かず案内に止まった、という説明が画像・配信・Gitの証拠と整合する。本人端末でのインストール元、ホーム画面の登録形式（WebAPK かショートカットか）、起動時の向き固定APIの実際の結果は取得していない。

### PC Chrome での確認（2026-12-08、Meloso PC、Chrome 158.0.8127.108）
証拠・スクリプトはジョブフォルダ `D:\bibi-bridge\work\swarm-pwa-gate-20261208\r2\`（`scripts/pwa-r2-check.mjs`、`evidence/*.json|png|log`）。PR #519 のビルドと、その `front.html` から manifest 関連8行だけを除いた「従来版」をローカル配信して切り替えた。新規の一時プロファイル（開始時の localStorage・SW・Cache・IndexedDB が空）、CDP の `PWA.install` / `PWA.launch` を使い、ゲームへのクリック・タップは送っていない。
- 修正版を `/front?solo=1` から登録: manifest を認識し、アプリID `/`、インストール不可理由なし。登録したアプリを起動すると `/` が `display-mode: standalone` の窓で開き（PC Chrome は fullscreen を standalone で扱う）、初回・再起動とも縦向き案内は出ず、通常のタイトル画面になった。
- 同じアプリ窓を縦長（501×860）にすると案内が出る。PC では `screen.orientation.lock("landscape")` が `NotSupportedError` で、manifest の `orientation` も適用されない。「端末を縦に持ったまま自動で横向きになる」ことは PC では確認できない。
- 従来版で `/` から登録したアプリ（以前の正常な経路に相当）は修正版公開後も同じアプリIDのまま起動し、案内なしで開いた。
- 従来版の `/front?solo=1`（manifest なし）からの登録は、CDP では作れなかった（`PWA.install` が失敗）。manifest なしで作られた既存の登録が修正版公開後にどう振る舞うかは PC で再現できず、未確認。
- 従来版の配信中にブラウザで書いた保存（目印キーとゲームの保存キー）は、修正版の `/` から追加したアプリ窓でもそのまま読めた。何も削除せず、上書きもしていない。

### Android 実機で未確認の範囲
WebAPK の作成・更新、manifest の `orientation` による起動時の回転、manifest なしで作られた既存アイコン（ショートカット等）が修正版公開後に更新されるかどうか、Chrome タブ・ショートカット・WebAPK 間で保存が共有されること、ホーム画面アイコン削除時の保存への影響。ChromiumはAndroidでWebAPKとショートカットを区別しており、manifest なしで作られた登録は manifest の追加では自動で切り替わらない可能性がある（資料上の挙動で、実機では未確認）。

### 既に入っているアイコンへの対応案（本人の受入判断待ち。まだ案内していない）
修正版を公開しても、本人の今のアイコンは直らない可能性が残る。下の手順は再インストールでもサイトデータ削除でもなく、同じサイトにアイコンを1つ追加するだけで、既存のアイコンと保存は消さない。案内するか、どの文面にするかは本人が決める。
1. 旧データの保持: 今のアイコンのアンインストールやサイトデータ削除をしない。
2. 移植可能な形式で書き出す: 今のアプリの設定にある「現在の保存を書き出す」で JSON を保存しておく。クラウド引き継ぎを使っている場合は同期しておく（既存機能。今回の検証では未実行）。
3. 修正版の公開後、Chrome で `https://swarm-front.melosalife-24.workers.dev/` を開き、ホームの追加ボタン（Chrome が追加できると判断した時だけ出る既存ボタン）か Chrome のメニューからアプリを追加する。
4. 上書き前の確認: 新しいアイコンから起動し、武器庫・進行が今と同じに見えることを確かめる。この手順は保存をコピーも上書きもしない（同じサイトの保存を読む）ため、見えない場合はそこで止め、古いアイコンを使い続ける。
5. 古いアイコンは、新しいアイコンで保存を確認できるまで残す。消すかどうか、消し方（ホーム画面から外すだけか）は Android 実機で保存への影響を確かめてから本人が決める。

旧版から新版への移行テストは上記の PC 確認（従来版で書いた保存を修正版のアプリで読めること）まで。Android 実機での同じ確認は未実施。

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
