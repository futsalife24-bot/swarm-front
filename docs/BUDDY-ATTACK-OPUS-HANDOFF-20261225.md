# Opus 5.6への攻撃モーション型設計・独立監査引継ぎ

希望する担当順序：Opus 5.6が型を裁定 → Astraが候補を量産 → 制作者と別のOpus 5.6が実物を監査。本人は味・費用・公開・削除の判断を保持する。現在のOpus接続は認証期限切れで、ここに書く内容は未裁定。

## 読む正本と現物

- 本体：`src/client/lobby/buddyCast.js` の34体名簿、`public/assets/lobby-buddy/*.glb` の現物。[全34体のリグ実測一覧](evidence/buddy-attack-prototype-20261225/rig-inventory.json)は `scripts/inventory-lobby-buddy-rigs.py` で再生成できる。[34体の材質付き姿勢一覧](evidence/buddy-attack-prototype-20261225/roster-contact-sheet.png)はChromeと現行GLB読込器で全34件を実読込し、`scripts/capture-buddy-rig-roster.mjs`で再生成できる。歩行19、浮遊9、這行6。31体がスキンあり、ヘンガー・モッチー・ニャーの3体はスキンなし。既存GLBに攻撃名クリップは0件。歩行19体のうち11体は静止用クリップがなくWalkのみを起点にするため、接地姿勢の選び方が必要。
- 姿勢一覧は各体の`baseClip`を0.25秒地点まで進めた単体描画。ロビーでの倍率・配置・移動や攻撃再生を示すものではない。
- 代表候補：ゴーレム・ヘンガー・ワームの追加クリップ、[灰色の5姿勢比較図](evidence/buddy-attack-prototype-20261225/contact-sheet.png)、[材質付きThree.js比較図](evidence/buddy-attack-prototype-20261225/three-contact-sheet.png)、[連続動作の無音動画](evidence/buddy-attack-prototype-20261225/attack-review.mp4)、[バイナリ不変性の検査](evidence/buddy-attack-prototype-20261225/validation.json)、[Three.jsの読込・再生実測](evidence/buddy-attack-prototype-20261225/three-playback.json)。材質付き描画でワームの頭の飛び出し過大を発見して縮小したが、首の伸び方は独立目視で再判断する。いずれもゲーム接続前の候補。
- ゲーム側は `src/client/buddy-assets.ts` の戦闘バディ7体と、`src/client/lobby/scene.js` のロビー34体で対象が異なる。34体の戦闘能力・攻撃判定を新規に決めない。今回の候補はロビーGLBへの動作追加のみ。

## Opusへ求める裁定

1. 代表3体の動きについて、輪郭・予備動作・着弾の読め方・重み・モデル部位の交差・復帰を実物で確認し、各体を「維持／修正／棄却」で判定。時間0.86秒・着弾目印0.30秒も候補値として扱う。
2. 34体の骨格と現在の移動クリップから、全員一律ではない攻撃動作の型を決める。体ごとに「主に動かす部位／溜め／着弾姿勢／余韻／復帰／避けたい破綻」を1行ずつ示す。特に四足、翼・尾、浮遊、這行、非スキン3体を代表で検査してから量産範囲を広げる。
3. データ契約を決める。クリップ名、着弾時刻の保存位置、移動からの切替、足元・原点の扱い、動きを減らす設定、モデルの読込量の上限を明記する。見た目の移動を当たり判定やサーバー権威の移動と混同しない。
4. Astraの量産後は元の素材と既存動作の不変性、各体の連続フレーム、接地・部位交差・シルエット、実Three.js再生を監査する。自己レビューと独立判定を分ける。

## 裁定前に固定しない事項

攻撃属性・ダメージ・能力、ゲームへの統合、音・VFX、採用の味、費用の掛かる素材生成、マージ・公開はこの候補から導出しない。原画や既存バディの必須要素は `kh-bdeac50c` の存在確認で保持する。
