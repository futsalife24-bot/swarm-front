// 床への沈みの測定。焼き出し（持ち上げ量の決定）と検査の両方で使う。
import * as THREE from "three";
import { createBuddyIdle } from "../../src/client/lobby/buddyIdle.js";

/** 皮膚変形後の最下点。足裏は細かいので、低い位置の頂点は全部見る。 */
export function lowest(scene, step = 3) {
  scene.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let low = Infinity;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.isSkinnedMesh) o.skeleton.update();
    const count = o.geometry.attributes.position.count;
    for (let i = 0; i < count; i += step) {
      o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
      if (v.y < low) low = v.y;
    }
  });
  return low;
}

/**
 * 歩き⇔待機の切り替え中の最下点。歩きの8つの位相 × 癖の入りと出を、ロビーと同じ部品で混ぜる。
 * 切り替え中だけの持ち上げ（lift）も含めて測る。
 */
export function crossfadeLow(scene, move, idle, genre) {
  const marks = idle.userData.marks;
  const fade = genre === "float" ? 0.7 : 0.35;
  let low = Infinity;
  for (let phase = 0; phase < 8; phase++) {
    const mixer = new THREE.AnimationMixer(scene);
    const action = mixer.clipAction(move);
    action.play();
    action.time = (move.duration * phase) / 8;
    const control = createBuddyIdle(mixer, action, idle, { fade });
    control.startMoving();
    control.state.habit = phase % marks.length;
    action.timeScale = 0;
    for (const standing of [true, false]) {
      if (!standing) {
        control.step(control.pause, true);
        mixer.update(control.pause - fade);
      }
      for (let i = 0; i < 3; i++) {
        control.step(fade / 4, standing);
        mixer.update(fade / 4);
        low = Math.min(low, lowest(scene, 7) + control.lift);
      }
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
  }
  return low;
}
