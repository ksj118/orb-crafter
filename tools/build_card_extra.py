#!/usr/bin/env python3
"""v6.1 — 비어 있던 카드 아트 3장(flame · sparkle · crystal) 생성 → 400×280 WebP.

`js/data.js` 의 CARD_ART 가 가리키지만 assets 에 없던 이름들(화염·섬광·결정)을 채운다.
원본 PNG(downloads/*_raw.png)를 카드 아트 창 비율로 크롭해 기존 카드와 같은 화질(q82)로 저장.
사용: python3 tools/build_card_extra.py
"""
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "assets", "art")
RAW = os.path.join(ROOT, "downloads")
JOBS = [("card_flame", 0.46), ("card_sparkle", 0.46), ("card_crystal", 0.5)]
W, H = 400, 280


def cover_crop(im, w, h, focus_y):
    sw, sh = im.size
    scale = max(w / sw, h / sh)
    nw, nh = int(round(sw * scale)), int(round(sh * scale))
    im = im.resize((nw, nh), Image.LANCZOS)
    x = max(0, (nw - w) // 2)
    y = max(0, min(nh - h, int(round((nh - h) * focus_y))))
    return im.crop((x, y, x + w, y + h))


def main():
    for name, fy in JOBS:
        src = os.path.join(RAW, name + "_raw.png")
        im = Image.open(src).convert("RGB")
        out = cover_crop(im, W, H, fy)
        dst = os.path.join(OUT, name + ".webp")
        out.save(dst, "WEBP", quality=82, method=6)
        print("%-16s %sx%s %6.1f KB" % (name, W, H, os.path.getsize(dst) / 1024))


if __name__ == "__main__":
    main()
