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
