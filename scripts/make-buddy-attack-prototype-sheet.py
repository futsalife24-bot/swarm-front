"""Assemble the five Blender review poses for three attack prototypes."""

import argparse
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps


ROWS = (
    ("ゴーレム／大拳", "golem", (145, 95, 430, 440)),
    ("ヘンガー／展開", "henger", (65, 75, 465, 500)),
    ("ワーム／頭突き", "worm", (150, 150, 400, 340)),
)
FRAMES = (("開始", "start"), ("溜め", "windup"), ("着弾", "impact"),
          ("反動", "recoil"), ("復帰", "end"))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("render_root", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    cell_w, cell_h = 280, 305
    left, top = 145, 55
    sheet = Image.new("RGB", (left + cell_w * len(FRAMES), top + cell_h * len(ROWS)), "#171d27")
    draw = ImageDraw.Draw(sheet)
    font_path = Path("C:/Windows/Fonts/meiryo.ttc")
    font = ImageFont.truetype(str(font_path), 22) if font_path.exists() else ImageFont.load_default()
    small = ImageFont.truetype(str(font_path), 18) if font_path.exists() else font
    for col, (label, _) in enumerate(FRAMES):
        draw.text((left + col * cell_w + 12, 12), label, fill="white", font=font)
    for row, (label, folder, box) in enumerate(ROWS):
        draw.text((8, top + row * cell_h + 115), label.split("／")[0], fill="white", font=small)
        draw.text((8, top + row * cell_h + 141), label.split("／")[1], fill="#94e5d3", font=small)
        for col, (_, frame) in enumerate(FRAMES):
            source = Image.open(args.render_root / folder / f"{frame}.png").convert("RGB")
            cropped = source.crop(box)
            scaled = ImageOps.contain(cropped, (cell_w - 16, cell_h - 16))
            x = left + col * cell_w + (cell_w - scaled.width) // 2
            y = top + row * cell_h + (cell_h - scaled.height) // 2
            sheet.paste(scaled, (x, y))
    sheet.save(args.output, optimize=True)
    print(args.output, sheet.size, args.output.stat().st_size)


if __name__ == "__main__":
    main()
