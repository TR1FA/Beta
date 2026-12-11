"""Crta ikonice aplikacije TableData (Pillow).

Pokretanje (iz foldera TableData):  py tools/make_icons.py
Motiv: list dnevnika samokontrole (plava/siva polja kao na papiru) + kap krvi.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
S = 1024  # radna veličina; umanjuje se na kraju


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(size):
    c1, c2, c3 = (8, 36, 66), (11, 111, 184), (24, 176, 236)
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x * 0.45 + y * 0.55) / size
            px[x, y] = lerp(c1, c2, t / 0.6) if t < 0.6 else lerp(c2, c3, (t - 0.6) / 0.4)
    return img


def drop_path(cx, cy, r):
    """Kap: krug + šiljak nagore."""
    import math
    pts = []
    for i in range(0, 361, 3):
        a = math.radians(i)
        x, y = cx + r * math.cos(a), cy + r * math.sin(a)
        pts.append((x, y))
    # šiljak
    tip = (cx, cy - r * 1.9)
    left = (cx - r * 0.93, cy - r * 0.38)
    right = (cx + r * 0.93, cy - r * 0.38)
    return pts, [left, tip, right]


def art(size, scale=1.0):
    """Motiv bez pozadine, centriran u kvadratu `size`, umanjen faktorom scale."""
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    k = size / S * scale
    off = size * (1 - scale) / 2
    X = lambda v: off + v * k
    d = ImageDraw.Draw(layer)
    # senka lista
    sh = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([X(200), X(206), X(744), X(846)], radius=64 * k, fill=(0, 20, 40, 120))
    layer.alpha_composite(sh.filter(ImageFilter.GaussianBlur(28 * k)))
    d = ImageDraw.Draw(layer)
    # list
    d.rounded_rectangle([X(190), X(176), X(734), X(824)], radius=64 * k, fill=(255, 255, 255, 255))
    # zaglavlje
    d.rounded_rectangle([X(236), X(226), X(688), X(300)], radius=22 * k, fill=(14, 165, 233, 255))
    # mreža: kolone glikemija (svetloplavo) i insulin (plavo/sivo)
    cols = [(236, 356), (372, 476), (492, 688)]
    for r in range(4):
        y0 = 326 + r * 116
        y1 = y0 + 100
        for ci, (x0, x1) in enumerate(cols):
            if ci == 1:
                ym = (y0 + y1) / 2
                d.rounded_rectangle([X(x0), X(y0), X(x1), X(ym - 3)], radius=12 * k, fill=(169, 221, 240, 255))
                d.rounded_rectangle([X(x0), X(ym + 3), X(x1), X(y1)], radius=12 * k, fill=(214, 218, 224, 255))
            else:
                d.rounded_rectangle([X(x0), X(y0), X(x1), X(y1)], radius=14 * k, fill=(226, 242, 250, 255))
    # kap (koralno crvena) sa belim prstenom
    cx, cy, r = 700, 700, 132
    circ, tri = drop_path(cx, cy, r + 26)
    d.polygon([(X(x), X(y)) for x, y in circ], fill=(255, 255, 255, 255))
    d.polygon([(X(x), X(y)) for x, y in tri], fill=(255, 255, 255, 255))
    circ, tri = drop_path(cx, cy, r)
    d.polygon([(X(x), X(y)) for x, y in circ], fill=(236, 70, 78, 255))
    d.polygon([(X(x), X(y)) for x, y in tri], fill=(236, 70, 78, 255))
    # odsjaj na kapi (poseban sloj da se boje mešaju, a ne da probije pozadinu)
    hl = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(hl).ellipse([X(cx - 82), X(cy - 46), X(cx - 42), X(cy + 22)], fill=(255, 255, 255, 120))
    layer.alpha_composite(hl.filter(ImageFilter.GaussianBlur(3 * k)))
    return layer


def icon(size, scale, rounded=False):
    big = size * 4
    bg = gradient(256).resize((big, big), Image.BICUBIC).convert("RGBA")
    bg.alpha_composite(art(big, scale))
    if rounded:
        mask = Image.new("L", (big, big), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, big - 1, big - 1], radius=big * 0.22, fill=255)
        bg.putalpha(mask)
    return bg.resize((size, size), Image.LANCZOS)


def badge(size=96):
    """Monohromatska bela kap na providnoj pozadini (Android status traka)."""
    big = size * 4
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    circ, tri = drop_path(big / 2, big * 0.6, big * 0.26)
    d.polygon(circ, fill=(255, 255, 255, 255))
    d.polygon(tri, fill=(255, 255, 255, 255))
    return img.resize((size, size), Image.LANCZOS)


def main():
    OUT.mkdir(exist_ok=True)
    icon(512, 0.92, rounded=True).save(OUT / "icon-512.png", optimize=True)
    icon(192, 0.92, rounded=True).save(OUT / "icon-192.png", optimize=True)
    icon(180, 0.90).convert("RGB").save(OUT / "apple-touch-icon.png", optimize=True)
    icon(32, 1.0, rounded=True).save(OUT / "favicon-32.png", optimize=True)
    icon(512, 0.72).convert("RGB").save(OUT / "icon-maskable-512.png", optimize=True)
    badge().save(OUT / "badge-96.png", optimize=True)
    print("Ikonice napravljene u", OUT)


if __name__ == "__main__":
    main()
