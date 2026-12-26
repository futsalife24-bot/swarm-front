"""Check the four review-only attack clips: untouched source data, contact, floor, jumps, overlap.

Needs numpy. Skins every vertex the way glTF defines it, sampled at 60 fps plus the key moments.

  python scripts/check-buddy-attack-four.py REPO GLB_DIR BASE_COMMIT OUTPUT_JSON
"""

import argparse
import hashlib
import json
import struct
import subprocess
from pathlib import Path

import numpy as np

FILES = {
    "ham": "ham-walk.glb",
    "liger": "liger-walk.glb",
    "nendoro": "nendoro-crawl.glb",
    "shinryu": "shinryu-float.glb",
}
FLOOR = {"ham": -0.005, "liger": -0.005, "nendoro": -0.005, "shinryu": 0.10}
# Moving part -> solid it must not sink into. Bones pick the vertices they mostly drive.
OVERLAP_GAIN = 0.03  # of body height, on top of whatever the start pose already overlaps
PAIRS = {
    "ham": [("FistR", "Head"), ("FistL", "Head"), ("FistR", "FistL"), ("FistR", "ThighL"), ("FistR", "Chest"),
            ("EarL", "EarR"), ("FootL", "FootR"), ("Head", "UpperArmR"), ("Head", "UpperArmL"),
            ("FistR", "ThighR")],
    "liger": [("FR3", "FL2"), ("FR3", "FL3"), ("FR3", "neck"), ("FR2", "neck"), ("FR1", "neck"), ("FL1", "neck"), ("head", "body"), ("tail3", "body"),
              ("HL2", "FL2")],
    "nendoro": [("head", "b3_3"), ("head", "b2_3"), ("finL4", "b1_2"), ("finR4", "b1_2")],
    "shinryu": [("shinryu_head", "shinryu_spine1"), ("shinryu_paw_fl", "shinryu_chest"),
                ("shinryu_paw_fr", "shinryu_paw_fl"), ("shinryu_paw_hl", "shinryu_paw_hr")],
}
DT = {5126: "<f4", 5123: "<u2", 5122: "<i2", 5121: "u1", 5120: "i1", 5125: "<u4"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def parse(raw):
    assert raw[:4] == b"glTF" and struct.unpack_from("<II", raw, 4) == (2, len(raw))
    n = struct.unpack_from("<I", raw, 12)[0]
    m = struct.unpack_from("<I", raw, 20 + n)[0]
    assert 28 + n + m == len(raw)
    return json.loads(raw[20 : 20 + n]), raw[28 + n :]


def acc(g, b, i):
    a = g["accessors"][i]
    v = g["bufferViews"][a["bufferView"]]
    dt, w = np.dtype(DT[a["componentType"]]), WIDTH[a["type"]]
    stride = v.get("byteStride") or dt.itemsize * w
    start = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    raw = np.frombuffer(b, np.uint8, stride * (a["count"] - 1) + dt.itemsize * w, start)
    idx = np.arange(a["count"])[:, None] * stride + np.arange(dt.itemsize * w)
    out = raw[idx].copy().view(dt).reshape(a["count"], w).astype(np.float64)
    if a.get("normalized"):
        out /= np.iinfo(dt).max
    return out


def untouched(old, old_bin, new, new_bin, clip_count=1):
    assert new_bin[: len(old_bin)] == old_bin
    for key in set(old) | set(new):
        if key in ("accessors", "bufferViews", "animations"):
            assert new[key][: len(old[key])] == old[key], key
        elif key != "buffers":
            assert new.get(key) == old.get(key), key
    assert len(new["animations"]) == len(old["animations"]) + clip_count


class Model:
    def __init__(self, g, b):
        self.g, self.nodes = g, g["nodes"]
        self.parent = {c: i for i, n in enumerate(self.nodes) for c in n.get("children", [])}
        skin = g["skins"][0]
        assert len(g["skins"]) == 1
        self.joints = skin["joints"]
        self.names = [self.nodes[j]["name"] for j in self.joints]
        self.ibm = acc(g, b, skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
        P, J, W, T, base = [], [], [], [], 0
        for n in self.nodes:
            if "mesh" not in n:
                continue
            for p in g["meshes"][n["mesh"]]["primitives"]:
                A = p["attributes"]
                P.append(acc(g, b, A["POSITION"]))
                J.append(acc(g, b, A["JOINTS_0"]).astype(int))
                w = acc(g, b, A["WEIGHTS_0"])
                W.append(w / w.sum(1, keepdims=True))
                T.append(acc(g, b, p["indices"]).astype(int).reshape(-1, 3) + base)
                base += len(P[-1])
        self.P, self.J, self.W, self.T = map(np.concatenate, (P, J, W, T))
        self.dom = self.J[np.arange(len(self.J)), self.W.argmax(1)]
        self.b = b

    def tracks(self, clip):
        a = next(x for x in self.g["animations"] if x["name"] == clip)
        out = {}
        for c in a["channels"]:
            s = a["samplers"][c["sampler"]]
            assert s.get("interpolation", "LINEAR") == "LINEAR"
            key = (c["target"]["node"], c["target"]["path"])
            assert key not in out
            out[key] = (acc(self.g, self.b, s["input"])[:, 0], acc(self.g, self.b, s["output"]))
        return a, out

    def world(self, tracks, t):
        local = {}
        for i, n in enumerate(self.nodes):
            v = {"translation": n.get("translation", [0, 0, 0]), "rotation": n.get("rotation", [0, 0, 0, 1]),
                 "scale": n.get("scale", [1, 1, 1])}
            for path in v:
                if (i, path) in tracks:
                    ts, vs = tracks[(i, path)]
                    k = int(np.clip(np.searchsorted(ts, t, "right") - 1, 0, len(ts) - 2))
                    u = float(np.clip((t - ts[k]) / (ts[k + 1] - ts[k]), 0, 1))
                    if path == "rotation":  # glTF and Three.js both use slerp here
                        a, b = vs[k], vs[k + 1]
                        dot = float(a @ b)
                        b, dot = (-b, -dot) if dot < 0 else (b, dot)
                        angle = np.arccos(min(dot, 1.0))
                        wa, wb = ((np.sin((1 - u) * angle), np.sin(u * angle)) if angle > 1e-4 else (1 - u, u))
                        x = wa * a + wb * b
                        v[path] = x / np.linalg.norm(x)
                    else:
                        v[path] = vs[k] * (1 - u) + vs[k + 1] * u
            x, y, z, w = v["rotation"]
            R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                          [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                          [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
            m = np.eye(4)
            m[:3, :3] = R * np.asarray(v["scale"])
            m[:3, 3] = v["translation"]
            local[i] = m
        out = {}

        def get(i):
            if i not in out:
                out[i] = get(self.parent[i]) @ local[i] if i in self.parent else local[i]
            return out[i]

        return [get(i) for i in range(len(self.nodes))]

    def skin(self, world, pick=None):
        M = np.stack([world[j] for j in self.joints]) @ self.ibm
        s = slice(None) if pick is None else pick
        B = np.einsum("vk,vkij->vij", self.W[s], M[self.J[s]][:, :, :3, :])
        return np.einsum("vij,vj->vi", B[:, :, :3], self.P[s]) + B[:, :, 3]


def thin(idx, limit, seed=7):
    return idx if len(idx) <= limit else np.sort(np.random.default_rng(seed).choice(idx, limit, replace=False))


def depth(points, verts, tris):
    """Deepest point inside the solid. Inside is decided by the generalized winding number,
    so shells cut open at a bone boundary still count as solid."""
    lo, hi = verts[tris].min((0, 1)), verts[tris].max((0, 1))
    p = points[((points > lo) & (points < hi)).all(1)]
    if not len(p):
        return 0.0, 0.0
    turn = np.zeros(len(p))
    for k in range(0, len(tris), 4000):
        a, b, c = (verts[tris[k : k + 4000, i]][None] - p[:, None] for i in range(3))
        la, lb, lc = (np.sqrt((v * v).sum(2)) for v in (a, b, c))
        num = (a * np.cross(b, c)).sum(2)
        den = la * lb * lc + (a * b).sum(2) * lc + (b * c).sum(2) * la + (c * a).sum(2) * lb
        turn += 2 * np.arctan2(num, den).sum(1)
    inside = p[np.abs(turn / (4 * np.pi)) > 0.5]
    if not len(inside):
        return 0.0, 0.0
    used = verts[np.unique(tris)]
    gap = [np.sqrt(((used - q) ** 2).sum(1).min()) for q in inside]
    return float(max(gap)), len(inside) / len(points)


def check(name, clip, model, floor):
    anim, tracks = model.tracks(clip)
    ex = anim["extras"]
    assert ex["reviewOnly"] is True and len(anim["channels"]) == len(anim["samplers"])
    A, I, H = ex["anticipationEndSeconds"], ex["impactTimeSeconds"], ex["holdEndSeconds"]
    E = max(ts[-1] for ts, _ in tracks.values())
    ends = 0.0
    for (node, path), (ts, vs) in tracks.items():
        assert np.isfinite(vs).all() and ts[0] == 0 and abs(ts[-1] - E) < 1e-6 and (np.diff(ts) > 0).all()
        if path == "rotation":
            assert np.abs(np.linalg.norm(vs, axis=1) - 1).max() < 1e-4
        ends = max(ends, float(np.abs(vs[0] - vs[-1]).max()))
    top = [i for i in range(len(model.nodes)) if i not in model.parent]
    assert not any(node in top and np.ptp(vs, axis=0).max() > 1e-7 for (node, _), (_, vs) in tracks.items())
    start_gap = 0.0
    if ex["startPose"] != "bind":
        _, other = model.tracks(ex["startPose"].split("@")[0])
        for key, (_, vs) in other.items():
            start_gap = max(start_gap, float(np.abs(tracks[key][1][0] - vs[0]).max()))
    else:
        for (node, path), (_, vs) in tracks.items():
            rest = model.nodes[node].get(path, {"rotation": [0, 0, 0, 1], "translation": [0, 0, 0],
                                                "scale": [1, 1, 1]}[path])
            start_gap = max(start_gap, float(np.abs(vs[0] - rest).max()))

    times = sorted({round(i / 60, 5) for i in range(int(E * 60) + 1)} | {A, I, H, E})
    start = model.world(tracks, 0)
    pos0 = model.skin(start)
    height = float(np.ptp(pos0[:, 1]))
    ids = {model.nodes[j]["name"]: k for k, j in enumerate(model.joints)}
    lows, jumps, prev, prev_t = [], [], pos0, 0.0
    ground_paws = {}
    if name == "liger":
        ground_paws = {n: thin(np.flatnonzero((model.dom == ids[n]) & (pos0[:, 1] < 0.03)), 400)
                       for n in ("FL3", "FR3", "HL3", "HR3")}
    grounded_step = {n: 0.0 for n in ground_paws}
    previous_paw = {}
    planted = {}
    for n in ex["plantedNodes"]:
        v = thin(np.flatnonzero((model.dom == ids[n]) & (pos0[:, 1] < 0.012)), 400)
        planted[n] = (v, pos0[v])
    slide = {n: 0.0 for n in planted}
    lift = {n: 0.0 for n in planted}
    for t in times:
        pos = model.skin(model.world(tracks, t))
        low = int(pos[:, 1].argmin())
        lows.append((float(pos[low, 1]), t, model.names[model.dom[low]]))
        if t > prev_t:
            step = np.linalg.norm(pos - prev, axis=1) / (t - prev_t) / 60 / height
            k = int(step.argmax())
            jumps.append((float(step[k]), round(t, 4), model.names[model.dom[k]]))
        for n, vertices in ground_paws.items():
            center = np.median(pos[vertices], axis=0)
            prior = previous_paw.get(n)
            if prior is not None and prior[1] < 0.015 and center[1] < 0.015:
                grounded_step[n] = max(grounded_step[n], float(np.linalg.norm((center - prior)[[0, 2]])))
            previous_paw[n] = center
        prev, prev_t = pos, t
        for n, (v, p0) in planted.items():
            slide[n] = max(slide[n], float(np.linalg.norm((pos[v] - p0)[:, [0, 2]], axis=1).max()))
            lift[n] = max(lift[n], float(np.abs(pos[v] - p0)[:, 1].max()))
    window = (A, I)
    fast = max(j for j in jumps if window[0] < j[1] <= window[1] + 1e-4)
    other = max(j for j in jumps if not window[0] < j[1] <= window[1] + 1e-4)

    overlap = {}
    probe = [t for t in times if abs(t * 20 - round(t * 20)) < 1e-3 or A <= t <= H]
    for a, s in PAIRS[name]:
        va = thin(np.flatnonzero(model.dom == ids[a]), 250)
        tris = model.T[(model.dom[model.T] == ids[s]).sum(1) >= 2]
        used, flat = np.unique(tris, return_inverse=True)
        local = flat.reshape(-1, 3)
        vals = []
        for t in [0.0] + probe:
            w = model.world(tracks, t)
            vals.append((*depth(model.skin(w, va), model.skin(w, used), local), round(t, 3)))
        peak = max(vals[1:])
        overlap[f"{a} in {s}"] = {"startDepth": round(vals[0][0], 4), "maxDepth": round(peak[0], 4),
                                  "maxShare": round(peak[1], 3), "at": peak[2]}
    return {
        "clip": clip, "seconds": round(float(E), 4), "anticipationEnd": A, "impact": I, "holdEnd": H,
        "tracks": len(tracks), "startEndGap": round(ends, 7), "startPoseGap": round(start_gap, 7),
        "lowestY": [round(min(lows)[0], 4), round(min(lows)[1], 3), min(lows)[2]], "lowestAllowed": floor,
        "startLowestY": round(lows[0][0], 4),
        "plantedSlide": {k: round(v, 5) for k, v in slide.items()},
        "plantedLift": {k: round(v, 5) for k, v in lift.items()},
        "groundedPawStep": {k: round(v, 5) for k, v in grounded_step.items()},
        "maxStepInStrike": [round(fast[0], 3), *fast[1:]], "maxStepElsewhere": [round(other[0], 3), *other[1:]],
        "height": round(height, 4), "overlap": overlap,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("repo", type=Path)
    parser.add_argument("glb_dir", type=Path)
    parser.add_argument("base_commit")
    parser.add_argument("output", type=Path)
    parser.add_argument("--only")
    args = parser.parse_args()
    results, ok = {}, True
    for name, file in FILES.items():
        path = args.glb_dir / file
        if (args.only and name not in args.only.split(",")) or not path.exists():
            continue
        source = subprocess.check_output(
            ["git", "-C", str(args.repo), "show", f"{args.base_commit}:public/assets/lobby-buddy/{file}"])
        raw = path.read_bytes()
        (old, old_bin), (new, new_bin) = parse(source), parse(raw)
        untouched(old, old_bin, new, new_bin)
        r = check(name, new["animations"][-1]["name"], Model(new, new_bin), FLOOR[name])
        r.update(file=file, sourceSha256=hashlib.sha256(source).hexdigest(),
                 resultSha256=hashlib.sha256(raw).hexdigest(), addedBytes=len(raw) - len(source))
        r["pass"] = {
            "source untouched": True,
            "starts and ends in start pose": r["startEndGap"] <= 1e-6 and r["startPoseGap"] <= 1e-6,
            "floor": r["lowestY"][0] >= min(r["lowestAllowed"], r["startLowestY"]) - 0.0005,
            "planted slide <= 0.01": all(v <= 0.01 for v in r["plantedSlide"].values()),
            "planted lift <= 0.005": all(v <= 0.005 for v in r["plantedLift"].values()),
            "grounded paw step <= 0.01": all(v <= 0.01 for v in r["groundedPawStep"].values()),
            "listed parts sink <= 3% of height deeper than at the start": all(
                v["maxDepth"] - v["startDepth"] <= OVERLAP_GAIN * r["height"] for v in r["overlap"].values()),
            "step <= 20% in the strike, 12% elsewhere": r["maxStepInStrike"][0] <= 0.2 and r["maxStepElsewhere"][0] <= 0.12,
        }
        ok &= all(r["pass"].values())
        results[name] = r
        print(json.dumps({k: v for k, v in r.items() if "Sha" not in k}, ensure_ascii=False))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps({"base": args.base_commit, "allPass": ok, "results": results},
                                      ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("ALL PASS" if ok else "SOME CHECKS FAILED")


if __name__ == "__main__":
    main()
