"""P4 / hyperextension (Eichpose hyperextension)."""
import sys, os, copy, json, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
FLOOR = {"type": "floor", "cx": 0, "w": 230, "d": 140}
HX, HY = float(os.environ.get("HX", 4)), float(os.environ.get("HY", 75))
A = 45.0
LINE = [[HX - 40 * math.cos(math.radians(A)), HY - 40 * math.sin(math.radians(A))], [HX + 40 * math.cos(math.radians(A)), HY + 40 * math.sin(math.radians(A))]]
HEEL = [float(os.environ.get("HLX", -52)), float(os.environ.get("HLY", 34))]
BANK = {"type": "hyperextensionbank", "winkel": 45, "pad": [HX, HY], "laenge": 40, "platte": [HEEL[0] + 8.5 - 1.4, HEEL[1] - 8.5 - 1.4]}
C = [{"point": "hip_front", "on": LINE}, {"point": "heel_l", "at": [HEEL[0], HEEL[1], None]}]
# Arme: in allen Spuren (Basis und Fehler) identisch; Fehlerspuren aendern nur hip/spine/trunk/neck (Opus-Nachbesserung 09.12.)
top = {"name": "oben", "pose": {"root": [0, 79], "trunk": 45, "hip_l": 0, "hip_abd_l": 3, "knee_l": 4, "ankle_l": 0, "neck": 4, "spine": 0,
                                "shoulder_l": 41, "shoulder_plane_l": 0, "elbow_l": 60, "wrist_l": 0},
       "fix": [C[0], {"point": "heel_l", "at": "keep"}], "free": ["root", "trunk", "neck", "leg"], "hold": 0.3}
bot = {"name": "unten", "pose": {"trunk": 125, "hip_l": 80, "neck": 6, "spine": 4, "knee_l": 4, "elbow_l": 60, "shoulder_l": 126, "shoulder_plane_l": 0}, "fix": C, "hold": 0.2}
d = {"id": "hyperextension", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "front", "cam": "front", "pitch": 6, "titel": "Front"}],
     "props": [FLOOR, BANK], "keyframes": [bot, top],
     "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.0, "typ": "exzentrisch"}],
     "end_keyframe": "oben"}
if os.environ.get("PTS"):
    d["phasen"] = {}
    print(pts(d, ["root", "hip_front", "heel_l", "ankle_l", "knee_l", "shoulder_l", "head", "midfoot_l", "ball_l"]))
else:
    d["phasen"] = {"unten": {"titel": "Unten", "sr": "Oberkörper hängt gebeugt nach unten, Rücken gerade, Beine gestreckt."},
                   "oben": {"titel": "Oben", "sr": "Rumpf in einer Linie mit den Beinen, Gesäß fest, nicht überstrecken."}}
    d["cues"] = [{"phase": "unten", "offset": 0, "text": "Rücken gerade.", "wdh": "erste"}, {"phase": "oben", "offset": 0, "text": "Nur bis zur Linie.", "wdh": "erste"}]
    d["pfeile"] = [{"point": "shoulder_l", "von": "unten", "nach": "oben", "offset": [0, 0, 0], "views": ["seite"]}]
    d["fehler"] = [
     {"id": "ueberstreckt", "titel": "Überstreckt", "text": "Oben nur bis zur Körperlinie, nicht ins Hohlkreuz kippen.",
      "marker": {"point": "low_back", "r": 12, "views": ["seite"], "kf": ["oben"]},
      "keyframes": {"oben": {"pose": {"hip_l": -22, "spine": -18, "trunk": 23, "neck": 10, "knee_l": 4, "shoulder_l": 19}}}},
     {"id": "rund", "titel": "Rundrücken", "text": "Rücken auch unten gerade halten, Blick zum Boden.",
      "marker": {"point": "upper_back", "r": 13, "views": ["seite"], "kf": ["unten"]},
      "keyframes": {"unten": {"pose": {"spine": 32, "neck": 10, "shoulder_l": 154}}}}]
    write(d); check("hyperextension", True)
