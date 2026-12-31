"""Build three review-only buddy attack clips without re-exporting meshes.

The source GLB's mesh, texture, skin, and existing animation buffer views remain
byte-identical. Only a new animation and its small float buffers are appended.
"""

from __future__ import annotations

import argparse
import json
import math
import struct
import subprocess
from pathlib import Path


TIMES = (0.0, 0.16, 0.30, 0.42, 0.62, 0.86)
SPECS = {
    "golem": {
        "file": "golem-walk.glb",
        "base": "Golem_Stand",
        "clip": "Attack_HeavyFist_Prototype",
        "rotation": {
            "chest": ("Y", (0, 0.18, -0.32, -0.22, 0.04, 0)),
            "upper_arm.L": ("X", (0, -0.48, 1.12, 0.72, 0.08, 0)),
            "lower_arm.L": ("X", (0, -0.26, 0.55, 0.26, 0.02, 0)),
            "upper_arm.R": ("X", (0, 0.14, -0.16, -0.08, 0, 0)),
            "head": ("X", (0, 0.09, -0.14, -0.06, 0, 0)),
        },
        "translation": {},
        "scale": {},
    },
    "henger": {
        "file": "henger-float.glb",
        "base": "Henger_Float",
        "clip": "Attack_RadialPulse_Prototype",
        "rotation": {
            "henger_core": ("Y", (0, -0.22, 0.55, 0.33, 0.05, 0)),
            "henger_front0": ("X", (0, -0.12, 0.62, 0.30, 0.03, 0)),
            "henger_front2": ("X", (0, -0.12, 0.62, 0.30, 0.03, 0)),
            "henger_front5": ("X", (0, -0.12, 0.62, 0.30, 0.03, 0)),
            "henger_back0": ("X", (0, 0.10, -0.48, -0.23, -0.02, 0)),
            "henger_back2": ("X", (0, 0.10, -0.48, -0.23, -0.02, 0)),
        },
        "translation": {},
        "scale": {
            "henger_core": (0, -0.08, 0.18, 0.06, 0, 0),
        },
    },
    "worm": {
        "file": "worm-crawl.glb",
        "base": "Idle",
        "clip": "Attack_HeadLunge_Prototype",
        "rotation": {
            "neck": ("X", (0, 0.22, -0.38, -0.16, 0.04, 0)),
            "head": ("X", (0, 0.12, -0.28, -0.12, 0.02, 0)),
            "body0": ("X", (0, 0.12, -0.12, -0.05, 0, 0)),
            "body1": ("X", (0, 0.08, -0.08, -0.03, 0, 0)),
        },
        "translation": {
            "head": ("Z", (0, -0.07, 0.12, 0.05, 0.01, 0)),
            "neck": ("Z", (0, -0.06, 0.10, 0.04, 0.01, 0)),
            "collar": ("Z", (0, -0.04, 0.08, 0.03, 0, 0)),
            "body0": ("Z", (0, -0.02, 0.05, 0.02, 0, 0)),
            "body1": ("Z", (0, -0.01, 0.02, 0.01, 0, 0)),
        },
        "scale": {},
    },
}


def read_glb(raw: bytes):
    assert raw[:4] == b"glTF" and struct.unpack_from("<II", raw, 4)[1] == len(raw)
    chunks = []
    offset = 12
    while offset < len(raw):
        length, kind = struct.unpack_from("<I4s", raw, offset)
        start = offset + 8
        chunks.append((kind, raw[start : start + length]))
        offset = start + length
    assert len(chunks) == 2 and chunks[0][0] == b"JSON" and chunks[1][0] == b"BIN\x00"
    return json.loads(chunks[0][1]), bytearray(chunks[1][1])


def pad4(data: bytes, fill: bytes) -> bytes:
    return data + fill * ((-len(data)) % 4)


def accessor_value(gltf: dict, binary: bytearray, index: int):
    accessor = gltf["accessors"][index]
    assert accessor["componentType"] == 5126 and "sparse" not in accessor
    count = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[accessor["type"]]
    view = gltf["bufferViews"][accessor["bufferView"]]
    offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    return struct.unpack_from("<" + "f" * count, binary, offset)


def append_accessor(gltf: dict, binary: bytearray, rows, value_type: str):
    width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[value_type]
    flat = [v for row in rows for v in row]
    assert len(flat) == len(rows) * width and all(math.isfinite(v) for v in flat)
    offset = len(binary)
    payload = struct.pack("<" + "f" * len(flat), *flat)
    binary.extend(payload)
    binary.extend(b"\x00" * ((-len(binary)) % 4))
    view_index = len(gltf["bufferViews"])
    gltf["bufferViews"].append({"buffer": 0, "byteOffset": offset, "byteLength": len(payload)})
    accessor_index = len(gltf["accessors"])
    accessor = {"bufferView": view_index, "componentType": 5126, "count": len(rows), "type": value_type}
    if value_type == "SCALAR":
        accessor["min"] = [min(flat)]
        accessor["max"] = [max(flat)]
    gltf["accessors"].append(accessor)
    return accessor_index


def quat_product(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def rotated(base, axis: str, angle: float):
    s = math.sin(angle / 2)
    delta = {"X": (s, 0, 0, math.cos(angle / 2)), "Y": (0, s, 0, math.cos(angle / 2)), "Z": (0, 0, s, math.cos(angle / 2))}[axis]
    return quat_product(base, delta)


def build(source_name: str, source_bytes: bytes, output: Path, spec: dict):
    gltf, binary = read_glb(source_bytes)
    assert len(gltf["buffers"]) == 1
    assert all(anim.get("name") != spec["clip"] for anim in gltf["animations"])
    initial_binary = bytes(binary)
    nodes = gltf["nodes"]
    node_ids = {node.get("name"): i for i, node in enumerate(nodes)}
    base = next(anim for anim in gltf["animations"] if anim.get("name") == spec["base"])
    source_channels = {}
    for channel in base["channels"]:
        target = channel["target"]
        source_channels[(target["node"], target["path"])] = base["samplers"][channel["sampler"]]["output"]
    target_keys = set(source_channels)
    for path in ("rotation", "translation", "scale"):
        for name in spec[path]:
            assert name in node_ids, (source_name, name)
            target_keys.add((node_ids[name], path))
    time_accessor = append_accessor(gltf, binary, [(t,) for t in TIMES], "SCALAR")
    new_anim = {"name": spec["clip"], "samplers": [], "channels": [],
                "extras": {"reviewOnly": True, "impactTimeSeconds": TIMES[2]}}
    for node_id, path in sorted(target_keys):
        old = source_channels.get((node_id, path))
        default = {"rotation": (0.0, 0.0, 0.0, 1.0), "translation": (0.0, 0.0, 0.0), "scale": (1.0, 1.0, 1.0)}[path]
        base_value = accessor_value(gltf, binary, old) if old is not None else tuple(nodes[node_id].get(path, default))
        name = nodes[node_id].get("name")
        directive = spec[path].get(name)
        rows = []
        for i in range(len(TIMES)):
            if directive is None:
                rows.append(base_value)
            elif path == "rotation":
                axis, angles = directive
                rows.append(rotated(base_value, axis, angles[i]))
            elif path == "translation":
                axis, amounts = directive
                value = list(base_value)
                value["XYZ".index(axis)] += amounts[i]
                rows.append(tuple(value))
            else:
                factor = 1 + directive[i]
                rows.append(tuple(v * factor for v in base_value))
        value_type = {"rotation": "VEC4", "translation": "VEC3", "scale": "VEC3"}[path]
        out_accessor = append_accessor(gltf, binary, rows, value_type)
        sampler_index = len(new_anim["samplers"])
        new_anim["samplers"].append({"input": time_accessor, "output": out_accessor, "interpolation": "LINEAR"})
        new_anim["channels"].append({"sampler": sampler_index, "target": {"node": node_id, "path": path}})
    gltf["animations"].append(new_anim)
    assert bytes(binary[:len(initial_binary)]) == initial_binary
    gltf["buffers"][0]["byteLength"] = len(binary)
    json_bytes = pad4(json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8"), b" ")
    binary_bytes = pad4(bytes(binary), b"\x00")
    total = 12 + 8 + len(json_bytes) + 8 + len(binary_bytes)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(struct.pack("<4sII", b"glTF", 2, total) +
                       struct.pack("<I4s", len(json_bytes), b"JSON") + json_bytes +
                       struct.pack("<I4s", len(binary_bytes), b"BIN\x00") + binary_bytes)
    check, check_binary = read_glb(output.read_bytes())
    assert check["animations"][-1]["name"] == spec["clip"]
    assert bytes(check_binary[:len(initial_binary)]) == initial_binary
    print(f"{source_name} -> {output.name}: {len(new_anim['channels'])} tracks; +{output.stat().st_size-len(source_bytes)} B")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source_dir", type=Path)
    parser.add_argument("output_dir", type=Path)
    parser.add_argument("--base-commit", help="Read unchanged source GLBs from this Git commit")
    args = parser.parse_args()
    for spec in SPECS.values():
        if args.base_commit:
            path = f"public/assets/lobby-buddy/{spec['file']}"
            source = subprocess.check_output(["git", "-C", str(args.source_dir),
                                              "show", f"{args.base_commit}:{path}"])
        else:
            source = (args.source_dir / spec["file"]).read_bytes()
        build(spec["file"], source, args.output_dir / spec["file"], spec)


if __name__ == "__main__":
    main()
