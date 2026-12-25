// ロビーのバディの「移動 ⇔ 待機」の切り替え。
// 待機は本体モデルと別の小さなGLB（骨の名前と動きだけ）で、立ち止まる間だけ重ねる。
// 待機は「落ち着いた姿勢 → 癖 → 落ち着いた姿勢」の区切り（userData.marks）を持ち、
// 1回の立ち止まりで癖を1つ見せ、次に止まった時は次の癖を見せる。

// settle は待機へ移り始める時期（減速の残り具合。1なら減速と同時、0.5なら半ば）。
// どちらも、止まりきる頃に待機へ移り終わる長さにしてある。
export const BUDDY_IDLE_BLEND = {
  walk: { fade: 0.35, settle: 0.5 },
  float: { fade: 0.5, settle: 0.95 },
};

/** 徘徊の状態から、いま待機を見せる場面かどうかを決める。 */
export function buddyStanding(wander, settle = BUDDY_IDLE_BLEND.walk.settle) {
  return wander.pause > 0 || (wander.braking && wander.ramp < settle);
}

/** 移動の動きに待機を重ねる。作った直後は待機の最初の姿勢。 */
export function createBuddyIdle(mixer, moveAction, idleClip, { fade = BUDDY_IDLE_BLEND.walk.fade } = {}) {
  const idleAction = mixer.clipAction(idleClip);
  const marks = idleClip.userData?.marks ?? [0];
  const state = { blend: 1, weight: 1, habit: 0, shown: 0 };
  const length = (habit) => (marks[habit + 1] ?? idleClip.duration) - marks[habit];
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
    /** いまの癖を見せ終えて、次の区切りで歩き出すまでの残り（秒）。 */
    get pause() {
      return Math.max(0.1, length(state.habit) - state.shown);
    },
    /**
     * 切り替えの途中だけ体を持ち上げる量（モデル単位）。脚の曲がり具合が違う2つの姿勢を
     * 混ぜると足が床へ沈む体があるため、焼き出し時に測った分の半分を足す。
     */
    get lift() {
      return (idleClip.userData?.lift ?? 0) * 4 * state.weight * (1 - state.weight);
    },
    /**
     * 読み込みが終わった時、移動の姿勢から始める。前の体が立ち止まっている間に替えた時は、
     * 休止をこの体の癖の長さに合わせ直し、最初の癖を途中で切らない。
     */
    startMoving(wander) {
      state.blend = 0;
      apply();
      if (wander?.pause > 0) wander.pause = this.pause;
    },
    step(dt, standing) {
      const before = state.blend;
      const change = dt / fade;
      state.blend = Math.max(0, Math.min(1, before + (standing ? change : -change)));
      if (standing && before === 0) {
        idleAction.time = marks[state.habit];
        state.shown = 0;
      }
      if (standing) state.shown += dt;
      // 見せ終わった癖だけ次へ進める。短く途切れた時は、次に同じ癖をやり直す。
      if (!standing && before > 0 && state.blend === 0) {
        if (state.shown > length(state.habit) * 0.7) state.habit = (state.habit + 1) % marks.length;
        state.shown = 0;
      }
      apply();
      return state.weight;
    },
  };
}
