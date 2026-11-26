# ANOMALY解説ボイス 組み込み記録

## 着手 2026-11-26 22:24:42 +09:00

- 指定チェックアウトで、ANOMALY解説ボイスの組み込みからPR・マージ・本番デプロイ・全更新パックの本番照合まで着手。
- 現在のブランチ・HEAD・差分・出荷パックは調査前。最初に実装と素材を照合する。


## 作業ブランチ作成

- Windows / PowerShell 7.6.5。Codex同梱のGitでGitHubの `main` を取得。着手・基点は `cded3d32ad211cd047748771a0fe79833ef99e62`、作業ブランチは `codex/anomaly-commentary`。
- このチェックアウトのGitHubリモート名は `github`。`origin` は旧ローカル接続先で、別worktreeがローカル `main` を使用中のため、取得した `github/main` から直接分岐した。切り替え前のブランチと未追跡の別作業ファイルはそのまま保持した。
- 記録先リポジトリ: https://github.com/futsalife24-bot/swarm-front
- 作業場所: `C:/Users/futsa/bibi-bridge/work/20261123-voice-shop/swarm-front`
