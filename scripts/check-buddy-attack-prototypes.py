"""Verify review clips preserve all pre-existing GLB model data."""

import argparse
import hashlib
import json
import math
import struct
import subprocess
from pathlib import Path


CLIPS = {
    "golem-walk.glb": "Attack_HeavyFist_Prototype",
    "henger-float.glb": "Attack_RadialPulse_Prototype",
    "worm-crawl.glb": "Attack_HeadLunge_Prototype",
}


def parse(raw):
    assert raw[:4] == b"glTF" and struct.unpack_from("<II", raw, 4)[1] == len(raw)
    chunks = []
    pos = 12
    while pos < len(raw):
        length, kind = struct.unpack_from("<I4s", raw, pos)
        chunks.append((kind, raw[pos + 8 : pos + 8 + length]))
        pos += 8 + length
    assert len(chunks) == 2 and chunks[0][0] == b"JSON" and chunks[1][0] == b"BIN\x00"
    return json.loads(chunks[0][1]), chunks[1][1]


def values(doc, binary, accessor_index):
    accessor = doc["accessors"][accessor_index]
    assert accessor["componentType"] == 5126
    width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[accessor["type"]]
    view = doc["bufferViews"][accessor["bufferView"]]
    offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    stride = view.get("byteStride", width * 4)
    return [struct.unpack_from("<" + "f" * width, binary, offset + i * stride)
            for i in range(accessor["count"])]


def check_one(repo, base, name, clip_name):
    relative = f"public/assets/lobby-buddy/{name}"
    source = subprocess.check_output(["git", "-C", str(repo), "show", f"{base}:{relative}"])
    result = (repo / relative).read_bytes()
    old, old_bin = parse(source)
    new, new_bin = parse(result)
    assert new_bin[:len(old_bin)] == old_bin
    for key in ("asset", "extensionsUsed", "extensionsRequired", "scene", "scenes", "nodes",
                "meshes", "skins", "materials", "textures", "images", "samplers", "cameras"):
        assert new.get(key) == old.get(key), (name, key)
    for key in ("accessors", "bufferViews", "animations"):
        assert new[key][:len(old[key])] == old[key], (name, key)
    assert len(new["animations"]) == len(old["animations"]) + 1
    attack = new["animations"][-1]
    assert attack["name"] == clip_name and attack["extras"]["reviewOnly"] is True
    assert len(attack["channels"]) == len(attack["samplers"])
    assert len(attack["channels"]) == len({(c["target"]["node"], c["target"]["path"])
                                             for c in attack["channels"]})
    moved = 0
    for channel in attack["channels"]:
        sampler = attack["samplers"][channel["sampler"]]
        times = values(new, new_bin, sampler["input"])
        poses = values(new, new_bin, sampler["output"])
        assert len(times) == len(poses) == 6
        assert math.isclose(times[0][0], 0, abs_tol=1e-6)
        assert math.isclose(times[-1][0], 0.86, abs_tol=1e-6)
        assert all(a[0] < b[0] for a, b in zip(times, times[1:]))
        assert all(math.isfinite(v) for pose in poses for v in pose)
        if channel["target"]["path"] == "rotation":
            assert all(abs(sum(v * v for v in pose) - 1) < 1e-3 for pose in poses)
        assert all(math.isclose(a, b, abs_tol=1e-5) for a, b in zip(poses[0], poses[-1]))
        if any(abs(a - b) > 1e-4 for a, b in zip(poses[0], poses[2])):
            moved += 1
    assert moved > 0
    return {"file": name, "sourceSha256": hashlib.sha256(source).hexdigest(),
            "resultSha256": hashlib.sha256(result).hexdigest(),
            "sourceBytes": len(source), "resultBytes": len(result),
            "addedBytes": len(result) - len(source), "attackTracks": len(attack["channels"]),
            "movingTracks": moved, "impactSeconds": attack["extras"]["impactTimeSeconds"]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("repo", type=Path)
    parser.add_argument("base_commit")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    results = [check_one(args.repo, args.base_commit, name, clip) for name, clip in CLIPS.items()]
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps({"base": args.base_commit, "results": results},
                                      ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for item in results:
        print(item["file"], "tracks", item["attackTracks"], "moving", item["movingTracks"],
              "added", item["addedBytes"], "bytes")


if __name__ == "__main__":
    main()
