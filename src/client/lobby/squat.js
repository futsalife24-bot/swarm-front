import { Quaternion, MathUtils, Vector3, LoopOnce } from "three";

const squat = "Lobby_Squat";
const fadeSeconds = 0.32;

export function startSoldierAction(mixer, previous, next) {
  const blend =
    previous &&
    previous !== next &&
    (previous.getClip().name === squat || next.getClip().name === squat);
  if (!blend) mixer.stopAllAction();
  next.reset().setEffectiveWeight(1).setLoop(LoopOnce, 1).play();
  next.clampWhenFinished = true;
  if (blend) next.crossFadeFrom(previous, fadeSeconds, false);
}

// M1 v20b。1.30秒は足を揃えた直立、2.20秒は手を膝に置いた前屈。
// 深く座り込む区間を、踵をつけたまま膝を軽く曲げる2回の屈伸に置換する。
function bendTime(t, duration) {
  const edge = Math.min(t, duration - t);
  if (edge < 1.55) return 1.3 + (0.9 * edge) / 1.55;
  if (edge < 1.65) return 2.2 + (edge - 1.55) * 2.2;
  const phase = (t - 1.65) / (duration - 3.3);
  return 2.42 + 0.37 * Math.abs(Math.sin(phase * Math.PI * 2));
}

// 原本の1.22秒で重心移動が急停止する。手前の0.14秒で再生速度を
// 等減速し、残った直立との差も踏み替えの終端までに消す。
function stepTime(edge) {
  const slowdown = Math.max(0, edge - 0.96);
  return ((edge - slowdown * slowdown / (2 * 0.14)) * 1.3) / 1.1;
}

export function flowingSquatClip(source) {
  const clip = source.clone();
  const base = new Quaternion(),
    step = new Quaternion(),
    bend = new Quaternion();
  const swing = new Quaternion();
  const axis = new Vector3(1, 0, 0);
  for (const [i, track] of clip.tracks.entries()) {
    if (track.times.length <= 2) continue;
    const sample = source.tracks[i].createInterpolant();
    const stride = track.getValueSize();
    const standing = sample.evaluate(1.3).slice();
    const legs = /^(Pelvis|UpperLeg|LowerLeg|Foot)/.test(track.name);
    const arm = /^UpperArm_[LR]\.quaternion$/.test(track.name);
    const rotation = track.name.endsWith(".quaternion");
    if (rotation) base.fromArray(standing).invert();
    for (const [j, t] of track.times.entries()) {
      const offset = j * stride;
      const edge = Math.min(t, clip.duration - t);
      const time = bendTime(t, clip.duration);
      track.values.set(sample.evaluate(time), offset);
      if (track.name === "Head.quaternion") {
        // 軽い屈伸中も視線が正面へ戻らないよう、顎を約10度引く。
        const nod = -0.18 * MathUtils.smoothstep(edge, 0.2, 1.5);
        bend
          .fromArray(track.values, offset)
          .multiply(swing.setFromAxisAngle(axis, nod))
          .toArray(track.values, offset);
      } else if (arm) {
        // 踏み込む膝を手袋が通過する間だけ、上腕を少し前に振る。
        const angle =
          0.12 * (1 - MathUtils.smoothstep(Math.abs(edge - 0.8), 0, 0.37));
        bend
          .fromArray(track.values, offset)
          .multiply(swing.setFromAxisAngle(axis, angle))
          .toArray(track.values, offset);
      }
      if (edge >= 1.1) continue;
      // 閉脚時の直立を基準に、踏み替えと左右の重心移動を前屈に加算する。
      const footwork = sample.evaluate(legs ? stepTime(edge) : 0);
      const weight = legs
        ? 1 - MathUtils.smoothstep(edge, 1.04, 1.1)
        : 1 - MathUtils.smoothstep(edge, 0, 0.45);
      if (rotation) {
        step.fromArray(footwork);
        bend.fromArray(track.values, offset);
        // 大腿は骨盤の前傾を相殺してから、元の踏み替えを適用する。
        if (track.name.startsWith("UpperLeg"))
          step.premultiply(base).premultiply(bend);
        else step.multiply(base).multiply(bend);
        bend.slerp(step, weight).toArray(track.values, offset);
      } else {
        for (let k = 0; k < stride; k++) {
          track.values[offset + k] += weight * (footwork[k] - standing[k]);
        }
      }
      // 前傾と片脚支持の合成で生じる支持足の内滑りと沈みを足首で補正。
      if (track.name === "Foot_L.position") {
        const support =
          MathUtils.smoothstep(edge, 0, 0.7) *
          (1 - MathUtils.smoothstep(edge, 0.63, 0.87));
        track.values[offset] -= 0.021 * support;
        track.values[offset + 1] -= 0.009 * support;
      }
    }
  }
  return clip;
}
