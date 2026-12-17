#!/usr/bin/env python3
"""AI 원화(work/_art_raw/*.png) → 배포용 경량 WebP(assets/art/*.webp).

- 카드 아트      400×280  (카드 상단 아트 창 비율)
- 영웅/보스      512×512
- 적             400×400
크롭은 인물 얼굴·중심이 살아남도록 y축을 살짝 위로 당긴다.
사용: python3 tools/build_art.py [--raw /workspace/work/_art_raw] [--q 82]
"""
import argparse
import glob
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "assets", "art")

SPECS = {
    "card": (400, 280, 0.42),   # (w, h, 세로 크롭 중심 비율)
    "hero": (512, 512, 0.34),
    "boss": (512, 512, 0.44),
    "enemy": (400, 400, 0.42),
}

# 영웅 얼굴 전용 컷 — 원본(세로 2:3)에서 얼굴·상반신만 320px 원형 초상으로
FACE_BOX = (0.16, 0.07, 0.68, 0.68)  # (x, y, w, h) 원본 대비 비율


def cover_crop(im, w, h, focus_y):
    sw, sh = im.size
    scale = max(w / sw, h / sh)
    nw, nh = int(round(sw * scale)), int(round(sh * scale))
    im = im.resize((nw, nh), Image.LANCZOS)
    x = max(0, (nw - w) // 2)
    y = int(round((nh - h) * focus_y))
    y = max(0, min(nh - h, y))
    return im.crop((x, y, x + w, y + h))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="/workspace/work/_art_raw")
    ap.add_argument("--q", type=int, default=82)
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    made = []
    for path in sorted(glob.glob(os.path.join(a.raw, "*.png"))):
        base = os.path.basename(path)[:-4]
        kind = base.split("_")[0]
        if kind not in SPECS:
            print("skip", base)
            continue
        w, h, fy = SPECS[kind]
        im = Image.open(path).convert("RGB")
        out = cover_crop(im, w, h, fy)
        dst = os.path.join(OUT, base + ".webp")
        out.save(dst, "WEBP", quality=a.q, method=6)
        made.append((base, out.size, os.path.getsize(dst)))
        if kind == "hero":
            # 얼굴 초상 (태세 카드 · 전투 영웅 원형)
            W, H = im.size
            fx, fy2, fw, fh = FACE_BOX
            box = (int(W * fx), int(H * fy2), int(W * (fx + fw)), int(H * (fy2 + fh)))
            face = im.crop(box).resize((320, 320), Image.LANCZOS)
            fdst = os.path.join(OUT, base + "_face.webp")
            face.save(fdst, "WEBP", quality=a.q, method=6)
            made.append((base + "_face", face.size, os.path.getsize(fdst)))
    total = sum(m[2] for m in made)
    for base, size, kb in made:
        print("%-24s %sx%s %6.1f KB" % (base, size[0], size[1], kb / 1024))
    print("총 %d장 · %.2f MB → %s" % (len(made), total / 1048576, OUT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
