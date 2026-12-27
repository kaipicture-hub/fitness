"""Regionen, Lexikon und globale Texte für conditions.json."""

REGIONEN = [
    {"id": "knie", "name": "Knie", "begriffe": ["knie", "kniegelenk", "kniescheibe", "patella", "meniskus", "kreuzband", "vkb", "hkb", "acl", "pcl", "innenband", "aussenband", "seitenband", "kniekehle", "knien"],
     "koerperkarte": ["quadrizeps", "beinbeuger"], "generisch_condition": "knie-sonstiges"},
    {"id": "huefte", "name": "Hüfte", "begriffe": ["huefte", "hueftgelenk", "hueften", "leiste", "hueft", "oberschenkelhals", "femoroacetabulaer"],
     "koerperkarte": ["hueftbeuger", "gesaess-seite"], "generisch_condition": "huefte-sonstiges"},
    {"id": "sprunggelenk", "name": "Sprunggelenk", "begriffe": ["sprunggelenk", "osg", "usg", "knoechel", "aussenknoechel", "innenknoechel", "fussgelenk", "malleolus", "malleolar", "weber", "pilon", "syndesmose", "talus", "sprungbein", "baender"],
     "koerperkarte": ["schienbein", "waden"], "generisch_condition": "fuss-sonstiges"},
    {"id": "fuss", "name": "Fuß", "begriffe": ["fuss", "fuesse", "ferse", "mittelfuss", "vorfuss", "zehe", "zehen", "grosszehe", "achilles", "achillessehne", "plantar", "fusssohle", "fussohle", "fussballen"],
     "koerperkarte": ["fussmuskeln", "waden"], "generisch_condition": "fuss-sonstiges"},
    {"id": "wirbelsaeule", "name": "Rücken/Wirbelsäule", "begriffe": ["ruecken", "wirbelsaeule", "lws", "bws", "bandscheibe", "kreuz", "lendenwirbel", "ischias", "steissbein", "iliosakral", "isg", "wirbel", "wirbelgleiten", "lendenwirbelsaeule"],
     "koerperkarte": ["unterer-ruecken", "oberer-ruecken"], "generisch_condition": "rueckenschmerzen-unspezifisch"},
    {"id": "nacken", "name": "Nacken/HWS", "begriffe": ["nacken", "hws", "halswirbel", "halswirbelsaeule", "genick"],
     "koerperkarte": ["nacken-trapez"], "generisch_condition": "bandscheibenvorfall-hws"},
    {"id": "schulter", "name": "Schulter", "begriffe": ["schulter", "schultergelenk", "rotatorenmanschette", "supraspinatus", "ac gelenk", "acg", "schluesselbein", "schultereckgelenk", "schultereck"],
     "koerperkarte": ["schulter-vorne", "schulter-seite", "schulter-hinten"], "generisch_condition": "schulter-sonstiges"},
    {"id": "ellbogen", "name": "Ellbogen", "begriffe": ["ellbogen", "ellenbogen", "tennisarm", "golferarm", "epikondylitis", "epicondylitis", "mausarm"],
     "koerperkarte": ["unterarme"], "generisch_condition": "tennis-golferarm"},
    {"id": "handgelenk", "name": "Handgelenk", "begriffe": ["handgelenk", "handwurzel", "kahnbein", "speiche", "handwurzelknochen"],
     "koerperkarte": ["unterarme"], "generisch_condition": "handgelenk"},
    {"id": "hand", "name": "Hand/Finger", "begriffe": ["hand", "haende", "finger", "daumen", "handflaeche", "handinnenflaeche"],
     "koerperkarte": ["unterarme"], "generisch_condition": "handgelenk"},
    {"id": "herz-kreislauf", "name": "Herz/Kreislauf", "begriffe": ["blutdruck", "herz", "kreislauf", "puls", "herzinfarkt", "stent", "bypass", "herzkranzgefaesse"]},
    {"id": "rumpf", "name": "Bauch/Rumpf", "begriffe": ["bauch", "bauchwand", "nabel", "rektus", "bauchmuskeln", "kaiserschnitt"], "koerperkarte": ["bauch-gerade", "bauch-seitlich"]},
    {"id": "beckenboden", "name": "Beckenboden", "begriffe": ["beckenboden", "inkontinenz", "blasenschwaeche", "senkung", "gebaermuttersenkung", "harnverlust"], "koerperkarte": ["beckenboden"]},
    {"id": "atemwege", "name": "Atemwege/Lunge", "begriffe": ["lunge", "atemnot", "atemwege", "bronchien", "copd", "atmung"]},
    {"id": "gleichgewicht", "name": "Gleichgewicht/Schwindel", "begriffe": ["schwindel", "gleichgewicht", "drehschwindel", "benommen", "schwankschwindel", "gangunsicherheit", "sturzangst", "sturzgefahr"]},
    {"id": "bein", "name": "Bein (allgemein)", "begriffe": ["bein", "beine", "unterschenkel", "oberschenkel", "schienbein", "wade", "waden", "wadenbein"], "koerperkarte": ["quadrizeps", "beinbeuger", "waden"]},
    {"id": "allgemein", "name": "Allgemein", "begriffe": []},
]

LEXIKON = {
    "arten": {
        "bruch": {"begriffe": ["bruch", "fraktur", "gebrochen", "truemmerbruch", "truemmerfraktur", "angebrochen", "splitterbruch", "haarriss", "ermuedungsbruch", "stressfraktur", "gebrochener", "gebrochene", "gebrochenes", "gebrochenem", "gebrochenen", "knochenbruch"],
                  "ohne_region_fragen": "Was war gebrochen?", "ohne_region_optionen": ["sprunggelenk-fraktur", "handgelenk", "osteoporose"]},
        "riss": {"begriffe": ["riss", "ruptur", "gerissen", "abriss", "risse", "anriss", "angerissen", "durchgerissen"],
                 "ohne_region_fragen": "Was ist gerissen?", "ohne_region_optionen": ["kreuzbandriss", "meniskus", "rotatorenmanschette", "achillessehne", "sprunggelenk-bandverletzung"]},
        "arthrose": {"begriffe": ["arthrose", "arthrotisch", "verschleiss", "verschlissen", "abnutzung", "abgenutzt", "knorpelschaden", "knorpelabnutzung", "gonarthrose", "coxarthrose", "arthrosen"],
                     "ohne_region_fragen": "Wo hast du Arthrose?", "ohne_region_optionen": ["knie-arthrose", "huefte-arthrose"]},
        "op": {"begriffe": ["op", "operiert", "operation", "plastik", "tep", "prothese", "endoprothese", "eingriff", "implantat", "kunstgelenk"],
               "ohne_region_fragen": "Was wurde operiert?", "ohne_region_optionen": ["knie-tep", "huefte-tep", "kreuzbandriss", "rotatorenmanschette", "teilbelastung-bein"]},
        "schmerz": {"begriffe": ["schmerz", "schmerzen", "weh", "ziept", "stechen", "probleme", "beschwerden", "zwickt", "brennt", "schmerzt", "macht probleme", "tut weh", "nervt", "ziehen"]},
        "vorfall": {"begriffe": ["vorfall", "bandscheibenvorfall", "protrusion", "prolaps", "bandscheibenvorwoelbung", "nervenwurzel"]},
        "verletzung": {"begriffe": ["verstaucht", "verstauchung", "umgeknickt", "zerrung", "prellung", "gezerrt", "ueberdehnt", "verletzung", "verletzt", "umgeknickt", "supinationstrauma", "distorsion", "kapselriss"],
                       "ohne_region_fragen": "Was hast du dir verletzt?", "ohne_region_optionen": ["sprunggelenk-bandverletzung", "knie-sonstiges"]},
        "luxation": {"begriffe": ["luxation", "ausgekugelt", "ausgerenkt", "luxiert", "subluxation", "rausgesprungen", "herausgesprungen", "springt raus", "kugelt aus", "instabil", "instabilitaet", "wackelt", "knickt weg", "wegknicken"],
                     "ohne_region_fragen": "Wo ist es ausgekugelt oder instabil?", "ohne_region_optionen": ["schulter-instabilitaet", "sprunggelenk-bandverletzung"]},
        "entzuendung": {"begriffe": ["entzuendung", "entzuendet", "tendinitis", "tendinopathie", "sehnenreizung", "reizung", "gereizt", "sehnenentzuendung", "tendinose", "bursitis", "schleimbeutel"]},
    },
    "negationen": ["kein", "keine", "keinen", "keinem", "keiner", "keines", "nicht", "ohne", "nie", "nix", "nichts", "weder"],
    "negationen_nach": ["nein", "ausgeschlossen", "negativ", "gesund", "ok", "okay", "normal", "unauffaellig", "fit", "frei", "beschwerdefrei", "kein problem"],
    "negation_fenster": 2,
    "seiten": {
        "links": ["links", "linke", "linken", "linker", "linkes", "linkem", "li", "linksseitig", "linksseitige", "linkseitig"],
        "rechts": ["rechts", "rechte", "rechten", "rechter", "rechtes", "rechtem", "re", "rechtsseitig", "rechtsseitige"],
        "beide": ["beidseitig", "beide", "beiden", "beidseits", "beidseitige", "doppelseitig"],
    },
    "trenner": [",", ";", ".", "\n", "/", "+", " und ", " sowie ", " plus ", " aber ", " dazu ", " ausserdem ", " zusaetzlich "],
    "fuzzy": {"min_laenge_1_fehler": 5, "min_laenge_2_fehler": 9, "kompositum_min_laenge": 4, "ausnahmen": ["kruecken", "senkung", "prolaps", "fibro", "zehen", "lunge"], "kompositum_ausnahmen": ["druecken", "zuruecken", "abdruecken", "ausdruecken", "herzkrankh", "weichteilrheuma", "praediabetes", "knacken", "schulterblick"],
              # Alltagswörter, die nie unscharf (Tippfehler) getroffen werden – exakt bleiben sie erkennbar (WP16-F2, Korpusabgleich).
              # Beispiele: bekommen ≠ benommen, steht ≠ Stent, über ≠ Weber, keine ≠ Beine, Liste ≠ Leiste, schweren ≠ Schmerzen.
              "alltagswoerter": [
                  "ueber", "eine", "keine", "meine", "deine", "seine", "reine", "beide", "auch", "tauch", "kabel", "label", "liste", "leise", "meiste",
                  "steht", "stehen", "stecken", "verstecken", "schalter", "waren", "laden", "leber", "weder", "pilot", "batch", "schweren", "schwingen",
                  "schwanken", "hacken", "sacken", "versucht", "vertauscht", "versetzt", "genutzt", "benutzt", "ungenutzt", "bekommen", "vorgenommen",
                  "uebernommen", "aufgenommen", "mitgenommen", "ausgenommen", "abgenommen", "angenommen", "hingenommen", "zugenommen", "unternommen",
                  "verschwindet", "verschwinden", "trennt", "getrennt", "getrennte", "ziehe", "beziehungen", "stabilitaet", "hochdruecken", "hyperextension",
                  "absenken", "absenden", "korrektur", "korrekturen", "bauchdruck", "untergewicht", "gangsicherheit", "schieben", "schienen", "luecken",
                  "unproblematisch", "gewissen", "schultern", "definiert", "definieren", "verringern", "geringere", "eingerichtet", "eingerechnet",
                  "reduzieren", "produzieren", "platzieren", "begleitet", "begleiten", "abgleiten", "ausweichen", "ausreichend", "behandelt", "behandeln",
                  "vorhanden", "vorhandene", "geaendert", "veraendert", "unveraendert", "aenderung", "aenderungen", "gelaender", "haenge", "bestehende",
                  "raender", "fehlender", "gesprochenen", "schluessel", "wehen", "zehn", "fussball"]},
    # Lange Sätze (WP16-F2): Wörter, die auch ohne Schmerzwort auf eine Beschwerde hinweisen ("Knie ist seit dem Sturz geschwollen").
    # Nur exakt und nur zusammen mit einer Region im selben Abschnitt; Ergebnis immer "niedrig" ("Meinst du …?").
    "beschwerde_hinweise": ["verspannt", "verspannung", "verspannungen", "steif", "steifheit", "geschwollen", "angeschwollen", "schwellung", "dick", "dicke",
                            "dickes", "kaputt", "kaputte", "kaputtes", "blockiert", "blockade", "knackt", "knirscht", "klemmt", "eingeklemmt", "sticht",
                            "stechend", "zieht", "ziehend", "pocht", "pochend", "brennend", "kribbelt", "taub", "wehtut", "wehtun", "wehgetan", "aerger",
                            "angeschlagen", "empfindlich", "unfall", "sturz", "gestuerzt", "hingefallen", "humpeln", "humple", "hinke", "hinken"],
    # Redewendungen ohne Beschwerde: werden vor der Erkennung aus dem Text entfernt (ganze Wortfolge, normalisiert).
    "redewendungen": ["herz und seele", "hand aufs herz", "fuss fassen", "fuss gefasst", "zu fuss", "auf eigenen beinen", "auf den beinen",
                      "ein bein stellen", "kalte fuesse", "kalte haende", "am herzen liegt", "am herzen liegen", "liegt mir am herzen", "ans herz legen", "von herzen",
                      "hand in hand", "unter die arme greifen", "kopf hoch", "schulter an schulter", "die kalte schulter", "den ruecken frei",
                      "den ruecken staerken", "rueckendeckung", "hals und beinbruch", "mit links"],
}

TEXTE = {
    "warnzeichen_einleitung": "Abbrechen und ärztlich abklären, wenn …",
    "warnzeichen_allgemein": [
        "plötzlich starke oder neue Schmerzen auftreten",
        "Brustschmerz, Engegefühl oder Atemnot auftritt",
        "Schwindel, Ohnmachtsgefühl oder Sehstörungen auftreten",
        "Taubheit, Kribbeln oder Lähmungsgefühl neu entsteht oder zunimmt",
        "ein Gelenk deutlich anschwillt, heiß oder gerötet ist (besonders mit Fieber)",
    ],
    "physio_hinweis": "Trainingshinweis, keine Diagnose. Bei Schmerzen oder Unsicherheit sprich bitte mit deiner Physiotherapie oder Ärztin – sie kennen deinen Befund.",
    "unklar_hinweis": "Bei „Weiß ich nicht“ wertet die App vorsichtig. Frag bei Gelegenheit nach (Arztbrief, Physio) und passe die Antwort an.",
    "ausblenden_hinweis": "Ausgeblendet heißt: für dich gerade nicht empfohlen. Die App zeigt stattdessen eine Alternative.",
}


# Seitenmodell (Schema v1.3): Gliedmaße je Region (nur dort wird seitenweise bewertet) und Rückfrage „Welche Seite?“
GLIED_REGION = {"knie": "bein", "huefte": "bein", "sprunggelenk": "bein", "fuss": "bein", "bein": "bein",
                "schulter": "arm", "ellbogen": "arm", "handgelenk": "arm", "hand": "arm"}

SEITENMODELL = {
    "werte": ["links", "rechts", "beide", "unklar"],
    "frage": "Welche Seite ist betroffen?",
    "hilfe": "Bei „Weiß ich nicht“ gilt zur Sicherheit beide Seiten. Du kannst die Seite später ändern.",
    "optionen": [{"id": "links", "text": "Links"}, {"id": "rechts", "text": "Rechts"}, {"id": "beide", "text": "Beide Seiten"},
                 {"id": "unklar", "text": "Weiß ich nicht", "unklar": True}],
    "regel_einseitig": "Einseitige Übungen (unilateral) bekommen bei einer einseitigen Beschwerde einen Status je Seite; die betroffene Seite wird normal bewertet, die gesunde Seite je nach Rolle der Gegenseite (data/seitenmodell.json: frei, traegt, steht; bei traegt zählen die Stützfaktoren der Gliedmaße – Gewicht auf dem Fuß, Knien, Seitenlage bzw. Stütz und Handgelenk – voll, alles andere höchstens „Vorsicht“). Beidseitige Übungen werden unverändert bewertet, die betroffene Seite trägt mit.",
    "regel_unklar": "Seite unklar oder beide: wie bisher beide Seiten bewertet (konservativ). Region ohne Gliedmaße (Rücken, Herz, Atmung …): keine Seitenwertung.",
    "texte": {
        "seite_ok": "{seite}: ok – die betroffene Seite ruht.",
        "seite_traegt": "{seite}: höchstens Vorsicht – die betroffene Seite trägt mit.",
        "seite_betroffen": "{seite}: betroffene Seite, Status wie bei beidseitiger Wertung."
    },
}
