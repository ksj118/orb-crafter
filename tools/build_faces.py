#!/usr/bin/env python3
"""v2.1 얼굴 초상(`*_face.webp`) 재빌드 — 원본 세로 아트에서 머리·어깨만 320×320 원형 초상으로.

태세 카드·HUD·도감에서 92px 원형으로 쓰이므로 얼굴이 원 안에 꽉 차게 잡는다.
사용: python3 tools/build_faces.py [--raw /workspace/work/_art_raw] [--q 86]
"""
import argparse
import os
import sys

from PIL import Image

Image.init()

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "assets", "art")

# (x, y, w, h) — 원본 대비 비율. 캐릭터마다 머리 위치가 달라 개별 지정.
FACE_BOX = {
    "hero_blood": (0.26, 0.05, 0.44, 0.45),
    "hero_star": (0.26, 0.05, 0.44, 0.45),
    "hero_iron": (0.34, 0.05, 0.44, 0.45),
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="/workspace/work/_art_raw")
    ap.add_argument("--q", type=int, default=86)
    ap.add_argument("--size", type=int, default=320)
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    for name, (x, y, w, h) in FACE_BOX.items():
        src = os.path.join(a.raw, name + ".png")
        if not os.path.exists(src):
            print("skip", name)
            continue
        im = Image.open(src).convert("RGB")
        W, H = im.size
        box = (int(W * x), int(H * y), int(W * (x + w)), int(H * (y + h)))
        face = im.crop(box).resize((a.size, a.size), Image.LANCZOS)
        dst = os.path.join(OUT, name + "_face.webp")
        face.save(dst, "WEBP", quality=a.q, method=6)
        print("%-22s %dx%d %5.1f KB" % (name + "_face", a.size, a.size, os.path.getsize(dst) / 1024))
    return 0


if __name__ == "__main__":
    sys.exit(main())
