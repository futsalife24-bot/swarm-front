# ロビーのバディの待機モーション

ロビーの34体のうち、待機の動きを持たなかった28体（歩き19・浮遊9）に、立ち止まった時の待機を付ける。
「這う」6体（ワーム・ゲル・ナーガ・ネンドロ・モノリス・スエゾー）は本体のGLBに `Idle` があり、対象外。ロビーではまだ再生していない。

## 置き場所

| もの | 場所 |
|---|---|
| 待機のファイル（骨の名前と動きだけ。形・画像なし） | `public/assets/lobby-buddy-idle/<id>-idle.glb` |
| 振り付け | `scripts/lobby-buddy-idle/motions.mjs` |
| 焼き出し・検査 | `scripts/lobby-buddy-idle/build.mjs`・`check.mjs` |
| 移動⇔待機の切り替え | `src/client/lobby/buddyIdle.js` |

本体の `public/assets/lobby-buddy/*.glb` は読むだけで書き換えない。攻撃モーションなど、本体へクリップを足す作業とファイルが重ならない。骨の名前・並びを変えた時は待機も焼き直す。

## 動きの決まり

- 一周8〜10秒に癖が2つ。`marks` は落ち着いた姿勢の時刻で、1回の立ち止まりで区切りから次の区切りまで（4〜5秒）を1つ見せ、次に止まった時は次の癖を見せる。
- このため、待機を持つ体の立ち止まりは 1.2〜3.2秒 から 4〜5秒 に延びる。
- 足・杖・地面に突いた手は基準の位置に固定し、膝と肘で吸収する。
- 切り替えは歩き0.35秒・浮遊0.5秒。減速に合わせて始め、止まりきる頃に終える。脚の長い体は途中で足が床へ沈むため、測った沈みの半分だけ切り替え中に持ち上げる（`lift`）。
- ほぼ真っすぐな脚は、曲げる向きを前に固定する（`motions.mjs` の `legs` の4つ目の `true`）。
- 端末の「動きを減らす」設定では、待機の最初の姿勢で静止する。
- 本体を先に表示し、待機は後から重ねる。待機を読めなければ従来の動きのまま。

## 直し方

```sh
node scripts/lobby-buddy-idle/build.mjs ham        # 1体だけ焼き直す（引数なしで全部）
node scripts/lobby-buddy-idle/check.mjs ham        # つなぎ目・足の滑り・床への沈み
npx vitest run tests/lobby-buddy-idle.test.ts
```

外したい体は次の5か所を直すと、従来の動きに戻る。

1. `src/client/lobby/buddyCast.js` のその体の `idle:` を消す
2. `public/assets/lobby-buddy-idle/<id>-idle.glb` を消す
3. `scripts/asset-download-catalog.mjs` の件数（28）を減らす
4. `tests/asset-download-manifest.test.ts` と `tests/lobby-buddy-idle.test.ts` の件数（28・19・9）を減らす
5. `scripts/lobby-buddy-idle/motions.mjs` のその体の項目を消す（残すと、焼き直しでファイルが戻る）
