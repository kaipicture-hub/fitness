"""P12 / sitz-steh (Opus-Normfreigabe 26.12.2026, Eichpose Muster kniebeuge): Stand vor dem Stuhl, Arme an der Brust
(Darstellung 'verschraenkt'); Umkehr = Gesaess kurz auf der Sitzflaeche.  Startwerte: opus_normen_3fam/probe/p_sitzsteh.py."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

SH = 46                      # Sitzhoehe (Steckbrief 44-48)
SX, BOXX = -36, -50          # Gesaess x (8 cm hinter der Vorderkante), Sitzplatte Mitte x
TZ = 16.6                    # Zehen-z (aus dem Stand: hip_abd 1, hip_rot -3)
PROPS = [{"type": "floor", "cx": -10, "w": 200, "d": 120},
         {"type": "box", "at": [BOXX, SH - 2, 0], "size": [40, 4, 40], "color": "equip_light"},
         {"type": "box", "at": [BOXX - 2, (SH - 4) // 2, 0], "size": [34, SH - 4, 34], "color": "equip"}]

SEAT = {"point": "seat", "at": [SX, SH, None]}
FEET = [{"point": "heel_l", "at": [0, 0, None]}, {"point": "ball_l", "on": "floor"}]
KEEP = [{"point": "heel_l", "at": "keep"}, {"point": "ball_l", "at": "keep"}]
BRUST = [{"point": "palm_l", "to": "chest_mid", "offset": [7, 0, 9]}]
FREE = ["root", "hip", "hip_abd", "hip_rot", "knee", "ankle", "arm"]     # Rumpf bewusst nicht frei


def knie(dz):                # Kniespur: z relativ zur Zehe
    return {"point": "knee_l", "at": [None, None, TZ + dz]}


# Vorgaben = geloeste Werte (--report)
ARMS = {"shoulder_l": -13, "shoulder_plane_l": 17, "shoulder_rot_l": 20, "elbow_l": 141, "wrist_l": -1}
stand = {"name": "stand",
         "pose": dict(ARMS, root=[2, 93], trunk=2, spine=0, neck=2, hip_l=2, hip_abd_l=1, hip_rot_l=-3, knee_l=3, ankle_l=2),
         "fix": FEET + BRUST, "free": ["root", "trunk", "hip", "knee", "ankle", "arm"], "hold": 0.3}
sitz = {"name": "sitz",
        "pose": dict(ARMS, root=[-26, 51], trunk=28, spine=2, neck=-4, hip_l=115, hip_abd_l=4, hip_rot_l=-4, knee_l=105, ankle_l=18,
                     shoulder_l=-9, shoulder_plane_l=19, shoulder_rot_l=22, elbow_l=144, wrist_l=0),
        "fix": KEEP + [SEAT, knie(-2)] + BRUST, "free": FREE, "hold": 0.2}

d = {"id": "sitz-steh", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "front", "cam": "front", "pitch": 6, "titel": "Front"}],
     "props": PROPS, "keyframes": [stand, sitz], "end_keyframe": "sitz",
     "tempo": [{"dauer": 3.0, "typ": "exzentrisch"}, {"dauer": 1.0, "typ": "konzentrisch"}],   # Opus Gate 8: = descriptions (3 s ab, 1 s auf)
     "phasen": {"stand": {"titel": "Stand", "sr": "Aufrecht vor dem Stuhl, Füße hüftbreit, Arme vor der Brust verschränkt, Hüfte und Knie gestreckt."},
                "sitz": {"titel": "Sitz", "sr": "Gesäß berührt kurz die Sitzfläche, Oberkörper leicht vorgebeugt, Knie über den Füßen."}},
     "cues": [{"phase": "stand", "offset": 0.0, "text": "Oben ganz aufrichten.", "wdh": "erste"},
              {"phase": "sitz", "offset": -0.6, "text": "Langsam setzen.", "wdh": "erste"},
              {"phase": "sitz", "offset": 0.1, "text": "Füße in den Boden.", "wdh": "jede"}],
     "pfeile": [{"point": "root", "von": "stand", "nach": "sitz", "offset": [-6, 0, 16], "beide_enden": True, "views": ["seite"]}],
     "fehler": [
         {"id": "knie-innen", "titel": "Knie fallen nach innen", "text": "Knie in Richtung der Zehen schieben.",
          "marker": {"point": "knee_l", "r": 7, "views": ["front"], "kf": ["sitz"], "offset_by_view": {"front": [22, -4]}},
          "keyframes": {"sitz": {"pose": {"hip_rot_l": 24, "hip_abd_l": -8}, "fix": KEEP + [SEAT, knie(-7.5)] + BRUST, "free": FREE}}},
         {"id": "plumpsen", "titel": "Plumpsen auf den Stuhl", "text": "Gesäß in etwa 3 s kontrolliert absenken.",
          "marker": {"point": "seat", "r": 10, "views": ["seite"], "kf": ["sitz"]},
          "keyframes": {"sitz": {"pose": {"trunk": -6, "hip_l": 80},
                                 "fix": KEEP + [{"point": "seat", "on": {"y": SH}}, knie(-2)] + BRUST, "free": FREE}}}],
     "anpassungen": [
         {"id": "haende", "titel": "Mit den Händen abdrücken", "text": "An den Oberschenkeln abdrücken, solange das Aufstehen schwerfällt.",
          "marke": {"point": "palm_l", "kf": "sitz"},
          "keyframes": {"sitz": {"pose": {"root": [-26, 50], "trunk": 32, "hip_l": 120, "knee_l": 107, "ankle_l": 19,
                                          "shoulder_l": 5, "shoulder_plane_l": 12, "shoulder_rot_l": 13, "elbow_l": 110, "wrist_l": 23},
                                 "fix": KEEP + [SEAT, knie(-2.5), {"point": "palm_l", "to": "thigh_top_l", "offset": [14, 1, 0]}],
                                 "free": FREE}}}]}

if __name__ == "__main__":
    write(d); check("sitz-steh", os.environ.get("OK") == "1")
