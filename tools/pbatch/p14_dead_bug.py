"""P14 / dead-bug (Opus-Normfreigabe 26.12.2026, Eichpose): Rueckenlage, Kopf bei -x; gegengleich linkes Bein +
rechter Arm strecken (mirror:false, asymmetrisch). Nur diese Seite als Spur, Seitenwechsel als Text."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

MAT = 1.6
AUF = [{"point": "shoulder_blade", "on": {"y": MAT}}, {"point": "head_back", "on": {"y": MAT}}]
BACK = [{"point": "pelvis_back", "at": [None, MAT]}] + AUF
KEEP = [{"point": "pelvis_back", "at": "keep"}] + AUF
# Fehler: ohne Schulterkontakt (Kontaktregel, Schulter wuerde 6 cm gleiten)
ERRFIX = [{"point": "pelvis_back", "at": "keep"}, {"point": "head_back", "on": {"y": MAT}}]
FREE = ["root", "trunk", "spine", "neck"]


def side(dct, s):
    return {f"{k}_{s}": v for k, v in dct.items()}


LEG90 = {"hip": 90, "knee": 90, "ankle": 0, "hip_abd": 3, "hip_rot": 0}
ARM90 = {"shoulder": 90, "shoulder_plane": 10, "shoulder_rot": 0, "elbow": 3, "wrist": 0}
START = dict(root=[0, 12], trunk=-98, spine=4, neck=2,
             **side(LEG90, "l"), **side(LEG90, "r"), **side(ARM90, "l"), **side(ARM90, "r"))
STRECK = {"hip_l": 6, "knee_l": 5, "ankle_l": -10, "shoulder_r": 165, "shoulder_plane_r": 5, "elbow_r": 3}

d = {"id": "dead-bug", "version": 2, "mirror": False, "asymmetrisch": True,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "front", "cam": "front", "pitch": 45, "titel": "Front (Fußende)"}],
     "props": [{"type": "floor", "cx": 0, "w": 240, "d": 110}, {"type": "mat", "x": [-110, 80], "w": 66}],
     "keyframes": [{"name": "start", "pose": START, "fix": BACK, "free": FREE, "hold": 0.3},
                   {"name": "strecken", "pose": dict(START, **STRECK), "fix": KEEP, "free": FREE, "hold": 0.5}],
     "tempo": [{"dauer": 2.0, "typ": "exzentrisch"}, {"dauer": 2.0, "typ": "konzentrisch"}],   # Opus Gate 8: = descriptions (2 s strecken, 2 s zurück)
     "end_keyframe": "strecken",
     "phasen": {
         "start": {"titel": "Start", "sr": "Rückenlage, beide Arme gestreckt zur Decke, Hüfte und Knie rechtwinklig, der untere Rücken liegt am Boden."},
         "strecken": {"titel": "Strecken", "sr": "Ein Arm ist über den Kopf, das gegenüberliegende Bein knapp über dem Boden gestreckt. Der Rücken bleibt liegen. Danach zurück und die Seite wechseln."}},
     "cues": [{"phase": "start", "offset": 0.0, "text": "Rücken am Boden.", "wdh": "erste"},
              {"phase": "strecken", "offset": -1.0, "text": "Gegenseite strecken.", "wdh": "erste"},
              {"phase": "strecken", "offset": 0.1, "text": "Zurück, Seite wechseln.", "wdh": "jede"}],
     "pfeile": [{"point": "heel_l", "von": "start", "nach": "strecken", "offset": [0, 8, 0], "views": ["seite"]},
                {"point": "palm_r", "von": "start", "nach": "strecken", "offset": [0, 8, 0], "views": ["seite"]}],
     "fehler": [
         {"id": "ruecken-loest", "titel": "Rücken löst sich",
          "text": "Bewege Arm und Bein nur so weit, wie der Rücken liegt.",
          "marker": {"point": "low_back", "r": 9, "views": ["seite"], "kf": ["strecken"],
                     "offset_by_view": {"seite": [0, -34]}},
          "keyframes": {"strecken": {"pose": {"trunk": -86, "spine": -16}, "fix": ERRFIX,
                                     "free": ["root", "spine", "neck"]}}}],
     "anpassungen": [
         {"id": "ein-bein", "titel": "Nur ein Bein bewegen",
          "text": "Die Arme bleiben oben, nur die Beine strecken im Wechsel.",
          "marke": {"point": "heel_l", "kf": "strecken"},
          "keyframes": {"strecken": {"pose": {"shoulder_r": 90, "shoulder_plane_r": 10}}}}]}

if __name__ == "__main__":
    write(d); check("dead-bug", os.environ.get("OK") == "1")
