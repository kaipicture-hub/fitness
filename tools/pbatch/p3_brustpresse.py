"""P3 / brustpresse-maschine (Eichpose Familie brustpresse)."""
import sys, os, copy, json, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
BA, SY = 91, 46.0
PIV = (-12.0, SY)
a = math.radians(BA)
LINE = [[PIV[0], PIV[1]], [round(PIV[0] - math.cos(a) * 92, 2), round(PIV[1] + math.sin(a) * 92, 2)]]
SEAT = {"type": "maschinensitz", "winkel": BA, "pivot": list(PIV), "w": 38, "sitz_laenge": 36, "lehne_laenge": 96, "kopf": True}
LEV = {"type": "hebelarm", "pivot": [-16, 103], "pivot_z": 42, "to": "grip_l", "griff": "d"}
FLOOR = {"type": "floor", "cx": 0, "w": 230, "d": 140}
CONT = [{"point": "upper_back", "on": LINE}, {"point": "pelvis_back", "on": LINE}, {"point": "head_back", "on": LINE},
        {"point": "seat", "on": {"y": SY}}, {"point": "heel_l", "at": [42, 0, None]}, {"point": "ball_l", "on": "floor"}]
KEEP = [dict(f, at="keep") if f.get("point") == "heel_l" else f for f in CONT]
d = {"id": "brustpresse-maschine", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "front", "cam": "front", "pitch": 18, "titel": "Front"}],
     "props": [FLOOR, SEAT, LEV],
     "keyframes": [
        {"name": "vorn", "pose": {"root": [2, 57], "trunk": -3, "hip_l": 88, "hip_abd_l": 4, "knee_l": 92, "neck": 2,
                                  "shoulder_l": 88, "shoulder_plane_l": 30, "elbow_l": 12, "wrist_l": 0, "scap_elev_l": 0},
         "fix": CONT + [{"point": "grip_l", "to": "shoulder_l", "offset": [56, -4, None]}],
         "free": ["root", "trunk", "neck", "leg", "arm"], "hold": 0.2},
        {"name": "hinten", "pose": {"shoulder_l": 90, "shoulder_plane_l": 45, "elbow_l": 105, "scap_elev_l": 0},
         "fix": KEEP + [{"point": "grip_l", "to": "shoulder_l", "offset": [36, -1, None]}], "hold": 0.2}],
     "tempo": [{"dauer": 1.8, "typ": "exzentrisch"}, {"dauer": 1.0, "typ": "konzentrisch"}],
     "end_keyframe": "hinten",
     "phasen": {"vorn": {"titel": "Gedrückt", "sr": "Griffe vor der Brust, Arme fast gestreckt, Rücken fest an der Lehne, Schultern unten."},
                "hinten": {"titel": "Zurück", "sr": "Griffe an der Brust, Ellbogen etwa auf Schulterhöhe leicht schräg, Rücken bleibt an der Lehne."}},
     "cues": [{"phase": "vorn", "offset": 0, "text": "Rücken fest an die Lehne.", "wdh": "erste"},
              {"phase": "hinten", "offset": -0.6, "text": "Langsam zur Brust.", "wdh": "erste"},
              {"phase": "hinten", "offset": 0.1, "text": "Gerade nach vorn drücken.", "wdh": "jede"}],
     "pfeile": [{"point": "grip_l", "von": "hinten", "nach": "vorn", "offset": [0, 12, 0], "beide_enden": True, "views": ["seite"]},
                {"point": "elbow_l", "von": "vorn", "nach": "hinten", "offset": [0, 0, 9], "views": ["front"]}]}
d["fehler"] = [
 {"id": "schultern-hoch", "titel": "Schultern ziehen hoch", "text": "Schultern nach hinten und unten halten.",
  "marker": {"point": "shoulder_top_l", "r": 9, "views": ["front"], "kf": ["hinten"]},
  "keyframes": {"hinten": {"pose": {"scap_elev_l": 6, "neck": 14}}}},
 {"id": "ruecken-loest-sich", "titel": "Rücken löst sich", "text": "Rücken bleibt an der Lehne, Zug und Druck kommen aus Brust und Armen.",
  "marker": {"point": "waist", "r": 13, "views": ["seite"], "kf": ["hinten"]},
  "keyframes": {"hinten": {"pose": {"trunk": 18, "hip_l": 105},
                           "fix": [f for f in KEEP if f.get("point") not in ("upper_back", "pelvis_back", "head_back")] + [{"point": "grip_l", "to": "shoulder_l", "offset": [36, -1, None]}],
                           "free": ["root", "neck", "leg", "arm"]}}}]
write(d)
check("brustpresse-maschine", os.environ.get("OK") == "1")
