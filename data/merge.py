#!/usr/bin/env python3
"""Übungsdatenbank v3: führt data/parts/*.json (QUELLE) zu data/exercises.json zusammen, prüft alles gegen
SPEC.md / data/vokabular.json / data/factors.json / data/equipment.json und berechnet abgeleitete Felder
(`level` aus `schwierigkeit`, `orte` aus Equipment, `belastung.intensitaet` aus `met`).

Aufruf:  python3 data/merge.py [--wger PFAD] [--quiet]
Exit-Code 1 bei Fehlern (exercises.json wird dann NICHT geschrieben).
Lint auf Personenbezug: liest tools/lint_personenbezug.json und tools/lint_personenbezug.local.json, falls vorhanden
(tools/ wird nie ausgeliefert).
"""
import json, os, re, sys, glob, unicodedata
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.join(os.path.dirname(HERE), "tools")
# wger-Abzug liegt nicht im Repo; Pfad per --wger oder Umgebungsvariable FITNESS_WGER_JSON (fehlt er, sind wger_ids „ungeprüft“)
WGER_DEFAULT = os.environ.get("FITNESS_WGER_JSON", os.path.join(os.path.dirname(HERE), "data", "_wger_exerciseinfo.json"))
ID_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
FIELDS = ["id", "name", "kurzname", "name_en", "aliases", "category", "typ", "prioritaet", "familie", "variant_of", "progression",
          "schwierigkeit", "equipment", "equipment_optional", "umgebung", "tracking", "widerstand_stufe", "unilateral", "mechanik",
          "muster", "bewegung", "griff", "griffbreite", "aufsatz", "muscles_hint", "muskel_rolle", "koerpergewicht_anteil",
          "gewicht_eingabe", "stangengewicht_kg", "gewicht_schritt_kg", "met", "sek_pro_wdh", "belastung", "belastung_geprueft",
          "anpassungen", "wger_id"]
UMGEBUNG = {"platz", "leise", "draussen", "befestigung", "moebel_last"}
GEWICHT_TRACKING = {"gewicht_wdh", "zeit_gewicht", "distanz_gewicht", "koerpergewicht_plus", "assistiert"}
WDH_TRACKING = {"gewicht_wdh", "wdh", "koerpergewicht_plus", "assistiert"}
PRO_HAND_UNILATERAL_OK = {"split-squat", "bulgarian-split-squat", "step-up", "ausfallschritt", "rdl"}  # zwei Hanteln, Bein einseitig
MUSKELGRUPPEN = {"brust": ["brust"], "ruecken": ["latissimus", "oberer-ruecken", "unterer-ruecken"],
                 "schultern": ["schulter-vorne", "schulter-seite", "schulter-hinten", "nacken-trapez", "saegemuskel"],
                 "bizeps": ["bizeps"], "trizeps": ["trizeps"], "unterarme": ["unterarme"], "bauch": ["bauch-gerade", "bauch-seitlich"],
                 "beine": ["quadrizeps", "beinbeuger", "adduktoren", "hueftbeuger"], "gesaess": ["gesaess", "gesaess-seite"],
                 "waden": ["waden", "schienbein"]}
MUSTER_MATRIX = ["druecken-horizontal", "druecken-vertikal", "ziehen-horizontal", "ziehen-vertikal", "kniebeuge", "ausfallschritt",
                 "hueftbeuge", "rumpf", "tragen"]
FAKTOR_REGION = {"knie": "Knie", "sprunggelenk": "Fuß/Sprunggelenk", "fuss": "Fuß/Sprunggelenk", "bein": "Fuß/Sprunggelenk",
                 "huefte": "Hüfte", "wirbelsaeule": "Rücken", "schulter": "Schulter", "handgelenk": "Hand/Ellbogen",
                 "ellbogen": "Hand/Ellbogen", "hand": "Hand/Ellbogen", "rumpf": "Rumpf/Kreislauf", "herz-kreislauf": "Rumpf/Kreislauf",
                 "nacken": "Nacken", "allgemein": "Lage/Allgemein", "beckenboden": "Rumpf/Kreislauf"}


def load(name):
    return json.load(open(os.path.join(HERE, name), encoding="utf-8"))


def norm(s):
    s = s.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def stem(t):
    if len(t) > 4:
        for suf in ("en", "er", "e", "n", "s"):
            if t.endswith(suf) and len(t) - len(suf) >= 3:
                return t[: -len(suf)]
    if len(t) == 4 and t.endswith("s"):  # Kurzformen: rdls -> rdl, dips -> dip
        return t[:-1]
    return t


def dl(a, b, maxd):
    """Damerau-Levenshtein (optimal string alignment), bricht bei > maxd ab."""
    if abs(len(a) - len(b)) > maxd:
        return maxd + 1
    d = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in range(len(a) + 1): d[i][0] = i
    for j in range(len(b) + 1): d[0][j] = j
    for i in range(1, len(a) + 1):
        best = maxd + 1
        for j in range(1, len(b) + 1):
            c = 0 if a[i - 1] == b[j - 1] else 1
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c)
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                d[i][j] = min(d[i][j], d[i - 2][j - 2] + 1)
            best = min(best, d[i][j])
        if best > maxd:
            return maxd + 1
    return d[-1][-1]


def intensitaet(x):
    if x["typ"] == "hiit": return 3
    return 1 if x["met"] < 3 else (2 if x["met"] <= 6 else 3)


def lint_muster():
    pats = []
    for fn in ("lint_personenbezug.json", "lint_personenbezug.local.json"):
        p = os.path.join(TOOLS, fn)
        if os.path.exists(p):
            d = json.load(open(p, encoding="utf-8"))
            pats += d.get("muster_allgemein", []) + d.get("muster_lokal", [])
    return [re.compile(p, re.I) for p in pats]


def lint_lokal():
    """Nur die lokalen Muster (Personennamen) – für den Scan aller Dateien unter data/."""
    p = os.path.join(TOOLS, "lint_personenbezug.local.json")
    if not os.path.exists(p):
        return []
    return [re.compile(m, re.I) for m in json.load(open(p, encoding="utf-8")).get("muster_lokal", [])]


def bewerte(x, grenzen):
    """Referenzlogik für die App: 'unbewertet' | 'ok' | 'vorsicht' | 'ausblenden'. grenzen: {faktor: (vorsicht_ab, ausblenden_ab)}.
    Ein leeres oder ungeprüftes Profil ist NIE 'ok' (belastung_geprueft=false -> 'unbewertet')."""
    if x.get("belastung_geprueft") is not True:
        return "unbewertet"
    stufe = "ok"
    for f, (v, a) in grenzen.items():
        w = x["belastung"].get(f, 0)
        if a is not None and w >= a: return "ausblenden"
        if v is not None and w >= v: stufe = "vorsicht"
    return stufe


def equipment_logik(eq):
    """eq: {id: Equipment}. -> (expand, available). Auch von tools/golden_export.py genutzt (Referenz für core/equipment)."""
    def expand(have):
        have = set(have); changed = True
        while changed:
            changed = False
            for i in list(have):
                for r in eq.get(i, {}).get("ersetzt", []):
                    if r not in have: have.add(r); changed = True
        return have

    def available(x, have):
        return all(set(g) & have for g in x["equipment"])
    return expand, available


def orte_fuer(x, ort_eq, V, available):
    """Orte, an denen die Übung x machbar ist (Equipment je Ort inkl. „ersetzt“; Draußen-Übungen nie im Gym)."""
    return [o for o in V["orte"] if available(x, ort_eq[o]) and not (o == "gym" and x["umgebung"]["draussen"])]


def main(argv):
    quiet = "--quiet" in argv
    wger_path = argv[argv.index("--wger") + 1] if "--wger" in argv else WGER_DEFAULT
    V = load("vokabular.json")
    FJ = load("factors.json")
    factors = {f["id"]: f for f in FJ["faktoren"]}
    equipment = load("equipment.json")
    errors, warnings, infos = [], [], []
    err, warn, info = errors.append, warnings.append, infos.append

    # --- Equipment ---
    eq = {}
    for e in equipment:
        if e["id"] in eq: err(f"equipment: doppelte ID {e['id']}")
        if not ID_RE.match(e["id"]): err(f"equipment: ungültige ID {e['id']}")
        for f in ("name", "kurzname", "gruppe", "ort", "standard_vorhanden", "ersetzt", "aliases"):
            if f not in e: err(f"equipment {e['id']}: Feld fehlt {f}")
        if e.get("gruppe") not in V["equipment_gruppe"]: err(f"equipment {e['id']}: gruppe {e.get('gruppe')}")
        for o in e.get("ort", []):
            if o not in V["orte"]: err(f"equipment {e['id']}: ort {o}")
        eq[e["id"]] = e
    for e in equipment:
        for r in e.get("ersetzt", []):
            if r not in eq: err(f"equipment {e['id']}: ersetzt unbekannte ID {r}")

    expand, available = equipment_logik(eq)

    # --- Teile laden ---
    exercises = []
    for fn in sorted(glob.glob(os.path.join(HERE, "parts", "*.json"))):
        cat = os.path.basename(fn)[:-5]
        if cat not in V["category"]: err(f"{fn}: Dateiname ist keine Kategorie")
        for x in json.load(open(fn, encoding="utf-8")):
            if x.get("category") != cat: err(f"{x.get('id')}: category passt nicht zu {cat}.json")
            exercises.append(x)
    exercises.sort(key=lambda x: (V["category"].index(x["category"]) if x.get("category") in V["category"] else 99))
    for i, n in Counter(x.get("id") for x in exercises).items():
        if n > 1: err(f"doppelte ID {i}")
    by_id = {x["id"]: x for x in exercises}
    for n_, c in Counter(x.get("name", "").lower() for x in exercises).items():
        if c > 1: err(f"doppelter Name „{n_}“")
    for n_, c in Counter(x.get("kurzname", "").lower() for x in exercises).items():
        if c > 1: warn(f"Kurzname mehrfach: „{n_}“ ({c}x)")
    m2c = defaultdict(set)
    for c, ms in V["kategorie_nach_muskel"].items():
        for m in ms: m2c[m].add(c)
    verboten = lint_muster()
    if not verboten: info("Lint-Konfiguration tools/lint_personenbezug.json nicht gefunden – Personenbezug-Prüfung übersprungen")
    if not os.path.exists(os.path.join(TOOLS, "lint_personenbezug.local.json")):
        (info if os.environ.get("CI") else warn)("tools/lint_personenbezug.local.json fehlt – der Namens-Scan über data/ läuft leer (Personennamen prüft tools/check_repo_privat.py)")
    wger = defaultdict(list)

    for x in exercises:
        i = x.get("id", "?")
        for f in FIELDS:
            if f not in x: err(f"{i}: Feld fehlt: {f}")
        extra = set(x) - set(FIELDS)
        if extra: err(f"{i}: unbekannte/abgeleitete Felder in Quelle: {sorted(extra)}")
        if not ID_RE.match(i): err(f"{i}: ID-Format")
        if len(x.get("kurzname", "")) > 28: err(f"{i}: kurzname > 28 Zeichen ({x['kurzname']})")
        if not x.get("name") or not x.get("name_en"): err(f"{i}: name/name_en leer")
        al = x.get("aliases", [])
        if len(al) < 2: err(f"{i}: weniger als 2 aliases")
        if len({a.lower() for a in al}) != len(al): err(f"{i}: doppelte aliases")
        for f, voc in (("category", "category"), ("typ", "typ"), ("tracking", "tracking"), ("mechanik", "mechanik"), ("muster", "muster"),
                       ("muskel_rolle", "muskel_rolle")):
            if x.get(f) not in V[voc]: err(f"{i}: {f}={x.get(f)} nicht erlaubt")
        for f, voc in (("griff", "griff"), ("griffbreite", "griffbreite"), ("aufsatz", "aufsatz"), ("gewicht_eingabe", "gewicht_eingabe")):
            if x.get(f) is not None and x[f] not in V[voc]: err(f"{i}: {f}={x[f]} nicht erlaubt")
        if x.get("prioritaet") not in (1, 2, 3): err(f"{i}: prioritaet muss 1–3 sein")
        s = x.get("schwierigkeit")
        if not isinstance(s, int) or not 1 <= s <= 10: err(f"{i}: schwierigkeit 1–10")
        if not x.get("familie") or not ID_RE.match(x["familie"]): err(f"{i}: familie fehlt/ungültig")
        if not x.get("bewegung"): err(f"{i}: bewegung leer")
        for b in x.get("bewegung", []):
            if b not in V["bewegung"]: err(f"{i}: bewegung {b} nicht im Vokabular")
        for f in ("widerstand_stufe", "unilateral", "belastung_geprueft"):
            if not isinstance(x.get(f), bool): err(f"{i}: {f} muss bool sein")
        # Kategorie-Regel
        prim0 = (x.get("muscles_hint", {}).get("primary") or ["?"])[0]
        if x.get("category") not in V["kategorie_frei"] and x.get("typ") != "balance" and x.get("category") not in m2c.get(prim0, set()):
            err(f"{i}: Kategorie {x.get('category')} passt nicht zum ersten Hauptmuskel {prim0}")
        if x.get("typ") == "balance" and x.get("category") not in ("beine", "gesaess", "waden"):
            err(f"{i}: Balance-Übung braucht Kategorie beine/gesaess/waden")
        # Equipment
        groups = x.get("equipment")
        if not isinstance(groups, list) or not groups or not all(isinstance(g, list) and g for g in groups):
            err(f"{i}: equipment muss nichtleere Liste nichtleerer ODER-Gruppen sein"); groups = []
        for g in groups:
            for q in g:
                if q not in eq: err(f"{i}: Equipment {q} unbekannt")
        for q in x.get("equipment_optional", []):
            if q not in eq: err(f"{i}: equipment_optional {q} unbekannt")
        flat = {q for g in groups for q in g}
        if x.get("widerstand_stufe") != bool(flat & {"band-tube", "band-loop", "miniband"}): err(f"{i}: widerstand_stufe passt nicht zu den Bändern")
        u = x.get("umgebung", {})
        if set(u) != UMGEBUNG or u.get("platz") not in V["umgebung_platz"] or not all(isinstance(u.get(k), bool) for k in UMGEBUNG - {"platz"}):
            err(f"{i}: umgebung ungültig {u}")
        # Muskeln
        mh = x.get("muscles_hint", {})
        prim, sec = mh.get("primary", []), mh.get("secondary", [])
        if not prim: err(f"{i}: primary leer")
        for m in prim + sec:
            if m not in V["muskeln"]: err(f"{i}: Muskel {m} unbekannt")
        if set(prim) & set(sec): err(f"{i}: Muskel primär und sekundär")
        # gedehnt: Nebenmuskeln, die bei einer Dehnung mitgedehnt werden (Karte schraffiert grün statt blau)
        gd = mh.get("gedehnt")
        if gd is not None:
            if x.get("muskel_rolle") != "dehnung": err(f"{i}: muscles_hint.gedehnt nur bei muskel_rolle dehnung")
            for m in gd:
                if m not in V["muskeln"]: err(f"{i}: Muskel {m} unbekannt (gedehnt)")
            if len(set(gd)) != len(gd): err(f"{i}: gedehnt doppelt")  # Teilmenge der Nebenmuskeln prüft tools/muskel_build.py
        # Gewicht/Tracking
        ge = x.get("gewicht_eingabe"); tr = x.get("tracking")
        if tr in GEWICHT_TRACKING and ge is None: err(f"{i}: gewicht_eingabe fehlt bei Tracking {tr}")
        if tr not in GEWICHT_TRACKING and ge is not None: err(f"{i}: gewicht_eingabe gesetzt, Tracking ohne Gewicht")
        if x.get("stangengewicht_kg") is not None and ge != "stange+scheiben": err(f"{i}: stangengewicht nur bei stange+scheiben")
        if ge == "scheiben-einseitig" and "landmine" not in flat: err(f"{i}: scheiben-einseitig nur bei Landmine")
        if "landmine" in flat and ge not in (None, "scheiben-einseitig"): err(f"{i}: Landmine braucht gewicht_eingabe scheiben-einseitig")
        if ge == "pro-hand" and x.get("unilateral") and x.get("familie") not in PRO_HAND_UNILATERAL_OK:
            err(f"{i}: unilateral mit einem Gerät -> gewicht_eingabe gesamt statt pro-hand")
        if (ge is None) != (x.get("gewicht_schritt_kg") is None): err(f"{i}: gewicht_schritt_kg passt nicht zu gewicht_eingabe")
        kga = x.get("koerpergewicht_anteil")
        if kga is not None and not (0 < kga <= 1.2): err(f"{i}: koerpergewicht_anteil außerhalb 0–1,2")
        if tr in ("koerpergewicht_plus", "assistiert") and kga is None: err(f"{i}: koerpergewicht_anteil fehlt bei {tr}")
        if not isinstance(x.get("met"), (int, float)) or not 1 <= x["met"] <= 15: err(f"{i}: met fehlt/unplausibel")
        if tr in WDH_TRACKING and not x.get("sek_pro_wdh"): err(f"{i}: sek_pro_wdh fehlt bei Wdh-Tracking")
        # Belastung / Anpassungen
        bel = x.get("belastung")
        if not isinstance(bel, dict): err(f"{i}: belastung muss Objekt sein"); bel = {}
        for k, v in bel.items():
            if k == "intensitaet": err(f"{i}: intensitaet wird berechnet und darf nicht in der Quelle stehen")
            elif k not in factors: err(f"{i}: Belastungsfaktor {k} unbekannt")
            if not isinstance(v, int) or not 1 <= v <= 3: err(f"{i}: belastung {k}={v} (erlaubt 1–3)")
        pruefen = x.get("belastung_geprueft") is True  # Anpassungs-Prüfung greift erst bei geprüftem Profil
        for a in x.get("anpassungen", []):
            if set(a) != {"id", "text", "aendert"} or not ID_RE.match(a.get("id", "")): err(f"{i}: anpassung ungültig {a}")
            if len(a.get("text", "")) > 120: err(f"{i}: anpassung-Text > 120 Zeichen")
            if not a.get("aendert"): err(f"{i}: anpassung {a.get('id')} ändert nichts")
            for k, v in a.get("aendert", {}).items():
                if k == "intensitaet": err(f"{i}: anpassung darf intensitaet nicht ändern (wird aus met berechnet)")
                elif k not in factors: err(f"{i}: anpassung ändert unbekannten Faktor {k}")
                if not isinstance(v, int) or not 0 <= v <= 3: err(f"{i}: anpassung {k}={v}")
                if pruefen:
                    if k not in bel: err(f"{i}: anpassung {a['id']} senkt {k}, der Faktor fehlt im Profil")
                    elif v >= bel[k]: err(f"{i}: anpassung {a['id']} senkt {k} nicht ({bel[k]} -> {v})")
        # Personenbezug
        texte = [x.get("name", ""), x.get("kurzname", ""), x.get("name_en", "")] + al + [a.get("text", "") for a in x.get("anpassungen", [])]
        for t in texte:
            for p in verboten:
                if p.search(t): err(f"{i}: personenbezogener/diagnostischer Begriff „{p.pattern}“ in „{t}“")
        # Verweise
        v = x.get("variant_of")
        if v is not None:
            if v not in by_id: err(f"{i}: variant_of {v} unbekannt")
            elif v == i: err(f"{i}: variant_of auf sich selbst")
            elif by_id[v]["familie"] != x.get("familie"): err(f"{i}: variant_of {v} aus anderer Familie")
            elif by_id[v]["equipment"] != x.get("equipment"): err(f"{i}: variant_of {v} mit anderem Equipment")
        pr = x.get("progression", {})
        if set(pr) != {"vorher", "nachher"}: err(f"{i}: progression braucht vorher/nachher")
        for k in ("vorher", "nachher"):
            for p in pr.get(k, []):
                if p not in by_id: err(f"{i}: progression.{k} {p} unbekannt")
                elif p == i: err(f"{i}: progression auf sich selbst")
                elif i not in by_id[p].get("progression", {}).get("nachher" if k == "vorher" else "vorher", []):
                    err(f"{i}: progression {k} {p} nicht beidseitig")
        w = x.get("wger_id")
        if w is not None:
            if not isinstance(w, int) or isinstance(w, bool): err(f"{i}: wger_id")
            else: wger[w].append(i)

    # --- factors.json: Anker und Referenzprofile ---
    for fid, f in factors.items():
        if not f.get("anker_ids"): err(f"factors {fid}: anker_ids fehlen")
        for st in ("1", "2", "3"):
            if not f.get("stufen", {}).get(st): err(f"factors {fid}: Stufe {st} ohne Text")
            for a in f.get("anker_ids", {}).get(st, []):
                if a not in by_id: err(f"factors {fid}: anker_ids Stufe {st} unbekannte Übung {a}")
    for uid, prof in FJ.get("referenzprofile", {}).get("profile", {}).items():
        if uid not in by_id: err(f"referenzprofil {uid}: Übung unbekannt"); continue
        for k, v in prof.items():
            if k not in factors or k == "intensitaet": err(f"referenzprofil {uid}: Faktor {k} unzulässig")
            if not isinstance(v, int) or not 1 <= v <= 3: err(f"referenzprofil {uid}: {k}={v}")
        for a in by_id[uid]["anpassungen"]:
            for k, v in a["aendert"].items():
                if k in prof and v >= prof[k]: err(f"referenzprofil {uid}: anpassung {a['id']} senkt {k} nicht")
                elif k not in prof: err(f"referenzprofil {uid}: anpassung {a['id']} senkt {k}, der Faktor fehlt im Referenzprofil")
    # Anker-Übung: Anpassung muss unter die Ankerstufe senken (auch bei ungeprüftem Profil)
    for fid, f in factors.items():
        for st, ids in f.get("anker_ids", {}).items():
            for a_id in ids:
                x = by_id.get(a_id)
                if not x: continue
                for a in x["anpassungen"]:
                    v = a["aendert"].get(fid)
                    if v is not None and v >= int(st):
                        err(f"anker {a_id}: anpassung {a['id']} senkt {fid} nicht unter Ankerstufe {st} ({v})")
                # Anker-Übung gegen ihr Profil (Faktorwert = Ankerstufe, sobald geprüft)
                if x.get("belastung_geprueft") is True and fid != "intensitaet":
                    w = x["belastung"].get(fid, 0)
                    if w != int(st): err(f"anker {a_id}: Profilwert {fid}={w}, Ankerstufe ist {st}")

    for w, lst in wger.items():
        if len(lst) > 1: warn(f"wger_id {w} mehrfach: {lst}")
    if os.path.exists(wger_path):
        known = {x["id"] for x in json.load(open(wger_path, encoding="utf-8"))}
        for w, lst in wger.items():
            if w not in known: err(f"wger_id {w} ({lst}) nicht im wger-Abzug")
    else:
        info("wger-Abzug nicht gefunden – wger_ids ungeprüft")
    # Selbsttest der Bewertungslogik: ungeprüft/leer nie unbedenklich
    probe = {"belastung": {}, "belastung_geprueft": False}
    if bewerte(probe, {"pressatmung": (1, 3)}) != "unbewertet": err("bewerte(): ungeprüftes Profil darf nicht 'ok' sein")
    if bewerte({"belastung": {}, "belastung_geprueft": True}, {"pressatmung": (1, 3)}) != "ok": err("bewerte(): geprüftes leeres Profil = ok")
    if bewerte({"belastung": {"pressatmung": 3}, "belastung_geprueft": True}, {"pressatmung": (1, 3)}) != "ausblenden": err("bewerte(): Grenze")
    # --- seitenmodell.json: Seitenmodell der einseitigen Übungen ---
    sm_pfad = os.path.join(HERE, "seitenmodell.json")
    if os.path.exists(sm_pfad):
        sm = json.load(open(sm_pfad, encoding="utf-8"))
        ue_sm, ohne_sm = sm.get("uebungen", {}), sm.get("ohne_aufteilung", [])
        for i, m in ue_sm.items():
            if i not in by_id: err(f"seitenmodell: Übung {i} unbekannt")
            elif not by_id[i].get("unilateral"): err(f"seitenmodell: {i} ist nicht unilateral")
            if set(m) != {"glied", "gegenseite"} or m.get("glied") not in ("bein", "arm") or m.get("gegenseite") not in sm.get("gegenseite", {}):
                err(f"seitenmodell: {i}: ungültiger Eintrag {m}")
        for i in ohne_sm:
            if i in ue_sm: err(f"seitenmodell: {i} steht in uebungen und ohne_aufteilung")
            if i not in by_id or not by_id[i].get("unilateral"): err(f"seitenmodell: ohne_aufteilung {i} unbekannt/nicht unilateral")
        for i, x in by_id.items():
            if x.get("unilateral") and i not in ue_sm and i not in ohne_sm: err(f"seitenmodell: unilaterale Übung {i} fehlt (uebungen oder ohne_aufteilung)")
    else:
        warn("data/seitenmodell.json fehlt – einseitige Übungen werden nicht seitenweise bewertet")
    # Personennamen dürfen in keiner Datei unter data/ stehen (außer merge.py selbst)
    lokal = lint_lokal()
    for fn in glob.glob(os.path.join(HERE, "**", "*"), recursive=True):
        if os.path.isfile(fn) and os.path.basename(fn) != "merge.py" and "__pycache__" not in fn:
            try: txt = open(fn, encoding="utf-8").read()
            except Exception: continue
            for p_ in lokal:
                if p_.search(txt): err(f"Personenname „{p_.pattern}“ in {os.path.relpath(fn, os.path.dirname(HERE))}")
    ungeprueft = sum(not x.get("belastung_geprueft") for x in exercises)
    if ungeprueft:
        if os.path.exists(os.path.join(HERE, "conditions.json")):
            err(f"{ungeprueft} Übungen mit belastung_geprueft=false, aber data/conditions.json existiert (Release-Gate)")
        else:
            info(f"Belastungsprofile: {len(exercises) - ungeprueft}/{len(exercises)} geprüft – ungeprüfte gelten in der App bei "
                 f"aktiven Beschwerden als „Vorsicht – noch nicht bewertet“ (nie als unbedenklich)")

    for w in warnings: print("WARNUNG:", w)
    if errors:
        for e in errors[:200]: print("FEHLER:", e)
        print(f"\n{len(errors)} Fehler – exercises.json wurde NICHT geschrieben.")
        return 1

    # --- Ableiten ---
    ort_eq = {o: expand({q for q, e in eq.items() if o in e["ort"]}) for o in V["orte"]}
    out = []
    for x in exercises:
        y = {}
        for k in FIELDS:
            y[k] = x[k]
            if k == "category":
                y["orte"] = orte_fuer(x, ort_eq, V, available)
            if k == "schwierigkeit":
                y["level"] = next(l for l, (a, b) in V["level"].items() if a <= x[k] <= b)
            if k == "belastung":
                y["belastung"] = dict(x["belastung"], intensitaet=intensitaet(x))
        if not y["orte"]: err(f"{x['id']}: an keinem Ort verfügbar")
        out.append(y)
    if errors:
        for e in errors: print("FEHLER:", e)
        return 1
    json.dump(out, open(os.path.join(HERE, "exercises.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump({"schema_version": 3, "anzahl": len(out), "quelle": "data/parts/*.json", "erzeugt_von": "data/merge.py",
               "belastung_geprueft": len(out) - ungeprueft}, open(os.path.join(HERE, "meta.json"), "w"), ensure_ascii=False, indent=1)
    ok, n = suchtest(out, V, quiet)
    for i_ in infos: print("INFO:", i_)
    if not quiet:
        report(out, eq, expand, available, factors)
    if ok < n:
        print(f"\nFEHLER: Suchtest {ok}/{n}")
        return 1
    print(f"\nOK: {len(out)} Übungen -> data/exercises.json ({len(warnings)} Warnungen, Suchtest {ok}/{n})")
    return 0


def baue_suche(out, V):
    """Suchindex + Suchfunktion (Referenz für core/suche und tools/golden_export.py). -> (search, syn)"""
    syn = {k: v for k, v in load("suchsynonyme.json").items() if not k.startswith("_")}
    stopp = set(V["stoppwoerter_suche"]); orte = V["ortswoerter_suche"]
    try:
        mnames = load("muscle_names.json")
    except Exception:
        mnames = {}
    index = []
    for x in out:
        strong, weak = set(), set()
        for phrase in [x["name"], x["kurzname"], x["name_en"]] + x["aliases"]:
            toks = norm(phrase).split()
            strong |= {stem(t) for t in toks}
            strong.add(stem("".join(toks)))
            for a, b in zip(toks, toks[1:]):
                strong.add(stem(a + b))
        weak |= {x["category"], x["typ"], stem(x["familie"].replace("-", ""))} | set(x["familie"].split("-"))
        for m in x["muscles_hint"]["primary"]:
            weak |= set(m.split("-")) | {m.replace("-", ""), m}
            if m in mnames:
                weak |= {stem(t) for t in norm(mnames[m].get("name", "")).split()}
        phrases = {stem(norm(ph).replace(" ", "")) for ph in [x["name"], x["kurzname"], x["name_en"]] + x["aliases"]}
        kat = {x["category"], x["typ"]} | set(x["muscles_hint"]["primary"])
        index.append((x, strong, {stem(t) for t in weak} | weak, phrases, kat))

    vokab = Counter()
    for _, strong, weak, _, _ in index:
        vokab.update(strong | weak)
    vokab.update({stem(k): 1 for k in syn})

    def korrigiere(t):
        """Tippfehler-Toleranz: unbekanntes Wort -> nächstes bekanntes (DL ≤ 1 ab 5, ≤ 2 ab 9 Zeichen)."""
        st = stem(t)
        if st in vokab or t in syn or any(w.startswith(st) for w in vokab if len(st) >= 3):
            return t
        maxd = 2 if len(t) >= 9 else (1 if len(t) >= 5 else 0)
        best = None
        for w, n in vokab.items():
            if abs(len(w) - len(st)) <= maxd:
                d = dl(st, w, maxd)
                if d <= maxd and (best is None or (d, -n) < best[0]):
                    best = ((d, -n), w)
        return best[1] if best else t

    def search(q):
        toks = [korrigiere(t) if t not in orte else t for t in norm(q).split()]
        ortfilter = {orte[t] for t in toks if t in orte}
        qt = [t for t in toks if t not in stopp and t not in orte]
        if not qt:
            return []
        qphrase = stem("".join(qt))
        res = []
        for x, strong, weak, phrases, kat in index:
            if ortfilter and not ortfilter <= set(x["orte"]):
                continue
            score = 5 if qphrase in phrases else 0
            for t in qt:
                cands = {stem(t)} | {stem(s) for s in syn.get(t, [])} | set(syn.get(t, []))
                s = 0
                if cands & strong: s = 3
                elif cands & weak: s = 3 if cands & kat else 2
                elif len(t) >= 3 and any(w.startswith(c) for c in cands for w in strong): s = 1
                if s == 0: break
                if cands & kat: s += 1
                score += s
            else:
                res.append((-score, x["prioritaet"], len(x["name"]), x["name"], x))
        res.sort(key=lambda r: r[:4])
        return [r[4] for r in res]

    return search, syn


def suchtest(out, V, quiet):
    search, syn = baue_suche(out, V)
    tests = load("suchtests.json")["tests"]

    def check(x, feld, werte):
        if feld == "familie": return x["familie"] in werte
        if feld == "id": return x["id"] in werte
        if feld == "category": return x["category"] in werte
        if feld == "muskel": return bool(set(x["muscles_hint"]["primary"]) & set(werte))
        if feld == "muskel_oder_familie": return bool(set(x["muscles_hint"]["primary"]) & set(werte)) or x["familie"] in werte
        if feld == "muskel_oder_category": return bool(set(x["muscles_hint"]["primary"]) & set(werte)) or x["category"] in werte
        if feld == "category_und_ort": return x["category"] == werte[0] and werte[1] in x["orte"]
        raise ValueError(feld)

    ok = 0
    print("\nSuchtest (data/suchtests.json):")
    for t in tests:
        r = search(t["q"]); p = t["pruefung"]
        passed = len(r) >= 1 and all(check(x, p["feld"], p["werte"]) for x in r[:p["top"]])
        ok += passed
        if not quiet or not passed:
            print(f"  [{'OK ' if passed else 'XX '}] {t['q']!r:26} {len(r):3} Treffer · {t['beschreibung']} · Top: {', '.join(x['kurzname'] for x in r[:3])}")
    return ok, len(tests)


def report(ex, eq, expand, available, factors):
    print(f"\nGesamt: {len(ex)}")
    for o in ("zuhause", "gym", "unterwegs"):
        print(f"  {o}: {sum(o in x['orte'] for x in ex)}")
    hotel = [x for x in ex if "unterwegs" in x["orte"] and x["umgebung"]["platz"] == "klein" and x["umgebung"]["leise"]
             and not x["umgebung"]["draussen"]]
    print(f"  hotelzimmertauglich: {len(hotel)} (davon Möbel/Tür belastet: {sum(x['umgebung']['moebel_last'] for x in hotel)}; "
          f"Cardio/HIIT leise: {sum(x['typ'] in ('cardio', 'hiit') for x in hotel)})")
    for f in ("category", "typ", "prioritaet", "level", "tracking", "muskel_rolle"):
        print(f"{f}:", dict(Counter(x[f] for x in ex)))
    print(f"mit wger_id: {sum(x['wger_id'] is not None for x in ex)} · Familien: {len({x['familie'] for x in ex})} · "
          f"mit Progression: {sum(bool(x['progression']['vorher'] or x['progression']['nachher']) for x in ex)} · "
          f"Anpassungen: {sum(len(x['anpassungen']) for x in ex)} an {sum(bool(x['anpassungen']) for x in ex)} Übungen · "
          f"Aliases Ø {sum(len(x['aliases']) for x in ex)/len(ex):.1f}")
    reg = Counter()
    for x in ex:
        for a in x["anpassungen"]:
            for k in a["aendert"]:
                reg[FAKTOR_REGION.get(factors[k]["region"][0], "?")] += 1
    print("Anpassungen nach Körperregion (geänderte Faktoren):", dict(reg.most_common()))
    # Auflage 6: reine Polster-/Lage-Anpassungen (nur Faktor "knien") wirken fast nie auf den Status und zählen nicht in die Quote
    def knie(a): return any(FAKTOR_REGION.get(factors[k]["region"][0], "?") == "Knie" for k in a["aendert"])
    def polster(a): return set(a["aendert"]) == {"knien"}
    alle = [a for x in ex for a in x["anpassungen"]]
    wirk = [a for a in alle if not polster(a)]
    na, kn = len(wirk), sum(knie(a) for a in wirk)
    print(f"Knie-Anteil an Anpassungen mit Statuswirkung (ohne {len(alle) - na} reine Polster-Anpassungen; Stoß konservativ mitgezählt): "
          f"{kn}/{na} = {kn / na:.0%} (Ziel ≤ 40 %); inkl. Polster: {sum(knie(a) for a in alle)}/{len(alle)} = {sum(knie(a) for a in alle) / len(alle):.0%}")
    if kn / na > 0.40: print("WARNUNG: Knie-Anteil der Anpassungen über 40 %")
    print("intensitaet (berechnet):", dict(Counter(x["belastung"]["intensitaet"] for x in ex)))
    std = {q for q, e in eq.items() if e["standard_vorhanden"]}
    band = {"band-loop", "band-tube", "miniband", "tueranker"}
    profile = [("Körpergewicht", {"koerpergewicht"}), ("+ Haushalt", std), ("+ Bänder/Türanker", std | band),
               ("+ Kurzhanteln", std | band | {"kurzhanteln"}), ("+ Schrägbank", std | band | {"kurzhanteln", "schraegbank"}),
               ("+ Klimmzugstange", std | band | {"kurzhanteln", "schraegbank", "klimmzugstange"}),
               ("+ Kettlebell", std | band | {"kurzhanteln", "schraegbank", "klimmzugstange", "kettlebell"}),
               ("Hotel", {"koerpergewicht", "stuhl", "tisch", "tuer", "wand", "handtuch", "band-loop", "miniband", "tueranker"}),
               ("Gym komplett", {q for q, e in eq.items() if "gym" in e["ort"]})]
    kraft = [x for x in ex if x["typ"] in ("kraft", "hiit")]

    def av(name, have):
        have = expand(have)
        return [x for x in kraft if available(x, have) and (name != "Hotel" or (x["umgebung"]["platz"] == "klein" and x["umgebung"]["leise"]))]
    print("\nAbdeckung Equipment-Profil × Muskelgruppe (Kraft/HIIT, Hauptmuskel):")
    print("  Profil".ljust(20) + "".join(g[:7].rjust(8) for g in MUSKELGRUPPEN) + "   min")
    for name, have in profile:
        a = av(name, have)
        c = [sum(bool(set(x["muscles_hint"]["primary"]) & set(ms)) for x in a) for ms in MUSKELGRUPPEN.values()]
        print(f"  {name}".ljust(20) + "".join(str(v).rjust(8) for v in c) + f"   {min(c)}")
    print("\nAbdeckung Equipment-Profil × Bewegungsmuster (Kraft/HIIT):")
    print("  Profil".ljust(20) + "".join(m.replace("druecken", "dr").replace("ziehen", "zi").replace("-horizontal", "-h")
                                       .replace("-vertikal", "-v")[:8].rjust(9) for m in MUSTER_MATRIX) + "   min")
    for name, have in profile:
        a = av(name, have)
        c = [sum((x["muster"].startswith("rumpf") if m == "rumpf" else x["muster"] == m) for x in a) for m in MUSTER_MATRIX]
        print(f"  {name}".ljust(20) + "".join(str(v).rjust(9) for v in c) + f"   {min(c)}")
    print("\nLücken (Profil × Muskelgruppe × Muster, < 2 Übungen):")
    sinnvoll = {"brust": ["druecken-horizontal"], "ruecken": ["ziehen-horizontal", "ziehen-vertikal", "hueftbeuge"],
                "schultern": ["druecken-vertikal"], "beine": ["kniebeuge", "ausfallschritt", "hueftbeuge"], "gesaess": ["hueftbeuge"],
                "bauch": ["rumpf"]}
    for name, have in profile:
        a = av(name, have); l = []
        for g, ms in sinnvoll.items():
            for m in ms:
                n = sum(bool(set(x["muscles_hint"]["primary"]) & set(MUSKELGRUPPEN[g])) and
                        (x["muster"].startswith("rumpf") if m == "rumpf" else x["muster"] == m) for x in a)
                if n < 2: l.append(f"{g}/{m}={n}")
        print(f"  {name}: {', '.join(l) or '–'}")


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
