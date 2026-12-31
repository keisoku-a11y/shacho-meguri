# -*- coding: utf-8 -*-
"""PWA用アイコンPNGを生成する（icon.svgと同じデザイン）。"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "icons")
N = 2048  # 作業解像度（512の4倍）


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def draw_icon(rounded=True, maskable=False):
    base = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    top, bottom = (255, 199, 115), (228, 80, 59)
    grad = Image.new("RGBA", (N, N))
    gd = ImageDraw.Draw(grad)
    for y in range(N):
        t = y / (N - 1)
        gd.line([(0, y), (N, y)], fill=lerp(top, bottom, t) + (255,))
    base.alpha_composite(grad)
    d = ImageDraw.Draw(base)
    s = N / 512.0

    def E(v):
        return int(round(v * s))

    # 太陽
    d.ellipse([E(386 - 82), E(126 - 82), E(386 + 82), E(126 + 82)], fill=(255, 240, 194, 235))
    # 左下の濃紺の丘
    hill = [(0, 388), (70, 368), (140, 360), (210, 372), (280, 374), (350, 350), (386, 340), (440, 315), (480, 306), (512, 300), (512, 512), (0, 512)]
    d.polygon([(E(x), E(y)) for x, y in hill], fill=(27, 42, 70, 255))
    # 線路
    rail = [(E(-20), E(452)), (E(60), E(432)), (E(150), E(420)), (E(250), E(410)), (E(350), E(394)), (E(430), E(376)), (E(540), E(358))]
    d.line(rail, fill=(248, 231, 197, 255), width=E(20), joint="curve")
    for i in range(len(rail) - 1):
        x0, y0 = rail[i]; x1, y1 = rail[i + 1]
        steps = 5
        for k in range(1, steps):
            t = k / steps
            x = x0 + (x1 - x0) * t; y = y0 + (y1 - y0) * t
            d.ellipse([x - E(3), y - E(3), x + E(3), y + E(3)], fill=(27, 42, 70, 255))

    # 新幹線（別レイヤーで回転）
    tw, th = E(480), E(190)
    tr = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    td = ImageDraw.Draw(tr)
    # ローカル座標は 512 基準の (0..400, -20..110) → オフセット (30, 40)
    ox, oy = E(30), E(40)

    def P(x, y):
        return (ox + E(x), oy + E(y))

    # 影
    td.ellipse([E(ox + 10), E(oy + 90), E(ox + 382), E(oy + 112)], fill=(14, 34, 56, 60))
    # 車体
    body = [P(12, 62), P(18, 34), P(24, 24), P(38, 18), P(296, 18), P(320, 22), P(338, 30), P(382, 56), P(394, 68), P(396, 80), P(396, 90), P(12, 90)]
    td.polygon(body, fill=(255, 250, 240, 255))
    # 赤帯
    td.polygon([P(12, 76), P(396, 76), P(396, 90), P(12, 90)], fill=(233, 85, 63, 255))
    # 屋根の金ライン
    td.line([P(44, 26), P(296, 26), P(318, 32)], fill=(244, 177, 58, 255), width=E(9), joint="curve")
    # 窓
    for x in (48, 94, 140, 186, 232, 278):
        w = 30 if x == 278 else 36
        td.rounded_rectangle([P(x, 39), P(x + w, 63)], radius=E(6), fill=(38, 75, 109, 255))
    # 先頭の窓
    td.polygon([P(330, 40), P(372, 66), P(330, 66)], fill=(38, 75, 109, 255))
    # 屋根上機器
    for x in (74, 148, 222):
        td.rounded_rectangle([P(x, 12), P(x + 42, 20)], radius=E(4), fill=(216, 209, 194, 255))
    # ライト
    td.ellipse([P(374, 71), P(384, 81)], fill=(255, 243, 168, 255))

    tr = tr.rotate(7, resample=Image.BICUBIC, center=(E(200), E(60)), expand=False)
    base.alpha_composite(tr, (E(40), E(225)))

    if maskable:
        # セーフゾーン確保のため中央へ少し縮小し、背景は全面に敷く
        inner = base.copy()
        base = Image.new("RGBA", (N, N), (228, 80, 59, 255))
        grad2 = grad.copy()
        base.alpha_composite(grad2)
        scale = 0.84
        nw = int(N * scale)
        inner_small = inner.resize((nw, nw), Image.LANCZOS)
        off = (N - nw) // 2
        base.alpha_composite(inner_small, (off, off))
        return base

    if rounded:
        mask = Image.new("L", (N, N), 0)
        md = ImageDraw.Draw(mask)
        md.rounded_rectangle([0, 0, N - 1, N - 1], radius=int(112 * s), fill=255)
        base.putalpha(mask)
    return base


def save(img, name, size):
    out = img.resize((size, size), Image.LANCZOS)
    out.save(os.path.join(OUT, name), "PNG", optimize=True)
    print("wrote", name, size)


def main():
    os.makedirs(OUT, exist_ok=True)
    rounded = draw_icon(True, False)
    save(rounded, "icon-512.png", 512)
    save(rounded, "icon-192.png", 192)
    save(rounded, "icon-180.png", 180)
    save(rounded, "icon-32.png", 32)
    maskable = draw_icon(False, True)
    save(maskable, "icon-maskable-512.png", 512)


if __name__ == "__main__":
    main()
