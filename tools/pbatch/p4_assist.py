"""P4 / klimmzug-assist-maschine (Eichpose Familie klimmzug-assist; Knie auf Polster per attach)."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
GY, GZ, GX = 205.0, 30.0, 8.0
M = {"type": "assist_maschine", "griff_y": GY, "griff_x": GX, "breite": 2 * GZ, "stack_x": 82}  # Opus-Gate 2: 72 -> 82, Knie in fehler:schwung/oben (x 59) stak 5 cm in der Stapelfront (x 59)
props = [{"type": "floor", "cx": 0, "w": 230, "d": 140}, M]
G = {"point": "grip_l", "at": [GX, GY, GZ]}
FREE = ["root", "trunk", "neck", "leg", "arm"]
K = lambda **p: dict({"hip_l": 4, "knee_l": 90, "ankle_l": 0, "hip_abd_l": 0}, **p)
d = {"id": "klimmzug-assist-maschine", "version": 2,
     "views": [{"id": "ruecken", "cam": "back", "pitch": 4, "titel": "Rücken"}, {"id": "seite", "cam": "side", "yaw": 0, "pitch": 8, "titel": "Seite"}],
     "props": props,
     "keyframes": [
        {"name": "haengen", "pose": K(root=[0, 112], trunk=-4, neck=-4, shoulder_l=170, shoulder_plane_l=95, elbow_l=10, scap_elev_l=0), "fix": [G], "free": FREE, "hold": 0.3},
        {"name": "oben", "pose": K(trunk=-6, neck=-8, shoulder_l=47, shoulder_plane_l=42, shoulder_rot_l=-31, elbow_l=123, scap_elev_l=-3, scap_pro_l=-2),
         "fix": [{"point": "grip_l", "at": "keep"}, {"point": "chin", "at": [None, GY + 4, None]}, {"segment": "farm_l", "dir": [None, None, 0], "weight": 0.8}], "free": ["root", "neck", "leg", "arm"], "hold": 0.4}],
     "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.4, "typ": "exzentrisch"}], "end_keyframe": "oben"}
if os.environ.get("PTS"):
    d["phasen"] = {}
    for k, v in pts(d, ["root", "chin", "grip_l", "knee_l", "shoulder_l", "face", "heel_l"]).items(): print(k, v)
else:
    d["phasen"] = {"haengen": {"titel": "Hang", "sr": "Knie auf dem Polster, Arme fast gestreckt, Schultern aktiv nach unten, Rumpf aufrecht."},
                   "oben": {"titel": "Oben", "sr": "Kinn auf Griffhöhe oder darüber, Ellbogen zu den Rippen, Rumpf ruhig."}}
    d["cues"] = [{"phase": "haengen", "offset": 0, "text": "Schultern nach unten.", "wdh": "erste"}, {"phase": "oben", "offset": -0.4, "text": "Ellbogen zu den Rippen.", "wdh": "erste"}]
    d["pfeile"] = [{"point": "elbow_l", "von": "haengen", "nach": "oben", "offset": [0, 0, 8], "views": ["ruecken"]}, {"point": "chin", "von": "haengen", "nach": "oben", "offset": [12, 0, 0], "views": ["seite"]}]
    d["fehler"] = [
     {"id": "schwung", "titel": "Schwung aus dem Rumpf", "text": "Rumpf bleibt aufrecht: nicht zurückschwingen.",
      "marker": {"point": "waist", "r": 13, "views": ["seite"], "kf": ["oben"]},
      "keyframes": {"oben": {"pose": {"trunk": -42, "neck": -12, "hip_l": 12, "shoulder_l": 47, "shoulder_plane_l": 42, "shoulder_rot_l": -31, "elbow_l": 123},
                             "fix": [{"point": "grip_l", "at": "keep"}, {"segment": "farm_l", "dir": [None, None, 0], "weight": 1.0}], "free": FREE}}},
     {"id": "halber-weg", "titel": "Nur halber Weg", "text": "Zieh, bis das Kinn auf Griffhöhe ist.",
      "marker": {"point": "chin", "r": 11, "views": ["ruecken"], "kf": ["oben"]},
      "keyframes": {"oben": {"pose": {"shoulder_l": 87, "shoulder_plane_l": 35, "shoulder_rot_l": -25, "elbow_l": 95, "neck": 0},
                             "fix": [{"point": "grip_l", "at": "keep"}, {"point": "chin", "at": [None, GY - 18, None]}]}}}]
    write(d); check("klimmzug-assist-maschine", True)
