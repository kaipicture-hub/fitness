"""P16 / kh-rudern-einarmig (Familie rudern-kh-einarmig, Opus-Normentwurf 27.12.2026, Eichpose):
rechtes Knie + rechte Hand auf der Bank, linker Fuss am Boden, Zug links (mirror:false, asymmetrisch).
Startwerte aus out/review/opus_normen_naechste/probe/p_rudern_kh.py."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

BH = 43
SUPPORT = [fx("knee_front_r", on={"y": BH}), fx("shin_low_r", on={"y": BH}), fx("palm_r", at=[46, BH, -6]),
           fx("heel_l", at=[-4, 0, None]), fx("ball_l", on="floor")]
KEEP = [fx(p, at="keep") for p in ("knee_front_r", "shin_low_r", "palm_r", "heel_l", "ball_l")]
BODY = ["root3", "trunk", "hip", "hip_abd", "knee", "ankle", "shoulder_r", "shoulder_plane_r", "elbow_r", "wrist_r"]
ZUG = ["root3", "trunk", "hip", "knee", "ankle", "shoulder_r", "elbow_r"]
# Vorgaben = geloeste Werte (FORMAT-Tipp)
P0 = {"root": [0.2, 88.6, 22.3], "trunk": 70, "spine": 2, "neck": 8, "spine_rot": 0,
      "hip_r": 69, "hip_abd_r": -0.5, "knee_r": 90, "ankle_r": -50, "hip_l": 72.4, "hip_abd_l": 16.6, "knee_l": 6, "ankle_l": 4,
      "shoulder_r": 61, "shoulder_plane_r": 5, "elbow_r": 10, "wrist_r": 74}

unten = {"name": "unten",
         "pose": dict(P0, shoulder_l=70, shoulder_plane_l=5, shoulder_rot_l=0, elbow_l=10, wrist_l=0, scap_pro_l=3),
         "fix": SUPPORT, "free": BODY, "hold": 0.3}
oben = {"name": "oben",
        "pose": {"shoulder_l": -35, "shoulder_plane_l": 0, "shoulder_rot_l": 0, "elbow_l": 90, "scap_pro_l": -4},
        "fix": KEEP, "free": ZUG, "hold": 0.4}

d = {"id": "kh-rudern-einarmig", "version": 2, "mirror": False, "asymmetrisch": True,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "ruecken", "cam": "back", "pitch": 35, "titel": "Rücken"}],
     # Bank-Ende x -40: rechter Fuss haengt ueber das Ende (sonst im Polster)
     "props": [{"type": "floor", "cx": 10, "w": 220, "d": 140}, {"type": "bench", "x": [-40, 70], "height": BH, "w": 30},
               {"type": "dumbbell", "attach": "grip_l", "axis": [1, 0, 0]}],
     "hands": {"l": "fist"},
     "keyframes": [unten, oben], "end_keyframe": "oben",
     "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.0, "typ": "exzentrisch"}],
     "phasen": {"unten": {"titel": "Unten", "sr": "Ein Knie und eine Hand stützen auf der Bank, der Rücken ist gerade und fast waagerecht. Der andere Arm hängt mit der Kurzhantel fast gestreckt unter der Schulter."},
                "oben": {"titel": "Oben", "sr": "Die Hantel ist an der Hüfte, der Ellbogen ist nah am Körper über den Rücken hinaus gezogen. Der Oberkörper bleibt ruhig."}},
     "cues": [{"phase": "unten", "offset": 0.0, "text": "Rücken bleibt waagerecht.", "wdh": "erste"},
              {"phase": "oben", "offset": -0.4, "text": "Ellbogen zur Hüfte.", "wdh": "erste"},
              {"phase": "oben", "offset": 0.1, "text": "Langsam ablassen.", "wdh": "jede"}],
     "pfeile": [{"point": "grip_l", "von": "unten", "nach": "oben", "offset": [14, 0, 0], "views": ["seite"]}],
     "fehler": [
         {"id": "oberkoerper-dreht", "titel": "Oberkörper dreht auf", "text": "Schultern bleiben waagerecht, Rumpf fest.",
          "marker": {"point": "upper_back", "r": 9, "views": ["ruecken"], "kf": ["oben"]},
          # spine_rot negativ oeffnet zur Zugseite; trunk bleibt fest (sonst kippt der Loeser den Rumpf)
          "keyframes": {"oben": {"pose": {"spine_rot": -20}, "fix": KEEP,
                                 "free": ["root3", "hip", "hip_abd", "knee", "ankle", "shoulder_r", "shoulder_plane_r", "elbow_r"]}}},
         {"id": "ruecken-rund", "titel": "Rücken wird rund", "text": "Halte den Rücken gerade, Blick zum Boden.",
          "marker": {"point": "upper_back", "r": 9, "views": ["seite"], "kf": ["unten", "oben"]},
          "keyframes": {"unten": {"pose": {"spine": 28}, "fix": SUPPORT, "free": BODY},
                        "oben": {"pose": {"spine": 28}, "fix": KEEP, "free": ZUG}}}]}

if __name__ == "__main__":
    write(d)
    check("kh-rudern-einarmig", os.environ.get("OK") == "1")
