"""P2 / dips-brust und dead-hang."""
import sys, os, copy, json, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
FLOOR = {"type": "floor", "cx": 0, "w": 230, "d": 140}
# ---------------------------------------------------------------- dips-brust
DS = {"type": "dipstation", "x": 0, "y": 112, "zb": 24, "laenge": 64}
G = {"point": "grip_l", "at": [0, 112, 24]}
d = {"id": "dips-brust", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 10, "titel": "Seite"},
               {"id": "front", "cam": "front", "pitch": 8, "titel": "Front"}],
     "props": [FLOOR, DS],
     "keyframes": [
        {"name": "oben", "pose": {"root": [-12, 108], "trunk": 20, "hip_l": 20, "knee_l": 85, "neck": 2, "shoulder_l": 8,
                                  "shoulder_plane_l": 20, "elbow_l": 8, "scap_elev_l": 0},
         "fix": [G], "free": ["root", "trunk", "neck", "leg", "arm"], "hold": 0.3},
        {"name": "unten", "pose": {"trunk": 28, "shoulder_l": -58, "shoulder_plane_l": -10, "elbow_l": 92, "scap_elev_l": 0},
         "fix": [{"point": "grip_l", "at": "keep"}, {"point": "elbow_l", "at": [None, None, 26]}], "free": ["root", "trunk", "neck", "leg", "arm"], "hold": 0.2}],
     "tempo": [{"dauer": 1.7, "typ": "exzentrisch"}, {"dauer": 1.0, "typ": "konzentrisch"}],
     "end_keyframe": "unten",
     "phasen": {"oben": {"titel": "Oben", "sr": "Stütz auf den Barren, Arme fast gestreckt, Oberkörper leicht nach vorn geneigt, Schultern unten, Knie gebeugt."},
                "unten": {"titel": "Unten", "sr": "Ellbogen etwa 90 Grad, Oberarme etwa waagerecht, Schultern auf Höhe der Ellbogen, Oberkörper vorgeneigt."}},
     "cues": [{"phase": "oben", "offset": 0, "text": "Schultern nach unten.", "wdh": "erste"},
              {"phase": "unten", "offset": -0.8, "text": "Vorgeneigt absenken.", "wdh": "erste"},
              {"phase": "unten", "offset": 0.1, "text": "Drück dich hoch.", "wdh": "jede"}],
     "pfeile": [{"point": "shoulder_l", "von": "oben", "nach": "unten", "offset": [-14, 0, 0], "beide_enden": True, "views": ["seite"]},
                {"point": "elbow_l", "von": "oben", "nach": "unten", "offset": [0, 0, 9], "views": ["front"]}]}
d["fehler"] = [
 {"id": "zu-tief", "titel": "Zu tief", "text": "Absenken, bis die Oberarme waagerecht sind – nicht tiefer.",
  "marker": {"point": "shoulder_l", "r": 11, "views": ["seite"], "kf": ["unten"]},
  "keyframes": {"unten": {"pose": {"shoulder_l": -68, "elbow_l": 125, "trunk": 42, "shoulder_plane_l": -10}}}},
 {"id": "schultern-hoch", "titel": "Schultern ziehen hoch", "text": "Schultern nach unten und hinten halten.",
  "marker": {"point": "shoulder_top_l", "r": 9, "views": ["front"], "kf": ["unten"]},
  "keyframes": {"unten": {"pose": {"scap_elev_l": 6, "neck": 14, "shoulder_plane_l": -10}, "free": ["root", "trunk", "neck", "leg", "arm"]}}}]
d["anpassungen"] = [
 {"id": "rom-90", "titel": "Nur bis ca. 90° im Ellbogen", "text": "Nur so tief absenken, bis die Ellbogen etwa 90° gebeugt sind.",
  "marke": {"point": "elbow_l", "kf": "unten", "views": ["seite"]},
  "keyframes": {"unten": {"pose": {"shoulder_l": -40, "elbow_l": 100, "trunk": 24, "shoulder_plane_l": -10}}}}]
write(d)
check("dips-brust", os.environ.get("OK") == "1")
