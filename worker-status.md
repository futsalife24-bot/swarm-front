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
