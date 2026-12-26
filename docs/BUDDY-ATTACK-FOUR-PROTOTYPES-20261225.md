# 攻撃モーション候補 4体（ハム・ライガー・ネンドロ・シンリュウ、2026-12-25）

## 2026-12-26 採用案の反映

本人の決定は**ハムA・ライガーA（突進しながら飛びかかる）・シンリュウB・ネンドロ1案**。PRは引き続きDraftで、ゲームはこれらの攻撃クリップをまだ再生しない。今回の独立監査は未実施。マージ・公開はしていない。

- ハム `Attack_StepCross_Prototype` とネンドロ `Attack_ClayHammer_Prototype` は初期AのGLBとバイト単位で同じ。
- ライガー `Attack_ClawRake_Prototype` は初期Aを調整した。初期Aの比較動画では3脚がほぼその場に残り、胴の前進は最大0.09で、本人指定の突進と飛びかかりは読みにくかった。採用Aは助走2歩、低い溜め、全脚を浮かせた前進、右爪の振り下ろしへ変えた。着弾時の胴の前進は0.48、高さは開始時より0.11上。着地後も足を上げて元位置へ戻る。クリップは1.30秒、着弾は0.52秒。
- シンリュウはB `Attack_RearDive_Prototype` に差し替えた。提供された比較用B GLBとSHA-256が一致。着弾で顔とたてがみが画面上で重なる既知の見え方は残る。本人のB選択を優先し、造形や画角は変更していない。
- [採用4体の確認画像](evidence/buddy-attack-four-20261225/attack-four-selected.jpg)と[ライガーAの変更前後の比較動画](evidence/buddy-attack-four-20261225/liger-A-before-after.mp4)を作成した。数値検査は[採用版](evidence/buddy-attack-four-20261225/validation-selected.json)、ゲームと同じGLBローダー・Three.jsでの再生検査は[採用版の実測](evidence/buddy-attack-four-20261225/three-playback-selected.json)へ保存した。

以下は2026-12-25の初期A/B比較の記録。現行のライガーAとシンリュウBの採用状態は上の記述を正とする。

再生成の既定値は採用案。`--variants` では未採用の別案を作り、シンリュウは元のAを出す。

## 初期比較時点の位置づけ

ロビーバディ4体のGLBの末尾に、レビュー用の攻撃クリップを1本ずつ足した候補試作。**ゲームは追加クリップを再生しない**。戦闘判定・能力・通信・保存・ロビーの動きには触れていない。どの動きを採用するかは本人の判断で、マージも公開もしない。

起点は main `ea707806`。先行する [PR #607](https://github.com/futsalife24-bot/swarm-front/pull/607)（ゴーレム・ヘンガー・ワーム）とは対象のGLBもスクリプトも重ならないため、#607の上には積まず main から分けた。クリップの足し方と命名は #607 に合わせた。

型は別モデルのFable 5.2が先に決めた。[裁定と、そこから変えた点](BUDDY-ATTACK-FOUR-RULING-20261225.md)。

## 初期比較の動き

| 体 | GLBに足したクリップ（A） | 溜め終わり / 着弾 / 終わり | 別案（B、GLBには入れていない） |
| --- | --- | --- | --- |
| ハム | `Attack_StepCross_Prototype` 左足を踏み込み、体のひねりで右の拳を突き出す | 0.17 / 0.30 / 0.80秒 | `Attack_HopUppercut_Prototype` しゃがんで両足で跳ね、右拳を突き上げる |
| ライガー | `Attack_ClawRake_Prototype` 後ろへ溜め、右前足を前へ伸ばして振り下ろす | 0.21 / 0.31 / 0.82秒 | `Attack_TwinPounce_Prototype` 後ろ足で立ち上がり、両前足を落とす |
| ネンドロ | `Attack_ClayHammer_Prototype` 粘土のようにつぶれて反り、頭を前へ振り下ろして弾む | 0.26 / 0.40 / 1.05秒 | なし（大きさの違いにしかならないため） |
| シンリュウ | `Attack_SerpentStrike_Prototype` 首をS字に溜めて前へ突き、背中に波が流れる | 0.28 / 0.40 / 1.16秒 | `Attack_RearDive_Prototype` 体を起こして前足を掲げ、角ごと頭を振り下ろす |

- [一覧画像](evidence/buddy-attack-four-20261225/attack-four-sheet.jpg)、[見比べ動画](evidence/buddy-attack-four-20261225/attack-four-review.mp4)（縦画面、音なし。ふつうの速さ2回と4分の1の速さ1回）。

## 作り方

- `scripts/build-lobby-buddy-attack-four.py` が起点commitのGLBを読み、末尾へ動きだけを足す。標準ライブラリだけで動き、素材の書き出し直しはしない。同じ入力からは同じバイト列になる。
- 着弾などの時刻は `extras` の `impactTimeSeconds` / `anticipationEndSeconds` / `holdEndSeconds`。Three.jsの `AnimationClip` には載らないので、使うときは `gltf.parser.json.animations` から読む。
- ライガーの足は、足先の位置を決めてから関節の角度を逆算している。ハムの足はもともと腿と別の骨なので、腿が足を向き続けるようにした。
- ネンドロは41本の骨が親子になっていないため、1本の曲がる柱として全部の骨の位置を計算している。追加量が他より大きい（約90 KB）のはこのため。

## 検査

結果の数値は [validation.json](evidence/buddy-attack-four-20261225/validation.json)（A）、[validation-variants.json](evidence/buddy-attack-four-20261225/validation-variants.json)（B）、[three-playback.json](evidence/buddy-attack-four-20261225/three-playback.json)、[silhouette.json](evidence/buddy-attack-four-20261225/silhouette.json)。

- **元データ**: 元のバイナリ領域がそのまま先頭に残り、ノード・メッシュ・スキン・材質・画像・既存クリップの記述も一致。
- **接地と床**: 全頂点を毎秒60回計算。踏ん張る足のずれ、床への沈み、1コマの移動量が基準内。踏ん張る足を指定したのはハムA・ライガーA/B・ネンドロだけ。ハムBは両足で跳ね、シンリュウは浮いているので、床への沈みだけを見ている。
- **部位の重なり**: ぶつかりやすい組を選んで計算し、始めの姿勢より身長の3%を超えて深く入り込まないことを合否に入れた。最大はハムAの頭と右の上腕（始め0.105、最大0.124。単位はモデルの長さ）。この計算は、たてがみのように開いた形では少なめに出るため、下の監査の計算でも確かめた。全部の部位の総当たりではない。シンリュウのひげや布は対象外で、目で見て確認した。
- **ゲームの読込器**: `src/client/gltf-loader.ts` と Three.js 0.185.1 の `AnimationMixer` でA案4体を再生。元の姿勢に戻り、移動クリップとの切り替え（0.10秒で入り0.15秒で戻る）でも1コマの変化が上限内。ロビーは名前でクリップを選ぶ（`src/client/lobby/scene.js`）ため、これまでの動きも変わらない。
- **輪郭**: 溜めと着弾の形の重なり率。測定に使った道具はこのPRに入れていない。
- **全体**: 型検査、配布ビルド、最新main（#598を含む `47a7e03b`）を取り込んだ先端で全試験2,745件が成功。

## 独立監査（Fable 5.2）

制作者とは別に、元データの不変性と全頂点の動きを自作の計算で確かめ、正面・背面・上も含む約150枚を見て判定した。

- **結果**: 本人に見せるのを止める欠陥はなし。7本とも維持または小さな直し。
- **直した点**: ハムAの出だしの急な動き、左腕が頬に当たる点、あごが右の上腕に入る点。ライガーAの前足の付け根がたてがみに埋まる点と、溜めより打ち込みが遅い点。検査には、見落としていた部位の組と重なりの合否、切り替え時の上限、Three.jsと同じ回転の補間を加えた。
- **再監査**: 1回目の直しは「まだ足りない」との判定。もう一度直し、監査側の計算で測り直した。ライガーの前足の付け根がたてがみに入る割合は57%から7%へ下がり、始めの姿勢の4%や今の歩き（4%）に近い。ハムは左腕と頬、あごと右腕のどちらも、始めの姿勢より深く入らない（あごと右腕は打ち終わりの戻りで一時的に0.091、始めは0.081）。2回目の直しの後の見た目は制作者が確認し、3回目の監査はしていない。
- **監査の推し**: ハムはB（形がはっきり変わる）、ライガーはB（小さい画面でも立ち上がりが読める）、シンリュウはA（着弾で顔が見える）。
- **残る見た目の癖**: ハムAは7本の中で形の変化が一番小さい。シンリュウBは着弾で顔がたてがみに隠れる。シンリュウAは体ごと前へ0.7ほど出て戻るので、使うときに敵との間合いを見る必要がある。

## 未確認

- 実機のスマホ、ロビーや戦闘の実画面での再生、低い性能の端末での重さ。
- 敵や床との位置合わせ、命中の判定・効果・音との同期。
- 初期比較時点では別案（B）をGLBに入れていなかった。現在はシンリュウBを採用済み。

## 作り直し方

```powershell
python scripts/build-lobby-buddy-attack-four.py . public/assets/lobby-buddy --base-commit 219fa40f
python scripts/check-buddy-attack-four.py . public/assets/lobby-buddy 219fa40f docs/evidence/buddy-attack-four-20261225/validation-selected.json
# 別端末で npm run dev -- --port 5190
node scripts/verify-buddy-attack-four-three.mjs http://127.0.0.1:5190 docs/evidence/buddy-attack-four-20261225/three-playback-selected.json
node scripts/record-buddy-attack-selected.mjs http://127.0.0.1:5190 docs/evidence/buddy-attack-four-20261225 81f91f784d3f6289b11c847e592db6a0b7064094
```
