"""P19 / Varianten der Familie hip-thrust (Kopien der Eichpose p17, Opus-Gate 9): lh-hip-thrust, kh-hip-thrust.
Haltung, Fuesse, Bank und Fehlerspuren wie die Eichpose; neu sind nur Geraet und Haende (Griff statt Hand am Becken).
Fehlerspur fuesse-vorn entfaellt: die Beschreibungen beider Varianten nennen diesen Fehler nicht."""
import copy, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
import p17_hip_thrust as E

# Griffpunkt relativ zu hip_front (Weltachsen): unten liegt der Rumpf ~45 Grad, die Auflage ist schraeg nach vorn-oben
ARMS = {"shoulder_l": -20, "shoulder_plane_l": 30, "shoulder_rot_l": -8, "elbow_l": 83, "wrist_l": 0}


def variante(i, griff, props, start_sr, oben_sr):
    """griff = {keyframe: offset}; props = zusaetzliche Requisiten."""
    d = copy.deepcopy(E.d)
    d["id"] = i
    d["props"] += props
    d["fehler"] = [f for f in d["fehler"] if f["id"] != "fuesse-vorn"]
    spuren = [{k["name"]: k for k in d["keyframes"]}] + [f["keyframes"] for f in d["fehler"]]
    for sp in spuren:
        for name, k in sp.items():
            if "fix" in k:
                k["fix"] = [fx("grip_l", to="hip_front", offset=griff[name]) if f["point"] == "palm_l" else f
                            for f in k["fix"]]
    for k in d["keyframes"]:
        k["pose"].update(ARMS)
    d["phasen"]["unten"]["sr"] = start_sr
    d["phasen"]["oben"]["sr"] = oben_sr
    return d


def alle():
    # Langhantel mit Polster: Stange ueber der Hueftbeuge, Scheiben hinter der Figur (propdefs: scheiben_layer under)
    lh = variante(
        "lh-hip-thrust", {"unten": [2.5, 4, 27], "oben": [0, 4.5, 27]},
        [{"type": "langhantel", "from": "grip_r", "to": "grip_l", "scheibe_z": 58, "extend": 38},
         {"type": "cyl", "attach": "grip_r+grip_l", "at": [0, 0, 0], "axis": [0, 0, 1], "r": 4.2, "length": 30,
          "color": "equip_dark"}],
        "Die Schulterblätter liegen an der Bankkante, die Knie sind gebeugt, die Füße stehen hüftbreit flach. "
        "Die gepolsterte Langhantel liegt über der Hüftbeuge, beide Hände halten die Stange.",
        "Die Hüfte ist oben, Schultern, Hüfte und Knie bilden eine Linie, die Schienbeine stehen etwa senkrecht. "
        "Die Langhantel liegt ruhig auf der Hüfte.")
    # Kurzhantel quer (Achse z), Haende sichern beide Koepfe
    kh = variante(
        "kh-hip-thrust", {"unten": [4, 7, 13], "oben": [0, 8, 13]},
        [{"type": "dumbbell", "attach": "grip_r+grip_l", "axis": [0, 0, 1], "size": 1.1}],
        "Die Schulterblätter liegen an der Bankkante, die Knie sind gebeugt, die Füße stehen hüftbreit flach. "
        "Eine Kurzhantel liegt quer über der Hüftbeuge, beide Hände sichern sie.",
        "Die Hüfte ist oben, Schultern, Hüfte und Knie bilden eine Linie, die Schienbeine stehen etwa senkrecht. "
        "Die Kurzhantel liegt ruhig auf der Hüfte.")
    for f in lh["fehler"]:   # Hohlkreuz mit Griff an der Stange: Startwert = geloeste Aussenrotation
        if f["id"] == "hohlkreuz":
            f["keyframes"]["oben"]["pose"]["shoulder_rot_l"] = -29
    return [lh, kh]


if __name__ == "__main__":
    for d in alle():
        write(d)
        print("==", d["id"])
        check(d["id"], True)
