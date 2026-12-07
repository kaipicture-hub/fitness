#!/usr/bin/env python3
"""Erzeugt out/review/normen_prio1_pruefliste.md aus data/poses/normen_prio1_vorschlag.json + tools/prio1_batches.json."""
import json, os, sys
PROJ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(PROJ, "render")); sys.path.insert(0, os.path.dirname(__file__))
import pose3d as P3, core
NV = json.load(open(os.path.join(PROJ, "data/poses/normen_prio1_vorschlag.json")))
BT = json.load(open(os.path.join(PROJ, "tools/prio1_batches.json")))
EX = json.load(open(os.path.join(PROJ, "data/exercises.json"))); EX = EX if isinstance(EX, list) else EX["exercises"]; EXD = {e["id"]: e for e in EX}
F = NV["familien"]
def rg(m):
    lo, hi = m.get("min"), m.get("max")
    f = lambda v: ("%g" % v)
    if lo is not None and hi is not None: return f"{f(lo)}..{f(hi)}"
    if lo is not None: return f">={f(lo)}"
    if hi is not None: return f"<={f(hi)}"
    return "-"
def subj(m):
    t = m["messung"]
    s = m.get("gelenk") or m.get("segment") or m.get("punkt") or ""
    if m.get("bezug"): s += "|" + m["bezug"]
    if t == "bild_winkel": s = f"{m['a']}-{m['b']}-{m['c']}"
    if t == "abstand_linie": s = f"{m['punkt']}|{m['a']}-{m['b']}"
    return f"{t} {s}".strip() + (f" #{m['ansicht']}" if m.get("ansicht") else "")
def nl(m, ind="- "):
    if m["messung"] == "bild_sichtbar": return f"{ind}`{m['kf']}` sichtbar {m['punkt']} #{m['ansicht']}"
    return f"{ind}`{m['kf']}` {subj(m)} **{rg(m)}** - {m.get('kommentar','')}"
L = []
nfam = len(F); nbase = sum(len(f["pruefungen"]) for f in F.values()); nfeh = sum(len(f["fehler"]) for f in F.values())
nfn = sum(sum(len(x["pruefungen"]) for x in f["fehler"].values()) for f in F.values())
nan = sum(len(f["anpassungen"]) for f in F.values()); nao = sum(len(f["_meta"]["anpassungen_ohne_pose_spur"]) for f in F.values())
nu = sum(len(f["_meta"]["unsicherheiten"]) for f in F.values())
L += ["# Prüfliste Normenentwurf Prio 1 (für Opus-Freigabe)", "",
      "Datei: `data/poses/normen_prio1_vorschlag.json` (Entwurf, **nicht** in `normen.json`; Batch-Agenten ändern normen.json nie, Ablauf §2). Batchplan: `out/review/prio1_batchplan.md`.", "",
      f"**Umfang:** {nfam} neue Norm-Familien für 121 Übungen (+ Ergänzung `rdl` für `lh-rdl`), {nbase} Basisnormen, {nfeh} Fehler mit {nfn} Fehler-/Sichtbarkeitsnormen, {nan} Anpassungen mit Pose-Spur, {nao} Anpassungen ohne Pose-Spur (begründet), {nu} Unsicherheiten.", "",
      "**Skript-Nachweis** (`python3 tools/prio1/bauen.py` + `python3 tools/prio1/pruefe_merge.py`, nur in Kopie unter /tmp): 0 Fehler; Vorschlag in Kopie von normen.json gemergt, posecheck lädt ihn; `--check` der 10 vorhandenen Posen unverändert; `norms_for` für alle 121 Übungen korrekt; alle 1836 Normen auf der Neutralpose auswertbar (Punkte/Gelenke/Segmente existieren, Messungen liefern Zahlen); norm_id identisch zu posecheck. Intern geprüft: je Familie Umkehr-/Start-Norm, Ansicht-2-Norm + `kamera_pitch`, je Fehler erzwingende Norm + Sichtbarkeitsnorm (`bild_sichtbar` in der Marker-Ansicht), Fehlernormen überlappen die Basisnorm nicht, alle `ersetzt`-ids existieren, Modellgrenzen (`LIMITS`) eingehalten, jede Norm hat `kommentar`, jede Übungs-Anpassung ist abgedeckt (Pose-Spur oder begründet ohne), Muster-Norm `kopf` nicht verletzt (sonst `muster_ausnahmen`).", ""]
# ---- Entscheidungen
L += ["## 1. Entscheidungen für Opus (Reihenfolge nach Wichtigkeit)", ""]
L += ["1. **Zuordnung Übung -> Norm-Familie (`zuordnung`).** `exercises.json` hat grobe `familie`-Werte (z. B. `rudern` für 5 Übungen mit verschiedener Geometrie). Der Vorschlag führt feinere Norm-Familien ein und ordnet je Übungs-id zu. posecheck braucht dafür **2 Zeilen** (getestet in /tmp-Kopie, bestehende 10 Posen unverändert):",
      "   ```", "   norms_for():  fa = N['familien'].get(N.get('zuordnung', {}).get(meta.get('id')) or meta.get('familie') or data.get('familie') or '', {})",
      "   _umkehr_typ(): fa = nm_raw.get('zuordnung', {}).get(meta.get('id')) or meta.get('familie') or data.get('familie')", "   ```",
      "   Alternative ohne Codeänderung: `familie` in exercises.json auf den Norm-Familiennamen setzen (ändert aber App-Gruppierung). **Entscheidung nötig.**", ""]
dev = []
for n, f in F.items():
    a = f["_meta"]["ansichten"]
    for m in f["_meta"]["uebungen"]:
        ev = P3.expected_views(EXD[m])
        if ev != (a["haupt"], a["zweite"]): dev.append((n, m, (a["haupt"], a["zweite"]), ev, a.get("zeigt", "")))
L += [f"2. **Ansichtspaar-Abweichungen ({len(dev)} Übungen) von `expected_views`** (posecheck warnt, verlangt `ansichten_begruendung`). Ursache für kh-reverse-fly, reverse-butterfly, band-pull-apart: Schlüssel-Mismatch `schulter-horiz-abduktion` (exercises.json) gegen `schulter-horizontale-abduktion` (ISOLATION_VIEWS) -> kh-reverse-fly, reverse-butterfly, band-pull-apart fallen auf side/front, FORMAT.md verlangt back/side; Vorschlag: FORMAT-Regel (back/side), Schlüssel in ISOLATION_VIEWS ergänzen (`schulter-horiz-abduktion`). Gleiches Problem bei `schulter-horiz-adduktion` (kabel-crossover, schulter-querzug) und `schulter-aussenrotation`/`hueft-aussenrotation` (gar nicht in ISOLATION_VIEWS). Übrige: begründet im Feld `zeigt`.", "",
      "| Norm-Familie | Übung | Vorschlag | Regel | Begründung |", "|---|---|---|---|---|"]
for n, m, v, ev, z in dev: L.append(f"| {n} | {m} | {v[0]}/{v[1]} | {ev[0]}/{ev[1]} | {z[:110]} |")
L += ["", "3. **A7 (Bodenkontakt) und Flugphasen.** Jeder Keyframe/Sample braucht Kontakt <= 1,5 cm. Springen (seilspringen, burpee, hampelmann, step-jack, joggen/laufband-joggen) hat Flugphasen: Vorschlag: nur Stützphasen als Keyframes, Hochpunkt mit Ballenkontakt (<= 1,5 cm, `punkt_y ball_l`), **keine Flugdarstellung**. Alternative: A7-Ausnahme `flug` für Muster cardio/sprung in posecheck. **Entscheidung nötig** (blockiert Cardio-Batches B4/P7).",
      "4. **Schwimmen:** Requisit `wasser` muss A7 (Brust trägt) erfüllen -> neue Auflageart in propgeom (Ausnahme).",
      "5. **A3-Grenzen:** Kopf-Extension `neck` -20 (Klimmzug-Familien, schwimmen-kopf-hebt, foam-roller-kopf-faellt) liegt auf der Grenze; Stütz-Handgelenk `wrist` 60-90 (bird-dog; Modellgrenze 90); `neck` > 40 nur als Fehlerspur (fahrrad-crunch, sit-up wie freigegebene crunch-Familie), `wrist` > 30 nur in Fehlerspur (curl `handgelenk-knickt`).",
      "6. **Vorzeichen/Konventionen** (an der ersten Pose je Familie bestätigen, nicht a priori sicher): Seitlage: linke Körperseite oben (alle `_l`-Normen), `spine_rot`-Vorzeichen (+ zur Kabel-/Drehseite), `abstand_linie`: positiv = Punkt **unter** der Linie Knöchel-Schulter (Hüfte hängt), negativ = Hüfte hoch (bergsteiger, Bergsteiger-Fehler), Schrägbank 30° = `trunk` -60 (nicht -120: das wäre Negativbank), `bild_segment_vertikal` ist **vorzeichenlos** (>= 0): Rücklage wird über `bild_dx shoulder_l|root` (negativ) geprüft, Hohlkreuz bei liegendem Rumpf über `bild_winkel head-upper_back-root` (>= 160).",
      "7. **Muster ohne Eintrag in normen.json:** `ausfallschritt` (umkehr_typ exzentrisch, step-up konzentrisch), `rumpf-rotation` (konzentrisch) als Muster-Einträge vorgeschlagen; `cardio`, `mobilitaet`, `tragen`, `balance`, `sprung`: kein Muster-Eintrag (keine Muster-Normen, kein Default `kopf`); `umkehr_typ` je Familie nur, wo es eine Lastphase gibt (Zyklen/Isometrie: `null`, Tempo neutral/halten).",
      "8. **Ergänzung bestehender Familie `rdl`:** `lh-rdl` nutzt die kh-rdl-Normen (Stange statt Hanteln, grip y 53-61 gleich) plus Fehler `stange-weg`, `knie-zu-stark` und Anpassung `teilweise` (wie `rom-knie`). Im Block `ergaenzungen.rdl` des Vorschlags.",
      "9. **Neue Messkonvention Ansicht-2-Sichtbarkeit:** Jeder Fehler hat eine `bild_sichtbar`-Norm auf dem Marker-Punkt in der Marker-Ansicht (Torso: `waist`/`upper_back` statt Segmentnamen). Fehlernormen sind so geschnitten, dass sie die Basisnorm **nicht** überlappen (maschinell geprüft).",
      "10. **Modellgrenzen verlangen Kompromisse:** `hip` -35 (glute-kickback, Hohlkreuz-Fehler -35..-27), `spine_rot` +-45 (Rotationsnormen <= 42), `shoulder_rot`/`hip_rot` in A3.", ""]
# ---- umkehr_typ
L += ["## 2. umkehr_typ je Familie (A5)", "", "| umkehr_typ | Familien |", "|---|---|"]
by = {}
for n, f in F.items(): by.setdefault(f.get("umkehr_typ") or ("isometrisch" if f["_meta"]["isometrisch"] else "keiner (zyklisch)"), []).append(n)
for k, v in by.items(): L.append(f"| {k} ({len(v)}) | {', '.join(v)} |")
L += ["", "Muster-Einträge: " + ", ".join(f"`{k}`: {v.get('umkehr_typ', '-')}" for k, v in NV['muster'].items()), "",
      "Ausnahmen: `kb-swing` (Muster hueftbeuge exzentrisch -> Familie konzentrisch + `ease: explosiv` in der Pose), `seilspringen` (Muster sprung: explosiv laut posecheck), `step-up` (konzentrisch statt Muster ausfallschritt exzentrisch), Kreuzheben/Trap-Bar/Hip-Thrust/Hyperextension (konzentrisch, Start am Boden bzw. unten).", ""]
# ---- ohne Spur
L += ["## 3. Anpassungen ohne Pose-Spur (Regel: Unterschied < 10 Grad / < 4 cm = 'Variante ohne Wirkung')", "", "| Familie | Anpassung | Grund |", "|---|---|---|"]
for n, f in F.items():
    for a, x in f["_meta"]["anpassungen_ohne_pose_spur"].items(): L.append(f"| {n} | {a} | {x['grund']} |")
for n, e in NV["ergaenzungen"].items():
    for a, x in e["anpassungen_ohne_pose_spur"].items(): L.append(f"| {n} (Ergänzung) | {a} | {x['grund']} |")
# ---- Familienblöcke
L += ["", "## 4. Familien (Reihenfolge wie im Batchplan)", ""]
order = []
for b in BT["batches"]:
    for n in b["familien"]:
        if n not in order: order.append(n)
for b in BT["batches"]:
    L += [f"### Batch {b['id']}: {b['titel']}", ""]
    for n in b["familien"]:
        if n in NV["ergaenzungen"]:
            e = NV["ergaenzungen"][n]
            L += [f"#### {n} (Ergänzung zur freigegebenen Familie)", f"Übungen: {', '.join(e['uebungen'])}", ""]
            for fid, fe in e["fehler"].items():
                L.append(f"- Fehler `{fid}` ({fe['titel']}; {fe['quelle']}):"); [L.append(nl(m, "  - ")) for m in fe["pruefungen"]]
            for aid, a in e["anpassungen"].items():
                L.append(f"- Anpassung `{aid}` ({a['titel']}; ersetzt {a['ersetzt']}):"); [L.append(nl(m, "  - ")) for m in a["pruefungen"]]
            L += ["- Unsicher: " + "; ".join(e["unsicherheiten"]), ""]
            continue
        f = F[n]; mt = f["_meta"]
        L += [f"#### {n} - {', '.join(mt['uebungen'])}", f"Muster `{mt['muster']}`; umkehr_typ: {f.get('umkehr_typ') or ('isometrisch' if mt['isometrisch'] else 'keiner')}; Ansichten {mt['ansichten']['haupt']}/{mt['ansichten']['zweite']} - {mt['ansichten'].get('zeigt','')}  ",
              f"Start/Umkehr: {mt['startkonvention']}  ",
              "Requisiten/Kontaktflächen: " + "; ".join(f"{p['typ']}" + (f" ({', '.join(f'{k}={v}' for k, v in p.items() if k not in ('typ', 'zweck'))})" if len(p) > 2 else "") + f" - {p['zweck']}" for p in mt["requisiten"]) + "  "]
        if f.get("muster_ausnahmen"): L.append("Muster-Ausnahmen: " + "; ".join(f"`{k}`: {v}" for k, v in f["muster_ausnahmen"].items()) + "  ")
        L += ["", "Basisnormen:"] + [nl(m) for m in f["pruefungen"]]
        L += ["", "Fehler (erzwingende Norm + Sichtbarkeit):"]
        for fid, fe in f["fehler"].items():
            L.append(f"- `{fid}` ({fe['titel']}; Marker {fe['marker']['punkt']} in Ansicht {fe['marker']['ansicht']}):")
            for m in fe["pruefungen"]: L.append(nl(m, "  - "))
        if f["anpassungen"]:
            L += ["", "Anpassungen (mit Spur):"]
            for aid, a in f["anpassungen"].items():
                L.append(f"- `{aid}` ({a['titel']}); ersetzt: {a['ersetzt'] or 'nur gleiche Messung'}")
                for m in a["pruefungen"]: L.append(nl(m, "  - "))
        if mt["anpassungen_ohne_pose_spur"]: L += ["", "Ohne Pose-Spur: " + "; ".join(f"`{a}` ({x['grund'][:90]})" for a, x in mt["anpassungen_ohne_pose_spur"].items())]
        if mt["unsicherheiten"]: L += ["", "**Unsicher:**"] + [f"- {u}" for u in mt["unsicherheiten"]]
        L.append("")
open(os.path.join(PROJ, "out/review/normen_prio1_pruefliste.md"), "w").write("\n".join(L) + "\n")
print(len(L), "Zeilen")
