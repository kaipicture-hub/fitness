"""P20 / Rudern-Varianten (Opus-Normenrunde 3, 27.12.2026, out/review/opus_normen_r3):
kh-rudern-vorgebeugt (Eichpose rudern-vorgebeugt, mit Anpassung abstuetzen), band-rudern-vorgebeugt (Band unter
den Fuessen), kabel-rudern-breit (Kopie der Vorlage kabel-rudern-sitzend). Startwerte aus probe/p_rudern_*.py."""
import sys, os, copy, json
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

# ---------- vorgebeugt ----------
FEET = [fx("heel_l", at=[-4, 0, None]), fx("ball_l", on="floor")]
KEEP = [fx("heel_l", at="keep"), fx("ball_l", on="floor")]
LEGF = ["root", "hip", "knee", "ankle"]
P0 = {"root": [0, 84], "trunk": 55, "spine": 2, "neck": 8, "hip_l": 66, "hip_abd_l": 4, "knee_l": 22, "ankle_l": 6,
      "shoulder_l": 55, "shoulder_plane_l": 2, "shoulder_rot_l": 0, "elbow_l": 8, "wrist_l": 0, "scap_pro_l": 3}
OBEN = {"shoulder_l": -28, "shoulder_plane_l": 30, "shoulder_rot_l": -30, "elbow_l": 95, "scap_pro_l": -4}
HEADFIX = [fx("face", on=[[48.9, 122.3], [65.1, 134.1]])]
BOX = {"type": "box", "at": [59.35, 124.96, 0], "size": [8, 24, 30], "rot_z": -54}
STAND = {"type": "box", "at": [66, 59, 0], "size": [5, 118, 5], "color": "equip_dark"}


def vorgebeugt(i, geraet, sr_unten, sr_oben, cue_ab):
    d = {"id": i, "version": 2,
         "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
                   {"id": "ruecken", "cam": "back", "pitch": 30, "titel": "Rücken"}],
         "props": [{"type": "floor", "cx": 10, "w": 180, "d": 100}] + geraet,
         "hands": {"both": "fist"},
         "keyframes": [
             {"name": "unten", "pose": dict(P0), "fix": FEET + [{"segment": "shin_l", "dir": [0.2, -1, 0], "weight": 0.3}],
              "free": LEGF, "hold": 0.3},
             {"name": "oben", "pose": dict(OBEN), "fix": KEEP, "free": LEGF, "hold": 0.8}],
         "end_keyframe": "oben",
         "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.0, "typ": "exzentrisch"}],
         "phasen": {"unten": {"titel": "Unten", "sr": sr_unten}, "oben": {"titel": "Oben", "sr": sr_oben}},
         "cues": [{"phase": "unten", "offset": 0.0, "text": "Rücken bleibt gerade.", "wdh": "erste"},
                  {"phase": "oben", "offset": -0.4, "text": "Ellbogen zur Hüfte.", "wdh": "erste"},
                  {"phase": "oben", "offset": 0.1, "text": cue_ab, "wdh": "jede"}],
         "pfeile": [{"point": "grip_l", "von": "unten", "nach": "oben", "offset": [14, 0, 0], "views": ["seite"]}],
         "fehler": [
             {"id": "ruecken-rund", "titel": "Rücken wird rund", "text": "Brust offen, Hüfte nach hinten, Bauch fest.",
              "marker": {"point": "upper_back", "r": 9, "views": ["seite"], "kf": ["unten", "oben"]},
              # Gate 11: spine 30 -> 38 (Rundung in der Seite deutlicher; Norm 22-45), Arm nachgefuehrt
              "keyframes": {"unten": {"pose": {"spine": 38, "neck": 12, "shoulder_l": 88}, "fix": FEET, "free": LEGF},
                            "oben": {"pose": {"spine": 38, "neck": 12}, "fix": KEEP, "free": LEGF}}},
             {"id": "richtet-auf", "titel": "Oberkörper richtet sich auf", "text": "Halte den Oberkörper in gleicher Neigung.",
              "marker": {"point": "upper_back", "r": 9, "views": ["seite"], "kf": ["oben"]},   # Gate 11: low_back lag auf dem Ellbogen
              "keyframes": {"oben": {"pose": {"trunk": 22, "hip_l": 30, "knee_l": 18}, "fix": KEEP, "free": LEGF}}}],
         "anpassungen": []}
    return d


def kh():
    d = vorgebeugt("kh-rudern-vorgebeugt",
                   [{"type": "dumbbell", "attach": g, "axis": [1, 0, 0]} for g in ("grip_l", "grip_r")],
                   "Vorgebeugt mit geradem Rücken und leicht gebeugten Knien. Die Kurzhanteln hängen mit fast gestreckten Armen unter den Schultern.",
                   "Die Kurzhanteln sind an der Hüfte, die Ellbogen nah am Körper nach hinten gezogen, die Schulterblätter zusammen.",
                   "Langsam ablassen.")
    d["anpassungen"] = [{
        "id": "abstuetzen", "titel": "Stirn abstützen", "text": "Stirn an einer Bank abstützen, der Rücken bleibt gerade.",
        "marke": {"point": "neck_base", "r": 8, "views": ["seite"], "kf": "unten"},
        "props": d["props"] + [dict(BOX), dict(STAND)],
        "keyframes": {"unten": {"pose": {"trunk": 48, "neck": 4, "hip_l": 58}, "fix": FEET + HEADFIX, "free": LEGF},
                      "oben": {"pose": {"trunk": 48, "neck": 4}, "fix": KEEP + HEADFIX, "free": LEGF}}}]
    return d


def band():
    return vorgebeugt("band-rudern-vorgebeugt",
                      [{"type": "band", "segmente": [["grip_l", "ball_l"], ["grip_r", "ball_r"], ["ball_l", "ball_r"]]}],
                      "Beide Füße stehen auf dem Band. Vorgebeugt mit geradem Rücken, die Arme fast gestreckt, die Hände halten die Bandenden.",
                      "Die Hände sind an der Hüfte, die Ellbogen nah am Körper nach hinten gezogen, die Schulterblätter zusammen.",
                      "Langsam nachgeben.")


# ---------- Kabel breit (Kopie der Vorlage) ----------
def breit():
    with open(os.path.join(ROOT, "data", "poses", "kabel-rudern-sitzend.json"), encoding="utf-8") as f:
        d = copy.deepcopy(json.load(f))
    d["id"] = "kabel-rudern-breit"
    gz = 32                                                  # halbe Griffbreite
    kf = {k["name"]: k for k in d["keyframes"]}
    for n in ("vorn", "aufrecht", "zurueck"):
        for c in kf[n]["fix"]:
            if c.get("point") == "grip_l" and isinstance(c.get("at"), list):
                c["at"][2] = gz
    kf["vorn"]["pose"]["shoulder_plane_l"] = 8.5
    kf["aufrecht"]["pose"]["shoulder_plane_l"] = 8
    kf["zurueck"]["pose"]["shoulder_plane_l"] = 8
    kf["vorn"]["free"] = ["root", "leg", "arm"]
    h = kf["hinten"]
    h["pose"] = {"trunk": -4, "shoulder_l": 56, "shoulder_plane_l": 97, "elbow_l": 119, "scap_pro_l": -4,
                 "scap_elev_l": -1, "shoulder_rot_l": 0}
    h["fix"] = [c for c in h["fix"] if c.get("point") != "grip_l"] + \
        [fx("grip_l", at=[None, 88, gz]), fx("grip_l", to="sternum_low", offset=[8, None, None])]
    h["free"] = ["root", "leg", "arm"]
    d["props"] = [p for p in d["props"] if not (p["type"] == "box" and p.get("attach"))]     # V-Griff weg
    for p in d["props"]:
        if p["type"] == "cable":
            p["handle"] = "none"
    d["props"].append({"type": "bar", "from": "grip_r", "to": "grip_l", "extend": 10})
    d["phasen"]["hinten"]["sr"] = "Die breite Stange ist an der unteren Brust, die Ellbogen zeigen nach außen und hinten, die Schulterblätter sind zusammen."
    d["fehler"] = [d["fehler"][0],
                   {"id": "zurueck-lehnen", "titel": "Oberkörper lehnt zurück", "text": "Rumpf bleibt aufrecht, der Zug kommt aus dem Rücken.",
                    "marker": {"point": "low_back", "r": 10, "views": ["seite"], "kf": ["hinten"]},
                    "keyframes": {"hinten": {"pose": {"trunk": -24}, "free": ["root", "leg", "arm"]}}}]
    return d


if __name__ == "__main__":
    for d in (kh(), band(), breit()):
        write(d)
        print("==", d["id"])
        check(d["id"], os.environ.get("OK") == "1")
