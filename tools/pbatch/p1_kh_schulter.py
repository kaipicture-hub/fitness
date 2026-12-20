"""P1 / kh-schulterdruecken (Eichpose Familie schulterdruecken-kh)."""
import sys, os, copy, json, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

BA = 85
PIV = (-6.0, 43.0)
def line_for(ang, ln=95, piv=PIV):
    a = math.radians(ang)
    return [[piv[0], piv[1]], [round(piv[0] - math.cos(a) * ln, 2), round(piv[1] + math.sin(a) * ln, 2)]]
LINE = line_for(BA)
SB = {"type": "schraegbank", "winkel": BA, "pivot": list(PIV), "w": 30, "lehne_laenge": 98, "sitz_laenge": 40}
DB = lambda ax: [{"type": "dumbbell", "attach": "grip_l", "axis": ax}, {"type": "dumbbell", "attach": "grip_r", "axis": ax}]
props = [{"type": "floor", "cx": 0, "w": 230, "d": 140}, SB] + DB([0, 0, 1])
CONT = [{"point": "upper_back", "on": LINE}, {"point": "head_back", "on": LINE}, {"point": "seat", "on": {"y": 43.0}},
        {"point": "heel_l", "at": [52, 0, None]}, {"point": "ball_l", "on": "floor"}]
d = {"id": "kh-schulterdruecken", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "front", "cam": "front", "pitch": 8, "titel": "Front"}],
     "props": props,
     "keyframes": [
        {"name": "oben", "pose": {"root": [2, 56], "trunk": -9, "hip_l": 88, "hip_abd_l": 6, "knee_l": 92, "ankle_l": 0, "neck": 0,
                                  "shoulder_l": 159, "shoulder_plane_l": 48, "shoulder_rot_l": -3, "elbow_l": 15, "wrist_l": 0},
         "fix": CONT + [{"point": "grip_l", "to": "shoulder_l", "offset": [1, 61.5, 13.2]}],
         "free": ["root", "trunk", "neck", "leg", "arm"], "hold": 0.25, "linear": [{"point": "grip_l", "free": ["arm"]}]},
        {"name": "unten", "pose": {"shoulder_l": 78, "shoulder_plane_l": 55, "shoulder_rot_l": -60, "elbow_l": 92, "wrist_l": 0},
         "fix": [dict(f, at="keep") if f.get("point") == "heel_l" else f for f in CONT] +
                [{"segment": "farm_l", "dir": [0, 1, 0], "weight": 1.0}],
         "hold": 0.15}],
     "tempo": [{"dauer": 1.6, "typ": "exzentrisch"}, {"dauer": 1.0, "typ": "konzentrisch"}],
     "end_keyframe": "unten",
     "phasen": {"oben": {"titel": "Oben", "sr": "Hanteln über den Schultern, Arme fast gestreckt, Rücken an der steilen Lehne, Bauch angespannt, Füße fest am Boden."},
                "unten": {"titel": "Unten", "sr": "Hanteln etwa auf Ohrhöhe, Unterarme senkrecht, Ellbogen leicht vor dem Körper in der Schulterblattebene."}},
     "cues": [{"phase": "oben", "offset": 0, "text": "Bauch fest.", "wdh": "erste"},
              {"phase": "unten", "offset": -0.6, "text": "Gerade nach oben drücken.", "wdh": "erste"},
              {"phase": "unten", "offset": 0.1, "text": "Drück hoch.", "wdh": "jede"}],
     "pfeile": [{"point": "grip_l", "von": "unten", "nach": "oben", "offset": [14, 0, 0], "beide_enden": True, "views": ["seite"]},
                {"point": "grip_l", "von": "unten", "nach": "oben", "offset": [0, 0, 10], "views": ["front"]}]}
# Opus-Gate 2 (09.12.): Hohlkreuz lehnte vorher mit trunk -24 durch die Lehne (upper_back 11 cm, head_back 27 cm hinter der Polsterflaeche).
# Jetzt: Becken rutscht nach vorn, Oberkoerper lehnt zurueck, nur der Hinterkopf liegt an der Lehne (Kopf aufrecht, neck ~ +19); upper_back 12 cm vor dem Polster.
# Variante "Schulterblaetter an der Lehne, LWS hebt ab" verworfen: Figur hat keine LWS-Kette, Verschiebung nur 2 % Bildbreite.
HK_TRUNK = int(os.environ.get("HK_TRUNK", -22)); HK_SPINE = int(os.environ.get("HK_SPINE", -12))
HK_LEHNE = [{"point": "head_back", "on": LINE}]
d["fehler"] = []
if os.environ.get("NOFEHLER") != "1":
    d["fehler"] = [
     {"id": "hohlkreuz", "titel": "Hohlkreuz", "text": "Bauch und Gesäß anspannen, Rippen zum Becken – der Rücken bleibt an der Lehne.",
      "marker": {"point": "waist", "r": 13, "views": ["seite"], "kf": ["unten"]},
      "keyframes": {"oben": {"pose": {"trunk": HK_TRUNK, "spine": HK_SPINE, "hip_l": 62, "shoulder_l": 138, "shoulder_plane_l": 21, "shoulder_rot_l": -3, "neck": 8},   # S7-Fix: Nacken fest (Kinn gesenkt), sonst Kopf 3,5 cm in der Lehne; Opus-Gate 2: Ruecklage bleibt ueber die ganze Wdh. (kein Vor-/Zurueckrutschen je Wdh.)
                             "fix": [f for f in d["keyframes"][0]["fix"] if f.get("point") not in ("upper_back", "head_back", "seat")] + [{"point": "seat", "on": {"y": 43.0}}] + HK_LEHNE,
                             "free": ["root", "leg", "arm"]},
                    "unten": {"pose": {"trunk": HK_TRUNK, "spine": HK_SPINE, "hip_l": 62, "shoulder_rot_l": -30}, "fix": [f for f in d["keyframes"][1]["fix"] if f.get("point") not in ("upper_back", "head_back", "seat", "ball_l")] + [{"point": "seat", "on": {"y": 43.0}}, {"point": "ball_l", "at": "keep"}] + HK_LEHNE,
                              "free": ["root", "neck", "leg", "arm"]}}},
     {"id": "ellbogen-weit", "titel": "Ellbogen weit zur Seite", "text": "Ellbogen leicht vor den Körper führen, Unterarme bleiben senkrecht.",
      "marker": {"point": "elbow_l", "r": 9, "views": ["seite"], "kf": ["unten"]},
      "keyframes": {"unten": {"pose": {"shoulder_plane_l": 106, "shoulder_rot_l": -76},
                              "fix": [f for f in d["keyframes"][1]["fix"] if "segment" not in f]}}}]
    d["anpassungen"] = [
     {"id": "neutral-ebene", "titel": "Neutraler Griff, Schulterblattebene",
      "text": "Hanteln parallel, Arme in der Schulterblattebene, oben nicht ganz durchstrecken.",
      "marke": {"point": "grip_l", "kf": "unten", "views": ["front"]},
      "props": [props[0], SB] + DB([1, 0, 0]),
      "keyframes": {"oben": {"pose": {"shoulder_l": 156, "shoulder_plane_l": 27, "elbow_l": 21, "shoulder_rot_l": -21}, "fix": [f for f in d["keyframes"][0]["fix"] if f.get("point") != "grip_l"] + [{"point": "grip_l", "to": "shoulder_l", "offset": [1, 61.2, 12]}]},
                    "unten": {"pose": {"shoulder_plane_l": 30, "shoulder_l": 70, "shoulder_rot_l": -45}}}}]
write(d)
check("kh-schulterdruecken", os.environ.get("OK") == "1")
