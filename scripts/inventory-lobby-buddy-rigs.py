"""Inventory the 34 lobby buddy GLB rigs for attack-motion planning."""

import argparse
import json
import re
import struct
from pathlib import Path


CAST_ROW = re.compile(r'\{ id: "([^"]+)", name: "([^"]+)", genre: "([^"]+)", file: "([^"]+)", clip: "([^"]+)"')


def inspect(path, row):
    data = path.read_bytes()
    assert data[:4] == b"glTF" and struct.unpack_from("<I", data, 8)[0] == len(data)
    length = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20 : 20 + length])
    clips = [a.get("name", "") for a in doc.get("animations", [])]
    base = next((name for name in clips if name in ("Idle", "Canopy_Rest") or name.endswith("_Stand")), row[4])
    assert base in clips, (path, base)
    animation = next(a for a in doc["animations"] if a.get("name") == base)
    targets = sorted({doc["nodes"][c["target"]["node"]].get("name", "")
                      for c in animation["channels"]})
    return {
        "id": row[0], "name": row[1], "genre": row[2], "file": row[3],
        "bytes": len(data), "skins": len(doc.get("skins", [])),
        "skinJoints": sum(len(s.get("joints", [])) for s in doc.get("skins", [])),
        "nodes": len(doc.get("nodes", [])), "baseClip": base,
        "baseAnimatedNodes": targets, "clips": clips,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("repo", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    cast = (args.repo / "src/client/lobby/buddyCast.js").read_text(encoding="utf-8")
    rows = CAST_ROW.findall(cast)
    assert len(rows) == 34
    assets = args.repo / "public/assets/lobby-buddy"
    result = [inspect(assets / row[3], row) for row in rows]
    assert len({item["file"] for item in result}) == 34
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("models", len(result), "walk", sum(x["genre"] == "walk" for x in result),
          "float", sum(x["genre"] == "float" for x in result),
          "crawl", sum(x["genre"] == "crawl" for x in result),
          "without-skin", [x["id"] for x in result if x["skins"] == 0])
    for item in result:
        print(item["id"], item["genre"], "base", item["baseClip"],
              "animated-nodes", len(item["baseAnimatedNodes"]))


if __name__ == "__main__":
    main()
