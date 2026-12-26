"""P13 / tuerrahmen-rudern (Opus-Normfreigabe 26.12.2026, Eichpose): einarmig links an der Innenseite der Zarge,
Fersen in der Tueroeffnung auf Hoehe der Zarge, rechte Hand am Bauch (mirror:false, asymmetrisch)."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

DX, ZB = 40, 45                               # Zarge: Vorderkante x, Innenflaeche z
GRIP = {"point": "grip_l", "at": [DX + 5, 112, 44.2]}
FEET = [{"point": "heel_l", "at": [45, 0, None]}, {"point": "ball_l", "on": "floor"},
        {"point": "heel_r", "on": "floor"}, {"point": "ball_r", "on": "floor"}]
KEEP = [{"point": p, "at": "keep"} for p in ("grip_l", "heel_l", "ball_l", "heel_r", "ball_r")]
BRUST = {"point": "chest_mid", "at": [34, None, None]}
# Freier rechter Arm: feste Winkel (Hand am Bauch, relativ zum Rumpf). Kein "to"-Fixpunkt: die zweite Loeserstufe
# loest bei mirror:false beide Arme und zoege die Zughand zur Vorgabe zurueck.
LEGS = {f"{k}_{s}": v for s in "lr" for k, v in {"hip": 0, "hip_abd": 3, "hip_rot": 0, "knee": 3, "ankle": -26}.items()}
RARM = {"shoulder_r": -33, "shoulder_plane_r": -6, "shoulder_rot_r": 25, "elbow_r": 109, "wrist_r": -9,
        "scap_elev_r": 0, "scap_pro_r": 0}
FREE = ["root", "root3", "trunk", "shoulder_l", "shoulder_plane_l", "shoulder_rot_l", "elbow_l", "ankle"]
OHNE_ELLBOGEN = [f for f in FREE if f != "elbow_l"]

lang = {"name": "lang",
        "pose": dict(LEGS, **RARM, root=[10, 86, 26], trunk=-25, spine=0, neck=0, shoulder_l=62, shoulder_plane_l=5,
                     shoulder_rot_l=-10, elbow_l=8, wrist_l=0, scap_pro_l=3, scap_elev_l=0),
        "fix": [GRIP] + FEET, "free": OHNE_ELLBOGEN, "hold": 0.3}
zug = {"name": "zug",
       "pose": {"trunk": -18, "shoulder_l": -35, "shoulder_plane_l": -10, "shoulder_rot_l": -20, "elbow_l": 105,
                "scap_pro_l": -3},
       "fix": KEEP + [BRUST], "free": FREE, "hold": 0.4}

d = {"id": "tuerrahmen-rudern", "version": 2, "mirror": False, "asymmetrisch": True,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
               {"id": "ruecken", "cam": "back", "pitch": 14, "titel": "Rücken"}],
     "props": [{"type": "floor", "cx": 0, "w": 220, "d": 140},
               {"type": "wand_tuerrahmen", "x": DX, "variante": "tuer", "zb": ZB,
                "pfosten_opacity_by_view": {"seite": 0.3}}],
     "keyframes": [lang, zug], "end_keyframe": "zug",
     "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.0, "typ": "exzentrisch"}],
     "phasen": {"lang": {"titel": "Lang", "sr": "Eine Hand greift die Innenseite der Zarge, der Arm ist fast gestreckt, der Körper lehnt als eine Linie zurück. Die freie Hand liegt am Bauch."},
                "zug": {"titel": "Zug", "sr": "Die Brust ist zum Rahmen gezogen, der Ellbogen führt nah am Körper nach hinten."}},
     "cues": [{"phase": "lang", "offset": 0.0, "text": "Körper in einer Linie.", "wdh": "erste"},
              {"phase": "zug", "offset": -0.4, "text": "Brust zum Rahmen.", "wdh": "erste"},
              {"phase": "zug", "offset": 0.1, "text": "Langsam zurück.", "wdh": "jede"}],
     "pfeile": [{"point": "chest_mid", "von": "lang", "nach": "zug", "offset": [0, 14, 0], "views": ["seite"]}],
     "fehler": [
         {"id": "huefte-haengt", "titel": "Hüfte hängt durch", "text": "Bauch und Gesäß anspannen, Körper bleibt eine Linie.",
          "marker": {"point": "root", "r": 10, "views": ["seite"], "kf": ["zug"]},
          "keyframes": {"zug": {"pose": {"hip_l": 24, "hip_r": 24, "trunk": 7, "shoulder_l": -24, "elbow_l": 115}, "fix": KEEP, "free": OHNE_ELLBOGEN}}},
         {"id": "schultern-hoch", "titel": "Schultern hochgezogen", "text": "Zieh die Schulter nach hinten unten.",
          "marker": {"point": "shoulder_top_l", "r": 7, "views": ["ruecken"], "kf": ["zug"],
                     "offset_by_view": {"ruecken": [-8, -3]}},   # Opus Gate 8: Marker seitlich, Nacken-Schulter-Linie frei
          "keyframes": {"zug": {"pose": {"scap_elev_l": 6}, "fix": KEEP + [BRUST], "free": FREE}}}]}

if __name__ == "__main__":
    write(d); check("tuerrahmen-rudern", os.environ.get("OK") == "1")
