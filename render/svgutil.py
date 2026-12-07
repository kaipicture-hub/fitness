"""Gemeinsame SVG-Hilfen fuer Muskelkarte und Bewegungsfigur.

Formen werden als Punktlisten beschrieben und per Catmull-Rom-Spline zu glatten
Bezier-Pfaden. Ein Punkt (x, y, 1) ist eine Ecke (Tangente 0): an solchen
Knotenpunkten passen die Kanten benachbarter Flaechen exakt aufeinander.
"""
import json
import os

# ---- Farben laut SPEC -------------------------------------------------------
PRIMARY = "#E53935"
SECONDARY = "#1E88E5"
STRETCH = "#43A047"        # Dehnung (muscles.json art = dehnung): Gruen + weisse Schraffur (Nutzerentscheidung R5)
STRETCH_FAR = "#2E7D32"
INACTIVE = "#D9DCE1"
CONTOUR = "#9AA1AB"
EQUIP = "#4B5563"
BODY_BASE = "#EEF0F3"      # Koerperteile ohne Muskelzuordnung (Kopf, Haende, Gelenke)

PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def fmt(v):
    s = f"{v:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def _pt(p):
    return (float(p[0]), float(p[1]), bool(p[2]) if len(p) > 2 else False)


def smooth_path(points, closed=True, tension=1.0):
    """Catmull-Rom -> kubische Bezier. points: [(x,y) | (x,y,1=Ecke)]."""
    pts = [_pt(p) for p in points]
    n = len(pts)
    if n < 2:
        return ""
    out = [f"M{fmt(pts[0][0])} {fmt(pts[0][1])}"]
    segs = n if closed else n - 1
    for i in range(segs):
        p0 = pts[(i - 1) % n] if (closed or i > 0) else pts[i]
        p1 = pts[i]
        p2 = pts[(i + 1) % n]
        p3 = pts[(i + 2) % n] if (closed or i + 2 < n) else p2
        k = tension / 6.0
        if p1[2]:
            c1 = (p1[0], p1[1])
        else:
            c1 = (p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k)
        if p2[2]:
            c2 = (p2[0], p2[1])
        else:
            c2 = (p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k)
        out.append(f"C{fmt(c1[0])} {fmt(c1[1])} {fmt(c2[0])} {fmt(c2[1])} {fmt(p2[0])} {fmt(p2[1])}")
    if closed:
        out.append("Z")
    return "".join(out)


def mirror(points, cx):
    return [(2 * cx - p[0], p[1]) + tuple(p[2:]) for p in points]


def load_json(rel):
    path = rel if os.path.isabs(rel) else os.path.join(PROJECT, rel)
    with open(path, encoding="utf-8") as f:
        return json.load(f)
