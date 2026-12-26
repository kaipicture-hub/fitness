"""P11 / liegestuetz-erhoeht (Opus-Gate 6, Familie 1): Kopie der Liegestuetz-Vorlage (Anpassung 'erhoeht') mit Bank
als Handauflage.  Haende auf der Bank (Oberseite BH), Fuesse am Boden, Ellbogen nach hinten-aussen."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

BH = 43                                   # Bankoberseite (Norm Haende 38-80 cm)
TOE, PX, PZ, CY = -96.0, 11, 24, 52       # Fussspitze x, Hand x/z, Brusthoehe an der Umkehr
PROPS = [{"type": "floor", "cx": -30, "w": 230, "d": 120},
         {"type": "bench", "quer": True, "x": [1, 31], "height": BH, "w": 110}]
ON = {"point": "fingertip_l", "on": {"y": BH}}
KEEP = [{"point": "toe_tip_l", "at": "keep"}, {"point": "palm_l", "at": "keep"}, ON]
FARM = {"segment": "farm_l", "dir": [0, -1, 0], "weight": 0.25}


def brust(y):
    return KEEP + [{"point": "chest_mid", "on": {"y": y}}, FARM]


oben = {"name": "oben",
        "pose": {"root": [-22, 74], "trunk": 52, "hip_l": 0, "knee_l": 0, "ankle_l": 12, "neck": 3,
                 "shoulder_l": 72, "shoulder_plane_l": 20, "elbow_l": 3, "wrist_l": 90, "scap_pro_l": 3},
        "fix": [{"point": "toe_tip_l", "at": [TOE, 0, None]}, {"point": "palm_l", "at": [PX, BH, PZ]}, ON],
        "free": ["root", "trunk", "shoulder", "shoulder_plane", "shoulder_rot", "wrist", "ankle"], "hold": 0.25}
unten = {"name": "unten", "pose": {"trunk": 72, "shoulder_plane_l": 104, "elbow_l": 95, "scap_pro_l": -2},
         "fix": brust(CY), "free": ["root", "trunk", "arm", "ankle"], "hold": 0.15}

d = {"id": "liegestuetz-erhoeht", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "front", "cam": "front", "pitch": 58, "titel": "Front (Kopfende)"}],
     "props": PROPS, "keyframes": [oben, unten],
     "tempo": [{"dauer": 2.0, "typ": "exzentrisch"}, {"dauer": 1.0, "typ": "konzentrisch"}],
     "end_keyframe": "unten",
     "phasen": {"oben": {"titel": "Oben", "sr": "Hände schulterbreit auf der Bank, Arme gestreckt, der Körper bildet eine gerade Linie von Kopf bis Ferse."},
                "unten": {"titel": "Unten", "sr": "Brust etwa eine Faustbreite über der Bank, Ellbogen etwa 45 Grad schräg am Körper."}},
     "cues": [{"phase": "oben", "offset": 0.0, "text": "Körper bleibt eine Linie.", "wdh": "erste"},
              {"phase": "unten", "offset": -0.5, "text": "Brust zur Kante.", "wdh": "erste"},
              {"phase": "unten", "offset": 0.1, "text": "Und hoch drücken.", "wdh": "jede"}],
     "pfeile": [{"point": "shoulder_blade", "von": "oben", "nach": "unten", "offset": [0, 16, 0], "beide_enden": True, "views": ["seite"]},
                {"point": "elbow_l", "von": "oben", "nach": "unten", "offset": [0, 0, 8], "views": ["front"]}],
     "fehler": [
         {"id": "huefte-haengt", "titel": "Hüfte hängt durch", "text": "Gesäß und Bauch anspannen, Hüfte auf einer Linie mit Schultern.",
          "marker": {"point": "root", "r": 13, "views": ["seite"], "kf": ["oben", "unten"]},
          "keyframes": {"oben": {"pose": {"hip_l": -12, "spine": -9, "shoulder_l": 45}},
                        "unten": {"pose": {"hip_l": -13, "spine": -10, "shoulder_plane_l": 125}, "fix": brust(CY + 1)}}},
         {"id": "kopf-sackt", "titel": "Kopf sackt nach unten", "text": "Blick leicht vor die Hände, Nacken bleibt lang.",
          "marker": {"point": "head_top", "r": 11, "views": ["seite"], "kf": ["unten"]},
          "keyframes": {"oben": {"pose": {"neck": 20}}, "unten": {"pose": {"neck": 39}}}}]}

if __name__ == "__main__":
    write(d); check("liegestuetz-erhoeht", os.environ.get("OK") == "1")
