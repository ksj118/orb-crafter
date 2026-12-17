#!/usr/bin/env python3
"""v6.0 구역 아레나 배경 6장 생성 (경량 WebP).
chapel / frost / forge / venom / gold / void — 어둡고 대비 강한 다크 판타지 톤.
"""
import math, random, os
from PIL import Image, ImageDraw, ImageFilter, ImageChops

W, H = 1280, 720
ART = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "art")

def lerp(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

def base(top, bottom):
    img = Image.new("RGB", (W, H), top)
    d = ImageDraw.Draw(img)
    for y in range(H):
        d.line([(0, y), (W, y)], fill=lerp(top, bottom, y / (H - 1)))
    return img

def glow(img, cx, cy, rx, ry, color, strength=1.0):
    layer = Image.new("RGB", (W, H), (0, 0, 0))
    d = ImageDraw.Draw(layer)
    steps = 26
    for i in range(steps):
        t = i / (steps - 1)
        r = int(rx * (1 - t * 0.92)); q = int(ry * (1 - t * 0.92))
        if r <= 0 or q <= 0: continue
        c = tuple(int(v * (t ** 2.2) * strength) for v in color)
        d.ellipse([cx - r, cy - q, cx + r, cy + q], fill=c)
    layer = layer.filter(ImageFilter.GaussianBlur(38))
    return ImageChops.add(img, layer)

def pillars(d, color, xs, top=0, bottom=H, width=54, alpha=255):
    for x in xs:
        d.rectangle([x - width // 2, top, x + width // 2, bottom], fill=color)
        d.rectangle([x - width // 2 - 12, top, x - width // 2, bottom], fill=tuple(int(c * 0.7) for c in color))
        d.rectangle([x + width // 2, top, x + width // 2 + 12, bottom], fill=tuple(int(c * 0.7) for c in color))
        d.rectangle([x - width, top + 20, x + width, top + 40], fill=tuple(int(c * 0.85) for c in color))

def arch(d, cx, cy, w, h, color, vw=6):
    d.arc([cx - w, cy - h, cx + w, cy + h], 180, 360, fill=color, width=vw)
    d.line([(cx - w, cy), (cx - w, cy + h)], fill=color, width=vw)
    d.line([(cx + w, cy), (cx + w, cy + h)], fill=color, width=vw)

def noise(img, amount=16, scale=2):
    n = Image.effect_noise((W // scale, H // scale), amount).convert("L").resize((W, H))
    n = n.filter(ImageFilter.GaussianBlur(1.1))
    return Image.blend(img, ImageChops.add(img, Image.merge("RGB", (n, n, n))), 0.35)

def vignette(img, power=1.0):
    mask = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(mask)
    d.ellipse([-W * 0.18, -H * 0.24, W * 1.18, H * 1.24], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(150))
    dark = Image.new("RGB", (W, H), (0, 0, 0))
    return Image.composite(img, dark, mask)

def make(name, top, bottom, builder):
    img = base(top, bottom)
    d = ImageDraw.Draw(img)
    img = builder(img, d)
    img = vignette(img, 1.0)
    img = noise(img, 14, 2)
    img = img.filter(ImageFilter.GaussianBlur(0.4))
    path = os.path.join(ART, "arena_%s.webp" % name)
    img.save(path, "WEBP", quality=74, method=6)
    print("  %-22s %6.1f KB" % (os.path.basename(path), os.path.getsize(path) / 1024))

def chapel(img, d):
    d = ImageDraw.Draw(img)
    pillars(d, (34, 9, 16), [180, 400, 880, 1100], 40, H)
    for cx in (180, 400, 880, 1100):
        arch(d, cx, 200, 74, 130, (58, 14, 24), 8)
    d.ellipse([560, 60, 720, 220], outline=(120, 30, 48), width=4)
    d.ellipse([600, 100, 680, 180], outline=(150, 40, 60), width=3)
    for i in range(8):
        a = math.pi * 2 * i / 8
        d.line([(640 + math.cos(a) * 26, 140 + math.sin(a) * 26), (640 + math.cos(a) * 58, 140 + math.sin(a) * 58)], fill=(110, 28, 44), width=2)
    # steps / altar
    d.polygon([(360, 720), (920, 720), (860, 600), (420, 600)], fill=(28, 8, 13))
    d.polygon([(470, 600), (810, 600), (780, 556), (500, 556)], fill=(38, 11, 18))
    img = glow(img, 640, 190, 340, 300, (150, 26, 48), 1.0)
    img = glow(img, 640, 560, 420, 180, (200, 40, 70), 0.45)
    for i in range(26):
        x = random.randint(0, W); y = random.randint(120, 640)
        d = ImageDraw.Draw(img)
        d.line([(x, y), (x + random.randint(-10, 10), y + random.randint(10, 40))], fill=(190, 50, 70), width=1)
    return img

def frost(img, d):
    d = ImageDraw.Draw(img)
    for i in range(9):
        x = 80 + i * 145 + random.randint(-20, 20)
        h = random.randint(180, 420)
        d.polygon([(x, H), (x + 42, H - h), (x + image_w(i), H)], fill=(16, 40, 60))
        d.polygon([(x + 14, H), (x + 42, H - h), (x + 52, H)], fill=(28, 62, 92))
    img = glow(img, 640, 150, 380, 260, (90, 170, 225), 0.9)
    img = glow(img, 640, 620, 460, 200, (120, 200, 255), 0.35)
    d = ImageDraw.Draw(img)
    for i in range(90):
        x = random.randint(0, W); y = random.randint(0, 420)
        r = random.choice([1, 1, 1, 2])
        d.ellipse([x, y, x + r, y + r], fill=(220, 240, 255))
    for i in range(5):
        a = random.uniform(-.6, .6)
        x0 = 640 + random.randint(-220, 220)
        d.line([(x0, 0), (x0 + a * 300, 500)], fill=(70, 130, 180), width=1)
    return img

def image_w(i): return 42 + (i % 3) * 10

def forge(img, d):
    d = ImageDraw.Draw(img)
    d.rectangle([0, 560, W, H], fill=(28, 10, 4))
    d.rectangle([120, 240, 210, 620], fill=(38, 14, 6))
    d.rectangle([1070, 200, 1170, 620], fill=(38, 14, 6))
    d.polygon([(520, 620), (760, 620), (720, 560), (560, 560)], fill=(52, 20, 8))
    d.rectangle([600, 500, 680, 566], fill=(70, 26, 10))
    d.ellipse([560, 470, 720, 540], fill=(90, 30, 10))
    # chains
    for x in (300, 980):
        for y in range(0, 460, 26):
            d.ellipse([x - 8, y, x + 8, y + 18], outline=(60, 26, 12), width=3)
    # anvil glow
    img = glow(img, 640, 520, 420, 260, (255, 120, 30), 1.0)
    img = glow(img, 640, 700, 620, 220, (255, 160, 60), 0.4)
    d = ImageDraw.Draw(img)
    for i in range(160):
        x = random.randint(200, 1080); y = random.randint(440, 720)
        l = random.randint(2, 10)
        d.line([(x, y), (x + random.randint(-6, 6), y - l)], fill=random.choice([(255, 200, 120), (255, 140, 60), (255, 230, 170)]), width=1)
    return img

def venom(img, d):
    d = ImageDraw.Draw(img)
    d.rectangle([0, 600, W, H], fill=(10, 26, 14))
    for i in range(7):
        x = 40 + i * 200 + random.randint(-40, 40)
        d.line([(x, H), (x + random.randint(-40, 40), random.randint(180, 320))], fill=(18, 40, 24), width=random.randint(10, 26))
        for k in range(4):
            bx = x + random.randint(-90, 90); by = random.randint(220, 460)
            d.line([(x, by), (bx, by - random.randint(20, 90))], fill=(22, 48, 30), width=3)
    img = glow(img, 640, 300, 380, 300, (90, 180, 100), 0.7)
    img = glow(img, 640, 660, 620, 220, (120, 220, 130), 0.32)
    d = ImageDraw.Draw(img)
    for i in range(70):
        x = random.randint(0, W); y = random.randint(300, 700)
        r = random.randint(2, 6)
        d.ellipse([x, y, x + r, y + r], fill=(120, 200, 110))
    for i in range(6):
        y = random.randint(420, 640)
        d.ellipse([0, y, W, y + random.randint(30, 70)], outline=(30, 60, 36), width=2)
    return img

def gold(img, d):
    d = ImageDraw.Draw(img)
    pillars(d, (44, 34, 8), [140, 320, 960, 1140], 20, H)
    for cx in (140, 320, 960, 1140):
        d.rectangle([cx - 46, 60, cx + 46, 78], fill=(90, 70, 16))
        d.rectangle([cx - 38, 470, cx + 38, 500], fill=(80, 62, 14))
    d.polygon([(300, 720), (980, 720), (900, 520), (380, 520)], fill=(40, 32, 8))
    d.polygon([(430, 520), (850, 520), (800, 470), (480, 470)], fill=(56, 44, 10))
    # sun disc
    d.ellipse([580, 90, 700, 210], outline=(255, 222, 130), width=5)
    for i in range(16):
        a = math.pi * 2 * i / 16
        d.line([(640 + math.cos(a) * 70, 150 + math.sin(a) * 70), (640 + math.cos(a) * 104, 150 + math.sin(a) * 104)], fill=(220, 180, 90), width=3)
    img = glow(img, 640, 150, 340, 280, (255, 210, 110), 0.95)
    img = glow(img, 640, 620, 560, 200, (255, 190, 80), 0.36)
    return img

def void(img, d):
    d = ImageDraw.Draw(img)
    # tendrils
    for i in range(10):
        x0 = random.randint(0, W)
        pts = [(x0, 0)]
        x, y = x0, 0
        while y < H:
            y += 40; x += random.randint(-40, 40)
            pts.append((x, y))
        d.line(pts, fill=(30, 8, 44), width=random.randint(6, 18))
    d.ellipse([520, 240, 760, 480], fill=(60, 10, 46))
    d.ellipse([568, 288, 712, 432], fill=(110, 18, 60))
    d.ellipse([604, 324, 676, 396], fill=(190, 40, 90))
    img = glow(img, 640, 360, 340, 300, (255, 60, 110), 1.0)
    img = glow(img, 640, 360, 130, 120, (255, 210, 140), 0.7)
    img = glow(img, 640, 700, 600, 200, (120, 40, 160), 0.4)
    d = ImageDraw.Draw(img)
    for i in range(120):
        x = random.randint(0, W); y = random.randint(0, H)
        d.point((x, y), fill=random.choice([(200, 160, 255), (255, 120, 160), (255, 240, 200)]))
    return img

if __name__ == "__main__":
    os.makedirs(ART, exist_ok=True)
    random.seed(60311)
    print("v6 아레나 배경 생성")
    make("chapel", (14, 4, 8), (52, 10, 22), chapel)
    make("frost", (4, 10, 20), (14, 40, 62), frost)
    make("forge", (18, 6, 2), (60, 20, 6), forge)
    make("venom", (4, 12, 8), (16, 40, 22), venom)
    make("gold", (16, 12, 3), (54, 42, 8), gold)
    make("void", (5, 2, 10), (26, 6, 36), void)
