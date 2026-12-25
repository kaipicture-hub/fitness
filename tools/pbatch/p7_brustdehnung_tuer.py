"""brustdehnung-tuer: Eichpose (Familie brustdehnung-tuer, 25.12.2026).  Ersetzt den Versuch aus Batch P7.
Ansatz: Armhaltung als Gelenkwinkel vorgeben, Kontaktpunkte daraus per FK rechnen (keine widerspruechlichen Fixpunkte),
Tuerrahmen an die Handflaeche setzen.  Arme: Oberarm waagerecht, Ellbogen 90, Unterarm ~senkrecht am Pfosten.
Beine: Schrittstellung durch die Tuer (links vorn)."""
import sys, os, copy
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

ID = "brustdehnung-tuer"
ARM = {"shoulder": 90, "shoulder_plane": 101, "elbow": 90, "shoulder_rot": -78, "wrist": 0}
POSE = {"root": [0.0, 90.0], "trunk": -3, "spine": -4, "neck": 0,
        "hip_l": 20, "knee_l": 24, "ankle_l": 6, "hip_r": -12, "knee_r": 4, "ankle_r": 10}
for s in "lr":
    for k, v in ARM.items():
        POSE[f"{k}_{s}"] = v
VIEWS = [{"id": "front", "cam": "front", "pitch": 4, "titel": "Front"}, {"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"}]
FLOOR = {"type": "floor", "cx": 0, "w": 230, "d": 140}


def build(pose, fix, door_x):
    kf = lambda n: {"name": n, "pose": copy.deepcopy(pose), "fix": copy.deepcopy(fix),
                    "free": ["root", "leg", "arm"], "hold": 1.0}
    return {"id": ID, "version": 2, "mirror": False, "asymmetrisch": True, "isometric": True, "views": VIEWS,
            "hands": {"both": "flat"},
            "props": [FLOOR, {"type": "wand_tuerrahmen", "x": door_x, "variante": "tuer", "zb": 45}],
            "keyframes": [kf("halten"), kf("halten2")],
            "tempo": [{"dauer": 0, "typ": "halten"}, {"dauer": 0, "typ": "halten"}], "end_keyframe": "halten",
            "phasen": {"halten": {"titel": "Halten", "sr": "Unterarme am Türrahmen, Ellbogen auf Schulterhöhe, ein Fuß vor, "
                                                           "Rumpf aufrecht, Brust öffnet."},
                       "halten2": {"titel": "Halten", "sr": "Position halten, ruhig atmen."}},
            "cues": [{"phase": "halten", "offset": 0, "text": "Schultern unten lassen.", "wdh": "erste"}],
            "pfeile": [], "fehler": []}


def fk(d, pose):
    d = copy.deepcopy(d)
    for k in d["keyframes"]:
        k["pose"], k["fix"], k["free"] = copy.deepcopy(pose), [], []
    tr = dict(P.Exercise(d).tracks())["basis"]
    return tr.model.fk(tr.kfs[0]["params"])


# 1. Hoehe so, dass die vordere Ferse auf dem Boden steht; 2. Kontaktpunkte aus der FK
tmp = build(POSE, [], 0.0)
POSE["root"][1] = round(POSE["root"][1] - P.point(fk(tmp, POSE), "heel_l")[1], 2)
# hinteres Bein: Huefte/Sprunggelenk so, dass Ferse und Ballen auf dem Boden stehen (sonst gleitet der Fuss)
def fehlmass(h, a):
    S_ = fk(tmp, dict(POSE, hip_r=h, ankle_r=a))
    return abs(P.point(S_, "heel_r")[1]) + abs(P.point(S_, "ball_r")[1])


_m, POSE["hip_r"], POSE["ankle_r"] = min((fehlmass(h / 2, a), h / 2, a) for h in range(-44, -12) for a in range(2, 22))
S = fk(tmp, POSE)
at = lambda n: [round(float(v), 1) for v in P.point(S, n)]
door_x = round(at("palm_l")[0] + 0.5, 1)
FIX = [fx(n, at=at(n)) for n in ("elbow_l", "elbow_r", "palm_l", "palm_r")]
FIX += [fx("heel_l", at=[at("heel_l")[0], 0, at("heel_l")[2]]), fx("ball_l", at=[at("ball_l")[0], 0, at("ball_l")[2]]),
        fx("heel_r", at=[at("heel_r")[0], 0, at("heel_r")[2]]), fx("ball_r", at=[at("ball_r")[0], 0, at("ball_r")[2]])]
d = build(POSE, FIX, door_x)


def fehler(i, titel, text, marker, view, r, pose):
    return {"id": i, "titel": titel, "text": text,
            "marker": {"point": marker, "r": r, "views": [view], "kf": ["halten", "halten2"]},
            "keyframes": {n: {"pose": dict(pose)} for n in ("halten", "halten2")}}


d["fehler"] = [
    fehler("schulter-hoch", "Schultern hochgezogen", "Schultern weg von den Ohren.", "shoulder_l", "front", 11,
           {"scap_elev_l": 6, "scap_elev_r": 6}),
    fehler("hohlkreuz", "Hohlkreuz", "Bauch fest, Rippen nicht nach vorn schieben.", "low_back", "seite", 12,
           {"spine": -18, "trunk": -3}),
]
# Schulter hoch: Ellbogen und Haende rutschen am Pfosten mit nach oben (sonst ist das Hochziehen kaum sichtbar)
for k in d["fehler"][0]["keyframes"].values():
    k["fix"] = copy.deepcopy(FIX)
    for q in k["fix"]:
        if q["point"].startswith(("elbow", "palm")):
            q["at"][1] = round(q["at"][1] + 6, 1)
d["ansichten_begruendung"] = "Front zeigt das Hauptkriterium (Unterarme am Rahmen, Ellbogen auf Schulterhoehe), Seite Rumpf und Dehnung."
write(d)
print("root", POSE["root"], "door_x", door_x, "heel_r", at("heel_r"), "ball_r", at("ball_r"), "elbow", at("elbow_l"),
      "wrist", at("wrist_l"), "shoulder", at("shoulder_l"))
check(ID, True)
