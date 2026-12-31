# ロビーバディ攻撃モーションの代表試作（2026-12-25）

## 位置づけ

既存34体のGLBを実測した結果、歩行19・浮遊9・這行6、スキンあり31・なし3。攻撃名のアニメーションクリップは0件だった。[全34体のリグ実測一覧](evidence/buddy-attack-prototype-20261225/rig-inventory.json)では、歩行19体中11体が静止用クリップを持たず、Walkから接地姿勢を選ぶ必要がある。[34体の材質付き姿勢一覧](evidence/buddy-attack-prototype-20261225/roster-contact-sheet.png)もChromeで全件のGLBを読んで保存した。現行の戦闘バディは `src/client/buddy-assets.ts` の7体で、ロビー34体を戦闘へ一括登録する仕様は未確定。このPRは、骨格の異なる3体に攻撃姿勢を追加できるか確かめる**候補試作**で、戦闘判定・能力・ロビー再生・保存・通信へ接続しない。

本人は型設計と監査をOpus 5.6、量産をAstraへ指定した。Claude Code 2.1.358のOpus呼出しは認証期限切れで入力0・費用0のまま失敗し、PCのClaudeアプリもComputer Useから利用不可だった。したがって、型裁定・独立監査・31体の量産は未実施。下表は採用を決めるための実測用試作であり、味の決定ではない。

## 代表3体

| 体 | 追加クリップ | 動きの候補 | 動作データ増分 |
| --- | --- | --- | ---: |
| ゴーレム | `Attack_HeavyFist_Prototype` | 大きい拳を引いて前へ出し、元へ戻す | 48,904 B |
| ヘンガー | `Attack_RadialPulse_Prototype` | 中心部を脈動させ、外殻を動かして戻す | 8,532 B |
| ワーム | `Attack_HeadLunge_Prototype` | 頭・首を引いて前へ伸ばし、元へ戻す | 34,632 B |

3体とも0.86秒、着弾の目印は0.30秒。足を動かさず、既存の待機・移動クリップと他のメッシュ・画像・スキンを保持する。現行ゲームは追加クリップを選択しないので、攻撃としての実プレイ動作は未確認。

![Blender Workbenchで開始・溜め・着弾・反動・復帰を並べた試作確認図](evidence/buddy-attack-prototype-20261225/contact-sheet.png)

[3体を横に並べた連続動作の無音プレビュー（3秒）](evidence/buddy-attack-prototype-20261225/attack-review.mp4)。左からゴーレム、ヘンガー、ワーム。同じ0.86秒の動作を3回繰り返す。

上の確認図と動画は形状と姿勢を見るための灰色表示。[Chrome＋Three.jsで材質も描画した5姿勢比較図](evidence/buddy-attack-prototype-20261225/three-contact-sheet.png)を追加した。最初の材質付き描画でワームの頭が胴から離れすぎる候補不良を発見し、首・襟・前方胴節との移動差を縮めて再生成した。現行候補でも着弾時の首の伸び方はOpusによる独立目視判断が必要。背面など別角度、攻撃判定との同期、ヒット時の効果と音は未確認。

## 作成と検証

- 起点 `ea707806c020c9deebfa3ddd298e5a5b4a2e0607` のGLBから、`scripts/build-lobby-buddy-attack-prototype.py` で追加クリップだけを生成。元のBIN領域、nodes、meshes、skins、materials、textures、images、既存animationsと各accessorのJSONを照合した。再生成した3ファイルは作業ブランチの成果物とバイト一致。
- `scripts/check-buddy-attack-prototypes.py` で3/3件の構造・不変性検査成功。全トラックの開始・終了姿勢一致、時刻単調増加、有限値、着弾姿勢の変化を確認。詳細は [validation.json](evidence/buddy-attack-prototype-20261225/validation.json)。
- Blender 5.2で3体を実読込し、各5姿勢と各24連続フレームをレンダー。最終候補の開始と復帰の画像は3体ともピクセル一致。連続フレームを並べて見た範囲では急な姿勢の飛びや足元の移動は見えない。ゴーレムの初稿で小さい拳が動いていたのを目視で発見し、大きい拳の骨へ修正。ワームは胴体の一部だけが前へ出た初稿を頭・首の骨へ修正し、材質付き描画で頭の飛び出し過大も修正。ヘンガーは外殻動作を強めた。
- 現行のロビー名簿試験10件、全体型検査、コミット`484c19ed`からの配布ビルド（490モジュール）が成功。さらにローカルVite上のChromeでゲームと同じ`createGltfLoader()`とThree.jsの`AnimationMixer`を使い、最終候補3体の追加クリップを読み込み、着弾姿勢への変化と0.86秒後の復帰、全節点の有限値を確認した。[実測値](evidence/buddy-attack-prototype-20261225/three-playback.json)と再現用の`scripts/verify-buddy-attack-three.mjs`を保存。材質付き描画は`scripts/capture-buddy-attack-three.mjs`で再現できる。ロビーの実画面、低端末性能は未検証。製品側は追加クリップを呼ばない。

再生成例（未改変の起点commitから読み取るため、現ブランチで再実行しても重複しない）:

```powershell
python scripts/build-lobby-buddy-attack-prototype.py . <出力フォルダー> --base-commit ea707806c020c9deebfa3ddd298e5a5b4a2e0607
python scripts/check-buddy-attack-prototypes.py . ea707806c020c9deebfa3ddd298e5a5b4a2e0607 docs/evidence/buddy-attack-prototype-20261225/validation.json
# Viteを別端末で npm run dev -- --port 5190 してから
node scripts/verify-buddy-attack-three.mjs http://127.0.0.1:5190
```

## 次工程

Opusが利用可能になれば、[型設計と独立監査の引継ぎ](BUDDY-ATTACK-OPUS-HANDOFF-20261225.md)に沿って、34体の攻撃型・予備動作・着弾時刻・復帰・移動との切替を先に裁定する。代表3体の独立目視と、連続フレームの交差・接地・シルエット確認を通してから、骨格ごとに残り31体へ広げる。現在の試作をそのまま採用済みとして扱わない。マージ・公開・費用を伴う生成は行わない。
