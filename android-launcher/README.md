# SWARM FRONT.

Android 9 以降のスマートフォンと通常版 Chrome を想定した、SWARM FRONT の独立した入口。アプリの識別名は `com.melosalife24.swarmfront.launcher`。マニフェストの古い登録は書き換えない。利用者が従来の入口を残したまま新しいアイコンを選べるようにする。ゲーム本体やセーブを APK に入れず、同じ Android ユーザー・同じ Chrome プロフィールから [本番のトップ](https://swarm-front.melosalife-24.workers.dev/) を開く。

## 起動と保存の扱い

- [Android の設定](src/main/AndroidManifest.xml)はホーム起動だけを宣言する。外部リンクを横取りする登録は追加しない。アプリ内の待機画面から横向きを要求し、[現行 PWA の絵柄](../public/manifest.webmanifest)をビルド時に取り込む。
- [起動処理](src/main/java/com/melosalife24/swarmfront/launcher/LaunchActivity.java)は通常版 Chrome に接続し、サイトとアプリの関係を確認する。成功した同じセッションでルート `/` を Trusted Web Activity として横向き・全画面で開く。外部から渡された URL や既存の `/front` は使わない。Chrome 側でも認証と表示制御が行われる。[Chrome 公式](https://developer.chrome.com/docs/android/trusted-web-activity/quick-start)
- 認証後は Chrome と接続を保ち、対応ブラウザーには[公開ロゴ](src/main/java/com/melosalife24/swarmfront/launcher/LaunchArtwork.java)を起動画面用に渡す。共有範囲は[ロゴ専用のキャッシュ](src/main/res/xml/art.xml)に限定する。非対応・転送失敗時も認証済みの起動先は変えない。切り替え中に Chrome の URL 欄が一瞬見えることがある。[関連する Chrome 側の報告](https://github.com/GoogleChrome/android-browser-helper/issues/624)
- Chrome が使えない場合、認証不成立、応答待ちが15秒を超えた場合は再試行を案内する。そのまま待ってもゲームは開かない。認証を省略する設定や別ブラウザーへの自動切り替えは行わない。アプリを離れると照合を中止し、古い応答を無視する。
- アプリ自体はセーブに触れない。[既存の保存処理](../src/client/progression-save.ts)が Chrome 内の同じサイトの `swarm-front-shared-progress-v3` を使う。仕事用プロフィール、別ブラウザー、別ドメインでは共有を前提にできない。旧入口と新入口は交互に開く。既存データが見えない場合は先に進まず、プロフィールと起動先を点検する。アンインストール、データの消去、上書きによる復旧は行わない。
- ゲーム開始操作は従来どおり。タイトルが出るまでの向きと固定のサイト名バーが確認対象。OS の初回案内、Chrome の一時通知、外部サイトでの表示、機種依存の余白は区別する。[Android 16 の画面方向の制約](https://developer.android.com/about/versions/16/behavior-changes-16)もあるため、大画面・分割表示・すべての端末での固定は保証しない。

## ローカルビルドと照合

JDK 17、Android SDK Platform 36、Build Tools 35.0.0、リポジトリの Node.js 環境を使う。Windows で `JAVA_HOME` と `ANDROID_HOME` を設定し、JDK の `bin` を PATH に含めておく。リポジトリ直下から実行する。サイトは履歴のある Git チェックアウトと `npm ci` 済みの環境を使う。

```powershell
.\android-launcher\gradlew.bat -p android-launcher assembleRelease bundleRelease lintRelease
npm run build:production
```

出力先は `android-launcher/build/outputs` 以下の `apk/release` と `bundle/release`。どちらも未署名。APK のみを直接配布する場合は、許可された署名環境で確認済みのファイルを [apksigner](https://developer.android.com/tools/apksigner) で署名し、別の場所に保存する。署名後は内容を編集しない。正式鍵と解除情報はビルド工程・Git・チャット・配信用ディレクトリから隔離する。検証用署名を本番サイトに追加しない。

```powershell
node android-launcher/check-release.mjs "署名済みAPKの絶対パス"
```

[照合スクリプト](check-release.mjs)は署名、識別名、表示名（末尾は半角ピリオド）、アプリ内のサイト、横向き指定、[サイト側の許可リスト](../public/.well-known/assetlinks.json)を照合する。さらに本番用の静的配信設定と実際の `dist` をローカルで使い、通常の照会と画面遷移の両方で JSON がそのまま届くかを検査する。静的配信から外れた場合は失敗させる。外部の本番サイトには接続しない。

## 公開を別途承認された後の順序

1. 署名鍵の復旧手段を確保し、別の安全な環境で公開証明書が一致することを確かめる。鍵紛失時に同じ署名で更新できなくなるため、PC と同じ Windows ユーザーでの復号だけに依存しない。アプリの版番号は更新ごとに上げる。
2. サイトの連携ファイルを先に反映する。[連携ファイル](https://swarm-front.melosalife-24.workers.dev/.well-known/assetlinks.json) が認証不要、転送なし、HTTP 200、`application/json` で、配布 APK の署名証明書と一致することを確認する。HTML の代替応答は失敗。[Android 公式の連携ファイル仕様](https://developer.android.com/training/app-links/configure-assetlinks)
3. 配布の前に、許可された試験専用の実機とテストデータだけで確認する。旧入口を残し、旧入口を閉じてから新しいアイコンを使う。Chrome とアプリの完全終了から3回起動し、タップ前にタイトルの向き、固定バー、アイコン、セーブの一致を記録する。旧→新→旧でテスト進行が読み書きでき、ロビー・基地・復帰の経路でも固定バーが戻らないかを見る。データが違う場合は進行させない。未確認の間は案内や配布を保留する。
4. Google Play も使う場合、直接配布版から上書き更新を続けるには同じアプリ識別名・同じアプリ署名鍵を使う方針で初回の Play アプリ署名を設定し、より大きい版番号で試す。アップロード鍵と端末に届くアプリ署名鍵を区別する。Play で署名された APK の証明書、当時の配布要件と利用者の更新経路を改めて確認する。[Android 公式の署名手順](https://developer.android.com/studio/publish/app-signing)・[Google Play の対象 API 要件](https://support.google.com/googleplay/android-developer/answer/11926878?hl=ja)
