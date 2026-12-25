// ロビーのバディ28体の待機モーションの振り付け。
// どれも「呼吸 → その体らしい癖 → 元の姿勢」を seconds 秒で一周する。
// r.sin(n) の n は一周の間の回数（整数）なので、終わりと始まりは必ずつながる。

const human = (extra = {}) => ({
  legs: [
    ["upper_legL", "lower_legL", "footL"],
    ["upper_legR", "lower_legR", "footR"],
  ],
  ...extra,
});

export const IDLES = {
  // ---- 二本足 ----
  // カワズモー: 腰を割って四股の構え。左右へ重みを移してから、ふっと立つ。
  kawazumo: human({
    seconds: 9,
    base: { clip: "Kawazumo_Stand" },
    motion(r) {
      const b = r.breath(3);
      const squat = r.key([[2.6, 0], [3.7, 1], [6.3, 1], [7.1, -0.12], [7.6, 0]]);
      const sway = r.key([[3.6, 0], [4.3, 1], [4.8, 1], [5.6, -1], [6.0, -1], [6.7, 0]]);
      const look = r.key([[0.5, 0], [1.0, 1], [1.7, 1], [2.3, 0]]);
      r.move("hips", sway * 0.05, -0.035 - 0.008 * b - 0.13 * squat, -0.045 * squat);
      r.knee("footL", 34 * squat).knee("footR", -34 * squat);
      r.rot("hips", 2 * squat, 0, -2.5 * sway);
      r.rot("spine", 1.2 * b, 0, 1.5 * sway);
      r.rot("chest", -2.4 * b, 5 * look, 1.5 * sway);
      r.rot("head", 1.2 * b - 3 * squat, 16 * look, 2 * sway);
      r.pair("shoulderL", "shoulderR", 0, 0, 2.2 * b);
      r.pair("upper_armL", "upper_armR", -20 * squat, 0, 1.5 * b + 9 * squat);
      r.pair("lower_armL", "lower_armR", -16 * squat, 0, -10 * squat);
    },
  }),

  // ドラゴン: 重い呼吸に合わせて翼がわずかに開き、胸を張って左右を見渡す。
  dragon: {
    seconds: 11,
    legs: [["ThighL", "ShinL", "FootL"], ["ThighR", "ShinR", "FootR"]],
    motion(r) {
      const b = r.breath(3);
      const proud = r.key([[3.2, 0], [4.4, 1], [7.6, 1], [8.8, 0]]);
      const look = r.key([[3.8, 0], [4.8, 1], [5.6, 1], [6.8, -1], [7.4, -1], [8.6, 0]]);
      const flap = r.key([[3.0, 0], [3.4, -0.25], [4.2, 1.1], [4.8, 1], [7.8, 1], [8.8, 0]]);
      r.move("Hips", 0.012 * r.sin(1), -0.012 - 0.006 * b, 0);
      r.rot("Hips", 0, 2 * r.sin(1), 1.2 * r.sin(1));
      r.rot("Chest", -2.2 * b - 5 * proud, -2 * r.sin(1) + 5 * look, -1.2 * r.sin(1));
      r.rot("Neck", 1.2 * b - 5 * proud, 9 * look, 0);
      r.rot("Head", 1 * b + 4 * proud, 15 * look, -3 * look);
      r.pair("WingL", "WingR", 0, -5 * flap - 1.5 * b, 5 * b + 13 * flap);
      const late = r.breath(3, 0.25);
      r.pair("WingTipL", "WingTipR", 0, -3 * flap, 4 * late + 7 * flap);
      r.pair("UpperArmL", "UpperArmR", 1.5 * b + 4 * proud, 0, 2.5 * b + 5 * proud);
      r.pair("ForeArmL", "ForeArmR", -3 * b - 7 * proud, 0, 0);
      r.pair("HandL", "HandR", 4 * r.sin(2), 0, 0);
      r.chain(["Tail1", "Tail2", "Tail3", "Tail4", "Tail5"],
        (d, i) => [i === 1 ? 3 : 0, (2.5 + 1.6 * i) * r.sin(2, 0, d) + 2 * r.sin(1, 0.2, d), 0], 0.28);
    },
  },

  // ---- 四本足以上 ----
  // ケンタウロス: 鎚を杖のように突いたまま、前脚の蹄で地面を二度かく。
  centaur: {
    seconds: 12,
    legs: [
      ["FL1", "FL2", "FL3"], ["FR1", "FR2", "FR3"],
      ["HL1", "HL2", "HL3"], ["HR1", "HR2", "HR3"],
      ["armR", "foreR", "hammer"],
    ],
    movers: ["FL3"], // 蹄で地面をかく脚
    motion(r) {
      const b = r.breath(4);
      const shift = r.key([[4.0, 0], [5.0, 1], [8.2, 1], [9.4, 0]]);
      const lift = r.key([[5.0, 0], [5.4, 1], [5.75, 0.15], [6.05, 0.12], [6.4, 1], [6.75, 0.15], [7.05, 0.12], [7.5, 0.7], [7.9, 0]]);
      const reach = r.key([[5.0, 0], [5.45, 1], [6.05, -0.75], [6.45, 1], [7.05, -0.75], [7.6, 0.1], [7.9, 0]]);
      const look = r.key([[0.8, 0], [1.6, 1], [2.8, 1], [3.8, 0]]);
      const down = r.key([[5.0, 0], [5.7, 1], [7.2, 1], [8.2, 0]]);
      r.move("body", -0.02 * shift + 0.006 * r.sin(1), -0.022 - 0.006 * b, 0);
      r.rot("body", 0.6 * r.sin(2), 0, 1.0 * shift);
      r.rot("torso", 1.2 * b + 5 * down, 8 * look + 5 * down, -1.4 * shift);
      r.rot("head", -1 * b + 9 * down, 17 * look + 9 * down, -3 * look);
      r.rot("hair", 3 * r.sin(4, 0, 0.2) + 3 * down, 0, 2.5 * r.sin(3, 0.3));
      r.rot("wing", 0, 3.5 * r.sin(2, 0.1) - 3 * look, 1.6 * b);
      r.rot("armL", 3 * r.sin(2, 0.2) - 5 * down, 0, 2 * b);
      r.rot("foreL", -3 * b - 8 * down, 0, 0);
      r.rot("handL", 4 * r.sin(2, 0.1), 0, 0);
      r.foot("FL3", 0, 0.085 * lift, 0.07 * reach, 16 * lift - 10 * reach);
    },
  },

  // アローヘッド: 低く構え、鋏を交互に持ち上げて二度鳴らす。尾の針が先に反応する。
  arrowhead: {
    seconds: 9,
    legs: ["FL", "ML", "BL", "FR", "MR", "BR"].map((k) => [`${k}1`, `${k}2`, `${k}3`]),
    motion(r) {
      const b = r.breath(3, 0, 0.5);
      const left = r.key([[1.6, 0], [2.3, 1], [3.4, 1], [4.2, 0]]);
      const right = r.key([[5.2, 0], [5.9, 1], [7.0, 1], [7.8, 0]]);
      const snapL = r.key([[2.2, 0], [2.42, 1], [2.52, 0], [2.74, 1], [2.84, 0]]);
      const snapR = r.key([[5.8, 0], [6.02, 1], [6.12, 0], [6.34, 1], [6.44, 0]]);
      const alert = r.key([[1.3, 0], [1.6, 1], [2.1, 0.5], [3.4, 0.5], [4.2, 0]])
        + r.key([[4.9, 0], [5.2, 1], [5.7, 0.5], [7.0, 0.5], [7.8, 0]]);
      r.move("body", 0.008 * r.sin(1), -0.012 * b, 0);
      r.rot("body", 0.8 * r.sin(3, 0.2) - 1.2 * (left + right), 2.4 * (left - right), 1.2 * r.sin(1));
      r.rot("clawL", -4 - 14 * left + 1.5 * r.sin(3), 7 * left, 0);
      r.rot("handL", -9 * left, -4 * left, 0);
      r.rot("clawR", -4 - 14 * right + 1.5 * r.sin(3, 0.5), -7 * right, 0);
      r.rot("handR", -9 * right, 4 * right, 0);
      r.rot("jawL", 0, 9 * snapL + 1.5 * r.sin(3), 0);
      r.rot("jawR", 0, -9 * snapR - 1.5 * r.sin(3, 0.5), 0);
      r.chain(["tail1", "tail2", "tail3", "tail4", "tail5"],
        (d, i) => [-1.2 * b + 3.2 * alert * (i < 3 ? -0.6 : 1), (1.4 + 0.5 * i) * r.sin(2, 0, d), (0.8 + 0.4 * i) * r.sin(1, 0, d)], 0.14);
    },
  },

  // ---- 骨なし（部品を直接動かす） ----
  // モッチー: 餅のようにふくらんで縮み、わくわくして三度はずむ。芽がおくれて揺れる。
  mocchi: {
    seconds: 7,
    pinned: ["Foot-1", "Foot1"],
    motion(r) {
      const b = r.breath(3);
      const bounce = (d = 0) => r.key([[2.4, 0], [2.65, 1], [2.9, -0.55], [3.2, 0.9], [3.45, -0.5], [3.75, 0.8], [4.0, -0.35], [4.35, 0.12], [4.6, 0]], d);
      const lean = r.key([[4.9, 0], [5.4, 1], [5.9, 1], [6.5, 0]]);
      const squash = 0.022 * b - 0.075 * bounce();
      const body = r.get("mocchi_motion");
      body.scale.set(1 - squash * 0.55, 1 + squash, 1 - squash * 0.55);
      r.rot("mocchi_offset", 0, 5 * lean + 1.5 * r.sin(1), 5 * lean + 1.2 * r.sin(1, 0.1));
      const sprout = 7 * r.sin(3, 0, 0.3) + 20 * (bounce(0.12) - bounce(0.02)) + 8 * lean;
      r.about("Sprout", r.center("Sprout", 0), [10 * bounce(0.14), 0, sprout]);
      const clap = r.key([[2.3, 0], [2.7, 1], [4.1, 1], [4.7, 0]]);
      for (const [palm, side] of [["Palm1", 1], ["Palm-1", -1]]) {
        const c = r.center(palm);
        r.about(palm, c, [-14 * clap + 6 * r.sin(3, side * 0.1), 0, side * 10 * bounce(0.05)],
          [side * -0.012 * clap, 0.012 * b + 0.045 * clap - 0.02 * bounce(0.06), 0.004 * clap]);
      }
    },
  },

  // ---- 浮遊 ----
  // ウンディーネ: 水の中のように尾びれを送り、ふり返って片手を差し出す。
  undine: {
    seconds: 9,
    base: { clip: "Undine_Float" },
    motion(r) {
      const turn = r.key([[2.8, 0], [4.2, 1], [6.2, 1], [7.8, 0]]);
      const hand = r.key([[3.3, 0], [4.5, 1], [6.0, 1], [7.4, 0]]);
      r.move("undine_core", 0.025 * r.sin(1), 0.05 * r.sin(2, 0.05), 0);
      r.rot("undine_core", 1.5 * r.sin(2, 0.3), 16 * turn + 3 * r.sin(1), 2 * r.sin(1, 0.25));
      r.rot("undine_head", -3 * turn, 12 * turn + 3 * r.sin(1, 0.1), -4 * turn + 1.5 * r.sin(2));
      r.rot("undine_arm1", -26 * hand + 4 * r.sin(2, 0.1), 0, 14 * hand + 5 * r.sin(2));
      r.rot("undine_fore1", -30 * hand + 4 * r.sin(2, 0, 0.3), 0, 6 * r.sin(2, 0, 0.25));
      r.rot("undine_arm-1", 5 * r.sin(2, 0.6), 0, -6 * r.sin(2, 0.5) - 5 * turn);
      r.rot("undine_fore-1", 5 * r.sin(2, 0.5, 0.3), 0, -6 * r.sin(2, 0.5, 0.25));
      r.chain([1, 2, 3, 4, 5, 6].map((i) => `undine_tail${i}`),
        (d, i) => [(1.6 + 0.9 * i) * r.sin(3, 0, d), -2.2 * turn, (0.4 + 0.3 * i) * r.sin(1, 0, d)], 0.26);
      r.pair("undine_fin1", "undine_fin-1", 9 * r.sin(3, 0, 1.75), 0, 6 * r.sin(3, 0, 1.9));
    },
  },

  // ガリ: 仮面だけがゆっくり横を向き、首をかしげて戻る。衣は遅れてねじれる。
  gali: {
    seconds: 10,
    base: { clip: "Gali_Float" },
    motion(r) {
      const look = (d = 0) => r.key([[1.5, 0], [2.9, 1], [4.2, 1], [6.2, -0.8], [7.4, -0.8], [8.8, 0]], d);
      const tilt = r.key([[3.0, 0], [3.5, 1], [4.0, 1], [4.8, 0]]);
      r.move("gali_core", 0.01 * r.sin(1), 0.035 * r.sin(2), 0);
      r.rot("gali_core", 1.2 * r.sin(2, 0.2), 7 * look(0.35), 1.5 * r.sin(1));
      r.move("gali_head", 0, 0.012 * r.sin(2, 0, 0.35) + 0.012 * tilt, 0);
      r.rot("gali_head", 4 * tilt + 1.5 * r.sin(2, 0, 0.3), 24 * look(), -13 * tilt);
      r.rot("gali_mantle1", 0, -2.5 * look(0.6), 0);
      r.rot("gali_mantle2", 2.2 * r.sin(3, 0, 0.2), 5 * look(0.8) - 2.5 * look(0.35), 1.5 * r.sin(2, 0, 0.2));
      r.rot("gali_mantle3", 3.5 * r.sin(3, 0, 0.45), 9 * look(1.0) - 7 * look(0.4), 2.5 * r.sin(2, 0, 0.45));
      r.rot("gali_plume1", 4 * r.sin(3, 0, 0.3), 0, 6 * r.sin(2, 0, 0.3));
      r.rot("gali_plume-1", 4 * r.sin(3, 0.2, 0.3), 0, -6 * r.sin(2, 0, 0.3));
    },
  },
};
