import { Quaternion, Vector3 } from "three";
import { deck } from "./deck.js";

const pi = Math.PI;
const step = 1.0666666667 / 2;
const ease = (x) => {
  x = Math.min(1, Math.max(0, x));
  return x * x * (3 - 2 * x);
};
const angle = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const yaw = (a) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), a);
const mix = (a, b, t) => a + (b - a) * t;
const restWidth = 0.15;
const point = (x, z, a, w = restWidth) => ({ x, z, a, w });
const blend = (a, b, t) =>
  point(
    mix(a.x, b.x, t),
    mix(a.z, b.z, t),
    a.a + angle(b.a - a.a) * t,
    mix(a.w, b.w, t),
  );

// 各点は交互に接地する足の基準。両端だけは両足を揃えるために重ねる。
const walkWidth = 0.025;
const toeCorrection = (16 * pi) / 180;
export function journey(home, bench, returning = false) {
  const x = deck.bench.x - deck.bench.spacing / 2;
  const stand = deck.railRadius - 0.565;
  const railYaw = Math.asin(1.91 / stand);
  const start = point(home.x, home.z, home.ry);
  const end = bench
    ? point(x, deck.bench.z + 0.453, pi)
    : point(-1.91, deck.z - stand * Math.cos(railYaw), railYaw);
  const origin = returning ? end : start;
  const goal = returning ? start : end;
  const marks = [origin, origin];

  // 直線は等分、角は二次ベジェ。制御辺の長さから一歩の上限を保証する。
  function segment(to, corner) {
    const from = marks.at(-1);
    const cx = corner ? corner[0] : (from.x + to.x) / 2;
    const cz = corner ? corner[1] : (from.z + to.z) / 2;
    const bound =
      2 *
      Math.max(
        Math.hypot(cx - from.x, cz - from.z),
        Math.hypot(cx - to.x, cz - to.z),
      );
    const turn = angle(to.a - from.a);
    const count = Math.ceil(Math.max(bound / 0.52, Math.abs(turn) / 0.35));
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const curve = (a, b, c) => mix(mix(a, b, t), mix(b, c, t), t);
      marks.push(
        point(
          curve(from.x, cx, to.x),
          curve(from.z, cz, to.z),
          angle(from.a + turn * t),
          walkWidth,
        ),
      );
    }
  }

  const left = pi / 2;
  const right = -left;
  if (!returning) {
    // 歩き出しは正面を接線にした円弧で、折り返しの途中も歩幅を保つ。
    const radius = 0.67;
    const cx = home.x + radius * Math.cos(home.ry);
    const cz = home.z - radius * Math.sin(home.ry);
    const turn = angle(left - home.ry);
    const steps = Math.ceil(Math.abs(turn) / 0.35);
    for (let i = 1; i <= steps; i++) {
      const a = angle(home.ry + (turn * i) / steps);
      marks.push(
        point(
          cx - radius * Math.cos(a),
          cz + radius * Math.sin(a),
          a,
          walkWidth,
        ),
      );
    }
    segment(point(-1.91, -0.1, 0), [-1.91, cz + radius]);
    if (bench) {
      segment(point(-1.91, -2.36, 0));
      segment(point(-0.91, -3.36, right), [-1.91, -3.36]);
      segment(point(x - 0.98, -3.36, right));
      // ベンチ手前では横から入り、最後は背を座面に向けて下がる。
      segment(goal, [x, -3.36]);
    } else {
      segment(point(-1.91, end.z + 1.4, 0));
      segment(goal, [-1.78, end.z + 0.7]);
    }
  } else {
    if (bench) {
      segment(point(x - 0.76, -3.36, left), [x, -3.36]);
      segment(point(-0.91, -3.36, left));
      segment(point(-1.91, -2.36, pi), [-1.91, -3.36]);
    } else {
      // 手すりから離れながら左へ回り込み、通路へ戻る。
      segment(point(-2.62, end.z + 0.55, left), [-2.2, end.z + 0.18]);
      segment(point(-3.12, end.z + 1.2, pi), [-3.12, end.z + 0.55]);
      segment(point(-2.515, -3.3, (-3 * pi) / 4), [-3.12, -3.905]);
      segment(point(-1.91, -2.1, pi), [-1.91, -2.695]);
    }
    segment(point(-1.91, -0.35, pi));
    segment(point(-1.04, 0.52, right), [-1.91, 0.52]);
    segment(goal, [home.x, 0.52]);
  }
  marks[marks.length - 1] = goal;
  marks.push(goal);
  // 横移動で次の足が支持足側に入る分を、両方の接地点で半分ずつ逃がす。
  // M1で1cmまでの横ずれは通常幅のまま。前後の一歩のうち広い方を採用する。
  for (let i = 2; i < marks.length - 1; i++) {
    const a = marks[i - 1],
      b = marks[i];
    const facing = a.a + angle(b.a - a.a) / 2;
    const lateral =
      (b.x - a.x) * Math.cos(facing) - (b.z - a.z) * Math.sin(facing);
    const inward = (i % 2 ? 1 : -1) * lateral;
    const width = walkWidth + Math.max(0, inward - 0.01) / 2;
    if (i > 2) a.w = Math.max(a.w, width);
    if (i < marks.length - 2) b.w = Math.max(b.w, width);
  }
  return marks;
}

const pos = (b) => b.getWorldPosition(new Vector3());
const rot = (b) => b.getWorldQuaternion(new Quaternion());
function align(b, from, to) {
  const q = new Quaternion().setFromUnitVectors(
    from.normalize(),
    to.normalize(),
  );
  b.quaternion.copy(rot(b.parent).invert().multiply(q).multiply(rot(b)));
}

// 二骨の長さを保つ。pole は膝または肘を曲げる方向。
function reach(upper, lower, tip, target, pole, orientation) {
  const a = pos(upper),
    b = pos(lower),
    c = pos(tip);
  const l = a.distanceTo(b),
    r = b.distanceTo(c);
  const dir = target.clone().sub(a);
  const d = Math.min(dir.length(), l + r - 0.00001);
  dir.normalize();
  const along = (d * d + l * l - r * r) / (2 * d);
  pole.addScaledVector(dir, -pole.dot(dir)).normalize();
  const joint = dir
    .multiplyScalar(along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, l * l - along * along)));
  align(upper, b.sub(a), joint);
  align(lower, pos(tip).sub(pos(lower)), target.sub(pos(lower)));
  tip.quaternion.copy(rot(lower).invert().multiply(orientation));
}

export function createTrip(u, home, bench) {
  const marks = journey(home, bench);
  const routeTime = (marks.length - 2) * step;
  const rest = bench ? 18.2 : 15;
  const lead = 1.1;
  const arrival = lead + routeTime;

  const g = u.group;
  const bone = (name) => g.getObjectByName(name);
  const pelvis = bone("Pelvis"),
    chest = bone("Chest"),
    head = bone("Head");
  const arm = ["UpperArm_R", "LowerArm_R", "Hand_R"].map(bone);
  const legs = ["L", "R"].map((side) =>
    ["UpperLeg_", "LowerLeg_", "Foot_"].map((n) => bone(n + side)),
  );
  const thumb = bone("Thumb1_R");
  const changed = [thumb, pelvis, chest, head, ...arm, ...legs.flat()];
  const base = changed.map((b) => [b.position.clone(), b.quaternion.clone()]);
  const neutral = legs.map((leg) => rot(g).invert().multiply(rot(leg[2])));
  let previous = "";
  function sample(name, time, weight = 0, phase = 0) {
    changed.forEach((b, i) => {
      b.position.copy(base[i][0]);
      b.quaternion.copy(base[i][1]);
    });
    if (previous !== name) {
      u.mixer.stopAllAction();
      u.actions["Lobby_" + name].reset().play().paused = true;
      if (name === "IdleAlive")
        u.actions.Lobby_Walk.reset().play().paused = true;
      previous = name;
    }
    const action = u.actions["Lobby_" + name];
    action.time = time;
    action.setEffectiveWeight(1 - weight);
    if (name === "IdleAlive") {
      u.actions.Lobby_Walk.time = phase;
      u.actions.Lobby_Walk.setEffectiveWeight(weight);
    }
    u.mixer.update(0);
    changed.forEach((b, i) => {
      base[i][0].copy(b.position);
      base[i][1].copy(b.quaternion);
    });
  }
  function place(p) {
    g.position.set(p.x, 0, p.z);
    g.rotation.y = p.a;
  }
  function walk(path, t) {
    const s = Math.max(0, Math.min(path.length - 2 - 1e-8, t / step));
    const i = Math.floor(s),
      f = s - i;
    const a = path[i],
      b = path[i + 1],
      c = path[i + 2];
    const body = blend(blend(a, b, 0.5), blend(b, c, 0.5), f);
    const ramp = ease(s) * ease(path.length - 2 - s);
    const stride =
      mix(
        Math.hypot(b.x - a.x, b.z - a.z),
        Math.hypot(c.x - b.x, c.z - b.z),
        ease(f),
      ) / 0.52;
    sample("IdleAlive", 0, ramp * (0.32 + 0.68 * stride), (s % 2) * step);
    place(body);
    head.rotateY(
      angle(blend(b, c, f).a - body.a) * 0.33 +
        (path === marks ? 0.28 : -0.28) *
          ease((t + lead) / lead) *
          (1 - ease(s)),
    );
    pelvis.position.y -= ramp * (0.014 + 0.028 * (1 - stride));
    const world = rot(g.parent);
    const walking = (mark) =>
      mark === path[0] || mark === path.at(-1) ? 0 : 1;
    for (const [j, leg] of legs.entries()) {
      const swing = i % 2 !== j;
      const h = ease((f - 0.06) / 0.88);
      const p = swing ? blend(a, c, h) : b;
      const q = yaw(p.a);
      const foot = new Vector3((j ? 1 : -1) * p.w, 0.115, 0).applyQuaternion(q);
      foot.x += p.x;
      foot.z += p.z;
      if (swing) foot.y += 0.065 * Math.sin(pi * h);
      // M1の靴底は骨の中立姿勢で約21度外向き。補正も接地点に固定し、
      // 待機姿勢への復帰は遊脚の間だけ行う。
      const weight = swing ? mix(walking(a), walking(c), h) : walking(b);
      const side = j ? 1 : -1;
      const facing = world.clone().multiply(q);
      reach(
        ...leg,
        g.parent.localToWorld(foot),
        new Vector3(side * 0.12 * weight, 0, -1).applyQuaternion(facing),
        facing
          .multiply(yaw(side * toeCorrection * weight))
          .multiply(neutral[j]),
      );
    }
  }
  function lean(t) {
    sample("IdleAlive", 0);
    const w = ease(t / 1.65) * ease((rest - t) / 1.65);
    chest.rotateX((-0.24 + 0.008 * Math.sin(t * 1.5)) * w);
    head.rotateX(0.2 * w);
    head.rotateY(0.28 * w * Math.sin(t * 0.59));
    const wrist = pos(arm[2]).lerp(
      g.localToWorld(new Vector3(0.24, 1.097, -0.468)),
      w,
    );
    wrist.y += 0.18 * Math.sin(pi * w);
    // M1の右手ローカル軸を笠木の接線と掌の向きに合わせる。
    const grip = new Quaternion(
      -0.21619,
      -0.77196,
      0.20608,
      0.56114,
    ).normalize();
    const tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.4);
    const hand = rot(arm[2]).slerp(rot(g).multiply(tilt).multiply(grip), w);
    const pole = pos(arm[1])
      .sub(pos(arm[0]))
      .normalize()
      .lerp(new Vector3(0.45, -0.5, 1).applyQuaternion(rot(g)), w);
    reach(...arm, wrist, pole, hand);
    // 握り用の親指を開き、笠木の手前側へ添える。
    thumb.position.add(
      new Vector3(-0.045, 0.073, -0.023)
        .applyQuaternion(grip.invert().multiply(tilt.invert()))
        .multiplyScalar(w),
    );
  }
  const back = journey(home, bench, true);
  const returnTime = (back.length - 2) * step;
  const total = arrival + rest + lead + returnTime;
  return {
    duration: total,
    arrival,
    rest,
    pose(t) {
      if (t < arrival) walk(marks, t - lead);
      else if (t < arrival + rest) {
        place(marks.at(-1));
        const s = t - arrival;
        if (!bench) lean(s);
        else if (s < 3.5) sample("SitDown", s);
        else if (s < 15.5)
          sample(s >= 7.5 && s < 11.5 ? "SitIdle" : "SitQuiet", (s - 3.5) % 4);
        else sample("StandUp", s - 15.5);
      } else walk(back, t - arrival - rest - lead);
      return g.position;
    },
  };
}
