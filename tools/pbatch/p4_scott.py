"""P4 / sz-scottcurl (Eichpose Familie scottcurl)."""
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
E_ = os.environ.get
TX, TY = float(E_("TX", 8)), float(E_("TY", 92))
ANG = 45
SIT = [float(E_("SX", -14)), float(E_("SY", 46))]
BANK = {"type": "scottbank", "pad_top": [TX, TY], "winkel": ANG, "laenge": 40, "sitz": SIT, "w": 52}
BAR = {"type": "langhantel", "from": "grip_l", "to": "grip_r", "scheiben": 0, "extend": 8}
FLOOR = {"type": "floor", "cx": 0, "w": 230, "d": 140}
GZ = 22.0
CHX = float(E_("CHX", 1.5))
a = math.radians(ANG)
LN = [[TX, TY + 1.4], [TX + 40 * math.cos(a), TY + 1.4 - 40 * math.sin(a)]]
common = [{"point": "seat", "on": {"y": SIT[1] + 0.0}}, {"point": "heel_l", "on": "floor"}, {"point": "ball_l", "on": "floor"},
          {"point": "elbow_tip_l", "on": LN}, {"point": "grip_l", "on": {"z": GZ}}, {"point": "chest", "on": LN}]   # S7: Brust an der Polsteroberkante (Polster lag 8 cm im Oberkoerper); S1: starre Stange, Griffbreite konstant
unten = {"name": "unten", "pose": {"root": [SIT[0] + 6, SIT[1] + 4], "trunk": 4, "hip_l": 88, "knee_l": 95, "ankle_l": 0, "neck": 4, "spine": 0,
                                 "shoulder_l": 45, "shoulder_plane_l": 4, "elbow_l": 14, "wrist_l": 0},
         "fix": common, "free": ["root", "trunk", "leg", "arm"], "hold": 0.3}
oben = {"name": "oben", "pose": {"elbow_l": 135, "wrist_l": 0}, "fix": [{"point": "seat", "at": "keep"}, {"point": "heel_l", "at": "keep"}, {"point": "ball_l", "at": "keep"},
        {"point": "elbow_tip_l", "on": LN}, {"point": "grip_l", "on": {"z": GZ}}, {"point": "chest", "on": LN}], "free": ["root", "trunk", "leg", "arm"], "hold": 0.3}
d = {"id": "sz-scottcurl", "version": 2,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"}, {"id": "front", "cam": "front", "pitch": 6, "titel": "Front"}],
     "props": [FLOOR, BANK, BAR], "keyframes": [unten, oben],
     "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.2, "typ": "exzentrisch"}], "end_keyframe": "oben"}
if os.environ.get("PTS"):
    d["phasen"] = {}
    for k, v in pts(d, ["root", "seat", "shoulder_l", "elbow_l", "elbow_tip_l", "grip_l", "chest", "heel_l", "knee_l"]).items(): print(k, v)
else:
    d["phasen"] = {"unten": {"titel": "Unten", "sr": "Oberarme liegen auf dem Polster, Arme fast gestreckt, Rücken aufrecht."},
                   "oben": {"titel": "Oben", "sr": "Ellbogen gebeugt, Oberarme bleiben auf dem Polster, Handgelenke gerade."}}
    d["cues"] = [{"phase": "unten", "offset": 0, "text": "Oberarme aufs Polster.", "wdh": "erste"}, {"phase": "oben", "offset": -0.3, "text": "Ellbogen bleiben unten.", "wdh": "erste"}]
    d["pfeile"] = [{"point": "grip_l", "von": "unten", "nach": "oben", "offset": [8, 0, 0], "views": ["seite"]}]
    d["fehler"] = [
     {"id": "oberarme-heben-ab", "titel": "Oberarme heben ab", "text": "Die Oberarme bleiben ganz auf dem Polster, kein Hochziehen der Ellbogen.",
      "marker": {"point": "elbow_l", "r": 12, "views": ["seite"], "kf": ["oben"]},
      "keyframes": {"oben": {"pose": {"shoulder_l": 85, "elbow_l": 125}, "fix": [{"point": "seat", "at": "keep"}, {"point": "heel_l", "at": "keep"}, {"point": "grip_l", "on": {"z": GZ}}], "free": ["root", "trunk", "leg", "arm"]}}},
     {"id": "ellbogen-schlaegt", "titel": "Ellbogen schlagen durch", "text": "Unten nicht ins Durchstrecken fallen lassen.",
      "marker": {"point": "elbow_l", "r": 12, "views": ["seite"], "kf": ["unten"]},
      "keyframes": {"unten": {"pose": {"elbow_l": 0}}}}]
    write(d); check("sz-scottcurl", True)
