"""Einmaliger v3-Patch auf data/parts/*.json (Prüfrunde 2: R1_v2, R2_v2, R3_v2). Nicht erneut ausführen."""
import json, glob, os
P = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "data")
ex = []
for f in sorted(glob.glob(P + "/parts/*.json")):
    ex += json.load(open(f, encoding="utf-8"))
E = {x["id"]: x for x in ex}
order = [x["id"] for x in ex]
log = []

def setf(i, **kw):
    E[i].update(kw); log.append((i, list(kw)))

# --- R1 W8: Kategorie-Regel ---
for i, cat in {"plank-rueckwaerts": "gesaess", "hackenschmidt-reverse": "gesaess", "skater-sprung": "gesaess", "band-kreuzheben": "gesaess"}.items():
    setf(i, category=cat)
for i, prim in {"bird-dog": ["bauch-gerade", "unterer-ruecken"], "beinpresse-fuesse-hoch": ["quadrizeps", "gesaess"],
                "standweitsprung": ["quadrizeps", "gesaess"], "trap-bar-kreuzheben": ["quadrizeps", "gesaess", "beinbeuger"],
                "hyperextension": ["unterer-ruecken", "gesaess"], "kreuzheben-defizit": ["unterer-ruecken", "gesaess", "beinbeuger"],
                "band-good-morning": ["beinbeuger", "unterer-ruecken"]}.items():
    E[i]["muscles_hint"]["primary"] = prim
    E[i]["muscles_hint"]["secondary"] = [m for m in E[i]["muscles_hint"]["secondary"] if m not in prim]
    log.append((i, ["primary"]))
# --- R1 W2: Einzelgerät -> gesamt ---
for i in ["kb-bodendruecken", "kh-rudern-einarmig", "kb-rudern", "kh-schulterdruecken-einarmig", "kb-schulterdruecken", "kb-bottoms-up-press",
          "kb-push-press", "kh-seitheben-weggelehnt", "kh-aussenrotation-seitlage", "konzentrationscurl", "kh-scottcurl", "kh-scottcurl-schraegbank",
          "kb-curl-einarmig", "kh-trizeps-ueberkopf-einarmig", "kh-unterarm-rotation", "kb-bottoms-up-halten", "kb-swing-einarmig",
          "kb-rdl-einbeinig", "kh-wadenheben-einbeinig", "kb-wadenheben-einbeinig", "suitcase-carry", "kb-ueberkopf-tragen", "kb-clean",
          "kb-clean-press", "kb-snatch", "kh-snatch", "kh-rdl-einbeinig", "kh-ausfallschritt-seitlich"]:
    assert E[i]["gewicht_eingabe"] in ("pro-hand", "gesamt"), i
    setf(i, gewicht_eingabe="gesamt")
# --- R2 Nr. 6: Landmine ---
for x in ex:
    if any("landmine" in g for g in x["equipment"]) and x["gewicht_eingabe"]:
        x["gewicht_eingabe"] = "scheiben-einseitig"; x["stangengewicht_kg"] = None; log.append((x["id"], ["gewicht_eingabe"]))
# --- R1 W7 / R2 Nr. 5: Körpergewichtsanteil ---
for i, v in {"trx-face-pull": 0.5, "good-morning": 0.5, "ball-beinbeuger": 0.3, "slider-beinbeuger": 0.3, "handtuch-beinbeuger": 0.3,
             "trx-beinbeuger": 0.3, "glute-bridge-marsch": 0.5, "frog-pumps": 0.5, "reverse-hyperextension": 0.35,
             "wadenheben-exzentrisch": 1.0, "boden-aufstehen": 0.9}.items():
    setf(i, koerpergewicht_anteil=v)
for i, v in {"wadenheben": 1.0, "wadenheben-einbeinig": 1.0, "trizeps-strecken-koerpergewicht": 0.5}.items():  # R1 nice-to-have
    setf(i, tracking="koerpergewicht_plus", koerpergewicht_anteil=v, gewicht_eingabe="gesamt", gewicht_schritt_kg=2.5)
    if "gewichtsweste" not in E[i]["equipment_optional"]: E[i]["equipment_optional"].append("gewichtsweste")
# --- R1 W4: boden-latzug ---
setf("boden-latzug-bauchlage", tracking="wdh", typ="aufwaermen", prioritaet=3, koerpergewicht_anteil=None, gewicht_eingabe=None,
     gewicht_schritt_kg=None, mechanik="isolation", muster="isolation")
E["boden-latzug-bauchlage"]["equipment_optional"] = [q for q in E["boden-latzug-bauchlage"]["equipment_optional"] if q != "gewichtsweste"]
# --- R1 W3: Bewegung ---
for i, b in {"beinpendel-seitlich": ["hueft-abduktion", "hueft-adduktion"], "sleeper-stretch": ["schulter-innenrotation"],
             "nacken-dehnung": ["nacken-seitneigung"], "knie-streckung-passiv": ["knie-streckung"],
             "fusskreisen": ["dorsalflexion", "plantarflexion", "fuss-inversion", "fuss-eversion"], "air-bike": ["zyklisch-ganzkoerper"]}.items():
    setf(i, bewegung=b)
setf("jm-press", mechanik="isolation", muster="isolation")
# --- R1 W4: Mechanik/Muster/Typ ---
setf("klimmzug-aktiv-haengen", muster="isolation")
setf("step-down", muster="kniebeuge"); setf("step-down-seitlich", muster="kniebeuge")
setf("schlitten-schieben", muster="kniebeuge", typ="kraft", met=7.0)
setf("schlitten-ziehen-rueckwaerts", typ="kraft")
for i in ["box-jumps", "standweitsprung", "pogo-spruenge", "sprungkniebeuge"]: setf(i, typ="kraft")
for i in ["hocksprung", "ausfallschritt-sprung", "skater-sprung"]: setf(i, typ="hiit")
setf("crunch-schraeg", muster="rumpf-beuge")
# --- R2 Nr. 2 ---
setf("bizepscurl-handtuch", typ="kraft", prioritaet=3); setf("bizepscurl-selbstwiderstand", typ="kraft", prioritaet=3)
# --- R1 W6: MET leichter Varianten ---
for x in ex:
    if x["familie"] in ("kniebeuge", "ausfallschritt", "split-squat", "step-up", "step-down", "einbeinige-kniebeuge", "seitlicher-ausfallschritt") \
            and x["schwierigkeit"] <= 2 and x["met"] > 3.5 and x["typ"] == "kraft":
        x["met"] = 3.5; log.append((x["id"], ["met"]))
for i, v in {"sitz-steh": 3.0, "mini-kniebeuge": 3.0, "trx-kniebeuge": 3.0, "band-beinpresse-liegend": 3.0, "band-kniebeuge": 3.5}.items():
    setf(i, met=v)
# --- R1 W9: Namen/Aliase ---
setf("dips-boden", name="Dips (Boden)", kurzname="Dips (Boden)")
for i, bad in {"vorbeuge-sitzend": "sitzen", "liegestuetz-hindu": "dive bomber"}.items():
    E[i]["aliases"] = [a for a in E[i]["aliases"] if a.lower() != bad]
setf("laufband-rueckwaerts", name_en="Backward Treadmill Walk")
# --- R1 W10: Equipment ---
setf("kh-seitheben-weggelehnt", equipment=[["kurzhanteln"], ["tuer", "rack", "wand"]])
setf("seal-row", equipment=[["langhantel"], ["seal-row-bank", "hantelbank"], ["seal-row-bank", "step-box"]])
setf("t-bar-rudern-brustgestuetzt", equipment=[["t-bar-brustauflage-maschine"]])
setf("beinpresse-horizontal", equipment=[["beinpresse-horizontal"]])
setf("brustpresse-iso-lateral", equipment=[["brustpresse-iso-maschine"]])
setf("ruder-maschine-iso-lateral", equipment=[["ruder-iso-maschine"]])
setf("latzug-iso-lateral", equipment=[["latzug-iso-maschine"]])
for i in ["beinpresse-wadendruecken", "beinpresse-fuesse-hoch", "beinpresse-einbeinig"]:
    setf(i, equipment=[["beinpresse", "beinpresse-horizontal"]])
# --- R2 Nr. 7: Tischbein als niedriger Band-Anker ---
for i in ["band-dorsalflexion", "band-eversion", "band-inversion", "terminal-knee-extension", "band-beinbeuger", "band-pull-through",
          "band-kickback", "adduktion-band-stehend", "band-hueftbeugung", "spanish-squat"]:
    g = E[i]["equipment"]
    for grp in g:
        if "tueranker" in grp and "tisch" not in grp: grp.append("tisch")
    log.append((i, ["equipment"]))

# --- R1 W5: Anpassungen korrigieren und ergänzen ---
def anp(i, aid, text, aendert, ersetze=False):
    lst = E[i]["anpassungen"]
    lst[:] = [a for a in lst if a["id"] != aid]
    lst.append({"id": aid, "text": text, "aendert": aendert}); log.append((i, ["anpassungen"]))
E["taube"]["anpassungen"] = []
anp("taube", "kissen-huefte", "Kissen unter die Hüfte des vorderen Beins legen, vorderes Knie weiter zur Körpermitte.", {"knie-rotation": 2, "hueft-aussenrotation": 2})
anp("kindhaltung", "kissen", "Kissen zwischen Gesäß und Fersen legen.", {"knie-beugung-tief": 2, "sprunggelenk-streckung": 2})
anp("kindhaltung", "kopf-block", "Stirn auf einem Block oder Kissen ablegen.", {"kopf-tief": 1})
anp("push-press", "strikt", "Ohne Beinschwung strikt drücken.", {"knie-last": 0, "stoss": 0})
anp("bergsteiger", "erhoeht", "Hände erhöht auf einer Bank, langsames Tempo.", {"handgelenk-streckung": 1, "arm-stuetz": 2})
# Schulter
anp("lh-bankdruecken", "rom-kurz", "Nur bis kurz über die Brust absenken (z. B. Board oder Handtuch auf der Brust).", {"schulter-endstellung": 0})
anp("lh-bankdruecken", "schraeg-30", "Auf einer Schrägbank mit ca. 30° statt flach liegen.", {"rueckenlage": 1})
anp("lh-bankdruecken", "leichter", "Leichteres Gewicht (ab 12 Wdh), beim Drücken ausatmen.", {"pressatmung": 1})
anp("kh-bankdruecken", "neutral", "Neutraler Griff, Ellbogen ca. 45° am Körper.", {"schulter-endstellung": 0})
anp("kh-bankdruecken", "schraeg-30", "Auf einer Schrägbank mit ca. 30° statt flach liegen.", {"rueckenlage": 1})
anp("lh-schulterdruecken", "schulterblattebene", "Ellbogen leicht vor dem Körper (Schulterblattebene), nicht hinter den Kopf.", {"schulter-ueberkopf": 2})
anp("kh-schulterdruecken", "neutral-ebene", "Neutraler Griff, Arme in der Schulterblattebene, oben nicht ganz durchstrecken.", {"schulter-ueberkopf": 2})
anp("kh-schulterdruecken-stehend", "neutral-ebene", "Neutraler Griff, Arme in der Schulterblattebene.", {"schulter-ueberkopf": 2})
anp("klimmzug", "neutral", "Neutraler Griff (Handflächen zueinander).", {"ellbogen": 1})
anp("latzug-breit", "neutral-eng", "Enger Neutralgriff statt breiter Stange, nur bis zum Kinn ziehen.", {"ellbogen": 1, "schulter-ueberkopf": 1})
anp("kh-fliegende", "tiefe", "Nur bis auf Körperhöhe absenken, Ellbogen leicht gebeugt.", {"schulter-endstellung": 1})
anp("kh-pullover", "tiefe", "Nur bis Kopfhöhe absenken.", {"schulter-ueberkopf": 2})
anp("kh-seitheben", "schulterhoehe", "Nur bis knapp unter Schulterhöhe heben.", {"schulter-ueberkopf": 0})
anp("dead-hang", "fuesse", "Füße am Boden lassen, nur teilweise ins Hängen gehen.", {"griff": 2, "schulter-ueberkopf": 2})
# Rumpf / Bauchdruck / Rückenlage / Boden
anp("crunch", "klein", "Nur die Schulterblätter anheben, beim Hochkommen ausatmen.", {"bauchdruck": 1, "wirbelsaeule-beugung": 1})
anp("crunch", "keil", "Oberkörper auf einem Keilkissen leicht erhöht.", {"rueckenlage": 1})
anp("sit-up", "crunch-amplitude", "Nur so weit aufrichten, bis die Schulterblätter abheben.", {"bauchdruck": 1, "wirbelsaeule-beugung": 1})
anp("beinheben-liegend", "gebeugt", "Knie gebeugt, abwechselnd nur ein Bein absenken.", {"bauchdruck": 1})
anp("plank", "knie", "Knie ablegen (kurzer Hebel).", {"bauchdruck": 1, "arm-stuetz": 1, "zehen-streckung": 0})
anp("plank", "erhoeht", "Unterarme erhöht auf Bank oder Tisch.", {"bauchdruck": 1, "arm-stuetz": 1})
anp("plank", "kurz", "Kürzer halten (20–30 s), ruhig weiteratmen.", {"pressatmung": 0})
anp("plank-hoch", "unterarme", "Auf die Unterarme gehen.", {"handgelenk-streckung": 0})
anp("liegestuetz", "erhoeht", "Hände erhöht auf Bank oder Tisch.", {"handgelenk-streckung": 1, "arm-stuetz": 2})
anp("liegestuetz", "knie", "Knie ablegen.", {"arm-stuetz": 2, "zehen-streckung": 0})
anp("glute-bridge", "bett", "Auf dem Bett oder einer Bank liegend ausführen.", {"boden-lagewechsel": 0})
anp("glute-bridge", "kein-hohlkreuz", "Oben nur kurz halten, nicht ins Hohlkreuz drücken.", {"wirbelsaeule-streckung": 0})
anp("dead-bug", "bett", "Auf dem Bett liegend ausführen.", {"boden-lagewechsel": 0})
anp("dead-bug", "ein-bein", "Nur ein Bein bewegen, Arme bleiben oben.", {"bauchdruck": 1})
# Seitlage
anp("clamshell", "kissen", "Kissen unter Hüfte und Kopf legen.", {"seitlage": 1})
anp("clamshell", "bett", "Auf dem Bett ausführen.", {"boden-lagewechsel": 0})
anp("seitliches-beinheben", "kissen", "Kissen unter Hüfte und Kopf legen.", {"seitlage": 1})
anp("adduktion-seitlage", "kissen", "Kissen unter Hüfte und Kopf legen.", {"seitlage": 1})
anp("seitstuetz", "erhoeht", "Unterarm erhöht auf Bank oder Stuhl (schräger Seitstütz).", {"seitlage": 2, "arm-stuetz": 1})
anp("open-book", "kissen", "Kissen unter den Kopf und zwischen die Knie.", {"seitlage": 1})
anp("kh-aussenrotation-seitlage", "handtuch", "Handtuchrolle zwischen Ellbogen und Rumpf, Kissen unter den Kopf.", {"seitlage": 1})
# Rücken / Pressatmung
anp("kreuzheben", "leichter", "Leichteres Gewicht, gleichmäßig ausatmen, keine Maximalversuche.", {"pressatmung": 1, "bauchdruck": 2})
anp("lh-rdl", "teilweise", "Nur bis Kniehöhe absenken.", {"hueft-beugung-tief": 1, "wirbelsaeule-beugung": 1})
anp("lh-rdl", "leichter", "Leichteres Gewicht, gleichmäßig atmen.", {"pressatmung": 1})
anp("kh-rdl", "teilweise", "Nur bis Kniehöhe absenken.", {"hueft-beugung-tief": 1, "wirbelsaeule-beugung": 1})
anp("lh-rudern", "aufrechter", "Oberkörper steiler (ca. 45°), leichteres Gewicht.", {"wirbelsaeule-beugung": 1, "pressatmung": 1})
anp("kh-rudern-vorgebeugt", "abstuetzen", "Stirn oder freie Hand an einer Bank abstützen.", {"wirbelsaeule-beugung": 1})
anp("lh-kniebeuge", "leichter", "Leichteres Gewicht (ab 10 Wdh), gleichmäßig atmen.", {"pressatmung": 1, "bauchdruck": 2})
anp("beinpresse", "leichter", "Leichteres Gewicht, beim Drücken ausatmen.", {"pressatmung": 1})
anp("wandsitz", "kurz", "Kürzer halten (höchstens 30 s), dabei weiteratmen.", {"pressatmung": 1})
anp("kb-swing", "leichter", "Leichtere Kettlebell, beim Hochschwingen ausatmen.", {"pressatmung": 0})
anp("farmers-walk", "leichter", "Leichtere Hanteln, kürzere Strecke.", {"griff": 2})
# Handgelenk
anp("frontkniebeuge", "kreuzgriff", "Arme vor der Brust kreuzen statt Front-Rack.", {"handgelenk-streckung": 1})
anp("herabschauender-hund", "faeuste", "Auf Fäusten oder Unterarmen (Delfin) stützen.", {"handgelenk-streckung": 1})
anp("katze-kuh", "faeuste", "Auf Fäusten stützen.", {"handgelenk-streckung": 1})
anp("bird-dog", "faeuste", "Auf Fäusten oder Unterarmen stützen.", {"handgelenk-streckung": 1})
# Fußbelastung (Teilbelastung)
anp("kniebeuge", "stuetze", "Mit den Händen an Stuhl oder Stange abstützen und Gewicht aufs andere Bein verlagern.", {"fuss-belastung": 1})
anp("sitz-steh", "haende", "Mit den Händen an Armlehnen oder Oberschenkeln abdrücken.", {"fuss-belastung": 1})
anp("ausfallschritt-rueckwaerts", "stuetze", "An Stuhl oder Stange festhalten, das vordere Bein nur leicht belasten.", {"fuss-belastung": 2})
anp("gehen", "stoecke", "Mit Walking-Stöcken oder Gehhilfe gehen.", {"fuss-belastung": 2})

# --- neue Übungen (R2 Nr. 3 Hotelmodus, R2 Nr. 4 / R3 N-v2-5 unterer Rücken) ---
def neu(i, name, kurz, en, aliases, cat, typ, fam, schw, prio, eq, tracking, mech, muster, bew, prim, sec, met, spw=None, opt=None,
        platz="klein", leise=True, ge=None, schritt=None, kga=None, uni=False, after=None):
    x = {"id": i, "name": name, "kurzname": kurz, "name_en": en, "aliases": aliases, "category": cat, "typ": typ, "prioritaet": prio,
         "familie": fam, "variant_of": None, "progression": {"vorher": [], "nachher": []}, "schwierigkeit": schw, "equipment": eq,
         "equipment_optional": opt or [], "umgebung": {"platz": platz, "leise": leise, "draussen": False, "befestigung": False},
         "tracking": tracking, "widerstand_stufe": False, "unilateral": uni, "mechanik": mech, "muster": muster, "bewegung": bew,
         "griff": None, "griffbreite": None, "aufsatz": None, "muscles_hint": {"primary": prim, "secondary": sec},
         "koerpergewicht_anteil": kga, "gewicht_eingabe": ge, "stangengewicht_kg": None, "gewicht_schritt_kg": schritt, "met": met,
         "sek_pro_wdh": spw, "belastung": {}, "anpassungen": [], "wger_id": None}
    E[i] = x; order.insert(order.index(after) + 1 if after else len(order), i); log.append((i, ["neu"]))
KG = [["koerpergewicht"]]
neu("speed-squats", "Kniebeuge (schnell, Speed Squats)", "Speed Squats", "Speed Squats", ["Schnelle Kniebeugen", "Tempo-Kniebeugen", "Squat Intervalle"],
    "beine", "hiit", "kniebeuge", 2, 2, KG, "zeit_cardio", "verbund", "kniebeuge", ["knie-streckung", "hueft-streckung"],
    ["quadrizeps", "gesaess"], ["adduktoren", "waden"], 6.0, after="kniebeuge")
neu("knie-ellbogen-stehend", "Knie zum Ellbogen (stehend, über Kreuz)", "Knie zum Ellbogen (stehend)", "Standing Cross-Body Knee to Elbow",
    ["Standing Cross Crunch", "Stehender Crunch über Kreuz", "Knee to Elbow"], "bauch", "hiit", "knie-ellbogen", 1, 2, KG, "zeit_cardio",
    "verbund", "cardio", ["hueft-beugung", "rumpf-rotation"], ["bauch-seitlich", "hueftbeuger"], ["bauch-gerade"], 5.0, after="fahrrad-crunch")
neu("ausfallschritt-wechsel-schnell", "Ausfallschritt rückwärts (schnell im Wechsel)", "Ausfallschritt schnell", "Alternating Reverse Lunge Intervals",
    ["Ausfallschritte im Wechsel", "Alternating Reverse Lunges", "Lunge-Intervalle"], "beine", "hiit", "ausfallschritt", 3, 3, KG, "zeit_cardio",
    "verbund", "ausfallschritt", ["knie-streckung", "hueft-streckung"], ["quadrizeps", "gesaess"], ["adduktoren", "beinbeuger"], 6.0,
    after="ausfallschritt-rueckwaerts")
neu("plank-zu-hund", "Plank zum Herabschauenden Hund", "Plank zu Hund", "Plank to Downward Dog", ["Plank Pike", "Plank-Hund-Wechsel", "Downdog Plank"],
    "bauch", "hiit", "plank", 2, 2, KG, "zeit_cardio", "verbund", "rumpf-stabil", ["rumpf-anti-streckung", "hueft-beugung", "schulter-flexion"],
    ["bauch-gerade", "schulter-vorne"], ["beinbeuger", "trizeps"], 5.0, opt=["matte"], after="plank-schultertippen")
neu("baerengang-stelle", "Bärengang auf der Stelle", "Bärengang (Stelle)", "Bear Crawl in Place", ["Bear Shuffle", "Bear Crawl Shuffle", "Bärenschritt"],
    "ganzkoerper", "hiit", "kriechen", 3, 3, KG, "zeit_cardio", "verbund", "rumpf-stabil", ["lokomotion", "rumpf-anti-rotation"],
    ["bauch-gerade", "schulter-vorne"], ["quadrizeps", "trizeps"], 6.0, after="baerengang")
neu("schattenboxen-kniebeuge", "Schattenboxen mit Kniebeuge", "Schattenboxen + Kniebeuge", "Shadow Boxing Squats",
    ["Boxen mit Squats", "Punch Squats", "Squat Punches"], "cardio", "hiit", "boxen", 2, 3, KG, "zeit_cardio", "verbund", "cardio",
    ["schlagen", "knie-streckung"], ["schulter-vorne", "quadrizeps"], ["bauch-seitlich", "gesaess"], 6.5, after="schattenboxen")
neu("skater-schritt", "Skater-Schritt (ohne Sprung)", "Skater-Schritt", "Low-Impact Skater", ["Skater Step", "Eisschnellläufer-Schritt", "Skater leise"],
    "gesaess", "hiit", "seitlicher-ausfallschritt", 2, 2, KG, "zeit_cardio", "verbund", "ausfallschritt", ["hueft-abduktion", "knie-streckung"],
    ["gesaess-seite", "gesaess"], ["quadrizeps", "adduktoren"], 5.0, after="curtsy-lunge" if "curtsy-lunge" in E else None)
neu("inchworm-liegestuetz", "Inchworm mit Liegestütz", "Inchworm mit Liegestütz", "Inchworm Push-up", ["Raupe mit Liegestütz", "Walkout Push-up", "Inchworm Pushups"],
    "ganzkoerper", "hiit", "inchworm", 3, 3, KG, "wdh", "verbund", "druecken-horizontal", ["hueft-beugung", "schulter-horiz-adduktion", "ellbogen-streckung"],
    ["brust", "bauch-gerade"], ["beinbeuger", "schulter-vorne", "trizeps"], 5.0, spw=6, opt=["matte"], platz="mittel", after="burpee-ohne-sprung")
neu("kh-good-morning", "Good Morning (Kurzhantel)", "Good Morning (KH)", "Dumbbell Good Morning", ["KH Good Morning", "Good Mornings Kurzhantel", "Kurzhantel-Good-Morning"],
    "ruecken", "kraft", "good-morning", 3, 3, [["kurzhanteln"]], "gewicht_wdh", "verbund", "hueftbeuge", ["hueft-streckung"],
    ["unterer-ruecken", "beinbeuger"], ["gesaess"], 3.5, spw=4, ge="gesamt", schritt=2.0, after="rack-pull")
neu("superman-schwimmer", "Superman im Wechsel (Schwimmer)", "Superman Schwimmer", "Superman Swimmers", ["Swimmers", "Schwimmer Bauchlage", "Alternating Superman"],
    "ruecken", "kraft", "superman", 2, 3, KG, "wdh", "verbund", "rumpf-stabil", ["rumpf-streckung", "hueft-streckung"],
    ["unterer-ruecken"], ["gesaess", "oberer-ruecken", "schulter-hinten"], 3.0, spw=3, opt=["matte"], after="superman")
for a, b in [("skater-schritt", "skater-sprung"), ("inchworm", "inchworm-liegestuetz"), ("superman", "superman-schwimmer"),
             ("kniebeuge", "speed-squats"), ("good-morning", "kh-good-morning")]:
    E[a]["progression"]["nachher"].append(b); E[b]["progression"]["vorher"].append(a)

# --- neue Felder für alle ---
SITZ_NUR = {"kh-seitheben-sitzend", "kh-wadenheben-sitzend", "konzentrationscurl", "band-beinstrecker-sitzend", "ischias-nervengleiten",
            "codman-pendel", "sitz-steh", "kh-rudern-einarmig", "knie-streckung-passiv", "box-kniebeuge-kh", "step-up", "step-down",
            "step-down-seitlich", "step-up-seitlich", "hip-hitch", "wadenheben-stufe", "wadenheben-exzentrisch", "kh-step-up",
            "treppensteigen", "brustdehnung-tuer", "kh-seitheben-weggelehnt"}
for i in order:
    x = E[i]
    x["belastung_geprueft"] = False
    x["muskel_rolle"] = "dehnung" if x["typ"] in ("dehnen", "faszien", "mobilitaet") or (x["typ"] == "aufwaermen" and x["category"] == "mobilitaet") else "training"
    flat = {q for g in x["equipment"] for q in g}
    x["umgebung"]["moebel_last"] = bool(flat & {"stuhl", "tisch", "tuer"}) and i not in SITZ_NUR
    for k in ("belastung",):
        x[k].pop("intensitaet", None)

for f in glob.glob(P + "/parts/*.json"):
    os.remove(f)
by = {}
for i in order:
    by.setdefault(E[i]["category"], []).append(E[i])
for cat, lst in by.items():
    json.dump(lst, open(f"{P}/parts/{cat}.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("Übungen:", len(order), "Änderungen:", len(log))
