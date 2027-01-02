#!/usr/bin/env python3
"""Baut data/conditions.json (+ data/conditions.schema.json, tools/conditions_szenarien.json) aus tools/conditions_src/*.py und prüft sie.

Aufruf:  python3 tools/conditions_build.py [--check]   (--check schreibt nichts)
Prüfungen: Schema v1.2 (jsonschema), Faktor-IDs, Übungs-IDs, Frage-/Optionsverweise, Regex, Grenzen, Pflichtinhalte (Warnzeichen, Physio-Hinweis).
"""
import copy, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, "data")
sys.path.insert(0, HERE)

from conditions_engine import norm  # noqa: E402
from conditions_src import basis, knie, huefte, fuss, ruecken, schulter, arm, herz, sonst, systemisch  # noqa: E402

SCHEMA_VERSION = "1.3"
ALLE_MODULE = [knie.KNIE, huefte.HUEFTE, fuss.FUSS, ruecken.RUECKEN, schulter.SCHULTER, arm.ARM, herz.HERZ, sonst.SONST, systemisch.SYSTEMISCH]

GENERISCH = {"knie": "knie-sonstiges", "huefte": "huefte-sonstiges", "sprunggelenk": "fuss-sonstiges", "fuss": "fuss-sonstiges", "wirbelsaeule": "rueckenschmerzen-unspezifisch",
             "nacken": "bandscheibenvorfall-hws", "schulter": "schulter-sonstiges", "ellbogen": "tennis-golferarm", "handgelenk": "handgelenk", "hand": "handgelenk",
             "herz-kreislauf": "herz-kreislauf-sonstiges", "beckenboden": "beckenboden-schwaeche", "atemwege": "asthma", "gleichgewicht": "schwindel-gleichgewicht"}


def lade_schema():
    s = json.load(open(os.path.join(HERE, "conditions_src", "conditions_schema_R3.json"), encoding="utf-8"))["schema_conditions"]
    s = copy.deepcopy(s)
    d = s["$defs"]
    # --- Erweiterungen v1.2 (siehe data/conditions_SCHEMA.md) ---
    d["grenze"]["properties"]["hinweis_ab"] = {"type": ["integer", "null"], "minimum": 1, "maximum": 3,
                                                "description": "Nur Hinweistext (Status bleibt ok), ab diesem Faktorwert"}
    d["regel"]["properties"]["sperre"] = {"type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["muskel", "status"],
                                          "properties": {"typ": {"type": "array", "items": {"type": "string"}}, "muskel": {"type": "array", "items": {"type": "string"}, "minItems": 1},
                                                         "status": {"enum": ["vorsicht", "ausblenden"]}}},
                                          "description": "Pauschale Sperre für Übungen (typ, Haupt-/Nebenmuskel aus muscles_hint), wenn kein Faktor passt"}
    d["hinweistexte"]["additionalProperties"]["properties"]["hinweis"] = {"type": "string", "description": "Text bei hinweis_ab (Status ok)"}
    d["condition"]["properties"]["warnzeichen"]["minItems"] = 3
    d["lexikon"]["properties"]["negationen_nach"] = {"type": "array", "items": {"type": "string"}, "description": "Wörter NACH dem Treffer, die ihn aufheben (gesund, ok, normal …); bis zu 2 Füllwörter (ist, sind …) dazwischen"}
    # --- Erweiterungen WP16-F2 (lange Sätze, Schema bleibt 1.3, alle Felder optional) ---
    d["lexikon"]["properties"]["beschwerde_hinweise"] = {"type": "array", "items": {"type": "string"}, "description": "Wörter, die zusammen mit einer Region im selben Abschnitt auf eine Beschwerde hinweisen (nur exakt, Ergebnis 'niedrig')"}
    d["lexikon"]["properties"]["redewendungen"] = {"type": "array", "items": {"type": "string"}, "description": "Feste Wendungen ohne Beschwerde (\"Fuß fassen\"), vor der Erkennung entfernt"}
    d["lexikon"]["properties"]["fuzzy"]["properties"]["alltagswoerter"] = {"type": "array", "items": {"type": "string"}, "description": "Wörter im Text, die nie unscharf getroffen werden"}
    # --- Erweiterungen Opus-Prüfung 02.01.2027 (lange Sätze: Bezug, Warnzeichen; Schema bleibt 1.3, Felder optional) ---
    d["lexikon"]["properties"]["bezug"] = {"type": "object", "additionalProperties": False,
                                           "properties": {k: {"type": "array", "items": {"type": "string"}} for k in ("fremd", "frueher", "ausgeheilt")},
                                           "description": "Regex (normalisierter Text): fremd/frueher vor dem Treffer, ausgeheilt danach -> Treffer 'niedrig' mit bezug"}
    d["lexikon"]["properties"]["warnzeichen"] = {"type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["id", "text", "muster"],
                                                 "properties": {"id": {"type": "string"}, "text": {"type": "string"}, "notruf": {"type": "boolean"},
                                                                "muster": {"type": "array", "items": {"type": "string"}, "minItems": 1}}},
                                                 "description": "Warnzeichen im Freitext (Regex auf dem ganzen normalisierten Text, verneinte Fundstellen zählen nicht)"}
    # --- Erweiterungen v1.3: Seitenmodell ---
    d["condition"]["properties"]["glied"] = {"enum": ["bein", "arm"], "description": "Gliedmaße der Beschwerde (aus region abgeleitet, nur bei seitenbezogen); bestimmt, welche einseitigen Übungen seitenweise bewertet werden"}
    d["region"]["properties"]["glied"] = {"enum": ["bein", "arm"], "description": "Gliedmaße der Region (nur Bein/Arm-Regionen)"}
    s["properties"]["seitenmodell"] = {"type": "object", "additionalProperties": False, "required": ["werte", "frage", "optionen", "texte"],
                                       "properties": {"werte": {"type": "array", "items": {"enum": ["links", "rechts", "beide", "unklar"]}},
                                                      "frage": {"type": "string"}, "hilfe": {"type": "string"}, "regel_einseitig": {"type": "string"}, "regel_unklar": {"type": "string"},
                                                      "optionen": {"type": "array", "items": {"type": "object", "required": ["id", "text"], "properties": {"id": {"enum": ["links", "rechts", "beide", "unklar"]}, "text": {"type": "string"}, "unklar": {"type": "boolean"}}}},
                                                      "texte": {"type": "object"}}}
    s["properties"]["beschreibung"] = {"type": "string"}
    s["properties"]["texte"] = {"type": "object"}
    s["properties"]["schema_version"] = {"type": "string"}
    s["$id"] = "conditions.schema.json"
    return s


def baue():
    paare = [p for mod in ALLE_MODULE for p in mod]
    conds, szen = [], {}
    for c, ant in paare:
        c = copy.deepcopy(c)
        if c.get("seitenbezogen"):
            gl = {basis.GLIED_REGION.get(r) for r in c["region"]}
            if len(gl) != 1 or None in gl:
                raise SystemExit(f"{c['id']}: seitenbezogen, aber Regionen {c['region']} nicht eindeutig einer Gliedmaße zugeordnet ({gl})")
            c["glied"] = gl.pop()
        er = c["erkennung"]
        for k in ("phrasen", "umgangssprache"):
            if k in er:
                seen, out = set(), []
                for p in er[k]:
                    n = norm(p)
                    if n and n not in seen:
                        seen.add(n); out.append(n)
                er[k] = out
        conds.append(c)
        szen[c["id"]] = ant
    regionen = copy.deepcopy(basis.REGIONEN)
    for r in regionen:
        r["begriffe"] = [norm(b) for b in r["begriffe"]]
        if r["id"] in basis.GLIED_REGION:
            r["glied"] = basis.GLIED_REGION[r["id"]]
        if r["id"] in GENERISCH:
            r["generisch_condition"] = GENERISCH[r["id"]]
        else:
            r.pop("generisch_condition", None)
    lex = copy.deepcopy(basis.LEXIKON)
    for a in lex["arten"].values():
        a["begriffe"] = list(dict.fromkeys(norm(b) for b in a["begriffe"]))
    lex["negationen"] = list(dict.fromkeys(norm(x) for x in lex["negationen"]))
    for k in ("beschwerde_hinweise", "redewendungen"):
        lex[k] = list(dict.fromkeys(n for n in (norm(x) for x in lex.get(k, [])) if n))
    lex["fuzzy"]["alltagswoerter"] = list(dict.fromkeys(n for n in (norm(x) for x in lex["fuzzy"].get("alltagswoerter", [])) if n))
    db = {"schema_version": SCHEMA_VERSION,
          "beschreibung": "Beschwerden-Datenbank: Erkennung (Freitext), Rückfragen, Regeln -> Grenzwerte je Belastungsfaktor (data/factors.json). Trainingshinweise, keine Diagnose. Opus-Fachprüfung 04.12.2026: freigegeben (siehe out/review/conditions_opus_review.md).",
          "texte": basis.TEXTE, "seitenmodell": copy.deepcopy(basis.SEITENMODELL), "regionen": regionen, "lexikon": lex, "conditions": conds}
    return db, szen


def pruefe(db, schema):
    import jsonschema
    fehler, warn = [], []
    F = json.load(open(os.path.join(DATA, "factors.json"), encoding="utf-8"))
    faktoren = {f["id"] for f in F["faktoren"]}
    ex = json.load(open(os.path.join(DATA, "exercises.json"), encoding="utf-8"))
    ex_ids = {x["id"] for x in ex}
    muskeln = {m for x in ex for k in ("primary", "secondary") for m in x["muscles_hint"].get(k, [])}
    typen = {x["typ"] for x in ex}
    for e in jsonschema.Draft202012Validator(schema).iter_errors(db):
        fehler.append("Schema: " + "/".join(str(p) for p in e.absolute_path) + ": " + e.message[:160])
    ids = [c["id"] for c in db["conditions"]]
    if len(ids) != len(set(ids)): fehler.append("doppelte Condition-IDs")
    idset = set(ids)
    regs = {r["id"] for r in db["regionen"]}
    for r in db["regionen"]:
        g = r.get("generisch_condition")
        if g and g not in idset: fehler.append(f"Region {r['id']}: generisch_condition {g} fehlt")
    lx = db["lexikon"]
    for m in [m for v in lx.get("bezug", {}).values() for m in v] + [m for w in lx.get("warnzeichen", []) for m in w["muster"]]:
        try: re.compile(m)
        except re.error as e: fehler.append(f"Lexikon-Regex {m[:60]}: {e}")
    wz = [w["id"] for w in lx.get("warnzeichen", [])]
    if len(wz) != len(set(wz)): fehler.append("doppelte Warnzeichen-IDs")
    for a, v in db["lexikon"]["arten"].items():
        for o in v.get("ohne_region_optionen", []):
            if o not in idset: fehler.append(f"Lexikon {a}: Option {o} fehlt")
    for c in db["conditions"]:
        cid = c["id"]
        def err(m): fehler.append(f"{cid}: {m}")
        for r in c["region"]:
            if r not in regs: err(f"Region {r} unbekannt")
        for n in c["erkennung"].get("nicht_verwechseln_mit", []):
            if n not in idset: err(f"nicht_verwechseln_mit {n} fehlt")
        fr = {}
        for q in c["rueckfragen"]:
            if q["id"] in fr: err(f"doppelte Frage {q['id']}")
            opt = [o["id"] for o in q["optionen"]]
            if len(opt) != len(set(opt)): err(f"doppelte Optionen in {q['id']}")
            if q.get("standard") not in opt: err(f"Frage {q['id']}: standard {q.get('standard')} nicht in Optionen")
            for am in q.get("antwort_aus_text", []):
                try: re.compile(am["muster"])
                except re.error as e: err(f"Regex {am['muster']}: {e}")
                if am["option"] not in opt: err(f"antwort_aus_text Option {am['option']} fehlt in {q['id']}")
            for zq, zo in q.get("zeige_wenn", {}).items():
                if zq not in fr: err(f"zeige_wenn {zq} (Frage muss vorher stehen)")
                else:
                    for o in zo:
                        if o not in fr[zq]: err(f"zeige_wenn {zq}={o} unbekannt")
            fr[q["id"]] = opt
        def bed(wenn, ctx):
            for zq, zo in wenn.items():
                if zq not in fr: err(f"{ctx}: Frage {zq} unbekannt")
                else:
                    for o in zo:
                        if o not in fr[zq]: err(f"{ctx}: Option {zq}={o} unbekannt")
        def grenzen(g, ctx):
            for f, v in g.items():
                if f not in faktoren: err(f"{ctx}: Faktor {f} unbekannt")
                if f == "intensitaet" and False: pass
                vs, au = v.get("vorsicht_ab"), v.get("ausblenden_ab")
                if vs is not None and au is not None and vs > au: err(f"{ctx}: {f} vorsicht_ab {vs} > ausblenden_ab {au}")
                h = v.get("hinweis_ab")
                if h is not None and vs is not None and h >= vs: err(f"{ctx}: {f} hinweis_ab {h} >= vorsicht_ab {vs}")
        grenzen(c["basis_grenzen"], "basis")
        rid = set()
        for r in c["regeln"]:
            if r["id"] in rid: err(f"doppelte Regel {r['id']}")
            rid.add(r["id"])
            bed(r["wenn"], f"Regel {r['id']}")
            grenzen(r.get("grenzen", {}), f"Regel {r['id']}")
            if r.get("modus") == "ersetzen" and not r.get("grenzen"): err(f"Regel {r['id']}: ersetzen ohne grenzen")
            for sp in r.get("sperre", []):
                for m in sp["muskel"]:
                    if m not in muskeln: err(f"Regel {r['id']}: sperre Muskel {m} unbekannt")
                for t in sp.get("typ", []):
                    if t not in typen: err(f"Regel {r['id']}: sperre typ {t} unbekannt")
        ers = [r["id"] for r in c["regeln"] if r.get("modus") == "ersetzen"]
        # überlappende ersetzen-Regeln: Reihenfolge wirkt – Hinweis
        for f in c["hinweistexte"]:
            if f not in faktoren: err(f"Hinweistext für unbekannten Faktor {f}")
        for e in c.get("empfohlen", []):
            if e["uebung"] not in ex_ids: err(f"empfohlen: Übung {e['uebung']} existiert nicht")
            if e.get("nicht_wenn"): bed(e["nicht_wenn"], f"empfohlen {e['uebung']}")
        eu = [e["uebung"] for e in c.get("empfohlen", [])]
        if len(eu) != len(set(eu)): err("empfohlen: Übung doppelt")
        if len(c["warnzeichen"]) < 3: err("zu wenige Warnzeichen")
        if "keine Diagnose" not in c["info"]: err("info ohne „keine Diagnose“")
        if not re.search(r"Physiotherap|Ärztin|ärztlich", c["info"]): err("info ohne Physio-/Ärztin-Hinweis")
        if len(c["testfaelle"]) < 5: err("zu wenige Testfälle")
        # Hinweistext-Abdeckung: jeder Faktor mit Grenze sollte Text haben (sonst Fallback standard_hinweis)
        lim = set(c["basis_grenzen"]) | {f for r in c["regeln"] for f in r.get("grenzen", {})}
        fehlt = sorted(f for f in lim if f not in c["hinweistexte"])
        if fehlt: warn(f"{cid}: kein eigener Hinweistext für {', '.join(fehlt)} (Fallback: standard_hinweis)") if False else warn.append(f"{cid}: ohne eigenen Hinweistext (Fallback standard_hinweis): {', '.join(fehlt)}")
    return fehler, warn


def main(argv):
    db, szen = baue()
    schema = lade_schema()
    fehler, warn = pruefe(db, schema)
    for w in warn: print("HINWEIS:", w)
    for f in fehler: print("FEHLER:", f)
    print(f"{len(db['conditions'])} Beschwerden, {len(fehler)} Fehler, {len(warn)} Hinweise")
    if fehler: return 1
    if "--check" in argv: return 0
    json.dump(db, open(os.path.join(DATA, "conditions.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(schema, open(os.path.join(DATA, "conditions.schema.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(szen, open(os.path.join(HERE, "conditions_szenarien.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("geschrieben: data/conditions.json, data/conditions.schema.json, tools/conditions_szenarien.json")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
