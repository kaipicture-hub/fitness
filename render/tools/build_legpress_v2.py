#!/usr/bin/env python3
"""Beinpresse v2: Geraetegeometrie aus der 3D-Kinematik berechnen und data/poses/beinpresse.json schreiben."""
import json, math, os, sys, copy
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import pose3d as P
from svgutil import PROJECT

FOOT = 186
HORN_BACK = float(os.environ.get("HORN_BACK", 10))
HORN_UP = float(os.environ.get("HORN_UP", 0))
d = (math.cos(math.radians(40)), math.sin(math.radians(40)))
u = (math.sin(math.radians(FOOT)), -math.cos(math.radians(FOOT)))
n = (-u[1], u[0]) if -u[1] > 0 else (u[1], -u[0])
down = (d[1], -d[0])
r2 = lambda v: [round(x, 2) for x in v]
pose0 = {"root": [0, 50], "trunk": -55, "hip_l": 75, "hip_abd_l": 6, "hip_rot_l": -15, "knee_l": 15, "neck": 8,
         "shoulder_l": -4, "elbow_l": 16}
m = P.Model()
p = P.neutral()
p.update({k: v for k, v in pose0.items() if k != "root"})
p["root_x"], p["root_y"] = 0, 50
p = P.apply_abs(m, m.full(p), {"foot_l": FOOT})
S = m.fk(p)
pt = {k: P.point(S, k) for k in ("seat", "upper_back", "low_back", "heel_l", "root")}
H0 = pt["heel_l"]
handle = [pt["root"][0] + 15, pt["root"][1] - 6, 26]
fix0 = [{"point": "seat", "at": r2(pt["seat"][:2]) + [None]},
        {"point": "upper_back", "on": [r2(pt["upper_back"][:2]), r2(pt["low_back"][:2])]},
        {"point": "heel_l", "on": [r2(H0[:2]), r2([H0[0] + 50 * d[0], H0[1] + 50 * d[1]])]},
        {"point": "heel_l", "on": {"z": 15}},
        {"segment": "foot_l", "angle": FOOT},
        {"point": "grip_l", "at": handle}]
fix1 = copy.deepcopy(fix0)
fix1[0] = {"point": "seat", "at": "keep"}
data = {
  "id": "beinpresse", "version": 2,
  "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
            {"id": "ruecken", "cam": "back", "pitch": 50, "titel": "Über die Schulter", "kurz": "Schulter"}],
  "ansichten_begruendung": "Beine zeigen zur Kamera; Füße auf der Platte und Knie über den Zehen sind nur über die Schulter sichtbar.",
  "props": [],
  "hands": {"both": "fist"},
  "keyframes": [
    {"name": "gestreckt", "pose": dict(pose0, ankle_l=round(p["ankle_l"], 1)), "fix": fix0,
     "free": ["root", "trunk", "hip", "hip_abd", "ankle", "arm"], "hold": 0.2},
    {"name": "gebeugt", "pose": {"knee_l": 105}, "fix": fix1, "hold": 0.15}],
  "tempo": [{"dauer": 1.6, "typ": "exzentrisch"}, {"dauer": 1.1, "typ": "konzentrisch"}],
  "end_keyframe": "gebeugt",
  "phasen": {"gestreckt": {"titel": "Gestreckt", "sr": "Rücken und Kopf am Polster, Füße hüftbreit auf der Platte, Knie fast gestreckt, nicht durchgedrückt."},
             "gebeugt": {"titel": "Gebeugt", "sr": "Platte kontrolliert absenken, bis die Knie etwa rechtwinklig bis etwas tiefer gebeugt sind. Becken bleibt am Polster, Knie zeigen über die Zehen."}},
  "cues": [{"phase": "gestreckt", "offset": 0, "text": "Rücken bleibt am Polster.", "wdh": "erste"},
           {"phase": "gebeugt", "offset": -0.5, "text": "Knie über die Zehen.", "wdh": "erste"},
           {"phase": "gebeugt", "offset": 0.1, "text": "Durch die ganze Sohle drücken.", "wdh": "jede"}],
  "pfeile": [{"point": "knee_l", "von": "gestreckt", "nach": "gebeugt", "offset": [-3, 12, 0], "views": ["seite"]},
             {"point": "knee_l", "von": "gestreckt", "nach": "gebeugt", "offset": [0, 0, 12], "views": ["ruecken"]}],
  "fehler": [{"id": "knie-innen", "titel": "Knie fallen nach innen",
              "text": "Knie zeigen über den 2. und 3. Zeh, nicht nach innen (kein X-Bein).",
              "marker": {"point": "knee_l", "r": 9, "views": ["ruecken"], "kf": ["gebeugt"]},
              "keyframes": {"gebeugt": {"pose": {"hip_abd_l": -6, "hip_rot_l": 12},
                                        "free": ["root", "trunk", "hip", "ankle", "arm", "hip_abd", "hip_rot"]}}}],
  "anpassungen": [{"id": "rom-90", "titel": "Nur bis 90° Kniewinkel",
                   "text": "Bewegungsumfang auf ca. 90° Kniewinkel begrenzen, Knie oben nicht durchdrücken.",
                   "marke": {"point": "heel_l", "kf": "gebeugt"},
                   "keyframes": {"gebeugt": {"pose": {"knee_l": 88}}}}],
  "_pruefungen_alt": [
    {"kf": "gebeugt", "messung": "gelenk", "gelenk": "knee_l", "min": 100, "max": 110, "text": "gebeugt: Kniebeugung Standard (Grad)"},
    {"kf": "gebeugt", "messung": "gelenk", "gelenk": "knee_l", "spur": "anpassung:rom-90", "min": 85, "max": 92, "text": "Anpassung: max. 90° (Grad)"},
    {"kf": "gestreckt", "messung": "gelenk", "gelenk": "knee_l", "min": 10, "max": 20, "text": "gestreckt: Knie nicht durchgedrückt"},
    {"kf": "gestreckt", "messung": "gelenk", "gelenk": "neck", "min": 5, "max": 10, "text": "Kopf am Polster (neck)"},
    {"kf": "gebeugt", "messung": "dz", "punkt": "knee_l", "bezug": "toe_l", "min": -4, "max": 6, "text": "gebeugt: Knie über den Zehen (cm)"}]}
# Fuss auf der Platte: Richtung in 3D aus der gestreckten Pose festhalten (Platte dreht sich nicht)
_tr = P.Track(data, data["keyframes"][:1] + data["keyframes"][:1], P.norm_tempo(data, 2), [], [], "tmp")
_S = _tr.model.fk(_tr.kfs[0]["params"])
FDIR = [round(c, 4) for c in P.mv(_S["foot_l"][1], (0, -1, 0))]
for kf in data["keyframes"]:
    kf["fix"] = [f for f in kf["fix"] if f.get("segment") != "foot_l"] + [{"segment": "foot_l", "dir": FDIR}]
data["keyframes"][1]["free"] = ["root", "trunk", "hip", "hip_abd", "hip_rot", "ankle", "arm"]
# Fehler "Knie innen": Fuss darf auf der Platte drehen (nur Seitenebene fest), sonst ist das Knie-nach-innen
# ohne Unterschenkelrotation nicht darstellbar
_fk = data["fehler"][0]["keyframes"]["gebeugt"]
_fk["fix"] = [dict(f) for f in data["keyframes"][1]["fix"] if f.get("segment") != "foot_l"] + \
    [{"segment": "foot_l", "angle": FOOT}]
ex = P.Exercise(data)
H0 = P.point(ex.base.model.fk(ex.base.kfs[0]["params"]), "heel_l")
H1 = P.point(ex.base.model.fk(ex.base.kfs[1]["params"]), "heel_l")
print("Ferse gestreckt", r2(H0), "gebeugt", r2(H1), ex.warn)
add = lambda a, b, k=1: (a[0] + k * b[0], a[1] + k * b[1])
CAR = add(add((0, 0), u, 12), n, 13)          # Schlittenmitte relativ zur Ferse
RAIL_OFF = add(CAR, down, 11)
HORN = add(add(CAR, n, HORN_BACK), d, HORN_UP)   # Gewichtshoerner hinter der Platte, damit sie den Fuss nicht verdecken
R0, R1 = add(add(H1[:2], RAIL_OFF), d, -30), add(add(H0[:2], RAIL_OFF), d, 55)
RC, RL = ((R0[0] + R1[0]) / 2, (R0[1] + R1[1]) / 2), math.dist(R0, R1)
S0 = ex.base.model.fk(ex.base.kfs[0]["params"])
ub, lb, se = (P.point(S0, k) for k in ("upper_back", "low_back", "seat"))
e = (ub[0] - lb[0], ub[1] - lb[1]); el = math.hypot(*e); e = (e[0] / el, e[1] / el)
nb = (e[1], -e[0]) if e[1] < 0 else (-e[1], e[0])
if nb[1] > 0: nb = (-nb[0], -nb[1])
bc = add(add(((ub[0] + lb[0]) / 2, (ub[1] + lb[1]) / 2), nb, 4.4), e, 8)
bang = math.degrees(math.atan2(e[1], e[0]))
props = [
  {"type": "floor", "cx": 40, "w": 260, "d": 120},
  {"type": "box", "at": [round((R1[0] - 75) / 2, 1), 2, 0], "size": [round(R1[0] + 75, 1), 4, 46], "color": "equip_dark"},
  {"type": "box", "at": r2(RC) + [18], "size": [round(RL, 1), 5, 4], "rot_z": 40, "color": "equip_dark", "crop": False},
  {"type": "box", "at": r2(RC) + [-18], "size": [round(RL, 1), 5, 4], "rot_z": 40, "color": "equip_dark", "crop": False},
  {"type": "box", "at": [round(R1[0] - 6, 1), round((R1[1] - 3) / 2, 1), 0], "size": [5, round(R1[1] - 3, 1), 40], "color": "equip_dark", "crop": False},
  {"type": "box", "at": [round(R0[0] + 4, 1), round(R0[1] / 2, 1), 0], "size": [5, round(R0[1], 1), 40], "color": "equip_dark"},
  {"type": "box", "at": [round(bc[0] + 6, 1), round(bc[1] / 2, 1), 0], "size": [5, round(bc[1], 1), 8], "color": "equip_dark"},
  {"type": "box", "at": [round(se[0] + 2, 1), round((se[1] - 7) / 2, 1), 0], "size": [5, round(se[1] - 7, 1), 8], "color": "equip_dark"},
  {"type": "box", "at": r2(bc) + [0], "size": [74, 8, 40], "rot_z": round(bang, 1)},
  {"type": "box", "at": [round(se[0] + 2, 1), round(se[1] - 3.8, 1), 0], "size": [38, 7.5, 40], "rot_z": 12},
  {"type": "box", "at": [handle[0] - 3, handle[1] - 5, 26], "size": [3, 10, 3], "color": "equip_dark"},
  {"type": "cyl", "at": handle, "axis": [1, 0, 0], "r": 1.8, "length": 9, "color": "equip"},
  {"type": "box", "attach": "heel_l", "at": [round(CAR[0], 2), round(CAR[1], 2), -14], "size": [20, 14, 44], "rot_z": 40, "color": "equip_dark"},
  {"type": "cyl", "attach": "heel_l", "at": r2(HORN) + [28], "axis": [0, 0, 1], "r": 14, "length": 4, "hub": 2.4},
  {"type": "cyl", "attach": "heel_l", "at": r2(HORN) + [-28], "axis": [0, 0, 1], "r": 14, "length": 4, "hub": 2.4},
  # Fussplatte buendig zur Sohle (rot_z = FOOT - 180, Opus R4 B1), hinter der Figur gezeichnet (Fuesse stehen davor)
  {"type": "box", "attach": "heel_l", "at": r2(add(add((0, 0), u, 11), n, 1.75)) + [-15], "size": [3.4, 44, 62],
   "rot_z": FOOT - 180, "layer": "under"},
  # zweiter Haltegriff fuer die rechte Hand (R5: Kontakt grip_r lag in der Luft)
  {"type": "box", "at": [handle[0] - 3, handle[1] - 5, -26], "size": [3, 10, 3], "color": "equip_dark"},
  {"type": "cyl", "at": [handle[0], handle[1], -26], "axis": [1, 0, 0], "r": 1.8, "length": 9, "color": "equip"}]
for i, pr in enumerate(props):
    if pr["type"] == "box" and "layer" not in pr and not pr.get("attach"):
        pr["layer"] = "under"
    if 1 <= i <= 7 or 12 <= i <= 14:  # Platte (15) in beiden Ansichten   # Rahmen, Schienen, Schlitten, Gewichte nur seitlich (frontal nur Unruhe)
        pr["views"] = ["seite"]
data["props"] = props
data.pop("_pruefungen_alt", None)
with open(os.path.join(PROJECT, "data", "poses", "beinpresse.json"), "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
print("ok")
