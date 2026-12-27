#!/usr/bin/env python3
"""Nachweis: --check findet jede Fehlerklasse.  Absichtlich kaputte Varianten der freigegebenen Posen
(werden nach render/tests/kaputt/*.json geschrieben) muessen mit der erwarteten Meldung scheitern, und alle
10 Originale muessen fehlerfrei durchlaufen (Auflage A8, anim_review_opus_r4.md).

    python3 render/tests/run_kaputt.py

Klassen 1-6: Runde 4.  A1-A7: Auflagen Runde 5 (je Klasse mind. ein Fall; die Faelle aus render/tests/opus_r4/
sind uebernommen).  B1/B2: Stand Runde 4 von Beinpresse/Liegestuetz (render/tests/r4_alt/) muss scheitern.
"""
import copy, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import pose3d as P  # noqa: E402
from svgutil import PROJECT, load_json  # noqa: E402

ALLE = ["liegestuetz", "plank", "kh-bankdruecken", "kh-seitheben", "latzug-breit", "kabel-rudern-sitzend",
        "beinpresse", "kh-rdl", "glute-bridge", "crunch"]


def pose(i):
    return load_json(os.path.join(PROJECT, "data", "poses", i + ".json"))


def alt(i):   # Stand Runde 4 (vor der Nachbesserung)
    return lambda: load_json(os.path.join(HERE, "r4_alt", i + ".json"))


# ---------------- Runde 4 ----------------
def k1(d):   # Klasse 1: Fehlervariante ohne Wirkung - Arm-Fixpunkte der Basis ueberstimmen die Fehlerpose
    f = d["fehler"][0]["keyframes"]["unten"]
    f["fix"] = copy.deepcopy(d["keyframes"][1]["fix"])
    return d

def k2(d):   # Klasse 2: Ueberbestimmung, Loeser versteckt den Rest im Handgelenk
    k = d["keyframes"][1]
    k["fix"] += [{"point": "grip_l", "to": "chest", "offset": [12, None, None]},
                 {"segment": "farm_l", "dir": [0, 1, 0], "weight": 0.8}]
    k["free"] = ["root", "leg", "arm", "scap"]
    k["pose"].pop("wrist_l", None)
    return d

def k3(d):   # Klasse 3: Ueberschwinger im Fehlerbild - Oberschenkel kreuzen sich
    d["fehler"][0]["keyframes"]["oben"]["pose"]["hip_abd_l"] = -24
    return d

def k4(d):   # Klasse 4: zweite Ansicht zeigt das Kriterium nicht (flache Frontkamera)
    d["views"][1]["pitch"] = 12
    return d

def k4b(d):  # Klasse 4b: Fehlermarker auf einem Punkt, der in der Ansicht verdeckt ist (Kopf hinter dem Arm)
    d["fehler"][0]["marker"].update({"point": "temple", "views": ["seite"]})
    return d

def k4c(d):  # Klasse 4c: Knie-nach-innen nur in der Seitenansicht markiert (dort kaum sichtbar)
    d["fehler"][0]["marker"]["views"] = ["seite"]
    return d

def k5(d):   # Klasse 5: Fehlervariante ohne zentrale Norm (Batch-Agent erfindet einen Fehler)
    f = copy.deepcopy(d["fehler"][0])
    f["id"] = "kopf-hoch"
    f["keyframes"] = {"unten": {"pose": {"neck": -30}}}
    d["fehler"].append(f)
    return d

def k6(d):   # Fixpunkt-Rest >= 1 cm: unerreichbarer Kontakt
    d["keyframes"][1]["fix"].append({"point": "chest_mid", "on": {"y": 2}})
    return d


# ---------------- Runde 5: A1-A7 ----------------
def a1_bank(d):        # A1: Requisit verschoben - Bank liegt nicht unter dem Rumpf (opus_r4 "bank verschoben")
    for p in d["props"]:
        if p["type"] == "bench":
            p["x"] = [40, 150]
    return d

def a1_hantel(d):      # A1: Hantel nicht in der Hand (opus_r4 "hantel am ellbogen")
    for p in d["props"]:
        if p["type"] == "dumbbell":
            p["attach"] = p["attach"].replace("grip", "elbow")
    return d

def a1_breite(d):      # A1: Kontakt ausserhalb der Requisitenbreite (Hand neben der Bank, wie B2)
    a = d["anpassungen"][0]
    for p in a["props"]:
        if p["type"] == "bench":
            p["w"] = 34
    return d

def a2_platte(d):      # A2: Platte wieder ueber die Fuesse gezeichnet (layer under entfernt)
    for p in d["props"]:
        if p.get("attach") == "heel_l" and p["type"] == "box" and p.get("layer") == "under":
            p.pop("layer")
    return d

def a3_wrist(d):       # A3: Extremwinkel explizit vorgegeben (opus_r4 "wrist -90 explizit")
    d["keyframes"][1]["pose"]["wrist_l"] = -90
    return d

def a3_seitheben(d):   # A3: Handgelenk -88 und Innenrotation 88 explizit (opus_r4 neu2)
    d["keyframes"][1]["pose"]["wrist_l"] = -88
    d["keyframes"][1]["pose"]["shoulder_rot_l"] = 88
    return d

def a3_fehler(d):      # A3: Fehlerspur mit Extremwerten, die keine Fehlernorm verlangt (opus_r4 "rot 90 + elbow 150")
    d["fehler"][0]["keyframes"]["unten"]["pose"].update({"shoulder_rot_l": 90, "elbow_l": 150})
    return d

def a4_mirror(d):      # A4: mirror aus ohne _r-Werte (opus_r4 "mirror aus")
    d["mirror"] = False
    return d

def a5_tempo(d):       # A5: exzentrisch/konzentrisch vertauscht (opus_r4 "tempo vertauscht")
    d["tempo"] = [{"dauer": 0.6, "typ": "konzentrisch"}, {"dauer": 1.8, "typ": "exzentrisch"}]
    return d

def a5_cue(d):         # A5: Cue zu lang (opus_r4 "cue zu lang")
    d["cues"][0]["text"] = "Jetzt bitte ganz langsam und kontrolliert die Hanteln absenken und atmen."
    return d

def a5_offset(d):      # A5: Cue-Offset ausserhalb von Hold + Uebergang
    d["cues"][0]["offset"] = 4.0
    return d

def a6_anpassung(d):   # A6: Anpassung verletzt eine Basisnorm (Huefte haengt bei erhoehten Haenden)
    d["anpassungen"][0]["keyframes"]["unten"]["pose"].update({"hip_l": -20, "spine": -12})
    return d

def a7_schwebt(d):     # A7: Fuesse schweben (opus_r4 "schwebt")
    for k in d["keyframes"]:
        k["fix"] = [f for f in k.get("fix", []) if f.get("point") not in ("heel_l", "ball_l")]
    d["keyframes"][0]["pose"]["root"] = [0, 100]
    d["keyframes"][0]["free"] = ["ankle"]
    return d

# ---------------- Opus Prio 1 (2026-12-07) ----------------
def a7_flug_grenze(d):   # A7-Ausnahme flug: Familie seilspringen erlaubt 18 cm, die Pose schwebt ~30 cm -> Fehler
    d = a7_schwebt(d)
    d["keyframes"][0]["pose"]["root"] = [0, 125]
    d["_meta"] = {"id": "seilspringen", "familie": None}
    return d

def a3_aussenrotation_unten(d):   # A3: Aussenrotation -75 bei haengendem Arm (erweiterte Grenze -80 gilt erst ab 60 Grad Hebung)
    d["keyframes"][0]["pose"]["shoulder_rot_l"] = -75
    return d

def a5_isometrisch_dynamisch(d):  # A5: Familie isometrisch (haengen), Pose dynamisch ohne "isometric": true
    d["_meta"] = {"id": "dead-hang", "familie": None}
    return d

# ---------------- Startbedingungen V1/V2 (Opus R5) ----------------
def v1_rollen(d):      # V1: rdl rom-knie, spine 12 nur im Stand (Umkehr ausdruecklich gerade) - Basisnorm spine@alle muss im Stand greifen
    a = [x for x in d["anpassungen"] if x["id"] == "rom-knie"][0]
    a["keyframes"].setdefault("stand", {}).setdefault("pose", {})["spine"] = 12
    a["keyframes"]["unten"]["pose"]["spine"] = 0
    return d

def v2_ohne_umkehr_typ(d):   # V2: dynamische Pose in Muster ohne umkehr_typ (rumpf-stabil) -> Fehler
    d["_meta"] = {"muster": "rumpf-stabil", "familie": None}
    return d

def r5_bank_hoehe(d):  # neu_r5 Fall 2: Brust auf Bankhoehe
    a = [x for x in d["anpassungen"] if x["id"] == "erhoeht"][0]
    a["keyframes"]["unten"]["fix"] = [f if f.get("point") != "chest_mid" else {"point": "chest_mid", "on": {"y": 44}}
                                      for f in a["keyframes"]["unten"]["fix"]]
    return d

def r5_haende_vorn(d): # neu_r5 Fall 3: Haende 14 cm weiter vorn
    a = [x for x in d["anpassungen"] if x["id"] == "erhoeht"][0]
    a["keyframes"]["oben"]["fix"] = [f if f.get("point") != "palm_l" else {"point": "palm_l", "at": [25, 43, 24]}
                                     for f in a["keyframes"]["oben"]["fix"]]
    return d

def r5_rundruecken(d): # neu_r5 Fall 1: Rundruecken im Stand
    a = [x for x in d["anpassungen"] if x["id"] == "rom-knie"][0]
    a.setdefault("keyframes", {}).setdefault("stand", {}).setdefault("pose", {})["spine"] = 25
    return d

def kontakt_gleiten(d):   # Kontaktregel: lasttragende Ferse gleitet 3 cm (Stand x -4 -> -1)
    k = d["keyframes"][1]
    k["fix"] = [{"point": "heel_l", "at": [-1, 0, None]} if f.get("point") == "heel_l" else f for f in k["fix"]]
    return d


# ---------------- Prio-1-Piloten (Requisiten) ----------------
def p1_langhantel_ellbogen(d):   # P1 langhantel: Stange haengt am Ellbogen statt an den Haenden (A1)
    for p in d["props"]:
        if p["type"] == "langhantel":
            p["to"] = "elbow_l"
    return d

def p1_rack_verdeckt(d):         # P1 rack: Pfosten vorn vor der Hueft-Marke und nicht hinter der Figur -> Marker verdeckt (A2)
    for p in d["props"]:
        if p["type"] == "rack":
            p["x"], p["layer"] = 36, "auto"
    return d

def p1_schraegbank_verschoben(d):   # P1 schraegbank: Lehne 70 cm weiter vorn -> Ruecken liegt nicht auf (A1)
    for p in d["props"]:
        if p["type"] == "schraegbank":
            p["pivot"] = [p["pivot"][0] + 70, p["pivot"][1]]
    return d

def _prop(d, typ, **kw):
    for p in d["props"]:
        if p["type"] == typ:
            p.update(kw)
    return d

def p2_pullbar_verschoben(d):    # P2 pullbar: Stange 25 cm zu hoch -> Haende greifen ins Leere (A1)
    return _prop(d, "pullbar", y=240)

def p2_dipstation_breite(d):     # P2 dipstation: Holme zu weit auseinander -> Haende neben dem Holm (A1)
    return _prop(d, "dipstation", zb=42)

def p4_hyperbank_verschoben(d):   # P4 hyperextensionbank: Fersenplatte 25 cm verschoben -> Ferse ohne Auflage (A1)
    for p in d["props"]:
        if p["type"] == "hyperextensionbank":
            p["platte"] = [p["platte"][0] + 25, p["platte"][1]]
    return d

def p4_scottbank_verschoben(d):   # P4 scottbank: Polster 40 cm nach vorn -> Ellbogen ohne Auflage (A1)
    for p in d["props"]:
        if p["type"] == "scottbank":
            p["pad_top"] = [p["pad_top"][0] + 40, p["pad_top"][1]]
    return d

def p4_trapbar_am_ellbogen(d):    # P4 trapbar: Rahmen haengt am Ellbogen statt an der Hand (A1)
    for p in d["props"]:
        if p["type"] == "trapbar":
            p["attach"] = "elbow_l"
    return d

def p4_trapbar_rahmen_zu_kurz(d):   # P4 trapbar: Rahmen nur 20 cm lang -> Fuesse stehen ausserhalb (Rahmen-Check)
    for p in d["props"]:
        if p["type"] == "trapbar":
            p["laenge"] = 20
    return d

def p4_trapbar_fuesse_breit(d):   # P4 trapbar: Griffe enger als die Standbreite -> Fuesse ausserhalb des Rahmens, Hand nicht am Griff
    for p in d["props"]:
        if p["type"] == "trapbar":
            p["griff_z"] = 8
    return d

def p4_assist_griff_verschoben(d):   # P4 assist_maschine: Griffstange 40 cm tiefer -> Hand ohne Griff (A1)
    for p in d["props"]:
        if p["type"] == "assist_maschine":
            p["griff_y"] = p["griff_y"] - 40
    return d

def p4_hackmaschine_verschoben(d):   # P4 hackmaschine: Schlitten 60 cm verschoben -> Ruecken ohne Auflage (A1)
    for p in d["props"]:
        if p["type"] == "hackmaschine":
            p["pivot"] = [p["pivot"][0] + 60, p["pivot"][1]]
    return d

def p8_rudern_stange_hoch(d):    # P8 umgekehrtes-rudern: feste Stange 25 cm zu hoch -> Haende greifen ins Leere (A1)
    for p in d["props"]:
        if p["type"] in ("cyl", "box"):
            p["at"] = [p["at"][0], p["at"][1] + 25, p["at"][2]]
    return d

def p8_rudern_querstrebe(d):     # P8: Requisit pullbar statt freier Stange -> Querstrebe auf Stangenhoehe steckt im Brustkorb (S7)
    bar = next(p for p in d["props"] if p["type"] == "cyl")
    d["props"] = [d["props"][0], {"type": "pullbar", "x": bar["at"][0], "y": bar["at"][1], "zb": 54}]
    return d

def p9_tisch_zu_hoch(d):         # P9 tisch: Tisch 20 cm zu hoch -> Haende greifen ins Leere (A1)
    for p in d["props"]:
        if p["type"] == "tisch":
            p["hoehe"] += 20
    return d

def p9_tisch_ueber_brust(d):     # P9 tisch: Kante 30 cm kopfwaerts -> Rumpf steckt in der Platte (S7)
    for p in d["props"]:
        if p["type"] == "tisch":
            p["x"] -= 30
    return d

def p11_bank_unter_bauch(d):     # P11 liegestuetz-erhoeht: Bank 16 cm fusswaerts -> Rumpf steckt an der Umkehr in der Auflage (S7)
    for p in d["props"]:
        if p["type"] == "bench":
            p["x"] = [p["x"][0] - 16, p["x"][1] - 16]
    return d

def p13_zarge_versetzt(d):   # P13 wand_tuerrahmen: Zarge 10 cm zur Seite -> Zughand greift ins Leere (A1)
    return _prop(d, "wand_tuerrahmen", zb=55)

def p17_bank_im_ruecken(d):   # P17 hip-thrust: Bank 12 cm fusswaerts -> Ruecken steckt in der Bankkante statt aufzuliegen (S7)
    for p in d["props"]:
        if p["type"] == "bench":
            p["x"] = [p["x"][0] + 12, p["x"][1] + 12]
    return d

def p19_lh_fehler_griff_weit(d):   # P19 lh-hip-thrust: Fehlerspur hohlkreuz greift oben 13 cm weiter aussen -> Haende rutschen (S1)
    for f in d["fehler"]:
        if f["id"] == "hohlkreuz":
            for k in f["keyframes"]["oben"]["fix"]:
                if k["point"] == "grip_l":
                    k["offset"][2] = 40
    return d

def p10_trx_anker_versetzt(d):   # P10 trx: Anker 110 cm versetzt -> Gurtlaenge aendert sich im Zug (A1, trx)
    for p in d["props"]:
        if p["type"] == "trx":
            p["anker"] = [p["anker"][0] - 110, p["anker"][1]]
    return d

def p4_hack_platte_steil(d):     # P4 hackenschmidt: Fussplatte 50 statt 20 Grad (alter Versuch) -> Fuesse ohne Auflage (A1)
    for p in d["props"]:
        if p["type"] == "hackmaschine":
            p["platte"] = dict(p["platte"], tilt=50)
    return d

def p3_maschinensitz_verschoben(d):   # P3 maschinensitz: Sitz/Lehne 60 cm zu weit vorn -> Gesaess und Ruecken ohne Auflage (A1)
    for p in d["props"]:
        if p["type"] == "maschinensitz":
            p["pivot"] = [p["pivot"][0] + 60, p["pivot"][1]]
    return d

def p3_beinstrecker_griffe_verschoben(d):   # P3 maschinensitz.griffe: Seitengriffe 30 cm zu hoch -> Haende greifen ins Leere (A1)
    for p in d["props"]:
        if p["type"] == "maschinensitz" and p.get("griffe"):
            p["griffe"] = dict(p["griffe"], y=p["griffe"]["y"] + 30)
    return d

def lh_fehler_griff_weit(d):   # LH-Bank Nachbesserung: Fehlerspur ellbogen-90 greift unten 20 cm breiter als oben -> Haende rutschen (S1)
    for f in next(x for x in d["fehler"] if x["id"] == "ellbogen-90")["keyframes"]["unten"]["fix"]:
        if f.get("point") == "grip_l":
            if "to" in f:
                f["offset"] = [f["offset"][0], f["offset"][1], 46]
            else:
                f["on"] = {"z": 46}
    return d

def p3_hebelarm_am_ellbogen(d):  # P3 hebelarm: Hebel endet am Ellbogen statt am Griff (A1)
    return _prop(d, "hebelarm", to="elbow_l")

def p5_band_am_ellbogen(d):    # P5 band: Bandende haengt am Ellbogen statt an der Hand (A1)
    for p in d["props"]:
        if p["type"] == "band":
            p["segmente"] = [[("elbow_l" if a == "grip_l" else a), b] for a, b in p["segmente"]]
    return d

def p5_band_schwebt(d):       # P5 band/Matte: Matte 60 cm verschoben -> Sitz/Ferse ohne Auflage (A1)
    for p in d["props"]:
        if p["type"] == "mat":
            p["x"] = [p["x"][0] + 200, p["x"][1] + 200]
    return d

# ---------------- Opus Pilot P1-P7 (08.12.2026): Stopp-Regel-Klassen S1-S3, Muster-Norm, wand_tuerrahmen ----------------
def palt(i):   # Stand Pilot vor der Nachbesserung (render/tests/pilot_alt/), Mangel von der Opus-Sichtpruefung gefunden
    return lambda: load_json(os.path.join(HERE, "pilot_alt", i + ".json"))

def galt(name):   # Opus-Gate 2 (09.12.2026): Kaputtfaelle liegen fest in render/tests/kaputt/<name>.json (Stand vor der Nachbesserung)
    return lambda: load_json(os.path.join(HERE, "kaputt", name + ".json"))

def s2_fehler_aendert_geraet(d):   # S2: Bewegungsfehler mit veraenderter Bank (nur Breite, sonst unauffaellig)
    pr = copy.deepcopy(d["props"])
    for p in pr:
        if p["type"] == "bench":
            p["w"] = p.get("w", 30) + 4
    d["fehler"][0]["props"] = pr
    return d

def s3_isometrisch_dynamisch(d):   # S3: dynamische Familie, Pose als isometrisch markiert (umgeht A5/Umkehr-Pflicht)
    d["isometric"] = True
    return d

def p7_wand_verschoben(d):         # P7 wand_tuerrahmen: Wand 30 cm weiter weg -> Haende ohne Auflage (A1)
    for p in d["props"]:
        if p["type"] == "wand_tuerrahmen":
            p["x"] = p["x"] + 30
    return d


def p12_stuhl_zurueck(d):     # P12 sitz-steh: Stuhl 30 cm zu weit hinten -> Gesaess setzt ins Leere (A1)
    for p in d["props"]:
        if p["type"] == "box":
            p["at"][0] -= 30
    return d


def p14_deadbug_hohlkreuz(d):   # P14 dead-bug: Basis streckt mit Hohlkreuz (Becken kippt, LWS hebt ab) -> Kernnorm LWS am Boden
    kf = d["keyframes"][1]
    kf["pose"].update(trunk=-86, spine=-16)
    kf["fix"] = [f for f in kf["fix"] if f["point"] != "shoulder_blade"]
    kf["free"] = ["root", "spine", "neck"]
    return d


def p15_kabelcurl_griff_rutscht(d):   # P15 kabel-curl: ohne Aussenrotation oben laufen die Haende auf der Stange zusammen (S1)
    d["keyframes"][1]["pose"]["shoulder_rot_l"] = 20
    return d


def p16_bank_kurz(d):   # P16 kh-rudern-einarmig: Bank endet vor der Stuetzhand -> palm_r ohne Auflage (A1)
    for p in d["props"]:
        if p["type"] == "bench":
            p["x"] = [p["x"][0], 36]
    return d


# ---------------- Requisit-Batch Hantelachse (Opus 27.12.2026, Befund Gate 9 hammercurl) ----------------
def _hanteln(d, **kw):
    for p in d["props"]:
        if p["type"] == "dumbbell":
            for k, v in kw.items():
                if v is None:
                    p.pop(k, None)
                else:
                    p[k] = v
    return d

def rh_hammer_weltachse(d):   # hammercurl mit weltfester Achse [1,0,0]: Unterarm waagerecht -> Griff parallel zum Unterarm (HA)
    return _hanteln(d, achse=None, axis=[1, 0, 0])

def rh_hammer_achse_laengs(d):   # Achse im Hand-System entlang des Unterarms ([0,1,0]) -> Griff laengs statt quer (HA)
    return _hanteln(d, achse="hand", axis=[0, 1, 0])

def rh_achse_unbekannt(d):   # unbekannter Achsbezug
    return _hanteln(d, achse="unterarm")

def p18_wandsitz_wand_zurueck(d):   # P18 wandsitz: Wand 8 cm zu weit hinten -> Ruecken lehnt ins Leere (A1)
    for p in d["props"]:
        if p["type"] == "box":
            p["at"][0] -= 8
    return d


def p20_stirnpolster_weg(d):   # P20 kh-rudern-vorgebeugt, Anpassung abstuetzen: Polster 8 cm weg -> Stirn lehnt ins Leere (A1)
    for p in d["anpassungen"][0]["props"]:
        if p["type"] == "box" and p.get("rot_z"):
            p["at"][0] += 8
    return d


def p20_ellbogen_nicht_hinten(d):   # P20 kh-rudern-vorgebeugt: halber Zug, Ellbogen bleibt vor der Rumpflinie
    d["keyframes"][1]["pose"].update(shoulder_l=20, elbow_l=70)
    return d


def _kb(d, attach="grip_l", axis=(1, 0, 0)):   # Gate 11 Requisit-Abnahme Kettlebell: Hanteln -> KB links
    d["props"] = [p for p in d["props"] if p["type"] != "dumbbell"] + [{"type": "kettlebell", "attach": attach, "axis": list(axis)}]
    for a in d.get("anpassungen", []):
        if a.get("props"):
            a["props"] = [p for p in a["props"] if p["type"] != "dumbbell"] + [{"type": "kettlebell", "attach": attach, "axis": list(axis)}]
    return d


def g11_kb_am_ellbogen(d):   # Kettlebell haengt am Ellbogen statt in der Hand (A1)
    return _kb(d, attach="elbow_l")


def g11_kb_achse_senkrecht(d):   # Kettlebell-Griff senkrecht (kein gueltiger Griff)
    return _kb(d, axis=(0, 1, 0))


def g11_dgriff_achse_null(d):   # D-Griff mit Nullachse
    for p in d["props"]:
        if p["type"] == "cable":
            p["handle"], p["handle_axis"] = "d", [0, 0, 0]
    return d


# ---------------- Rig-Paket Zehengelenk + pelvis_rot (27.12.2026) ----------------
# Grundlage: FK-Probeposen render/tests/rig/*.json (erzeugt von out/review/rig_paket/probe/fixtures.py, keine abgenommenen
# Posen); sie muessen selbst sauber sein (Gegenprobe unten).
def rig(i):
    return lambda: load_json(os.path.join(HERE, "rig", i + ".json"))


def _oben(d):
    return next(k for k in d["keyframes"] if k["name"] == "oben")


def rig_waden_ohne_zehen(d):   # Fersenhub 9,8 cm mit starrem Fuss (toe 0, nicht frei): Zehen 4 cm im Boden
    k = _oben(d)
    k["pose"]["toe_l"] = 0
    k["fix"] = [f for f in k["fix"] if f.get("point") != "toe_l"]
    k["free"] = ["root"]
    return d


def rig_toe_ueber_anschlag(d):   # Zehen 88 Grad gestreckt vorgegeben (A3-Normalbereich 0..85)
    k = _oben(d)
    k["pose"]["toe_l"] = 88
    k["fix"] = [f for f in k["fix"] if f.get("point") != "toe_l"]
    k["free"] = ["root"]
    return d


def rig_ballenstand_zehen_in_luft(d):   # Ballenstand, Zehen 70 statt flach: Zehen stehen in der Luft (Norm Zehen flach am Boden)
    k = _oben(d)
    k["pose"]["toe_l"] = 70
    k["fix"] = [f for f in k["fix"] if f.get("point") != "toe_l"]
    k["free"] = ["root"]
    return d


def rig_becken_kippt_ohne_ausgleich(d):   # pelvis_rot 15 ohne spine_rot-Ausgleich: Oberkoerper rollt mit, Schulter hebt ab
    f = next(x for x in d["fehler"] if x["id"] == "becken-kippt")
    f["keyframes"]["oben"]["pose"]["spine_rot"] = 0
    return d


FAELLE = [
    ("1_variante_ohne_wirkung", "kh-bankdruecken", k1, ["Normwert verfehlt: T-Form"]),
    ("2_rest_im_gelenk", "latzug-breit", k2, ["am Anschlag", "Fixpunkt-Rest"]),
    ("3_ueberschwinger_kollision", "glute-bridge", k3, ["Kollision thigh_l / thigh_r"]),
    ("4_ansicht2_ohne_kriterium", "liegestuetz", k4, ["Ansicht 2: Kamera von oben", "Ansicht 2: Pfeilform"]),
    ("4b_marker_verdeckt", "crunch", k4b, ["verdeckt"]),
    ("4c_fehler_in_ansicht_unsichtbar", "glute-bridge", k4c, ["kaum sichtbar"]),
    ("5_fehler_ohne_zentrale_norm", "kh-rdl", k5, ["keine zentrale Norm"]),
    ("6_fixpunkt_rest", "liegestuetz", k6, ["Fixpunkt-Rest"]),
    ("A1a_bank_verschoben", "kh-bankdruecken", a1_bank, ["liegt nicht auf Boden/Requisit", "im Requisit"]),
    ("A1b_hantel_am_ellbogen", "kh-seitheben", a1_hantel, ["statt an grip_"]),
    ("A1c_kontakt_neben_requisit", "liegestuetz", a1_breite, ["Kontakt palm_l liegt nicht auf Boden/Requisit"]),
    ("A2_platte_ueber_fuessen", "beinpresse", a2_platte, ["Füße auf der Platte sichtbar", "von Requisit"]),
    ("A3a_handgelenk_explizit", "latzug-breit", a3_wrist, ["wrist_l = -90 ausserhalb des physiologischen"]),
    ("A3b_seitheben_extrem", "kh-seitheben", a3_seitheben, ["wrist_l = -88 ausserhalb", "shoulder_rot_l = 88 ausserhalb"]),
    ("A3c_fehlerspur_extrem", "kh-rdl", a3_fehler, ["shoulder_rot_l = 90 ausserhalb"]),
    ("A4_mirror_ohne_rechts", "kh-seitheben", a4_mirror, ["Seiten ungleich"]),
    ("A5a_tempo_vertauscht", "kh-bankdruecken", a5_tempo, ["Tempo: exzentrisch", "Tempo: Weg zur Umkehr"]),
    ("A5b_cue_zu_lang", "kh-bankdruecken", a5_cue, ["Cue zu lang"]),
    ("A5c_cue_offset", "latzug-breit", a5_offset, ["offset 4.0 ausserhalb"]),
    ("A6_anpassung_gegen_basisnorm", "liegestuetz", a6_anpassung, ["Basisnorm verfehlt (A6"]),
    ("A7_schwebt", "kh-rdl", a7_schwebt, ["schwebt"]),
    ("V1_rollen_spine_nur_im_stand", "kh-rdl", v1_rollen, ["Basisnorm verfehlt (A6"]),
    ("V2_kein_umkehr_typ", "crunch", v2_ohne_umkehr_typ, ["kein umkehr_typ"]),
    ("R5_1_rdl_rundruecken_stand", "kh-rdl", r5_rundruecken, ["Normwert verfehlt", "Basisnorm verfehlt"]),
    ("R5_2_bank_brusthoehe", "liegestuetz", r5_bank_hoehe, ["Normwert verfehlt", "Basisnorm verfehlt"]),
    ("R5_3_haende_vorn", "liegestuetz", r5_haende_vorn, ["Normwert verfehlt", "Basisnorm verfehlt"]),
    ("K_kontakt_gleitet", "kh-rdl", kontakt_gleiten, ["Kontaktregel"]),
    ("A7b_flug_ueber_grenze", "kh-rdl", a7_flug_grenze, ["Flug-Grenze 18 cm der Familie seilspringen ueberschritten"]),
    ("A3d_aussenrotation_arm_unten", "kh-seitheben", a3_aussenrotation_unten, ["shoulder_rot_l = -75 ausserhalb"]),
    ("A5d_isometrische_familie_dynamisch", "crunch", a5_isometrisch_dynamisch, ["ist isometrisch"]),
    ("P1_langhantel_am_ellbogen", "lh-bankdruecken", p1_langhantel_ellbogen, ["Stange haengt an 'elbow_l'"]),
    ("P1_rack_verdeckt", "lh-bankdruecken", p1_rack_verdeckt, ["von Requisit"]),
    ("P1_schraegbank_verschoben", "kh-schraegbankdruecken", p1_schraegbank_verschoben, ["liegt nicht auf Boden/Requisit"]),
    ("P4_hyperbank_verschoben", "hyperextension", p4_hyperbank_verschoben, ["liegt nicht auf Boden/Requisit"]),
    ("P4_scottbank_verschoben", "sz-scottcurl", p4_scottbank_verschoben, ["liegt nicht auf Boden/Requisit"]),
    ("P4_trapbar_am_ellbogen", "trap-bar-kreuzheben", p4_trapbar_am_ellbogen, ["liegt nicht auf Boden/Requisit"]),
    ("P4_trapbar_rahmen_zu_kurz", "trap-bar-kreuzheben", p4_trapbar_rahmen_zu_kurz, ["steht nicht im Rahmen der Trap-Bar"]),
    ("P4_trapbar_griffe_zu_eng", "trap-bar-kreuzheben", p4_trapbar_fuesse_breit, ["Hand haelt die Trap-Bar nicht am Griff"]),
    ("P4_assist_griff_verschoben", "klimmzug-assist-maschine", p4_assist_griff_verschoben, ["liegt nicht auf Boden/Requisit"]),
    ("P2_pullbar_verschoben", "klimmzug", p2_pullbar_verschoben, ["liegt nicht auf Boden/Requisit"]),
    ("P2_dipstation_breite", "dips-brust", p2_dipstation_breite, ["liegt nicht auf Boden/Requisit"]),
    ("P3_maschinensitz_verschoben", "brustpresse-maschine", p3_maschinensitz_verschoben, ["liegt nicht auf Boden/Requisit"]),
    ("P3_beinstrecker_griffe_verschoben", "beinstrecker", p3_beinstrecker_griffe_verschoben, ["Kontakt grip_l liegt nicht auf Boden/Requisit"]),
    ("P3_hebelarm_am_ellbogen", "brustpresse-maschine", p3_hebelarm_am_ellbogen, ["Hebelarm endet an 'elbow_l'"]),
    ("P8_rudern_stange_hoch", "umgekehrtes-rudern", p8_rudern_stange_hoch, ["liegt nicht auf Boden/Requisit"]),
    ("P8_rudern_querstrebe_im_brustkorb", "umgekehrtes-rudern", p8_rudern_querstrebe, ["(S7)"]),
    ("P9_tisch_zu_hoch", "tisch-rudern", p9_tisch_zu_hoch, ["liegt nicht auf Boden/Requisit"]),
    ("P9_tisch_kante_ueber_brust", "tisch-rudern", p9_tisch_ueber_brust, ["(S7)"]),
    ("P11_lst_erhoeht_bank_unter_bauch", "liegestuetz-erhoeht", p11_bank_unter_bauch, ["(S7)"]),
    ("P17_hip_thrust_bank_im_ruecken", "hip-thrust", p17_bank_im_ruecken, ["(S7)"]),
    ("P19_lh_hip_thrust_griff_rutscht", "lh-hip-thrust", p19_lh_fehler_griff_weit, ["Griffabstand an der starren Stange"]),
    ("P16_rudern_kh_bank_vor_stuetzhand_zu_kurz", "kh-rudern-einarmig", p16_bank_kurz, ["palm_r liegt nicht auf Boden/Requisit"]),
    ("P13_tuerrahmen_zarge_versetzt", "tuerrahmen-rudern", p13_zarge_versetzt, ["liegt nicht auf Boden/Requisit"]),
    ("P12_sitz_steh_stuhl_zurueck", "sitz-steh", p12_stuhl_zurueck, ["liegt nicht auf Boden/Requisit"]),
    ("P14_dead_bug_hohlkreuz_in_basis", "dead-bug", p14_deadbug_hohlkreuz, ["LWS bleibt am Boden"]),
    ("P10_trx_anker_versetzt", "trx-rudern", p10_trx_anker_versetzt, ["trx: Laenge"]),
    # Opus-Gate 6 (26.12.2026): Fehlerspur huefte-haengt zeigte zusaetzlich Arme vorn / Brust weg von den Griffen (Stand vor der Nachbesserung)
    ("S10_rudern_hh_arme_vorn_tisch", galt("S10_rudern_hh_arme_vorn_tisch"), None, ["Ellbogen nicht vor der Rumpflinie"]),
    ("S10_rudern_hh_halber_weg_trx", galt("S10_rudern_hh_halber_weg_trx"), None, ["Brust trotzdem an Stange/Kante/Griffen", "Ellbogen nicht vor der Rumpflinie"]),
    ("P4_hackmaschine_verschoben", "hackenschmidt", p4_hackmaschine_verschoben, ["liegt nicht auf Boden/Requisit"]),
    ("P4_hack_platte_steil", "hackenschmidt", p4_hack_platte_steil, ["liegt nicht auf Boden/Requisit", "Normwert verfehlt"]),
    ("P5_band_am_ellbogen", "band-rudern-sitzend", p5_band_am_ellbogen, ["Band haengt an 'elbow_l'"]),
    ("P5_band_matte_verschoben", "band-rudern-sitzend", p5_band_schwebt, ["liegt nicht auf Boden/Requisit"]),
    ("S1_stange_griff_rutscht_lh", palt("lh-bankdruecken"), None, ["Griffabstand an der starren Stange"]),
    ("S1_lh_fehler_griff_weit", "lh-bankdruecken", lh_fehler_griff_weit, ["Griffabstand an der starren Stange"]),
    ("S1_stange_griff_rutscht_sz", palt("sz-scottcurl"), None, ["Griffabstand an der starren Stange"]),
    ("S2_fehler_aendert_geraet", "kh-bankdruecken", s2_fehler_aendert_geraet, ["(S2)"]),
    ("S2_beinstrecker_lehne_kippt", palt("beinstrecker"), None, ["(S2)"]),
    ("S3_isometrisch_dynamische_familie", "kh-bankdruecken", s3_isometrisch_dynamisch, ["(S3/A5)"]),
    ("S4_ellbogen_ueber_griff_klimmzug", palt("klimmzug"), None, ["Unterarm hängt unter dem Griff"]),
    ("S5_schulterdruecken_v_oben", palt("kh-schulterdruecken"), None, ["Hanteln über den Schultern, kein V"]),
    ("P7_wand_verschoben", "waden-dehnung-wand", p7_wand_verschoben, ["liegt nicht auf Boden/Requisit"]),
    ("S6_schulterdruecken_hohlkreuz_durch_lehne", galt("S6_schulterdruecken_hohlkreuz_durch_lehne"), None, ["hinter der Lehnenflaeche", "(S6)"]),
    ("S6_beinstrecker_schwung_kopf_in_stuetze", galt("S6_beinstrecker_schwung_kopf_in_stuetze"), None, ["hinter der Lehnenflaeche", "(S6)"]),
    ("S7_assist_knie_im_stapel", galt("S7_assist_knie_im_stapel"), None, ["im Geraet", "(S7)"]),
    ("S8_waden_finger_in_wand", galt("S8_waden_finger_in_wand"), None, ["ohne Griff steckt", "(S8)"]),
    ("S9_waden_ferse_hebt_haltung", galt("S9_waden_ferse_hebt_haltung"), None, ["Vorderes Knie bleibt gebeugt"]),   # Opus-Gate 4: Fehlerspur aendert die Haltung
    ("B1_beinpresse_stand_r4", alt("beinpresse"), None, ["Füße auf der Platte sichtbar", "von Requisit"]),
    ("B2_liegestuetz_erhoeht_stand_r4", alt("liegestuetz"), None, ["Kontakt palm_l liegt nicht auf Boden/Requisit"]),
    ("P15_curl_kabelstange_griff_rutscht", "kabel-curl", p15_kabelcurl_griff_rutscht, ["Griffabstand an der starren Stange"]),
    ("HA_hammercurl_hantelachse_weltfest", "hammercurl", rh_hammer_weltachse, ["(HA Hantelachse)"]),
    ("HA_hammercurl_hantelachse_laengs", "hammercurl", rh_hammer_achse_laengs, ["(HA Hantelachse)"]),
    ("HA_dumbbell_achse_unbekannt", "hammercurl", rh_achse_unbekannt, ["achse 'unterarm' unbekannt"]),
    ("P18_wandsitz_wand_zurueck", "wandsitz", p18_wandsitz_wand_zurueck, ["liegt nicht auf Boden/Requisit"]),
    ("P20_rudern_vorgebeugt_stirnpolster_weg", "kh-rudern-vorgebeugt", p20_stirnpolster_weg, ["liegt nicht auf Boden/Requisit"]),
    ("P20_rudern_vorgebeugt_ellbogen_vorn", "kh-rudern-vorgebeugt", p20_ellbogen_nicht_hinten, ["Ellbogen hinter der Rumpflinie"]),
    ("G11_kettlebell_am_ellbogen", "kh-rudern-vorgebeugt", g11_kb_am_ellbogen, ["kettlebell haengt an 'elbow_l'"]),
    ("G11_kettlebell_achse_senkrecht", "kh-rudern-vorgebeugt", g11_kb_achse_senkrecht, ["kettlebell axis [0, 1, 0] ungueltig"]),
    ("G11_dgriff_achse_null", "kabel-rudern-breit", g11_dgriff_achse_null, ["cable handle_axis [0, 0, 0] ungueltig"]),
    ("RIG_wadenheben_ohne_zehen", rig("wadenheben"), rig_waden_ohne_zehen, ["im Boden"]),
    ("RIG_toe_ueber_anschlag", rig("wadenheben"), rig_toe_ueber_anschlag, ["toe_l = 88 ausserhalb des physiologischen"]),
    ("RIG_ballenstand_zehen_in_luft", rig("wadenheben"), rig_ballenstand_zehen_in_luft, ["Zehen flach am Boden"]),
    ("RIG_becken_kippt_ohne_ausgleich", rig("hip-thrust-einbeinig"), rig_becken_kippt_ohne_ausgleich, ["Schultern bleiben flach auf der Bank"]),
]
RIG_PROBEN = ["wadenheben", "hip-thrust-einbeinig"]

ok_all = True
os.makedirs(os.path.join(HERE, "kaputt"), exist_ok=True)
for name, base, fn, expect in FAELLE:
    d = base() if callable(base) else pose(base)
    if fn:
        d = fn(d)
    mo = d.pop("_meta", None)
    with open(os.path.join(HERE, "kaputt", name + ".json"), "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=2)
    meta = P.ex_meta_for(d["id"])
    if mo:
        meta = dict(meta or {}, **mo)
    errs, warns, _ = P.check(d, meta)
    hits = [e for e in errs if any(x in e for x in expect)]
    ok = bool(hits)
    ok_all &= ok
    print(f"{'GEFANGEN ' if ok else 'NICHT GEFUNDEN'} {name:34s} ({len(errs)} Fehler)")
    for h in hits[:2]:
        print("      ", h[:160])
# Gegenprobe: alle 10 freigegebenen Posen sind fehlerfrei
for i in ALLE:
    errs, warns, _ = P.check(pose(i), P.ex_meta_for(i))
    print(f"{'SAUBER   ' if not errs else 'FEHLER   '} {i} (Original){'' if not warns else ' - Warnungen: ' + '; '.join(warns)[:140]}")
    for e in errs[:3]:
        print("      ", e[:160])
    ok_all &= not errs
# Gegenprobe Rig-Paket: die FK-Probeposen (Zehengelenk, pelvis_rot) sind fehlerfrei
for i in RIG_PROBEN:
    errs, warns, _ = P.check(rig(i)(), P.ex_meta_for(i))
    print(f"{'SAUBER   ' if not errs else 'FEHLER   '} {i} (Rig-Probe){'' if not warns else ' - Warnungen: ' + '; '.join(warns)[:140]}")
    for e in errs[:3]:
        print("      ", e[:160])
    ok_all &= not errs
print("ERGEBNIS:", "alle Faelle gefangen, alle Originale sauber" if ok_all else "NICHT BESTANDEN")
sys.exit(0 if ok_all else 1)
