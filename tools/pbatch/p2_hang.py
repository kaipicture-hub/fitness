"""P2 / dead-hang (isometrisch)."""
import sys, os, copy, json, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
BY, GZ = 215.0, 22.0
BAR = {"type": "pullbar", "x": 0, "y": BY, "zb": 62}
FLOOR = {"type": "floor", "cx": 0, "w": 230, "d": 140}
G = {"point": "grip_l", "at": [0, BY, GZ]}
kf0 = {"name": "haengen", "pose": {"root": [0, 112], "trunk": -2, "hip_l": 4, "knee_l": 15, "neck": 0, "shoulder_l": 176,
                                   "shoulder_plane_l": 85, "elbow_l": 5, "scap_elev_l": 0},
       "fix": [G], "free": ["root", "trunk", "neck", "leg", "arm"], "hold": 1.5}
kf1 = {"name": "halten", "fix": [{"point": "grip_l", "at": "keep"}], "hold": 1.5}
d = {"id": "dead-hang", "version": 2, "isometric": True,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "front", "cam": "front", "pitch": 4, "titel": "Front"}],
     "props": [FLOOR, BAR], "keyframes": [kf0, kf1],
     "tempo": [{"dauer": 0.5, "typ": "halten"}, {"dauer": 0.5, "typ": "halten"}],
     "end_keyframe": "halten",
     "phasen": {"haengen": {"titel": "Hängen", "sr": "Hang an der Stange im Obergriff, Arme gestreckt, Schultern leicht nach unten gezogen, Körper ruhig, Füße ohne Bodenkontakt."},
                "halten": {"titel": "Halten", "sr": "Position ruhig halten und weiteratmen. Bauch und Gesäß leicht angespannt."}},
     "cues": [{"phase": "haengen", "offset": 0, "text": "Fest greifen.", "wdh": "erste"},
              {"phase": "halten", "offset": 0, "text": "Ruhig hängen.", "wdh": "erste"}],
     "pfeile": [{"point": "shoulder_l", "von": "haengen", "nach": "halten", "offset": [10, -6, 0], "views": ["seite"]}]}
d["fehler"] = [
 {"id": "schultern-hoch", "titel": "Schultern ziehen hoch", "text": "Schultern leicht nach unten ziehen, weg von den Ohren.",
  "marker": {"point": "shoulder_top_l", "r": 9, "views": ["front"], "kf": ["halten"]},
  "keyframes": {"halten": {"pose": {"scap_elev_l": 6, "neck": 30}}}},
 {"id": "koerper-pendelt", "titel": "Körper pendelt", "text": "Bauch und Gesäß leicht anspannen, Körper bleibt ruhig.",
  "marker": {"point": "waist", "r": 13, "views": ["seite"], "kf": ["halten"]},
  "keyframes": {"halten": {"pose": {"trunk": -20, "hip_l": 12, "knee_l": 25}}}}]
FB = 190.0
d["anpassungen"] = [
 {"id": "fuesse", "titel": "Füße am Boden", "text": "Füße am Boden lassen und nur teilweise ins Hängen gehen.",
  "marke": {"point": "toe_tip_l", "kf": "halten", "views": ["seite"]},
  "props": [FLOOR, dict(BAR, y=FB)],
  "keyframes": {"haengen": {"pose": {"knee_l": 75, "hip_l": 65, "trunk": 6, "elbow_l": 30, "shoulder_l": 167},
                            "fix": [{"point": "grip_l", "at": [0, FB, GZ]}, {"point": "toe_tip_l", "on": "floor"}],
                            "free": ["root", "trunk", "neck", "leg", "arm"]},
                "halten": {"fix": [{"point": "grip_l", "at": "keep"}, {"point": "toe_tip_l", "on": "floor"}]}}}]
write(d)
check("dead-hang", os.environ.get("OK") == "1")
