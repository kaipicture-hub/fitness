"""Regionen, Lexikon und globale Texte für conditions.json."""

REGIONEN = [
    {"id": "knie", "name": "Knie", "begriffe": ["knie", "kniegelenk", "kniescheibe", "patella", "meniskus", "kreuzband", "vkb", "hkb", "acl", "pcl", "innenband", "aussenband", "seitenband", "kniekehle", "knien", "kni"],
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
        "op": {"begriffe": ["op", "operiert", "operation", "plastik", "tep", "prothese", "endoprothese", "eingriff", "implantat", "kunstgelenk", "arthroskopie", "arthroskopisch", "gespiegelt", "gelenkspiegelung"],
               "ohne_region_fragen": "Was wurde operiert?", "ohne_region_optionen": ["knie-tep", "huefte-tep", "kreuzbandriss", "rotatorenmanschette", "teilbelastung-bein"]},
        "schmerz": {"begriffe": ["schmerz", "schmerzen", "weh", "ziept", "stechen", "probleme", "beschwerden", "zwickt", "brennt", "schmerzt", "macht probleme", "tut weh", "nervt", "ziehen", "tut wee", "wee", "weeh"]},
        "vorfall": {"begriffe": ["vorfall", "bandscheibenvorfall", "protrusion", "prolaps", "bandscheibenvorwoelbung", "nervenwurzel"]},
        "verletzung": {"begriffe": ["verstaucht", "verstauchung", "umgeknickt", "zerrung", "prellung", "gezerrt", "ueberdehnt", "verletzung", "verletzt", "umgeknickt", "supinationstrauma", "distorsion", "kapselriss", "verdreht", "verrenkt", "geprellt"],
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
                  "raender", "fehlender", "gesprochenen", "schluessel", "wehen", "zehn", "fussball",
                  "arthroskopie", "arthroskopien", "arthroskopisch", "leisten", "leistung", "leistungen", "leistungsfaehig", "leistungsfaehigkeit",
                  "leistungssport", "leistungssportler", "leistungssportlerin", "zehe", "zehen"]},
    # Lange Sätze (WP16-F2): Wörter, die auch ohne Schmerzwort auf eine Beschwerde hinweisen ("Knie ist seit dem Sturz geschwollen").
    # Nur exakt und nur zusammen mit einer Region im selben Abschnitt; Ergebnis immer "niedrig" ("Meinst du …?").
    "beschwerde_hinweise": ["verspannt", "verspannung", "verspannungen", "steif", "steifheit", "geschwollen", "angeschwollen", "schwellung", "dick", "dicke",
                            "dickes", "kaputt", "kaputte", "kaputtes", "blockiert", "blockade", "knackt", "knirscht", "klemmt", "eingeklemmt", "sticht",
                            "stechend", "zieht", "ziehend", "pocht", "pochend", "brennend", "kribbelt", "taub", "wehtut", "wehtun", "wehgetan", "aerger",
                            "angeschlagen", "empfindlich", "unfall", "sturz", "gestuerzt", "hingefallen", "humpeln", "humple", "hinke", "hinken",
                            "eingefroren", "versteift", "bluterguss", "springt"],
    # Redewendungen ohne Beschwerde: werden vor der Erkennung aus dem Text entfernt (ganze Wortfolge, normalisiert).
    "redewendungen": ["herz und seele", "hand aufs herz", "fuss fassen", "fuss gefasst", "zu fuss", "auf eigenen beinen", "auf den beinen",
                      "ein bein stellen", "kalte fuesse", "kalte haende", "am herzen liegt", "am herzen liegen", "liegt mir am herzen", "ans herz legen", "von herzen",
                      "hand in hand", "unter die arme greifen", "kopf hoch", "schulter an schulter", "die kalte schulter", "den ruecken frei",
                      "den ruecken staerken", "rueckendeckung", "hals und beinbruch", "mit links",
                      "beckenboden staerken", "beckenboden kraeftigen", "knie staerken", "knie kraeftigen", "ruecken kraeftigen", "rumpf staerken",
                      "huefte staerken", "hueften staerken", "schulter staerken", "schultern staerken", "nacken staerken", "fuesse staerken",
                      "sprunggelenk staerken", "sprunggelenke staerken", "beine staerken"],
    # Bezug des Treffers (Opus-Prüfung 02.01.2027, lange Sätze): Regex auf dem normalisierten Abschnitt VOR dem Treffer (fremd, frueher)
    # bzw. danach inkl. der nächsten Abschnitte, höchstens 8 Wörter (ausgeheilt; verneint zählt nicht: "nie ganz weg"). Der Treffer bleibt
    # (Rückfrage statt Raten), wird aber "niedrig" mit `bezug`.
    "bezug": {
        "fremd": [r"\b(mein|meine|meiner|meinem|meinen|unser|unsere|unserer|unserem|unseren) (mutter|vater|mama|papa|mami|papi|oma|opa|omi|"
                  r"grossmutter|grossvater|bruder|schwester|frau|mann|ehefrau|ehemann|partner|partnerin|freund|freundin|sohn|tochter|kind|kinder|"
                  r"eltern|tante|onkel|cousin|cousine|kollege|kollegin|nachbar|nachbarin|schwiegermutter|schwiegervater|schwager|schwaegerin|kumpel|"
                  r"chef|chefin|hund|katze) (hat|hatte|hatten|haben|ist|war|sind|waren|leidet|litt|bekam|bekommt|bekommen|wurde|wird|erwartet|muss|musste)\b",
                  r"\bbei (meiner|meinem|meinen|unserer|unserem) (mutter|vater|mama|papa|oma|opa|grossmutter|grossvater|bruder|schwester|frau|mann|"
                  r"ehefrau|ehemann|partner|partnerin|freund|freundin|sohn|tochter|kind|eltern|tante|onkel|kollege|kollegin|hund|katze) (wurde|wurden|ist|war|hat|hatte)\b",
                  r"\b(familie|familiaer|erblich|vererbt|veranlagung|vorbelastet)\b"],
        "frueher": [r"\b(frueher|damals|als kind|als jugendliche\w*|als teenager|in meiner jugend|in der jugend|ehemals|vor ewigen zeiten)\b"
                    r"(?!.*\b(jetzt|heute|inzwischen|mittlerweile|aktuell|derzeit|momentan|gerade|wieder|seitdem|seit|noch)\b)"],
        "ausgeheilt": [r"\b(ist|sind|war|waren|wieder|laengst|jahren|komplett|ganz|inzwischen|mittlerweile) weg\b",
                       r"\b(vorbei|ausgeheilt|verheilt|abgeheilt|auskuriert|beschwerdefrei|schmerzfrei)\b",
                       r"\bkeine (beschwerden|schmerzen|probleme) mehr\b",
                       r"\bwieder (gut|in ordnung|ok|okay|fit|stabil|gesund|heil|belastbar|top|super|prima|normal)\b"],
    },
    # Warnzeichen (Opus-Prüfung 02.01.2027): Regex auf dem ganzen normalisierten Text (Abschnitte mit " | " verbunden: [^|] bleibt im
    # Abschnitt, . darf Abschnitte überspannen), unabhängig von Treffern. Die App zeigt
    # den Text als Stopp-Hinweis über den Treffern (auch wenn nichts erkannt wurde). notruf: Text nennt 112 bzw. Notaufnahme.
    "warnzeichen": [
        {"id": "brustschmerz", "notruf": True,
         "text": "Schmerz, Druck oder Enge in der Brust: bitte vor dem nächsten Training ärztlich abklären. Bei starken oder anhaltenden Beschwerden, auch in Ruhe: sofort Notruf 112.",
         "muster": [r"\bbrust(schmerz|enge|druck|stechen|beklemmung|stich)\w*",
                    r"\b(schmerz\w*|druck\w*|enge\w*|stechen\w*|stiche?|ziehen|brennen|beklemm\w*|engegefuehl\w*|weh) (in|auf|an|hinter|um|im|am) (der |die |dem |meiner |meine |meinem )?(brust|brustkorb|brustbereich|brustraum|brustbein|herzgegend)\b",
                    r"\bbrust (tut|schmerzt|sticht|drueckt|brennt|zieht|ist eng)\b",
                    r"\b(zieht|ziehen|drueckt|druecken|sticht|stechen|brennt|schmerzt|schmerzen|engt)\b[^|]{0,20}\b(brust|brustkorb|brustbein)\b",
                    r"\bengegefuehl\w*",
                    r"\bherz(schmerz|stechen|stiche)\w*|\b(schmerz\w*|stechen|stiche?|druck) (im|am|ums) herz\w*|\bherz (tut|schmerzt|sticht|drueckt)\b"]},
        {"id": "atemnot-ruhe", "notruf": True,
         "text": "Atemnot in Ruhe oder plötzliche Atemnot: bitte sofort ärztlich abklären, bei starker Atemnot Notruf 112.",
         "muster": [r"\b(atemnot|luftnot|keine luft|kaum luft)\b.{0,40}\b(in ruhe|ploetzlich|im liegen|beim liegen|nachts)\b",
                    r"\b(in ruhe|ploetzlich\w*)\b.{0,30}\b(atemnot|luftnot|keine luft|kaum luft)\b"]},
        {"id": "ohnmacht", "notruf": False,
         "text": "Ohnmacht oder Zusammenbruch, besonders beim oder nach dem Sport: bitte erst ärztlich abklären, bevor du wieder trainierst.",
         "muster": [r"\b(ohnmacht\w*|ohnmaechtig\w*|bewusstlos\w*|synkope\w*|kollaps\w*|kollabiert|zusammengebrochen|zusammengeklappt)\b"]},
        {"id": "cauda", "notruf": True,
         "text": "Taubheit oder Schwäche zusammen mit Problemen bei Blase oder Darm oder Taubheit im Intimbereich: sofort in die Notaufnahme.",
         "muster": [r"\breithose\w*",
                    r"\b(taub\w*|gefuehllos\w*|laehm\w*|gelaehmt\w*|schwach|schwaeche|kraftlos\w*)\b.{0,80}\b(blase\w*|wasserlassen|urin\w*|stuhlgang|stuhl|inkontinen\w*|intimbereich|genitalbereich|genital\w*|after|wasser [^|]{0,25}halten)\b",
                    r"\b(blase\w*|wasserlassen|urin\w*|stuhlgang|stuhl|inkontinen\w*|wasser [^|]{0,25}halten)\b.{0,80}\b(taub\w*|gefuehllos\w*|laehm\w*|gelaehmt\w*)\b"]},
        {"id": "nerv", "notruf": False,
         "text": "Taubheit, Lähmung oder Kraftverlust (z. B. der Fuß hebt nicht mehr richtig): bitte zeitnah ärztlich abklären, besonders wenn es neu ist oder zunimmt.",
         "muster": [r"\b(taub|taubheit\w*|taubheitsgefuehl\w*|gefuehllos\w*|laehmung\w*|gelaehmt\w*|laehmungs\w*|fussheber\w*|fallfuss|kraftverlust|kraftlos\w*)\b"]},
        {"id": "schlaganfall", "notruf": True,
         "text": "Nach einem Schlaganfall bitte das Training ärztlich abstimmen. Neue Lähmung einer Körperseite, hängender Mundwinkel oder Sprachstörung: sofort Notruf 112.",
         "muster": [r"\b(schlaganfall\w*|hirninfarkt\w*|apoplex\w*|tia|hirnblutung\w*|halbseitenlaehmung|sprachstoerung\w*|mundwinkel haengt)\b"]},
        {"id": "thrombose-verdacht", "notruf": True,
         "text": "Dicke, warme oder gerötete Wade bzw. Bein: bitte sofort ärztlich abklären (Thrombose möglich) und bis dahin nicht trainieren. Bei Atemnot oder Brustschmerz: Notruf 112.",
         "muster": [r"\b(wade|waden|unterschenkel|bein|beine)\b(?=.{0,60}\b(dick|geschwollen|angeschwollen|schwellung)\b)(?=.{0,60}\b(warm|heiss|rot|geroetet|ueberwaermt|gespannt)\b)"]},
        {"id": "kopfschmerz-ploetzlich", "notruf": True,
         "text": "Plötzliche, sehr starke Kopfschmerzen (z. B. beim Pressen, mit Übelkeit oder steifem Nacken): sofort Notruf 112.",
         "muster": [r"\b(ploetzlich\w*|staerkste\w*|vernichtend\w*|explosionsartig\w*|heftigste\w*|schlagartig\w*)\b[^|]{0,30}\bkopf(schmerz\w*|weh)\b",
                    r"\bkopf(schmerz\w*|weh)\b[^|]{0,30}\b(ploetzlich\w*|vernichtend\w*|explosionsartig\w*|schlagartig\w*|nackensteif\w*)\b"]},
        {"id": "kopfschmerz-belastung", "notruf": False,
         "text": "Kopfschmerzen, die beim oder nach dem Training neu auftreten: bitte ärztlich abklären lassen (z. B. Blutdruck).",
         "muster": [r"\bkopf(schmerz\w*|weh)\b[^|]{0,40}\b(training|trainieren|sport|belastung|anstrengung|heben|pressen)\b",
                    r"\b(training|trainieren|sport|belastung|anstrengung|heben|pressen)\b[^|]{0,40}\bkopf(schmerz\w*|weh)\b"]},
        {"id": "puls-ruhe", "notruf": False,
         "text": "Sehr schneller Puls oder Herzrasen in Ruhe: bitte vor dem Training ärztlich abklären. Mit Brustschmerz, Atemnot oder Ohnmachtsgefühl: Notruf 112.",
         "muster": [r"\b(ruhepuls|puls)\b[^|]{0,30}\b(1[1-9]\d|[2-9]\d\d)\b(?=[^|]{0,30}\bin ruhe\b)|\bruhepuls\b[^|]{0,20}\b(1[1-9]\d|[2-9]\d\d)\b",
                    r"\bpuls\b[^|]{0,20}\bin ruhe\b[^|]{0,30}\b(1[1-9]\d|[2-9]\d\d)\b|\bin ruhe\b[^|]{0,30}\bpuls\b[^|]{0,20}\b(1[1-9]\d|[2-9]\d\d)\b",
                    r"\b(herzrasen|herzjagen|herzstolpern)\b[^|]{0,30}\bin ruhe\b|\bin ruhe\b[^|]{0,30}\b(herzrasen|herzjagen|herzstolpern)\b"]},
        {"id": "fieber", "notruf": False,
         "text": "Mit Fieber, Gliederschmerzen oder akutem Infekt bitte nicht trainieren – das belastet das Herz. Herzrasen oder Atemnot nach einem Infekt: ärztlich abklären.",
         "muster": [r"\b(fieber\w*|fiebrig|grippe|grippal\w*|infekt|infektion|erkaeltet|erkaeltung|gliederschmerz\w*|lungenentzuendung|bronchitis|mandelentzuendung|magen darm)\b"]},
        {"id": "op-frisch", "notruf": False,
         "text": "Frische OP (unter etwa 6 Wochen): Belastung bitte mit deinem Arzt oder deiner Physio abstimmen. Bei Fieber, Rötung oder zunehmenden Schmerzen an der Narbe: ärztlich abklären.",
         "muster": [r"(?<!\bauf die )(?<!\bauf eine )(?<!\bvor der )(?<!\bvor einer )\b(op|operiert|operation|eingriff|arthroskopie\w*|gespiegelt|entfernt|genaeht|eingesetzt|kaiserschnitt)\b[^|]{0,50}"
                    r"\b((vor|seit) (\d+|ein\w*|zwei|drei|vier|fuenf|sechs|sieben|acht|neun|zehn|elf|zwoelf|vierzehn) (tag|tagen)|(vor|seit) ([1-6]|ein\w*|zwei|drei|vier|fuenf|sechs) wochen?|gestern|vorgestern|letzte woche|letzten woche|diese woche|kuerzlich|vor kurzem|frisch)\b",
                    r"\b((vor|seit) (\d+|ein\w*|zwei|drei|vier|fuenf|sechs|sieben|acht|neun|zehn|elf|zwoelf|vierzehn) (tag|tagen)|(vor|seit) ([1-6]|ein\w*|zwei|drei|vier|fuenf|sechs) wochen?|gestern|vorgestern|letzte woche|letzten woche|diese woche|kuerzlich|vor kurzem|frisch)\b[^|]{0,50}"
                    r"(?<!\bnicht )(?<!\bnie )(?<!\bkein )(?<!\bkeine )(?<!\bohne )(?<!\bauf die )(?<!\bauf eine )(?<!\bvor der )(?<!\bvor einer )\b(op|operiert|operation|eingriff|arthroskopie\w*|gespiegelt|entfernt|genaeht|eingesetzt|kaiserschnitt)\b"]},
        {"id": "schwangerschaft-warnung", "notruf": False,
         "text": "Blutung, Wehen, Fruchtwasser oder starke Bauchschmerzen in der Schwangerschaft: Training sofort beenden und ärztlich abklären.",
         "muster": [r"\b(schwanger\w*|ssw|schwangerschaft\w*|schwangerschaftswoche)\b.{0,80}\b(blutung\w*|blutet|blute|wehen|fruchtwasser|vorzeitig\w*|bauchschmerz\w*|unterleibsschmerz\w*|schmerz\w* im (bauch|unterleib))\b",
                    r"\b(blutung\w*|blutet|blute|wehen|fruchtwasser|bauchschmerz\w*|unterleibsschmerz\w*)\b.{0,80}\b(schwanger\w*|ssw|schwangerschaft\w*)\b"]},
        {"id": "krebs", "notruf": False,
         "text": "Krebs oder laufende Therapie (Chemo, Bestrahlung): Bewegung hilft meist, aber bitte mit deinem Behandlungsteam abstimmen (Blutwerte, Knochen, Port, Infektrisiko).",
         "muster": [r"\b\w*krebs\b|\bkrebs(erkrankung|diagnose|therapie|behandlung)\w*|\b(chemo\w*|bestrahl\w*|strahlentherapie|metastase\w*|tumor\w*|onkolog\w*|lymphom\w*|leukaemie|karzinom\w*)\b"]},
        {"id": "gehirnerschuetterung", "notruf": False,
         "text": "Nach einer Gehirnerschütterung erst trainieren, wenn du in Ruhe beschwerdefrei bist – dann stufenweise und ärztlich abgestimmt.",
         "muster": [r"\b(gehirnerschuetterung\w*|schaedel ?hirn ?trauma|sht|commotio\w*|kopfverletzung\w*)\b"]},
        {"id": "aneurysma", "notruf": False,
         "text": "Aneurysma oder Erkrankung der Hauptschlagader: kein schweres Heben und kein Pressen, Training bitte ärztlich abstimmen.",
         "muster": [r"\b\w*(aneurysma\w*|aneurysmen|dissektion)\b|\b(marfan\w*|aortenstenose)\b"]},
        {"id": "niere", "notruf": False,
         "text": "Nierenerkrankung oder Dialyse: Training und Fasten bitte ärztlich abstimmen (Blutdruck, Trinkmenge, Shunt-Arm schonen).",
         "muster": [r"\b(dialyse\w*|niereninsuffizienz|nierenschwaeche|nierenversagen|nierentransplant\w*|shunt)\b"]},
    ],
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
