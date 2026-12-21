# ロビー兵士 M1 歩行・走行 v22

対象は assets-src/lobby-v20b/m1-standard.glb。既存の配信名と展開方法を保つ。6本は通常の19区間の待機列には入らず、徘徊も無効。戦闘側の standard-trooper.ts は別の swarm-soldier.glb を使う。旧徘徊の逆再生・周期定数はこの原本と合わないため、今後有効化する場合は前方−Z、順再生と下表の距離で再検証する。

|指標|歩行 旧→新|走行 旧→新|P10 歩／走|
|---|---:|---:|---:|
|骨盤左右全幅 mm|56→41.44|38→29.26|37.57／26.96|
|骨盤・胸・頭で近似した重心の上下全幅 mm|25.94→32.44|49.21→67.65|37.24／91.82|
|遊脚の膝屈曲最大 °|49.80→55.73|115.20→108.81|61.58／92.77|
|肩帯の水平回旋全幅 °|6.24→9.11|17.26→19.51|19.80／24.45|
|歩隔 mm|132→132|6→64|120／90|
|周期の秒／移動距離 m（維持）|1.0667／1.04|0.7333／1.76|0.9833／1.46、0.7333／2.132|

骨盤50%、胸35%、頭15%の比較用近似。P10 は架空の合成例。装甲を含む質量分布や床反力の実測ではない。肩と骨盤のピーク差を約半周期に保ち、装甲を考慮して回旋・上下動の増加を抑えた。支持脚の高さ・向きを保って膝を解き直し、歩行の前後の足が重なる支持期を残す。独立した母趾骨はない。走行の左右各29 mmの移動は開始・停止の遊脚中に行う。各1.6秒の開始・停止の静止側で補正を消す。定常動作はその場再生。

## 再生成と検証

Python 3.12、NumPy 2.3.5 で確認。リポジトリ直下から未使用の出力名で実行。Gitのバイナリは Python から直接取得する。

~~~sh
python -c "from pathlib import Path; import subprocess; Path('baseline-v20b.glb').open('xb').write(subprocess.check_output(['git','show','e0afa8a207b26f20e4a62d70e16a90b36f4684aa:assets-src/lobby-v20b/m1-standard.glb']))"
python scripts/lobby-gait-v22.py baseline-v20b.glb check-v22.glb
git diff --no-index --exit-code -- check-v22.glb assets-src/lobby-v20b/m1-standard.glb
node scripts/check-lobby-soldier-motion.mjs
~~~

スクリプトはこの原本の配置・単位倍率を前提とする。480 Hzで位置を線形補間し回転を正規化線形補間。靴底2 mm以内の接地で変更による移動差、最低点、定常端の位置差を検査。変更を6本の骨盤位置、脊椎・左右の大腿・下腿・足の回転の計48出力と対応境界値に限定し、他のバイナリ領域とJSON値を照合。指30関節、肩・肘の局所ピボット、屈伸、待機、メッシュ、ウェイト、モーフは同一。

出典は [gait-motion-lab](https://github.com/na-bey/gait-motion-lab) と [解説記事](https://x.com/i/article/2135018709534253056)。MIT、Copyright (c) 2026 Gait Motion contributors。数値知見だけを参照。生成器・BVHは組み込んでいない。
