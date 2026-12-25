// ロビーのバディ28体の待機モーションの振り付け。
// どの体も「落ち着いた姿勢 → 癖 → 落ち着いた姿勢 → 別の癖」を seconds 秒で一周する。
// marks は落ち着いた姿勢の時刻。1回の立ち止まりで、区切りから次の区切りまでを1つ見せる。
//   癖は区切りの0.4〜0.6秒後に始め、次の区切りの0.4秒ほど前に本体の動きを終える。
//   尾・葉・ひれなど遅れて付いてくる部品だけは、次の区切りの直前まで余韻が残る。
//   癖はスマホの大きさでも読める量（目安は体高の1割以上）を動かし、ずっと続く揺れは5%以下に抑える。
// r.sin(n)・r.breath(n) の n は一周の回数（整数）なので、終わりと始まりは必ずつながる。

const LEGS = [
  ["upper_legL", "lower_legL", "footL"],
  ["upper_legR", "lower_legR", "footR"],
];
// 4つ目に true を付けた脚は、膝を必ず前へ曲げる（素の姿勢がほぼ真っすぐな脚に使う）。
const LEGS_FORWARD = LEGS.map((leg) => [...leg, true]);
const four = (...names) => names.map((k) => [`${k}1`, `${k}2`, `${k}3`]);
const fourForward = (...names) => four(...names).map((leg) => [...leg, true]);

export const IDLES = {
  // ================ 二本足 ================
  // ドラゴン: 胸を張って翼を広げる ／ 左右をにらみ、尾で床を払う。
  dragon: {
    seconds: 9,
    marks: [0, 4.5],
    legs: [["ThighL", "ShinL", "FootL"], ["ThighR", "ShinR", "FootR"]],
    motion(r) {
      const b = r.breath(3);
      const proud = r.hold(0.6, 1.6, 2.9, 3.9);
      const flap = r.key([[0.5, 0], [0.9, -0.25], [1.6, 1.12], [2.1, 1], [2.9, 1], [3.9, 0]]);
      const look = r.key([[5.0, 0], [5.7, 1], [6.3, 1], [7.2, -1], [7.7, -1], [8.5, 0]]);
      const swish = (d) => r.key([[4.9, 0], [5.6, -1], [6.5, 1], [7.4, -0.7], [8.4, 0]], d);
      r.move("Hips", 0.012 * look, -0.012 - 0.006 * b, 0);
      r.rot("Hips", 0, 3 * look, 0);
      r.rot("Chest", -2.2 * b - 6 * proud, 6 * look, -1.5 * look);
      r.rot("Neck", 1.2 * b - 6 * proud, 10 * look, 0);
      r.rot("Head", 1 * b + 4 * proud, 17 * look, -3 * look);
      r.pair("WingL", "WingR", 0, -5 * flap - 1 * b, 4 * b + 17 * flap);
      r.pair("WingTipL", "WingTipR", 0, -3 * flap, 3 * r.breath(3, 0.25) + 9 * flap);
      r.pair("UpperArmL", "UpperArmR", 1.5 * b + 5 * proud, 0, 2.5 * b + 7 * proud);
      r.pair("ForeArmL", "ForeArmR", -3 * b - 8 * proud, 0, 0);
      r.chain(["Tail1", "Tail2", "Tail3", "Tail4", "Tail5"], (d, i) => [
        i === 1 ? 3 : 0, (0.8 + 0.5 * i) * r.sin(2, 0, d) + (2.5 + 1.2 * i) * swish(d), 0], 0.16);
    },
  },

  // グジラ: 大きな腹をさすって反り返る ／ 重い体を左右へどっしり揺する。
  gujira: {
    seconds: 9,
    marks: [0, 4.5],
    legs: [["ThighL", "ShinL", "FootL"], ["ThighR", "ShinR", "FootR"]],
    motion(r) {
      const b = r.breath(3);
      const rub = r.hold(0.6, 1.5, 3.0, 3.9);
      const pat = r.key([[1.4, 0], [1.75, 1], [2.1, -0.6], [2.45, 1], [2.8, -0.6], [3.2, 0]]);
      const rock = (d = 0) => r.key([[5.0, 0], [5.7, 1], [6.5, -1], [7.3, 0.9], [8.2, 0]], d);
      r.move("Hips", 0.055 * rock(), -0.014 - 0.006 * b - 0.012 * Math.abs(rock()), 0.012 * rub);
      r.rot("Hips", -4 * rub, 0, -5.5 * rock());
      r.rot("Chest", -1.8 * b - 5 * rub, 3 * rock(0.1), 3 * rock(0.12));
      r.rot("Head", 1.5 * b + 9 * rub + 2 * pat, 7 * rock(0.2), 4 * rock(0.2));
      r.pair("UpperArmL", "UpperArmR", -30 * rub, -10 * rub, 2 * b + 4 * rub);
      r.pair("ForeArmL", "ForeArmR", -26 * rub - 6 * pat, -34 * rub, 0);
      r.rot("UpperArmL", 10 * rock(0.12), 0, 7 * rock(0.12));
      r.rot("UpperArmR", -10 * rock(0.12), 0, 7 * rock(0.12));
      r.pair("HandL", "HandR", 8 * pat, 0, 0);
    },
  },

  // カワズモー: 腰を割った四股の構えで左右へ重みを移す ／ 胸をふくらませて周りをにらむ。
  kawazumo: {
    seconds: 9,
    marks: [0, 4.5],
    base: { clip: "Kawazumo_Stand" },
    legs: LEGS,
    motion(r) {
      const b = r.breath(3);
      const squat = r.key([[0.5, 0], [1.3, 1], [3.0, 1], [3.6, -0.12], [4.0, 0]]);
      const sway = r.key([[1.2, 0], [1.6, 1], [1.9, 1], [2.5, -1], [2.7, -1], [3.2, 0]]);
      const look = r.key([[5.0, 0], [5.6, 1], [6.3, 1], [7.1, -1], [7.6, -1], [8.4, 0]]);
      const puff = r.hold(5.0, 5.9, 7.4, 8.5);
      r.move("hips", sway * 0.05, -0.035 - 0.008 * b - 0.13 * squat, -0.045 * squat);
      r.knee("footL", 34 * squat).knee("footR", -34 * squat);
      r.rot("hips", 2 * squat, 0, -2.5 * sway);
      r.rot("spine", 1.2 * b - 3 * puff, 3 * look, 1.5 * sway);
      r.rot("chest", -2.4 * b - 4 * puff, 6 * look, 1.5 * sway);
      r.rot("head", 1.2 * b - 3 * squat + 3 * puff, 18 * look, 2 * sway);
      r.pair("shoulderL", "shoulderR", 0, 0, 2.2 * b + 4 * puff);
      r.pair("upper_armL", "upper_armR", -20 * squat, 0, 1.5 * b + 9 * squat + 11 * puff);
      r.pair("lower_armL", "lower_armR", -16 * squat - 10 * puff, 0, -10 * squat);
    },
  },

  // ゴーレム: 巨大な拳をゆっくり持ち上げて落とす ／ 岩の首をきしませて見回す。
  golem: {
    seconds: 10,
    marks: [0, 5],
    base: { clip: "Golem_Stand" },
    legs: LEGS,
    motion(r) {
      const b = r.breath(2);
      const lift = r.key([[0.6, 0], [2.0, 1], [2.7, 1], [3.05, -0.06], [3.4, 0.03], [3.8, 0]]);
      const jolt = r.key([[3.0, 0], [3.1, 1], [3.7, 0]]);
      const look = r.key([[5.6, 0], [6.6, 1], [7.2, 1], [8.4, -1], [8.8, -1], [9.6, 0]]);
      r.move("hips", -0.03 * lift + 0.012 * look, -0.03 - 0.008 * b - 0.02 * jolt, 0);
      r.rot("hips", 0, 2 * look, 1.5 * lift);
      r.rot("spine", 1 * b + 1.5 * jolt, 3 * look, 2.5 * lift);
      r.rot("chest", -1.8 * b - 1.5 * lift + 2 * jolt, 4 * look, 2.5 * lift);
      r.rot("head", 1 * b + 4 * jolt, 22 * look - 9 * lift, 4 * look);
      r.rot("upper_armL", -15 * lift, 0, 6 * lift + 1.2 * b);
      r.rot("lower_armL", -24 * lift, 0, 2 * lift);
      r.rot("upper_armR", 5 * lift + 5 * look, 0, -2 * b - 6 * lift);
      r.rot("lower_armR", -14 * lift, 0, 0);
    },
  },

  // ディノ: 首をかしげて小さい手をばたつかせる ／ 床のにおいをかいで尾を振る。
  dino: {
    seconds: 8,
    marks: [0, 4],
    legs: [["LL1", "LL2", "LL3"], ["RL1", "RL2", "RL3"], ["arm1", "arm2", "hand"]],
    motion(r) {
      const b = r.breath(3);
      const tilt = r.key([[0.5, 0], [0.9, 1.1], [1.2, 1], [1.8, 1], [2.2, -0.9], [2.9, -0.9], [3.4, 0]]);
      const wave = r.hold(0.8, 1.2, 2.7, 3.2) * Math.sin(r.t * 2 * Math.PI * 2.5);
      const sniff = r.hold(4.5, 5.2, 6.7, 7.5);
      const nose = r.hold(5.1, 5.3, 6.5, 6.8) * Math.sin(r.t * 2 * Math.PI * 3);
      const wag = r.hold(4.8, 5.4, 6.8, 7.5);
      r.move("body", 0.012 * tilt, -0.008 - 0.007 * b - 0.02 * sniff, 0.012 * sniff);
      r.rot("body", 1 * b + 5 * sniff, 3 * tilt, 2 * tilt);
      r.rot("head", -1.5 * b + 17 * sniff + 2.5 * nose, 9 * tilt + 6 * r.sin(2) * sniff, 15 * tilt);
      r.rot("sarm", -14 * wave, 0, -10 * wave);
      r.chain(["tail1", "tail2", "tail3"], (d, i) => [
        0, 2 * r.sin(2, 0, d) - 3 * tilt + (7 + 4 * i) * wag * Math.sin((r.t - d) * 2 * Math.PI * 1.25), 0], 0.12);
    },
  },

  // デュラハン: 盾を前へ構え直す ／ 浮いた兜だけがくるりと周りを確かめ、剣先が揺れる。
  durahan: {
    seconds: 9,
    marks: [0, 4.5],
    base: { clip: "Walk", time: 0, only: /arm|hand|shoulder|index|middle|ring|little|thumb/ },
    legs: LEGS_FORWARD,
    stance(r) {
      r.move("hips", 0, -0.03, 0);
      r.foot("footL", 0.05, 0, 0, 0, 8, 0).foot("footR", -0.05, 0, 0, 0, -8, 0);
    },
    motion(r) {
      const b = r.breath(3);
      const guard = r.key([[0.5, 0], [1.1, 1.1], [1.4, 1], [2.9, 1], [3.8, 0]]);
      const look = r.key([[5.0, 0], [5.8, 1], [6.4, 1], [7.4, -1], [7.8, -1], [8.5, 0]]);
      const bob = r.hold(5.0, 5.8, 7.6, 8.5);
      const wrist = r.key([[5.2, 0], [5.9, 1], [6.8, -1], [7.6, 0.6], [8.3, 0]]);
      r.move("hips", 0.02 * guard, -0.006 * b - 0.045 * guard, -0.015 * guard);
      r.rot("hips", 0, -7 * guard, 0);
      r.rot("spine", 1 * b + 4 * guard, -4 * guard, 0);
      r.rot("chest", -2 * b + 2 * guard, 4 * look, 0);
      r.move("head", 0, 0.012 * r.sin(3, 0, 0.3) + 0.045 * bob, 0);
      r.rot("head", 1 * b - 3 * guard, 11 * guard + 34 * look, -5 * look);
      r.rot("upper_armL", -24 * guard, 10 * guard, 1.5 * b);
      r.rot("lower_armL", -22 * guard, 0, 0);
      r.rot("upper_armR", 9 * guard - 5 * wrist, 0, -1.5 * b - 7 * guard);
      r.rot("lower_armR", -8 * guard - 9 * wrist, 0, 0);
      r.rot("handR", -6 * wrist, 0, 0);
    },
  },

  // メタルナー: 小鳥のように首をかしげ、額の灯りが遅れてはずむ ／ 手のひらを不思議そうに眺める。
  metalner: {
    seconds: 9,
    marks: [0, 4.5],
    base: { clip: "Metalner_Stand" },
    legs: LEGS,
    motion(r) {
      const b = r.breath(3);
      const peck = (d = 0) => r.key([[0.5, 0], [0.8, 1], [1.6, 1], [1.95, -1], [3.0, -1], [3.4, 0]], d);
      const gaze = r.hold(5.0, 5.9, 7.5, 8.4);
      const turn = r.key([[5.9, 0], [6.4, 1], [6.9, -1], [7.4, 0]]);
      r.move("hips", 0.018 * peck(0.1), -0.022 - 0.005 * b - 0.01 * gaze, 0);
      r.rot("hips", 0, 0, -1.5 * peck(0.1));
      r.rot("spine", 1 * b, 3 * peck(0.05), 1 * peck());
      r.rot("chest", -2 * b + 2 * gaze, -5 * gaze, 1 * peck());
      r.rot("head", 0.8 * b + 13 * gaze, 13 * peck() - 17 * gaze, 15 * peck() + 7 * gaze);
      const lag = (d) => peck(d) - peck(Math.max(0, d - 0.16));
      r.rot("Feeler", 14 * lag(0.22), 0, 10 * lag(0.22) + 3 * r.sin(4));
      r.chain(["Lure1", "Lure2", "Lure3", "Lure4"], (d, i) => [
        (2 + i) * r.sin(3, 0, d), 14 * lag(0.2 + d), 12 * lag(0.2 + d) + (1 + 0.5 * i) * r.sin(2, 0, d)], 0.1);
      r.rot("upper_armR", -38 * gaze, 10 * gaze, -8 * gaze - 1.5 * b);
      r.rot("lower_armR", -66 * gaze, 16 * gaze, 0);
      r.rot("handR", 0, 26 * turn, 0);
      r.rot("upper_armL", 4 * gaze, 0, 1.5 * b + 5 * Math.abs(peck()));
      r.rot("CurlL", 3 * r.sin(3), 0, 0);
    },
  },

  // アーク: 片腕を開いて気取った一礼 ／ あごを上げ、自慢の巻き尾をゆったり振る。
  arc: {
    seconds: 9,
    marks: [0, 4.5],
    base: { clip: "Arc_Stand" },
    legs: LEGS,
    motion(r) {
      const b = r.breath(3);
      const bow = r.key([[0.5, 0], [0.85, -0.18], [1.6, 1], [2.6, 1], [3.8, 0]]);
      const arm = r.key([[0.5, 0], [1.3, 1], [2.7, 1], [3.8, 0]]);
      const pride = r.hold(5.0, 5.8, 7.5, 8.5);
      const tail = (d) => r.key([[4.9, 0], [5.6, 1], [6.6, -1], [7.6, 0.6], [8.5, 0]], d);
      r.move("hips", 0, -0.012 - 0.004 * b, -0.02 * bow);
      r.rot("hips", 3 * bow, 0, 0);
      r.rot("spine", 1 * b + 7 * bow - 2 * pride, 3 * tail(0.1), 0);
      r.rot("chest", -1.8 * b + 7 * bow - 3 * pride, 0, -2 * arm);
      r.rot("head", 1 * b + 9 * bow - 8 * pride, -8 * arm * (1 - bow * 0.6) + 9 * tail(0.3), 6 * pride);
      r.rot("upper_armR", -10 * arm, 0, -40 * arm - 1.5 * b);
      r.rot("lower_armR", -12 * arm, 0, -12 * arm);
      r.rot("upper_armL", -10 * bow, 0, 1.5 * b + 9 * pride);
      r.rot("lower_armL", -12 * pride, 0, 0);
      r.rot("tail_base", 1.2 * r.sin(3, 0, 0.3) - 4 * bow, 0, 1 * r.sin(1) + 5 * tail(0));
      r.rot("tail_curl", 1.5 * r.sin(3, 0, 0.6) - 4 * bow, 0, 5 * tail(0.22));
    },
  },

  // モッチー: わくわくして三度はずむ ／ 体を傾けて左右をのぞき、芽がおくれて揺れる。
  mocchi: {
    seconds: 8,
    marks: [0, 4],
    pinned: ["Foot-1", "Foot1"],
    motion(r) {
      const b = r.breath(3);
      const bounce = (d = 0) => r.key([[0.5, 0], [0.8, 1], [1.05, -0.6], [1.4, 0.95], [1.65, -0.55], [2.0, 0.85], [2.25, -0.4], [2.6, 0.12], [2.9, 0]], d);
      const peek = (d = 0) => r.key([[4.5, 0], [5.0, 1.1], [5.3, 1], [5.8, 1], [6.4, -1.1], [6.7, -1], [7.0, -1], [7.5, 0]], d);
      const squash = 0.02 * b - 0.1 * bounce();
      r.get("mocchi_motion").scale.set(1 - squash * 0.55, 1 + squash, 1 - squash * 0.55);
      r.rot("mocchi_offset", 0, 9 * peek(), -8 * peek());
      r.about("Sprout", r.center("Sprout", 0), [
        12 * bounce(0.14), 0, 5 * r.sin(3, 0, 0.3) + 22 * (bounce(0.12) - bounce(0.02)) + 16 * (peek(0.02) - peek(0.2))]);
      const clap = r.hold(0.5, 0.9, 2.4, 3.0);
      for (const [palm, side] of [["Palm1", 1], ["Palm-1", -1]]) {
        r.about(palm, r.center(palm), [-14 * clap + 5 * r.sin(3, side * 0.1), 0, side * 12 * bounce(0.05)],
          [side * -0.012 * clap, 0.01 * b + 0.05 * clap - 0.02 * bounce(0.06), 0.004 * clap]);
      }
    },
  },

  // ピクシー: 腰に重みをあずけて首をかしげる ／ 両腕を軽く開いて肩ごしに羽を確かめる。
  pixie: {
    seconds: 9,
    marks: [0, 4.5],
    base: { clip: "Pixie_Stand" },
    legs: LEGS,
    motion(r) {
      const b = r.breath(3);
      const pose = r.key([[0.5, 0], [1.3, 1.08], [1.7, 1], [3.0, 1], [3.9, 0]]);
      const tilt = r.key([[0.9, 0], [1.6, 1], [2.2, 1], [2.7, -0.5], [3.1, -0.5], [3.8, 0]]);
      const over = r.hold(5.0, 6.0, 7.2, 8.4);
      const flutter = r.hold(5.9, 6.2, 7.0, 7.4) * Math.sin(r.t * 2 * Math.PI * 3);
      r.move("hips", 0.055 * pose, -0.028 - 0.005 * b - 0.012 * pose, 0);
      r.rot("hips", 0, 5 * over, 5 * pose);
      r.rot("spine", 1 * b, 6 * over, -4 * pose);
      r.rot("chest", -2 * b - 3 * over, 11 * over + 1.5 * flutter, -4 * pose + 1.5 * flutter);
      r.rot("neck", 0, 10 * over, 0);
      r.rot("head", 1 * b + 3 * over, 24 * over + 6 * tilt, 12 * tilt - 5 * over);
      r.pair("upper_armL", "upper_armR", 4 * over, 0, 2 * b + 24 * over);
      r.pair("lower_armL", "lower_armR", -10 * over, 0, 8 * over);
      r.pair("handL", "handR", 0, 0, 16 * over + 3 * flutter);
      r.rot("upper_armR", -8 * pose, 0, -17 * pose);
      r.rot("lower_armR", -26 * pose, 0, 10 * pose);
      r.rot("upper_armL", 5 * pose, 0, 5 * pose);
    },
  },

  // キジン: たてがみを振って唸る ／ 頭上で回る棍棒を見上げ、肩を怒らせる。
  kijin: {
    seconds: 8,
    marks: [0, 4],
    base: { clip: "Kijin_Stand" },
    legs: LEGS,
    motion(r) {
      const b = r.breath(4, 0, 0.45);
      const low = r.hold(0.5, 1.1, 2.6, 3.4);
      const shake = r.key([[1.1, 0], [1.35, 1], [1.65, -1], [1.95, 0.85], [2.25, -0.6], [2.6, 0]]);
      const up = r.hold(4.5, 5.3, 6.6, 7.5);
      const swing = r.key([[4.6, 0], [5.6, 1], [6.6, -0.6], [7.5, 0]]);
      r.move("hips", 0, -0.012 - 0.012 * b - 0.05 * low, -0.02 * low);
      r.rot("spine", 1.5 * b + 6 * low - 4 * up, 3 * shake, 0);
      r.rot("chest", -4 * b + 5 * low - 6 * up, 5 * shake, 2 * shake);
      r.rot("neck", 4 * low - 3 * up, 6 * shake, 0);
      r.rot("head", 2 * b + 4 * low - 9 * up, 17 * shake + 8 * swing, 8 * shake);
      r.pair("shoulderL", "shoulderR", 0, 0, 3 * b + 2 * up);
      r.pair("upper_armL", "upper_armR", -9 * low - 7 * up, 0, 2.5 * b + 8 * low + 9 * up);
      r.pair("lower_armL", "lower_armR", -8 * low - 8 * up, 0, 0);
      r.move("Kijin_Club", 0, 0.05 * r.sin(2, 0.1) + 0.14 * up, 0);
      r.rot("Kijin_Club", 5 * r.sin(2, 0.3) + 10 * swing, 5 * r.sin(1) + 40 * swing, 0);
    },
  },

  // ザン: 音を聞きつけ、すっと腰を落として左右をうかがう ／ 肩を震わせ、ぼろ布がなびく。
  zan: {
    seconds: 9,
    marks: [0, 4.5],
    base: { clip: "Zan_Stand" },
    legs: LEGS,
    motion(r) {
      const b = r.breath(3);
      const low = r.key([[0.5, 0], [0.95, 1.08], [1.2, 1], [3.0, 1], [3.9, 0]]);
      const snap = r.key([[1.1, 0], [1.35, 1], [2.0, 1], [2.3, -1], [2.9, -1], [3.4, 0]]);
      const chill = r.hold(5.0, 5.8, 7.4, 8.4);
      const shiver = r.hold(5.5, 5.8, 6.9, 7.3) * Math.sin(r.t * 2 * Math.PI * 4);
      const wind = (d) => 2 * r.sin(3, 0, d) + 7 * r.hold(5.0, 5.8, 7.4, 8.4, d) * r.sin(9, 0, d) + 6 * r.key([[0.5, 0], [0.8, 1], [1.4, -0.4], [2.0, 0]], d);
      r.move("hips", 0, -0.028 - 0.005 * b - 0.12 * low - 0.012 * chill, -0.035 * low);
      r.knee("footL", 14 * low).knee("footR", -14 * low);
      r.rot("hips", 5 * low, 0, 0);
      r.rot("spine", 1 * b + 9 * low + 4 * chill, 4 * snap, 0.6 * shiver);
      r.rot("chest", -2 * b + 6 * low + 6 * chill, 6 * snap, 0.8 * shiver);
      r.rot("head", 1 * b - 15 * low + 7 * chill, 25 * snap, 1.8 * shiver);
      r.pair("shoulderL", "shoulderR", 0, 0, 7 * chill);
      r.pair("upper_armL", "upper_armR", 7 * low - 12 * chill, 0, 2 * b + 14 * low - 3 * chill);
      r.pair("lower_armL", "lower_armR", -26 * low - 34 * chill, 0, 2 * shiver);
      r.pair("handL", "handR", -10 * low, 0, 0);
      r.pair("FlapL", "FlapR", wind(0.1) - 40 * low, 0, 0.5 * wind(0.2) + 5 * low);
      r.rot("VeilBack", wind(0.15), 0, 0).rot("VeilFront", -0.7 * wind(0.2), 0, 0);
      r.rot("Cord", 0.8 * wind(0.25), 0, 0.6 * wind(0.3));
      r.rot("ShawlBack", 0.6 * wind(0.05), 0, 0);
      r.pair("ShawlL", "ShawlR", 0, 0, 0.5 * wind(0.12));
    },
  },

  // ハム: 拳闘の足ならしをしながら軽く二発 ／ 頭をぶるっと振り、耳がおくれてはためく。
  ham: {
    seconds: 8,
    marks: [0, 4],
    aims: [["ThighL", "FootL"], ["ThighR", "FootR"]],
    motion(r) {
      const bob = 0.5 - 0.5 * r.sin(10, 0.25);
      const jab = r.key([[0.9, 0], [1.05, -0.15], [1.2, 1], [1.5, 0]]);
      const cross = r.key([[1.65, 0], [1.85, -0.2], [2.05, 1], [2.45, 0]]);
      const weave = r.key([[0.5, 0], [0.9, 0.6], [1.7, -1], [2.5, 1], [3.4, 0]]);
      const shake = (d = 0) => r.key([[4.9, 0], [5.15, 1], [5.45, -1], [5.75, 0.8], [6.05, -0.5], [6.4, 0]], d);
      const proud = r.hold(6.1, 6.6, 7.0, 7.5);
      r.move("Hips", 0.03 * weave, -0.008 - 0.02 * bob, 0);
      r.rot("Hips", 0, 3 * (cross - jab), -2.5 * weave);
      r.rot("Chest", 1.5 * bob - 4 * proud, 13 * cross - 11 * jab + 4 * shake(0.05), 2 * weave);
      r.rot("Head", -1 * bob - 5 * proud, -9 * cross + 8 * jab + 15 * shake(), 1.5 * weave + 8 * shake());
      const ear = (d) => 2.5 * r.sin(10, 0.25, d) + 14 * (shake(d) - shake(0));
      r.rot("EarL", ear(0.1), 0, 12 * shake(0.16)).rot("EarR", ear(0.1), 0, 12 * shake(0.16));
      r.rot("EarTipL", 1.6 * ear(0.18), 0, 15 * shake(0.26)).rot("EarTipR", 1.6 * ear(0.18), 0, 15 * shake(0.26));
      r.rot("UpperArmL", -5 * jab - 2 * bob, -6 * jab, 5 * proud).move("FistL", -0.02 * jab, 0.015 * jab, 0.15 * jab);
      r.rot("UpperArmR", -5 * cross - 2 * bob, 6 * cross, -5 * proud).move("FistR", 0.02 * cross, 0.015 * cross, 0.17 * cross);
      r.rot("Tail", 5 * r.sin(5), 0, 12 * shake(0.2));
    },
  },

  // ニャー: 片手で三度おいでおいで ／ 耳をぴくっとさせ、尾を振って首をかしげる。
  nyaa: {
    seconds: 8,
    marks: [0, 4],
    motion(r) {
      const b = r.breath(3);
      const beckon = r.key([[0.5, 0], [0.8, -0.35], [1.1, 1], [1.45, -0.25], [1.8, 1], [2.15, -0.25], [2.5, 1], [3.1, 0]]);
      const nod = r.hold(0.5, 1.1, 2.6, 3.3);
      const tilt = r.key([[4.5, 0], [5.1, 1.1], [5.4, 1], [6.5, 1], [7.3, 0]]);
      const wag = r.hold(4.6, 5.2, 6.8, 7.5) * Math.sin(r.t * 2 * Math.PI * 1.25);
      const twitch = r.flick(5.5) + r.flick(5.85, 0.24);
      r.move("Body", 0.012 * r.sin(1), 0.003 * b, 0);
      r.rot("Body", 0, 6 * nod, -2.5 * nod + 3 * tilt + 1.2 * wag);
      r.rot("RuffLow", 1.2 * b, 0, -1.5 * tilt).rot("RuffUp", -1.2 * b, 0, -2 * tilt);
      r.rot("Head", 1.2 * b + 2.5 * beckon * nod, 5 * nod - 6 * tilt, 5 * nod - 10 * tilt);
      r.rot("WaveArm", 30 * beckon, 0, -5 * nod + 1.5 * r.sin(3));
      r.rot("RestArm", -8 * nod - 12 * tilt, 0, 3 * b + 3 * tilt);
      r.rot("EarR", -9 * twitch, 0, 12 * twitch).rot("EarL", -3 * twitch + 1.5 * r.sin(3, 0, 0.3), 0, -5 * twitch);
      r.rot("Tail", 0, 4 * r.sin(2) + 20 * wag, 7 * wag);
    },
  },

  // ================ 四本足以上 ================
  // ケンタウロス: 鎚を突いたまま前脚で地面を二度かく ／ 上体をひねって髪を払う。
  centaur: {
    seconds: 9,
    marks: [0, 4.5],
    legs: [...fourForward("FL", "FR"), ...four("HL", "HR"), ["armR", "foreR", "hammer"]],
    movers: ["FL3"], // 蹄で地面をかく脚
    motion(r) {
      const b = r.breath(3);
      const shift = r.hold(0.4, 1.0, 3.0, 3.9);
      const lift = r.key([[0.6, 0], [1.0, 1], [1.4, 0.06], [1.65, 0.06], [2.05, 1], [2.45, 0.06], [2.7, 0.06], [3.1, 0.6], [3.6, 0]]);
      const reach = r.key([[0.6, 0], [1.05, 1], [1.7, -0.9], [2.1, 1], [2.75, -0.9], [3.2, 0.1], [3.6, 0]]);
      const down = r.hold(0.6, 1.3, 2.6, 3.7);
      const look = r.key([[5.0, 0], [5.8, 1], [6.5, 1], [7.0, -0.35], [7.6, -0.2], [8.4, 0]]);
      const toss = (d = 0) => r.key([[6.4, 0], [6.7, 0.5], [7.05, -1], [7.6, 0.2], [8.2, 0]], d);
      r.move("body", -0.03 * shift, -0.045 - 0.006 * b, 0);
      r.rot("body", 0, 0, 1.5 * shift);
      r.rot("torso", 1.2 * b + 7 * down, 14 * look + 5 * down, -2 * shift);
      r.rot("head", -1 * b + 11 * down + 14 * toss(), 24 * look + 8 * down, -5 * look);
      r.rot("hair", 2 * r.sin(3, 0, 0.2) + 4 * down - 20 * toss(0.12), 0, 2 * r.sin(2, 0.3) - 9 * look);
      r.rot("wing", 0, 1.5 * r.sin(2, 0.1) - 6 * look, 1.6 * b + 4 * down);
      r.rot("armL", 2 * r.sin(2, 0.2) - 9 * look - 6 * down, 0, 2 * b + 9 * look);
      r.rot("foreL", -3 * b - 24 * look - 8 * down, 0, 0);
      r.foot("FL3", 0, 0.17 * lift, 0.13 * reach, 24 * lift - 12 * reach);
    },
  },

  // ユグドラシル: 頭を下げて床のにおいをかぐ ／ 背の小さな精が伸び上がり、一緒に見回す。
  // この体だけ正面が +X なので、rz- が前へ倒す、rx が左右の傾きになる。
  yggdrasil: {
    seconds: 10,
    marks: [0, 5],
    base: { clip: "Canopy_Rest" },
    legs: ["ForeL", "ForeR", "HindL", "HindR"].map((k) => [`${k}Upper`, `${k}Lower`, `${k}Pad`]),
    motion(r) {
      const b = r.breath(3);
      const sniff = r.hold(0.6, 1.7, 3.2, 4.4);
      const nose = r.key([[1.6, 0], [2.0, 1], [2.5, -1], [3.0, 0.8], [3.4, 0]]);
      const look = r.key([[5.5, 0], [6.4, 1], [7.1, 1], [8.2, -1], [8.7, -1], [9.5, 0]]);
      const tall = r.hold(5.5, 6.3, 8.6, 9.5);
      r.move("Trunk", 0.012 * r.sin(1), -0.025 - 0.012 * b - 0.03 * sniff, 0);
      r.rot("Trunk", 0, 0, -1.2 * sniff);
      r.rot("Back", 0, 1.5 * look, 1.2 * b);
      r.rot("Chest", 0, 3 * look, -1.4 * b - 3 * sniff + 3 * tall);
      r.rot("Crown", 2 * look, 14 * look + 5 * nose, 0.8 * b - 7 * sniff + 7 * tall);
      r.rot("LeafR", 5 * r.sin(3, 0, 0.3) + 9 * nose, 6 * look, 4 * r.sin(2, 0, 0.2));
      r.rot("SylphSpine", 0, 16 * look, 3 * r.breath(3, 0.3) - 12 * sniff + 5 * tall);
      r.rot("SylphHead", 6 * look, 26 * look, -8 * sniff + 6 * tall);
      r.rot("SylphSprout", 6 * r.sin(3, 0, 0.4), 0, 9 * r.sin(3, 0.2, 0.3));
    },
  },

  // ライガー: 耳をぴくりとさせて遠くを見る ／ 前へ伏せて、ぐっと伸びをする。
  liger: {
    seconds: 9,
    marks: [0, 4.5],
    legs: [...fourForward("FL", "FR"), ...four("HL", "HR")],
    motion(r) {
      const b = r.breath(3);
      const look = r.key([[0.8, 0], [1.3, 1], [2.3, 1], [2.9, -0.7], [3.4, -0.7], [4.0, 0]]);
      const alert = r.hold(0.7, 1.1, 3.2, 4.0);
      const bow = r.key([[5.0, 0], [6.0, 1], [7.0, 1.04], [7.9, -0.06], [8.4, 0]]);
      r.move("body", 0, -0.02 - 0.005 * b - 0.07 * bow, -0.05 * bow);
      r.rot("body", 11 * bow, 1.5 * look, 0);
      r.rot("neck", 1 * b - 4 * alert - 12 * bow, 13 * look, 0);
      r.rot("head", -0.8 * b - 10 * bow, 16 * look, -4 * look);
      r.rot("earL", -14 * r.flick(0.6) - 10 * bow, 0, 16 * r.flick(0.6) - 5 * alert);
      r.rot("earR", -12 * r.flick(0.85) - 10 * bow, 0, -16 * r.flick(0.85) + 5 * alert);
      r.chain(["tail1", "tail2", "tail3"], (d, i) => [
        7 * r.hold(5.0, 6.0, 7.0, 7.9, d), (1.6 + 0.8 * i) * r.sin(2, 0, d) - 5 * look, (1 + i) * r.sin(3, 0, d)], 0.18);
    },
  },

  // アローヘッド: 左の鋏を上げて二度鳴らす ／ 右の鋏を上げ、尾の針を振りかぶる。
  arrowhead: {
    seconds: 9,
    marks: [0, 4.5],
    legs: four("FL", "ML", "BL", "FR", "MR", "BR"),
    motion(r) {
      const b = r.breath(3, 0, 0.5);
      const left = r.hold(0.6, 1.3, 2.7, 3.7);
      const right = r.hold(5.1, 5.8, 7.2, 8.3);
      const snapL = r.key([[1.4, 0], [1.65, 1], [1.76, 0], [2.0, 1], [2.11, 0]]);
      const snapR = r.key([[5.9, 0], [6.15, 1], [6.26, 0], [6.5, 1], [6.61, 0]]);
      const alert = r.key([[0.5, 0], [0.9, 1], [1.4, 0.4], [2.7, 0.4], [3.6, 0]]);
      const strike = r.key([[5.0, 0], [5.8, 1], [6.9, 1], [7.15, -0.6], [7.7, 0.1], [8.3, 0]]);
      r.move("body", 0.008 * r.sin(1), -0.012 - 0.01 * b, 0);
      r.rot("body", -1.5 * (left + right), 2.6 * (left - right), 0);
      r.rot("clawL", -5 - 17 * left + 1.2 * r.sin(3), 7 * left, 0);
      r.rot("handL", -9 * left, -4 * left, 0);
      r.rot("clawR", -5 - 17 * right + 1.2 * r.sin(3, 0.5), -7 * right, 0);
      r.rot("handR", -9 * right, 4 * right, 0);
      r.rot("jawL", 0, 10 * snapL, 0).rot("jawR", 0, -10 * snapR, 0);
      r.chain(["tail1", "tail2", "tail3", "tail4", "tail5"], (d, i) => [
        -1 * b + 3 * alert * (i < 3 ? -0.6 : 1) + strike * (i < 3 ? -4 : 3), (0.8 + 0.3 * i) * r.sin(2, 0, d), 0], 0.12);
    },
  },

  // プラント: 葉を広げて光へ背伸びする ／ 茎をくねらせ、花をぐるりと回す。
  plant: {
    seconds: 9,
    marks: [0, 4.5],
    motion(r) {
      const reach = (d = 0) => r.key([[0.5, 0], [0.9, -0.2], [1.8, 1.06], [2.2, 1], [3.0, 1], [4.0, 0]], d);
      const wind = (d = 0) => r.key([[5.0, 0], [5.6, 1], [6.4, -1], [7.2, 0.9], [7.8, -0.3], [8.4, 0]], d);
      const sway = (d) => r.sin(2, 0, d);
      r.rot("stem1", 0.8 * r.sin(3) - 3 * reach(), 0, 1 * sway(0) - 7 * wind());
      r.rot("stem2", 0.8 * r.sin(3, 0, 0.2) - 6 * reach(0.1), 5 * wind(0.1), 1.2 * sway(0.25) + 12 * wind(0.16));
      r.rot("crown", 1 * r.sin(3, 0, 0.4) - 13 * reach(0.2), 24 * wind(0.2), 1.2 * sway(0.5) - 10 * wind(0.3));
      for (const [k, side, late] of [["L", 1, 0], ["R", -1, 0.12]]) {
        r.rot(`leaf1${k}`, 0, 0, side * (1.5 * r.sin(3, 0, late) + 24 * reach(late)) + 9 * wind(0.1 + late));
        r.rot(`leaf2${k}`, 0, 0, side * (2 * r.sin(3, 0, 0.25 + late) + 26 * reach(0.12 + late)) + 11 * wind(0.25 + late));
        r.rot(`leaf3${k}`, 0, 0, side * (3 * r.sin(3, 0, 0.5 + late) + 22 * reach(0.24 + late)) + 13 * wind(0.4 + late));
      }
    },
  },

  // ================ 浮遊 ================
  // ウンディーネ: ふり返って片手を差し出す ／ 両腕を開いて、尾びれを大きくひと打ち。
  undine: {
    seconds: 9,
    marks: [0, 4.5],
    base: { clip: "Undine_Float" },
    motion(r) {
      const turn = r.hold(0.5, 1.5, 2.9, 4.0);
      const hand = r.hold(0.8, 1.7, 2.8, 3.8);
      const open = r.key([[5.0, 0], [5.8, 1], [6.5, 1], [7.1, -0.35], [8.0, 0]]);
      const kick = (d) => r.key([[5.2, 0], [5.9, -1], [6.7, 1], [7.4, -0.5], [8.3, 0]], d);
      r.move("undine_core", 0.02 * r.sin(1), 0.035 * r.sin(2, 0.05) + 0.11 * r.key([[6.3, 0], [7.0, 1], [8.4, 0]]), 0);
      r.rot("undine_core", 1.2 * r.sin(2, 0.3) - 5 * open, 17 * turn, 1.5 * r.sin(1, 0.25));
      r.rot("undine_head", -3 * turn - 5 * open, 13 * turn, -4 * turn + 1 * r.sin(2));
      r.rot("undine_arm1", -28 * hand + 3 * r.sin(2, 0.1), 0, 14 * hand + 4 * r.sin(2) + 26 * open);
      r.rot("undine_fore1", -30 * hand + 3 * r.sin(2, 0, 0.3), 0, 4 * r.sin(2, 0, 0.25) + 14 * open);
      r.rot("undine_arm-1", 3 * r.sin(2, 0.6), 0, -4 * r.sin(2, 0.5) - 6 * turn - 26 * open);
      r.rot("undine_fore-1", 3 * r.sin(2, 0.5, 0.3), 0, -4 * r.sin(2, 0.5, 0.25) - 14 * open);
      r.chain([1, 2, 3, 4, 5, 6].map((i) => `undine_tail${i}`), (d, i) => [
        (0.8 + 0.5 * i) * r.sin(3, 0, d) + (2 + 1.3 * i) * kick(d * 0.5), -2.2 * turn, 0.3 * i * r.sin(1, 0, d)], 0.2);
      r.pair("undine_fin1", "undine_fin-1", 6 * r.sin(3, 0, 1.3) + 14 * kick(0.65), 0, 4 * r.sin(3, 0, 1.4));
    },
  },

  // イルミネ: 杖を掲げて光を確かめる ／ ふわりと向きを変え、青い帯が遅れて追う。
  illumine: {
    seconds: 10,
    marks: [0, 5],
    base: { clip: "Illumine_Float" },
    motion(r) {
      const raise = r.hold(0.6, 1.8, 3.1, 4.4);
      const turn = (d = 0) => r.key([[5.5, 0], [6.7, 1], [7.5, 1], [9.4, 0]], d);
      const rise = r.hold(5.5, 6.7, 7.6, 9.3);
      r.move("illumine_core", 0.01 * r.sin(1), 0.03 * r.sin(2) + 0.05 * rise, 0);
      r.rot("illumine_core", 1 * r.sin(2, 0.25), 20 * turn() - 6 * raise, 1.2 * r.sin(1));
      r.rot("illumine_arm-1", -58 * raise + 2 * r.sin(2), 0, -13 * raise - 9 * turn());
      r.rot("illumine_fore-1", -48 * raise + 2 * r.sin(2, 0, 0.3), 0, 0);
      r.rot("illumine_arm1", 2 * r.sin(2, 0.4) + 5 * raise, 0, 4 * raise + 9 * turn(0.1));
      r.rot("illumine_fore1", -14 * turn(0.15), 0, 8 * turn(0.2));
      ["illumine_gown1", "illumine_gown2", "illumine_gown3"].forEach((n, i) =>
        r.rot(n, (0.6 + 0.6 * i) * r.sin(2, 0, 0.3 * i + 0.2), 4 * (turn(0.35 + 0.15 * i) - turn()), (0.5 + 0.5 * i) * r.sin(1, 0, 0.4 * i)));
      for (let k = 0; k < 8; k++)
        r.chain([1, 2, 3, 4].map((i) => `illumine_silk${k}_${i}`), (d, i) => [
          (1.5 + 0.9 * i) * r.sin(3, k * 0.04, d), 7 * (turn(0.3 + d) - turn()), (1 + 0.8 * i) * r.sin(2, k * 0.05, d)], 0.28);
    },
  },

  // ゴースト: 大きな手でぶんぶん手招き ／ いったん沈んで、ばあっと飛び出す。
  ghost: {
    seconds: 8,
    marks: [0, 4],
    base: { clip: "Ghost_Float" },
    motion(r) {
      const call = r.hold(0.5, 0.9, 2.8, 3.4);
      const wave = r.key([[0.8, 0], [1.05, 1], [1.4, -0.8], [1.75, 1], [2.1, -0.8], [2.45, 1], [2.9, 0]]);
      const boo = (d = 0) => r.key([[4.5, 0], [5.2, -1], [5.6, -1], [5.95, 1.25], [6.3, 0.85], [6.9, 0.9], [7.5, 0]], d);
      const up = Math.max(0, boo());
      const hide = Math.max(0, -boo());
      r.move("ghost_core", 0.015 * r.sin(1), 0.025 * r.sin(2) + 0.11 * boo(), 0.05 * up);
      r.rot("ghost_core", 8 * hide - 7 * up, 7 * call, 1.5 * r.sin(2, 0.2) - 4 * wave * call);
      r.rot("ghost_Reach", 3 * r.sin(2) + 6 * hide, -12 * hide, 15 * call + 18 * up - 12 * hide);
      r.rot("ghost_Reach_hand", 0, 0, 34 * wave + 12 * up - 20 * hide);
      r.rot("ghost_Little_arm", 3 * r.sin(2, 0.3), 10 * hide, -9 * wave - 24 * up + 10 * hide);
      r.rot("ghost_Little_hand", 5 * r.sin(3), 0, -16 * wave - 14 * up);
      r.rot("ghost_hat_tip", 14 * (boo(0.18) - boo()), 0, 4 * r.sin(2, 0, 0.3) + 10 * (boo(0.22) - boo()) + 5 * wave);
      r.rot("ghost_skirt", 2 * r.sin(2, 0, 0.2) + 5 * (boo(0.12) - boo()), 0, 0);
      ["West_curl", "Long_curl", "Wisp", "East_curl"].forEach((k, n) =>
        r.chain([1, 2, 3, 4].map((i) => `ghost_${k}${i}`), (d, i) => [
          (2 + 1.2 * i) * r.sin(3, n * 0.22, d) + 9 * (boo(0.1 + d) - boo()), 0, (2 + i) * r.sin(2, n * 0.3, d)], 0.12));
    },
  },

  // ガリ: 仮面だけがすばやく横を向いて首をかしげる ／ ゆっくり深くうなずき、衣がねじれる。
  gali: {
    seconds: 9,
    marks: [0, 4.5],
    base: { clip: "Gali_Float" },
    motion(r) {
      const glance = r.key([[0.5, 0], [0.9, 1.05], [1.2, 1], [2.6, 1], [3.6, 0]]);
      const tilt = r.key([[1.2, 0], [1.6, 1], [2.3, 1], [2.9, 0]]);
      const nod = r.hold(5.0, 6.1, 7.0, 8.3);
      const twist = (d = 0) => r.key([[5.0, 0], [6.1, 1], [7.0, 1], [7.6, -0.3], [8.4, 0]], d);
      r.move("gali_core", 0.008 * r.sin(1), 0.025 * r.sin(2) - 0.05 * nod, 0);
      r.rot("gali_core", 1 * r.sin(2, 0.2) + 7 * nod, -5 * glance + 9 * twist(), 1.2 * r.sin(1));
      r.move("gali_head", 0, 0.01 * r.sin(2, 0, 0.35) + 0.045 * tilt + 0.02 * nod, 0.03 * nod);
      r.rot("gali_head", 5 * tilt + 13 * nod, 40 * glance - 14 * twist(0.1), -19 * tilt);
      r.rot("gali_mantle1", 0, 3 * (twist(0.2) - twist()), 0);
      r.rot("gali_mantle2", 1.5 * r.sin(3, 0, 0.2) - 4 * nod, 14 * (twist(0.35) - twist()) + 5 * glance, 1 * r.sin(2, 0, 0.2));
      r.rot("gali_mantle3", 2.2 * r.sin(3, 0, 0.45) - 6 * nod, 22 * (twist(0.5) - twist(0.1)) + 7 * glance, 1.6 * r.sin(2, 0, 0.45));
      r.rot("gali_plume1", 3 * r.sin(3, 0, 0.3) - 8 * nod, 0, 4 * r.sin(2, 0, 0.3) + 10 * tilt);
      r.rot("gali_plume-1", 3 * r.sin(3, 0.2, 0.3) - 8 * nod, 0, -4 * r.sin(2, 0, 0.3) - 10 * tilt);
    },
  },

  // ヘンガー: 殻を花のように開いて閉じる ／ 目だけが左右をうかがい、殻が遅れて回る。
  henger: {
    seconds: 9,
    marks: [0, 4.5],
    base: { clip: "Henger_Float" },
    motion(r) {
      const bloom = (d = 0) => r.key([[0.5, 0], [0.85, -0.18], [1.7, 1.08], [2.1, 1], [2.8, 1], [3.5, -0.08], [3.9, 0]], d);
      const look = (d = 0) => r.key([[5.0, 0], [5.5, 1], [6.2, 1], [6.9, -1], [7.5, -1], [8.3, 0]], d);
      r.move("henger_float", 0.01 * r.sin(1), 0.035 * r.sin(2), 0);
      r.rot("henger_float", 1.2 * r.sin(2, 0.2), 8 * look(0.35), 1.5 * r.sin(1));
      r.rot("henger_core", 1.5 * r.sin(2) - 4 * bloom(), 20 * look() - 8 * look(0.35), 5 * look());
      r.move("henger_core", 0, 0.01 * r.sin(2, 0, 0.3), 0.05 * bloom());
      for (let i = 0; i < 11; i++) {
        const name = i < 7 ? `henger_front${i}` : `henger_back${i - 7}`;
        const [x, y, z] = r.home(name);
        const n = Math.hypot(x, y) || 1;
        const open = 0.16 * bloom(i * 0.035) + 0.012 * r.sin(3, i / 11);
        r.move(name, (x / n) * open, (y / n) * open, (z / n) * open * 0.6);
        r.rot(name, (-y / n) * 9 * bloom(i * 0.035) + 1 * r.sin(2, i / 11), (x / n) * 9 * bloom(i * 0.035), 4 * (look(0.3 + i * 0.02) - look()));
      }
    },
  },

  // ジョーカー: 袖を広げて芝居がかった一礼 ／ 向きを変えて身をひるがえし、裾が波打つ。
  joker: {
    seconds: 9,
    marks: [0, 4.5],
    base: { clip: "Joker_Float" },
    motion(r) {
      const bow = r.key([[0.5, 0], [0.9, -0.15], [1.7, 1], [2.7, 1], [3.9, 0]]);
      const sleeve = r.hold(0.5, 1.4, 2.8, 3.9);
      const turn = (d = 0) => r.key([[5.0, 0], [5.4, -0.2], [6.3, 1], [6.9, 1], [8.3, 0]], d);
      r.move("joker_core", 0.008 * r.sin(1), 0.022 * r.sin(2) - 0.012 * bow, 0);
      r.rot("joker_core", 11 * bow + 0.8 * r.sin(2, 0.2), 34 * turn() + 8 * bow, 1.2 * r.sin(1) + 5 * bow);
      r.rot("joker_gown1", 0, 5 * (turn(0.2) - turn()), 0);
      r.rot("joker_gown2", 0.8 * r.sin(2, 0, 0.3), 9 * (turn(0.35) - turn()), 0.8 * r.sin(1, 0, 0.4));
      r.rot("joker_sleeve-1", -12 * sleeve + 2 * r.sin(2), 0, -38 * sleeve - 16 * turn(0.1));
      r.rot("joker_sleeve_tip-1", -8 * sleeve + 3 * r.sin(2, 0, 0.3), 0, -16 * sleeve - 12 * turn(0.25));
      r.rot("joker_sleeve1", 1.2 * r.sin(2, 0.5), 0, 2 * bow);
      for (let i = 0; i < 8; i++) {
        const [x, , z] = r.home(`joker_hem${i}`);
        const n = Math.hypot(x, z) || 1;
        const flare = 0.006 * r.sin(3, i / 8) + 0.05 * Math.abs(turn(0.25) - turn(0.02)) + 0.012 * bow;
        r.move(`joker_hem${i}`, (x / n) * flare, 0.008 * r.sin(3, i / 8 + 0.25) + flare * 0.35, (z / n) * flare);
      }
    },
  },

  // シンリュウ: 首をもたげて見渡し、髭が流れる ／ 長い体を大きくうねらせ、四肢で宙をかく。
  shinryu: {
    seconds: 10,
    marks: [0, 5],
    base: { clip: "Shinryu_Float" },
    motion(r) {
      const look = (d = 0) => r.key([[0.8, 0], [1.7, 1], [2.4, 1], [3.3, -0.8], [3.7, -0.8], [4.5, 0]], d);
      const tall = r.hold(0.6, 1.5, 3.5, 4.5);
      const surge = (d = 0) => r.key([[5.5, 0], [6.3, 1], [7.3, -1], [8.3, 0.8], [9.4, 0]], d);
      r.move("shinryu_core", 0.03 * r.sin(1), 0.09 * r.sin(2) + 0.16 * surge(0.1), 0);
      r.rot("shinryu_core", 1 * r.sin(2, 0.2) - 4 * surge(), 3 * look(0.3), 1.5 * r.sin(1));
      r.rot("shinryu_chest", -5 * tall + 5 * surge(0.1), 5 * look(0.15), 0);
      r.rot("shinryu_neck", -9 * tall + 6 * surge(0.2), 12 * look(0.05), 0);
      r.rot("shinryu_head", 9 * tall - 8 * surge(0.1), 17 * look(), -5 * look());
      r.chain([1, 2, 3, 4, 5, 6].map((i) => `shinryu_spine${i}`), (d, i) => [
        (0.5 + 0.2 * i) * r.sin(2, 0, d) + (3 + 0.7 * i) * surge(0.15 + d * 0.7), (0.6 + 0.35 * i) * r.sin(1, 0, d) - 1.5 * look(0.3 + d), 0], 0.22);
      for (const side of ["-1", "1"])
        r.chain([1, 2, 3].map((i) => `shinryu_whisker${side}_${i}`), (d, i) => [
          (2 + 1.5 * i) * r.sin(3, 0, d) + 5 * (tall - r.hold(0.6, 1.5, 3.5, 4.5, 0.3 + d)), 7 * (look(0.2 + d) - look()) - (i === 0 ? Number(side) * 16 * Math.max(0, Number(side) * look()) : 0), (2 + i) * r.sin(2, Number(side) * 0.1, d)], 0.25);
      [["fl", 0], ["fr", 0.5], ["hl", 0.35], ["hr", 0.85]].forEach(([k, phase]) => {
        // 前脚は胸のたてがみに近いので、小さくかく。
        const paddle = r.hold(5.4, 6.1, 8.6, 9.5) * (k[0] === "f" ? 0.45 : 1);
        const p = Math.sin((r.t / 1.6 + phase) * 2 * Math.PI) * paddle;
        const q = Math.sin((r.t / 1.6 + phase - 0.18) * 2 * Math.PI) * paddle;
        r.rot(`shinryu_leg_${k}`, 1.5 * r.sin(2, phase) + 14 * p - (k[0] === "f" ? 8 * paddle : 0), 0, 0);
        r.rot(`shinryu_shin_${k}`, 2 * r.sin(2, phase, 0.3) + 12 * q, 0, 0);
        r.rot(`shinryu_paw_${k}`, 3 * r.sin(2, phase, 0.6) + 11 * q, 0, 0);
      });
    },
  },

  // ヒノトリ: 翼を張って二度はばたく ／ 片足ずつ振って、体をかしげる。
  hinotori: {
    seconds: 8,
    marks: [0, 4],
    base: { clip: "Hinotori_Float" },
    motion(r) {
      const flap = (d = 0) => r.key([[0.5, 0], [0.95, 1], [1.3, -0.25], [1.75, 1.05], [2.1, -0.2], [2.6, 0.15], [3.0, 0]], d);
      const hop = r.key([[0.8, 0], [1.35, 1], [1.75, 0.45], [2.2, 1.1], [3.4, 0]]);
      const cock = r.key([[4.5, 0], [5.0, 1], [5.7, 1], [6.3, -1], [6.9, -1], [7.5, 0]]);
      const kickL = r.hold(4.8, 5.1, 5.6, 5.9) * Math.sin(r.t * 2 * Math.PI * 2.5);
      const kickR = r.hold(6.1, 6.4, 6.9, 7.2) * Math.sin(r.t * 2 * Math.PI * 2.5);
      r.move("hinotori_core", 0.006 * r.sin(8), 0.022 * r.sin(2) + 0.09 * hop, 0);
      r.rot("hinotori_core", 1.2 * r.sin(2, 0.2) - 4 * flap(), 6 * cock, -10 * cock);
      r.pair("hinotori_wing1", "hinotori_wing-1", 0, 0, 2 * r.sin(2, 0.1) + 40 * flap());
      r.pair("hinotori_wingtip1", "hinotori_wingtip-1", 0, 0, 2 * r.sin(2, 0, 0.3) + 24 * flap(0.12));
      r.rot("hinotori_leg1", 2 * r.sin(2, 0, 0.2) + 8 * hop + 9 * kickL, 0, 0);
      r.rot("hinotori_leg-1", 2 * r.sin(2, 0.1, 0.2) + 8 * hop + 9 * kickR, 0, 0);
      r.rot("hinotori_foot1", 3 * r.sin(2, 0, 0.45) + 12 * hop + 15 * kickL, 0, 0);
      r.rot("hinotori_foot-1", 3 * r.sin(2, 0.1, 0.45) + 12 * hop + 15 * kickR, 0, 0);
      r.chain(["hinotori_flame1", "hinotori_flame2", "hinotori_flame3"], (d, i) => [
        (2 + 1.5 * i) * r.sin(8, 0, d) + 9 * (hop - 0.5 * flap(d)), (3 + 2 * i) * r.sin(5, 0.2, d) - 5 * cock, 0], 0.07);
    },
  },

  // キュービ: 提灯を前へ掲げる ／ 二本の尾と冠羽を、扇のように大きくひるがえす。
  kyubi: {
    seconds: 9,
    marks: [0, 4.5],
    base: { clip: "Kyubi_Float" },
    motion(r) {
      const lamp = (d = 0) => r.key([[0.5, 0], [1.5, 1.04], [1.9, 1], [2.9, 1], [4.0, 0]], d);
      const fan = (d = 0) => r.key([[5.0, 0], [5.8, 1], [6.7, -0.7], [7.5, 0.4], [8.4, 0]], d);
      const leg = r.hold(5.0, 6.0, 7.2, 8.4);
      r.move("kyubi_core", 0.01 * r.sin(1), 0.028 * r.sin(2), 0);
      r.rot("kyubi_core", 1 * r.sin(2, 0.2), -9 * lamp() + 12 * fan(), 1.2 * r.sin(1) + 2 * lamp());
      r.rot("kyubi_arm-1", -40 * lamp() + 1.5 * r.sin(2), 0, -14 * lamp() - 9 * leg);
      r.rot("kyubi_fore-1", -46 * lamp(0.05) + 2 * r.sin(2, 0, 0.3), 0, 0);
      // 提灯はいつも真下へ下がり、少し遅れて揺れる。
      r.rot("kyubi_lantern", 86 * lamp(0.02) + 16 * (lamp(0.02) - lamp(0.28)) + 3 * r.sin(3, 0, 0.4), 0, 14 * lamp() + 7 * (fan() - fan(0.3)));
      r.rot("kyubi_arm1", 2 * r.sin(2, 0.4) + 5 * lamp(), 0, 5 * lamp() + 20 * leg);
      r.rot("kyubi_fore1", -12 * leg, 0, 12 * leg);
      r.rot("kyubi_leg1", -7 * leg + 1.5 * r.sin(2, 0, 0.2), 0, 0).rot("kyubi_shin1", 16 * leg + 2 * r.sin(2, 0, 0.4), 0, 0);
      r.rot("kyubi_leg-1", 1.5 * r.sin(2, 0.15, 0.2) + 3 * leg, 0, 0).rot("kyubi_shin-1", 2 * r.sin(2, 0.15, 0.4), 0, 0);
      r.pair("kyubi_foot1", "kyubi_foot-1", 3 * r.sin(2, 0, 0.6), 0, 0);
      for (const [side, s] of [["-1", -1], ["1", 1]])
        r.chain([1, 2, 3, 4].map((i) => `kyubi_tail${side}_${i}`), (d, i) => [
          (1 + 0.6 * i) * r.sin(2, s * 0.1, d) + (5 + 2 * i) * fan(d), (1 + 0.6 * i) * r.sin(1, 0, d) + s * 6 * fan(d), 0], 0.16);
      r.chain(["kyubi_plume1", "kyubi_plume2", "kyubi_plume3", "kyubi_plume4"], (d, i) => [
        (0.8 + 0.6 * i) * r.sin(3, 0, d) + (3 + 1.5 * i) * fan(0.1 + d), (0.8 + 0.5 * i) * r.sin(2, 0, d) - 3 * lamp(d), 0], 0.15);
    },
  },
};
