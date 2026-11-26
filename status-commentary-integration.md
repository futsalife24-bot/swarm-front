# ANOMALY解説ボイス 組み込み記録

## 着手 2026-11-26 22:24:42 +09:00

- 指定チェックアウトで、ANOMALY解説ボイスの組み込みからPR・マージ・本番デプロイ・全更新パックの本番照合まで着手。
- 現在のブランチ・HEAD・差分・出荷パックは調査前。最初に実装と素材を照合する。


## 作業ブランチ作成

- Windows / PowerShell 7.6.5。Codex同梱のGitでGitHubの `main` を取得。着手・基点は `cded3d32ad211cd047748771a0fe79833ef99e62`、作業ブランチは `codex/anomaly-commentary`。
- このチェックアウトのGitHubリモート名は `github`。`origin` は旧ローカル接続先で、別worktreeがローカル `main` を使用中のため、取得した `github/main` から直接分岐した。切り替え前のブランチと未追跡の別作業ファイルはそのまま保持した。
- 記録先リポジトリ: https://github.com/futsalife24-bot/swarm-front
- 作業場所: `C:/Users/futsa/bibi-bridge/work/20261123-voice-shop/swarm-front`

## Step 1 調査

- `scripts/build-voice-packs.mjs` と実カタログの出荷声は既存3声 `hiromi / hiyori / yoko`（パック版6）とLMF管制8声 `borus / burou / kabaru / ryua / mogu / raseru / monshitto / nikorasu`（版1）。`ctrl01`〜`ctrl05` は対象外。出荷11声の必要な308 MP3と台本28本のキーをファイル名で照合し、欠落0。
- 現行 `ENEMY_REPORT_ORDER` と `EnemyReportId` は10体。台本の `bastion / calyx / catena / foundry / harrow / leaper / pleat / prism / ray / volley` に対応する。残り18体は現行セーブ・一覧・解放条件に存在しない。
- `openBestiary` は同じ詳細欄で、未遭遇、協力での遭遇のみ、またはソロで対象ステージ未クリアの場合に識別名・詳細を伏せる。解放済みの10体は選択時に `anomaly-*` の既存識別名を再生。`reportIdentification` から `Sound.announce` を使用し、選択設定で引いた管制ボイスの保存済みパックを再生する。
- 管制の定義は `id / set / category / scene / trigger / text / tag / priority / classification / production` 等。既存の `report-*-form` / `report-*-attack` は旧台本の再生未実装行。`enemy-report-intro` と識別名は別行として実装済み。

## Step 2 組み込み方式

- 凍結v3の文面は `src/client/enemy-report-commentary.ts` を正本とし、管制AIの `report` 行・エネミーレポート詳細・パック生成で共用する。28本すべて割り当てる。現行で解放条件のある10体にだけ表示し、残る18体は対応するレポートがゲームに追加されてから配線する。
- ボタンは既存の `Sound.announce` と選択中の管制パックを使う。自動アナウンスの頻度設定に関係なく、手動で選んだ1本を要求する。管制オフ・未保存の場合は既存と同じ無音で、テキストは読める。識別名・導入・敵そのものの声は既存経路を使う。
- パックは各声1ファイルのまま、既存3声を版7、LMF管制8声を版2に進める。Cloudflare Workersは静的ファイル1件25 MiBまで。既存素材を再圧縮せず保持するため、解説のうち容量が収まらないラセル、リュア、モンシットだけ圧縮設定を下げる。既存キー・長さ・音声バイトの完全一致を生成時に検査する。
- 既存版の保存がある端末では「更新」を表示し、旧版の検証済みパックから既存台詞を引き続き読めるようにする。解説には新版が必要。解析の種別は追加しないため `project-hub` の変更は不要。

## Step 3 素材配置

- 308本を声ごとの `assets-src/voice-control-<slug>-v1/` に配置し、元データとSHA-256一致。`git check-ignore` は308/308件、配置後の `git status` に該当原本は0件。
- ラセルのCALYXは今回指定の現行クリップを使用。単体差し替えは同じキーの原本を差し替えて再生成できる。

## Step 3 パック生成完了・Step 4 実装保存

- 全11管制パックに各28件を追加。独立した比較で着手時の目次・キー・長さ・音声5,425件が完全一致し、追加は指定308件のみ。兵士パック6件もカタログと実ファイルに差分なし。
- 最も大きいモンシットは26,183,363バイト（上限26,214,400）。解説の出力は通常64 kbps / 44.1 kHz、ラセルは40 kbps / 22.05 kHz、リュアとモンシットは32 kbps / 22.05 kHz。Cloudflareの上限は [公式仕様](https://developers.cloudflare.com/workers/platform/limits/#static-assets) と同梱Wranglerで確認。
- 新しい台詞28本と凍結台本の文字列が完全一致。現行10体の詳細欄に本文と再生ボタンを配線し、台詞の頻度で手動再生が抑制されないようにした。旧版パックの既存台詞は新版の手動更新まで再生できる。解析イベントの追加0件。
- 型チェックを通過。単体・保存・本番ビルド・Wrangler公開前確認と、横画面のChromeの実レポート検証に進む。
- 事前確認時の本番 Worker は `f449873d-c24f-494e-9932-ca23126c6f35` が100％。着手時の既知失敗の照合元はPR #478マージ後の実行結果。

- 実装・パックをコミット `ca206300` としてGitHubへpush。旧版に対する「更新あり」の表示に合わせ、声を選択したときの案内も「新しい台詞を使うには音声を更新してください」とした。
