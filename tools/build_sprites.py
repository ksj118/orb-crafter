#!/usr/bin/env python3
"""v2.1 전신 스탠딩 스프라이트 빌드 — 크로마키 마젠타 원본 → 알파 투명 WebP.

입력 : work/_art_v21/<name>_full.png   (평평한 마젠타 #FF00FF 배경의 전신 일러스트)
출력 : assets/art/<name>_full.webp     (알파 채널 WebP, 트림 · 세로 기준 리사이즈)

· rembg(isnet-anime) 1차 분리 → 마젠타 크로마 2차 보정 → 경계 디스필 → bbox 트림
· 메모리 제약 때문에 이미지 1장 = 1프로세스로 처리한다(onnx arena 반납).
사용: python3 tools/build_sprites.py [--raw ../_art_v21] [--q 90]
      python3 tools/build_sprites.py --one <src.png> <dst.webp> [--q 90]
"""
import argparse
import glob
import os
import subprocess
import sys

from PIL import Image

Image.init()

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "assets", "art")
QC = os.path.join("/workspace", "work", "_art_v21")

# 종류별 목표 높이(px) — 화면 표시 크기의 약 3배(고DPI 대응)
TARGET_H = {"hero": 800, "enemy": 640, "boss": 900}


def do_one(src, dst, q=90, target_h=800):
    """한 장 처리 — 별도 프로세스에서 호출된다."""
    import numpy as np
    from PIL import ImageFilter
    from rembg import new_session, remove

    im = Image.open(src).convert("RGBA")
    im.thumbnail((1100, 1100), Image.LANCZOS)     # 메모리 절약(출력 목표보다 크면 충분)
    out = remove(im, session=new_session("isnet-anime"), alpha_matting=False)
    a = np.asarray(out)
    rgb = a[..., :3].astype(np.int16)
    alpha = a[..., 3].astype(np.int16)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]

    # 마젠타 크로마 보정 — 배경색에 가까운 픽셀은 알파 0
    magenta = np.minimum(r, b) - g                 # 마젠타일수록 큰 값
    chroma_bg = (magenta > 70) & (r > 120) & (b > 120)
    alpha = np.where(chroma_bg, 0, alpha)

    # 경계 디스필 — 알파 경계 2px 안쪽의 마젠타 기운을 G 쪽으로 끌어올린다
    am = Image.fromarray(((alpha > 24).astype(np.uint8)) * 255)
    inner = am.filter(ImageFilter.MinFilter(5))
    edge = (np.asarray(am) > 0) & (np.asarray(inner) == 0)
    spill = np.where(edge, np.clip(magenta, 0, 255), 0).astype(np.int16)
    k = 0.55
    rgb[..., 0] = r - spill * k
    rgb[..., 2] = b - spill * k
    rgb[..., 1] = g + spill * k * 0.45
    np.clip(rgb, 0, 255, out=rgb)

    img = Image.fromarray(np.dstack([rgb.astype(np.uint8), alpha.astype(np.uint8)]))

    arr = np.asarray(img)[..., 3]
    ys, xs = np.where(arr > 8)
    if len(ys) == 0:
        raise SystemExit("빈 이미지: %s" % src)
    pad = 4
    img = img.crop((max(0, xs.min() - pad), max(0, ys.min() - pad),
                    min(img.width, xs.max() + 1 + pad), min(img.height, ys.max() + 1 + pad)))
    del a, rgb, arr
    w = int(round(img.width * target_h / img.height))
    img = img.resize((max(1, w), target_h), Image.LANCZOS)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    img.save(dst, "WEBP", quality=q, method=6)
    # QC 미리보기(어두운 배경 합성)
    bgc = Image.new("RGB", img.size, (14, 10, 22))
    bgc.paste(img, (0, 0), img)
    bgc.thumbnail((380, 380))
    bgc.save(os.path.join(QC, "_qc_" + os.path.basename(dst)[:-5] + ".png"))
    print("%-34s %4dx%-4d %6.1f KB" % (os.path.basename(dst), img.width, img.height,
                                       os.path.getsize(dst) / 1024))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="/workspace/work/_art_v21")
    ap.add_argument("--q", type=int, default=84)
    ap.add_argument("--one", nargs=2, metavar=("SRC", "DST"))
    ap.add_argument("--h", type=int, default=800)
    a = ap.parse_args()

    if a.one:
        do_one(a.one[0], a.one[1], q=a.q, target_h=a.h)
        return 0

    os.makedirs(OUT, exist_ok=True)
    made = []
    for path in sorted(glob.glob(os.path.join(a.raw, "*_full.png"))):
        base = os.path.basename(path)[:-4]        # hero_blood_full
        kind = base.split("_")[0]
        th = TARGET_H.get(kind, 800)
        dst = os.path.join(OUT, base + ".webp")
        r = subprocess.run([sys.executable, os.path.abspath(__file__), "--one", path, dst,
                            "--q", str(a.q), "--h", str(th)], capture_output=True, text=True)
        sys.stdout.write(r.stdout or "")
        if r.returncode != 0:
            sys.stderr.write(r.stderr[-800:] + "\n")
            print("FAIL", base)
        else:
            made.append(os.path.getsize(dst))
    print("총 %d장 · %.2f MB → %s" % (len(made), sum(made) / 1048576, OUT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
