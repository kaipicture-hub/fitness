"""P17 / hip-thrust (Opus-Normentwurf 27.12.2026, Eichpose): Koerpergewicht, Schulterblaetter auf der Bankkante,
Fuesse flach am Boden, Haende am Becken (mirror)."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

BH, BX1 = 43, -40                                   # Bankhoehe, Bankkante in x
SB = {"point": "shoulder_blade", "at": [-45, BH, None]}
SBK = {"point": "shoulder_blade", "at": "keep"}
HAND = [{"point": "palm_l", "to": "hip_front", "offset": [2, 4, 15]}]


def feet(x):
    return [{"point": "heel_l", "at": [x, 0, None]}, {"point": "ball_l", "on": "floor"}]


KEEPF = [{"point": "heel_l", "at": "keep"}, {"point": "ball_l", "at": "keep"}]
LINIE = [{"point": "root", "line": ["knee_l", "upper_back"]}]
FREE = ["root", "trunk", "spine", "neck", "leg", "arm"]
ARMS = {"shoulder_l": -30, "shoulder_plane_l": 29, "shoulder_rot_l": -8, "elbow_l": 92, "wrist_l": 0}

unten = {"name": "unten",
         "pose": dict(ARMS, root=[-7, 19], trunk=-47, spine=1, neck=10, hip_l=83, hip_abd_l=3, knee_l=104, ankle_l=-26),
         "fix": [SB] + feet(42) + HAND, "free": FREE, "hold": 0.3}
oben = {"name": "oben", "pose": dict(ARMS, trunk=-86, spine=9, neck=6, hip_l=11, hip_abd_l=2, knee_l=94, ankle_l=-2),
        "fix": [SBK] + KEEPF + HAND + LINIE, "free": FREE, "hold": 1.0}

d = {"id": "hip-thrust", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "front", "cam": "front", "pitch": 20, "titel": "Front (Fußende)"}],
     "props": [{"type": "floor", "cx": 0, "w": 240, "d": 120},
               {"type": "bench", "x": [-120, BX1], "height": BH, "w": 40}],
     "hands": {"both": "fist"},
     "keyframes": [unten, oben], "end_keyframe": "oben",
     "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.0, "typ": "exzentrisch"}],
     "phasen": {"unten": {"titel": "Unten", "sr": "Die Schulterblätter liegen an der Bankkante, die Knie sind gebeugt, die Füße stehen hüftbreit flach, das Gesäß ist knapp über dem Boden, die Hände liegen am Becken."},
                "oben": {"titel": "Oben", "sr": "Die Hüfte ist oben, Schultern, Hüfte und Knie bilden eine Linie, die Schienbeine stehen etwa senkrecht."}},
     "cues": [{"phase": "unten", "offset": 0.0, "text": "Kinn zur Brust.", "wdh": "erste"},
              {"phase": "oben", "offset": -0.4, "text": "Hüfte bis zur Linie.", "wdh": "erste"},
              {"phase": "oben", "offset": 0.1, "text": "Gesäß fest anspannen.", "wdh": "jede"}],
     "pfeile": [{"point": "root", "von": "unten", "nach": "oben", "offset": [0, -6, 0], "trim": 0.04, "views": ["seite"]},
                {"point": "root", "von": "unten", "nach": "oben", "offset": [0, 0, 26], "views": ["front"]}],
     "fehler": [
         {"id": "huefte-nicht-oben", "titel": "Hüfte nicht ganz oben",
          "text": "Heb, bis Rumpf und Oberschenkel waagerecht liegen.",
          "marker": {"point": "root", "r": 9, "views": ["seite"], "kf": ["oben"]},
          "keyframes": {"oben": {"pose": {"trunk": -68, "hip_l": 36}, "fix": [SBK] + KEEPF + HAND,   # Gate 9: deutlicher, Vorgabe 36 -> geloest 43, Rand zur Norm 45 (vorher -70/32; Huefte 35 statt 37-39 cm, Basis 46)
                                 "free": ["root", "spine", "neck", "leg", "arm"]}}},
         {"id": "hohlkreuz", "titel": "Hohlkreuz oben",
          "text": "Rippen nach unten ziehen, Gesäß statt Rücken arbeiten lassen.",
          "marker": {"point": "waist", "r": 9, "views": ["seite"], "kf": ["oben"]},
          "keyframes": {"oben": {"pose": {"spine": -18, "trunk": -84, "hip_l": 0}, "fix": [SBK] + KEEPF + HAND,
                                 "free": ["root", "neck", "leg", "arm"]}}},
         {"id": "fuesse-vorn", "titel": "Füße zu weit vorn",
          "text": "Rück die Füße näher, Schienbeine am Ende senkrecht.",
          "marker": {"point": "heel_l", "r": 8, "views": ["seite"], "kf": ["oben"]},
          "keyframes": {"unten": {"pose": {"knee_l": 60, "hip_l": 60}, "fix": [SB] + feet(62) + HAND, "free": FREE},
                        "oben": {"pose": {"knee_l": 65, "hip_l": 0, "ankle_l": -26},
                                 "fix": [SBK] + KEEPF + HAND + LINIE, "free": FREE}}}]}

if __name__ == "__main__":
    write(d); check("hip-thrust", os.environ.get("OK") == "1")
