#!/usr/bin/env python3
"""Content-Build (WP1): paketiert data/ + render/ zu einem versionierten, schlanken Inhaltspaket (docs: inhaltsdaten.md §2-4).

Aufruf:
  python3 tools/content_build.py [--out dist/content] [--version 2026.12.08-1 | --lauf N] [--ohne-pipeline] [--streng]
                                 [--vorher ALTES_MANIFEST_ODER_PAKET] [--bericht PFAD] [--delta-out PFAD]
                                 [--register-aktualisieren] [--reproduzierbar] [--erzeugt-am ISO]

Ablauf (bricht bei jedem Fehler ab, Exit 1):
  1. data/merge.py (0 Fehler, Suchtest 42/42, Release-Gate belastung_geprueft)       [entfällt mit --ohne-pipeline]
  2. conditions_build.py --check, conditions_erkennung_test.py, conditions_sim.py      [entfällt mit --ohne-pipeline]
  3. Posen: nur data/poses_kompiliert/*.json, deren Norm-Familie freigegeben ist; Pruefung (check) und Kompilier-Drift je Pose
  4. Pakete schreiben (Felder reduziert), Querverweise prüfen, Datenschutz-Lint, Manifest mit SHA-256 je Datei, Größenbericht
  5. Gegenprobe: geschriebene Dateien neu einlesen und gegen das Manifest hashen

Reproduzierbar: gleiche Eingabe -> byte-gleiche Dateien und gleicher `inhalt_sha256` (Manifest-Felder `content_version` und
`erzeugt_am` stehen nicht im Hash). `--reproduzierbar` baut zweimal (verschiedene PYTHONHASHSEED) und vergleicht.
Delta: Manifest listet Hash je Datei; `--vorher` schreibt, welche Dateien neu/geändert/entfernt sind und wie viel zu laden ist.
"""
import argparse, concurrent.futures, datetime, gzip, hashlib, importlib.util, json, os, re, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, "data")
RENDER = os.path.join(ROOT, "render")
CONTENT_SCHEMA = 1
APP_MIN = "1.0.0"
REGISTER = os.path.join(DATA, "id_register.json")
POSEN_GROESSE_ZIEL_GZ = 2_500_000      # Warnschwelle Gesamtpaket gzip (Hochrechnung 702 Posen)
ANZ_UEBUNGEN_ERWARTET_MIN = 600        # Plausibilität

# Felder, die nicht ausgeliefert werden
KATALOG_ENTFERNEN = {"belastung_geprueft"}          # Prüffeld (Release-Gate läuft im Build; wger_id bleibt für Import-Zuordnung)
FAKTOR_ENTFERNEN = {"anker_ids"}
POSE_ENTFERNEN = {"_test"}


class BuildFehler(Exception):
    pass


# ------------------------------------------------------------------------------------------------ Hilfen
def lade(pfad):
    with open(pfad, encoding="utf-8") as f:
        return json.load(f)


def d(*teile):
    return os.path.join(DATA, *teile)


def dump(obj):
    """Deterministisch: Reihenfolge der Quelle bleibt, kompakt, UTF-8, kein Zeilenumbruch am Ende."""
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def gz_groesse(b):
    return len(gzip.compress(b, 9, mtime=0))


def sha(b):
    return hashlib.sha256(b).hexdigest()


def ohne_unterstrich(o):
    """Entfernt Schlüssel mit „_“-Präfix (Autoren-Kommentare) in Dicts der obersten Ebene."""
    return {k: v for k, v in o.items() if not k.startswith("_")}


def info(*a):
    print(*a, flush=True)


# ------------------------------------------------------------------------------------------------ 1./2. Pipeline
def lauf(cmd, erwartet_in_ausgabe=None):
    r = subprocess.run([sys.executable, *cmd], cwd=ROOT, capture_output=True, text=True)
    ausgabe = r.stdout + r.stderr
    if r.returncode != 0:
        raise BuildFehler(f"{' '.join(cmd)} -> Exit {r.returncode}\n" + "\n".join(ausgabe.splitlines()[-25:]))
    if erwartet_in_ausgabe and not re.search(erwartet_in_ausgabe, ausgabe):
        raise BuildFehler(f"{' '.join(cmd)}: erwartete Ausgabe /{erwartet_in_ausgabe}/ fehlt\n" + "\n".join(ausgabe.splitlines()[-15:]))
    return ausgabe


def pipeline():
    info("1/5 merge.py (0 Fehler, Suchtest, Release-Gate) ...")
    a = lauf(["data/merge.py", "--quiet"], r"Suchtest (\d+)/\1\)")
    m = re.search(r"Suchtest (\d+)/(\d+)", a)
    info("    ", m.group(0))
    info("2/5 Beschwerden-Datenbank und Wächter ...")
    lauf(["tools/conditions_build.py", "--check"])
    a = lauf(["tools/conditions_erkennung_test.py"], r" 0 Fehler")
    info("    ", a.strip().splitlines()[-1])
    lauf(["tools/conditions_sim.py"])
    info("     conditions_sim.py: Wächter grün")


def release_gate(katalog):
    ung = [x["id"] for x in katalog if x.get("belastung_geprueft") is not True]
    if ung:
        raise BuildFehler(f"Release-Gate belastung_geprueft: {len(ung)} Übungen ungeprüft (z. B. {ung[:5]})")


# ------------------------------------------------------------------------------------------------ 3. Posen
def norm_status(normen, fam):
    """True, wenn die Norm-Familie freigegeben ist. Familien ohne `_status` gehören zu den 10 Vorlagen-Familien (Kopf-_status: freigegeben Opus 2026-12-04)."""
    if not str(normen.get("_status", "")).lower().startswith("freigegeben"):
        raise BuildFehler("normen.json: Kopf-_status ist nicht 'freigegeben …'")
    st = (normen["familien"].get(fam) or {}).get("_status")
    if fam not in normen["familien"]:
        return False, "Familie fehlt in normen.json"
    if st is None:
        return True, "Vorlagen-Familie"
    return st.lower().startswith("freigegeben"), st


def _render_hash():
    h = hashlib.sha256()
    for fn in sorted(os.listdir(RENDER)):
        if fn.endswith(".py"):
            h.update(fn.encode()); h.update(open(os.path.join(RENDER, fn), "rb").read())
    return h.hexdigest()


def _pose_pruefen(args):
    """Worker (eigener Prozess): check + Kompilier-Drift für eine Pose. -> (pid, fehlertext|None)"""
    pid, meta = args
    sys.path.insert(0, RENDER)
    import pose3d as P  # noqa: E402
    from svgutil import load_json  # noqa: E402
    src = load_json(d("poses", pid + ".json"))
    errs, warns, _ = P.check(src, meta)
    if errs:
        return pid, f"--check meldet {len(errs)} Fehler: {errs[:3]}"
    komp = json.loads(json.dumps(P.compile_exercise(src, meta)))
    if komp != lade(os.path.join(d("poses_kompiliert"), pid + ".json")):
        return pid, f"data/poses_kompiliert/{pid}.json ist veraltet (Quelle neu kompilieren: render/pose3d.py --compile-all)"
    return pid, None


def gesperrt_pruefen(normen, pdir):
    """normen.json `gesperrt` (id -> Grund) und `posen_abgenommen` (id -> "angenommen Opus …"): ausgeliefert wird nur eine
    einzeln abgenommene, nicht gesperrte Pose; jede andere kompilierte Datei bricht den Build ab."""
    sperre = normen.get("gesperrt") or {}
    if not isinstance(sperre, dict):
        raise BuildFehler("normen.json: 'gesperrt' muss ein Objekt id -> Grund sein")
    da = sorted(p for p in sperre if os.path.exists(os.path.join(pdir, p + ".json")))
    if da:
        raise BuildFehler(f"gesperrte Posen haben eine kompilierte Datei (nie ausliefern; entfernen oder Sperre nach Abnahme aufheben): {da}")
    abg = {k for k, v in (normen.get("posen_abgenommen") or {}).items() if str(v).startswith("angenommen")}
    ohne = sorted(f[:-5] for f in os.listdir(pdir) if f.endswith(".json") and f[:-5] not in abg)
    if ohne:
        raise BuildFehler(f"kompilierte Posen ohne Einzelabnahme (normen.json posen_abgenommen; nie ausliefern): {ohne[:10]}")
    return sperre


def posen_sammeln(katalog_by_id, cache_dir=None, jobs=None):
    """Kompilierte Posen freigegebener Familien; je Pose check + Kompilier-Drift (parallel, mit Cache: Schlüssel = Quelle + normen + Übungsmeta + render/*.py)."""
    sys.path.insert(0, RENDER)
    import posecheck as PC  # noqa: E402
    normen_roh = open(d("poses", "normen.json"), "rb").read()
    normen = json.loads(normen_roh)
    pdir = d("poses_kompiliert")
    kandidaten, uebersprungen = [], []
    sperre = gesperrt_pruefen(normen, pdir)
    for fn in sorted(os.listdir(pdir)):
        if not fn.endswith(".json"):
            continue
        pid = fn[:-5]
        if pid in sperre:       # unerreichbar (gesperrt_pruefen bricht ab); doppelte Sicherung: nie ausliefern
            raise BuildFehler(f"Pose {pid}: gesperrt ({sperre[pid]})")
        if pid not in katalog_by_id:
            raise BuildFehler(f"Pose {pid}: Übung fehlt im Katalog")
        if not os.path.exists(d("poses", fn)):
            raise BuildFehler(f"Pose {pid}: Quelle data/poses/{fn} fehlt")
        meta = katalog_by_id[pid]
        fam = PC.norm_familie(meta, {}, normen)
        ok, grund = norm_status(normen, fam)
        if not ok:
            uebersprungen.append((pid, fam, grund)); continue
        kandidaten.append((pid, meta))
    cache_pfad = os.path.join(cache_dir, "posen_ok.json") if cache_dir else None
    cache = lade(cache_pfad) if cache_pfad and os.path.exists(cache_pfad) else {}
    rh = _render_hash()
    nh = sha(normen_roh)
    schluessel = {pid: sha(b"\0".join([open(d("poses", pid + ".json"), "rb").read(), open(os.path.join(pdir, pid + ".json"), "rb").read(),
                                       dump(meta), rh.encode(), nh.encode()])) for pid, meta in kandidaten}
    offen = [(pid, meta) for pid, meta in kandidaten if cache.get(pid) != schluessel[pid]]
    if offen:
        info(f"     prüfe {len(offen)} Posen ({len(kandidaten) - len(offen)} aus Cache) ...")
        jobs = jobs or min(len(offen), os.cpu_count() or 1)
        if jobs > 1:
            with concurrent.futures.ProcessPoolExecutor(jobs) as ex:
                erg = list(ex.map(_pose_pruefen, offen, chunksize=1))
        else:
            erg = [_pose_pruefen(x) for x in offen]
        fehler = [f"Pose {p}: {t}" for p, t in erg if t]
        if fehler:
            raise BuildFehler("\n".join(fehler[:10]))
        for pid, _ in offen:
            cache[pid] = schluessel[pid]
        if cache_pfad:
            os.makedirs(cache_dir, exist_ok=True)
            with open(cache_pfad, "w", encoding="utf-8") as f:
                json.dump(cache, f, sort_keys=True)
    res = {}
    for pid, _ in kandidaten:
        g = lade(os.path.join(pdir, pid + ".json"))
        if g.get("id") != pid:
            raise BuildFehler(f"Pose {pid}: id in Datei = {g.get('id')}")
        res[pid] = {k: v for k, v in g.items() if k not in POSE_ENTFERNEN}
    return res, uebersprungen


# ------------------------------------------------------------------------------------------------ Register (IDs nie löschen)
def register_pruefen(katalog, umleitungen, streng, aktualisieren):
    ids = {x["id"] for x in katalog}
    reg = lade(REGISTER) if os.path.exists(REGISTER) else {"ids": [], "entfernt": {}}
    bekannt = set(reg.get("ids", []))
    entfernt = reg.get("entfernt", {})
    weg = sorted(i for i in bekannt if i not in ids and i not in umleitungen and i not in entfernt)
    if weg:
        raise BuildFehler(f"Übungs-IDs verschwunden (nie löschen: in data/id_register.json unter 'entfernt' eintragen oder in id_umleitungen.json umleiten): {weg[:10]}")
    neu = sorted(ids - bekannt)
    stubs = []
    for i in sorted(entfernt):
        if i in ids:
            raise BuildFehler(f"ID {i} steht unter 'entfernt', existiert aber im Katalog")
        stubs.append({"id": i, "name": entfernt[i].get("name", i), "entfernt": True})
    if neu:
        if aktualisieren:
            reg["ids"] = sorted(bekannt | ids)
            reg.setdefault("entfernt", {})
            reg["_beschreibung"] = "Register aller je veröffentlichten Übungs-IDs (nie löschen). entfernt: {id: {name}} -> bleibt als Stub (entfernt: true) im Katalog. Pflege: python3 tools/content_build.py --register-aktualisieren"
            with open(REGISTER, "w", encoding="utf-8") as f:
                json.dump(reg, f, ensure_ascii=False, indent=1, sort_keys=True); f.write("\n")
            info(f"    Register aktualisiert: {len(neu)} neue IDs")
        elif streng:
            raise BuildFehler(f"{len(neu)} Übungs-IDs nicht im Register (z. B. {neu[:5]}): python3 tools/content_build.py --register-aktualisieren")
        else:
            info(f"WARNUNG: {len(neu)} Übungs-IDs nicht im Register")
    elif not os.path.exists(REGISTER):
        raise BuildFehler("data/id_register.json fehlt")
    return stubs


# ------------------------------------------------------------------------------------------------ Pakete
def pakete_bauen(katalog_roh, posen, stubs):
    """-> {pfad_im_paket: bytes}, Meldungen (Warnungen)"""
    F = {}
    warn = []
    exercises = [{k: v for k, v in x.items() if k not in KATALOG_ENTFERNEN} for x in katalog_roh] + stubs
    F["katalog.json"] = dump(exercises)
    F["muskeln.json"] = dump(lade(d("muscles.json")))
    F["muskelnamen.json"] = dump(lade(d("muscle_names.json")))
    desc = lade(d("descriptions", "descriptions.json"))
    bausteine = lade(d("descriptions", "bausteine.json"))
    besch = {"version": desc["version"],
             # Abweichung von inhaltsdaten.md („ohne Bausteine“): `sicherheit` in jeder Beschreibung ist ein Schlüssel auf diese Texte
             "sicherheit_texte": bausteine["sicherheit"],
             "beschreibungen": [{k: v for k, v in b.items() if not k.startswith("_")} for b in desc["beschreibungen"]]}
    F["beschreibungen.json"] = dump(besch)
    cond = lade(d("conditions.json"))
    cond["conditions"] = [{k: v for k, v in c.items() if k != "testfaelle"} for c in cond["conditions"]]
    F["beschwerden.json"] = dump(cond)
    F["seitenmodell.json"] = dump(lade(d("seitenmodell.json")))
    fak = lade(d("factors.json"))
    fak["faktoren"] = [{k: v for k, v in f.items() if k not in FAKTOR_ENTFERNEN} for f in fak["faktoren"]]
    F["faktoren.json"] = dump(fak)
    F["equipment.json"] = dump(lade(d("equipment.json")))
    voc = lade(d("vokabular.json"))
    F["vokabular.json"] = dump(voc)
    F["id_umleitungen.json"] = dump(lade(d("id_umleitungen.json")))
    tests = lade(d("suchtests.json"))
    F["suche.json"] = dump({"synonyme": ohne_unterstrich(lade(d("suchsynonyme.json"))),
                            "stoppwoerter": voc["stoppwoerter_suche"], "ortswoerter": voc["ortswoerter_suche"],
                            "regeln": tests["regeln"]})
    F["begruendungen.json"] = dump(lade(d("belastung_begruendungen.json")))
    F["fitfig_assets.json"] = dump(lade(os.path.join(RENDER, "runtime", "assets.json")))
    sys.path.insert(0, RENDER)
    import musclemap  # noqa: E402
    F["muskelkarte.svg"] = musclemap.render_musclemap({}, base_only=True).encode("utf-8")
    vorl = d("vorlagen.json")
    if os.path.exists(vorl):
        F["vorlagen.json"] = dump(lade(vorl))
    else:
        warn.append("vorlagen.json fehlt noch (WP10e) – nicht im Paket")
    for pid, p in sorted(posen.items()):
        F[f"posen/{pid}.json"] = dump(p)
    return F, warn


# ------------------------------------------------------------------------------------------------ Validierung
def validieren(F, katalog_roh, posen, stubs):
    """Querverweise und Pflichtfelder; -> (fehler, warnungen)"""
    err, warn = [], []
    J = {k: json.loads(v) for k, v in F.items() if k.endswith(".json") and not k.startswith("posen/")}
    kat = J["katalog.json"]
    ids = [x["id"] for x in kat]
    idset = set(ids)
    if len(ids) != len(idset):
        err.append("katalog: doppelte IDs")
    if len(katalog_roh) < ANZ_UEBUNGEN_ERWARTET_MIN:
        err.append(f"katalog: nur {len(katalog_roh)} Übungen")
    aktiv = {x["id"]: x for x in kat if not x.get("entfernt")}
    faktoren = {f["id"] for f in J["faktoren.json"]["faktoren"]}
    muskeln = set(J["vokabular.json"]["muskeln"])
    muskelnamen = set(J["muskelnamen.json"])
    equip = {e["id"] for e in J["equipment.json"]}
    for x in aktiv.values():
        for f in x["belastung"]:
            if f != "intensitaet" and f not in faktoren:
                err.append(f"{x['id']}: unbekannter Faktor {f}")
        for m in x["muscles_hint"]["primary"] + x["muscles_hint"]["secondary"]:
            if m not in muskeln or m not in muskelnamen:
                err.append(f"{x['id']}: unbekannter Muskel {m}")
        for g in x["equipment"]:
            for e in g:
                if e not in equip:
                    err.append(f"{x['id']}: unbekanntes Equipment {e}")
        for e in x.get("equipment_optional", []):
            if e not in equip:
                err.append(f"{x['id']}: unbekanntes optionales Equipment {e}")
        for r in (x["progression"]["vorher"] + x["progression"]["nachher"] + ([x["variant_of"]] if x.get("variant_of") else [])):
            if r not in idset:
                err.append(f"{x['id']}: Progression/Variante verweist auf unbekannte ID {r}")
        for a in x["anpassungen"]:
            for f in a["aendert"]:
                if f not in faktoren:
                    err.append(f"{x['id']}: Anpassung {a['id']} ändert unbekannten Faktor {f}")
    for k, v in J["id_umleitungen.json"]["umleitungen"].items():
        if v not in idset:
            err.append(f"id_umleitungen: {k} -> {v} unbekannt")
        if k in idset:
            err.append(f"id_umleitungen: alte ID {k} existiert noch im Katalog")
    # Beschreibungen
    bids = [b["id"] for b in J["beschreibungen.json"]["beschreibungen"]]
    if set(bids) != set(aktiv) or len(bids) != len(set(bids)):
        err.append(f"beschreibungen: IDs weichen vom Katalog ab (fehlend {sorted(set(aktiv) - set(bids))[:5]}, überzählig {sorted(set(bids) - set(aktiv))[:5]})")
    st = J["beschreibungen.json"]["sicherheit_texte"]
    for b in J["beschreibungen.json"]["beschreibungen"]:
        if b.get("sicherheit") not in st:
            err.append(f"beschreibungen {b['id']}: sicherheit '{b.get('sicherheit')}' ohne Text")
    # Muskeln
    for i in set(J["muskeln.json"]) - idset:
        warn.append(f"muskeln.json: Eintrag {i} ohne Übung") if len(warn) < 20 else None
    fehlt = sorted(set(aktiv) - set(J["muskeln.json"]))
    if fehlt:
        warn.append(f"muskeln.json: {len(fehlt)} Übungen ohne Eintrag (Fallback muscles_hint), z. B. {fehlt[:3]}")
    # Seitenmodell
    sm = J["seitenmodell.json"]
    for i, m in sm["uebungen"].items():
        if i not in aktiv:
            err.append(f"seitenmodell: {i} unbekannt")
        elif not aktiv[i].get("unilateral"):
            err.append(f"seitenmodell: {i} ist nicht unilateral")
        if m["glied"] not in ("bein", "arm") or m["gegenseite"] not in sm["gegenseite"]:
            err.append(f"seitenmodell: {i} ungültig")
    uni = {i for i, x in aktiv.items() if x.get("unilateral")}
    offen = sorted(uni - set(sm["uebungen"]) - set(sm.get("ohne_aufteilung", [])))
    if offen:
        warn.append(f"seitenmodell: {len(offen)} unilaterale Übungen weder aufgeteilt noch in ohne_aufteilung, z. B. {offen[:3]}")
    # Beschwerden
    cids = set()
    for c in J["beschwerden.json"]["conditions"]:
        if "testfaelle" in c:
            err.append(f"beschwerden {c['id']}: testfaelle im Paket")
        cids.add(c["id"])
        for e in c.get("empfohlen", []):
            if e["uebung"] not in aktiv:
                err.append(f"beschwerden {c['id']}: empfohlen {e['uebung']} unbekannt")
        for f in c["basis_grenzen"]:
            if f not in faktoren:
                err.append(f"beschwerden {c['id']}: Faktor {f} unbekannt")
        for r in c["regeln"]:
            for f in r.get("grenzen", {}):
                if f not in faktoren:
                    err.append(f"beschwerden {c['id']}: Regel-Faktor {f} unbekannt")
            for sp in r.get("sperre", []):
                for m in sp["muskel"]:
                    if m not in muskeln:
                        err.append(f"beschwerden {c['id']}: Sperre-Muskel {m} unbekannt")
    for f in J["faktoren.json"]["faktoren"]:
        if "anker_ids" in f:
            err.append(f"faktoren {f['id']}: anker_ids im Paket")
    # Begründungen
    for i, fs in J["begruendungen.json"].items():
        if i.startswith("_"):
            continue
        if i not in aktiv:
            err.append(f"begruendungen: {i} unbekannt")
        for f in fs:
            if f not in faktoren:
                err.append(f"begruendungen {i}: Faktor {f} unbekannt")
    # Suche
    if not J["suche.json"]["synonyme"] or not J["suche.json"]["stoppwoerter"]:
        err.append("suche.json leer")
    # Posen
    for pid, p in posen.items():
        if "_test" in p:
            err.append(f"pose {pid}: _test im Paket")
    desc = {b["id"]: b for b in J["beschreibungen.json"]["beschreibungen"]}
    miss = 0
    for pid, p in posen.items():
        verf = {f["id"] if isinstance(f, dict) else f for f in p.get("fehler", [])}
        for fe in desc.get(pid, {}).get("fehler", []):
            if fe.get("pose_fehler") and fe["pose_fehler"] not in verf:
                miss += 1
    if miss:
        warn.append(f"beschreibungen: {miss} pose_fehler ohne passende Pose-Spur (bekannt, check_descriptions.py)")
    # Muskelkarte
    svg = F["muskelkarte.svg"].decode("utf-8")
    ids_svg = set(re.findall(r'data-m="([^"]+)"', svg))
    if not ids_svg or "ffDehnung" not in svg:
        err.append("muskelkarte.svg: keine Muskel-IDs oder Schraffur-Pattern fehlt")
    unb = sorted(ids_svg - muskelnamen)
    if unb:
        err.append(f"muskelkarte.svg: IDs ohne Namen {unb}")
    return err, warn


def lint_privat(F, katalog):
    """Datenschutz-Lint über alle Paketdateien: lokale Sperrliste/CI-Secret + generische Muster; allgemeine Übungstext-Muster auf Katalogtexten."""
    spec = importlib.util.spec_from_file_location("check_repo_privat", os.path.join(HERE, "check_repo_privat.py"))
    cp = importlib.util.module_from_spec(spec); spec.loader.exec_module(cp)
    pm, quellen = cp.muster_laden()
    gen = [(n, re.compile(r)) for n, r in cp.GENERISCH]
    treffer = []
    for pfad, b in sorted(F.items()):
        text = b.decode("utf-8", "replace")
        for n, r in pm + gen:
            if r.search(text):
                treffer.append(f"{pfad}: Muster {n}")
        for m in cp.EMAIL.finditer(text):
            if not cp.EMAIL_ERLAUBT.search(m.group(0)):
                treffer.append(f"{pfad}: E-Mail-Adresse")
    allg = json.load(open(os.path.join(HERE, "lint_personenbezug.json"), encoding="utf-8")).get("muster_allgemein", [])
    allg = [re.compile(p, re.I) for p in allg]
    for x in katalog:
        texte = [x.get("name", ""), x.get("kurzname", ""), x.get("name_en", "")] + list(x.get("aliases", []))
        for a in x.get("anpassungen", []):
            texte += [v for v in a.values() if isinstance(v, str)]
        for t in texte:
            for r in allg:
                if r.search(t):
                    treffer.append(f"katalog {x['id']}: Übungstext enthält verbotenes Muster")
    return treffer, quellen


# ------------------------------------------------------------------------------------------------ Manifest / Bericht
def manifest_bauen(F, posen, version, erzeugt_am):
    dateien = [{"pfad": p, "sha256": sha(b), "bytes": len(b), "gz": gz_groesse(b)} for p, b in sorted(F.items())]
    inhalt = sha("\n".join(f"{x['pfad']}\t{x['sha256']}" for x in dateien).encode())
    return {"content_version": version, "content_schema": CONTENT_SCHEMA, "app_min": APP_MIN, "erzeugt_am": erzeugt_am,
            "inhalt_sha256": inhalt, "anzahl_uebungen": len(json.loads(F["katalog.json"])),
            "dateien": dateien, "posen_verfuegbar": sorted(posen), "signatur": None}


def bericht_text(man, uebersprungen):
    zeilen = ["# Größenbericht Inhaltspaket", "",
              f"Version `{man['content_version']}`, Inhalts-Hash `{man['inhalt_sha256'][:16]}…`, {man['anzahl_uebungen']} Übungen, {len(man['posen_verfuegbar'])} Posen.", "",
              "| Teil | Dateien | roh | gzip |", "|---|---|---|---|"]
    gruppen = {}
    for f in man["dateien"]:
        g = "Posen" if f["pfad"].startswith("posen/") else f["pfad"]
        e = gruppen.setdefault(g, [0, 0, 0]); e[0] += 1; e[1] += f["bytes"]; e[2] += f["gz"]
    for g, (n, b, z) in sorted(gruppen.items(), key=lambda kv: -kv[1][1]):
        zeilen.append(f"| {g} | {n} | {b / 1024:.1f} kB | {z / 1024:.1f} kB |")
    tb = sum(f["bytes"] for f in man["dateien"]); tz = sum(f["gz"] for f in man["dateien"])
    zeilen.append(f"| **Summe** | {len(man['dateien'])} | **{tb / 1024:.1f} kB** | **{tz / 1024:.1f} kB** |")
    pos = [f for f in man["dateien"] if f["pfad"].startswith("posen/")]
    if pos:
        n_ziel = man["anzahl_uebungen"]
        pb = sum(f["bytes"] for f in pos) / len(pos); pz = sum(f["gz"] for f in pos) / len(pos)
        hoch_roh = tb - sum(f["bytes"] for f in pos) + pb * n_ziel
        hoch_gz = tz - sum(f["gz"] for f in pos) + pz * n_ziel
        zeilen += ["", f"Hochrechnung bei {n_ziel} Posen (Ø {pb / 1024:.1f} kB roh, {pz / 1024:.1f} kB gzip je Pose): "
                       f"**{hoch_roh / 1024 / 1024:.1f} MB roh, {hoch_gz / 1024 / 1024:.2f} MB gzip** "
                       f"(Ziel laut inhaltsdaten.md §4: ≈ 14 MB / ≈ 2,1 MB)."]
        if hoch_gz > POSEN_GROESSE_ZIEL_GZ:
            zeilen.append(f"WARNUNG: Hochrechnung gzip über {POSEN_GROESSE_ZIEL_GZ / 1e6:.1f} MB.")
    zeilen += ["", "Größte Dateien (gzip):"]
    for f in sorted(man["dateien"], key=lambda f: -f["gz"])[:6]:
        zeilen.append(f"- {f['pfad']}: {f['bytes'] / 1024:.0f} kB roh, {f['gz'] / 1024:.0f} kB gzip")
    if uebersprungen:
        zeilen += ["", f"Poses nicht ausgeliefert (Norm-Familie nicht freigegeben): {', '.join(p for p, _, _ in uebersprungen)}"]
    return "\n".join(zeilen) + "\n"


def delta_bestimmen(neu, vorher_pfad):
    p = vorher_pfad
    if os.path.isdir(p):
        p = os.path.join(p, "manifest.json")
    alt = lade(p)
    a = {f["pfad"]: f for f in alt["dateien"]}
    n = {f["pfad"]: f for f in neu["dateien"]}
    geaendert = sorted(k for k in n if k in a and a[k]["sha256"] != n[k]["sha256"])
    neue = sorted(k for k in n if k not in a)
    weg = sorted(k for k in a if k not in n)
    laden = [n[k] for k in geaendert + neue]
    return {"von": alt["content_version"], "nach": neu["content_version"], "geaendert": geaendert, "neu": neue, "entfernt": weg,
            "unveraendert": len(n) - len(geaendert) - len(neue), "bytes_zu_laden": sum(f["bytes"] for f in laden),
            "gz_zu_laden": sum(f["gz"] for f in laden), "gz_gesamt": sum(f["gz"] for f in neu["dateien"])}


# ------------------------------------------------------------------------------------------------ Schreiben / Gegenprobe
def schreiben(out, F, man):
    if os.path.isdir(out):
        if os.listdir(out) and not os.path.exists(os.path.join(out, "manifest.json")):
            if not set(os.listdir(out)) <= {"PLATZHALTER.txt", ".gitkeep"}:
                raise BuildFehler(f"{out} ist nicht leer und kein Inhaltspaket – nicht überschrieben")
        shutil.rmtree(out)
    os.makedirs(out)
    for p, b in F.items():
        fp = os.path.join(out, p)
        os.makedirs(os.path.dirname(fp), exist_ok=True)
        with open(fp, "wb") as f:
            f.write(b)
    with open(os.path.join(out, "manifest.json"), "wb") as f:
        f.write(json.dumps(man, ensure_ascii=False, indent=1).encode("utf-8") + b"\n")


def gegenprobe(out):
    man = lade(os.path.join(out, "manifest.json"))
    fehler = []
    for f in man["dateien"]:
        b = open(os.path.join(out, f["pfad"]), "rb").read()
        if sha(b) != f["sha256"] or len(b) != f["bytes"]:
            fehler.append(f["pfad"])
    vorhanden = {os.path.relpath(os.path.join(dp, fn), out).replace(os.sep, "/") for dp, _, fns in os.walk(out) for fn in fns} - {"manifest.json"}
    if vorhanden != {f["pfad"] for f in man["dateien"]}:
        fehler.append("Dateiliste weicht vom Manifest ab")
    if fehler:
        raise BuildFehler(f"Gegenprobe fehlgeschlagen: {fehler[:5]}")
    return man


# ------------------------------------------------------------------------------------------------ Hauptablauf
def bauen(a):
    if not a.ohne_pipeline:
        pipeline()
    else:
        info("1-2/5 Pipeline übersprungen (--ohne-pipeline)")
    katalog = lade(d("exercises.json"))
    release_gate(katalog)
    by_id = {x["id"]: x for x in katalog}
    umleit = lade(d("id_umleitungen.json"))["umleitungen"]
    stubs = register_pruefen(katalog, umleit, a.streng, a.register_aktualisieren)
    info("3/5 Posen prüfen (freigegebene Familien, check, Kompilier-Drift) ...")
    posen, uebersprungen = posen_sammeln(by_id, None if a.ohne_cache else a.cache, a.jobs)
    info(f"     {len(posen)} Posen ausgeliefert" + (f", {len(uebersprungen)} nicht freigegeben: {[u[0] for u in uebersprungen]}" if uebersprungen else ""))
    info("4/5 Pakete schreiben, validieren, Lint ...")
    F, warn = pakete_bauen(katalog, posen, stubs)
    err, w2 = validieren(F, katalog, posen, stubs)
    warn += w2
    treffer, quellen = lint_privat(F, katalog)
    info(f"     Lint-Quellen: generisch + {', '.join(quellen) or 'keine lokale Sperrliste'}")
    err += [f"Datenschutz-Lint: {t}" for t in treffer]
    for w in warn:
        info("WARNUNG:", w)
    if err:
        raise BuildFehler("Validierung fehlgeschlagen:\n  " + "\n  ".join(err[:40]) + (f"\n  … {len(err) - 40} weitere" if len(err) > 40 else ""))
    heute = datetime.datetime.fromtimestamp(int(os.environ["SOURCE_DATE_EPOCH"]), datetime.timezone.utc) if os.environ.get("SOURCE_DATE_EPOCH") else datetime.datetime.now(datetime.timezone.utc)
    version = a.version or f"{heute:%Y.%m.%d}-{a.lauf}"
    if not re.fullmatch(r"\d{4}\.\d{2}\.\d{2}-\d+", version):
        raise BuildFehler(f"content_version '{version}' nicht im Format JJJJ.MM.TT-N")
    erzeugt = a.erzeugt_am or heute.strftime("%Y-%m-%dT%H:%M:%SZ")
    man = manifest_bauen(F, posen, version, erzeugt)
    schreiben(a.out, F, man)
    info("5/5 Gegenprobe (Hashes der geschriebenen Dateien) ...")
    gegenprobe(a.out)
    bericht = bericht_text(man, uebersprungen)
    bpfad = a.bericht or os.path.join(os.path.dirname(os.path.abspath(a.out)), "content_groesse.md")
    with open(bpfad, "w", encoding="utf-8") as f:
        f.write(bericht)
    print("\n" + bericht)
    if a.vorher:
        dl = delta_bestimmen(man, a.vorher)
        dpfad = a.delta_out or os.path.join(os.path.dirname(os.path.abspath(a.out)), "content_delta.json")
        with open(dpfad, "w", encoding="utf-8") as f:
            json.dump(dl, f, ensure_ascii=False, indent=1)
        info(f"Delta {dl['von']} -> {dl['nach']}: {len(dl['geaendert'])} geändert, {len(dl['neu'])} neu, {len(dl['entfernt'])} entfernt; "
             f"zu laden {dl['gz_zu_laden'] / 1024:.1f} kB von {dl['gz_gesamt'] / 1024:.1f} kB gzip -> {dpfad}")
    info(f"OK: {man['anzahl_uebungen']} Übungen, {len(F)} Dateien + manifest.json -> {a.out}  (inhalt_sha256 {man['inhalt_sha256'][:16]})")
    return man


def reproduzierbar(a):
    """Zwei Builds mit verschiedenem PYTHONHASHSEED in getrennten Verzeichnissen; Manifeste (inkl. Dateien) müssen byte-gleich sein."""
    tmp = tempfile.mkdtemp(prefix="content_repro_")
    try:
        mans = []
        for seed in ("1", "4242"):
            out = os.path.join(tmp, "s" + seed, "content")
            cmd = [sys.executable, os.path.abspath(__file__), "--out", out, "--ohne-pipeline", "--version", "2000.01.01-1",
                   "--erzeugt-am", "2000-01-01T00:00:00Z", "--bericht", os.path.join(tmp, f"b{seed}.md")]
            r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, env=dict(os.environ, PYTHONHASHSEED=seed))
            if r.returncode != 0:
                raise BuildFehler("Reproduzierbarkeitslauf fehlgeschlagen:\n" + r.stdout[-1500:] + r.stderr[-1500:])
            mans.append((out, open(os.path.join(out, "manifest.json"), "rb").read()))
        if mans[0][1] != mans[1][1]:
            raise BuildFehler("NICHT reproduzierbar: Manifeste unterscheiden sich")
        info(f"reproduzierbar: ja ({json.loads(mans[0][1])['inhalt_sha256']})")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=os.path.join(ROOT, "dist", "content"))
    ap.add_argument("--version", help="content_version JJJJ.MM.TT-N (Standard: heute-<lauf>)")
    ap.add_argument("--lauf", type=int, default=1)
    ap.add_argument("--erzeugt-am")
    ap.add_argument("--ohne-pipeline", action="store_true", help="merge/Beschwerden-Tests nicht erneut ausführen (CI hat sie schon)")
    ap.add_argument("--streng", action="store_true", help="neue IDs ohne Registereintrag sind Fehler (CI)")
    ap.add_argument("--register-aktualisieren", action="store_true")
    ap.add_argument("--vorher", help="altes Manifest oder Paketverzeichnis -> Delta berechnen")
    ap.add_argument("--delta-out")
    ap.add_argument("--bericht")
    ap.add_argument("--cache", default=os.path.join(ROOT, ".cache", "content_build"), help="Cache der Pose-Prüfungen (CI: actions/cache)")
    ap.add_argument("--ohne-cache", action="store_true")
    ap.add_argument("--jobs", type=int, help="Prozesse für die Pose-Prüfung (Standard: CPU-Zahl)")
    ap.add_argument("--reproduzierbar", action="store_true", help="Selbsttest: zweimal bauen und vergleichen")
    a = ap.parse_args(argv)
    try:
        if a.reproduzierbar:
            reproduzierbar(a)
        else:
            bauen(a)
    except BuildFehler as e:
        print("FEHLER:", e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
