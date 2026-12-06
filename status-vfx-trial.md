# エフェクト試用と比較の作業記録

## 0. 道具の確認

- Git: 2.56.0.windows.4（指定された git.exe）
- Node.js: v24.19.0（node --version）
- npm: 11.17.0（指定のランチャーを PATH の先頭に追加し、npm.cmd --version）
- すべて終了コード 0。Windows PowerShell で実行。

## 1. 専用作業ツリー

- GitHub: https://github.com/futsalife24-bot/swarm-front
- 元リポジトリで git fetch origin に成功。起点は origin/main の 5fab6115c09ba318576afc1d99dec86b70dac124。
- 指定のパスとローカル・取得済みリモートの同名ブランチは未作成だった。git worktree add で D:\bibi-bridge\work\vfx-trial-20261129 に codex/vfx-skill-trial-20261129 を作成。
- 元作業ツリーは claude/motion-toggle-balance-20261019。既存の未コミット・未追跡差分を確認し、既存ファイルを書き換えていない。
- 今回の記録・配置・試作・比較結果の保存と push は専用ブランチに限定する。
- 初回 push に成功。origin/codex/vfx-skill-trial-20261129 を上流に設定した。

## 2. スキル導入

- 指定の npx skills add コマンドに成功（CLI 1.9.1、終了コード 0）。手動配置への切り替えは不要。
- 取得元: https://github.com/majidmanzarpour/threejs-game-skills/tree/8cbda8bbfeb9b47b4c683bc32edb9bf04e3e16e2/skills/threejs-aaa-vfx-builder
- 配置: D:\bibi-bridge\work\vfx-trial-20261129\.agents\skills\threejs-aaa-vfx-builder
- .agents/skills/ の直下: threejs-aaa-vfx-builder。スキルは1つ。
- skills-lock.json に取得元を記録。MITライセンス原文はハッシュ対象外の .agents/threejs-aaa-vfx-builder-LICENSE.txt に保存。

- name: threejs-aaa-vfx-builder
- description: "Author AAA real-time Three.js game VFX: combat abilities, spells, weapon fire, melee slashes, explosions, shields, portals, boosts, and environmental FX. Covers 5-beat choreography, anti-circle 3D topology diversity, 2-pass HDR DepthTexture soft particles and contact rims, procedural noise/curl-flowmap atlases, NaN-safe stylized shaders, dynamic trails and fractal lightning, bone-anchored cast/muzzle anticipation, and optical shockwave/heat-haze/lensing/impact-frame post passes. Use when building or upgrading game VFX; not for base hero/world modeling (threejs-aaa-graphics-builder) or core gameplay/hitstop mechanics (threejs-gameplay-systems)."

| 配置ファイル（スターターキット・参照資料を含む） | バイト |
| --- | ---: |
| agents/openai.yaml | 336 |
| assets/vfx-kit/ImpactPostPass.ts | 11512 |
| assets/vfx-kit/index.ts | 172 |
| assets/vfx-kit/ProceduralVfxTextures.ts | 8852 |
| assets/vfx-kit/VfxGeometry.ts | 16483 |
| assets/vfx-kit/VfxShaders.ts | 20328 |
| assets/vfx-kit/VfxTimeline.ts | 2949 |
| references/vfx-architecture.md | 12083 |
| references/vfx-geometry-and-motion.md | 7150 |
| references/vfx-shaders-and-textures.md | 9202 |
| SKILL.md | 8222 |

- 導入のみのコミット ecd72a4058539be57a29d589aa99ad34431983e8 を専用ブランチへ push した。

## 3. 試用対象と現行の挙動

対象は生存モードのライフルで発射する単一属性の氷結弾。根拠は src/shared/front-combat.ts の frontShotVisual と src/client/combat-effects.ts の event、elementImpact、update。呼び出し元は src/client/render.ts。近接弾・火炎・電撃・複合属性・凍結状態そのものは比較範囲外。

- 発生: 発射イベントで銃口に六芒星形の平面フラッシュを約65ms表示。独立した予備動作なし。
- 飛行: 八面体のシアン色の外側に白い芯。描画上の銃口から当たり点方向へ120m/sで進み、レベルに応じて氷の八面体を後方へ放つ。
- 着弾: 実ダメージ付きの命中イベントで共通ピクセル着弾と氷片4個を即時に生成。壁ではショットの終点に氷片4個。対敵の命中イベントは発射イベントより先に届き、表示上の弾の到着は待たない。
- 消滅: 弾は飛行時間の満了で消え、着弾・軌跡の氷片は約300msで薄れて消える。共通ピクセル着弾は約200ms。余韻専用の形はない。

試作は src/vfx/ の独立した変種で、既存と同じ CombatEffects のイベント・更新インターフェースを使う。試用のための描画パスもそこへ隔離し、通常のゲーム入口は変更しない。生存の本体で任意の属性・命中時刻を固定するには成長選択と戦闘進行が必要なので、前後とも同じ一時ハーネスで現行・試作の実コードを実行する。

読んだスキル資料: SKILL.md、vfx-architecture.md、vfx-geometry-and-motion.md、vfx-shaders-and-textures.md、VfxTimeline.ts。決定論的な時間評価、銃口からの吸い込み、非円形の3Dシルエット、インスタンス化、HDRと局所衝撃波を適用する。

- npm ci は成功。allow-scripts は esbuild と workerd の postinstall を警告。両 Windows バイナリを確認（esbuild 11,670,528 バイト、workerd 98,366,464 バイト）。依存の監査出力は中2・高6。依存定義の変更なし。
- 試作用のイベント表示と HDR 描画を src/vfx/ice-trial-combat-effects.ts と src/vfx/ice-trial-composer.ts に作成。ハーネスは .trial-vfx/ で一時実行し、検証後に外す。

## 4. 比較と検証の進捗

- 11ファイルの内容ハッシュを、CLIと同じパス順・改行正規化で再計算し、skills-lock.json と一致を確認。
- npm run typecheck は終了コード0。
- 初回の Vite 比較ページはナビゲーションが30秒でタイムアウト。esbuildで同じハーネスを束ね、ループバック限定の一時HTTP配信へ変更して両版のWebGL描画を確認した。
- 844×390・60Hz、氷結弾1発の初回実測で、待機73、ピーク82→75。試作の閃光はフレーム18と19。前後の着弾と飛行のキャプチャを目視した。密集・壁・空振り・発光なし・別属性も計測中。

- HDRの実測で初稿の飛行芯が氷殻に隠れることを見つけ、芯を先端まで出すよう調整。修正版は飛行の芯21画素、着弾の縁54・7画素がしきい値1.06を超えた。待機、銃口、溜め、持続、余韻の比較フレームは0画素。

- 修正版の型チェックは終了コード0。約440行の試作に、2つの描画バッチ、銃口追従と権威イベントの対応付け、5拍の時間評価、リソース解放、短いHDRポスト処理を含む。ゲーム本体へ結線せず、破片の表示と描画パスを2ファイルに分けた。

- 試作コードのコミット 6ea82c4ce60b8c2bc97ffbd25866af6432fe1fac を専用ブランチへ push した。

- npm run build は成功（既存の大容量チャンク警告あり）。
- 全単体の初回集計は2,352件中2,339成功・既知5失敗・8未実行。front-soldier-roll-motion と front-soldier-shot-aim の beforeAll が既定10秒で時間切れになった。比較・ビルド完了後、同じ制限時間で該当2ファイルを再実行する。

### 前後比較

| 5拍 | 前 | 後 |
| --- | --- | --- |
| 予備動作 | 発射と同時の六芒星フラッシュ | 銃口に氷片3枚が50msで吸い込まれる |
| 予告 | 細い八面体弾と小さな氷の軌跡 | 穂先と長さの違う2枚の側刃。先端の芯が発光 |
| 溜めと着弾 | 即時着弾。飛行と独立 | 到達直前の80msの溜め、約33msの縁の閃光と立体破断。60fpsで2フレーム、30fpsで1フレーム |
| 持続 | 着弾スプライトと4粒の拡散 | 6枚の大きさと傾きの違う立体片が約240msにわたって扇形を保つ |
| 余韻 | 氷片が約300msで透明になり消える | 発光を落とし、破片を310msかけて落下・収縮させる |

- 同じシーン・カメラ・射撃イベントで WebGL の `renderer.info.render.calls` を全フレーム実測。リセットは描画の直前の1回。シャドウ・ポスト処理込み。単発のピークは82→75、6発重複は117→75、発光なし30fpsは67→61、デスクトップは82→76。モバイルの試作分は待機から最大+2、同時刻の前後差で最大+1。予算+20以内。
- ブルームはしきい値1.06、強さ0.34、半径0.27。線形HDRを読み戻し、先端の芯と着弾の縁だけがしきい値を超えたことを採取した8フレームで確認。
- 前後スクリーンショット各8枚、発光なしや別属性の対照を含む補足画像7枚。現行の着弾は `before-single-06.png`、試作の着弾は `after-single-18.png`。同じ時刻の相手側の画像も保存した。左右比較動画は2.9秒、60fps。
- 計測は同一の一時ハーネス `.trial-vfx/scene.ts` と `.trial-vfx/capture.mjs`。esbuild・ループバック配信・Chrome・Playwrightを使用。両版で同じフレームに射撃を入力し、開始前にピクセル着弾アトラスと描画パスを初期化した。設定・計測生データ・再現手順は [比較資料](trial-assets/README.md)。
- 壁では着弾、空振りでは着弾なしを確認した。火炎弾の2組の比較画像と待機・消滅後の画像は前後でバイト一致。ブラウザエラー0件。スマホ実機や生存モードの実戦でのfpsは未測定。

### 全単体テスト

- `npm test` の初回は2,352件中2,339成功、5失敗、8未実行。追加の2ファイルは `tests/front-soldier-roll-motion.test.ts` と `tests/front-soldier-shot-aim.test.ts`。共通の兵士GLBの読込と解析を行う `beforeAll` が既定の10秒を超え、それぞれ4件が未実行。
- 比較とビルド完了後、既定の制限時間のまま2ファイルを再実行し、8件すべて成功。競合した負荷が原因かは未確定。失敗件数の増加は再現しなかった。
- 2回を合わせて **2,347成功、5失敗、未検証0**。既知の失敗ファイルは以下の2件。
  - `tests/encounter-film-assets.test.ts`（1件） HARROWの会敵映像と配信モデルの照合。
  - `tests/game-step-equivalence.test.ts`（4件） 通常2人のHARROW波、通常の全種直接配置、高低差付き全種直接配置、洞窟の全種直接配置の状態スナップショット。
- 失敗名・エラー・再実行の内訳は [unit-tests.json](trial-assets/unit-tests.json)。

### 一時コードの取り外し

- 計測・撮影・HDR読戻しに使用した .trial-vfx/ と中間連番、一時ログを削除し、同パスが存在しないことを確認。比較データ・画像・動画・手順は trial-assets/ に保存。
- 通常のゲームの入口・戦闘・設定・アセットの変更はなし。必要な依存は指定の npm ci で配置し、依存宣言の差分はない。追加スキルは threejs-aaa-vfx-builder のみ。

## 5. 完了まとめ

- 配置先は .agents/skills/threejs-aaa-vfx-builder/。SKILL.md、エージェント情報、スターターキット6件、参照資料3件の計11ファイルを確認した。直下のスキルは指定の1件で、ロックの内容ハッシュと一致。ライセンスは .agents/ 内に同梱した。
- 対象は生存モードの単一属性・氷結ライフル弾。試作は src/vfx/ice-trial-combat-effects.ts、比較用のHDR描画設定は src/vfx/ice-trial-composer.ts。
- (a) 5拍を整理し、80msの溜めの後に、60fpsで2フレーム・30fpsで1フレームの着弾を確認。(b) 単発のピーク82→75、6発重複117→75。モバイル設定で試作の待機比は最大+2。同時刻の増分は最大+1。
- (c) 前後16枚・補足7枚と2.9秒の比較動画を trial-assets/ に保存。(d) 型チェック・ビルド成功。全件と再実行を合わせ単体2,347成功・既知5失敗・未検証0。
- 採用した判断は、本編と独立した描画シーンでの比較、氷結ライフル単体への限定、既存の銃口座標と命中座標の使用。初回の配信タイムアウト、氷殻に隠れていた発光芯、全単体の準備処理2件の時間切れを解消した。スマホ実機と本編実戦の性能は未計測。
- ブランチ codex/vfx-skill-trial-20261129。最終成果物コミット 156d75c0c63bacb57a334fafbca9c766a749c77f を origin に保存。この末尾の報告は、成果物のハッシュを記す作業記録専用の後続コミット。
- 専用作業ツリー D:\bibi-bridge\work\vfx-trial-20261129。元の作業ツリーと他の作業ツリーのファイルに変更なし。PR・main反映・本番デプロイ・git worktree prune は未実施。
- 稼働モデルの具体IDと推論設定は未確認。作業記録の保存先は指定の専用作業ツリー内。

## 2026-12-06 既存の試用結果を再確認

- 指定の Git、Node.js、npm を再実行し、2.56.0.windows.4、v24.19.0、11.17.0 を確認。元リポジトリでの `git fetch origin` 後、指定先と同名ブランチは既存だった。着手時のローカル先端と GitHub 上の `refs/heads/codex/vfx-skill-trial-20261129` は `2d099d1f96fe5cbcb9c00b333dd0e08dced3825c` で一致し、作業ツリーに未コミット差分はなかった。
- 当初の `origin/main` から分岐した既存ツリーを採用し、5拍と計測条件を保存した比較を引き継いだ。スキル1件・11ファイルの配置とサイズ、着弾画像の前後、2.9秒・60fpsの動画、ドローコールとHDRの保存記録、単体の既知5失敗の内訳を照合した。一時計測コード `.trial-vfx/` が存在しないことも確認した。
- この再確認の変更は本記録のみ。描画計測・型チェック・単体全件の数値は上記の試用時の記録を使用。比較の起点を保つため現時点の `origin/main` は取り込まず、専用ブランチ内で完了した。稼働モデルの具体ID・推論設定は未確認。
