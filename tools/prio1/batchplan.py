#!/usr/bin/env python3
"""Erzeugt tools/prio1_batches.json und out/review/prio1_batchplan.md aus normen_prio1_vorschlag.json + exercises.json."""
import json, os, sys, collections
PROJ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
NV = json.load(open(os.path.join(PROJ, "data/poses/normen_prio1_vorschlag.json")))
EX = json.load(open(os.path.join(PROJ, "data/exercises.json"))); EX = EX if isinstance(EX, list) else EX["exercises"]
EXD = {e["id"]: e for e in EX}
ZU = NV["zuordnung"]
VORLAGEN = sorted(f[:-5] for f in os.listdir(os.path.join(PROJ, "data/poses")) if f.endswith(".json") and f not in ("normen.json", "pose.schema.json", "normen_prio1_vorschlag.json"))
TODO = [e["id"] for e in EX if e.get("prioritaet") == 1 and e["id"] not in VORLAGEN]
assert set(TODO) == set(ZU), (set(TODO) ^ set(ZU))

# ---- neue Requisiten (propgeom.expand_props: Composite -> Primitive box/cyl/sphere/line/floor) -------------------------------
PROPS = [
 ("schraegbank", "bench mit Winkel (Rückenlehne 30-85° um die Sitzkante), Sitzfläche waagerecht", "box x2 (Lehne gedreht + Sitz)", "upper_back/pelvis_back/head_back an der Lehne (A1), seat auf Sitz"),
 ("rack", "Hantelständer/Squat-Rack mit Haken und Sicherheitsstreben", "cyl x2 (Pfosten) + box (Haken) + line (Safety)", "Stange liegt auf Haken (Requisit trägt, hält) - kein Körperkontakt"),
 ("langhantel", "Stange + Scheiben (r 22,5) / SZ-Stange (gebogen, line-Kette)", "cyl (Stange) + cyl x4 (Scheiben) bzw. line-Kette (SZ)", "grip_l/_r an Stange (Griffbreite), Stange auf Rücken/Becken/Boden"),
 ("trapbar", "Hex-Rahmen mit Griffen und Scheiben", "line-Rahmen + cyl x2 Griffe + cyl Scheiben", "grip_l/_r seitlich (z ±26), Stand im Rahmen"),
 ("pullbar", "Klimmzugstange (frei/Rack), Griffweite verstellbar", "cyl (Stange) + cyl x2 (Pfosten)", "grip_l/_r an Stange, Hängen (Körper trägt nicht)"),
 ("dipstation", "Barrenholme (parallel, z ±24, y 105-115) / Hängegriffe mit Rückenpolster", "cyl x2 + cyl x2 (Pfosten) + box (Polster)", "grip_l/_r auf Holmen (Stütz), Unterarme/Rücken am Polster"),
 ("maschinensitz", "Gerätesitz mit Lehne (verstellbarer Winkel), Fußplatte/Rahmen", "box x2 (Sitz, Lehne) + box (Fußplatte)", "seat/pelvis_back/upper_back/head_back an Sitz+Lehne, ball/sole auf Fußplatte"),
 ("hebelarm", "Maschinen-Hebel mit Griff oder Polster (Brustpresse, Butterfly, Beinstrecker, Abduktion)", "line (Hebel) + cyl (Polster/Griff), Pivot-Winkel", "grip_l/_r am Griff bzw. Polster an shin_low/knee_front/Oberarm (A1-Polsterkontakt)"),
 ("hackmaschine", "Schlitten auf 45°-Schiene mit Schulterpolstern", "box (Schiene schräg) + box (Schlitten) + cyl (Schulterpolster)", "Schultern an Polstern, Füße auf Plattform"),
 ("assist_maschine", "Klimmzug-Assist: Kniepolster auf Plattform + Stange", "box (Plattform) + cyl (Stange)", "knee_front auf Polster, grip an Stange"),
 ("scottbank", "Preacher-Bank: schräges Armpolster + Sitz", "box (Polster 45-60° gekippt) + box (Sitz)", "Oberarme/Achseln auf Polster (A1: elbow_tip/uarm)"),
 ("hyperextensionbank", "Hyperextension: Hüftpolster + Fersenplatte", "box (Polster schräg) + box (Fersenplatte)", "Oberschenkel auf Polster, heel/ankle an Platte"),
 ("ab_roller", "Bauchroller: Rad mit zwei Griffen", "cyl (Rad r 8) + cyl (Achse/Griffe)", "grip_l/_r an Griffen, Rad rollt (Boden-Kontakt)"),
 ("band", "Widerstandsband / Miniband (gespanntes Band, Loop)", "line (Spannungsfarbe) mit Ankerpunkten", "kein Körperkontakt außer grip/Knöchel/Oberschenkel (Band hält nicht)"),
 ("trx", "Schlingentrainer: zwei Gurte vom Anker, Griffe", "line x2 + cyl x2 (Griffe)", "grip_l/_r an Griffen (Hängen; zieht)"),
 ("kabel-griffe", "Kabel-Aufsätze: Seil (zwei Enden), Stange, Knöchelmanschette", "cable.handle erweitert um rope/bar/ankle", "grip an Seil/Stange bzw. ankle_l (Manschette)"),
 ("laufband", "Laufband: Band (box), Seitenholme, Geländer, optionale Steigung", "box (Band) + box x2 (Seiten) + cyl (Geländer), Boden gekippt", "ball/heel auf Band (trägt A7), hands am Geländer"),
 ("ergometer", "Ergometer: Sattel, Kurbel, Pedale, Lenker", "box (Sattel) + cyl (Kurbel/Pedale) + line (Lenker)", "seat auf Sattel, ball auf Pedal, grip am Lenker"),
 ("crosstrainer", "Crosstrainer: Pedalplatten (Bahn), bewegliche Griffe", "box x2 (Pedale) + cyl x2 (Griffe, Schwingarm)", "sole auf Pedal, grip an Griffen"),
 ("rudergeraet", "Rudergerät: Schiene, Schlitten-Sitz, Fußplatten, Kette/Griff", "box (Schiene) + box (Sitz) + box (Fußplatten) + line (Kette)", "seat auf Sitz (verschiebt), ball auf Platte, grip an Griff"),
 ("springseil", "Springseil: zwei Griffe + Seilbogen", "cyl x2 + line-Kette (Bogen)", "grip_l/_r an Griffen"),
 ("wasser", "Wasseroberfläche (Brustlage, A7-Auflage mit 'trägt')", "floor-Variante (Farbe, y 0)", "Brust/Bauch auf Wasser (tragend)"),
 ("wand_tuerrahmen", "Wand/Türrahmen als Kontaktfläche (vertikal, z-Breite 100/8)", "box (Wand 200 hoch) / box x2 (Rahmen)", "palm/forearm an vertikaler Fläche (A1: Kontakt auf x-Fläche)"),
 ("handtuch_stoecke", "Handtuch-Schlinge / Walkingstöcke (optional)", "line / line x2", "grip an Enden (Handtuch), Stöcke nur Optik"),
]
PROP_IDS = {p[0] for p in PROPS}
# NF -> neue Requisiten (aus _meta.requisiten abgeleitet, auf Katalog gemappt)
KEYMAP = [("schraegbank", ["schraegbank"]), ("rack", ["rack"]), ("langhantel", ["langhantel", "bar (SZ)"]), ("trapbar", ["trapbar"]),
          ("pullbar", ["pullbar"]), ("dipstation", ["dipstation"]), ("maschinensitz", ["maschinensitz", "maschinensitz/liege"]),
          ("hebelarm", ["hebelarm"]), ("hackmaschine", ["hackmaschine"]), ("assist_maschine", ["assist_maschine"]), ("scottbank", ["scottbank"]),
          ("hyperextensionbank", ["hyperextensionbank"]), ("ab_roller", ["ab_roller"]), ("band", ["band", "miniband"]), ("trx", ["trx"]),
          ("laufband", ["laufband"]), ("ergometer", ["ergometer"]), ("crosstrainer", ["crosstrainer"]), ("rudergeraet", ["rudergeraet"]),
          ("springseil", ["springseil"]), ("wasser", ["wasser"]), ("wand_tuerrahmen", ["wand (box)", "tuerrahmen (box)", "box (Türrahmen)"]),
          ("handtuch_stoecke", ["handtuch"])]
def nf_props(nf):
    ts = {p["typ"] for p in NV["familien"][nf]["_meta"]["requisiten"]}
    out = {k for k, vs in KEYMAP if ts & set(vs)}
    if any("cable" in t for t in ts) and nf in ("face-pull", "trizepsdruecken", "kabel-curl", "pallof-press", "kabel-crunch", "glute-kickback", "holzhacker", "ueberzug-kabel", "fliegende-kabel"):
        out.add("kabel-griffe")
    if nf == "umgekehrtes-rudern": out.add("trx")
    return out
NFP = {nf: nf_props(nf) for nf in NV["familien"]}

# ---- Requisiten-Pilotbatches (je neues Requisit-Cluster ein kleiner Batch; die Piloten zaehlen als Posen der Familie) ----------------
PILOT = [
 ("P1", "Hantelbank-Set: Schrägbank, Rack, Langhantel", {"bankdruecken-lh": 1, "schraegbankdruecken": 1, "schulterdruecken-kh": 1}),
 ("P2", "Klimmzugstange, Dip-Station", {"klimmzug": 1, "dips": 1, "haengen": 1}),
 ("P3", "Maschinensitz + Hebelarm", {"brustpresse": 1, "rudern-maschine": 1, "beinstrecker": 1}),
 ("P4", "Spezialgeräte: Hackmaschine, Assist, Scottbank, Hyperextension, Trapbar", {"hackenschmidt": 1, "klimmzug-assist": 1, "scottcurl": 1, "hyperextension": 1, "trapbar-kreuzheben": 1}),
 ("P5", "Zubehör: Band/Miniband, TRX, Bauchroller, Kabel-Griffe", {"rudern-band": 1, "miniband-walk": 1, "umgekehrtes-rudern": 1, "ab-rollout": 1, "face-pull": 1}),
 ("P6", "Cardio-Geräte: Laufband, Ergometer, Crosstrainer, Rudergerät", {"gehen": ["laufband-gehen"], "ergometer": 1, "crosstrainer": 1, "rudergeraet": 1}),
 ("P7", "Umgebung: Wasser, Springseil, Wand/Türrahmen, Handtuch", {"schwimmen": 1, "seilspringen": 1, "waden-dehnung": 1, "brustdehnung-tuer": 1, "quadrizeps-dehnung": 1}),
]
MEM = {nf: list(NV["familien"][nf]["_meta"]["uebungen"]) for nf in NV["familien"]}
for n, e in NV["ergaenzungen"].items(): pass
used = set(); batches = []
for bid, titel, spec in PILOT:
    ids, nfs, props = [], [], set()
    for nf, k in spec.items():
        m = [x for x in (k if isinstance(k, list) else MEM[nf]) if x not in used][:(len(k) if isinstance(k, list) else k)]
        ids += m; used |= set(m); nfs.append(nf); props |= NFP[nf]
    batches.append(dict(id=bid, typ="requisiten", titel=titel, uebungen=ids, familien=nfs, neue_requisiten=sorted(props), requisiten_genutzt=sorted(props)))

# ---- Hauptbatches ------------------------------------------------------------------------------------------------------------
RANK = ["druecken-horizontal", "druecken-vertikal", "ziehen-vertikal", "ziehen-horizontal", "rumpf-stabil", "rumpf-beuge", "kniebeuge", "hueftbeuge", "isolation",
        "ausfallschritt", "rumpf-rotation", "mobilitaet", "cardio", "sprung", "tragen", "balance"]
def unit_key(nf):
    f = NV["familien"][nf]["_meta"]
    mu = f["muster"]
    # Isolation-Familien: Arme/Schulter vor Bein (Vorlage kh-seitheben); Reihenfolge innerhalb Modul bleibt
    return (RANK.index(mu) if mu in RANK else 99, list(NV["familien"]).index(nf))
units = []
for nf in sorted(NV["familien"], key=unit_key):
    rest = [x for x in MEM[nf] if x not in used]
    if nf in NV["ergaenzungen"]: pass
    if rest: units.append((nf, rest))
# lh-rdl (Ergaenzung zu rdl, Vorlage kh-rdl) als eigene Einheit direkt nach hueftbeuge-Familien
for n, e in NV["ergaenzungen"].items():
    units.append((n, [x for x in e["uebungen"] if x not in used]))
units.sort(key=lambda u: (unit_key(u[0]) if u[0] in NV["familien"] else (7, 0)))
cur, n_in = [], 0
MAXP = 25
out_b = []
def close():
    global cur
    if not cur: return
    out_b.append(cur); cur = []
for nf, ids in units:
    if sum(len(i) for _, i in cur) + len(ids) > MAXP: close()
    cur.append((nf, ids))
close()
for i, grp in enumerate(out_b, 1):
    ids = [x for _, l in grp for x in l]; nfs = [n for n, _ in grp]
    mus = []
    for n in nfs:
        mu = NV["familien"][n]["_meta"]["muster"] if n in NV["familien"] else "hueftbeuge"
        if mu not in mus: mus.append(mu)
    props = set()
    for n in nfs: props |= NFP.get(n, set())
    batches.append(dict(id=f"B{i}", typ="familien", titel=" / ".join(mus), uebungen=ids, familien=nfs, neue_requisiten=[]))
    batches[-1]["requisiten_genutzt"] = sorted(props)
# Pilot-Abhaengigkeiten
prop_first = {}
for b in batches:
    if b["typ"] == "requisiten":
        b["neue_requisiten"] = [p for p in b["neue_requisiten"] if p not in prop_first]
        for p in b["requisiten_genutzt"]: prop_first.setdefault(p, b["id"])
for b in batches:
    if b["typ"] == "familien":
        b["abhaengig_von"] = sorted({prop_first[p] for p in b["requisiten_genutzt"] if p in prop_first})
        # kleine Requisiten, die nur in Hauptbatches auftauchen
        miss = [p for p in b["requisiten_genutzt"] if p not in prop_first]
        if miss: b["neue_requisiten"] = miss; [prop_first.setdefault(p, b["id"]) for p in miss]
    b["posen"] = len(b["uebungen"])
    b["uebungs_familien"] = sorted({EXD[x].get("familie") for x in b["uebungen"]})
    b["normen_freizugeben"] = sorted({n for n in b["familien"]})
assert sorted(x for b in batches for x in b["uebungen"]) == sorted(TODO), "Uebungen nicht genau einmal"
assert all(b["posen"] <= 25 for b in batches)
unsich = {n: len(NV["familien"][n]["_meta"]["unsicherheiten"]) for n in NV["familien"]}
VORL = {"druecken-horizontal": "liegestuetz / kh-bankdruecken", "druecken-vertikal": "(keine; nächste: kh-bankdruecken)", "ziehen-vertikal": "latzug-breit",
        "ziehen-horizontal": "kabel-rudern-sitzend", "rumpf-stabil": "plank", "rumpf-beuge": "crunch", "kniebeuge": "beinpresse", "hueftbeuge": "kh-rdl / glute-bridge",
        "isolation": "kh-seitheben", "ausfallschritt": "NEU (Muster)", "rumpf-rotation": "NEU (Muster)", "mobilitaet": "NEU (Muster)", "cardio": "NEU (Muster)", "sprung": "NEU (Muster)", "tragen": "NEU (Muster)", "balance": "NEU (Muster)"}
for b in batches:
    b["vorlage_nah"] = sorted({VORL.get(NV["familien"][n]["_meta"]["muster"], "?") for n in b["familien"] if n in NV["familien"]} | ({"kh-rdl"} if any(n == "rdl" for n in b["familien"]) else set()))
json.dump({"stand": "Entwurf", "regeln": {"max_posen_je_batch": 25, "reihenfolge": "Requisiten-Piloten P1-P7, dann Vorlagen-nahe Muster, dann neue Muster (anim_batch_ablauf.md §1)",
                                          "freigabe": "Alle Familien eines Batches brauchen freigegebene Normen in normen.json (Ablauf §2) - Vorschlag: data/poses/normen_prio1_vorschlag.json"},
           "vorlagen_fertig": VORLAGEN, "neue_requisiten": [dict(id=p[0], beschreibung=p[1], primitive=p[2], kontakte=p[3], genutzt_von=sorted(n for n, s in NFP.items() if p[0] in s)) for p in PROPS],
           "batches": batches,
           "summe": dict(uebungen=len(TODO), batches=len(batches), requisiten_batches=len(PILOT), neue_requisiten=len(PROPS), familien=len(NV["familien"]) + len(NV["ergaenzungen"]))},
          open(os.path.join(PROJ, "tools/prio1_batches.json"), "w"), ensure_ascii=False, indent=1)
# ---- Markdown ----------------------------------------------------------------------------------------------------------------------
L = ["# Prio-1-Batchplan (Entwurf)", "",
     f"Stand: Entwurf für Opus. {len(TODO)} Posen offen (131 Prio-1 minus {len(VORLAGEN)} fertige Vorlagen: {', '.join(VORLAGEN)}). "
     f"{len(NV['familien'])} neue Norm-Familien + {len(NV['ergaenzungen'])} Ergänzung (rdl für lh-rdl). Maschinenlesbar: `tools/prio1_batches.json`.", "",
     "## Regeln (anim_batch_ablauf.md)", "- Je Batch ≤ 25 Posen; neue Requisiten zuerst in kleinen Piloten-Batches P1-P7 (je ≤ 5 Posen, Pilot-Posen zählen als echte Posen der Familie).",
     "- Vor jedem Batch: Normen aller Familien des Batches freigegeben (normen_prio1_pruefliste.md), sonst Start gesperrt.",
     "- Reihenfolge: Requisiten-Piloten, dann Vorlagen-nahe Muster (Drücken, Ziehen, Rumpf, Beine, Isolation), dann neue Muster (Ausfallschritt, Rumpf-Rotation, Mobilität, Cardio, Tragen, Balance).", "",
     "## Neue Requisiten (`propgeom.py` / `pose3d.expand_props`)", "",
     "Neue Composite-Typen werden nur in `expand_props` auf vorhandene Primitive (box/cyl/sphere/line/floor) abgebildet; der JS-Renderer arbeitet auf den expandierten Primitiven, braucht also keine Änderung.", "",
     "| Typ | Beschreibung | Primitive | Kontakte (A1/A7) | genutzt von (Norm-Familien) |", "|---|---|---|---|---|"]
for p in PROPS:
    gen = sorted(n for n, s in NFP.items() if p[0] in s)
    L.append(f"| `{p[0]}` | {p[1]} | {p[2]} | {p[3]} | {len(gen)}: {', '.join(gen[:8])}{' …' if len(gen) > 8 else ''} |")
L += ["", f"Summe: {len(PROPS)} neue Requisiten-Typen. Vorhanden: floor, mat, bench(+quer), box, cyl, roller, dumbbell, kettlebell, cable (handle d/v/none), bar, line.", "",
      "## Batches", "", "| Batch | Typ | Posen | Norm-Fam. | Übungs-Fam. | Neue Requisiten | Vorlagen-nah | hängt ab von |", "|---|---|---|---|---|---|---|---|"]
for b in batches:
    L.append(f"| {b['id']} | {b['typ']} | {b['posen']} | {len(b['familien'])} | {len(b['uebungs_familien'])} | {', '.join(b['neue_requisiten']) or '-'} | {', '.join(b['vorlage_nah'])} | {', '.join(b.get('abhaengig_von', [])) or '-'} |")
L.append("")
for b in batches:
    L += [f"### {b['id']} - {b['titel']} ({b['posen']} Posen)", ""]
    if b["typ"] == "requisiten": L.append(f"Neue Requisiten: {', '.join(b['neue_requisiten'])}.  ")
    elif b.get("abhaengig_von"): L.append(f"Setzt voraus: {', '.join(b['abhaengig_von'])} (Requisiten).  ")
    if b["typ"] == "familien" and b.get("neue_requisiten"): L.append(f"Zusätzlich neue Requisiten: {', '.join(b['neue_requisiten'])}.  ")
    L.append("Norm-Familien: " + ", ".join(f"`{n}`" for n in b["familien"]) + ".  ")
    L.append("Übungen: " + ", ".join(f"`{x}`" for x in b["uebungen"]) + ".")
    L.append("")
L += ["## Hinweise", "- Norm-Familien sind feiner als die Übungs-Familien aus exercises.json (viele Einzelübungen mit eigener Geometrie); die Batches sind daher nach Muster geschnitten (Spalte Übungs-Fam. = Familien laut exercises.json).",
      "- Eine Pose je Übung (121). Stichprobe/Stopp-Regel nach Ablauf §5-6. Familien, die mehrere Übungen teilen (z. B. `kniebeuge`: 4 Übungen), liegen im selben Batch.",
      "- Familien mit vielen Unsicherheiten (siehe Prüfliste) zuerst als Piloten-Pose erstellen, Normen eichen, dann Rest der Familie.",
      "- A7-Flugphasen (Springen/Laufen/Burpee/Hampelmann/Seilspringen): Entscheidung Opus nötig (Prüfliste, Abschnitt Entscheidungen), sonst blockiert die Cardio-Batches."]
open(os.path.join(PROJ, "out/review/prio1_batchplan.md"), "w").write("\n".join(L) + "\n")
print({b["id"]: b["posen"] for b in batches}, len(batches))
