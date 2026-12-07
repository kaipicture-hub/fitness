"""P4 / hackenschmidt (Eichpose hackenschmidt)."""
import sys, os, copy, json, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
FLOOR = {"type": "floor", "cx": 0, "w": 230, "d": 140}
PX, PY = float(os.environ.get("PX", -36)), 22.0
WIN = 50
a = math.radians(WIN)
LINE = [[PX, PY], [round(PX - math.cos(a) * 125, 2), round(PY + math.sin(a) * 125, 2)]]
PH = 6.0
HX = float(os.environ.get("HX", 25))
TILT = float(os.environ.get("TILT", 32))
PLATE = {"p": [HX, PH], "tilt": TILT, "laenge": 80}
t_ = math.radians(TILT)
PL = [[HX, PH], [HX + 80 * math.cos(t_), PH + 80 * math.sin(t_)]]
MACH = {"type": "hackmaschine", "winkel": WIN, "pivot": [PX, PY], "lehne_laenge": 125, "w": 40, "platte": PLATE, "schulter_t": 100}
CB = [{"point": "upper_back", "on": LINE}, {"point": "pelvis_back", "on": LINE}, {"point": "head_back", "on": LINE}]
TOEZ = {"point": "ball_l", "at": [None, None, float(os.environ.get("HZ", 12)) + float(os.environ.get("TOE", 2))]}
FT = [{"point": "heel_l", "at": [HX, PH, float(os.environ.get("HZ", 12))]}, {"point": "ball_l", "on": PL}]
FTK = [{"point": "heel_l", "at": "keep"}, {"point": "ball_l", "on": PL}, TOEZ]
HANDS = {"shoulder_l": 40, "shoulder_plane_l": 95, "elbow_l": 45}
oben = {"name": "oben", "pose": dict({"root": [-20, 84], "trunk": -40, "hip_l": 19, "hip_abd_l": float(os.environ.get("ABD", 10)), "knee_l": 14, "ankle_l": -19, "neck": 6, "spine": 0, "wrist_l": 0}, **HANDS),
        "fix": FT + CB, "free": ["root", "trunk", "neck", "hip", "hip_abd", "knee", "ankle"], "hold": 0.3}
unten = {"name": "unten", "pose": {"hip_l": 88, "knee_l": 98, "ankle_l": 14, "neck": 6}, "fix": FTK + CB, "hold": 0.2}
d = {"id": "hackenschmidt", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "front", "cam": "front", "pitch": 6, "titel": "Front"}],
     "props": [FLOOR, MACH], "keyframes": [oben, unten],
     "tempo": [{"dauer": 2.0, "typ": "exzentrisch"}, {"dauer": 1.2, "typ": "konzentrisch"}],
     "end_keyframe": "unten"}
if os.environ.get("PTS"):
    d["phasen"] = {}
    print(pts(d, ["root", "pelvis_back", "heel_l", "ankle_l", "knee_l", "ball_l", "head_back", "upper_back"]))
else:
    d["phasen"] = {"oben": {"titel": "Oben", "sr": "Rücken und Kopf am Polster, Füße fest auf der Platte, Knie fast gestreckt, aber nicht durchgedrückt."},
                   "unten": {"titel": "Unten", "sr": "Schlitten kontrolliert absenken, bis die Knie etwa 90 Grad gebeugt sind, Knie über den Füßen, Rücken bleibt am Polster."}}
    d["cues"] = [{"phase": "oben", "offset": 0, "text": "Rücken bleibt am Polster.", "wdh": "erste"}, {"phase": "unten", "offset": 0, "text": "Knie über den Zehen.", "wdh": "erste"}]
    d["pfeile"] = [{"point": "root", "von": "oben", "nach": "unten", "offset": [-10, 0, 0], "beide_enden": True, "views": ["seite"]}]
    d["fehler"] = [
     {"id": "knie-innen", "titel": "Knie fallen nach innen", "text": "Knie in Richtung der Zehen schieben.",
      "marker": {"point": "knee_l", "r": 11, "views": ["front"], "kf": ["unten"]},
      "keyframes": {"oben": {"fix": [{"point": "heel_l", "at": [HX, PH, 22]}, {"point": "ball_l", "on": PL}, {"point": "ball_l", "at": [None, None, 22 + float(os.environ.get("KZ", 10))]}] + CB, "pose": {"hip_abd_l": 0}},
                    "unten": {"fix": [{"point": "heel_l", "at": "keep"}, {"point": "ball_l", "on": PL}, {"point": "ball_l", "at": [None, None, 22 + float(os.environ.get("KZ", 10))]}] + CB, "pose": {"hip_abd_l": 0}}}},
     {"id": "knie-durchgestreckt", "titel": "Knie durchgedrückt", "text": "Oben die Knie nicht ganz durchdrücken.",
      "marker": {"point": "knee_l", "r": 11, "views": ["seite"], "kf": ["oben"]},
      "keyframes": {"oben": {"pose": {"knee_l": 1}, "fix": [{"point": "heel_l", "at": [HX + 5, PH, 12]}, {"point": "ball_l", "on": [[HX + 5, PH], [HX + 5 + 80 * math.cos(t_), PH + 80 * math.sin(t_)]]}, TOEZ] + CB}, "unten": {"fix": [{"point": "heel_l", "at": "keep"}, {"point": "ball_l", "on": [[HX + 5, PH], [HX + 5 + 80 * math.cos(t_), PH + 80 * math.sin(t_)]]}, TOEZ] + CB}}}]
    d["anpassungen"] = [
     {"id": "rom-90", "titel": "Nur bis 90 Grad", "text": "Nur bis etwa 90 Grad Kniebeugung absenken.",
      "marke": {"point": "knee_l", "kf": "unten", "views": ["seite"]},
      "keyframes": {"unten": {"pose": {"knee_l": 90, "hip_l": 85}}}}]
    if not os.environ.get("VAR"):
        d.pop("fehler"); d.pop("anpassungen")
    write(d); check("hackenschmidt", True)
