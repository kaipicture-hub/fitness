"""P4 / trap-bar-kreuzheben (Eichpose Familie trapbar-kreuzheben). Nachbesserung 09.12.: Huelsen links/rechts (z), Lockout Griff x 0 statt y 78."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
RY = float(os.environ.get("RY", 48)); TR = float(os.environ.get("TR", 30))
SXX = float(os.environ.get("SXX", 3))
HZ = float(os.environ.get("HZ", 14)); GY, GZ = 26.0, float(os.environ.get("GZ", 28)); GXL = float(os.environ.get("GXL", -1))
props = [{"type": "floor", "cx": 0, "w": 230, "d": 140}, {"type": "trapbar", "x": 0, "griff_y": GY, "griff_z": GZ, "attach": "grip_l"}]
FOOT = [{"point": "heel_l", "at": [-10, 0, HZ]}, {"point": "ball_l", "on": "floor"}]
FREE = ["root", "trunk", "neck", "leg", "arm"]
FREE0 = ["trunk", "neck", "leg", "arm"]
start = {"name": "boden", "pose": {"root": [-30, RY], "trunk": TR, "hip_l": 118, "hip_abd_l": 5, "knee_l": 115, "ankle_l": 26, "neck": -4, "spine": 0,
                                  "shoulder_l": 35, "shoulder_plane_l": -1, "elbow_l": 0},
         "fix": FOOT + [{"point": "root", "at": [-30, RY, None]}, {"point": "grip_l", "at": [0, GY, GZ]}], "free": FREE0, "hold": 0.3}
top = {"name": "lockout", "pose": {"trunk": 0, "hip_l": 0, "knee_l": 2, "ankle_l": 6, "hip_abd_l": 0, "spine": 0, "neck": 0, "shoulder_l": 5, "shoulder_plane_l": 79, "elbow_l": 0},
       "fix": [{"point": "heel_l", "at": "keep"}, {"point": "ball_l", "at": "keep"}, {"point": "grip_l", "at": [GXL, None, GZ]}], "free": FREE, "hold": 0.3}
d = {"id": "trap-bar-kreuzheben", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"}, {"id": "front", "cam": "front", "pitch": 6, "titel": "Front"}],
     "props": props, "keyframes": [start, top],
     "tempo": [{"dauer": 1.2, "typ": "konzentrisch"}, {"dauer": 2.2, "typ": "exzentrisch"}], "end_keyframe": "lockout"}
if os.environ.get("PTS"):
    d["phasen"] = {}
    for k, v in pts(d, ["root", "grip_l", "midfoot_l", "shoulder_l", "knee_l", "heel_l", "head"]).items(): print(k, v)
else:
    d["phasen"] = {"boden": {"titel": "Start", "sr": "Hüfte tief, Brust offen, Rücken gerade, Arme gestreckt an den Seitengriffen."},
                   "lockout": {"titel": "Oben", "sr": "Aufrecht, Knie und Hüfte gestreckt, Griffe an den Oberschenkeln."}}
    d["cues"] = [{"phase": "boden", "offset": 0, "text": "Brust raus, Rücken gerade.", "wdh": "erste"}, {"phase": "lockout", "offset": -0.3, "text": "Hüfte nach vorn.", "wdh": "erste"}]
    d["pfeile"] = [{"point": "shoulder_l", "von": "boden", "nach": "lockout", "offset": [0, 0, 0], "views": ["seite"]}]
    d["fehler"] = [
     {"id": "runder-ruecken", "titel": "Runder Rücken", "text": "Rücken von Anfang an gerade, Brust offen.",
      "marker": {"point": "upper_back", "r": 13, "views": ["seite"], "kf": ["boden"]},
      "keyframes": {"boden": {"pose": {"spine": 32, "neck": 10}, "fix": FOOT + [{"point": "grip_l", "at": [0, GY, GZ]}], "free": FREE}}},
     {"id": "huefte-schiesst", "titel": "Hüfte schießt hoch", "text": "Hüfte und Schultern steigen gleichzeitig.",
      "marker": {"point": "root", "r": 13, "views": ["seite"], "kf": ["boden"]},
      "keyframes": {"boden": {"pose": {"trunk": 70, "hip_l": 118, "knee_l": 40, "shoulder_l": 70}, "fix": FOOT + [{"point": "grip_l", "at": [None, 36, GZ]}], "free": FREE}}},
     {"id": "stange-schwingt", "titel": "Stange vor dem Körper", "text": "Griffe bleiben auf Höhe der Mitte des Fußes.",
      "marker": {"point": "grip_l", "r": 12, "views": ["seite"], "kf": ["boden"]},
      "keyframes": {"boden": {"pose": {"trunk": 46, "hip_l": 128, "knee_l": 104, "ankle_l": 22, "shoulder_l": 61, "elbow_l": 0}, "linear": [], "fix": FOOT + [{"point": "grip_l", "at": [17, GY, GZ]}], "free": FREE}}}]
    write(d); check("trap-bar-kreuzheben", True)
