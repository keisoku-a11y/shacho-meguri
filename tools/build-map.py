# -*- coding: utf-8 -*-
"""Natural Earth の日本輪郭を、ゲーム用の SVG パス（js/map-data.js）に変換する。
使い方: python tools/build-map.py [countries10.geojson のパス]
"""
import json, math, os, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson"
TOL = 0.012  # 度


def simplify(points, tol):
    if len(points) < 4:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        if b <= a + 1:
            continue
        ax, ay = points[a]
        bx, by = points[b]
        dx, dy = bx - ax, by - ay
        den = dx * dx + dy * dy
        md, mi = -1.0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            if den == 0:
                dist = math.hypot(px - ax, py - ay)
            else:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / den))
                dist = math.hypot(px - (ax + t * dx), py - (ay + t * dy))
            if dist > md:
                md, mi = dist, i
        if md > tol:
            keep[mi] = True
            stack.append((a, mi))
            stack.append((mi, b))
    return [p for p, k in zip(points, keep) if k]


def project(lon, lat):
    return ((lon - 122.0) * 42.5, (46.5 - lat) * 60.0)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.environ.get("TEMP", "."), "countries10.geojson")
    if not os.path.exists(src):
        print("downloading Natural Earth ...")
        urllib.request.urlretrieve(SRC_URL, src)
    data = json.load(open(src, encoding="utf-8"))
    feat = next(f for f in data["features"] if f["properties"].get("ADMIN") == "Japan")
    geom = feat["geometry"]
    polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    parts = []
    for poly in polys:
        ring = poly[0]
        lons = [q[0] for q in ring]
        lats = [q[1] for q in ring]
        if max(lons) < 126.5 or min(lons) > 146.5 or max(lats) < 24.0 or min(lats) > 46.3:
            continue
        area = abs(sum(lons[i] * lats[(i + 1) % len(ring)] - lons[(i + 1) % len(ring)] * lats[i]
                       for i in range(len(ring))) / 2)
        if area < 0.002:
            continue
        simple = simplify(ring, TOL)
        if len(simple) < 4:
            continue
        pts = [project(lon, lat) for lon, lat in simple[:-1]]
        d = "M" + " ".join(f"{x:.1f},{y:.1f}" for x, y in pts) + "Z"
        parts.append(d)
    out = os.path.join(ROOT, "js", "map-data.js")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write("/* 日本列島の輪郭（Natural Earth 1:10m パブリックドメインを簡略化して加工） */\n")
        f.write("window.JAPAN_MAP = " + json.dumps({"width": 1020, "height": 1350, "land": " ".join(parts)},
                                                    ensure_ascii=False, separators=(",", ":")) + ";\n")
    print("wrote", out, "parts", len(parts), "bytes", os.path.getsize(out))


if __name__ == "__main__":
    main()
