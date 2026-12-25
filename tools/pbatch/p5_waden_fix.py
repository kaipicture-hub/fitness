"""waden-dehnung-wand: 23 Warnungen 'Loeser weicht von Vorgaben ab' beheben (Opus-Gate 2 / S6S7-Batch, 20.12.2026).
Ursache 1 (Basis + fuss-aussen, 12 Warnungen): Die Haende sind bei z +-17 an der Wand fixiert, die Schultern liegen bei z +-17;
  die Arme zeigen damit gerade nach vorn (shoulder_plane ~ -6..-2).  Die Vorgabe shoulder_plane 20 (Arme leicht vor dem Koerper
  zusammen) ist geometrisch unerreichbar -> Vorgabe 0 (Arm in der Schulterebene geradeaus).
Ursache 2 (Fehlerspur ferse-hebt, 11 Warnungen): ball_r bei x -18, ankle_r -50 (Anschlag -55) ist mit gestrecktem Hinterbein
  (knee_r 2), festen Haenden und festem Vorderfuss nicht erreichbar; der Loeser verbog Schulter/Huefte/Knie/Sprunggelenk um 20-56 Grad.
  Jetzt Fixpunkt ball_r + Vorgabe ankle_r = Loeserwert (Ferse ~6 cm hoch, Norm 5-12) und die uebrigen Vorgaben der Spur auf die Loeserwerte (erreichbare Pose)."""
import sys, os, json, copy
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

p = os.path.join(ROOT, "data", "poses", "waden-dehnung-wand.json")
d = json.load(open(p, encoding="utf-8"))
SP = 0
# S8 (Opus-Nachpruefung 25.12.2026): 'grip' an der Wand mit wrist 0 steckte die Finger 12 cm durch die Wand.
# Flache Hand: Kontakt palm an der Wandflaeche (x 70), Handgelenk gestreckt (Finger nach oben).
WRIST = 88            # Loeser kommt bei festem palm auf ~88; Vorgabe = Loeserwert (A3: flache Hand 60..95)
# Startwerte der Fehlerspur ferse-hebt fest, damit ein erneuter Lauf dasselbe Ergebnis liefert (die Schleife unten
# uebernimmt Loeserwerte und wuerde sonst bei jedem Lauf weiterwandern).
# Opus-Gate 4 (25.12.2026): Fehlerbild zeigte eine andere Haltung (Vorderknie 6 statt 37 Grad, Rumpf 5 statt 14, Huefte
# 10 cm naeher zur Wand, hinterer Fuss 9 cm vor). Jetzt: Ballen hinten an der Basisstelle (x -27), Ferse 6 cm hoch,
# ankle_r fest, Startwerte = Basis; Folge der Fersenhebung: Huefte steigt, Vorderknie 37 -> 20, Rumpf 14 -> 11, Huefte bleibt (x +1 cm).
BALL_R_X, ANKLE_R = -27.0, 8   # ankle_r fest (nicht frei) -> Ferse 6,1 cm (Norm 5-12); 12 -> 4,9 cm
FREI = ["root", "trunk", "neck", "arm", "hip", "hip_abd", "hip_rot", "knee", "ankle_l"]
BASIS = {k["name"]: k["pose"] for k in d["keyframes"]}
for f in d["fehler"]:
    if f["id"] == "ferse-hebt":
        for n, k in f["keyframes"].items():
            k["pose"] = {q: v for q, v in BASIS[n].items() if q not in ("root",)}
            k["pose"].update({"ankle_r": ANKLE_R, "knee_r": 6, "knee_l": 32, "trunk": 16, "hip_rot_r": 0})
            k["free"] = FREI
            k["fix"] = [q for q in k["fix"] if q["point"] != "heel_r"]
d["hands"] = {"both": "flat"}
tracks = [k for k in d["keyframes"]] + [k for f in d["fehler"] for k in f["keyframes"].values()]
for k in tracks:
    for q in k.get("fix", []):
        if q["point"] in ("grip_l", "grip_r"):
            q["point"] = "palm" + q["point"][-2:]
    for sd in "lr":
        if f"wrist_{sd}" in k["pose"] or k in d["keyframes"]:
            k["pose"][f"wrist_{sd}"] = WRIST
for k in d["keyframes"]:
    k["pose"]["shoulder_plane_l"] = SP
    k["pose"]["shoulder_plane_r"] = SP
for f in d["fehler"]:
    for k in f["keyframes"].values():
        k["pose"]["shoulder_plane_l"] = SP
        k["pose"]["shoulder_plane_r"] = SP
        if f["id"] == "ferse-hebt":
            k["pose"]["ankle_r"] = ANKLE_R
            for q in k["fix"]:
                if q["point"] == "ball_r":
                    q["at"] = [BALL_R_X, 1.1, -12]
fe = [f for f in d["fehler"] if f["id"] == "ferse-hebt"][0]
for _ in range(2):      # Vorgaben der Fehlerspur auf die Loeserwerte (Fixpunkte bestimmen die Pose)
    tr = P.Exercise(d).variants["fehler:ferse-hebt"]
    for k, kf in zip(tr.kfs, fe["keyframes"]):
        full = tr.model.full(k["params"])
        for q in ["shoulder_l", "shoulder_r", "hip_l", "knee_l", "ankle_l", "knee_r", "ankle_r", "trunk"]:
            fe["keyframes"][kf]["pose"][q] = round(full[q])
write(d)
check("waden-dehnung-wand", True)
