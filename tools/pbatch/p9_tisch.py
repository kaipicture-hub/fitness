"""P9 / tisch-rudern (Eichpose Geraet Tisch, Opus-Gate 5).  Obergriff z +-26 an der Tischkante, Koerper unter der Platte,
Kopf ausserhalb, Fersen am Boden.  Kante x = BX, Oberseite TY."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
BX, TY, GZ, HX = 30.0, 84.0, 26.0, 133.5
PROPS = [{"type": "floor", "cx": 70, "w": 270, "d": 130}, {"type": "tisch", "x": BX, "hoehe": TY, "laenge": 110, "breite": 92,
                                                    "platte_opacity_by_view": {"ruecken": 0.35}}]   # Opus-Gate 6: Platte in der Kopfendansicht durchscheinend
GRIP = {"point": "grip_l", "at": [BX - 0.5, TY, GZ]}
HEEL = {"point": "heel_l", "at": [HX, 0, None]}
KEEP = [{"point": "grip_l", "at": "keep"}, {"point": "heel_l", "at": "keep"}]
# oben: Brust knapp vor und unter der Kante (Punkt auf dem Kreis um die Ferse)
CHEST = {"point": "chest_mid", "at": [BX, 81.2, None]}
ELB = {"point": "elbow_l", "at": [None, None, 27.5]}   # Abspreizung
BODY = {"hip_l": 0, "knee_l": 3, "ankle_l": 8, "neck": 0, "spine": 0, "wrist_l": -30, "hip_abd_l": 0, "scap_elev_l": 0}
FREE = ["root", "trunk", "shoulder", "shoulder_plane", "shoulder_rot"]
ARM = ["root", "trunk", "shoulder", "shoulder_plane", "shoulder_rot", "elbow"]
unten = {"name": "unten", "pose": dict(BODY, root=[55, 20], trunk=-78, shoulder_l=58, shoulder_plane_l=15, shoulder_rot_l=0, elbow_l=8, scap_pro_l=2),
         "fix": [GRIP, HEEL], "free": FREE, "hold": 0.3}
oben = {"name": "oben", "pose": dict(BODY, trunk=-64, shoulder_l=-20, shoulder_plane_l=-30, shoulder_rot_l=-6, elbow_l=125, scap_pro_l=-3),
        "fix": KEEP + [CHEST, ELB], "free": ARM, "hold": 0.4}
d = {"id": "tisch-rudern", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "ruecken", "cam": "back", "pitch": 26, "titel": "Rücken"}],
     "props": PROPS, "keyframes": [unten, oben],
     "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.2, "typ": "exzentrisch"}],
     "end_keyframe": "oben",
     "phasen": {"unten": {"titel": "Unten", "sr": "Im Hang unter dem Tisch, Hände an der Kante, Körper eine Linie, Fersen am Boden, Arme fast gestreckt."},
                "oben": {"titel": "Oben", "sr": "Brust an der Tischkante, Ellbogen nah am Körper, Schulterblätter zusammen, Körper bleibt eine Linie."}},
     "cues": [{"phase": "unten", "offset": 0, "text": "Körper in einer Linie.", "wdh": "erste"},
              {"phase": "oben", "offset": -0.4, "text": "Brust zur Kante.", "wdh": "erste"}],
     "pfeile": [{"point": "chest", "von": "unten", "nach": "oben", "offset": [0, 10, 0], "views": ["seite"]}],
     "fehler": [
        {"id": "huefte-haengt", "titel": "Hüfte hängt durch", "text": "Po anspannen, Körper bleibt eine Linie.",
         "marker": {"point": "root", "r": 10, "views": ["seite"], "kf": ["oben"]},
         "keyframes": {"oben": {"pose": {"hip_l": 22, "trunk": -45, "shoulder_l": -16, "shoulder_plane_l": -44, "shoulder_rot_l": -26, "elbow_l": 148},
                                # Opus-Gate 6: Ellbogen nicht vor der Rumpflinie, Brust nah an der Kante; nur die Huefte haengt (alt: Arme vorn, +11 cm).
                                # Ellbogen + Ebene vorgegeben: frei liefen sie an den Anschlag (150 / -45), weil Ferse + Kante + Knick den Koerper festlegen.
                                "fix": KEEP, "free": ["root", "trunk", "shoulder", "shoulder_rot"]}}},
        {"id": "halber-weg", "titel": "Nur halber Weg", "text": "Zieh die Brust bis an die Kante.",
         "marker": {"point": "chest", "r": 13, "views": ["seite"], "kf": ["oben"]},
         "keyframes": {"oben": {"pose": {"trunk": -72, "shoulder_l": 33, "shoulder_plane_l": -7, "shoulder_rot_l": -18, "elbow_l": 60, "scap_pro_l": 0}, "fix": KEEP + [{"point": "chest_mid", "at": [BX - 17, 53, None]}], "free": ARM}}}]}
if __name__ == "__main__":
    write(d); check("tisch-rudern", os.environ.get("OK") == "1")
