"""P1 / kh-schraegbankdruecken (Eichpose Familie schraegbankdruecken)."""
import sys, os, copy, json, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
from p6_flachbank_kopfende import fussende

d = json.load(open(os.path.join(ROOT, "data", "poses", "kh-bankdruecken.json")))
d["id"] = "kh-schraegbankdruecken"
for k in ("_meta", "_status"):
    d.pop(k, None)
d["fehler"] = []
A = math.radians(30)
PIV = (26.0, 43.0)
def line_for(ang, ln=95):
    a = math.radians(ang)
    return [[PIV[0], PIV[1]], [round(PIV[0] - math.cos(a) * ln, 2), round(PIV[1] + math.sin(a) * ln, 2)]]
LINE = line_for(30)
SB = {"type": "schraegbank", "winkel": 30, "pivot": list(PIV), "w": 30, "lehne_laenge": 98, "sitz_laenge": 34}
d["props"] = [{"type": "floor", "cx": 0, "w": 230, "d": 140}, SB,
              {"type": "dumbbell", "attach": "grip_l", "axis": [0, 0, 1]},
              {"type": "dumbbell", "attach": "grip_r", "axis": [0, 0, 1]}]
fussende(d)  # Quelle kh-bankdruecken zeigt Kopfende (p6); Schraegbank bleibt Fussende
d["views"][1]["pitch"] = 58
oben, unten = d["keyframes"]
def contacts(kf_fix, line):
    fx_ = [f for f in kf_fix if f.get("point") not in ("upper_back", "pelvis_back", "head_back")]
    return fx_ + [{"point": p_, "on": line} for p_ in ("upper_back", "head_back")] + [{"point": "seat", "on": {"y": 43.0}}]
oben["fix"] = contacts(oben["fix"], LINE)
oben["pose"].update({"trunk": -60, "hip_l": 30, "knee_l": 95, "shoulder_l": 111, "shoulder_plane_l": -11})
oben["linear"] = []
unten["fix"] = contacts([f for f in unten["fix"] if f.get("point") not in ("elbow_l", "grip_l")], LINE) + \
    [{"point": "grip_l", "to": "chest_mid", "offset": [-5, 13.5, None]}]
unten["pose"].update({"shoulder_l": 45, "shoulder_plane_l": 95, "elbow_l": 115})
d["phasen"] = {"oben": {"titel": "Oben", "sr": "Hanteln über der oberen Brust, Arme fast gestreckt. Rücken liegt an der 30-Grad-Lehne, Schulterblätter zusammen, Füße fest am Boden."},
               "unten": {"titel": "Unten", "sr": "Hanteln seitlich neben der oberen Brust, Unterarme senkrecht, Ellbogen etwa 45 Grad schräg vom Körper und etwa auf Schulterhöhe."}}
d["cues"] = [{"phase": "oben", "offset": 0, "text": "Schulterblätter in die Bank.", "wdh": "erste"},
             {"phase": "unten", "offset": -0.6, "text": "Bahn über der oberen Brust.", "wdh": "erste"},
             {"phase": "unten", "offset": 0.1, "text": "Drück hoch.", "wdh": "jede"}]
d["pfeile"] = [{"point": "grip_l", "von": "oben", "nach": "unten", "offset": [14, 4, 0], "beide_enden": True, "views": ["seite"]},
               {"point": "elbow_l", "von": "oben", "nach": "unten", "offset": [0, 0, 10], "views": ["front"]}]
# Fehler 1: Bank zu steil (60 Grad)
LINE60 = line_for(60, 80)
SB60 = dict(SB, winkel=60, lehne_laenge=84, pivot=list(PIV))
def steil(kf, first):
    return {"pose": {"trunk": -30, "hip_l": 55, "knee_l": 95, "shoulder_l": 141 if first else 45, "shoulder_plane_l": -15 if first else 95},
            "fix": contacts(kf["fix"], LINE60), "linear": [] if first else None}
f1 = {"id": "bank-zu-steil", "titel": "Bank zu steil",
      "text": "Neigung auf etwa 30° stellen. Steiler wird es zum Schulterdrücken.",
      "marker": {"point": "upper_back", "r": 14, "views": ["seite"], "kf": ["unten"]},
      "props": [d["props"][0], SB60, d["props"][2], d["props"][3]],
      "keyframes": {"oben": steil(oben, True), "unten": steil(unten, False)}}
f1["keyframes"]["unten"].pop("linear")
d["fehler"].append(f1)
# Fehler 2: Hanteln zum Hals
d["fehler"].append({"id": "stange-zum-hals", "titel": "Hanteln fallen nach oben zum Hals",
    "text": "Hanteln gerade neben die obere Brust senken, nicht zum Hals führen.",
    "marker": {"point": "grip_l", "r": 11, "views": ["seite"], "kf": ["unten"]},
    "keyframes": {"unten": {"fix": [f if f.get("point") != "grip_l" else {"point": "grip_l", "to": "chest_mid", "offset": [-22, 16, None]}
                                    for f in unten["fix"]], "pose": {"shoulder_l": 70, "elbow_l": 90}}}})
write(d)
check("kh-schraegbankdruecken")
