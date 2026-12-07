"""Schritt 2 (einmalig): base.json + Tabellen + Regeln -> data/parts/*.json im v2-Format.
Danach sind data/parts/*.json die Quelle; dieses Skript nicht erneut ausführen (überschreibt Handänderungen)."""
import json, os, re, sys, glob
from collections import defaultdict
B = os.path.dirname(os.path.abspath(__file__)); P = os.path.dirname(os.path.dirname(B))
sys.path.insert(0, B)
from regeln import *  # noqa

base = {e["id"]: e for e in json.load(open(f"{B}/base.json"))}
RENAME = {"faszienrolle-waden": "foam-roller-waden", "airbike": "air-bike", "schwimmen": "schwimmen-kraul", "brustschwimmen": "schwimmen-brust"}
DROP = {"kabel-fliegende-hoch-tief", "brustpresse-negativ-maschine", "mp-negativ-bankdruecken", "kh-fliegende-negativ",
        "lh-handgelenk-curl-ruecken", "hackenschmidt-wadenheben", "kh-seitheben-schraeg-liegend", "landmine-seitheben", "mp-shrugs",
        "band-thruster", "scheren-kicks", "crunch-zehen-tippen", "plank-rkc", "step-up-hoch-kh", "kh-hip-thrust-b-stance",
        "goblet-squat-fersen-erhoeht", "esel-wadenheben"}
for old, new in RENAME.items():
    e = base.pop(old); e["id"] = new; base[new] = e
base["schwimmen-kraul"]["name_en"] = "Swimming (Freestyle)"
base["schwimmen-brust"]["name_en"] = "Swimming (Breaststroke)"
r = dict(base["schwimmen-kraul"]); r.update(id="schwimmen-ruecken", name_en="Swimming (Backstroke)", wger_id=None, aliases=[], variant_of=None,
         muscles_hint={"primary": ["latissimus", "schulter-hinten"], "secondary": ["trizeps", "unterer-ruecken", "gesaess"]})
base["schwimmen-ruecken"] = r
base["sphinx"] = {"id": "sphinx", "name": "Sphinx", "name_en": "Sphinx Pose", "aliases": [], "category": "mobilitaet",
                  "equipment": ["koerpergewicht"], "tracking": "zeit", "unilateral": False, "level": "anfaenger", "mechanik": "isolation",
                  "muster": "mobilitaet", "muscles_hint": {"primary": ["bauch-gerade"], "secondary": ["hueftbeuger"]},
                  "variant_of": None, "wger_id": 1810}
base["dips-bank"]["wger_id"] = 1774
base["kobra"]["muscles_hint"] = {"primary": ["bauch-gerade"], "secondary": ["hueftbeuger"]}
# Tabellen
tab = {}
for fn in sorted(glob.glob(f"{B}/tab/*.txt")):
    for i, line in enumerate(open(fn, encoding="utf-8"), 1):
        line = line.rstrip("\n")
        if not line.strip() or line.startswith("#"):
            continue
        f = line.split("|")
        if len(f) != 8:
            raise SystemExit(f"{fn}:{i} Feldanzahl {len(f)}: {line}")
        if f[0] in tab:
            raise SystemExit(f"doppelt in Tabelle: {f[0]}")
        tab[f[0]] = f
missing = [k for k in base if k not in tab and k not in DROP]
extra = [k for k in tab if k not in base]
if missing or extra:
    raise SystemExit(f"fehlt in Tabelle: {missing}\nTabelle ohne Basis: {extra}")

WEIGHT = {"kurzhanteln", "kettlebell", "langhantel", "sz-stange", "trap-bar", "multipresse", "landmine", "hantelscheibe", "medizinball",
          "schlitten", "gewichtsweste"}
MASCHINEN_ISO = {"brustpresse-iso-lateral", "ruder-maschine-iso-lateral", "latzug-iso-lateral"}
FLOOR = {"plank", "plank-rueckwaerts", "seitstuetz", "crunch", "crunch-reverse", "sit-up", "v-up", "hollow", "dead-bug", "bird-dog",
         "beinheben", "scheibenwischer", "russian-twist", "atmung", "beckenboden", "glute-bridge", "superman", "reverse-snow-angel",
         "clamshell", "abduktion", "adduktion", "knie-streckung-reha", "katze-kuh", "kindhaltung", "kobra", "herabschauender-hund",
         "bws-rotation", "gesaess-dehnung", "knie-zur-brust", "drehdehnung", "beinbeuger-dehnung", "adduktoren-dehnung",
         "knie-mobilisation", "hueft-mobilisation", "sonnengruss", "faszienrolle", "y-heben", "glute-kickback", "copenhagen",
         "hueftbeuger-dehnung", "serratus", "aussenrotation"}
KNIEND = {"liegestuetz-knie", "bird-dog", "kabel-crunch", "band-crunch-kniend", "ab-roller-kniend", "ball-rollout", "eselstritt",
          "fire-hydrant", "miniband-fire-hydrant", "nordic-curl", "hueftbeuger-dehnung-kniend", "couch-stretch", "katze-kuh",
          "thread-the-needle", "landmine-press-kniend", "copenhagen-plank-kurz", "turkish-get-up", "boden-aufstehen",
          "weltbeste-dehnung", "seitstuetz-knie", "kindhaltung", "froschdehnung", "glute-ham-raise", "reverse-nordic"}
KABEL_AUFSATZ = {"kabel-crossover": "einzelgriff", "kabel-fliegende-tief": "einzelgriff", "kabel-crossover-einarmig": "einzelgriff",
                 "kabel-fliegende-bank": "einzelgriff", "kabel-brustdruecken": "einzelgriff", "kabel-schraegbankdruecken": "einzelgriff",
                 "latzug-breit": "breite-stange", "latzug-eng": "v-griff", "latzug-untergriff": "stange", "latzug-einarmig": "einzelgriff",
                 "kabel-ueberzug": "stange", "kabel-rudern-sitzend": "v-griff", "kabel-rudern-breit": "breite-stange",
                 "kabel-rudern-einarmig": "einzelgriff", "kabel-seitheben": "einzelgriff", "kabel-frontheben": "stange",
                 "kabel-reverse-fly": "einzelgriff", "face-pull": "seil", "kabel-aussenrotation": "einzelgriff",
                 "kabel-innenrotation": "einzelgriff", "kabel-y-heben": "einzelgriff", "kabel-shrugs": "stange",
                 "kabel-aufrechtes-rudern": "stange", "kabel-curl": "stange", "kabel-curl-einarmig": "einzelgriff",
                 "kabel-curl-ueberkopf": "einzelgriff", "bayesian-curl": "einzelgriff", "kabel-hammercurl-seil": "seil",
                 "kabel-scottcurl": "stange", "kabel-trizeps-stange": "stange", "kabel-trizeps-seil": "seil",
                 "kabel-trizeps-einarmig": "einzelgriff", "kabel-trizeps-untergriff": "stange", "kabel-trizeps-kreuz": "einzelgriff",
                 "kabel-trizeps-ueberkopf": "seil", "kabel-kickback": "einzelgriff", "kabel-crunch": "seil", "pallof-press": "einzelgriff",
                 "holzhacker-kabel": "einzelgriff", "holzhacker-kabel-tief-hoch": "einzelgriff", "kabel-adduktion": "fussschlaufe",
                 "kabel-abduktion": "fussschlaufe", "kabel-gesaess-kickback": "fussschlaufe", "kabel-kickback-gebeugt": "fussschlaufe",
                 "beinbeuger-kabel-stehend": "fussschlaufe", "kabel-pull-through": "seil"}
GRIFF = {"unter": {"chin-up", "chin-up-negativ", "chin-up-band", "latzug-untergriff", "lh-rudern-untergriff", "tisch-rudern-untergriff",
                   "kabel-trizeps-untergriff"},
         "neutral": {"klimmzug-neutral", "latzug-eng", "kabel-rudern-sitzend", "kh-bankdruecken-neutral", "kh-rudern-einarmig",
                     "kh-rudern-vorgebeugt", "kb-rudern", "ruder-maschine", "landmine-t-bar-rudern", "t-bar-rudern",
                     "t-bar-rudern-brustgestuetzt", "kabel-trizeps-seil", "landmine-rudern", "kb-gorilla-rudern", "band-rudern-sitzend"}}
GRIFF_FAM = {"klimmzug": "ober", "latzug": "ober", "rudern": "ober", "umgekehrtes-rudern": "ober", "curl": "unter", "hammercurl": "neutral",
             "scottcurl": "unter", "reverse-curl": "ober", "handgelenkcurl": "unter", "handgelenkstrecken": "ober", "bankdruecken": "ober",
             "trizepsdruecken": "ober", "shrugs": None}


def eqgroups(e):
    if e["id"] in EQ_OVERRIDE:
        return [list(g) for g in EQ_OVERRIDE[e["id"]]]
    out = []
    for q in e["equipment"]:
        g = EQ_MAP.get(q, [q])
        if g not in out:
            out.append(list(g))
    return out


ladders = defaultdict(lambda: {"vorher": [], "nachher": []})
for L in LEITERN:
    for a, b in zip(L, L[1:]):
        if b not in ladders[a]["nachher"]: ladders[a]["nachher"].append(b)
        if a not in ladders[b]["vorher"]: ladders[b]["vorher"].append(a)

out = defaultdict(list)
for k, t in tab.items():
    e = base[k]
    _, name, kurz, fam, schw, prio, typ, ali = t
    cat = e["category"]
    for fk, fv in FELD_FIX.get(k, {}).items():
        e[fk] = fv
    cat = e["category"]
    tracking = e["tracking"]
    if k in DISTANZ_GEWICHT: tracking = "distanz_gewicht"
    muster = e["muster"]
    if k in DIPS_VERTIKAL: muster = "druecken-vertikal"
    typ = typ or ("cardio" if cat == "cardio" else "kraft")
    groups = eqgroups(e)
    flat = {q for g in groups for q in g}
    is_band = bool(flat & {"band-tube", "band-loop", "miniband"})
    has_weight = any(set(g) & WEIGHT for g in groups)
    if (tracking == "wdh" and typ == "kraft" and not has_weight and not is_band
            and muster in {"druecken-horizontal", "druecken-vertikal", "ziehen-horizontal", "ziehen-vertikal", "kniebeuge",
                           "ausfallschritt", "hueftbeuge"}):
        tracking = "koerpergewicht_plus"
    prim, sec = list(e["muscles_hint"]["primary"]), list(e["muscles_hint"]["secondary"])
    if k in MUSKEL_FIX: prim, sec = [list(x) for x in MUSKEL_FIX[k]]
    for m in MUSKEL_ADD_SEC.get(k, []):
        if m not in sec and m not in prim: sec.append(m)
    sec = [m for m in sec if m not in prim]
    bew = (BEWEGUNG_OVERRIDE.get(k) or FAM[fam][0]).split(",")
    # Aliase
    al = [a.strip() for a in ali.split(";") if a.strip()]
    if e["name"] != name: al.append(e["name"])
    al += e.get("aliases", [])
    seen, aliases = {name.lower(), (kurz or name).lower()}, []
    for a in al:
        a = re.sub(r"\s+", " ", a).strip()
        if not a or a.lower() in seen or a.lower() in ALIAS_VERBOTEN or (a.lower() == "sphinx" and k == "kobra"):
            continue
        seen.add(a.lower()); aliases.append(a)
    # Gewicht
    ge = stange = schritt = None
    if tracking in ("gewicht_wdh", "zeit_gewicht", "distanz_gewicht"):
        wgroup = next((g for g in groups if set(g) & WEIGHT), None)
        if k in MASCHINEN_ISO: ge, schritt = "pro-seite", 2.5
        elif wgroup and len(set(wgroup) & WEIGHT) > 1: ge, schritt = "gesamt", 2.0
        elif wgroup and "landmine" in flat: ge, schritt = "gesamt", 2.5
        elif wgroup and wgroup[0] in ("kurzhanteln",): ge, schritt = "pro-hand", 2.0
        elif wgroup and wgroup[0] in ("kettlebell",): ge, schritt = "pro-hand", 4.0
        elif wgroup and wgroup[0] in ("langhantel", "sz-stange", "trap-bar"):
            ge, schritt, stange = "stange+scheiben", 2.5, {"langhantel": 20, "sz-stange": 10, "trap-bar": 25}[wgroup[0]]
        elif wgroup and wgroup[0] == "multipresse": ge, schritt = "stange+scheiben", 2.5
        elif wgroup and wgroup[0] == "schlitten": ge, schritt = "gesamt", 10.0
        elif wgroup and wgroup[0] == "medizinball": ge, schritt = "gesamt", 1.0
        elif wgroup: ge, schritt = "gesamt", 2.5
        elif "kabelzug" in flat: ge, schritt = "gesamt", 2.5
        else: ge, schritt = "gesamt", 5.0
    elif tracking == "koerpergewicht_plus": ge, schritt = "gesamt", 2.5
    elif tracking == "assistiert": ge, schritt = "gesamt", 5.0
    # Körpergewichtsanteil
    kga = None
    if tracking in ("wdh", "koerpergewicht_plus", "assistiert") and typ in ("kraft", "hiit") and not has_weight and not is_band:
        kga = KG_ANTEIL_OVERRIDE.get(k, FAM[fam][1])
    # Sekunden pro Wiederholung
    spw = None
    if tracking in ("gewicht_wdh", "wdh", "koerpergewicht_plus", "assistiert"):
        if muster == "sprung" or typ == "hiit": spw = 2
        elif typ in ("dehnen", "mobilitaet", "aufwaermen", "reha", "balance"): spw = 4
        elif e["mechanik"] == "verbund": spw = 4
        else: spw = 3
    # Umgebung
    draussen = k in DRAUSSEN
    if draussen or k in PLATZ_GROSS: platz = "gross"
    elif k in PLATZ_MITTEL or flat & (PLATZ_MITTEL_EQ | CARDIO_GERAET): platz = "mittel"
    elif not flat <= {"koerpergewicht", "stuhl", "tisch", "tuer", "wand", "treppe", "handtuch", "kurzhanteln", "kettlebell", "band-tube",
                      "band-loop", "miniband", "tueranker", "springseil", "handtrainer", "massageball", "foam-roller", "sliders",
                      "liegestuetzgriffe", "paralletten", "ab-roller", "hantelscheibe", "balancekissen", "unterarmroller",
                      "klimmzugstange", "medizinball", "gewichtsweste", "fussfixierung", "matte"}:
        platz = "mittel"
    else: platz = "klein"
    leise = not (k in LAUT or muster == "sprung")
    befestigung = any(set(g) <= {"tueranker", "rack", "trx", "ringe", "fussfixierung", "tuer", "klimmzugstange"}
                      and set(g) & {"tueranker", "trx", "ringe", "fussfixierung", "tuer"} for g in groups)
    # Optionales Equipment
    opt = []
    if fam in FLOOR and not flat & {"kabelzug", "negativbank", "hyperextension-bank", "glute-drive-maschine", "kickback-maschine",
                                     "abduktoren-maschine", "adduktoren-maschine", "bauchmaschine"}:
        opt.append("matte")
    if k in KNIEND: opt.append("kniepolster")
    if tracking == "koerpergewicht_plus": opt.append("gewichtsweste")
    # Griff/Aufsatz
    griff = None
    if k in GRIFF["unter"]: griff = "unter"
    elif k in GRIFF["neutral"] or fam == "hammercurl": griff = "neutral"
    elif fam in GRIFF_FAM: griff = GRIFF_FAM[fam]
    breite = "breit" if re.search(r"(weit|breit)", k) else ("eng" if re.search(r"(-eng|diamant)", k) or fam == "bankdruecken-eng" else None)
    aufsatz = KABEL_AUFSATZ.get(k)
    # variant_of
    v = e.get("variant_of")
    v = RENAME.get(v, v)
    if v and (v not in tab or tab[v][3] != fam or eqgroups(base[v]) != groups):
        v = None
    prog = ladders.get(k, {"vorher": [], "nachher": []})
    met = MET_OVERRIDE.get(k, FAM[fam][2])
    if typ in ("dehnen", "faszien", "reha") and met > 2.5: met = 2.3
    anp = [{"id": a, "text": t2, "aendert": ae} for a, t2, ae in ANP.get(k, [])]
    x = {
        "id": k, "name": name, "kurzname": kurz or name, "name_en": e["name_en"], "aliases": aliases, "category": cat,
        "typ": typ, "prioritaet": int(prio), "familie": fam, "variant_of": v,
        "progression": {"vorher": prog["vorher"], "nachher": prog["nachher"]}, "schwierigkeit": int(schw),
        "equipment": groups, "equipment_optional": opt,
        "umgebung": {"platz": platz, "leise": leise, "draussen": draussen, "befestigung": befestigung},
        "tracking": tracking, "widerstand_stufe": is_band, "unilateral": bool(e["unilateral"]),
        "mechanik": e["mechanik"], "muster": muster, "bewegung": bew, "griff": griff, "griffbreite": breite, "aufsatz": aufsatz,
        "muscles_hint": {"primary": prim, "secondary": sec}, "koerpergewicht_anteil": kga, "gewicht_eingabe": ge,
        "stangengewicht_kg": stange, "gewicht_schritt_kg": schritt, "met": met, "sek_pro_wdh": spw,
        "belastung": {}, "anpassungen": anp, "wger_id": e.get("wger_id"),
    }
    out[cat].append(x)

os.makedirs(f"{P}/data/parts", exist_ok=True)
for f in glob.glob(f"{P}/data/parts/*.json"):
    os.remove(f)
n = 0
for cat, lst in out.items():
    json.dump(lst, open(f"{P}/data/parts/{cat}.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(cat, len(lst)); n += len(lst)
print("gesamt", n)
