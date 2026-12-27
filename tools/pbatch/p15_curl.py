"""P15 / Familie curl (Opus-Normfreigabe vor dem Bau 27.12.2026, opus_normen_naechste): Eichpose kh-curl, danach
hammercurl (Hantelachse), kabel-curl (tiefe Rolle, gerade Stange), band-curl (Band unter den Fuessen).
Startwerte aus probe/p_curl.py.  handgelenk-knickt / Handgelenke kippen / Band rutscht: nur Text (keine Spur)."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

FEET = [{"point": "heel_l", "at": [-4, 0, None]}, {"point": "ball_l", "on": "floor"}]
KEEP = [{"point": "heel_l", "at": "keep"}, {"point": "ball_l", "on": "floor"}]
FREE = ["root", "hip", "ankle"]
UNTEN = {"root": [0, 93], "trunk": 1, "hip_l": 2, "hip_abd_l": 2, "knee_l": 4, "neck": 2, "shoulder_l": 3,
         "shoulder_plane_l": 10, "shoulder_rot_l": 20, "elbow_l": 10, "wrist_l": 0}
OBEN = {"shoulder_l": 8, "shoulder_plane_l": 10, "shoulder_rot_l": 20, "elbow_l": 135, "wrist_l": 0}
FLOOR = {"type": "floor", "cx": 0, "w": 140, "d": 100}


def hanteln(axis):
    return [{"type": "dumbbell", "attach": g, "axis": axis} for g in ("grip_l", "grip_r")]


SCHWUNG = lambda text: {
    "id": "schwung-ruecken", "titel": "Schwung aus dem Rücken", "text": text,
    "marker": {"point": "low_back", "r": 9, "views": ["seite"], "kf": ["oben"]},
    "keyframes": {"oben": {"pose": {"trunk": -18, "hip_l": -16, "shoulder_l": 8, "elbow_l": 135}, "fix": KEEP,
                           "free": ["root", "ankle", "knee"]}}}
VOR = lambda text, **kw: {
    "id": "ellbogen-vor", "titel": "Ellbogen wandern nach vorn", "text": text,
    "marker": {"point": "elbow_l", "r": 8, "views": ["seite"], "kf": ["oben"]},
    "keyframes": {"oben": {"pose": dict({"shoulder_l": 40, "elbow_l": 125}, **kw), "fix": KEEP, "free": FREE}}}


def pose(i, props, sr_unten, sr_oben, cues, fehler, anpassungen=(), floor=FLOOR, oben_rot=0):   # oben_rot 0 statt 20 (Probe): sonst Hanteln ineinander
    return {"id": i, "version": 2,
            "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
                      {"id": "front", "cam": "front", "pitch": 4, "titel": "Front"}],
            "props": [floor] + props,
            "hands": {"both": "fist"},
            "keyframes": [{"name": "unten", "pose": UNTEN, "fix": FEET, "free": FREE, "hold": 0.3},
                          {"name": "oben", "pose": dict(OBEN, shoulder_rot_l=oben_rot), "fix": KEEP, "free": FREE, "hold": 0.5}],
            "end_keyframe": "oben",
            "tempo": [{"dauer": 2.0, "typ": "konzentrisch"}, {"dauer": 2.0, "typ": "exzentrisch"}],  # = descriptions (Pause 0,5 statt 1 s: Grenze 5 s je Wdh)
            "phasen": {"unten": {"titel": "Unten", "sr": sr_unten}, "oben": {"titel": "Oben", "sr": sr_oben}},
            "cues": [{"phase": p, "offset": o, "text": t, "wdh": w} for p, o, t, w in cues],
            "pfeile": [{"point": "grip_l", "von": "unten", "nach": "oben", "offset": [10, 0, 0], "views": ["seite"]}],
            "fehler": fehler,
            "anpassungen": list(anpassungen)}


T_SCHWUNG = "Gewicht senken, Oberkörper bleibt ruhig stehen."
T_VOR = "Oberarme am Rumpf fixieren, nur der Unterarm bewegt sich."

POSEN = [
    pose("kh-curl", hanteln([0, 0, 1]),
         "Aufrechter Stand, die Arme hängen mit Kurzhanteln im Untergriff am Körper.",
         "Die Ellbogen sind gebeugt, die Hanteln vor den Schultern, die Oberarme bleiben am Rumpf.",
         [("unten", 0.0, "Ellbogen am Körper.", "erste"), ("oben", 0.1, "Oben anspannen.", "jede")],
         [SCHWUNG(T_SCHWUNG), VOR(T_VOR, shoulder_rot_l=-6)],
         [{"id": "leicht", "titel": "Unten nicht ganz strecken",
           "text": "Nimm leichtere Hanteln, unten den Ellbogen nicht ganz strecken.",
           "marke": {"point": "elbow_l", "kf": "unten", "views": ["seite"]},
           "keyframes": {"unten": {"pose": {"elbow_l": 26}, "fix": FEET, "free": FREE}}}]),
    pose("hammercurl", hanteln([1, 0, 0]),
         "Aufrechter Stand, die Hanteln hängen im Neutralgriff neben dem Körper.",
         "Die Ellbogen sind gebeugt, die Hanteln vor den Schultern, die Daumen zeigen nach oben.",
         [("unten", 0.0, "Handflächen zueinander.", "erste"), ("oben", 0.1, "Ellbogen am Körper.", "jede")],
         [SCHWUNG("Gewicht senken, Rumpf bleibt ruhig.")]),
    pose("kabel-curl", [{"type": "cable", "pulley": [46, 14, 0], "to": "grip_l+grip_r", "handle": "none",
                         "pulley_axis": [0, 0, 1], "tower": {"x": 54, "top": 120}},
                        {"type": "bar", "from": "grip_r", "to": "grip_l", "extend": 8},
                        {"type": "box", "at": [52, 62, 0], "size": [8, 124, 12], "color": "equip_light", "crop": False, "layer": "under"}],
         "Aufrechter Stand vor dem tiefen Kabelzug, die Stange hängt im Untergriff an gestreckten Armen.",
         "Die Stange ist zur Brust gecurlt, die Oberarme bleiben am Rumpf.",
         [("unten", 0.0, "Ellbogen am Körper.", "erste"), ("oben", 0.1, "Spannung im Kabel.", "jede")],
         [SCHWUNG("Gewicht senken, Oberkörper bleibt ruhig."), VOR("Oberarme am Rumpf fixieren.", shoulder_rot_l=-8)],
         floor={"type": "floor", "cx": 15, "w": 160, "d": 100},
         oben_rot=-12),   # starre Stange: Griffabstand bleibt (S1)
    pose("band-curl", [{"type": "band", "segmente": [["grip_l", "ball_l"], ["grip_r", "ball_r"], ["ball_l", "ball_r"]]}],
         "Beide Füße stehen auf dem Band, die Arme hängen mit den Enden im Untergriff am Körper.",
         "Die Hände sind gegen den Bandzug zu den Schultern gecurlt, die Oberarme bleiben am Rumpf.",
         [("unten", 0.0, "Ellbogen am Körper.", "erste"), ("oben", 0.1, "Gegen das Band curlen.", "jede")],
         [SCHWUNG("Weniger Widerstand, Rumpf ruhig.")]),
]

if __name__ == "__main__":
    for d in POSEN:
        write(d); print("==", d["id"]); check(d["id"], os.environ.get("OK") == "1")
