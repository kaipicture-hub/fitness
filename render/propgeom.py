#!/usr/bin/env python3
"""Requisiten-Geometrie fuer --check (Auflagen A1, A2, A7 aus anim_review_opus_r4.md).

- Abstand eines Punkts zur Oberflaeche jedes Requisiten-Primitivs (signiert: < 0 = im Requisit).
- Zeichenreihenfolge wie render/runtime/fitfig.js (Maler-Algorithmus), damit die Verdeckungspruefung genau das
  prueft, was der Nutzer sieht: Ein Requisit verdeckt einen Koerperpunkt, wenn der Renderer es NACH dem Segment
  des Punkts zeichnet und die Bildflaeche des Requisits den Punkt ueberdeckt.
"""
import math

import pose3d as P

# Werte wie fitfig.js
SLEN = {"torso_lo": 22, "torso_up": 30, "neck": 8.5, "head": 23, "uarm": 31, "farm": 27, "hand": 10, "thigh": 43,
        "shin": 43, "foot": 20}
ORDER_IN_CHAIN = {"uarm": 0, "farm": 1, "hand": 2, "thigh": 0, "shin": 1, "foot": 2}
SEGS = ["torso_lo", "torso_up", "neck", "head", "uarm_l", "farm_l", "hand_l", "thigh_l", "shin_l", "foot_l",
        "uarm_r", "farm_r", "hand_r", "thigh_r", "shin_r", "foot_r"]
OPACITY_SEE_THROUGH = 0.3          # Requisiten mit Opazitaet <= 0,3 verdecken nicht (Auflage A2)
HELD_PREFIX = ("grip_", "palm_", "wrist_", "fingertip_", "knuckles_")


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _norm(v):
    n = math.sqrt(_dot(v, v)) or 1.0
    return (v[0] / n, v[1] / n, v[2] / n)


def _resolve(S, x):
    return P.point(S, x) if isinstance(x, str) else tuple(x)


def anchor(S, pr):
    c = P.point(S, pr["attach"]) if pr.get("attach") else (0.0, 0.0, 0.0)
    a = P.prim_vec(S, pr, pr.get("at", [0, 0, 0]))      # `frame`: at im Segment-System
    return (c[0] + a[0], c[1] + a[1], c[2] + a[2])


def axis(S, pr):
    return _norm(P.prim_vec(S, pr, pr["axis"]))


def is_held(pr):
    """Requisit haengt an der Hand (Hantel, Griff, Stange zwischen den Haenden) -> traegt den Koerper nicht."""
    for k in ("attach", "from", "to"):
        v = pr.get(k)
        if isinstance(v, str) and any(part.startswith(HELD_PREFIX) for part in v.split("+")):
            return True
    return False


def opacity(pr, view_id):
    o = (pr.get("opacity_by_view") or {}).get(view_id)
    return pr.get("opacity", 1.0) if o is None else o


def in_view(pr, view_id):
    return not pr.get("views") or view_id in pr["views"]


# --------------------------------------------------------------------------
# Signierter Abstand Punkt -> Primitiv (cm)
# --------------------------------------------------------------------------
def sdist(S, pr, p):
    t = pr["type"]
    if t == "floor":
        return p[1]
    if t == "box":
        c = anchor(S, pr)
        a = math.radians(pr.get("rot_z", 0))
        ex, ey = (math.cos(a), math.sin(a), 0.0), (-math.sin(a), math.cos(a), 0.0)
        d = _sub(p, c)
        q = (_dot(d, ex), _dot(d, ey), d[2])
        h = [s / 2 for s in pr["size"]]
        dd = [abs(q[i]) - h[i] for i in range(3)]
        out = math.sqrt(sum(max(x, 0) ** 2 for x in dd))
        return out + min(max(dd), 0.0)
    if t == "cyl":
        c = anchor(S, pr)
        ax = axis(S, pr)
        d = _sub(p, c)
        al = _dot(d, ax)
        rad = math.sqrt(max(_dot(d, d) - al * al, 0.0))
        dx, dy = rad - pr["r"], abs(al) - pr.get("length", 1) / 2
        return math.hypot(max(dx, 0), max(dy, 0)) + min(max(dx, dy), 0.0)
    if t == "sphere":
        return math.dist(p, anchor(S, pr)) - pr["r"]
    if t == "line":
        a, b = _resolve(S, pr["from"]), _resolve(S, pr["to"])
        ab = _sub(b, a)
        ll = _dot(ab, ab)
        u = min(max(_dot(_sub(p, a), ab) / ll, 0), 1) if ll > 1e-9 else 0.0
        q = (a[0] + ab[0] * u, a[1] + ab[1] * u, a[2] + ab[2] * u)
        return math.dist(p, q) - pr.get("w", 1) / 2
    return 1e9


def nearest_support(S, prims, p, with_floor=True):
    """Kleinster signierter Abstand zu einer tragenden Flaeche (Boden + nicht gehaltene Requisiten)."""
    best, who = (p[1], "Boden") if with_floor else (1e9, "-")
    for i, pr in enumerate(prims):
        if pr["type"] == "floor" or is_held(pr):
            continue
        d = sdist(S, pr, p)
        if d < best:
            best, who = d, f"{pr['type']}#{i}"
    return best, who


# --------------------------------------------------------------------------
# Zeichenreihenfolge (= fitfig.js figureItems/renderView)
# --------------------------------------------------------------------------
def _proj3(cam, X):
    F, R, U = cam
    return (_dot(X, R), -_dot(X, U), _dot(X, F))


def _variant(seg, Rm, C):
    b = P.base_name(seg)
    lat = -1 if seg.endswith("_r") else 1
    if b == "foot":
        s = _dot(P.mv(Rm, (0, -1, 0)), C)
        return "front" if s > 0.55 else ("back" if s < -0.55 else "side")
    sa = _dot(P.mv(Rm, (1, 0, 0)), C)
    sl = abs(_dot(P.mv(Rm, (0, 0, lat)), C))
    best, score = "side", sl
    for k, v in (("front", sa), ("back", -sa)):
        if v > score:
            best, score = k, v
    return best


def figure_depths(S, cam):
    """Zeichentiefe je Segment (groesser = weiter hinten = frueher gezeichnet), wie fitfig.js."""
    F = cam[0]
    C = (-F[0], -F[1], -F[2])
    info = {}
    for seg in SEGS:
        o, Rm = S[seg]
        b = P.base_name(seg)
        var = _variant(seg, Rm, C)
        Y3 = P.mv(Rm, (-1, 0, 0)) if (b == "foot" and var != "side") else P.seg_axis(seg, Rm)
        d = _proj3(cam, P.vadd(o, Y3, SLEN[b] / 2))[2]
        info[seg] = (d, var)
    core = ["torso_lo", "torso_up", "neck"] + [s for s in ("thigh_l", "thigh_r") if info[s][1] != "side"]
    cd = sum(info[s][0] for s in core) / len(core)
    out = {}
    for seg in SEGS:
        if seg in core:
            out[seg] = cd
            continue
        b = P.base_name(seg)
        d = info[seg][0] - ORDER_IN_CHAIN.get(b, 0) * 0.3
        if b == "head":
            d = min(d, cd - 0.5)
        out[seg] = d
    for sd in ("l", "r"):          # Zehen werden mit dem Fuss als ein Zeichen-Item gezeichnet (fitfig.js, Rig-Paket)
        out[f"toes_{sd}"] = out[f"foot_{sd}"]
    return out


def _hull(pts):
    pts = sorted(set(pts))
    if len(pts) < 3:
        return pts

    def cr(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


def _inside(poly, q, margin):
    """Punkt mindestens `margin` innerhalb des konvexen Polygons (gegen den Uhrzeigersinn)."""
    n = len(poly)
    if n < 3:
        return False
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        ex, ey = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(ex, ey) or 1
        if ((ex * (q[1] - a[1]) - ey * (q[0] - a[0])) / ln) < margin:
            return False
    return True


def prim_outline(S, pr, cam):
    """Bildflaeche eines Primitivs: ('poly', [pts]) | ('circle', c, r) | ('seg', a, b, halbe Breite); Tiefe."""
    t = pr["type"]
    if t == "box":
        c = anchor(S, pr)
        a = math.radians(pr.get("rot_z", 0))
        ca, sa = math.cos(a), math.sin(a)
        h = pr["size"]
        pts = []
        for i in (-1, 1):
            for j in (-1, 1):
                for k in (-1, 1):
                    x, y = i * h[0] / 2, j * h[1] / 2
                    q = _proj3(cam, (c[0] + x * ca - y * sa, c[1] + x * sa + y * ca, c[2] + k * h[2] / 2))
                    pts.append((round(q[0], 4), round(q[1], 4)))
        return ("poly", _hull(pts)), _proj3(cam, c)[2]
    if t == "cyl":
        c = anchor(S, pr)
        ax = axis(S, pr)
        tt = (0, 1, 0) if abs(ax[1]) < 0.9 else (1, 0, 0)
        u = _norm((ax[1] * tt[2] - ax[2] * tt[1], ax[2] * tt[0] - ax[0] * tt[2], ax[0] * tt[1] - ax[1] * tt[0]))
        v = (ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0])
        n, hl, pts = pr.get("sides", 20), pr.get("length", 1) / 2, []
        for e in (-1, 1):
            for q in range(n):
                th = math.radians(pr.get("phase", 0)) + 2 * math.pi * q / n
                cs, sn = math.cos(th) * pr["r"], math.sin(th) * pr["r"]
                X = tuple(c[i] + e * hl * ax[i] + cs * u[i] + sn * v[i] for i in range(3))
                pp = _proj3(cam, X)
                pts.append((round(pp[0], 4), round(pp[1], 4)))
        return ("poly", _hull(pts)), _proj3(cam, c)[2]
    if t == "sphere":
        c = _proj3(cam, anchor(S, pr))
        return ("circle", c, pr["r"]), c[2]
    if t == "line":
        a, b = _resolve(S, pr["from"]), _resolve(S, pr["to"])
        pa, pb = _proj3(cam, a), _proj3(cam, b)
        return ("seg", pa, pb, pr.get("w", 1) / 2), (pa[2] + pb[2]) / 2
    return None, 0.0


def covers(shape, q, margin=0.8):
    if shape is None:
        return False
    if shape[0] == "poly":
        return _inside(shape[1], q, margin)
    if shape[0] == "circle":
        return math.hypot(q[0] - shape[1][0], q[1] - shape[1][1]) < shape[2] - margin
    if shape[0] == "seg":
        a, b, hw = shape[1], shape[2], shape[3]
        dx, dy = b[0] - a[0], b[1] - a[1]
        ll = dx * dx + dy * dy
        u = min(max(((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / ll, 0), 1) if ll > 1e-9 else 0
        return math.hypot(a[0] + dx * u - q[0], a[1] + dy * u - q[1]) < hw - margin * 0.25
    return False


def prop_occluder(S, prims, cam, view_id, name):
    """Requisit, das den Koerperpunkt `name` im Bild verdeckt (oder None).  Wie der Renderer: layer 'under' und
    Opazitaet <= 0,3 verdecken nie; sonst gewinnt die kleinere Zeichentiefe."""
    if "+" in name:
        return None
    owner = P.POINTS[name][0]
    depths = figure_depths(S, cam)
    seg_d = depths.get(owner)
    if seg_d is None:
        return None
    q = _proj3(cam, P.point(S, name))
    for i, pr in enumerate(prims):
        if pr["type"] == "floor" or pr.get("layer") == "under" or not in_view(pr, view_id):
            continue
        if opacity(pr, view_id) <= OPACITY_SEE_THROUGH:
            continue
        # Requisit haengt am Punkt selbst (Hantel am Griff): es steht im Bild fuer diesen Punkt
        if any(isinstance(pr.get(k), str) and name in pr[k].split("+") for k in ("attach", "from", "to")):
            continue
        shape, d = prim_outline(S, pr, cam)
        d += pr.get("bias", 0) or 0
        if d < seg_d and covers(shape, q):
            return f"{pr['type']}#{i}" + (f" an {pr['attach']}" if pr.get("attach") else "")
    return None
