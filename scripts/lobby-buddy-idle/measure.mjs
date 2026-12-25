// 床への沈みの測定。焼き出し（持ち上げ量の決定）と検査の両方で使う。
import * as THREE from "three";
import { BUDDY_IDLE_BLEND, createBuddyIdle } from "../../src/client/lobby/buddyIdle.js";

/** 皮膚変形後の最下点を測る関数を作る。いまの姿勢で下から4割にある頂点だけを見る。 */
export function lowestMeter(scene, height, step = 2) {
  const v = new THREE.Vector3();
  const read = (o, i) => o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).y;
  const refresh = () => {
    scene.updateMatrixWorld(true);
    scene.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.update(); });
  };
  refresh();
  const all = [];
  let floor = Infinity;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    for (let i = 0; i < o.geometry.attributes.position.count; i += step) {
      const y = read(o, i);
      floor = Math.min(floor, y);
      all.push([o, i, y]);
    }
  });
  const near = all.filter((entry) => entry[2] < floor + height * 0.4);
  return () => {
    refresh();
    let low = Infinity;
    for (const [o, i] of near) low = Math.min(low, read(o, i));
    return low;
  };
}

/**
 * 移動⇔待機の切り替え中の最下点。移動の各位相 × すべての癖 × 入りと出を、
 * ロビーと同じ部品で混ぜる。切り替え中だけの持ち上げ（lift）も含めて測る。
 */
export function crossfadeLow(scene, move, idle, genre, lowest, phases = 8) {
  const { fade } = BUDDY_IDLE_BLEND[genre];
  const steps = 6;
  let low = Infinity;
  for (let habit = 0; habit < idle.userData.marks.length; habit++) {
    for (let phase = 0; phase < phases; phase++) {
      const mixer = new THREE.AnimationMixer(scene);
      const action = mixer.clipAction(move);
      action.play();
      action.time = (move.duration * phase) / phases;
      const control = createBuddyIdle(mixer, action, idle, { fade });
      control.startMoving();
      control.state.habit = habit;
      action.timeScale = 0;
      for (const standing of [true, false]) {
        if (!standing) {
          const rest = control.pause;
          control.step(rest, true);
          mixer.update(rest);
        }
        for (let i = 1; i < steps; i++) {
          control.step(fade / steps, standing);
          mixer.update(fade / steps);
          low = Math.min(low, lowest() + control.lift);
        }
      }
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
    }
  }
  return low;
}
