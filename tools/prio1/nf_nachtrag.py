"""Nachtraege: Normen, die spaeter zu bereits definierten NF hinzukommen (Ansicht-2-Norm, Umkehr-Norm).
Nur Hinzufuegen; keine Aenderung bestehender Normen."""
from core import *


def add(name, *norms):
    NF[name]["norms"].extend(norms)


# Ansicht-2-Normen (zweite Ansicht muss mindestens eine Bildnorm haben)
add("reverse-fly-kh", bs(2, "umkehr", "grip_l", "Ansicht 2: Hand sichtbar", "A2: Hand im zweiten Bild nicht verdeckt."))
add("reverse-fly-maschine", bs(2, "umkehr", "grip_l", "Ansicht 2: Hand sichtbar", "A2: Hand im zweiten Bild nicht verdeckt."))
add("band-pull-apart", bs(2, "umkehr", "grip_l", "Ansicht 2: Hand sichtbar", "A2: Hand im zweiten Bild nicht verdeckt."))
add("aussenrotation", bs(2, "umkehr", "wrist_l", "Ansicht 2: Handgelenk sichtbar", "A2: Handgelenk im zweiten Bild nicht verdeckt."))
add("einbeinstand", bsv(2, "alle", "torso_lo", None, 10, "Ansicht 2 (Seite): Rumpf senkrecht (Bild)", "Aufrecht in der Seitenansicht."))
add("clamshell", bs(2, "umkehr", "knee_l", "Ansicht 2: Knie sichtbar", "A2: Knie im zweiten Bild nicht verdeckt."))
add("tragen", bsv(2, "alle", "torso_lo", None, 10, "Ansicht 2 (Seite): Rumpf senkrecht (Bild)", "Aufrecht in der Seitenansicht."))
add("hampelmann", bsv(2, "alle", "torso_lo", None, 10, "Ansicht 2 (Seite): Rumpf senkrecht (Bild)", "Aufrecht in der Seitenansicht."))
add("step-jack", bsv(2, "alle", "torso_lo", None, 10, "Ansicht 2 (Seite): Rumpf senkrecht (Bild)", "Aufrecht in der Seitenansicht."))
add("open-book", bs(2, "umkehr", "knee_l", "Ansicht 2: Knie sichtbar", "A2: Knie im zweiten Bild nicht verdeckt."))
add("figur-vier-dehnung", bs(2, "alle", "head", "Ansicht 2: Kopf sichtbar", "A2: Kopf im zweiten Bild nicht verdeckt."))
add("brustdehnung-tuer", bsv(2, "alle", "torso_lo", None, 12, "Ansicht 2 (Seite): Rumpf aufrecht (Bild)", "Aufrecht in der Seitenansicht."))
add("schulter-querzug", bsv(2, "alle", "torso_lo", None, 10, "Ansicht 2 (Seite): Rumpf senkrecht (Bild)", "Aufrecht in der Seitenansicht."))
add("armkreisen", bsv(2, "alle", "torso_lo", None, 10, "Ansicht 2 (Seite): Rumpf senkrecht (Bild)", "Aufrecht in der Seitenansicht."))

# Umkehr-Normen (Zyklen: Gegenphase)
add("crosstrainer", g("umkehr", "hip_r", 10, 28, "Umkehr: rechte Hüfte vorn 10-28° (Gegenphase)", "Elliptische Gegenphase."),
    g("umkehr", "hip_l", -22, -6, "Umkehr: linke Hüfte hinten", "Gegenbein hinten."))
add("gehen", g("umkehr", "hip_r", 18, 38, "Umkehr: rechte Hüfte vorn 18-38° (Gegenschritt)", "Gegenschritt."),
    g("umkehr", "hip_l", -22, -6, "Umkehr: linke Hüfte hinten", "Gegenbein hinten."))
add("laufen", g("umkehr", "hip_r", 40, 80, "Umkehr: rechte Hüfte 40-80° (Kniehub rechts)", "Gegenphase."),
    g("umkehr", "knee_l", 8, 38, "Umkehr: Standknie links 8-38°", "Stützphase links."))
add("bergsteiger", g("umkehr", "hip_r", 55, 105, "Umkehr: rechte Hüfte 55-105° (Knie zur Brust)", "Beinwechsel."),
    g("umkehr", "hip_l", -22, 6, "Umkehr: linkes Bein hinten", "Standbein gestreckt."))
add("foam-roller", py("start", "root", 10, 26, "Start: Hüfte 10-26 cm (Rolle weit oben)", "Rolle unter der oberen BWS."),
    py("umkehr", "root", 24, 40, "Umkehr: Hüfte 24-40 cm (Rolle weiter unten)", "Rolle wandert Richtung mittlere BWS; Hüfte höher. Grenze nach der ersten Pose eichen."))


# ---- Ansichts-Normalisierung: Messung gehoert in die Ansicht, die sie zeigt ------------------------------------------------------
DE = {"side": "Seite", "front": "Front", "back": "Rückansicht"}


def _ansicht_fix():
    for name, f in NF.items():
        v = {1: f["ansichten"]["haupt"], 2: f["ansichten"]["zweite"]}
        groups = [f["norms"]] + [a["norms"] for a in f["anp"]]
        for fe_ in f["fehler"]:
            groups += [fe_["norms"], fe_["sicht"]]
        for grp in groups:
            for m in grp:
                a = m.get("ansicht")
                if a not in (1, 2) or m["messung"] == "kamera_pitch":
                    continue
                o = 2 if a == 1 else 1
                tx = m.get("text", "")[:26]
                flip = False
                if "Seite" in tx and v[a] != "side" and v[o] == "side": flip = True
                if ("Front" in tx or "Rückansicht" in tx) and v[a] == "side" and v[o] in ("front", "back"): flip = True
                if m["messung"] == "bild_segment_vertikal" and v[a] in ("front", "back") and v[o] == "side" and m.get("segment", "").startswith("torso"): flip = True
                if flip:
                    m["ansicht"] = o
                    m["text"] = m["text"].replace(f"Ansicht {a}", f"Ansicht {o}")
        for fe_ in f["fehler"]:
            vis = [m for m in fe_["sicht"] if m["messung"] == "bild_sichtbar"]
            if vis:
                fe_["marker_ansicht"] = vis[0]["ansicht"]
        for m in f["norms"] + [x for fe_ in f["fehler"] for x in fe_["norms"] + fe_["sicht"]]:
            if m["messung"] == "kamera_pitch" and "horizontal" in m.get("text", ""):
                m["text"] = f"Ansicht {m['ansicht']}: {DE[v[m['ansicht']]]} horizontal"
        if not any(m["messung"].startswith("bild_") and m.get("ansicht") == 2 for m in f["norms"]):
            f["norms"].append(bs(2, "alle" if not f["isometrisch"] and f["umkehr"] is None else "umkehr", "knee_l",
                                 "Ansicht 2: Knie sichtbar", "A2: Knie im zweiten Bild nicht verdeckt (Ansicht-2-Norm)."))


_ansicht_fix()
