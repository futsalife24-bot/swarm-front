// ロビーのバディの「移動 ⇔ 待機」の切り替え。
// 待機は本体モデルと別の小さなGLB（骨の名前と動きだけ）で、立ち止まる間だけ重ねる。

// 待機を持つバディは、癖が見える長さだけ立ち止まる（秒）。
export const BUDDY_IDLE_PAUSE = { min: 4, max: 7.5 };
// 止まりきる少し前から待機へ移り始める（減速の残り具合）。
const SETTLE_RAMP = 0.5;

/** 徘徊の状態から、いま待機を見せる場面かどうかを決める。 */
export function buddyStanding(wander) {
  return wander.pause > 0 || (wander.braking && wander.ramp < SETTLE_RAMP);
}

/**
 * 移動の動きに待機を重ねる。still は「動きを減らす」設定用で、待機の最初の姿勢のまま動かさない。
 * 待機の再生位置は歩いている間は止め、次に立ち止まった時に続きから見せる。
 */
export function createBuddyIdle(mixer, moveAction, idleClip, { fade = 0.35 } = {}) {
  const idleAction = mixer.clipAction(idleClip);
  const state = { blend: 1, weight: 1 };
  const apply = () => {
    const x = state.blend;
    state.weight = x * x * (3 - 2 * x);
    idleAction.setEffectiveWeight(state.weight);
    idleAction.timeScale = state.weight > 0 ? 1 : 0;
    moveAction.setEffectiveWeight(1 - state.weight);
  };
  idleAction.play();
  apply();
  return {
    state,
    action: idleAction,
    step(dt, standing) {
      const change = dt / fade;
      state.blend = Math.max(0, Math.min(1, state.blend + (standing ? change : -change)));
      apply();
      return state.weight;
    },
  };
}
