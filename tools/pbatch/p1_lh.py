"""P1 / lh-bankdruecken (Eichpose Familie bankdruecken-lh)."""
import sys, os, copy, json, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
from p6_flachbank_kopfende import kopfende

d = json.load(open(os.path.join(ROOT, "data", "poses", "kh-bankdruecken.json")))
d["id"] = "lh-bankdruecken"
for k in ("_meta", "_status"):
    d.pop(k, None)
RACK = {"type": "rack", "x": -29.5, "hook_y": 111, "safety_y": 44, "height": 150, "zp": 62}
BAR = {"type": "langhantel", "from": "grip_r", "to": "grip_l", "scheibe_z": 66, "extend": 40}
d["props"] = [{"type": "floor", "cx": 0, "w": 230, "d": 140},
              {"type": "bench", "x": [-78, 34], "height": 43, "w": 30}, RACK, BAR]
oben, unten = d["keyframes"]
for f in oben["fix"]:
    if f.get("segment") == "uarm_l":
        f["dir"] = [0.05, 1, 0.33]
    if f.get("segment") == "farm_l":
        f["dir"] = [0, 1, 0.33]
unten["fix"] = [f for f in unten["fix"] if f.get("point") not in ("elbow_l", "grip_l")]
unten["fix"] += [{"point": "grip_l", "to": "chest_mid", "offset": [9.5, 3.5, 36]}, {"point": "grip_l", "on": {"z": 36}}]
unten["pose"]["scap_pro_l"] = -3
d["phasen"] = {"oben": {"titel": "Oben", "sr": "Stange gestreckt über den Schultern, aus dem Rack gehoben. Schulterblätter zusammen, Rücken, Gesäß und Kopf liegen auf der Bank, Füße fest am Boden."},
               "unten": {"titel": "Unten", "sr": "Stange leicht an der unteren Brust, Unterarme senkrecht, Ellbogen schräg etwa 45 bis 60 Grad vom Rumpf. Gesäß bleibt auf der Bank."}}
d["cues"] = [{"phase": "oben", "offset": 0, "text": "Schulterblätter in die Bank.", "wdh": "erste"},
             {"phase": "unten", "offset": -0.6, "text": "Stange zur unteren Brust.", "wdh": "erste"},
             {"phase": "unten", "offset": 0.1, "text": "Drück hoch.", "wdh": "jede"}]
d["pfeile"] = [{"point": "grip_l", "von": "oben", "nach": "unten", "offset": [16, 0, 0], "beide_enden": True, "views": ["seite"]},
               {"point": "elbow_l", "von": "oben", "nach": "unten", "offset": [0, 0, 10], "views": ["front"]}]
# --- Fehler 1: Ellbogen-T-Form (aus Vorlage, Griffbreite wie Basis)
f1 = d["fehler"][0]

f1["text"] = "Ellbogen nicht im rechten Winkel zur Seite (T-Form), sondern etwa 45–60° vom Körper weg führen."
f1["keyframes"]["unten"]["fix"] = [f for f in f1["keyframes"]["unten"]["fix"] if f.get("point") != "grip_l" and f.get("segment") != "farm_l"] + \
    [{"point": "grip_l", "to": "chest_mid", "offset": [9.5, 0, 36]}, {"point": "grip_l", "on": {"z": 36}}]
f1["keyframes"]["unten"]["pose"]["elbow_l"] = 117
# --- Fehler 2: Gesäß hebt ab
base_fix = [f for f in unten["fix"] if f.get("point") not in ("pelvis_back", "upper_back")] + [{"point": "upper_back", "at": "keep"}]
d["fehler"].append({
    "id": "gesaess-hebt-ab", "titel": "Gesäß hebt ab",
    "text": "Gesäß bleibt auf der Bank, Füße drücken in den Boden – nicht in die Brücke drücken.",
    "marker": {"point": "root", "r": 13, "views": ["seite"], "kf": ["unten"]},
    "keyframes": {"unten": {"pose": {"trunk": -104, "hip_l": -33, "knee_l": 88}, "fix": base_fix + [{"point": "root", "on": {"y": 63.8}}],
                            "free": ["root", "trunk", "neck", "leg", "arm"]}}})
# --- Anpassungen
chest_dy = {"rom-kurz": 12.5}
board = {"type": "box", "at": [-3.5, 71.5, 0], "size": [22, 10, 24], "color": "equip_light"}
d["anpassungen"] = [
    {"id": "rom-kurz", "titel": "Nur bis kurz über die Brust (Board)",
     "text": "Board oder gefaltetes Handtuch auf die Brust legen; die Stange stoppt darauf, kurz über der Brust.",
     "marke": {"point": "grip_l", "kf": "unten", "views": ["seite"]},
     "props": d["props"] + [board],
     "keyframes": {"unten": {"fix": [f if f.get("point") != "grip_l" or "to" not in f else
                                     {"point": "grip_l", "to": "chest_mid", "offset": [9.5, 11.6, 36]}
                                     for f in unten["fix"]]}}}]

# --- Anpassung schraeg-30
A = math.radians(30)
PIV = (26.0, 43.0)
LINE = [[PIV[0], PIV[1]], [round(PIV[0] - math.cos(A) * 95, 2), round(PIV[1] + math.sin(A) * 95, 2)]]
SB = {"type": "schraegbank", "winkel": 30, "pivot": list(PIV), "w": 30, "lehne_laenge": 98, "sitz_laenge": 34}
def inc_kf(kf, first):
    fx_ = [f for f in kf["fix"] if f.get("point") not in ("upper_back", "pelvis_back", "head_back")]
    fx_ += [{"point": p_, "on": LINE} for p_ in ("upper_back", "head_back")] + [{"point": "seat", "on": {"y": 43.0}}]
    return fx_
rack2 = dict(RACK, x=-52.5, hook_y=124, height=160)
inc_oben = {"linear": [], "pose": {"trunk": -60, "hip_l": 30, "knee_l": 95, "shoulder_l": 111, "shoulder_plane_l": 12}, "fix": inc_kf(oben, True),
            "free": ["root", "trunk", "neck", "leg", "arm"]}
fx_u = [f for f in unten["fix"] if f.get("point") not in ("grip_l",) and f.get("segment") != "farm_l"] + \
    [{"segment": "farm_l", "dir": [0, 1, 0], "weight": 0.5}] + \
    [{"point": "grip_l", "to": "chest_mid", "offset": [-9, 11.5, 36]}, {"point": "grip_l", "on": {"z": 36}}]
inc_unten = {"pose": {"trunk": -60, "shoulder_l": 45, "shoulder_plane_l": 100, "elbow_l": 120, "wrist_l": 14}, "fix": inc_kf({"fix": fx_u}, False)}
d["anpassungen"].append({"id": "schraeg-30", "titel": "Schrägbank ca. 30°",
    "text": "Auf einer Schrägbank mit etwa 30° liegen: Die Stange landet an der oberen Brust.",
    "marke": {"point": "head_back", "kf": "unten", "views": ["seite"]},
    "props": [d["props"][0], SB, rack2, BAR],
    "keyframes": {"oben": inc_oben, "unten": inc_unten}})
kopfende(d)  # Flachbank: Ansicht 2 vom Kopfende (p6), unabhaengig vom Stand der Quelle
write(d)
check("lh-bankdruecken")
