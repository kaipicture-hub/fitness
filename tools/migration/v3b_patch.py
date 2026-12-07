"""Einmaliger v3b-Patch (Fortsetzung nach Abbruch): weitere Anpassungen (Knie-Anteil <= 40 %), Heim-Übungen unterer Rücken,
Alias 'Incline Press', Equipment-ersetzt, Hotel-Hinweis. Nicht erneut ausführen."""
import json, glob, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
P = os.path.join(ROOT, "data")
files = {}
for f in sorted(glob.glob(P + "/parts/*.json")):
    files[os.path.basename(f)[:-5]] = json.load(open(f, encoding="utf-8"))
E = {x["id"]: x for l in files.values() for x in l}

def anp(i, aid, text, aendert):
    assert len(text) <= 120 and i in E
    E[i]["anpassungen"] = [a for a in E[i]["anpassungen"] if a["id"] != aid] + [{"id": aid, "text": text, "aendert": aendert}]

anp("hyperextension", "bis-gerade", "Nur bis zur geraden Körperlinie heben, nicht ins Hohlkreuz.", {"wirbelsaeule-streckung": 1})
anp("superman", "klein", "Arme und Beine nur wenige Zentimeter anheben.", {"wirbelsaeule-streckung": 1})
anp("burpee", "schritte", "Mit Schritten statt Sprüngen, ohne Liegestütz, Hände erhöht.", {"stoss": 1, "handgelenk-streckung": 1})
anp("kh-trizeps-ueberkopf", "leicht", "Leichteres Gewicht, Ellbogen nur bis 90° beugen.", {"ellbogen": 1})
anp("kh-curl", "leicht", "Leichteres Gewicht, unten den Ellbogen nicht ganz strecken.", {"ellbogen": 1})
anp("russian-twist", "klein", "Füße am Boden, nur kleiner Drehwinkel.", {"wirbelsaeule-rotation": 1})
anp("hollow-hold", "tuck", "Knie angezogen halten (Tuck).", {"bauchdruck": 2})
anp("pike-liegestuetz", "kopf", "Hüfte nur leicht anheben, Kopf bleibt auf Rumpfhöhe.", {"kopf-tief": 1})
anp("good-morning", "leicht", "Leichter, nur bis Hüfthöhe beugen, gleichmäßig atmen.", {"wirbelsaeule-beugung": 1, "pressatmung": 0})
anp("box-jumps", "schritt", "Auf eine niedrige Box steigen und hinuntersteigen statt springen.", {"stoss": 2})
anp("sprungkniebeuge", "ohne-absprung", "Ohne Absprung zügig aufrichten und auf die Zehen kommen.", {"stoss": 1})
anp("liegestuetz-diamant", "breit", "Hände auf Schulterbreite statt eng zusammen.", {"ellbogen": 1})
anp("v-up", "tuck", "Knie gebeugt als Tuck-up ausführen.", {"bauchdruck": 2})
anp("beinheben-haengend", "knie", "Knie gebeugt anziehen statt gestreckte Beine heben.", {"bauchdruck": 1})
anp("rack-pull", "knie-hoehe", "Stange auf Kniehöhe ablegen statt auf Schienbeinhöhe.", {"hueft-beugung-tief": 1, "wirbelsaeule-beugung": 1})
anp("chin-up", "neutral", "Neutraler Griff (Handflächen zueinander) statt Untergriff.", {"ellbogen": 1})
anp("fahrrad-crunch", "langsam", "Langsam, Nacken locker, Hände nur leicht am Kopf.", {"nacken": 1})
anp("kh-reverse-fly", "abstuetzen", "Stirn oder freie Hand an einer Bank abstützen.", {"wirbelsaeule-beugung": 1})

# Alias Suche
for i in ["kh-schraegbankdruecken", "lh-schraegbankdruecken", "mp-schraegbankdruecken"]:
    if "Incline Press" not in E[i]["aliases"]: E[i]["aliases"].append("Incline Press")

def neu(after, **kw):
    x = {"variant_of": None, "progression": {"vorher": [], "nachher": []}, "equipment_optional": [], "widerstand_stufe": False, "unilateral": False,
         "griff": None, "griffbreite": None, "aufsatz": None, "koerpergewicht_anteil": None, "gewicht_eingabe": None, "stangengewicht_kg": None,
         "gewicht_schritt_kg": None, "belastung": {}, "anpassungen": [], "wger_id": None, "belastung_geprueft": False, "muskel_rolle": "training"}
    x.update(kw)
    x["umgebung"] = {"platz": "klein", "leise": True, "draussen": False, "befestigung": False, "moebel_last": False}
    cat = x["category"]
    lst = files[cat]
    idx = next(k for k, y in enumerate(lst) if y["id"] == after) + 1 if after else len(lst)
    lst.insert(idx, x); E[x["id"]] = x

KG = [["koerpergewicht"]]
neu("superman", id="rueckenheben-bauchlage", name="Rückenheben (Bauchlage, Hände am Kopf)", kurzname="Rückenheben (Bauchlage)", name_en="Prone Back Extension (Hands Behind Head)",
    aliases=["Rückenheber Boden", "Rückenstrecken Bauchlage", "Back Extension Floor"], category="ruecken", typ="kraft", prioritaet=2, familie="superman",
    schwierigkeit=2, equipment=KG, equipment_optional=["matte"], tracking="wdh", mechanik="isolation", muster="rumpf-stabil",
    bewegung=["rumpf-streckung"], muscles_hint={"primary": ["unterer-ruecken"], "secondary": ["gesaess", "oberer-ruecken"]}, met=3.0, sek_pro_wdh=3)
neu("rueckenheben-bauchlage", id="superman-halten", name="Superman (Halten)", kurzname="Superman (Halten)", name_en="Superman Hold",
    aliases=["Superman statisch", "Rückenstrecker halten", "Prone Hold"], category="ruecken", typ="kraft", prioritaet=3, familie="superman",
    schwierigkeit=2, equipment=KG, equipment_optional=["matte"], tracking="zeit", mechanik="isolation", muster="rumpf-stabil",
    bewegung=["rumpf-anti-beugung", "hueft-streckung"], muscles_hint={"primary": ["unterer-ruecken"], "secondary": ["gesaess", "oberer-ruecken"]}, met=2.5)
neu("kh-good-morning", id="kb-good-morning", name="Good Morning (Kettlebell)", kurzname="Good Morning (KB)", name_en="Kettlebell Good Morning",
    aliases=["KB Good Morning", "Good Morning Kettlebell", "Kettlebell-Good-Morning"], category="ruecken", typ="kraft", prioritaet=3, familie="good-morning",
    schwierigkeit=3, equipment=[["kettlebell"]], tracking="gewicht_wdh", mechanik="verbund", muster="hueftbeuge", bewegung=["hueft-streckung"],
    muscles_hint={"primary": ["unterer-ruecken", "beinbeuger"], "secondary": ["gesaess"]}, met=3.5, sek_pro_wdh=4, gewicht_eingabe="gesamt", gewicht_schritt_kg=4.0)
neu("superman-schwimmer", id="superman-diagonal", name="Rückenheben diagonal (Vierfüßler)", kurzname="Rückenheben diagonal", name_en="Quadruped Opposite Arm-Leg Back Extension",
    aliases=["Diagonales Rückenheben", "Vierfüßler Rückenstrecker", "Quadruped Extension"], category="ruecken", typ="kraft", prioritaet=3, familie="superman",
    schwierigkeit=2, equipment=KG, equipment_optional=["matte"], tracking="wdh", mechanik="isolation", muster="rumpf-stabil",
    bewegung=["rumpf-anti-rotation", "hueft-streckung"], muscles_hint={"primary": ["unterer-ruecken"], "secondary": ["gesaess", "schulter-hinten", "bauch-gerade"]}, met=2.8, sek_pro_wdh=4, unilateral=True)

for cat, lst in files.items():
    json.dump(lst, open(f"{P}/parts/{cat}.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)

# Equipment: mehr ersetzt (nur Paare, die immer gelten)
eq = json.load(open(P + "/equipment.json", encoding="utf-8"))
EQ = {e["id"]: e for e in eq}
for a, b in [("ringe", "trx"), ("rack", "tueranker"), ("brustpresse-iso-maschine", "brustpresse-maschine"),
             ("ruder-iso-maschine", "ruder-maschine-sitzend"), ("latzug-iso-maschine", "latzug-maschine"), ("liegeergometer", "ergometer")]:
    if b not in EQ[a]["ersetzt"]: EQ[a]["ersetzt"].append(b)
json.dump(eq, open(P + "/equipment.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)

# Hotel-Hinweis
V = json.load(open(P + "/vokabular.json", encoding="utf-8"))
V["umgebung_hinweise"] = {"moebel_last": "Belastet Möbel oder Tür: nur an stabilen, fest stehenden Möbeln bzw. Türen ausführen (im Hotel vorher prüfen, ob sie dein Gewicht tragen)."}
json.dump(V, open(P + "/vokabular.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("ok")
