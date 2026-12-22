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
const point = (x, z, a, w = 0.15) => ({ x, z, a, w });
const blend = (a, b, t) =>
  point(
    mix(a.x, b.x, t),
    mix(a.z, b.z, t),
    a.a + angle(b.a - a.a) * t,
    mix(a.w, b.w, t),
  );

// 支持足ごとの接地点。旋回は最大40度ずつ踏み替え、短い区間ほど歩幅を詰める。
function journey(home, bench, returning = false) {
  const x = deck.bench.x - deck.bench.spacing / 2;
  const stand = deck.railRadius - 0.565;
  const railYaw = Math.asin(1.91 / stand);
  const targets = [
    [-0.42, 0.3],
    [-0.54, 0.82],
    [-1.91, 0.82],
    ...(bench
      ? [
          [-1.91, -3.38],
          [x, -3.4],
          [x, deck.bench.z + 0.713],
        ]
      : [[-1.91, deck.z - stand * Math.cos(railYaw)]]),
  ];
  const start = point(home.x, home.z, home.ry);
  const end = bench
    ? point(x, deck.bench.z + 0.453, pi)
    : point(...targets.at(-1), railYaw);
  if (returning) {
    if (!bench) targets.pop();
    targets.reverse();
    targets.push([home.x, home.z]);
  }
  const origin = returning ? end : start;
  const marks = [origin, origin];
  function turn(a) {
    const p = marks.at(-1);
    const d = angle(a - p.a);
    const n = Math.ceil(Math.abs(d) / 0.7);
    for (let i = 1; i <= n; i++)
      marks.push(point(p.x, p.z, p.a + (d * i) / n, 0.12));
  }
  for (const [tx, tz] of targets) {
    const p = marks.at(-1);
    const dx = tx - p.x,
      dz = tz - p.z;
    const a = returning && tx === home.x ? home.ry : Math.atan2(-dx, -dz);
    if (marks.length > 2 || returning) turn(a);
    const count = Math.ceil(Math.hypot(dx, dz) / 0.52);
    for (let i = 1; i <= count; i++) {
      marks.push(
        point(
          p.x + (dx * i) / count,
          p.z + (dz * i) / count,
          a,
          i === count ? 0.12 : 0.066,
        ),
      );
    }
  }
  const goal = returning ? start : end;
  turn(goal.a);
  marks.push(goal, goal);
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
  const neutral = rot(g).invert().multiply(rot(legs[0][2]));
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
    for (const [j, leg] of legs.entries()) {
      const swing = i % 2 !== j;
      const h = ease((f - 0.06) / 0.88);
      const p = swing ? blend(a, c, h) : b;
      const q = yaw(p.a);
      const foot = new Vector3((j ? 1 : -1) * p.w, 0.115, 0).applyQuaternion(q);
      foot.x += p.x;
      foot.z += p.z;
      if (swing) foot.y += 0.065 * Math.sin(pi * h);
      const facing = world.clone().multiply(q);
      reach(
        ...leg,
        g.parent.localToWorld(foot),
        new Vector3(0, 0, -1).applyQuaternion(facing),
        facing.multiply(neutral),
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
