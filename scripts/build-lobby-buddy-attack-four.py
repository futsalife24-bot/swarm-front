"""Append review-only attack clips to four lobby buddies (ham, liger, nendoro, shinryu).

Nothing is re-exported: the source GLB's JSON entries and binary bytes stay as they
are, and one new animation plus its small float buffers are appended at the end.
Standard library only.

  python scripts/build-lobby-buddy-attack-four.py REPO OUT_DIR --base-commit SHA [--variants]
"""

from __future__ import annotations

import argparse
import json
import math
import struct
import subprocess
from pathlib import Path

# ---------------------------------------------------------------- small maths


def add(a, b):
    return tuple(x + y for x, y in zip(a, b))


def sub(a, b):
    return tuple(x - y for x, y in zip(a, b))


def norm(v):
    n = math.sqrt(sum(x * x for x in v))
    return tuple(x / n for x in v)


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def qinv(q):
    return (-q[0], -q[1], -q[2], q[3])


def qrot(q, v):
    x, y, z, _ = qmul(qmul(q, (*v, 0.0)), qinv(q))
    return (x, y, z)


def euler(x=0.0, y=0.0, z=0.0):
    """Degrees. Applied pitch (X) first, then roll (Z), then yaw (Y), in the parent frame."""

    def axis(i, deg):
        h = math.radians(deg) / 2
        q = [0.0, 0.0, 0.0, math.cos(h)]
        q[i] = math.sin(h)
        return tuple(q)

    return qmul(axis(1, y), qmul(axis(2, z), axis(0, x)))


def qbetween(a, b):
    a, b = norm(a), norm(b)
    c = (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
    return norm((*c, 1.0 + sum(x * y for x, y in zip(a, b))))


EASE = {
    "io": lambda u: u * u * (3 - 2 * u),
    "in": lambda u: u**1.6,
    "wind": lambda u: 0.65 * EASE["io"](u) + 0.35 * EASE["out"](u),
    "push": lambda u: u**1.25,
    "out": lambda u: 1 - (1 - u) ** 2.4,
    "lin": lambda u: u,
}


def curve(*keys):
    """keys: (time, value[, ease used to arrive at this key]). Constant outside."""

    def at(t):
        if t <= keys[0][0]:
            return keys[0][1]
        for k0, k1 in zip(keys, keys[1:]):
            if t <= k1[0]:
                u = (t - k0[0]) / (k1[0] - k0[0])
                return k0[1] + (k1[1] - k0[1]) * EASE[k1[2] if len(k1) > 2 else "io"](u)
        return keys[-1][1]

    return at


def late(fn, seconds):
    return lambda t: fn(t - seconds)


# --------------------------------------------------------------------- motions
# Each motion returns, for a time t, {node: (translation offset, rotation, scale)}.
# Rotations are deltas in the bone's parent frame; every rest rotation is identity.
# +X rotation tips an upright bone forward and swings a hanging leg back;
# +Y rotation turns the body toward its own left (+X side).

ONE = (1.0, 1.0, 1.0)
NOROT = (0.0, 0.0, 0.0, 1.0)
ZERO = (0.0, 0.0, 0.0)


def ham_legs(out, hips_t, hips_q, feet):
    """Feet hang off Root, so swing each thigh to keep pointing at its own foot."""
    hips_rest = (0.0, 0.42, -0.04)
    for side, sx in (("L", 1), ("R", -1)):
        hip_local = (0.27 * sx, -0.02, 0.02)
        foot_rest = (0.348 * sx, 0.12, 0.02)
        rest_vec = sub(foot_rest, add(hips_rest, hip_local))
        hip = add(add(hips_rest, hips_t), qrot(hips_q, hip_local))
        now = sub(add(foot_rest, feet[side]), hip)
        # Shorten the thigh with the gap so its shell never reaches the floor in a crouch.
        k = min(1.0, math.dist(now, ZERO) / math.dist(rest_vec, ZERO))
        out["Thigh" + side] = (ZERO, qmul(qinv(hips_q), qbetween(rest_vec, now)), (k**-0.3, k, k**-0.3))
        out["Foot" + side] = (feet[side], NOROT, ONE)


def ham_cross():
    """Step-in right cross: the whole upper body turns behind one big glove."""
    A, I, H, F, E = 0.17, 0.30, 0.36, 0.44, 0.80
    hz = curve((0, 0), (A, -0.07, "wind"), (I, 0.115, "push"), (H, 0.12, "lin"), (F, 0.11), (0.60, 0.025), (E, 0))
    hy = curve((0, 0), (A, -0.05, "wind"), (I, -0.02, "push"), (H, -0.02), (F, -0.035), (0.60, -0.015), (E, 0))
    hyaw = curve((0, 0), (A, -12, "wind"), (I, 12, "push"), (H, 12), (F, 14), (0.60, 3), (E, 0))
    yaw = curve((0, 0), (A, -27, "wind"), (I, 27, "push"), (H, 27.4), (F, 31, "out"), (0.60, 4), (0.68, -2), (E, 0))
    pitch = curve((0, 0), (A, -7, "wind"), (I, 9, "push"), (H, 9), (F, 10, "out"), (0.60, 1), (E, 0))
    arm_x = curve((0, 0), (A, 12, "wind"), (I, -5, "push"), (H, -5), (F, 6), (0.60, 2), (E, 0))
    arm_y = curve((0, 0), (A, -12, "wind"), (I, -5, "push"), (H, -5), (F, -2), (E, 0))
    reach = curve((0, 0), (A, -0.05, "wind"), (I, 0.13, "push"), (H, 0.13), (F, 0.09), (0.60, 0), (E, 0))
    push = curve((0, 0), (A, -0.03, "wind"), (I, 0.11, "push"), (H, 0.11), (F, 0.08), (0.60, 0), (E, 0))
    pop = curve((0, 1), (0.20, 1), (I, 1.10, "push"), (H, 1.11), (F, 1.0), (E, 1))
    guard = curve((0, 0), (A, -4), (I, -10, "push"), (H, -10), (0.60, -2), (E, 0))
    guard_y = curve((0, 0), (A, 17, "wind"), (I, 0), (E, 0))  # keep the left glove off the cheek
    head_yaw = curve((0, 0), (A, 20, "wind"), (I, -30, "push"), (H, -30.4), (F, -34), (0.60, -5), (E, 0))
    head_x = curve((0, 0), (A, 5), (I, -17, "push"), (H, -17), (F, -16), (0.60, 0), (E, 0))
    drop = curve((0, 0), (A, 0.02, "wind"), (I, 0.045, "push"), (F, 0.045), (0.60, 0.01), (E, 0))  # shoulder clears the chin
    ear = curve((0, 0), (A, 9), (I, -20, "push"), (H, -24), (0.46, 12), (0.58, -5), (0.70, 0))
    tail = curve((0, 0), (A, 14), (I, -15), (H, -15), (0.48, 8), (E - 0.02, 0))
    step_z = curve((0.03, 0), (A, 0.10), (0.48, 0.10), (0.62, 0))

    def lift(t):
        for a, b, h in ((0.03, A, 0.05), (0.48, 0.62, 0.04)):
            if a < t < b:
                return h * math.sin(math.pi * (t - a) / (b - a))
        return 0.0

    def pose(t):
        out = {}
        hq = euler(y=hyaw(t))
        ht = (0.0, hy(t), hz(t))
        out["Hips"] = (ht, hq, ONE)
        ham_legs(out, ht, hq, {"L": (0.0, lift(t), step_z(t)), "R": ZERO})
        out["Chest"] = (ZERO, euler(x=pitch(t), y=yaw(t)), ONE)
        out["Head"] = (ZERO, euler(x=head_x(t), y=head_yaw(t)), ONE)
        out["UpperArmR"] = ((-0.3 * drop(t), -drop(t), push(t)), euler(x=arm_x(t), y=arm_y(t)), ONE)
        out["FistR"] = ((0.0, 0.0, reach(t)), NOROT, (pop(t),) * 3)
        out["UpperArmL"] = ((0.0015 * guard_y(t), -0.0015 * guard_y(t), 0.0), euler(x=guard(t), y=guard_y(t)), ONE)
        for s in "LR":
            out["Ear" + s] = (ZERO, euler(x=late(ear, 0.03)(t)), ONE)
            out["EarTip" + s] = (ZERO, euler(x=1.5 * late(ear, 0.05)(t)), ONE)
        out["Tail"] = (ZERO, euler(y=tail(t)), ONE)
        return out

    return dict(times=(A, I, H, F, E), pose=pose, planted=["FootR"], start="bind")


LIGER_LEGS = {  # upper-joint offset from body, upper vector, lower vector, bend sign
    "FL": ((0.1, 0.03, 0.21), (0.009, -0.29, 0.01), (0.003, -0.225, 0.005), 1),
    "FR": ((-0.1, 0.03, 0.21), (-0.009, -0.29, 0.044), (-0.003, -0.225, 0.005), 1),
    "HL": ((0.07, -0.02, -0.21), (-0.012, -0.27, -0.145), (-0.006, -0.195, 0.01), -1),
    "HR": ((-0.07, -0.02, -0.21), (0.012, -0.27, -0.065), (0.006, -0.195, 0.01), -1),
}
LIGER_BODY = (0.0, 0.56, -0.03)


def rounded_legs(nodes):
    """Replace the rounded offsets above with the exact ones stored in the file."""
    by = {n.get("name"): n for n in nodes if "mesh" not in n}
    for leg, (_, _, _, sign) in list(LIGER_LEGS.items()):
        LIGER_LEGS[leg] = tuple(tuple(by[f"{leg}{i}"]["translation"]) for i in (1, 2, 3)) + (sign,)
    global LIGER_BODY
    LIGER_BODY = tuple(by["body"]["translation"])


def liger_leg(out, leg, body_t, body_q, move, paw_pitch=0.0):
    """Two-bone IK that keeps the paw where it is told to be, in world space."""
    off, u1, u2, sign = LIGER_LEGS[leg]
    hip = add(add(LIGER_BODY, body_t), qrot(body_q, off))
    ankle = add(add(add(add(LIGER_BODY, off), u1), u2), move)
    want = sub(ankle, hip)
    dist = math.sqrt(sum(x * x for x in want))

    def tip(k):
        return add(u1, qrot(euler(x=k), u2))

    def length(k):
        return math.sqrt(sum(x * x for x in tip(k)))

    # The straightest angle, then bend from there in the leg's natural direction.
    straight = min((k * 0.25 for k in range(-160, 161)), key=lambda k: -length(k))
    if dist > length(straight) + 1e-4:
        raise ValueError(f"{leg}: over-extended {dist:.4f} > {length(straight):.4f}")
    lo, hi = 0.0, 140.0
    for _ in range(48):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if length(straight + sign * mid) > dist else (lo, mid)
    k = straight + sign * lo
    upper_world = qbetween(tip(k), want)
    out[leg + "1"] = (ZERO, qmul(qinv(body_q), upper_world), ONE)
    out[leg + "2"] = (ZERO, euler(x=k), ONE)
    out[leg + "3"] = (ZERO, qmul(qinv(qmul(upper_world, euler(x=k))), euler(x=paw_pitch)), ONE)


def liger_rake():
    """Selected A: two charging steps, a leap, then the original right-claw rake."""
    A, I, H, F, E = 0.32, 0.52, 0.60, 0.70, 1.30
    bz = curve((0, 0), (0.12, 0.06), (0.24, 0.14), (A, 0.12),
               (0.44, 0.35, "push"), (I, 0.48, "in"), (H, 0.49),
               (0.78, 0.28), (0.88, 0.20), (1.13, 0), (E, 0))
    by = curve((0, 0), (0.12, -0.015), (0.24, -0.03), (A, -0.07),
               (0.44, 0.13, "push"), (I, 0.11), (H, 0.07),
               (0.78, -0.06), (0.88, -0.04), (1.02, -0.02), (1.15, 0), (E, 0))
    bx = curve((0, 0), (0.12, 4), (A, -7), (0.44, 13, "push"), (I, 11),
               (H, 9), (0.78, 3), (1.15, 0), (E, 0))
    byaw = curve((0, 0), (A, -4), (I, 5, "in"), (H, 5), (0.78, 1), (1.15, 0), (E, 0))
    broll = curve((0, 0), (A, 3), (I, -4, "in"), (H, -4), (0.78, 0), (E, 0))
    neck = curve((0, 0), (A, -8), (0.44, 10, "push"), (I, 17), (H, 16), (0.78, 1), (1.15, 0), (E, 0))
    head = curve((0, 0), (A, 10), (I, 3, "in"), (H, 2), (0.78, -2), (1.15, 0), (E, 0))
    ears = curve((0, 0), (A, -26), (I, -30), (0.68, 8), (0.82, -3), (1.15, 0), (E, 0))
    tail = curve((0, 0), (A, 12), (0.44, -18), (I, -22), (0.72, 8), (0.90, -3), (1.15, 0), (E, 0))
    # Alternating forepaws make the approach read as a run. All four paws leave
    # the floor for the leap, so none is planted for the entire clip.
    fl_y = curve((0, 0), (0.09, 0.07), (0.19, 0), (A, 0),
                 (0.44, 0.22), (I, 0.20), (H, 0.15), (0.78, 0),
                 (0.90, 0.08), (1.08, 0), (E, 0))
    fl_z = curve((0, 0), (0.14, 0.10), (A, 0.10),
                 (0.44, 0.33), (I, 0.35), (H, 0.36), (0.78, 0.30),
                 (0.86, 0.30), (1.08, 0), (E, 0))
    fr_y = curve((0, 0), (0.20, 0.08), (A, 0.13),
                 (0.44, 0.23), (I, 0.17, "in"), (H, 0.10), (0.78, 0),
                 (0.92, 0.08), (1.10, 0), (E, 0))
    fr_z = curve((0, 0), (0.12, 0.03), (0.25, 0.16), (A, 0.16),
                 (0.44, 0.35), (I, 0.54, "in"), (H, 0.57), (0.72, 0.35), (0.78, 0.35),
                 (0.90, 0.35), (1.10, 0), (E, 0))
    hind_y = curve((0, 0), (0.16, 0.04), (0.24, 0), (A, 0),
                   (0.44, 0.24), (I, 0.25), (H, 0.18), (0.78, 0),
                   (0.96, 0.08), (1.15, 0), (E, 0))
    hind_z = curve((0, 0), (0.16, 0.06), (0.24, 0.10), (A, 0.10),
                   (0.44, 0.20), (I, 0.35),
                   (H, 0.34), (0.78, 0.30), (0.93, 0.30), (1.15, 0), (E, 0))
    claw = curve((0, 0), (A, -24), (0.44, -30), (I, 5, "push"),
                 (H, 22), (0.78, 0), (E, 0))

    def pose(t):
        out = {}
        q = euler(x=bx(t), y=byaw(t), z=broll(t))
        b = (0.0, by(t), bz(t))
        out["body"] = (b, q, ONE)
        liger_leg(out, "FL", b, q, (0.0, fl_y(t), fl_z(t)))
        liger_leg(out, "FR", b, q, (0.0, fr_y(t), fr_z(t)), claw(t))
        for leg in ("HL", "HR"):
            liger_leg(out, leg, b, q, (0.0, hind_y(t), hind_z(t)))
        out["neck"] = (ZERO, euler(x=neck(t), y=-0.5 * byaw(t)), ONE)
        out["head"] = (ZERO, euler(x=head(t), y=-0.4 * byaw(t), z=-broll(t)), ONE)
        out["earL"] = (ZERO, euler(x=ears(t)), ONE)
        out["earR"] = (ZERO, euler(x=ears(t)), ONE)
        for i, gain in ((1, 1.0), (2, 0.75), (3, 0.6)):
            out[f"tail{i}"] = (ZERO, euler(x=gain * late(tail, 0.035 * (i - 1))(t)), ONE)
        return out

    return dict(times=(A, I, H, F, E), pose=pose, planted=[], start="bind", rate=60)


def nendoro_slam():
    """Squash like clay, then swing the heavy head forward and down like a hammer."""
    A, I, H, F, E = 0.26, 0.40, 0.47, 0.55, 1.05
    bend = curve((0, 0), (A, -22, "out"), (I, 56, "push"), (H, 56.4, "lin"), (F, 60, "out"), (0.75, -9), (0.89, 4), (E, 0))
    tall = curve((0, 1), (A, 0.80, "out"), (0.35, 1.10), (I, 1.02, "lin"), (H, 1.02), (F, 0.99), (0.75, 1.05), (0.89, 0.985), (E, 1))
    head_k = curve((0, 0), (A, 0.02), (0.36, -0.05), (I, 0.12, "in"), (H, 0.10), (F, 0.0), (E, 0))
    fin = curve((0, 0), (A, 22, "out"), (0.34, 30), (0.44, 0, "in"), (0.53, 8, "out"), (0.61, 0, "in"), (0.74, 5), (0.90, 0))

    def spine(t):
        theta, k = math.radians(bend(t)), tall(t)

        def at(y):
            if y <= 0.09:
                return 0.0, (0.0, y * k, 0.0)
            s = (y - 0.09) / 0.71
            length = (y - 0.09) * k
            phi = theta * s
            if abs(phi) < 1e-6:
                return phi, (0.0, 0.09 * k + length, 0.0)
            r = length / phi
            return phi, (0.0, 0.09 * k + r * math.sin(phi), r * (1 - math.cos(phi)))

        return at

    rows = [0.0, 0.09, 0.2, 0.34, 0.5, 0.66]
    cols = [-0.25, -0.12, 0.0, 0.12, 0.25]

    def pose(t):
        out = {}
        at = spine(t)
        k = tall(t)
        fat = k**-0.6
        for r, y in enumerate(rows):
            phi, c = at(y)
            wide = 1 + (fat - 1) * (0.08 if r == 0 else 0.5 if r == 1 else 0.8 if r == 5 else 1.0)
            for j, z in enumerate(cols):
                p = add(c, (0.0, -z * wide * math.sin(phi), z * wide * math.cos(phi)))
                if r == 0:
                    p = (0.0, 0.0, z * wide)
                out[f"b{r}_{j}"] = (sub(p, (0.0, y, z)), euler(x=math.degrees(phi)), (wide, k, wide))
        phi, c = at(0.8)
        s = head_k(t)
        out["head"] = (sub(c, (0.0, 0.8, 0.0)), euler(x=math.degrees(phi)), (1 + s * 0.45, 1 + s * 0.45, 1 - s))
        # Fins: root follows the body wall, the rest curls up along its own length.
        bulge = 1 + (fat - 1)
        root_phi, root_c = at(0.27)
        zshift = root_c[2]
        for side, sx in (("L", 1), ("R", -1)):
            total = math.radians(fin(t))
            x0, px, py = 0.15, 0.15 * bulge, 0.12
            prev = 0.15
            for i, x in enumerate((0.15, 0.21, 0.27, 0.34, 0.6)):
                a_mid = total * ((x + prev) / 2 - x0) / 0.45
                px += (x - prev) * math.cos(a_mid)
                py += (x - prev) * math.sin(a_mid)
                prev = x
                a = total * (x - x0) / 0.45
                follow = zshift * max(0.0, 1 - (x - x0) / 0.12)
                out[f"fin{side}{i}"] = (
                    (sx * (px - x), py - 0.12, follow),
                    euler(z=sx * math.degrees(a)),
                    ONE,
                )
        return out

    return dict(times=(A, I, H, F, E), pose=pose, planted=[f"b0_{j}" for j in range(5)], start="Idle")


def shinryu_strike():
    """Coil the neck like a snake, throw the head forward, let the wave run down the back."""
    A, I, H, F, E = 0.28, 0.40, 0.46, 0.60, 1.16
    cz = curve((0, 0), (A, -0.28, "out"), (I, 0.42, "in"), (H, 0.45, "lin"), (F, 0.40), (0.90, 0.06), (E, 0))
    cy = curve((0, 0), (A, 0.12, "out"), (I, -0.04, "in"), (H, -0.05), (F, -0.07), (0.90, 0.02), (E, 0))
    cx = curve((0, 0), (A, -7, "out"), (I, 5, "in"), (H, 5), (F, 5), (0.90, 0), (E, 0))
    chest = curve((0, 0), (A, -14, "out"), (I, 12, "in"), (H, 12), (F, 13), (0.90, -1), (E, 0))
    neck = curve((0, 0), (A, -27, "out"), (I, 34, "in"), (H, 34), (F, 32), (0.90, -3), (E, 0))
    head = curve((0, 0), (A, 34, "out"), (I, -31, "in"), (H, -31), (F, -26), (0.90, 3), (E, 0))
    sway = curve((0, 0), (A, 7, "out"), (I, -3, "in"), (H, -3), (0.66, 2), (0.95, 0))
    wave = curve((0, 0), (A, 2), (I, -2), (0.50, -4.5), (0.68, 8), (0.86, -1.5), (0.98, 0))
    fore = curve((0, 0), (A, 16, "out"), (I, -26, "in"), (H, -26), (F, -20), (0.92, 2), (E, 0))
    shin = curve((0, 0), (A, 18, "out"), (I, -8, "in"), (H, -8), (F, -4), (0.92, 0), (E, 0))
    hind = curve((0, 0), (A, -8), (I, 14), (H, 18), (F, 20), (0.92, -2), (E, 0))
    whisk = curve((0, 0), (A, 10), (I, -16), (H, -18), (0.64, 9), (0.84, -3), (1.02, 0))

    def pose(t):
        out = {}
        out["shinryu_core"] = ((0.0, cy(t), cz(t)), euler(x=cx(t)), ONE)
        out["shinryu_chest"] = (ZERO, euler(x=chest(t), y=0.6 * sway(t)), ONE)
        out["shinryu_neck"] = (ZERO, euler(x=neck(t), y=-0.8 * sway(t)), ONE)
        out["shinryu_head"] = (ZERO, euler(x=head(t), y=0.4 * sway(t)), ONE)
        for i in range(1, 7):
            d = 0.035 * (i - 1)
            gain = 0.55 + 0.09 * i
            yaw = late(sway, d)(t) * (1 if i % 2 else -1) * 0.7
            if i == 1:  # cancel part of the core pitch so the long tail does not see-saw
                out["shinryu_spine1"] = (ZERO, euler(x=-0.8 * cx(t) + gain * wave(t), y=yaw), ONE)
            else:
                out[f"shinryu_spine{i}"] = (ZERO, euler(x=gain * late(wave, d)(t), y=yaw), ONE)
        for leg in ("fl", "fr"):
            lag = 0.0 if leg == "fr" else 0.02
            out["shinryu_leg_" + leg] = (ZERO, euler(x=late(fore, lag)(t)), ONE)
            out["shinryu_shin_" + leg] = (ZERO, euler(x=late(shin, lag)(t)), ONE)
        for leg in ("hl", "hr"):
            lag = 0.0 if leg == "hr" else 0.025
            out["shinryu_leg_" + leg] = (ZERO, euler(x=late(hind, lag)(t)), ONE)
        for s in ("-1", "1"):
            for i, gain in ((1, 0.8), (2, 1.0), (3, 1.2)):
                out[f"shinryu_whisker{s}_{i}"] = (ZERO, euler(x=gain * late(whisk, 0.035 * i)(t)), ONE)
        return out

    return dict(times=(A, I, H, F, E), pose=pose, planted=[], start="Shinryu_Float")


def ham_uppercut():
    """Alternative: crouch like a rabbit, then spring off both feet behind a rising right glove."""
    A, I, H, F, E = 0.22, 0.35, 0.42, 0.52, 0.92
    hop = curve((0.25, 0), (I, 0.13, "out"), (H, 0.15), (0.57, 0, "in"))
    hy = curve((0, 0), (A, -0.11, "out"), (I, 0.02, "push"), (H, 0.02), (0.57, 0), (0.65, -0.07, "out"), (E, 0))
    hz = curve((0, 0), (A, -0.05, "out"), (I, 0.05, "push"), (H, 0.05), (0.57, 0.02), (E, 0))
    yaw = curve((0, 0), (A, -24, "out"), (I, 20, "push"), (H, 20), (F, 22), (0.70, -2), (E, 0))
    pitch = curve((0, 0), (A, 13, "out"), (I, -12, "push"), (H, -13), (F, -8), (0.65, 6), (E, 0))
    arm_x = curve((0, 0), (A, 26, "out"), (I, -34, "push"), (H, -36), (F, -26), (0.68, 4), (E, 0))
    arm_y = curve((0, 0), (A, -10), (I, -12), (H, -12), (0.68, 0), (E, 0))
    reach = curve((0, 0), (A, -0.04), (I, 0.09, "push"), (H, 0.09), (0.64, 0), (E, 0))
    guard = curve((0, 0), (A, -5), (I, 12), (H, 12), (0.68, 0), (E, 0))
    head_yaw = curve((0, 0), (A, 26, "out"), (I, -4, "push"), (H, -4), (0.68, 0), (E, 0))
    head_x = curve((0, 0), (A, -9), (I, 6), (H, 6), (0.68, -3), (E, 0))
    head_z = curve((0, 0), (A, 0), (I, -9), (H, -9), (0.68, 0), (E, 0))
    ear = curve((0, 0), (A, 10), (I, -24), (H, -20), (0.57, 6), (0.65, 16), (0.78, -5), (0.90, 0))
    toe = curve((0.25, 0), (I, 24), (H, 18), (0.57, 0))

    def pose(t):
        out = {}
        up = hop(t)
        hq = euler(y=0.4 * yaw(t))
        ht = (0.0, hy(t) + up, hz(t))
        out["Hips"] = (ht, hq, ONE)
        feet = {"L": (0.0, up, 0.0), "R": (0.0, up, -0.02 * up / 0.15)}
        ham_legs(out, ht, hq, feet)
        for s in "LR":
            off, _, _ = out["Foot" + s]
            out["Foot" + s] = (add(off, (0.0, 0.0032 * toe(t), 0.0)), euler(x=toe(t)), ONE)
        out["Chest"] = (ZERO, euler(x=pitch(t), y=yaw(t)), ONE)
        out["Head"] = (ZERO, euler(x=head_x(t), y=head_yaw(t), z=head_z(t)), ONE)
        out["UpperArmR"] = (ZERO, euler(x=arm_x(t), y=arm_y(t)), ONE)
        out["FistR"] = ((0.0, 0.0, reach(t)), NOROT, ONE)
        out["UpperArmL"] = (ZERO, euler(x=guard(t)), ONE)
        for s in "LR":
            out["Ear" + s] = (ZERO, euler(x=late(ear, 0.0)(t)), ONE)
            out["EarTip" + s] = (ZERO, euler(x=1.5 * late(ear, 0.02)(t)), ONE)
        out["Tail"] = (ZERO, euler(x=-0.8 * pitch(t)), ONE)
        return out

    return dict(times=(A, I, H, F, E), pose=pose, planted=[], start="bind")


def liger_pounce():
    """Alternative: rear up on the hind legs and drop both forepaws together."""
    A, I, H, F, E = 0.26, 0.40, 0.47, 0.56, 1.00
    tilt = curve((0, 0), (0.08, 3), (A, -27, "out"), (I, 8, "push"), (H, 8), (F, 9), (0.80, 0), (E, 0))
    hipz = curve((0, 0), (0.08, -0.02), (A, 0.0), (I, 0.055, "push"), (H, 0.055), (F, 0.05), (0.80, 0.01), (E, 0))
    hipy = curve((0, 0), (0.08, -0.045), (A, -0.06), (I, -0.05), (H, -0.052), (F, -0.065), (0.80, -0.015), (E, 0))
    neck = curve((0, 0), (A, 10, "out"), (I, 14, "push"), (H, 14), (F, 16), (0.80, 1), (E, 0))
    head = curve((0, 0), (A, 12, "out"), (I, 4), (H, 4), (0.80, -2), (E, 0))
    ears = curve((0, 0), (A, -24), (I, -30), (H, -30), (0.62, 8), (0.78, 0))
    tail = curve((0, 0), (A, 16), (I, -14), (H, -20), (0.62, 7), (0.76, -3), (0.88, 0))

    def paw(shift, back):
        py = curve((0.05 + shift, 0), (A + shift, 0.43, "out"), (I, 0, "in"), (back, 0),
                   (back + 0.08, 0.05), (back + 0.16, 0, "in"))
        pz = curve((0.05 + shift, 0), (A + shift, 0.15, "out"), (0.34, 0.25, "lin"), (I, 0.19, "lin"),
                   (back, 0.19), (back + 0.16, 0))
        pp = curve((0.05, 0), (0.15, 45), (A, -10), (0.34, -25), (I, 0, "in"), (back, 0),
                   (back + 0.07, 22), (back + 0.16, 0))
        return lambda t: ((0.0, py(t), pz(t)), pp(t))

    paws = {"FR": paw(0.0, 0.58), "FL": paw(0.02, 0.70)}

    def pose(t):
        out = {}
        q = euler(x=tilt(t))
        pivot = (0.0, -0.02, -0.21)
        b = add(sub(pivot, qrot(q, pivot)), (0.0, hipy(t), hipz(t)))
        out["body"] = (b, q, ONE)
        for leg in ("HL", "HR"):
            liger_leg(out, leg, b, q, ZERO)
        for leg, fn in paws.items():
            move, turn = fn(t)
            liger_leg(out, leg, b, q, move, turn)
        out["neck"] = (ZERO, euler(x=neck(t)), ONE)
        out["head"] = (ZERO, euler(x=head(t)), ONE)
        out["earL"] = out["earR"] = (ZERO, euler(x=ears(t)), ONE)
        for i, gain in ((1, 1.0), (2, 0.75), (3, 0.6)):
            out[f"tail{i}"] = (ZERO, euler(x=gain * late(tail, 0.035 * (i - 1))(t)), ONE)
        return out

    return dict(times=(A, I, H, F, E), pose=pose, planted=["HL3", "HR3"], start="bind", rate=60)


def shinryu_dive():
    """Alternative: rear up tall with the forelegs raised, then bring the horned head down."""
    A, I, H, F, E = 0.44, 0.59, 0.66, 0.82, 1.45
    cz = curve((0, 0), (A, -0.30), (I, 0.36, "push"), (H, 0.38, "lin"), (F, 0.34), (1.15, 0.05), (E, 0))
    cy = curve((0, 0), (A, 0.26), (I, 0.02, "push"), (H, 0.0), (F, -0.03), (1.15, 0.03), (E, 0))
    cx = curve((0, 0), (A, -10), (I, 6, "push"), (H, 6), (F, 6), (1.15, 0), (E, 0))
    chest = curve((0, 0), (A, -30), (I, 20, "push"), (H, 20), (F, 21), (1.15, -1), (E, 0))
    neck = curve((0, 0), (A, -8), (I, 30, "push"), (H, 30), (F, 29), (1.15, -2), (E, 0))
    head = curve((0, 0), (A, 30), (I, 4, "push"), (H, 4), (F, 2), (1.15, 2), (E, 0))
    wave = curve((0, 0), (A, 3), (I, -1), (0.70, -3.5), (0.90, 8), (1.08, -1.5), (1.22, 0))
    fore = curve((0, 0), (A, -42), (I, 6, "push"), (H, 8), (F, 10), (1.18, -2), (E, 0))
    shin = curve((0, 0), (A, 58), (I, 0, "push"), (H, 0), (F, 4), (1.18, 0), (E, 0))
    hind = curve((0, 0), (A, -10), (I, 14), (H, 18), (F, 20), (1.18, -2), (E, 0))
    whisk = curve((0, 0), (A, 12), (I, -14), (H, -18), (0.86, 9), (1.06, -3), (1.26, 0))

    def pose(t):
        out = {}
        out["shinryu_core"] = ((0.0, cy(t), cz(t)), euler(x=cx(t)), ONE)
        out["shinryu_chest"] = (ZERO, euler(x=chest(t)), ONE)
        out["shinryu_neck"] = (ZERO, euler(x=neck(t)), ONE)
        out["shinryu_head"] = (ZERO, euler(x=head(t)), ONE)
        for i in range(1, 7):
            x = (0.55 + 0.09 * i) * late(wave, 0.035 * (i - 1))(t) - (0.8 * cx(t) if i == 1 else 0.0)
            out[f"shinryu_spine{i}"] = (ZERO, euler(x=x), ONE)
        for leg, lag in (("fr", 0.0), ("fl", 0.03)):
            out["shinryu_leg_" + leg] = (ZERO, euler(x=late(fore, lag)(t)), ONE)
            out["shinryu_shin_" + leg] = (ZERO, euler(x=late(shin, lag)(t)), ONE)
        for leg, lag in (("hr", 0.0), ("hl", 0.025)):
            out["shinryu_leg_" + leg] = (ZERO, euler(x=late(hind, lag)(t)), ONE)
        for s in ("-1", "1"):
            for i, gain in ((1, 0.8), (2, 1.0), (3, 1.2)):
                out[f"shinryu_whisker{s}_{i}"] = (ZERO, euler(x=gain * late(whisk, 0.035 * i)(t)), ONE)
        return out

    return dict(times=(A, I, H, F, E), pose=pose, planted=[], start="Shinryu_Float")


SPECS = {
    "ham": ("ham-walk.glb", "Attack_StepCross_Prototype", ham_cross),
    "liger": ("liger-walk.glb", "Attack_ClawRake_Prototype", liger_rake),
    "nendoro": ("nendoro-crawl.glb", "Attack_ClayHammer_Prototype", nendoro_slam),
    "shinryu": ("shinryu-float.glb", "Attack_RearDive_Prototype", shinryu_dive),
}
VARIANTS = {
    "ham": ("ham-walk.glb", "Attack_HopUppercut_Prototype", ham_uppercut),
    "liger": ("liger-walk.glb", "Attack_TwinPounce_Prototype", liger_pounce),
    "shinryu": ("shinryu-float.glb", "Attack_SerpentStrike_Prototype", shinryu_strike),
}


# ------------------------------------------------------------------ GLB append


def read_glb(raw):
    assert raw[:4] == b"glTF" and struct.unpack_from("<II", raw, 4) == (2, len(raw))
    chunks, pos = [], 12
    while pos < len(raw):
        size, kind = struct.unpack_from("<I4s", raw, pos)
        chunks.append((kind, raw[pos + 8 : pos + 8 + size]))
        pos += 8 + size
    assert [c[0] for c in chunks] == [b"JSON", b"BIN\x00"]
    return json.loads(chunks[0][1]), bytearray(chunks[1][1])


WIDTH = {"translation": 3, "rotation": 4, "scale": 3}


def first_value(gltf, binary, index, width):
    acc = gltf["accessors"][index]
    assert acc["componentType"] == 5126 and "sparse" not in acc
    view = gltf["bufferViews"][acc["bufferView"]]
    return struct.unpack_from(f"<{width}f", binary, view.get("byteOffset", 0) + acc.get("byteOffset", 0))


def append_rows(gltf, binary, rows):
    width = len(rows[0])
    flat = [float(v) for row in rows for v in row]
    assert all(math.isfinite(v) for v in flat)
    binary.extend(b"\x00" * (-len(binary) % 4))
    offset = len(binary)
    binary.extend(struct.pack(f"<{len(flat)}f", *flat))
    gltf["bufferViews"].append({"buffer": 0, "byteOffset": offset, "byteLength": 4 * len(flat)})
    acc = {"bufferView": len(gltf["bufferViews"]) - 1, "componentType": 5126, "count": len(rows),
           "type": {1: "SCALAR", 3: "VEC3", 4: "VEC4"}[width]}
    if width == 1:
        packed = struct.unpack_from(f"<{len(flat)}f", binary, offset)
        acc["min"], acc["max"] = [min(packed)], [max(packed)]
    gltf["accessors"].append(acc)
    return len(gltf["accessors"]) - 1


def key_times(times, rate):
    A, I, H, _, E = times
    grid = {round(i / rate, 5) for i in range(int(E * rate) + 1)}
    grid |= {round(A + i / 60, 5) for i in range(int((H - A) * 60) + 1)}
    out = []
    for t in sorted(grid | set(times)):
        if out and t - out[-1] < 0.006:
            if t in times:
                out[-1] = t
            continue
        out.append(t)
    return out


def build(source, clip, motion):
    gltf, binary = read_glb(source)
    before = bytes(binary)
    nodes = gltf["nodes"]
    ids = {n["name"]: i for i, n in enumerate(nodes) if "mesh" not in n and "name" in n}
    if "FL3" in ids:
        rounded_legs(nodes)
    m = motion()
    default = {"translation": ZERO, "rotation": NOROT, "scale": ONE}
    base = {}
    for anim in gltf["animations"]:  # every bone any existing clip moves gets a key
        for ch in anim["channels"]:
            key = (ch["target"]["node"], ch["target"]["path"])
            base.setdefault(key, tuple(nodes[key[0]].get(key[1], default[key[1]])))
    if m["start"] != "bind":
        anim = next(a for a in gltf["animations"] if a["name"] == m["start"])
        for ch in anim["channels"]:
            key = (ch["target"]["node"], ch["target"]["path"])
            base[key] = first_value(gltf, binary, anim["samplers"][ch["sampler"]]["output"], WIDTH[key[1]])
    times = key_times(m["times"], m.get("rate", 30))
    poses = [m["pose"](t) for t in times]
    poses[0] = {k: (ZERO, NOROT, ONE) for k in poses[0]}
    poses[-1] = poses[0]
    tracks = {}
    for name in poses[0]:
        node = ids[name]
        for i, path in enumerate(("translation", "rotation", "scale")):
            deltas = [p[name][i] for p in poses]
            key = (node, path)
            if key not in base and all(max(abs(a - b) for a, b in zip(d, default[path])) < 1e-7 for d in deltas):
                continue
            start = base.get(key, tuple(nodes[node].get(path, default[path])))
            if path == "translation":
                rows = [add(start, d) for d in deltas]
            elif path == "scale":
                rows = [tuple(a * b for a, b in zip(start, d)) for d in deltas]
            else:
                rows, prev = [], None
                for d in deltas:
                    q = norm(qmul(start, d))
                    if prev and sum(a * b for a, b in zip(q, prev)) < 0:
                        q = tuple(-v for v in q)
                    rows.append(q)
                    prev = q
            tracks[key] = rows
    for key, value in base.items():
        tracks.setdefault(key, [value] * len(times))
    ends = append_rows(gltf, binary, [(times[0],), (times[-1],)])
    full = append_rows(gltf, binary, [(t,) for t in times])
    A, I, H, F, E = m["times"]
    anim = {"name": clip, "samplers": [], "channels": [], "extras": {
        "reviewOnly": True, "impactTimeSeconds": I, "holdEndSeconds": H, "anticipationEndSeconds": A,
        "startPose": "bind" if m["start"] == "bind" else m["start"] + "@0", "plantedNodes": m["planted"]}}
    for (node, path), rows in sorted(tracks.items()):
        still = all(max(abs(a - b) for a, b in zip(r, rows[0])) < 1e-7 for r in rows)
        out = append_rows(gltf, binary, [rows[0], rows[0]] if still else rows)
        anim["channels"].append({"sampler": len(anim["samplers"]), "target": {"node": node, "path": path}})
        anim["samplers"].append({"input": ends if still else full, "output": out, "interpolation": "LINEAR"})
    gltf["animations"].append(anim)
    assert bytes(binary[: len(before)]) == before
    binary.extend(b"\x00" * (-len(binary) % 4))
    gltf["buffers"][0]["byteLength"] = len(binary)
    text = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    text += b" " * (-len(text) % 4)
    total = 12 + 8 + len(text) + 8 + len(binary)
    return (struct.pack("<4sII", b"glTF", 2, total) + struct.pack("<I4s", len(text), b"JSON") + text
            + struct.pack("<I4s", len(binary), b"BIN\x00") + bytes(binary)), anim, len(times)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("repo", type=Path)
    parser.add_argument("output_dir", type=Path)
    parser.add_argument("--base-commit", required=True, help="commit holding the untouched GLBs")
    parser.add_argument("--variants", action="store_true", help="build the alternative motions instead")
    args = parser.parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for file, clip, motion in (VARIANTS if args.variants else SPECS).values():
        source = subprocess.check_output(
            ["git", "-C", str(args.repo), "show", f"{args.base_commit}:public/assets/lobby-buddy/{file}"])
        data, anim, count = build(source, clip, motion)
        (args.output_dir / file).write_bytes(data)
        print(f"{file}: {clip} {anim['samplers'].__len__()} tracks x {count} keys, +{len(data) - len(source)} B")


if __name__ == "__main__":
    main()
