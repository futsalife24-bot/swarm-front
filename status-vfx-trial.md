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
