"""P8 / umgekehrtes-rudern (Eichpose umgekehrtes-rudern, Opus-Gate 4 Punkt 4).
Obergriff z +-26 an fester Stange, Fersen am Boden, Koerper gestreckt.  Startwerte aus FK-Probe (§9.2.2)."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
BX, BY, GZ, HX = 70.0, 111.0, 26.0, 128.0
ELB = {"point": "elbow_l", "at": [43.5, None, 30.5]}   # oben: Ellbogen hinter/unter der Schulter, Bildbreite <= 62
FLOOR = {"type": "floor", "cx": 70, "w": 260, "d": 130}
# feste Stange aus Primitiven: das Requisit "pullbar" hat eine Querstrebe auf Stangenhoehe (S7: steckte im Brustkorb)
BAR = [{"type": "cyl", "at": [BX, BY, 0], "axis": [0, 0, 1], "r": 2.0, "length": 110, "color": "equip", "hub": 1.2}]
for sg in (-1, 1):
    BAR += [{"type": "box", "at": [BX, (BY + 4) / 2, sg * 57], "size": [7, BY + 4, 6], "color": "equip_dark", "layer": "under"},
            {"type": "box", "at": [BX + 8, 1.5, sg * 57], "size": [50, 3, 8], "color": "equip_dark", "layer": "under"}]
GRIP = {"point": "grip_l", "at": [BX, BY, GZ]}
HEEL = {"point": "heel_l", "at": [HX, 0, None]}
KEEP = [{"point": "grip_l", "at": "keep"}, {"point": "heel_l", "at": "keep"}]
BODY = {"hip_l": 0, "knee_l": 3, "ankle_l": 8, "neck": 0, "spine": 0, "wrist_l": 0, "hip_abd_l": 0, "scap_elev_l": 0}
FREE = ["root", "trunk", "shoulder", "shoulder_plane", "shoulder_rot"]
# unten: Arme gestreckt (Ellbogen fest), Rumpfneigung frei
unten = {"name": "unten", "pose": dict(BODY, root=[70, 30], trunk=-70, shoulder_l=65, shoulder_plane_l=15, shoulder_rot_l=0, elbow_l=8, scap_pro_l=2),
         "fix": [GRIP, HEEL], "free": FREE, "hold": 0.3}
# oben: Rumpfneigung fest (Brust an der Stange), Arm frei; IK-Zweig: Schulter in Extension, Ellbogen unter dem Rumpf
oben = {"name": "oben", "pose": dict(BODY, trunk=-35.5, shoulder_l=-48, shoulder_plane_l=-29, shoulder_rot_l=-6, elbow_l=130, scap_pro_l=-3),
        "fix": KEEP + [ELB], "free": ["root", "trunk", "shoulder", "shoulder_plane", "shoulder_rot", "elbow"], "hold": 0.4}
d = {"id": "umgekehrtes-rudern", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "ruecken", "cam": "back", "pitch": 18, "titel": "Rücken"}],
     "props": [FLOOR] + BAR, "keyframes": [unten, oben],
     "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.2, "typ": "exzentrisch"}],
     "end_keyframe": "oben",
     "phasen": {"unten": {"titel": "Unten", "sr": "Im Schräghang unter der Stange, Körper eine Linie, Fersen am Boden, Arme fast gestreckt."},
                "oben": {"titel": "Oben", "sr": "Brust an der Stange, Ellbogen nach hinten unten, Schulterblätter zusammen, Körper bleibt eine Linie."}},
     "cues": [{"phase": "unten", "offset": 0, "text": "Körper in einer Linie.", "wdh": "erste"},
              {"phase": "oben", "offset": -0.4, "text": "Brust zur Stange.", "wdh": "erste"}],
     "pfeile": [{"point": "chest", "von": "unten", "nach": "oben", "offset": [0, 10, 0], "views": ["seite"]}],
     "fehler": [
        {"id": "huefte-haengt", "titel": "Hüfte hängt durch", "text": "Po anspannen, Körper bleibt eine Linie.",
         "marker": {"point": "root", "r": 13, "views": ["seite"], "kf": ["oben"]},
         "keyframes": {"oben": {"pose": {"hip_l": 26, "trunk": -20, "shoulder_l": -43, "shoulder_plane_l": -42}, "fix": KEEP + [ELB],
                                "free": ["root", "trunk", "shoulder", "shoulder_plane", "shoulder_rot", "elbow"]}}},
        {"id": "halber-weg", "titel": "Nur halber Weg", "text": "Zieh die Brust bis an die Stange.",
         "marker": {"point": "chest", "r": 13, "views": ["seite"], "kf": ["oben"]},
         "keyframes": {"oben": {"pose": {"trunk": -55, "shoulder_l": 42, "shoulder_plane_l": -7, "shoulder_rot_l": -18, "elbow_l": 36, "scap_pro_l": 0}, "fix": KEEP}}}]}
if __name__ == "__main__":
    write(d); check("umgekehrtes-rudern", os.environ.get("OK") == "1")
