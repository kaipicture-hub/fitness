"""P23 / hip-thrust-einbeinig (Opus-Normentwurf R3 + Rig-Paket, Eichpose): wie Eichpose hip-thrust (p17), Standbein links
(kameranah), Spielbein rechts angewinkelt. Asymmetrisch, mirror:false. Fehler becken-kippt ueber den Rig-Parameter pelvis_rot."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

BH, BX1 = 43, -40                                   # Bankhoehe, Bankkante in x
SB = {"point": "shoulder_blade", "at": [-45, BH, None]}
SBK = {"point": "shoulder_blade", "at": "keep"}
HAND = [{"point": "palm_l", "to": "hip_front", "offset": [2, 4, 15]}, {"point": "palm_r", "to": "hip_front", "offset": [2, 4, -15]}]
FEET = [{"point": "heel_l", "at": [42, 0, None]}, {"point": "ball_l", "on": "floor"}]
KEEPF = [{"point": "heel_l", "at": "keep"}, {"point": "ball_l", "at": "keep"}]
LINIE = [{"point": "root", "line": ["knee_l", "upper_back"]}]
FREE = ["root3", "trunk", "spine", "neck", "hip_l", "hip_abd_l", "knee_l", "ankle_l", "arm"]
ARMS = {f"{k}_{s}": v for s in "lr" for k, v in
        (("shoulder", -30), ("shoulder_plane", 30), ("shoulder_rot", 0), ("elbow", 90), ("wrist", 0))}
SPIEL = {"hip_r": 95, "hip_abd_r": 3, "hip_rot_r": 0, "knee_r": 95, "ankle_r": 0}      # in allen Keyframes gleich
# becken-kippt: Spielbein gegen die Beckendrehung nachgefuehrt, damit es im Raum ruhig bleibt (nur hip_abd_r/hip_rot_r)
KIPP = {"pelvis_rot": 15, "spine_rot": -15, "hip_abd_r": -12, "hip_rot_r": 0}

unten = {"name": "unten",
         "pose": dict(ARMS, **SPIEL, root=[0, 18, 0], trunk=-46, spine=2, neck=10, hip_l=84, hip_abd_l=3, knee_l=104, ankle_l=-24),
         "fix": [SB] + FEET + HAND, "free": FREE, "hold": 0.3}
oben = {"name": "oben", "pose": dict(ARMS, **SPIEL, trunk=-90, spine=2, neck=6, hip_l=0, knee_l=92, ankle_l=0),
        "fix": [SBK] + KEEPF + HAND + LINIE, "free": FREE, "hold": 1.0}

d = {"id": "hip-thrust-einbeinig", "version": 2, "mirror": False, "asymmetrisch": True,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "front", "cam": "front", "pitch": 20, "titel": "Front (Fußende)"}],
     "props": [{"type": "floor", "cx": 0, "w": 240, "d": 120},
               {"type": "bench", "x": [-120, BX1], "height": BH, "w": 40}],
     "hands": {"both": "fist"},
     "keyframes": [unten, oben], "end_keyframe": "oben",
     "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.0, "typ": "exzentrisch"}],
     "phasen": {"unten": {"titel": "Unten", "sr": "Die Schulterblätter liegen an der Bankkante, der linke Fuß steht flach, das rechte Bein ist angewinkelt in der Luft, das Gesäß ist knapp über dem Boden, die Hände liegen am Becken."},
                "oben": {"titel": "Oben", "sr": "Die Hüfte ist oben und waagerecht, Schultern, Hüfte und Knie des Standbeins bilden eine Linie, das Schienbein steht etwa senkrecht."}},
     "cues": [{"phase": "unten", "offset": 0.0, "text": "Kinn zur Brust.", "wdh": "erste"},
              {"phase": "oben", "offset": -0.4, "text": "Ferse drücken.", "wdh": "erste"},
              {"phase": "oben", "offset": 0.1, "text": "Becken bleibt waagerecht.", "wdh": "jede"}],
     "pfeile": [{"point": "root", "von": "unten", "nach": "oben", "offset": [0, -6, 0], "trim": 0.04, "views": ["seite"]},
                {"point": "root", "von": "unten", "nach": "oben", "offset": [0, 0, 26], "views": ["front"]}],
     "fehler": [
         {"id": "becken-kippt", "titel": "Hüfte kippt zur Seite",
          "text": "Becken waagerecht halten, Bauch anspannen.",
          "marker": {"point": "hip_r", "r": 8, "views": ["front"], "kf": ["oben"]},
          "keyframes": {"oben": {"pose": KIPP, "fix": [SBK] + KEEPF + HAND,
                                 "free": ["root3", "neck", "hip_l", "hip_abd_l", "hip_rot_l", "knee_l", "ankle_l", "arm"]}}},
         {"id": "hohlkreuz", "titel": "Hohlkreuz oben",
          "text": "Rippen nach unten ziehen, Gesäß statt Rücken arbeiten lassen.",
          "marker": {"point": "waist", "r": 9, "views": ["seite"], "kf": ["oben"]},
          "keyframes": {"oben": {"pose": {"spine": -18, "trunk": -84, "hip_l": 0}, "fix": [SBK] + KEEPF + HAND,
                                 "free": ["root3", "neck", "hip_l", "hip_abd_l", "knee_l", "ankle_l", "arm"]}}}]}

if __name__ == "__main__":
    write(d); check("hip-thrust-einbeinig", os.environ.get("OK") == "1")
