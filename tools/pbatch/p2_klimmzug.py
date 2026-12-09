"""P2 / klimmzug (Eichpose Familie klimmzug, Rueckansicht Haupt, Seite zweite)."""
import sys, os, copy, json, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
BY, GZ = 215.0, 32.0
OBFREE = ["root", "neck", "leg", "arm"]   # trunk fest (Rumpf -8): sonst kippt der Loeser den Koerper nach hinten
CHIN = 4.0   # Kinn 4 cm ueber der Stange (Norm 0..10)
BAR = {"type": "pullbar", "x": 0, "y": BY, "zb": 62}
props = [{"type": "floor", "cx": 0, "w": 230, "d": 140}, BAR]
GRIP = {"point": "grip_l", "at": [0, BY, GZ]}
d = {"id": "klimmzug", "version": 2,
     "views": [{"id": "ruecken", "cam": "back", "pitch": 4, "titel": "Rücken"},
               {"id": "seite", "cam": "side", "yaw": 0, "pitch": 8, "titel": "Seite"}],
     "props": props,
     "keyframes": [
        {"name": "haengen", "pose": {"root": [0, 110], "trunk": -2, "hip_l": 4, "knee_l": 14, "neck": -4, "shoulder_l": 172,
                                     "shoulder_plane_l": 85, "elbow_l": 8, "scap_elev_l": 0},
         "fix": [GRIP], "free": ["root", "trunk", "neck", "leg", "arm"], "hold": 0.3},
        {"name": "oben", "pose": {"trunk": -6, "hip_l": 8, "knee_l": 40, "neck": -8, "shoulder_l": 47, "shoulder_plane_l": 42, "shoulder_rot_l": -31,
                                  "elbow_l": 123, "scap_elev_l": -3, "scap_pro_l": -2},
         "fix": [{"point": "grip_l", "at": "keep"}, {"point": "chin", "at": [None, BY + CHIN, None]}] + [{"segment": "farm_l", "dir": [None, None, 0], "weight": 0.8}],
         "free": OBFREE, "hold": 0.4}],
     "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.4, "typ": "exzentrisch"}],
     "end_keyframe": "oben",
     "phasen": {"haengen": {"titel": "Hang", "sr": "Hang an der Stange im Obergriff, Arme fast gestreckt, Schultern aktiv nach unten gezogen, Füße schweben."},
                "oben": {"titel": "Oben", "sr": "Kinn über der Stange, Ellbogen zu den Rippen, Schultern unten, Körper ruhig."}},
     "cues": [{"phase": "haengen", "offset": 0, "text": "Schultern nach unten.", "wdh": "erste"},
              {"phase": "oben", "offset": -0.4, "text": "Ellbogen zu den Rippen.", "wdh": "erste"},
              {"phase": "oben", "offset": 0.1, "text": "Kinn über die Stange.", "wdh": "jede"}],
     "pfeile": [{"point": "elbow_l", "von": "haengen", "nach": "oben", "offset": [0, 0, 8], "views": ["ruecken"]},
                {"point": "chin", "von": "haengen", "nach": "oben", "offset": [12, 0, 0], "views": ["seite"]}]}
fx = lambda kf: [f for f in kf["fix"]]
d["fehler"] = [
 {"id": "schwung", "titel": "Schwung aus den Beinen", "text": "Körper bleibt ruhig: Bauch und Gesäß anspannen, nicht mit den Beinen schwingen.",
  "marker": {"point": "hip_l", "r": 13, "views": ["seite"], "kf": ["oben"]},
  "keyframes": {"oben": {"pose": {"trunk": -42, "hip_l": 45, "knee_l": 30, "neck": -15, "scap_elev_l": -3, "scap_pro_l": -2, "shoulder_l": 47, "shoulder_plane_l": 42, "shoulder_rot_l": -31, "elbow_l": 123}, "fix": [{"point": "grip_l", "at": "keep"}, {"segment": "farm_l", "dir": [None, None, 0], "weight": 1.0}], "free": ["root", "trunk", "neck", "leg", "arm"]}}},
 {"id": "halber-weg", "titel": "Nur halber Weg", "text": "Zieh, bis das Kinn über der Stange ist.",
  "marker": {"point": "chin", "r": 11, "views": ["ruecken"], "kf": ["oben"]},
  "keyframes": {"oben": {"pose": {"shoulder_l": 87, "shoulder_plane_l": 35, "shoulder_rot_l": -25, "elbow_l": 95, "neck": 0},
                         "fix": [{"point": "grip_l", "at": "keep"}, {"point": "chin", "at": [None, BY - 17, None]}]}}}]
d["anpassungen"] = [
 {"id": "neutral", "titel": "Neutraler Griff", "text": "Handflächen zeigen zueinander, Griffe parallel.",
  "marke": {"point": "elbow_l", "kf": "oben", "views": ["ruecken"]},
  "props": [props[0], dict(BAR, neutral_z=19)],
  "keyframes": {"haengen": {"fix": [{"point": "grip_l", "at": [0, BY, 19]}]},
                "oben": {"fix": [{"point": "grip_l", "at": "keep"}, {"segment": "farm_l", "dir": [None, None, 0], "weight": 0.8}, ], "free": ["root", "trunk", "neck", "leg", "arm"], "pose": {"scap_elev_l": -3, "scap_pro_l": -2, "shoulder_l": 40, "shoulder_plane_l": 0, "shoulder_rot_l": -3, "elbow_l": 130, "neck": -2, "trunk": 0}}}}]
write(d)
check("klimmzug", os.environ.get("OK") == "1")
