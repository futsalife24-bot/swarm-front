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
