#!/usr/bin/env python3
"""v5.0 다중 포즈 스프라이트 빌드 — 마젠타 배경 원본 → 알파 투명 경량 WebP.

입력 : work/_v5_art/raw/<name>_{attack,hit}.png  (평평한 마젠타 #FF00FF 배경)
출력 : assets/art/<name>_{attack,hit}.webp        (알파 채널 WebP, 트림 · 높이 축소)

· 마젠타 크로마 점수(min(R,B)-G)로 테두리에서 이어진 배경만 flood-fill 제거
  → 보라/자주 계열 의상·이펙트 내부 색은 보존
· 경계 1~2px 디스필 · bbox 트림 · 목표 높이(영웅 560 / 보스 660)로 축소
· quality 78, method 6 — 노트10 모바일 용량을 위해 기존 대기 스프라이트(800/900px)보다 가볍게
사용: python3 tools/build_poses.py
"""
import os
from collections import deque

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RAW = os.path.join("/workspace", "work", "_v5_art", "raw")
OUT = os.path.join(ROOT, "assets", "art")
QC = os.path.join("/workspace", "work", "_v5_art", "qc")

ITEMS = [
    ("hero_blood", 560), ("hero_star", 560), ("hero_iron", 560),
    ("boss_warden", 660), ("boss_constellation", 660), ("boss_abyss", 660),
]
POSES = ["attack", "hit"]


def cut(src, dst, target_h, q=78):
    im = Image.open(src).convert("RGB")
    if im.width > 900 or im.height > 1100:
        im.thumbnail((900, 1100), Image.LANCZOS)
    a = np.asarray(im).astype(np.int16)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mag = np.minimum(r, b) - g                      # 마젠타일수록 큰 값 (0..255)

    # 1) 순수 마젠타 씨앗(테두리 밖 + 실루엣 사이에 갇힌 마젠타 구멍까지) → mag 가 낮아지는 경계까지 flood
    h, w = mag.shape
    bg_core = (mag >= 135)
    bg = bg_core.copy()                       # 갇힌 마젠타 구멍도 배경
    dq = deque()
    ys0, xs0 = np.where(bg)
    for y, x in zip(ys0.tolist(), xs0.tolist()):
        dq.append((y, x))
    grow = mag > 88
    while dq:
        y, x = dq.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and grow[ny, nx]:
                bg[ny, nx] = True; dq.append((ny, nx))

    # 2) 배경 경계 2px 확장 + 그 안의 마젠타 기운은 반투명 알파로
    bg_img = Image.fromarray((bg * 255).astype(np.uint8))
    grown = np.asarray(bg_img.filter(ImageFilter.MaxFilter(5))) > 0   # 2px 팽창
    ring = grown & ~bg

    alpha = np.full((h, w), 255, dtype=np.float32)
    alpha[bg] = 0
    # 팽창 링: mag 35~110 사이는 부드럽게 알파 감쇠
    edge_a = np.clip((110 - mag) / 75.0, 0.0, 1.0)
    alpha[ring] = np.minimum(alpha[ring], edge_a[ring] * 255)

    # 3) 디스필 — 경계 3px 안쪽의 마젠타 기운을 중성으로 끌어올린다
    fg = (alpha > 24)
    inner = np.asarray(Image.fromarray((fg * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) < 255
    edge = fg & (inner | ring)
    spill = np.where(edge, np.clip(mag, 0, 255), 0).astype(np.float32)
    rgb = a.astype(np.float32).copy()
    k = 0.6
    rgb[..., 0] = r - spill * k
    rgb[..., 2] = b - spill * k
    rgb[..., 1] = g + spill * k * 0.45
    # 마젠타 강한 픽셀은 밝기 기준 중성 회색 쪽으로 눌러 잔상 제거
    strong = edge & (mag > 45)
    lum = (0.3 * rgb[..., 0] + 0.59 * rgb[..., 1] + 0.11 * rgb[..., 2])
    for c in range(3):
        rgb[..., c] = np.where(strong, 0.45 * rgb[..., c] + 0.55 * lum, rgb[..., c])
    rgb = np.clip(rgb, 0, 255).astype(np.uint8)
    al = np.clip(alpha, 0, 255).astype(np.uint8)

    out = Image.fromarray(np.dstack([rgb, al]), "RGBA")
    arr = np.asarray(out)[..., 3]
    ys, xs = np.where(arr > 12)
    if len(ys) == 0:
        raise SystemExit("빈 이미지: %s" % src)
    pad = 4
    out = out.crop((max(0, xs.min() - pad), max(0, ys.min() - pad),
                    min(w, xs.max() + 1 + pad), min(h, ys.max() + 1 + pad)))
    tw = max(1, int(round(out.width * target_h / out.height)))
    out = out.resize((tw, target_h), Image.LANCZOS)
    os.makedirs(OUT, exist_ok=True)
    out.save(dst, "WEBP", quality=q, method=6)

    os.makedirs(QC, exist_ok=True)
    bgc = Image.new("RGB", out.size, (16, 12, 24))
    bgc.paste(out, (0, 0), out)
    bgc.thumbnail((320, 420))
    bgc.save(os.path.join(QC, "qc_" + os.path.basename(dst)[:-5] + ".png"))
    print("%-30s %4dx%-4d %6.1f KB" % (os.path.basename(dst), tw, target_h, os.path.getsize(dst) / 1024))


def main():
    for name, th in ITEMS:
        for pose in POSES:
            src = os.path.join(RAW, "%s_%s.png" % (name, pose))
            dst = os.path.join(OUT, "%s_%s.webp" % (name, pose))
            if not os.path.exists(src):
                print("MISSING", src); continue
            cut(src, dst, th)


if __name__ == "__main__":
    main()
