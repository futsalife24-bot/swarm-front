# FOUNDRY ZERO専用バトル曲組み込み 進捗

## 2026-11-26 Step 0 準備

- 作業フォルダー: `C:/Users/futsa/bibi-bridge/work/20261126-fz-bgm/swarm-front`
- clone元: `C:/Users/futsa/Documents/Codex/swarm-release-20261120/swarm-front`
- origin: `https://github.com/futsalife24-bot/swarm-front.git`
- 作業ブランチ: `feat/foundry-zero-bgm`（`origin/main`から作成）
- 開始HEAD: `4bc99d61388233c2d61b024e8a6a77a994ff0ea5`
- ツール確認: git `2.56.0.windows.4`、node `v24.19.0`、npm `11.17.0`、rgは未導入（PowerShellの`Select-String` / `Get-ChildItem`で代替）
- リポジトリ状態: clone直後はclean、未コミット差分なし
- 音源確認予定: `C:/Users/futsa/bibi-bridge/inbox/foundry-zero-boss-battle.mp3`（SHA-256 `2c1e3f53bf03848b6a0999aa535d0d4af40b99528c84391eb05d2526353aa586`）

## 次の作業

- Step 1として、既存BGMの切替、FOUNDRY ZEROの出現判定、会敵イベント、初遭遇演出をコードで確認する。

## 2026-11-26 Step 1 既存実装の確認

- BGM: `src/client/bgm.ts`に1本の`HTMLAudioElement`による再生器がある。戦闘画面は`musicForBattle(world)`でマップ曲（`map-0`〜`map-5`）へ切り替わり、`mapFor(w)`ではなく有効ステージ計画`stageFor(world).map`を使う。ループは`clear`以外で有効、音量は`MediaVolume`へ`level * 0.55`で渡し、既存の全体/BGM音量設定・再生解除・非表示時の一時停止に従う。
- 切替経路: ソロは`src/client/playtest-app.ts`、協力は`src/main.ts`の`setScreen(...)`が`backgroundMusic().setScreen(...)`を呼ぶ。戦闘中に敵が出現しても画面名は変わらないため、現状ではBGM側は再切替しない。
- FOUNDRY ZERO: `Enemy.kind === "boss"`かつ`segments`なしの個体がFOUNDRY ZERO。`boss`でも`segments`ありはCATENA。出現は`src/shared/game.ts`の`beginWave()`が`stageFor(w).waves[w.wave - 1].bosses`へ従い、`form === "crown"`で`spawn(w, "boss", ...)`する。戦闘側は常に`world.enemies`で現在の敵を知れる。
- 会敵イベント: ソロでは`playtest-app.ts`の`encounter()`が未記録の可視敵を選び、`save.encounters`を更新した後、`ANOMALY // FIRST CONTACT`演出を始める。協力側にはこの初遭遇演出がなく、記録だけが`progression-coop.ts`で扱われる。
- 方針: 通常ソロ初回はFOUNDRY ZERO専用曲を初遭遇演出の開始時に切り替え、2回目以降と初遭遇演出のない協力・ANOMALYテストは出現（生存`world.enemies`確認）の瞬間に切り替える。FOUNDRY ZEROが倒れて戦闘が続く時はマップ曲へ戻し、画面遷移時は既存`setScreen`の曲選択を優先する。

## 2026-11-26 Step 2・3 実装

- 音源配置: `public/assets/audio/bgm-v1/foundry-zero.mp3`。既存BGMと同じ`bgm-v1`ディレクトリーの命名・読み込み方式に合わせた。SHA-256は指定値`2c1e3f53bf03848b6a0999aa535d0d4af40b99528c84391eb05d2526353aa586`と一致、容量`2,052,429` bytes。
- 実装: `BackgroundMusic`にFOUNDRY ZERO専用キューを追加した。専用キューは戦闘マップ曲の上書きとして動作し、撃破後は元のマップ曲へ戻る。ループ・音量・ミュート・再生解除・非表示停止は既存BGM機構を使う。
- 初回扱い: ソロ通常戦は初遭遇演出の開始で切替。2回目以降・協力・ANOMALYテストは出現（生存確認）の瞬間に切替。FOUNDRY ZEROがいない・倒れた・画面が戦闘以外へ遷移した時は専用キューを解除する。
- テスト: `tests/bgm.test.ts`にFOUNDRY ZERO判定と切替・復帰・画面遷移のテストを追加した。

## 次の作業

## 2026-11-26 Step 4 検証

- フォーマット: 対象差分ファイルをPrettierで整形し、再確認した。
- 型チェック: `npm run typecheck` 合格。
- 単体テスト: `npm test`は`2,281`件中`2,276`件合格、失敗`5`件。失敗は既知の`tests/encounter-film-assets.test.ts`1件と`tests/game-step-equivalence.test.ts`4件のみで、追加失敗なし。
- BGM対象テスト: `npx vitest run tests/bgm.test.ts` 21件合格。
- 本番ビルド: `npm run build:production` 合格。既存のチャンクサイズ警告と`new URL('./assets/', import.meta.url)`警告のみ。

## 次の作業

## 2026-11-26 Step 5 PR

- 実装コミット: `b58849146139bf990420212af521be55c8b75de0`（`feat: add foundry zero battle music`）
- ブランチpush: `origin/feat/foundry-zero-bgm`へ完了。
- PR: https://github.com/futsalife24-bot/swarm-front/pull/471
- PR確認: mergeable `MERGEABLE` / state `CLEAN`。GitHub上のbranch checksは報告なし。

## 次の作業

## 2026-11-26 Step 5 マージ・本番デプロイ

- マージ: PR #471をmainへマージし、マージコミットは `d617b6c14e50f9816e3b65b9506ad7960f1f45b8`。
- マージ済みmain検証: 型チェック合格。単体テストは`2,281`件中`2,276`件合格で、失敗は既知5件のみ（`encounter-film-assets`1件・`game-step-equivalence`4件）。本番ビルド合格。
- dry-run: `npm run server:build:production` 合格。`dist`627ファイル、アップロード想定`573.53 KiB` / gzip `146.28 KiB`。
- 本番デプロイ: `npx wrangler deploy --config wrangler.production.jsonc` 成功。URL `https://swarm-front.melosalife-24.workers.dev`。
- 本番Version: `872deb9e-ad4a-4a11-b552-09f5077d28fd`。`wrangler deployments list`で100%配信を確認。
- 残課題: 依頼範囲の実装・検証・マージ・本番デプロイは完了。実ブラウザでの音の体感確認は未実施。

## 最終状態

- PR: https://github.com/futsalife24-bot/swarm-front/pull/471
- マージ済みmainコミット: `d617b6c14e50f9816e3b65b9506ad7960f1f45b8`
- 本番Version: `872deb9e-ad4a-4a11-b552-09f5077d28fd`
