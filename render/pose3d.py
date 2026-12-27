#!/usr/bin/env python3
"""Posen-Format v2: 3D-Skelett, IK-Loeser, Pruefungen und Kompilierung fuer den Laufzeit-Renderer.

Eine Pose wird EINMAL in 3D beschrieben und in beliebig viele Ansichten projiziert -> die zwei Ansichten
einer Uebung sind immer im Takt und physikalisch konsistent (gleiche Gelenkwinkel).

    python3 render/pose3d.py data/poses/liegestuetz.json --check      # Pruefung + Normwerte
    python3 render/pose3d.py data/poses/liegestuetz.json --report     # Gelenkwinkel/Punkte je Keyframe
    python3 render/pose3d.py --compile-all                            # -> data/poses_kompiliert/*.json
                                                                       #    + render/runtime/assets.json

Weltkoordinaten (cm): x nach vorn (Blickrichtung im Stand), y nach oben (Boden y = 0), z nach links.
Details: data/poses/FORMAT.md
"""
import argparse
import copy
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from svgutil import PROJECT, load_json, smooth_path  # noqa: E402
import figure as fig2d  # noqa: E402  (2D-Formen = Sprites)

COMPILED = os.path.join(PROJECT, "data", "poses_kompiliert")
ASSETS = os.path.join(HERE, "runtime", "assets.json")

# --------------------------------------------------------------------------
# Skelett
# --------------------------------------------------------------------------
L = {"torso_lo": 22.0, "torso_up": 30.0, "neck": 8.5, "uarm": fig2d.UA_LEN, "farm": fig2d.FA_LEN,
     "thigh": 43.0, "shin": 43.0}
SHOULDER_OFS = (0.5, 25.5, 17.0)     # am oberen Rumpf (lokal), z = seitlich
NECK_OFS = (-1.0, 30.0, 0.0)
HIP_Z = 9.2
REST_ARM_ABD = 7.0                   # Arme haengen leicht vom Rumpf weg
REST_HIP_ABD = 3.0

SIDES = ("l", "r")
GLOBAL_PARAMS_ALT = ["root_x", "root_y", "root_z", "trunk", "roll", "yaw", "spine", "spine_lat", "spine_rot",
                     "neck", "neck_rot"]
SIDE_PARAMS_ALT = ["scap_elev", "scap_pro", "shoulder", "shoulder_plane", "shoulder_rot", "elbow", "wrist",
                   "hip", "hip_abd", "hip_rot", "knee", "ankle"]
PARAMS_ALT = GLOBAL_PARAMS_ALT + [f"{p}_{s}" for s in SIDES for p in SIDE_PARAMS_ALT]
# Rig-Paket (Opus-Normenrunde 3 §3a, 27.12.2026): Zehengelenk `toe` (MTP-Extension, + = Zehen relativ zum Fuss nach oben)
# und `pelvis_rot` (Becken um die eigene Laengsachse, letzter Faktor in R0).  Default 0 -> FK bitgleich.  Die neuen Namen
# stehen HINTER den alten (PARAMS_ALT ist Praefix von PARAMS): Kompilate ohne neue Werte bleiben byte-gleich, fehlende
# Werte gelten als 0 (pose3d.fk, fitfig.js fk).
PARAMS_NEU_GLOBAL = ["pelvis_rot"]
PARAMS_NEU_SEITE = ["toe"]
GLOBAL_PARAMS = GLOBAL_PARAMS_ALT + PARAMS_NEU_GLOBAL
SIDE_PARAMS = SIDE_PARAMS_ALT + PARAMS_NEU_SEITE
PARAMS_NEU = PARAMS_NEU_GLOBAL + [f"{p}_{s}" for p in PARAMS_NEU_SEITE for s in SIDES]
PARAMS = PARAMS_ALT + PARAMS_NEU
LIMITS = {"scap_elev": (-8, 6), "scap_pro": (-5, 6), "trunk": (-125, 180), "roll": (-95, 95), "yaw": (-180, 180), "spine": (-30, 65), "spine_lat": (-35, 35),
          "spine_rot": (-45, 45), "neck": (-45, 60), "neck_rot": (-70, 70),
          "shoulder": (-70, 185), "shoulder_plane": (-45, 135), "shoulder_rot": (-90, 90), "elbow": (0, 150),
          "wrist": (-90, 90), "hip": (-35, 140), "hip_abd": (-25, 70), "hip_rot": (-45, 45), "knee": (0, 155),
          "ankle": (-55, 35), "toe": (-10, 90), "pelvis_rot": (-30, 30)}
# GROUPS["leg"] bewusst OHNE toe: bestehende Loesungen bleiben unveraendert; Posen nehmen `toe` ausdruecklich in free/pose.
GROUPS = {"root": ["root_x", "root_y"], "root3": ["root_x", "root_y", "root_z"], "scap": ["scap_elev", "scap_pro"],
          "arm": ["shoulder", "shoulder_plane", "shoulder_rot", "elbow", "wrist"],
          "leg": ["hip", "hip_abd", "hip_rot", "knee", "ankle"]}


def neutral():
    p = {k: 0.0 for k in PARAMS}
    p["root_y"] = 94.1
    return p


def base_name(n):
    return n[:-2] if n[-2:] in ("_l", "_r") else n


def limit_of(n):
    return LIMITS.get(base_name(n))


# ---- Rotationen ----------------------------------------------------------
def _rx(a):
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    return ((1, 0, 0), (0, c, -s), (0, s, c))


def _ry(a):
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    return ((c, 0, s), (0, 1, 0), (-s, 0, c))


def _rz(a):
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    return ((c, -s, 0), (s, c, 0), (0, 0, 1))


def mm(a, b):
    return tuple(tuple(sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)) for i in range(3))


def mv(a, v):
    return tuple(a[i][0] * v[0] + a[i][1] * v[1] + a[i][2] * v[2] for i in range(3))


def vadd(a, b, k=1.0):
    return (a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2])


def chain(*ms):
    out = ms[0]
    for m in ms[1:]:
        out = mm(out, m)
    return out


# ---- Vorwaertskinematik --------------------------------------------------
BALLEN = (fig2d.SIDE_POINTS["ball"][1][0], -fig2d.SIDE_POINTS["ball"][1][1], 0.0)   # Drehpunkt Zehen (Fuss lokal)
ZEHEN_PUNKTE = ("toe", "toe_tip")       # gehoeren zum Segment toes_<s> (lokal im Fuss-System, s. fk)


def fk(p):
    """Parameter -> {segment: (origin, R)}.  Gleiche Formeln wie render/runtime/fitfig.js (fk)."""
    S = {}
    root = (p["root_x"], p["root_y"], p["root_z"])
    R0 = chain(_ry(p["yaw"]), _rz(-p["trunk"]), _rx(p["roll"]))
    pr = p.get("pelvis_rot", 0.0)
    if pr:      # Becken um die eigene Laengsachse (lokal y von torso_lo); 0 -> R0 unveraendert (bitgleich)
        R0 = mm(R0, _ry(pr))
    S["torso_lo"] = (root, R0)
    R1 = chain(R0, _rz(-p["spine"]), _rx(p["spine_lat"]), _ry(p["spine_rot"]))
    o1 = vadd(root, mv(R0, (0, L["torso_lo"], 0)))
    S["torso_up"] = (o1, R1)
    Rn = mm(R1, _rz(-(8 + 0.5 * p["neck"])))
    on = vadd(o1, mv(R1, NECK_OFS))
    S["neck"] = (on, Rn)
    S["head"] = (vadd(on, mv(Rn, (0, L["neck"], 0))), chain(R1, _rz(-p["neck"]), _ry(p["neck_rot"])))
    for sd in SIDES:
        g = 1 if sd == "l" else -1
        # Schulterguertel: scap_elev hebt/senkt das Schultergelenk (cm), scap_pro schiebt es vor/zurueck (cm)
        pro = p[f"scap_pro_{sd}"]
        osh = vadd(o1, mv(R1, (SHOULDER_OFS[0] + pro, SHOULDER_OFS[1] + p[f"scap_elev_{sd}"],
                                g * (SHOULDER_OFS[2] - 0.3 * abs(pro)))))
        # Ebene der Elevation (ISB-aehnlich): Rotation um die Armachse wird um die Ebene kompensiert, damit
        # shoulder_rot = 0 immer "Unterarm zeigt bei gebeugtem Ellbogen nach vorn" bedeutet.
        pl = p[f"shoulder_plane_{sd}"]
        Ru = chain(R1, _ry(-g * pl), _rz(p[f"shoulder_{sd}"]), _rx(-g * REST_ARM_ABD),
                   _ry(g * (p[f"shoulder_rot_{sd}"] + pl)))
        S[f"uarm_{sd}"] = (osh, Ru)
        Rf = mm(Ru, _rz(p[f"elbow_{sd}"]))
        of = vadd(osh, mv(Ru, (0, -L["uarm"], 0)))
        S[f"farm_{sd}"] = (of, Rf)
        S[f"hand_{sd}"] = (vadd(of, mv(Rf, (0, -L["farm"], 0))), mm(Rf, _rz(p[f"wrist_{sd}"])))
        oh = vadd(root, mv(R0, (0, 0, g * HIP_Z)))
        Rt = chain(R0, _rz(p[f"hip_{sd}"]), _rx(-g * (p[f"hip_abd_{sd}"] + REST_HIP_ABD)), _ry(g * p[f"hip_rot_{sd}"]))
        S[f"thigh_{sd}"] = (oh, Rt)
        Rs = mm(Rt, _rz(-p[f"knee_{sd}"]))
        os_ = vadd(oh, mv(Rt, (0, -L["thigh"], 0)))
        S[f"shin_{sd}"] = (os_, Rs)
        of_ = vadd(os_, mv(Rs, (0, -L["shin"], 0)))
        Rft = mm(Rs, _rz(90 + p[f"ankle_{sd}"]))
        S[f"foot_{sd}"] = (of_, Rft)
        # Zehen: Drehung um den Ballen (Sohle, lokal BALLEN im Fuss-System), + = Extension.  Das Zehen-System hat seinen
        # (virtuellen) Ursprung so, dass lokale Fuss-Koordinaten gelten: toe = 0 -> identisch mit dem Fuss (bitgleich).
        a = p.get(f"toe_{sd}", 0.0)
        if a:
            Rz = mm(Rft, _rz(a))
            S[f"toes_{sd}"] = (vadd(of_, tuple(x - y for x, y in zip(mv(Rft, BALLEN), mv(Rz, BALLEN)))), Rz)
        else:
            S[f"toes_{sd}"] = (of_, Rft)
    return S


# Segmentachse (lokal) und Laenge: Rumpf/Kopf nach oben (+y), Gliedmassen nach unten (-y)
AXIS_UP = ("torso_lo", "torso_up", "neck", "head")


def seg_axis(seg, R):
    b = base_name(seg)
    v = (0, 1, 0) if b in AXIS_UP else (0, -1, 0)
    return mv(R, v)


# ---- Benannte Punkte (lokale 3D-Koordinaten im Segment) ------------------
def _limb(xy):
    return (xy[0], -xy[1], 0.0)


POINTS = {}
for _n, (_seg, _xy) in fig2d.SIDE_POINTS.items():
    for _s in SIDES:
        POINTS[f"{_n}_{_s}"] = (f"toes_{_s}" if _n in ZEHEN_PUNKTE else f"{_seg}_{_s}", _limb(_xy))
for _n, (_seg, _xy) in fig2d.SIDE_POINTS_CENTER.items():
    POINTS[_n] = (_seg, (_xy[0], _xy[1], 0.0))
for _s in SIDES:
    POINTS[f"midfoot_{_s}"] = (f"foot_{_s}", (-8.2, -7.0, 0.0))
    POINTS[f"sole_{_s}"] = (f"foot_{_s}", (-8.2, -7.0, 0.0))
    POINTS[f"hip_{_s}"] = (f"thigh_{_s}", (0.0, 0.0, 0.0))
    POINTS[f"shoulder_{_s}"] = (f"uarm_{_s}", (0.0, 0.0, 0.0))
    POINTS[f"shoulder_top_{_s}"] = (f"uarm_{_s}", (0.0, 6.0, 0.0))
    POINTS[f"knee_{_s}"] = (f"thigh_{_s}", (0.0, -43.0, 0.0))
    POINTS[f"ankle_{_s}"] = (f"shin_{_s}", (0.0, -43.0, 0.0))
    POINTS[f"elbow_{_s}"] = (f"farm_{_s}", (0.0, 0.0, 0.0))
    POINTS[f"wrist_{_s}"] = (f"hand_{_s}", (0.0, 0.0, 0.0))
POINTS["chest_mid"] = ("torso_up", (13.4, 14, 0.0))
POINTS["sternum_low"] = ("torso_up", (12.2, 8, 0.0))
POINTS["navel"] = ("torso_lo", (11.2, 14, 0.0))


def point(S, name):
    if "+" in name:
        a, b = name.split("+", 1)
        pa, pb = point(S, a), point(S, b)
        return tuple((x + y) / 2 for x, y in zip(pa, pb))
    seg, loc = POINTS[name]
    o, R = S[seg]
    return vadd(o, mv(R, loc))


# --------------------------------------------------------------------------
# Uebung (Figur + Spiegelung)
# --------------------------------------------------------------------------
class Model:
    def __init__(self, mirror=True):
        self.mirror = mirror
        self.explicit_r = set()

    def full(self, p):
        if not self.mirror:
            return p
        q = dict(p)
        for k in SIDE_PARAMS:
            if f"{k}_r" not in self.explicit_r:
                q[f"{k}_r"] = q[f"{k}_l"]
        return q

    def fk(self, p):
        return fk(self.full(p))

    def expand(self, free):
        out = []
        for f in free:
            names = GROUPS.get(f, [f])
            for n in names:
                if n in SIDE_PARAMS:
                    out.append(f"{n}_l")
                    if not self.mirror or f"{n}_r" in self.explicit_r:
                        out.append(f"{n}_r")
                else:
                    out.append(n)
        return list(dict.fromkeys(out))


# --------------------------------------------------------------------------
# IK
# --------------------------------------------------------------------------
def _linsolve(A, b):
    n = len(b)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for c in range(n):
        piv = max(range(c, n), key=lambda r: abs(M[r][c]))
        if abs(M[piv][c]) < 1e-12:
            continue
        M[c], M[piv] = M[piv], M[c]
        for r in range(n):
            if r != c and M[r][c]:
                f = M[r][c] / M[c][c]
                for k in range(c, n + 1):
                    M[r][k] -= f * M[c][k]
    return [M[i][n] / M[i][i] if abs(M[i][i]) > 1e-12 else 0.0 for i in range(n)]


def fix_residual(S, f, floor_y=0.0):
    w = f.get("weight", 1.0)
    if "segment" in f:
        o, R = S[f["segment"]]
        ax = seg_axis(f["segment"], R)
        if "dir" in f and any(c is None for c in f["dir"]):   # nur einzelne Komponenten vorgeben
            return [w * 20 * (ax[i] - c) for i, c in enumerate(f["dir"]) if c is not None]
        if "dir" in f:
            t = f["dir"]
        else:   # Winkel in der Seitenebene: 0 = unten, 90 = vorn, 180 = oben
            a = math.radians(f["angle"])
            t = (math.sin(a), -math.cos(a), ax[2])
        n = math.sqrt(sum(c * c for c in t)) or 1
        return [w * 20 * (ax[i] - t[i] / n) for i in range(3)]
    pt = point(S, f["point"])
    if "to" in f:
        q = point(S, f["to"])
        ofs = list(f.get("offset", [0, 0, 0])) + [0, 0, 0]
        return [w * (pt[i] - q[i] - ofs[i]) for i in range(3) if ofs[i] is not None]
    if "line" in f:     # Punkt auf der Geraden durch zwei Koerperpunkte (Seitenebene x/y)
        a, b = point(S, f["line"][0]), point(S, f["line"][1])
        dx, dy = b[0] - a[0], b[1] - a[1]
        return [w * ((pt[0] - a[0]) * dy - (pt[1] - a[1]) * dx) / (math.hypot(dx, dy) or 1)]
    if "at" in f:
        out = []
        for i, t in enumerate(f["at"]):
            if t is not None:
                out.append(w * (pt[i] - t))
        return out
    on = f.get("on")
    if on == "floor":
        return [w * (pt[1] - floor_y)]
    if isinstance(on, dict):
        out = []
        for i, ax in enumerate("xyz"):
            if ax in on:
                out.append(w * (pt[i] - on[ax]))
        return out
    (x1, y1), (x2, y2) = on
    dx, dy = x2 - x1, y2 - y1
    ln = math.hypot(dx, dy) or 1
    return [w * ((pt[0] - x1) * dy - (pt[1] - y1) * dx) / ln]


ARM_PTS = ("grip", "wrist", "palm", "fingertip", "knuckles", "forearm_under", "forearm_under_end", "elbow_tip",
           "elbow")
LEG_PTS = ("heel", "toe", "ball", "toe_tip", "ankle", "knee", "knee_front", "shin_front", "shin_low", "midfoot",
           "sole")


def chain_free(pt):
    b = pt.rsplit("_", 1)[0]
    if b in ARM_PTS:
        return ["shoulder", "shoulder_plane", "shoulder_rot", "elbow", "wrist"]
    if b in LEG_PTS:
        return ["hip", "hip_abd", "knee", "ankle"]
    return []


def _solve(model, params, fixes, names, ref, floor_y=0.0, iters=45):
    if not fixes or not names:
        return params, 0.0
    p = dict(params)
    mask = []
    lims = [limit_of(n) for n in names]
    regw = [0.004 if n.startswith("root") else (0.02 if n.endswith(("_rot", "_plane")) or "_rot_" in n else 0.04)
            for n in names]

    def resid(x):
        q = dict(p)
        for n, v in zip(names, x):
            q[n] = v
        S = model.fk(q)
        r = []
        mask.clear()
        for f in fixes:
            rr = fix_residual(S, f, floor_y)
            mask.extend([("segment" not in f)] * len(rr))     # Richtungsziele sind weich, kein cm-Rest
            r += rr
        nf = len(r)
        for n, v, w in zip(names, x, regw):
            r.append(w * (v - ref.get(n, p[n])))
        return r, nf

    def clamp(x):
        return [min(max(v, l[0]), l[1]) if l else v for v, l in zip(x, lims)]

    x = clamp([p[n] for n in names])
    r, nf = resid(x)
    cost = sum(v * v for v in r)
    mu = 1e-3
    for _ in range(iters):
        J = []
        for j in range(len(x)):
            xd = x[:]
            xd[j] += 1e-3
            rd, _ = resid(xd)
            J.append([(a - b) / 1e-3 for a, b in zip(rd, r)])
        n = len(x)
        A = [[sum(J[i][k] * J[j][k] for k in range(len(r))) for j in range(n)] for i in range(n)]
        g = [sum(J[i][k] * r[k] for k in range(len(r))) for i in range(n)]
        ok = False
        for _t in range(8):
            Am = [row[:] for row in A]
            for i in range(n):
                Am[i][i] += mu * (1 + A[i][i])
            dx = _linsolve(Am, [-v for v in g])
            xn = clamp([a + b for a, b in zip(x, dx)])
            rn, _ = resid(xn)
            cn = sum(v * v for v in rn)
            if cn < cost:
                x, r, cost, ok = xn, rn, cn, True
                mu = max(mu * 0.3, 1e-7)
                break
            mu *= 10
        if not ok or cost < 1e-10:
            break
    for nme, v in zip(names, x):
        p[nme] = v
    err = max([abs(v) for v, m in zip(r[:nf], mask) if m] or [0.0])      # groesste Einzelabweichung (cm)
    return p, err


def solve(model, params, fixes, free, ref=None, floor_y=0.0):
    """Welt-Fixpunkte mit `free`; danach Koerperkontakte ("to") nur mit der eigenen Gliedmassenkette."""
    ref = ref or params
    world = [f for f in fixes if "to" not in f]
    rel = [f for f in fixes if "to" in f]
    p, e1 = _solve(model, params, world, model.expand(free), ref, floor_y)
    e2 = 0.0
    if rel:
        cf = []
        allowed = set(model.expand(free))
        for f in rel:
            ch = chain_free(f["point"])
            sd = f["point"][-2:]
            names = model.expand(ch)
            if any(n in allowed for n in names):       # Kette nur mit den freigegebenen Gelenken
                ch = [c for c in ch if f"{c}{sd}" in allowed or f"{c}_l" in allowed]
            # mirror:false: nur die Kette der eigenen Seite (sonst driftet die andere Hand von ihrem Welt-Fixpunkt; Opus Gate 8)
            cf += ch if model.mirror else [f"{c}{sd}" for c in ch]
        # Welt-Fixpunkte derselben Kette bleiben in Stufe 2 aktiv
        side = {f["point"][-2:] for f in rel}
        same = [f for f in world if ("point" in f and chain_free(f["point"]) and f["point"][-2:] in side) or
                ("segment" in f and base_name(f["segment"]) in ("uarm", "farm", "hand") and f["segment"][-2:] in side)]
        p, e2 = _solve(model, p, rel + same, model.expand(list(dict.fromkeys(cf))), ref, floor_y)
    return p, max(e1, e2)


ABS_CHAIN = {"torso_lo": ["trunk"], "torso_up": ["spine"], "head": ["neck"], "uarm": ["shoulder", "shoulder_plane"],
             "farm": ["elbow", "shoulder_rot"], "hand": ["wrist"], "thigh": ["hip", "hip_abd"], "shin": ["knee"],
             "foot": ["ankle"], "toes": ["toe"]}
ABS_ORDER = ["torso_lo", "torso_up", "head", "uarm_l", "farm_l", "hand_l", "thigh_l", "shin_l", "foot_l", "toes_l",
             "uarm_r", "farm_r", "hand_r", "thigh_r", "shin_r", "foot_r", "toes_r"]


def apply_abs(model, p, absd):
    """Absolute Richtungen: Zahl = Winkel in der Seitenebene (0 unten, 90 vorn, 180 oben), Liste = 3D-Vektor."""
    for seg in ABS_ORDER:
        if seg not in absd:
            continue
        v = absd[seg]
        fx = {"segment": seg, "dir": v} if isinstance(v, list) else {"segment": seg, "angle": v}
        b = base_name(seg)
        free = ABS_CHAIN[b] if isinstance(v, list) else ABS_CHAIN[b][:1]
        if seg.endswith("_r"):
            free = [f"{x}_r" for x in free]
        p, _ = _solve(model, p, [fx], model.expand(free) if not seg.endswith("_r") else free, p)
    return p


# --------------------------------------------------------------------------
# Uebungsdatei v2 -> Spuren (Basis, Fehler, Anpassungen)
# --------------------------------------------------------------------------
EASES = {"kontrolliert": [0.45, 0.05, 0.55, 0.95], "kraftvoll": [0.3, 0.0, 0.2, 1.0],
         "weich": [0.42, 0.0, 0.58, 1.0], "linear": [0, 0, 1, 1]}
DEFAULT_EASE = {"exzentrisch": "kontrolliert", "konzentrisch": "kraftvoll", "neutral": "weich", "halten": "weich"}
N_SAMPLES = 12


def _lerp(a, b, t):
    return a + (b - a) * t


class Track:
    """Eine vollstaendig geloeste Bewegungsspur (Keyframes + Stuetzpunkte je Uebergang)."""

    def __init__(self, data, keyframes, tempo, props, warn, label="basis"):
        self.data = data
        self.label = label
        self.warn = warn
        self.model = Model(data.get("mirror", True))
        self.props = props
        self.kfs = []
        self.res = []          # (Ort, Fixpunkt-Rest cm) -> check(): >= 1,0 Fehler, >= 0,5 Warnung
        self._resolve(keyframes)
        self.trans = self._sample(tempo)

    def _resolve(self, keyframes):
        p = neutral()
        for k, v in self.data.get("base_pose", {}).items():
            p[k] = float(v)
        prev_fix, prev_free = [], ["root"]
        given = {}                         # kumulativ: alle bisher vorgegebenen Werte (fuer Anschlag-Pruefung)
        for i, kf in enumerate(keyframes):
            p = dict(p)
            for k, v in kf.get("pose", {}).items():
                if k == "root":
                    p["root_x"], p["root_y"] = float(v[0]), float(v[1])
                    if len(v) > 2:
                        p["root_z"] = float(v[2])
                    continue
                if k not in p:
                    raise KeyError(f"Keyframe {kf.get('name', i)}: unbekannter Parameter {k}")
                if k.endswith("_r"):
                    self.model.explicit_r.add(k)
                p[k] = float(v)
            if kf.get("abs"):
                p = apply_abs(self.model, self.model.full(p), kf["abs"])
            for k, v in p.items():
                lim = limit_of(k)
                if lim and not (lim[0] - 1e-6 <= v <= lim[1] + 1e-6):
                    self.warn.append(f"[{self.label}] {kf.get('name', i)}: {k}={v:.0f} ausserhalb {lim}")
            fix = kf.get("fix", prev_fix)
            fix = self._keep(fix, i)
            free = kf.get("free", prev_free)
            authored = dict(p)
            explicit = {k: float(v) for k, v in kf.get("pose", {}).items() if k != "root"}
            given.update(explicit)
            solved, err = solve(self.model, p, fix, free, ref=authored)
            self.res.append((f"Keyframe {kf.get('name', i)}", err))
            # Kontakte nach dem Loesen vollstaendig festlegen (freie Achsen = geloeste Position) -> keine Drift
            S = self.model.fk(solved)
            fix = [dict(f, at=[c if c is not None else round(v, 3) for c, v in zip(list(f["at"]) + [None] * (3 - len(f["at"])),
                                                                                      point(S, f["point"]))])
                   if ("at" in f and "point" in f) else f for f in fix]
            self.kfs.append({"name": kf.get("name", f"kf{i}"), "params": solved, "fix": fix, "free": free,
                             "hold": float(kf.get("hold", 0.2)), "linear": kf.get("linear", []),
                             "explicit": explicit, "given": dict(given), "authored": authored})
            p = solved
            prev_fix, prev_free = fix, free

    def _keep(self, fix, i):
        out = []
        for f in fix:
            f = dict(f)
            if f.get("at") == "keep":
                if not self.kfs:
                    raise ValueError("'keep' im ersten Keyframe nicht moeglich")
                f["at"] = list(point(self.model.fk(self.kfs[-1]["params"]), f["point"]))
            out.append(f)
        return out

    def _sample(self, tempo):
        n = len(self.kfs)
        trans = []
        for i in range(n):
            A, B = self.kfs[i], self.kfs[(i + 1) % n]
            tp = tempo[i] if i < len(tempo) else tempo[-1]
            key = lambda f: f.get("point", "") + ":" + f.get("segment", "") + ":" + f.get("to", "")
            fa, fb = {key(f): f for f in A["fix"]}, {key(f): f for f in B["fix"]}
            common = [k for k in fa if k in fb]
            free = list(dict.fromkeys(list(A["free"]) + list(B["free"])))
            samples, worst = [], 0.0
            lin = A["linear"]
            if lin:
                SA, SB = self.model.fk(A["params"]), self.model.fk(B["params"])
                lin_ab = [(ln, point(SA, ln["point"]), point(SB, ln["point"])) for ln in lin]
            for k in range(N_SAMPLES + 1):
                u = k / N_SAMPLES
                if k == 0:
                    samples.append(A["params"])
                    continue
                if k == N_SAMPLES:
                    samples.append(B["params"])
                    continue
                ref = {q: _lerp(A["params"][q], B["params"][q], u) for q in PARAMS}
                fixes = []
                for c in common:
                    f = dict(fa[c]) if ("at" in fa[c]) == ("at" in fb[c]) else dict(fa[c] if "at" not in fa[c] else fb[c])
                    if "dir" in fa[c] and "dir" in fb[c]:
                        f["dir"] = [_lerp(x, y, u) for x, y in zip(fa[c]["dir"], fb[c]["dir"])]
                    if "at" in fa[c] and "at" in fb[c]:
                        f["at"] = [None if (x is None or y is None) else _lerp(x, y, u)
                                   for x, y in zip(fa[c]["at"], fb[c]["at"])]
                    fixes.append(f)
                lf = []
                if lin:
                    for ln, pa, pb in lin_ab:
                        fixes.append({"point": ln["point"], "at": [_lerp(a, b, u) for a, b in zip(pa, pb)]})
                        lf += ln.get("free", ["arm"])
                prm, err = solve(self.model, ref, fixes, free + lf, ref=ref)
                worst = max(worst, err)
                samples.append(prm)
            self.res.append((f"Uebergang {A['name']}->{B['name']}", worst))
            typ = tp.get("typ", "neutral")
            trans.append({"von": A["name"], "nach": B["name"], "dauer": float(tp.get("dauer", 1.2)), "typ": typ,
                          "ease": tp.get("ease", DEFAULT_EASE.get(typ, "weich")), "samples": samples})
        return trans

    def full_samples(self):
        """Alle Stuetzpunkte (fuer Pruefungen/Bounding-Box)."""
        out = []
        for t in self.trans:
            out += t["samples"]
        return out

    def kf(self, name):
        return next(k for k in self.kfs if k["name"] == name)


def norm_tempo(data, n):
    t = data.get("tempo", 1.2)
    if isinstance(t, (int, float)):
        t = [{"dauer": t}] * n
    t = [x if isinstance(x, dict) else {"dauer": x} for x in t]
    return t + [t[-1]] * (n - len(t))


def apply_overrides(keyframes, overrides):
    out = copy.deepcopy(keyframes)
    for kf in out:
        o = overrides.get(kf.get("name"))
        if not o:
            continue
        for k, v in o.items():
            if k == "pose":
                kf.setdefault("pose", {}).update(v)
            elif k == "abs":
                kf.setdefault("abs", {}).update(v)
            else:
                kf[k] = copy.deepcopy(v)
    return out


class Exercise:
    def __init__(self, data):
        self.data = data
        self.id = data["id"]
        self.warn = []
        kfs = data["keyframes"]
        tempo = norm_tempo(data, len(kfs))
        self.base = Track(data, kfs, tempo, data.get("props", []), self.warn, "basis")
        self.variants = {}
        for f in data.get("fehler", []):
            self.variants["fehler:" + f["id"]] = Track(data, apply_overrides(kfs, f.get("keyframes", {})),
                                                       norm_tempo(f, len(kfs)) if "tempo" in f else tempo,
                                                       f.get("props", data.get("props", [])), self.warn,
                                                       "fehler:" + f["id"])
        for a in data.get("anpassungen", []):
            props = copy.deepcopy(a["props"]) if "props" in a else copy.deepcopy(data.get("props", []))
            self.variants["anpassung:" + a["id"]] = Track(data, apply_overrides(kfs, a.get("keyframes", {})),
                                                          norm_tempo(a, len(kfs)) if "tempo" in a else tempo,
                                                          props, self.warn, "anpassung:" + a["id"])

    def tracks(self):
        return [("basis", self.base)] + list(self.variants.items())


# --------------------------------------------------------------------------
# Kameras / Projektion (gleich wie fitfig.js)
# --------------------------------------------------------------------------
CAM_BASE = {"side": ((0, 0, -1), (1, 0, 0)), "front": ((-1, 0, 0), (0, 0, 1)), "back": ((1, 0, 0), (0, 0, -1))}


def camera(view):
    F0, R0 = CAM_BASE[view["cam"]]
    yaw, pitch = view.get("yaw", 0.0), view.get("pitch", 0.0)
    Ry = _ry(yaw)
    F0, R0 = mv(Ry, F0), mv(Ry, R0)
    U0 = (0.0, 1.0, 0.0)
    c, s = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
    F = tuple(F0[i] * c - U0[i] * s for i in range(3))
    U = tuple(U0[i] * c + F0[i] * s for i in range(3))
    return F, R0, U


def project(cam, P):
    F, R, U = cam
    return (sum(P[i] * R[i] for i in range(3)), -sum(P[i] * U[i] for i in range(3)))


# --------------------------------------------------------------------------
# Pruefungen
# --------------------------------------------------------------------------
PATTERN_VIEWS = {   # Muster -> (Hauptansicht, zweite Ansicht)
    "druecken-horizontal": ("side", "front"), "druecken-vertikal": ("side", "front"),
    "ziehen-horizontal": ("side", "back"), "ziehen-vertikal": ("back", "side"),
    "kniebeuge": ("side", "front"), "hueftbeuge": ("side", "front"), "ausfallschritt": ("side", "front"),
    "sprung": ("side", "front"), "rumpf-stabil": ("side", "front"), "rumpf-beuge": ("side", "front"),
    "rumpf-rotation": ("front", "side"), "tragen": ("front", "side"), "balance": ("front", "side"),
    "cardio": ("side", "front"), "mobilitaet": ("side", "front"),
}
ISOLATION_VIEWS = {"schulter-abduktion": ("front", "side"), "schulter-horizontale-abduktion": ("back", "side"),
                   "schulter-horiz-abduktion": ("back", "side"),      # Schluessel wie in exercises.json (Opus Prio 1)
                   "schulter-aussenrotation": ("front", "side"), "hueft-aussenrotation": ("front", "side"),
                   "ellbogen-streckung": ("side", "back"), "ellbogen-beugung": ("side", "front"),
                   "hueft-abduktion": ("front", "side"), "hueft-adduktion": ("front", "side")}
CONTACT_PTS = ["heel_l", "toe_l", "toe_tip_l", "knee_front_l", "head_top", "head_back", "fingertip_l", "pelvis_back",
               "seat", "elbow_tip_l", "chest", "belly", "heel_r", "toe_tip_r", "elbow_tip_r", "fingertip_r"]


def expected_views(ex_meta):
    m = ex_meta.get("muster")
    if m == "isolation":
        for b in ex_meta.get("bewegung", []):
            if b in ISOLATION_VIEWS:
                return ISOLATION_VIEWS[b]
        return ("side", "front")
    return PATTERN_VIEWS.get(m)


def measure(model, params, m):
    S = model.fk(params)
    typ = m["messung"]
    if typ.startswith("punkt_"):
        return point(S, m["punkt"])["xyz".index(typ[-1])]
    if typ == "gelenk":
        return model.full(params)[m["gelenk"]]
    if typ == "abstand":
        a, b = point(S, m["punkt"]), point(S, m["bezug"])
        return math.dist(a, b)
    if typ == "abstand_seite":            # Abstand in der Seitenebene x/y ohne z (Opus-Gate 4: Brust zur Stangenachse,
        a, b = point(S, m["punkt"]), point(S, m["bezug"])   # seitlicher Griffversatz zaehlt nicht)
        return math.hypot(a[0] - b[0], a[1] - b[1])
    if typ in ("dx", "dy", "dz"):
        i = "xyz".index(typ[1])
        return point(S, m["punkt"])[i] - point(S, m["bezug"])[i]
    if typ == "segment_horizontal":       # Winkel der Segmentachse gegen die Waagerechte (+ = Ende hoeher)
        o, R = S[m["segment"]]
        ax = seg_axis(m["segment"], R)
        return math.degrees(math.asin(max(-1, min(1, ax[1]))))
    if typ == "segment_vertikal":         # Winkel gegen die Senkrechte (0 = senkrecht)
        o, R = S[m["segment"]]
        ax = seg_axis(m["segment"], R)
        return math.degrees(math.acos(min(1, abs(ax[1]))))
    if typ == "segment_vertikal_seite":   # wie segment_vertikal, aber in der Seitenansicht (x/y) gemessen
        o, R = S[m["segment"]]
        ax = seg_axis(m["segment"], R)
        return math.degrees(math.atan2(abs(ax[0]), abs(ax[1]) or 1e-9))
    if typ == "arm_abspreizung":          # Oberarm gegen Rumpflaengsachse (Richtung Fuesse), 0 = am Rumpf
        sd = m.get("seite", "l")
        o, R1 = S["torso_up"]
        e = point(S, f"elbow_{sd}")
        s0 = point(S, f"shoulder_{sd}")
        v = [e[i] - s0[i] for i in range(3)]
        loc = [sum(R1[k][i] * v[k] for k in range(3)) for i in range(3)]   # R1^T v
        return math.degrees(math.atan2(abs(loc[2]), -loc[1]))
    if typ == "abstand_linie":            # Abstand eines Punkts von der Geraden durch zwei Punkte (Seitenebene)
        p, a, b = point(S, m["punkt"]), point(S, m["a"]), point(S, m["b"])
        dx, dy = b[0] - a[0], b[1] - a[1]
        return ((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / (math.hypot(dx, dy) or 1)
    raise ValueError(f"Unbekannte Messung {typ}")


def check(data, ex_meta=None, verbose=True):
    """Alle Pruefungen: siehe render/posecheck.py."""
    import posecheck
    return posecheck.check(data, ex_meta)


# --------------------------------------------------------------------------
# Kompilierung
# --------------------------------------------------------------------------
def _r(v, d=1):
    return round(v, d)


# Requisit-Achse relativ zum Segment (Requisit-Batch Hantelachse, 27.12.2026): ein Primitiv mit `frame` (Segmentname, z. B.
# "hand_l") hat `at` und `axis` im Segment-Koordinatensystem; Welt = R_seg * Vektor.  Ohne `frame`: Weltkoordinaten (wie bisher).
# Gleiche Rechnung in render/runtime/fitfig.js (primWorld).
ACHSE_SEGMENTE = ("hand", "farm")


def prim_vec(S, pr, v):
    if pr.get("frame"):
        return mv(S[pr["frame"]][1], tuple(v))
    return tuple(v)


def prim_world(S, pr):
    """-> (Ankerpunkt Welt, Achse Welt normiert | None)."""
    c = point(S, pr["attach"]) if pr.get("attach") else (0.0, 0.0, 0.0)
    c = vadd(c, prim_vec(S, pr, pr.get("at", [0, 0, 0])))
    ax = None
    if pr.get("axis") is not None:
        ax = prim_vec(S, pr, pr["axis"])
        n = math.sqrt(sum(x * x for x in ax)) or 1.0
        ax = tuple(x / n for x in ax)
    return c, ax


def dumbbell_frame(pr):
    """dumbbell `achse`: fehlt/"welt" -> None (Weltachse); "hand"/"farm" -> Segment der haltenden Seite (hand_l ...)."""
    a = pr.get("achse", "welt")
    if a == "welt":
        return None
    if a not in ACHSE_SEGMENTE:
        raise ValueError(f"dumbbell achse '{a}' unbekannt (welt | {' | '.join(ACHSE_SEGMENTE)})")
    sd = str(pr.get("attach", ""))[-2:]
    if sd not in ("_l", "_r"):
        raise ValueError(f"dumbbell achse '{a}' braucht attach grip_l/grip_r (ist '{pr.get('attach')}')")
    return a + sd


def expand_props(props):
    """Zusammengesetzte Requisiten -> Primitive (box, cyl, sphere, line, floor) fuer fitfig.js."""
    out = []
    for pr in props:
        t = pr["type"]
        lay = pr.get("layer")
        if t in ("box", "cyl", "sphere", "line", "floor"):
            q = dict(pr)
            if t == "line" and not isinstance(pr.get("to"), str) and "layer" not in pr:
                q["layer"] = "under"
            out.append(q)
        elif t == "mat":
            x0, x1 = pr.get("x", [-90, 90])
            out.append({"type": "box", "at": [(x0 + x1) / 2, 0.8, pr.get("z", 0)], "size": [x1 - x0, 1.6, pr.get("w", 62)],
                        "color": "equip_light", "opacity": 0.4, "layer": "under"})
        elif t == "bench" and pr.get("quer"):    # Bank quer zur Blickrichtung (Laenge in z), z. B. Haende erhoeht
            x0, x1 = pr.get("x", [-15, 15])
            h, w, th = pr.get("height", 43), pr.get("w", 110), 8
            cx, cz = (x0 + x1) / 2, pr.get("z", 0)
            out += [{"type": "box", "at": [cx, (h - th) / 2, cz + sg * (w / 2 - 12)], "size": [x1 - x0 - 6, h - th, 8],
                     "color": "equip_dark", "layer": lay or "under"} for sg in (-1, 1)]
            out += [{"type": "box", "at": [cx, h - th - 2, cz], "size": [8, 4, w - 24], "color": "equip_dark",
                     "layer": lay or "under"},
                    {"type": "box", "at": [cx, h - th / 2, cz], "size": [x1 - x0, th, w], "layer": lay or "under"}]
        elif t == "bench":
            x0, x1 = pr.get("x", [-60, 60])
            h, w, th = pr.get("height", 43), pr.get("w", 28), 8
            cx = (x0 + x1) / 2
            out += [{"type": "box", "at": [x0 + 12, (h - th) / 2, 0], "size": [8, h - th, w - 6], "color": "equip_dark",
                     "layer": lay or "under"},
                    {"type": "box", "at": [x1 - 12, (h - th) / 2, 0], "size": [8, h - th, w - 6], "color": "equip_dark",
                     "layer": lay or "under"},
                    {"type": "box", "at": [cx, h - th - 2, 0], "size": [x1 - x0 - 24, 4, 8], "color": "equip_dark",
                     "layer": lay or "under"},
                    {"type": "box", "at": [cx, h - th / 2, 0], "size": [x1 - x0, th, w], "layer": lay or "under"}]
        elif t == "dumbbell":
            ax = pr.get("axis", [0, 0, 1])
            n = math.sqrt(sum(c * c for c in ax))
            ax = [c / n for c in ax]
            k = pr.get("size", 1.0)
            base = {"attach": pr["attach"]}
            fr = dumbbell_frame(pr)
            if fr:
                base["frame"] = fr        # axis/at im Segment-System (Neutralgriff dreht mit dem Unterarm)
            out.append(dict(base, type="cyl", at=[0, 0, 0], axis=ax, r=1.5 * k, length=15 * k, color="equip_dark"))
            for sg in (-1, 1):
                out.append(dict(base, type="cyl", at=[sg * 9.8 * k * c for c in ax], axis=ax, r=7.4 * k, length=4.6 * k,
                                sides=6, phase=30, hub=2.2 * k))
        elif t == "kettlebell":
            # Opus Gate 11 (Requisit-Abnahme): Griff (Achse `axis`, Welt; [1,0,0] = Neutralgriff) + 2 Hörner + Kugel
            # mit Griff-Fenster darunter (vorher lag die Kugel direkt an der Faust und las sich wie ein Medizinball).
            ax = pr.get("axis", [0, 0, 1])
            n = math.sqrt(sum(c * c for c in ax)) if isinstance(ax, list) and len(ax) == 3 else 0
            if n < 1e-9 or abs(ax[1]) / n > 0.05:
                raise ValueError(f"kettlebell axis {ax} ungueltig: Griff waagerecht ([1,0,0] Neutralgriff, [0,0,1] quer)")
            ax = [c / n for c in ax]
            k = pr.get("size", 1.0)
            out.append({"type": "sphere", "attach": pr["attach"], "at": [0, -17 * k, 0], "r": 10.5 * k})
            out.append({"type": "cyl", "attach": pr["attach"], "at": [0, 0, 0], "axis": ax, "r": 1.5 * k,
                        "length": 12 * k, "color": "equip_dark"})
            for sg in (-1, 1):
                out.append({"type": "cyl", "attach": pr["attach"], "at": [sg * 5.2 * k * ax[0], -4.6 * k, sg * 5.2 * k * ax[2]],
                            "axis": [0, 1, 0], "r": 1.5 * k, "length": 9.2 * k, "color": "equip_dark"})
        elif t == "cable":
            px = pr["pulley"]
            out.append({"type": "line", "from": px, "to": pr["to"], "w": 0.9, "color": "equip_dark",
                        "layer": pr.get("cable_layer", "under")})
            out.append({"type": "cyl", "at": px, "axis": pr.get("pulley_axis", [0, 0, 1]), "r": 4.6, "length": 2.6,
                        "hub": 1.6, "layer": "under"})
            hd = pr.get("handle", "d")
            if hd == "v":
                out.append({"type": "box", "attach": pr["to"], "at": [2.5, 0, 0], "size": [7, 2.6, 9],
                            "color": "equip"})
            elif hd == "d":
                # Opus Gate 11: `handle_axis` (Welt), Neutralgriff = [0,1,0]; Default quer wie bisher
                hax = pr.get("handle_axis", [0, 0, 1])
                if not (isinstance(hax, list) and len(hax) == 3 and any(abs(v) > 1e-9 for v in hax)):
                    raise ValueError(f"cable handle_axis {hax} ungueltig: 3er-Vektor ([0,1,0] Neutralgriff)")
                out.append({"type": "cyl", "attach": pr["to"], "at": [0, 0, 0], "axis": hax, "r": 1.6, "length": 11})
        elif t == "bar":
            out.append({"type": "line", "from": pr["from"], "to": pr["to"], "w": pr.get("w", 3.2),
                        "extend": pr.get("extend", 12), "color": "equip", "layer": lay or "auto"})
        elif t == "roller":
            out.append({"type": "cyl", "at": pr["at"], "axis": pr.get("axis", [0, 0, 1]), "r": pr.get("r", 5.5),
                        "length": pr.get("length", 30), "hub": 1.8, "layer": lay or "auto",
                        **({"attach": pr["attach"]} if pr.get("attach") else {})})
        else:
            import propdefs
            out += propdefs.expand(pr)
    for q in out:
        if q.get("layer") == "auto":
            q.pop("layer")
    return out


def param_liste(tr):
    """Spalten der Stuetzpunkt-Arrays: PARAMS_ALT, solange die Spur keine neuen Parameter nutzt (Kompilat byte-gleich
    zum Stand vor dem Rig-Paket), sonst PARAMS.  Laufzeit: fehlende Spalten = 0."""
    for s in tr.full_samples():
        q = tr.model.full(s)
        if any(_r(q.get(n, 0.0)) != 0 for n in PARAMS_NEU):
            return PARAMS
    return PARAMS_ALT


def track_json(tr):
    cols = param_liste(tr)
    return {
        "kf": [{"name": k["name"], "hold": k["hold"]} for k in tr.kfs],
        "trans": [{"von": t["von"], "nach": t["nach"], "dauer": t["dauer"], "typ": t["typ"], "ease": t["ease"],
                   "s": [[_r(tr.model.full(s)[q]) for q in cols] for s in t["samples"]]} for t in tr.trans],
        "props": expand_props(tr.props),
    }


def _body_extent_points(S):
    pts = []
    for seg, (o, R) in S.items():
        if seg.startswith("toes_"):     # virtueller Ursprung; Zehen stecken in toe_tip_* (viewboxes)
            continue
        pts.append(o)
        b = base_name(seg)
        if b in L:
            pts.append(vadd(o, seg_axis(seg, R), L[b]))
    return pts


def viewboxes(ex, views, margin=16):
    """Bildausschnitt je Ansicht ueber alle Spuren/Stuetzpunkte (+ Requisiten)."""
    out = []
    for v in views:
        cam = camera(v)
        xs, ys = [], []
        for _lbl, tr in ex.tracks():
            for s in tr.full_samples()[::2]:
                S = tr.model.fk(s)
                for P in _body_extent_points(S):
                    x, y = project(cam, P)
                    xs.append(x)
                    ys.append(y)
                for pn in ("head_top", "head_back", "face", "toe_tip_l", "toe_tip_r", "heel_l", "heel_r",
                           "fingertip_l", "fingertip_r"):
                    x, y = project(cam, point(S, pn))
                    xs.append(x)
                    ys.append(y)
            for pr in expand_props(tr.props):
                if pr.get("views") and v["id"] not in pr["views"]:
                    continue
                for P in prop_points(pr, tr):
                    x, y = project(cam, P)
                    xs.append(x)
                    ys.append(y)
        has_floor = any(p.get("type") in ("floor", "mat") for p in ex.data.get("props", []))
        x0, x1 = min(xs) - margin, max(xs) + margin
        y0, y1 = min(ys) - margin, max(ys) + margin
        if has_floor and v.get("pitch", 0) == 0:
            y1 = 6.0
        w, h = x1 - x0, y1 - y0
        lo, hi = v.get("format", (0.75, 1.9))
        if w / h < lo:
            x0 -= (h * lo - w) / 2
            w = h * lo
        elif w / h > hi:
            nh = w / hi
            y0 -= (nh - h) * (0.7 if has_floor else 0.5)
            h = nh
        out.append([_r(x0), _r(y0), _r(w), _r(h)])
    return out


def prop_points(pr, tr):
    """Grobe Ausdehnung eines Primitivs (fuer den Bildausschnitt)."""
    if pr.get("crop") is False or pr["type"] == "floor":
        return []
    t = pr["type"]
    if pr.get("attach"):
        pts = []
        r = pr.get("r", 3) + pr.get("length", 0) / 2 + 2
        for s in tr.full_samples()[::4]:
            c = prim_world(tr.model.fk(s), pr)[0]
            pts += [vadd(c, (dx, dy, dz)) for dx in (-r, r) for dy in (-r, r) for dz in (-r, r)]
        return pts
    if t == "box":
        c, (sx, sy, sz) = pr["at"], pr["size"]
        a = math.radians(pr.get("rot_z", 0))
        return [(c[0] + dx * math.cos(a) - dy * math.sin(a), c[1] + dx * math.sin(a) + dy * math.cos(a), c[2] + dz)
                for dx in (-sx / 2, sx / 2) for dy in (-sy / 2, sy / 2) for dz in (-sz / 2, sz / 2)]
    if t in ("cyl", "sphere"):
        c, r = pr["at"], pr.get("r", 5) + pr.get("length", 0) / 2
        return [vadd(c, (dx, dy, dz)) for dx in (-r, r) for dy in (-r, r) for dz in (-r, r)]
    if t == "line":
        return [tuple(x) for x in (pr["from"], pr["to"]) if isinstance(x, list)]
    return []


def _marker_meta(f):
    out = {k: v for k, v in f.items() if k not in ("keyframes", "props")}
    mk = dict(out.get("marker", {}))
    if not mk.get("kf"):
        mk["kf"] = list(f.get("keyframes", {}).keys())
    elif isinstance(mk["kf"], str):
        mk["kf"] = [mk["kf"]]
    out["marker"] = mk
    return out


def compile_exercise(data, ex_meta=None):
    ex = Exercise(data)
    views = data["views"]
    end_kf = data.get("end_keyframe", ex.base.kfs[1]["name"] if len(ex.base.kfs) > 1 else ex.base.kfs[0]["name"])
    out = {
        "id": data["id"], "version": 2,
        "views": [dict(v, viewbox=vb) for v, vb in zip(views, viewboxes(ex, views))],
        "end_keyframe": end_kf,
        "isometric": bool(data.get("isometric")),
        "phasen": data.get("phasen", {}),
        "cues": data.get("cues", []),
        "pfeile": data.get("pfeile", []),
        "spuren": {lbl: track_json(tr) for lbl, tr in ex.tracks()},
        "fehler": [_marker_meta(f) for f in data.get("fehler", [])],
        "anpassungen": [{k: v for k, v in a.items() if k not in ("keyframes", "props")}
                        for a in data.get("anpassungen", [])],
        "hands": data.get("hands", {}),
    }
    # Kontrollpunkte fuer den JS-Konsistenztest (Python-FK = JS-FK)
    kf0 = ex.base.kfs[0]["params"]
    S = ex.base.model.fk(kf0)
    out["_test"] = {"params": [_r(ex.base.model.full(kf0)[q], 3) for q in param_liste(ex.base)],
                    "points": {pn: [_r(c, 3) for c in point(S, pn)] for pn in ("grip_l", "heel_r", "head_top", "chest")}}
    return out


def export_assets():
    """Sprites (2D-Formen je Segment und Blickrichtung), Punkte, Skelett -> render/runtime/assets.json."""
    def shp(shape):
        return {"d": smooth_path(shape["outline"]),
                "m": [[mid, smooth_path(pts, tension=0.6)] for mid, pts in shape["muscles"]],
                "x": [list(map(float, p[:2])) for p in shape["outline"]],
                "det": shape.get("details", [])}
    sprites = {}
    for var, table in (("side", fig2d.SIDE_SHAPES), ("front", fig2d.FRONT_SHAPES), ("back", fig2d.BACK_SHAPES)):
        for k, v in table.items():
            sprites[f"{k}:{var}"] = shp(v)
    for k, v in fig2d.FUSS_TEILE_SIDE.items():      # Rig-Paket: geteilter Fuss (nur Seite, nur bei toe != 0)
        sprites[f"{k}:side"] = shp(v)
    assets = {
        "params": PARAMS, "sides": list(SIDES), "side_params": SIDE_PARAMS,
        "len": L, "shoulder_ofs": SHOULDER_OFS, "neck_ofs": NECK_OFS, "hip_z": HIP_Z,
        "rest_arm_abd": REST_ARM_ABD, "rest_hip_abd": REST_HIP_ABD,
        "points": {k: [v[0], list(v[1])] for k, v in POINTS.items()},
        "sprites": sprites, "eases": EASES,
        "colors": {"primary": "#E53935", "secondary": "#1E88E5", "primary_far": "#B8302D", "secondary_far": "#1A6DB5",
                   "stretch": "#43A047", "stretch_far": "#2E7D32",
                   "body": "#C9CED6", "body_far": "#A9B0BA", "line": "#9AA1AB", "line_far": "#8C949F",
                   "equip": "#4B5563", "equip_dark": "#374151", "equip_light": "#6B7280", "equip_edge": "#9AA1AB",
                   "floor": "#B9BFC8", "arrow": "#B45309", "arrow_dark": "#F59E0B", "error": "#DC2626",
                   "ok": "#16A34A"},
    }
    os.makedirs(os.path.dirname(ASSETS), exist_ok=True)
    with open(ASSETS, "w", encoding="utf-8") as f:
        json.dump(assets, f, ensure_ascii=False, separators=(",", ":"))
    return assets


def ex_meta_for(ex_id):
    try:
        return next(e for e in load_json(os.path.join(PROJECT, "data", "exercises.json")) if e["id"] == ex_id)
    except (StopIteration, OSError):
        return None


def report(data):
    ex = Exercise(data)
    keys = ["root_x", "root_y", "trunk", "spine", "neck", "shoulder_l", "shoulder_plane_l", "shoulder_rot_l",
            "elbow_l", "wrist_l", "hip_l", "hip_abd_l", "knee_l", "ankle_l"]
    for lbl, tr in ex.tracks():
        print(f"== {lbl}")
        for k in tr.kfs:
            S = tr.model.fk(k["params"])
            print(f"  {k['name']:12s} " + " ".join(f"{q}={k['params'][q]:.0f}" for q in keys))
            cam2 = camera(data["views"][1])
            for pn in ("shoulder_l", "elbow_l", "grip_l", "chest", "root", "knee_l", "heel_l", "ball_l", "midfoot_l"):
                b2 = project(cam2, point(S, pn))
                print(f"      {pn:11s} " + " ".join(f"{c:7.1f}" for c in point(S, pn)) +
                      f"   | Ansicht2 {b2[0]:7.1f} {b2[1]:7.1f}")


def gesperrte_posen():
    """Posen-ids, die nicht kompiliert und nicht ausgeliefert werden (normen.json `gesperrt`: id -> Grund)."""
    n = load_json(os.path.join(PROJECT, "data", "poses", "normen.json"))
    return dict(n.get("gesperrt") or {})


def abgenommene_posen():
    """Pose-Gate (27.12.2026): nur einzeln von Opus abgenommene Posen werden kompiliert/ausgeliefert
    (normen.json `posen_abgenommen`: id -> "angenommen Opus <Datum> ..."); Familienfreigabe allein reicht nicht."""
    n = load_json(os.path.join(PROJECT, "data", "poses", "normen.json"))
    return {k: v for k, v in (n.get("posen_abgenommen") or {}).items() if str(v).startswith("angenommen")}


def kompilier_sperre(pid):
    """None, wenn die Pose kompiliert werden darf, sonst Grund."""
    sp = gesperrte_posen()
    if pid in sp:
        return f"gesperrt ({sp[pid]})"
    if pid not in abgenommene_posen():
        return "nicht einzeln abgenommen (normen.json posen_abgenommen)"
    return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pose", nargs="?")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--report", action="store_true")
    ap.add_argument("--compile-all", action="store_true")
    ap.add_argument("--compile", nargs="+", metavar="ID",
                    help="nur diese abgenommenen Posen kompilieren (bricht bei --check-Fehlern ab; Opus Pilot 08.12.2026)")
    ap.add_argument("--points", action="store_true")
    a = ap.parse_args()
    if a.points:
        print(" ".join(sorted(POINTS)))
        return
    if a.compile:
        export_assets()
        os.makedirs(COMPILED, exist_ok=True)
        bad = 0
        for pid in a.compile:
            grund = kompilier_sperre(pid)
            if grund:
                print(f"{pid:28s} NICHT kompiliert: {grund}")
                bad += 1
                continue
            data = load_json(os.path.join(PROJECT, "data", "poses", pid + ".json"))
            errs, warns, lines = check(data, ex_meta_for(data["id"]))
            if errs:
                print(f"{pid:28s} NICHT kompiliert: {len(errs)} Fehler - " + "; ".join(errs)[:300])
                bad += 1
                continue
            with open(os.path.join(COMPILED, pid + ".json"), "w", encoding="utf-8") as f:
                json.dump(compile_exercise(data, ex_meta_for(data["id"])), f, ensure_ascii=False, separators=(",", ":"))
            print(f"{pid:28s} kompiliert{' (Warnungen: ' + str(len(warns)) + ')' if warns else ''}")
        sys.exit(1 if bad else 0)
    if a.compile_all:
        export_assets()
        os.makedirs(COMPILED, exist_ok=True)
        pdir = os.path.join(PROJECT, "data", "poses")
        bad = 0
        for fn in sorted(os.listdir(pdir)):
            if not fn.endswith(".json") or fn.startswith("pose"):
                continue
            data = load_json(os.path.join(pdir, fn))
            if data.get("version") != 2:
                continue
            grund = kompilier_sperre(data["id"])
            if grund:     # gesperrt / nicht abgenommen: keine kompilierte Datei (auch keine veraltete)
                alt = os.path.join(COMPILED, fn)
                if os.path.exists(alt):
                    os.remove(alt)
                print(f"{data['id']:28s} NICHT kompiliert: {grund}")
                continue
            errs, warns, lines = check(data, ex_meta_for(data["id"]))
            status = "FEHLER" if errs else ("WARN" if warns else "ok")
            print(f"{data['id']:28s} {status}  " + "; ".join(errs + warns))
            bad += bool(errs)
            with open(os.path.join(COMPILED, fn), "w", encoding="utf-8") as f:
                json.dump(compile_exercise(data, ex_meta_for(data["id"])), f, ensure_ascii=False,
                          separators=(",", ":"))
        sys.exit(1 if bad else 0)
    data = load_json(a.pose)
    if a.report:
        report(data)
    errs, warns, lines = check(data, ex_meta_for(data["id"]))
    for ln in lines:
        print(ln)
    for w in warns:
        print("WARNUNG:", w)
    for e in errs:
        print("FEHLER:", e)
    if not errs:
        print("OK" if not warns else "OK (mit Warnungen)")
    sys.exit(1 if errs else 0)


if __name__ == "__main__":
    main()
