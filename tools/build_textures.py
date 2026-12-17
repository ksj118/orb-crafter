#!/usr/bin/env python3
"""오브 크래프터 v4.0 — 패키지 게임 질감 텍스처 생성.

플랫한 CSS 그라데이션 대신 실제 재질(석판·금속·금박·가죽 양피지)을
타일링 가능한 WebP로 뽑아 UI 프레임 배경에 깔아 쓴다.
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), "assets", "art")
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(4137)


def pnoise(shape, beta=1.4, seed=None):
    """타일링 가능한 1/f^beta 노이즈."""
    ny, nx = shape
    r = rng if seed is None else np.random.default_rng(seed)
    fy = np.fft.fftfreq(ny)[:, None]
    fx = np.fft.fftfreq(nx)[None, :]
    f = np.sqrt(fx ** 2 + fy ** 2)
    f[0, 0] = 1
    amp = 1.0 / (f ** beta)
    ph = np.exp(2j * np.pi * r.random((ny, nx)))
    n = np.real(np.fft.ifft2(amp * ph))
    n -= n.min()
    n /= max(1e-9, n.max())
    return n


def voronoi(n, pts, seed=None):
    r = rng if seed is None else np.random.default_rng(seed)
    cx = r.random(pts) * n
    cy = r.random(pts) * n
    yy, xx = np.mgrid[0:n, 0:n]
    best = np.full((n, n), 1e9)
    second = np.full((n, n), 1e9)
    for i in range(pts):
        # 주기 경계(타일) 반영
        dx = np.minimum(np.abs(xx - cx[i]), n - np.abs(xx - cx[i]))
        dy = np.minimum(np.abs(yy - cy[i]), n - np.abs(yy - cy[i]))
        d = dx * dx + dy * dy
        upd = d < best
        second = np.where(upd, best, np.minimum(second, d))
        best = np.where(upd, d, best)
    return np.sqrt(best), np.sqrt(second)


def colorize(h, lo, hi):
    h = np.clip(h, 0, 1)[..., None]
    return (np.array(lo) + (np.array(hi) - np.array(lo)) * h).astype(np.float64)


def emboss(n, k=1.0):
    gy, gx = np.gradient(n)
    e = (gx + gy) * k
    lo, hi = np.percentile(e, 2), np.percentile(e, 98)
    return np.clip((e - lo) / max(1e-9, hi - lo), 0, 1)


def stretch(h, lo=2, hi=98):
    a, b = np.percentile(h, lo), np.percentile(h, hi)
    return np.clip((h - a) / max(1e-9, b - a), 0, 1)


def save(arr, name, quality=86):
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    p = os.path.join(OUT, name)
    img.save(p, "WEBP", quality=quality, method=6)
    print("  %-24s %5d KB  %s" % (name, os.path.getsize(p) // 1024, img.size))


def wrap_draw(size, draw_fn, blur=0.0):
    """타일 경계에서도 이어지도록 3x3 반복 후 가운데만 평균해 쓰는 드로잉 헬퍼."""
    n = size
    big = Image.new("L", (n * 3, n * 3), 0)
    d = ImageDraw.Draw(big)
    draw_fn(d, n)
    if blur:
        big = big.filter(ImageFilter.GaussianBlur(blur))
    a = np.asarray(big, dtype=np.float64) / 255.0
    out = np.zeros((n, n))
    for iy in range(3):
        for ix in range(3):
            out = np.maximum(out, a[iy * n:(iy + 1) * n, ix * n:(ix + 1) * n])
    return out


# ── 1. 석판 (HUD·모달·지도 판) ────────────────────────────────
def stone():
    n = 768
    base = pnoise((n, n), 1.5)
    grain = pnoise((n, n), 0.35, seed=11)
    blotch = pnoise((n, n), 2.3, seed=7)

    def slabs(d, s):
        """불규칙 석판 이음매 — 가로 줄눈 + 세로 줄눈."""
        ys = []
        y = 0
        while y < s:
            ys.append(int(y))
            y += 90 + rng.random() * 130
        for y in ys:
            jitter = [(x, y + (rng.random() - .5) * 10) for x in range(0, s + 1, 18)]
            d.line(jitter, fill=235, width=2)
            d.line([(x, yy + 3) for x, yy in jitter], fill=60, width=1)
        for y0, y1 in zip(ys, ys[1:] + [s + 90]):
            x = rng.random() * 100
            while x < s:
                d.line([(x, y0), (x + (rng.random() - .5) * 8, min(y1, s))], fill=225, width=2)
                x += 110 + rng.random() * 170

    def chisel(d, s):
        """끌 자국 — 짧은 빗금."""
        for _ in range(420):
            x, y = rng.random() * s, rng.random() * s
            a = rng.random() * 6.283
            ln = 3 + rng.random() * 13
            d.line([(x, y), (x + np.cos(a) * ln, y + np.sin(a) * ln)],
                   fill=int(30 + rng.random() * 90), width=1)

    slab = wrap_draw(n, slabs, blur=0.6)
    ch = wrap_draw(n, chisel, blur=0.3)
    h = base * 0.5 + blotch * 0.3 + grain * 0.2
    h = stretch(h, 4, 96)
    h = np.clip(h * (0.9 + ch * 0.22) - slab * 0.42, 0, 1) ** 0.92
    arr = colorize(stretch(h, 1, 99), (10, 10, 15), (96, 93, 108))
    # 이음매 하이라이트 (베벨)
    hi = np.clip(gaussian_filter(slab, 1.4) - slab, 0, 1)
    arr = np.clip(arr + (hi[..., None] * np.array([58, 54, 66])), 0, 255)
    # 국소 대비 — 끌 자국과 알갱이가 살아나게
    blur = np.stack([gaussian_filter(arr[..., c], 2.2) for c in range(3)], axis=-1)
    arr = np.clip(arr + (arr - blur) * 0.9, 0, 255)
    save(arr, "tex_stone.webp", 88)


# ── 2. 금속판 (HUD·버튼·프레임) ──────────────────────────────
def metal():
    n = 512
    # 세로 브러시 결: x축으로만 급격히 변하는 스트라이프
    col = gaussian_filter(rng.random(n), 0.9)
    col = stretch(col)
    brush = np.repeat(col[None, :], n, axis=0)
    warp = pnoise((n, n), 1.6, seed=42)
    brush = stretch(brush * 0.82 + warp * 0.18)

    def scratch(d, s):
        for _ in range(150):
            x = rng.random() * s
            y0 = rng.random() * s
            ln = 30 + rng.random() * 260
            d.line([(x, y0), (x + (rng.random() - .5) * 5, y0 + ln)], fill=int(90 + rng.random() * 120), width=1)

    def pits(d, s):
        for _ in range(260):
            x, y = rng.random() * s, rng.random() * s
            r = 0.6 + rng.random() * 2.2
            d.ellipse([x - r, y - r, x + r, y + r], fill=int(120 + rng.random() * 100))

    sc = wrap_draw(n, scratch, blur=0.4)
    pit = wrap_draw(n, pits, blur=0.5)
    h = brush * 0.42 + sc * 0.18 - pit * 0.14 + pnoise((n, n), 0.4, seed=45) * 0.1 + 0.3
    h = stretch(h, 2, 98)
    arr = colorize(h, (13, 14, 19), (126, 129, 142))
    spec = np.clip((h - 0.9) * 9, 0, 1)[..., None]
    arr = np.clip(arr + spec * np.array([60, 62, 70]), 0, 255)
    save(arr, "tex_metal.webp", 88)


# ── 3. 두드린 금 (금테·장식) ─────────────────────────────────
def gold():
    n = 256
    cells, edge = voronoi(n, 17, seed=51)
    e = emboss(cells, 4.0)
    h = cells / (cells.max() + 1e-9) * 0.42 + e * 0.30 + pnoise((n, n), 0.6, seed=53) * 0.28
    h = stretch(h, 4, 96)
    arr = colorize(h, (62, 40, 12), (255, 233, 172))
    arr[..., 0] = np.clip(arr[..., 0] * 1.06 + 10, 0, 255)
    arr[..., 1] = np.clip(arr[..., 1] * 1.02, 0, 255)
    save(arr, "tex_gold.webp", 90)


# ── 4. 가죽 양피지 (지도·타이틀) ─────────────────────────────
def leather():
    n = 768
    fib = np.repeat(gaussian_filter(rng.random(n), 1.4)[None, :], n, axis=0)
    warp = pnoise((n, n), 1.2, seed=61)
    fib = stretch(fib * 0.4 + warp * 0.6)
    mott = pnoise((n, n), 2.1, seed=62)
    grain = pnoise((n, n), 0.4, seed=63)

    def stains(d, s):
        for _ in range(20):
            x, y = rng.random() * s, rng.random() * s
            r = 24 + rng.random() * 130
            d.ellipse([x - r, y - r * .7, x + r, y + r * .7], fill=int(70 + rng.random() * 80))
        for _ in range(120):
            x, y = rng.random() * s, rng.random() * s
            ln = 12 + rng.random() * 80
            d.line([(x, y), (x + ln, y + (rng.random() - .5) * 10)], fill=int(60 + rng.random() * 80), width=1)

    st = wrap_draw(n, stains, blur=7)
    h = fib * 0.34 + mott * 0.34 + grain * 0.16 + st * 0.22
    h = stretch(h, 3, 97)
    arr = colorize(h, (13, 10, 9), (120, 95, 64))
    save(arr, "tex_leather.webp", 86)


# ── 5. 전경 암부 베일 ────────────────────────────────────────
def edge_veil():
    w, h = 384, 512
    base = pnoise((h, w), 1.7, seed=71)
    a = np.clip((base - 0.3) * 1.8, 0, 1)
    arr = np.zeros((h, w, 4), dtype=np.float64)
    arr[..., 0], arr[..., 1], arr[..., 2] = 3, 2, 7
    arr[..., 3] = a * 255
    save(arr, "fx_veil.webp", 88)


if __name__ == "__main__":
    print("▸ v4.0 질감 텍스처 생성")
    stone()
    metal()
    gold()
    leather()
    edge_veil()
    print("완료 →", OUT)
