"""P10 / trx-rudern (Eichpose Geraet TRX, Opus-Gate 5).  Neutralgriff z +-20, Anker ueber den Fersen (y AY), Gurtlaenge LG
konstant: Griff = Anker + LG in Richtung Schulter (unten, Arm gestreckt) bzw. Brust (oben).  Koerper gestreckt, Fersen am Boden."""
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
HX, AY, LG, GZ, R = 130.0, 210.0, 117.0, 20.0, 131.5   # R = Abstand Ferse - Brust (chest_mid)


def gurt(x, y):
    """Griffpunkt auf dem Gurtkreis in Richtung (x, y, Griffbreite)."""
    d = (x - HX, y - (AY - 1), GZ - 4)
    n = math.sqrt(sum(v * v for v in d))
    return [round(HX + d[0] * LG / n, 1), round(AY - 1 + d[1] * LG / n, 1), GZ]


def brust(grad, r=R):
    a = math.radians(grad)
    return [round(HX - r * math.cos(a), 1), round(r * math.sin(a), 1), None]


HH, RS, AS = 22, 126.3, 56   # Opus-Gate 6: huefte-haengt oben - Hueftknick, Abstand Ferse-Brust bei diesem Knick (gemessen), Brustwinkel


PROPS = [{"type": "floor", "cx": 70, "w": 270, "d": 130}, {"type": "trx", "anker": [HX, AY]}]
G_U, G_O = gurt(11.0, 74.0), gurt(*brust(57.4)[:2])
HEEL = {"point": "heel_l", "at": [HX, 0, None]}
FUSS = [{"point": "heel_l", "at": "keep"}]
BODY = {"hip_l": 0, "knee_l": 3, "ankle_l": 8, "neck": 0, "spine": 0, "wrist_l": 0, "hip_abd_l": 0, "scap_elev_l": 0}
FREE = ["root", "trunk", "shoulder", "shoulder_plane", "shoulder_rot"]
ARM = ["root", "trunk", "shoulder", "shoulder_plane", "shoulder_rot", "elbow"]
unten = {"name": "unten", "pose": dict(BODY, root=[50, 48], trunk=-58, shoulder_l=70, shoulder_plane_l=15, shoulder_rot_l=0, elbow_l=8, scap_pro_l=2),
         "fix": [{"point": "grip_l", "at": G_U}, HEEL], "free": FREE, "hold": 0.3}
oben = {"name": "oben", "pose": dict(BODY, trunk=-40, shoulder_l=-30, shoulder_plane_l=-45, shoulder_rot_l=-6, elbow_l=130, scap_pro_l=-3),
        "fix": [{"point": "grip_l", "at": G_O}] + FUSS + [{"point": "chest_mid", "at": brust(57.4)}, {"point": "elbow_l", "at": [None, None, 27.0]}],
        "free": ARM, "hold": 0.4}
d = {"id": "trx-rudern", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "ruecken", "cam": "back", "pitch": 26, "titel": "Rücken"}],
     "props": PROPS, "keyframes": [unten, oben],
     "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.2, "typ": "exzentrisch"}],
     "end_keyframe": "oben",
     "phasen": {"unten": {"titel": "Unten", "sr": "Zurückgelehnt in den TRX-Schlingen, Körper eine Linie, Fersen am Boden, Arme fast gestreckt."},
                "oben": {"titel": "Oben", "sr": "Griffe an der Brust, Ellbogen nah am Körper, Schulterblätter zusammen, Körper bleibt eine Linie."}},
     "cues": [{"phase": "unten", "offset": 0, "text": "Körper in einer Linie.", "wdh": "erste"},
              {"phase": "oben", "offset": -0.4, "text": "Griffe zur Brust.", "wdh": "erste"}],
     "pfeile": [{"point": "chest", "von": "unten", "nach": "oben", "offset": [0, 10, 0], "views": ["seite"]}],
     "fehler": [
        {"id": "huefte-haengt", "titel": "Hüfte hängt durch", "text": "Po anspannen, Körper bleibt eine Linie.",
         "marker": {"point": "root", "r": 10, "views": ["seite"], "kf": ["oben"]},
         # Opus-Gate 6: wie Basis oben (Griffe an der Brust, Ellbogen hinter dem Rumpf), nur die Huefte haengt (alt: Brust 21 cm vor den Griffen, Arme vorn)
         "keyframes": {"oben": {"pose": dict(oben["pose"], hip_l=HH), "free": ARM,
                                "fix": [{"point": "grip_l", "at": gurt(*brust(AS, RS)[:2])}] + FUSS + [{"point": "elbow_l", "at": [None, None, 27.0]}]}}},
        {"id": "halber-weg", "titel": "Nur halber Weg", "text": "Zieh die Brust bis zu den Griffen.",
         "marker": {"point": "chest", "r": 13, "views": ["seite"], "kf": ["oben"]},
         "keyframes": {"oben": {"pose": {"trunk": -52, "shoulder_l": 55, "shoulder_plane_l": -7, "shoulder_rot_l": -18, "elbow_l": 69, "scap_pro_l": 0},
                                "fix": [{"point": "grip_l", "at": gurt(*brust(43)[:2])}] + FUSS + [{"point": "chest_mid", "at": brust(43)}], "free": ARM}}}]}
if __name__ == "__main__":
    write(d); check("trx-rudern", os.environ.get("OK") == "1")
