#!/usr/bin/env python3
"""Freitext-Erkennung für data/conditions.json (Referenz-Engine: tools/conditions_engine.py).

Je Eingabe: Pflicht-Treffer (muss unter den erkannten Beschwerden sein), verbotene Treffer (dürfen nicht erkannt werden),
optional Seite, Vorbelegung und „Wo?“-Rückfrage. Dazu die `testfaelle` aus conditions.json (je Beschwerde 5–10 Fälle: erwartet = true/false).
Aufruf:  python3 tools/conditions_erkennung_test.py [-v]
Exit-Code 0 = alle Tests bestanden.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import conditions_engine as ce  # noqa: E402

# (Eingabe, {Pflicht-IDs}, {verbotene IDs}, Optionen)  Optionen: seite=, vor={frage: option}, wo="…"-Teilstring der Rückfrage, genau=True (nur diese Treffer)
T = []


def t(eingabe, pflicht=(), verboten=(), **kw):
    T.append((eingabe, set(pflicht), set(verboten), kw))


# --- Beispielnutzer und Hauptfälle -------------------------------------------------------------------------------
t("trümmerbruch sprunggelenk", ["sprunggelenk-fraktur"])
t("Trümmerbruch im Sprunggelenk", ["sprunggelenk-fraktur"], ["sprunggelenk-bandverletzung"])
t("trümerbruch sprungelenk rechts", ["sprunggelenk-fraktur"], seite="rechts")
t("Sprunggelenkstrümmerbruch 2019", ["sprunggelenk-fraktur"], vor={"zeit": "ueber-1j"})
t("hatte mal nen Bruch am Fußgelenk", ["sprunggelenk-fraktur"])
t("Knöchel gebrochen letztes Jahr", ["sprunggelenk-fraktur"], vor={"zeit": "ueber-1j"})
t("Weber B links", ["sprunggelenk-fraktur"], seite="links")
t("Sprunggelenk nach Trümmerbruch nicht voll beugbar", ["sprunggelenk-fraktur"], vor={"beugung": "etwas"})
t("kreuzband op 2019", ["kreuzbandriss"], vor={"operiert": "ja", "zeit": "ueber-9m"})
t("kreutzband gerissen links", ["kreuzbandriss"], seite="links")
t("vkb plastik", ["kreuzbandriss"], vor={"welches": "vorderes", "operiert": "ja"})
t("hinteres kreuzband gerissen", ["kreuzbandriss"], vor={"welches": "hinteres"})
t("Kreuzbandrisse", ["kreuzbandriss"])
t("hab rücken", ["rueckenschmerzen-unspezifisch"])
t("bandscheibe l5", ["bandscheibenvorfall-lws"])
t("bandscheibe l4/l5 vorfall", ["bandscheibenvorfall-lws"])
t("schulter tut beim hochheben weh", ["schulter-impingement"])
t("Schulter Impingement links", ["schulter-impingement"], ["huefte-impingement"], seite="links")
t("hoher Blutdruck", ["bluthochdruck"])
t("bluthochdruk", ["bluthochdruck"])
t("Hypertonie, nehme Bisoprolol", ["bluthochdruck"], vor={"betablocker": "ja"})
t("Kniearthrose Grad 3", ["knie-arthrose"], vor={"grad": "3"})
t("gonathrose", ["knie-arthrose"])
t("arthrose im knie links", ["knie-arthrose"], ["huefte-arthrose"], seite="links")
t("Hüftarthrose", ["huefte-arthrose"], ["knie-arthrose"])
t("coxarthrose rechts", ["huefte-arthrose"], seite="rechts")
t("Hüft-TEP rechts, hinten operiert", ["huefte-tep"], vor={"zugang": "hinten"})
t("künstliche Hüfte", ["huefte-tep"])
t("hüftprothese seit 2 Jahren", ["huefte-tep"])
t("Knie TEP", ["knie-tep"], ["huefte-tep"])
t("knieprothese links", ["knie-tep"])
t("meniskusriss", ["meniskus"])
t("meniscusriss links", ["meniskus"])
t("meniskus op", ["meniskus"])
t("Patellaspitzensyndrom", ["patellaspitzensyndrom"])
t("jumpers knee", ["patellaspitzensyndrom"])
t("springerknie rechts", ["patellaspitzensyndrom"])
t("kniescheibenschmerzen", ["patellofemoral-schmerz"])
t("läuferknie", ["patellofemoral-schmerz"])
t("Knie tut weh", ["knie-sonstiges"])
t("innenbandriss", ["knie-sonstiges"], ["kreuzbandriss"])
t("achillessehnenriss", ["achillessehne"])
t("achilessehne tut weh", ["achillessehne"])
t("plantarfasziitis", ["plantarfasziitis"], ["achillessehne"])
t("fersensporn links", ["plantarfasziitis"], seite="links")
t("Ferse tut weh morgens", ["plantarfasziitis"])
t("Bänderriss im Sprunggelenk", ["sprunggelenk-bandverletzung"], ["sprunggelenk-fraktur"])
t("knöchel umgeknickt", ["sprunggelenk-bandverletzung"])
t("ich knicke immer wieder um", ["sprunggelenk-bandverletzung"])
t("Syndesmose OP", ["sprunggelenk-bandverletzung"])
t("Teilbelastung 20 kg", ["teilbelastung-bein"])
t("laufe mit Krücken", ["teilbelastung-bein"])
t("darf das Bein nicht voll belasten", ["teilbelastung-bein"])
t("fuss tut weh", ["fuss-sonstiges"])
t("hallux valgus", ["fuss-sonstiges"])
t("spinalkanalstenose", ["spinalkanalstenose"])
t("lws stenose", ["spinalkanalstenose"])
t("spondylolisthese", ["spondylolisthese"])
t("wirbelgleiten l5", ["spondylolisthese"])
t("Osteoporose", ["osteoporose"])
t("osteopenie", ["osteoporose"])
t("nackenschmerzen", ["bandscheibenvorfall-hws"])
t("hws bandscheibenvorfall", ["bandscheibenvorfall-hws"], ["bandscheibenvorfall-lws"])
t("rotatorenmanschettenriss", ["rotatorenmanschette"])
t("rotatorenmanschette op links", ["rotatorenmanschette"], vor={"art": "op"}, seite="links")
t("sehne in der schulter gerissen", ["rotatorenmanschette"])
t("schulter ausgekugelt rechts", ["schulter-instabilitaet"], seite="rechts")
t("schulterluxation", ["schulter-instabilitaet"])
t("frozen shoulder", ["frozen-shoulder"])
t("schultersteife links", ["frozen-shoulder"], seite="links")
t("AC Gelenk Arthrose", ["ac-gelenk"])
t("schultereckgelenk", ["ac-gelenk"])
t("schulterschmerzen", ["schulter-sonstiges"])
t("Tennisarm", ["tennis-golferarm"])
t("golferarm rechts", ["tennis-golferarm"], seite="rechts")
t("ellenbogen schmerzen", ["tennis-golferarm"])
t("karpaltunnel", ["karpaltunnel"])
t("finger schlafen nachts ein", ["karpaltunnel"])
t("Handgelenk gebrochen", ["handgelenk"], ["sprunggelenk-fraktur"])
t("speichenbruch rechts", ["handgelenk"], ["sprunggelenk-fraktur"], seite="rechts")
t("ich bin schwanger", ["schwangerschaft"])
t("schwanger 20 ssw", ["schwangerschaft"], vor={"zeit": "t2"})
t("rektusdiastase", ["rektusdiastase"])
t("bauchmuskeln auseinander", ["rektusdiastase"])
t("inkontinenz", ["beckenboden-schwaeche"])
t("beim springen geht urin ab", ["beckenboden-schwaeche"])
t("übergewicht", ["uebergewicht"])
t("will gelenkschonend abnehmen", ["uebergewicht"])
t("schwindel", ["schwindel-gleichgewicht"])
t("lagerungsschwindel", ["schwindel-gleichgewicht"])
t("asthma", ["asthma"])
t("copd", ["asthma"])
t("KHK", ["khk"], ["bluthochdruck"])
t("herzinfarkt 2021", ["khk"], vor={"ereignis": "ueber-1j"})
t("stent im herz", ["khk"])
t("herzprobleme", ["herz-kreislauf-sonstiges"])
t("niedriger blutdruck", ["herz-kreislauf-sonstiges"], ["bluthochdruck"])
# --- Tippfehler ---------------------------------------------------------------------------------------------------
t("bandscheibenvorfal", ["bandscheibenvorfall-lws"])
t("rückenschmerzn", ["rueckenschmerzen-unspezifisch"])
t("kniearthrse", ["knie-arthrose"])
t("osteoporos", ["osteoporose"])
t("schultr luxazion", ["schulter-instabilitaet"])
t("spondylolise", ["spondylolisthese"])
t("karpaltunel op", ["karpaltunnel"])
t("rektusdiastaze", ["rektusdiastase"])
# --- mehrere Beschwerden in einem Satz --------------------------------------------------------------------------
t("Kniearthrose Grad 3, Kreuzbandrisse, Sprunggelenk nach Trümmerbruch nicht voll beugbar", ["knie-arthrose", "kreuzbandriss", "sprunggelenk-fraktur"],
  vor={"grad": "3"})
t("kreuzband und meniskus links", ["kreuzbandriss", "meniskus"])
t("Rücken und Schulter", ["rueckenschmerzen-unspezifisch", "schulter-sonstiges"])
t("bandscheibe und bluthochdruck", ["bandscheibenvorfall-lws", "bluthochdruck"])
t("hüft tep und kniearthrose", ["huefte-tep", "knie-arthrose"])
t("Kreuzband rechts, Arthrose links im Knie", ["kreuzbandriss"])
# --- Verneinung -----------------------------------------------------------------------------------------------------
t("kein Bluthochdruck", [], ["bluthochdruck", "herz-kreislauf-sonstiges"])
t("kein Kreuzbandriss", [], ["kreuzbandriss"])
t("keine Rückenschmerzen", [], ["rueckenschmerzen-unspezifisch"])
t("ohne Arthrose im Knie", [], ["knie-arthrose"])
t("nicht schwanger", [], ["schwangerschaft"])
t("kein Schwindel", [], ["schwindel-gleichgewicht"])
t("Blutdruck normal", [], ["bluthochdruck", "herz-kreislauf-sonstiges"])
t("Knöchel nicht gebrochen", [], ["sprunggelenk-fraktur"])
t("mein Knie ist gesund", [], ["knie-sonstiges"])
t("Rücken ist ok", [], ["rueckenschmerzen-unspezifisch"])
t("kein Bruch, nur verstaucht am Knöchel", ["sprunggelenk-bandverletzung"], ["sprunggelenk-fraktur"])
t("kein Asthma", [], ["asthma"])
t("keine Beschwerden", [], [])
# --- Nicht-medizinischer Text -------------------------------------------------------------------------------------
t("ich will Muskeln aufbauen", [], ["knie-sonstiges", "rueckenschmerzen-unspezifisch", "schulter-sonstiges"], genau=True)
t("Kniebeugen und Bankdrücken", [], ["knie-sonstiges", "schulter-sonstiges", "rueckenschmerzen-unspezifisch"], genau=True)
t("Hanteltraining zuhause", [], [], genau=True)
# --- Mehrdeutigkeit -----------------------------------------------------------------------------------------------
t("arthrose", [], [], wo="Wo hast du Arthrose")
t("gerissen", [], [], wo="Gerissen")
t("Hüft Impingement", ["huefte-impingement"], ["schulter-impingement"])
t("gebrochener fuß", ["sprunggelenk-fraktur"])
t("zehenbruch", ["sprunggelenk-fraktur"])
# --- Seiten (Schema v1.3): Seite je Treffer, Rückfrage bei unklarer Seite ------------------------------------------
t("Sprunggelenk rechts nach Trümmerbruch", ["sprunggelenk-fraktur"], seite="rechts", rf=False)
t("linkes Knie Meniskusriss", ["meniskus"], seite="links", rf=False)
t("Kreuzband rechts, Arthrose links im Knie", ["kreuzbandriss", "knie-arthrose"], seiten={"kreuzbandriss": "rechts", "knie-arthrose": "links"})
t("Kreuzbandriss rechts und Meniskus links", ["kreuzbandriss", "meniskus"], seiten={"kreuzbandriss": "rechts", "meniskus": "links"})
t("Kniearthrose beidseitig", ["knie-arthrose"], seite="beide", rf=False)
t("Arthrose in beiden Knien", ["knie-arthrose"], seite="beide", rf=False)
t("Meniskus rechts und links", ["meniskus"], seite="beide", rf=False)
t("Hüft-TEP rechts, hinten operiert", ["huefte-tep"], seite="rechts", rf=False)
t("Schulter links Impingement", ["schulter-impingement"], seite="links", rf=False)
t("rechtsseitiger Tennisarm", ["tennis-golferarm"], seite="rechts", rf=False)
t("Karpaltunnel li", ["karpaltunnel"], seite="links", rf=False)
t("Kreuzbandriss", ["kreuzbandriss"], seite="unklar", rf=True)
t("Trümmerbruch im Sprunggelenk", ["sprunggelenk-fraktur"], seite="unklar", rf=True)
t("Rotatorenmanschette op", ["rotatorenmanschette"], seite="unklar", rf=True)
t("hab was am Knie", ["knie-sonstiges"], seite="unklar", rf=True)
t("Bandscheibenvorfall l5 links", ["bandscheibenvorfall-lws"], rf=False)      # Rücken: keine Seitenwertung, keine Rückfrage
t("Bluthochdruck", ["bluthochdruck"], rf=False)
t("Achillessehnenriss rechts, Schulter links", ["achillessehne", "schulter-sonstiges"], seiten={"achillessehne": "rechts", "schulter-sonstiges": "links"})
t("Fersensporn links und Knie-TEP rechts", ["plantarfasziitis", "knie-tep"], seiten={"plantarfasziitis": "links", "knie-tep": "rechts"})
t("beidseits Hüftarthrose", ["huefte-arthrose"], seite="beide", rf=False)
t("rechter Knöchel gebrochen letztes Jahr", ["sprunggelenk-fraktur"], seite="rechts", rf=False, vor={"zeit": "ueber-1j"})
# --- Opus-Prüfung 04.12.2026: schwierige Freitexte (Umgangssprache, Mehrfachnennung, Verneinung, Zeitangaben, Seiten) ---
t("hab seit 3 wochen nen hexenschuss, kann mich kaum bücken", ["rueckenschmerzen-unspezifisch"], vor={"dauer": "unter-6w"})
t("Vor 4 Wochen Kreuzband-OP rechts (Semitendinosus), außerdem Meniskusnaht", ["kreuzbandriss", "meniskus"], vor={"operiert": "ja", "zeit": "unter-3m"},
  seiten={"kreuzbandriss": "rechts"})
t("Vor 4 Wochen Meniskusnaht", ["meniskus"], vor={"art": "naht", "zeit": "unter-6w"})
t("kein Bandscheibenvorfall, aber der Rücken zwickt öfter", ["rueckenschmerzen-unspezifisch"], ["bandscheibenvorfall-lws"])
t("Knie links kaputt, rechts alles gut", ["knie-sonstiges"], seite="links")
t("Schlüsselbeinbruch links vor 3 Wochen", ["ac-gelenk"], seite="links", vor={"ursache": "bruch", "zeit": "unter-3m"})
t("Ermüdungsbruch im Mittelfuß rechts", ["sprunggelenk-fraktur"], ["fuss-sonstiges"], seite="rechts")
t("Ermüdungsbruch Fuß", ["sprunggelenk-fraktur"], ["fuss-sonstiges"])
t("bin in der 24. SSW und hab Rektusdiastase", ["schwangerschaft", "rektusdiastase"], vor={"zeit": "t2"})
t("schwanger, 10. Woche, keine Komplikationen", ["schwangerschaft"], vor={"zeit": "t1"})
t("Schrittmacher seit 2 Wochen, Blutverdünner", ["herz-kreislauf-sonstiges"], vor={"geraet": "ja"})
t("Herzschrittmacher vor 3 Wochen", ["herz-kreislauf-sonstiges"], vor={"geraet": "ja"})
t("Bluthochdruck ist gut eingestellt, Asthma nur bei Kälte", ["bluthochdruck", "asthma"], vor={"eingestellt": "ja"})
t("Achillessehne vor 5 Wochen genäht, trage Vacoped", ["achillessehne"], vor={"art": "riss", "zeit": "unter-6w", "belastung": "teil"})
t("beidseits Knie-TEP und rechts Hüft-TEP von hinten", ["knie-tep", "huefte-tep"], seiten={"knie-tep": "beide", "huefte-tep": "rechts"})
t("Bandscheibe L4/L5 mit Taubheit im Fuß", ["bandscheibenvorfall-lws"], vor={"ausfaelle": "ja", "ausstrahlung": "unterschenkel"})
t("nach Herzinfarkt 2022 Stent, Belastungs-EKG ok", ["khk"], vor={"ereignis": "ueber-1j"})
t("Tennisarm rechts, Karpaltunnel links", ["tennis-golferarm", "karpaltunnel"], seiten={"tennis-golferarm": "rechts", "karpaltunnel": "links"})
t("Leistenbruch-OP vor 6 Wochen", ["rektusdiastase"], vor={"op": "ja", "breite": "gross"})
t("Supinationstrauma re, Außenband angerissen", ["sprunggelenk-bandverletzung"], ["knie-sonstiges"], seite="rechts")
t("Außenbandriss am Knie links", ["knie-sonstiges"], ["sprunggelenk-bandverletzung"], seite="links")
t("Wirbelkörperfraktur nach Sturz, Osteoporose", ["osteoporose"], vor={"stufe": "mit-bruch", "sturz": "ja"})
t("Handgelenk links im Gips nach Speichenbruch", ["handgelenk"], seite="links", vor={"art": "bruch"})
t("Knie nicht voll belastbar nach OP vor 3 Wochen", ["teilbelastung-bein"], vor={"belastung": "teil"})
t("Knie war mal verletzt, ist aber wieder komplett gesund", [], ["knie-sonstiges"])
t("Bänderriss Knöchel vor 10 Tagen, darf voll belasten", ["sprunggelenk-bandverletzung"], vor={"zeit": "unter-6w", "belastung": "voll"})
t("Sprunggelenkbruch, darf nicht voll belasten", ["sprunggelenk-fraktur"], vor={"belastung": "teil"})
t("Schulter OP vor 5 Wochen, Supraspinatus genäht", ["rotatorenmanschette"], vor={"art": "op", "zeit": "unter-6w"})
t("Bypass-OP vor 5 Wochen", ["khk"], vor={"ereignis": "unter-3m", "brustbein": "ja"})
t("Stent vor 4 Monaten", ["khk"], vor={"ereignis": "3-12m", "brustbein": "nein"})
t("Schenkelhalsfraktur vor 6 Wochen, Teilbelastung 20 kg", ["huefte-sonstiges"], vor={"ursache": "bruch", "zeit": "unter-3m", "belastung": "teil"})

# --- Opus-Prüfung 09.12.2026: Alltagsformulierungen/Synonyme (Herz, OP ohne Kombination, Umgangssprache) ----------
t("Herzerkrankung", ["herz-kreislauf-sonstiges"])
t("herzerkankung", ["herz-kreislauf-sonstiges"])
t("Herzkrankheit seit Jahren", ["herz-kreislauf-sonstiges"])
t("bin herzkrank", ["herz-kreislauf-sonstiges"])
t("koronare Herzerkrankung", ["khk"], ["herz-kreislauf-sonstiges"])
t("keine Herzerkrankung", [], ["herz-kreislauf-sonstiges", "khk"])
t("werdende Mutter", ["schwangerschaft"])
t("in anderen Umständen", ["schwangerschaft"])
t("Protrusion", ["bandscheibenvorfall-lws"])
t("LWS-Syndrom", ["rueckenschmerzen-unspezifisch"], ["bandscheibenvorfall-hws"])
t("Rücken OP", ["bandscheibenvorfall-lws"], vor={"op": "ja"})
t("Schulter-OP links", ["rotatorenmanschette"], seite="links", vor={"art": "op"})
t("Schleimbeutelentzündung Schulter", ["schulter-impingement"])
t("Sprunggelenk OP", ["sprunggelenk-fraktur"])
t("bin umgeknickt", ["sprunggelenk-bandverletzung"])
t("Bänderdehnung", ["sprunggelenk-bandverletzung"], ["handgelenk"])
t("Knie umgeknickt", ["knie-sonstiges"], ["sprunggelenk-bandverletzung"])
t("koronare Herzerkrankungen", ["khk"])
t("Herzklappe", ["herz-kreislauf-sonstiges"])
t("Herzklappen OP", ["khk"])
t("hab was am Herzen", ["herz-kreislauf-sonstiges"])
t("Gebärmutterprolaps", ["beckenboden-schwaeche"], ["bandscheibenvorfall-lws"])
t("Rektumprolaps", ["beckenboden-schwaeche"], ["bandscheibenvorfall-lws"])
t("Bandscheibenprolaps", ["bandscheibenvorfall-lws"], ["beckenboden-schwaeche"])
t("Asma", ["asthma"])
t("Leisten OP", ["rektusdiastase"], ["huefte-tep"])
t("künstliches Kniegelenk rechts", ["knie-tep"], seite="rechts")
t("Kniescheibe springt raus", ["patellofemoral-schmerz"])


# Bewertung je Seite: (Beschreibung, aktiv [(id, antworten, seite)], Übung, {links: Status, rechts: Status} oder {"status": ...})
# --- Neue Beschwerden (Diabetes, Rheuma, Migräne, Epilepsie, Thrombose/Krampfadern, Skoliose, Bechterew, Long Covid, Fibromyalgie) ---------
ALLE_NEU = ["diabetes", "rheuma", "migraene", "epilepsie", "thrombose-venen", "skoliose", "morbus-bechterew", "long-covid", "fibromyalgie"]


def neu(cid, formulierungen, **kw):
    """Je Formulierung: Pflicht-Treffer cid; die anderen acht neuen Beschwerden dürfen nicht miterkannt werden (keine Fehlzuordnung)."""
    for f in formulierungen:
        t(f, [cid], [x for x in ALLE_NEU if x != cid], **kw)


neu("diabetes", ["Diabetes", "Diabetes Typ 2", "ich habe Typ 1 Diabetes", "Zucker", "bin zuckerkrank", "ich hab Zucker", "diabetis", "Diabetis typ2", "ich spritze Insulin", "Blutzucker schwankt stark", "Unterzucker beim Sport", "Diabetiker"])
t("Diabetes Typ 1", ["diabetes"], vor={"typ": "typ1"})
t("Typ 2 Diabetes, nehme Metformin", ["diabetes"], vor={"typ": "typ2"})
t("ich spritze Insulin", ["diabetes"], vor={"unterzucker": "ja"})
neu("rheuma", ["Rheuma", "rheumatoide Arthritis", "rheumatoide arthrits", "Rheumaschub", "ich hab Rheuma", "chronische Polyarthritis", "Psoriasis Arthritis", "rheuma schub gerade", "reuma"])
t("Rheuma, ich bin im Schub", ["rheuma"], vor={"schub": "ja"})
t("Rheuma, nehme Methotrexat", ["rheuma"], vor={"medikamente": "ja"})
neu("migraene", ["Migräne", "Migraene", "migrene", "Migräne mit Aura", "Migräneattacke", "ich hab Migräne", "Kopfschmerzen beim Training", "Belastungskopfschmerz", "Migräne, nehme Propranolol"])
neu("epilepsie", ["Epilepsie", "epilepsi", "Epileptiker", "Krampfanfall", "ich hatte einen Krampfanfall", "Anfallsleiden", "ich nehme Antiepileptika", "epilepsie seit der Kindheit", "epelepsie"])
t("Epilepsie, seit 3 Jahren anfallsfrei", ["epilepsie"], vor={"anfall": "ueber-1j"})
neu("thrombose-venen", ["Thrombose", "Krampfadern", "krampfadren", "Krampfader am Bein", "Beinvenenthrombose", "thrombosse", "Varikose", "hatte eine Thrombose", "ich nehme Blutverdünner", "Lungenembolie", "Besenreiser und Venenschwäche"])
t("hatte vor 2 Monaten eine Thrombose", ["thrombose-venen"], vor={"zustand": "nach", "zeit": "unter-3m"})
t("Krampfadern", ["thrombose-venen"], vor={"zustand": "krampfadern"})
t("Krampfadern", [], ["knie-sonstiges", "huefte-sonstiges", "fuss-sonstiges", "rueckenschmerzen-unspezifisch"])
neu("skoliose", ["Skoliose", "skolliose", "Skoliose LWS", "Wirbelsäulenverkrümmung", "ich hab einen schiefen Rücken", "S-Skoliose", "Skoliose Korsett", "skoliose rechts", "Rippenbuckel"])
t("Skoliose, Wirbelsäule versteift worden", ["skoliose"], vor={"versorgung": "op"})
neu("morbus-bechterew", ["Morbus Bechterew", "Bechterew", "bechtrew", "morbus bechterev", "Spondylitis ankylosans", "axiale Spondyloarthritis", "HLA-B27 positiv", "ich hab Bechterew"])
t("Bechterew im Schub", ["morbus-bechterew"], vor={"schub": "ja"})
neu("long-covid", ["Long Covid", "longcovid", "post-covid", "Post Covid Syndrom", "nach Corona erschöpft", "PEM", "ME CFS", "Belastungsintoleranz", "ich hab long covid", "long cvid"])
neu("fibromyalgie", ["Fibromyalgie", "fibromyalgi", "fibromyalgia", "Fibro", "ich hab Schmerzen am ganzen Körper", "Ganzkörperschmerzen", "Weichteilrheuma", "fibromyalgie schub"])
# Abgrenzung: bestehende Beschwerden bleiben bestehen, neue werden nicht fälschlich erkannt
t("Arthrose", [], ALLE_NEU)
t("Kniearthrose", ["knie-arthrose"], ALLE_NEU)
t("Hüftarthrose", ["huefte-arthrose"], ALLE_NEU)
t("Arthrose und Rheuma", ["rheuma"], ["diabetes", "morbus-bechterew", "fibromyalgie"])
t("Wadenkrampf", [], ALLE_NEU)
t("Krampf in der Wade", [], ALLE_NEU)
t("Muskelkrampf", [], ALLE_NEU)
t("ohne Zucker", [], ALLE_NEU)
t("kein Zucker", [], ALLE_NEU)
t("kein Diabetes", [], ALLE_NEU)
t("keine Migräne", [], ALLE_NEU)
t("kein Rheuma", [], ALLE_NEU)
t("keine Thrombose", [], ALLE_NEU)
t("Kopfschmerzen", [], ["migraene"] )
t("Schmerzen im Rücken", ["rueckenschmerzen-unspezifisch"], ALLE_NEU)
t("Bandscheibenvorfall L5", ["bandscheibenvorfall-lws"], ALLE_NEU)
t("Osteoporose", ["osteoporose"], ALLE_NEU)
t("Asthma", ["asthma"], ALLE_NEU)
t("Herzrasen", ["herz-kreislauf-sonstiges"], ALLE_NEU)
t("Bluthochdruck", ["bluthochdruck"], ALLE_NEU)
t("Marcumar", ["herz-kreislauf-sonstiges"])
t("Schwindel", ["schwindel-gleichgewicht"], ALLE_NEU)
t("Übergewicht", ["uebergewicht"], ALLE_NEU)
t("Schwangerschaft", ["schwangerschaft"], ALLE_NEU)
t("Sehnenscheidenentzündung", ["handgelenk"], ALLE_NEU)
t("Diabetes und Bluthochdruck", ["diabetes", "bluthochdruck"], ["rheuma", "migraene"])
t("Epilepsie, Migräne und Skoliose", ["epilepsie", "migraene", "skoliose"], ["diabetes", "rheuma"])
# --- Opus-Gesamtabnahme WP16 (27.12.2026): Alltagswörter dürfen keine Region per Tippfehler treffen -------------------
t("Knie tut beim Gehen weh", ["knie-sonstiges"], ["fuss-sonstiges"])              # gehen ≠ Zehen
t("Rücken beim Gehen", ["rueckenschmerzen-unspezifisch"], ["fuss-sonstiges"])
t("Knie tut schon lange weh", ["knie-sonstiges"], ["asthma"])                      # lange ≠ Lunge
t("Knacken im Knie", ["knie-sonstiges"], ["bandscheibenvorfall-hws"])               # Knacken ≠ Nacken
t("Schmerzen beim Sehen", [], ["fuss-sonstiges"])                                  # sehen ≠ Zehen


# --- WP16-F2 (27.12.2026): lange Alltagssätze (≤ 200 Zeichen) ---------------------------------------------------------------
# lang(): Pflicht-Treffer + Seite; jeder weitere Treffer ist ein Fehltreffer (außer `erlaubt`). Region und Beschwerdewort stehen
# oft weit auseinander („tut beim … weh“, „seit dem Unfall“, „wenn ich …“), mit Tippfehlern und Füllwörtern.
LANG = []


def lang(eingabe, pflicht, seite=None, erlaubt=(), **kw):
    assert len(eingabe) <= 200, eingabe
    if seite:
        kw["seiten"] = {p_: seite for p_ in pflicht}
    LANG.append(eingabe)
    t(eingabe, pflicht, [], nur=sorted(set(pflicht) | set(erlaubt)), **kw)


# Knie
lang("rechtes Knie tut beim Treppe runter gehen weh", ["knie-sonstiges"], "rechts")
lang("mein linkes knie tut seit dem unfall immer beim joggen weh", ["knie-sonstiges"], "links")
lang("Seit dem Fußballspiel letzte Woche tut mir das rechte Knie beim Treppensteigen ziemlich weh", ["knie-sonstiges"], "rechts")
lang("beim joggen merke ich nach ein paar kilometern mein linkes knie, es sticht dann innen", ["knie-sonstiges"], "links")
lang("Mein Knie links ist seit dem Sturz vom Fahrrad geschwollen", ["knie-sonstiges"], "links")
lang("Wenn ich in die Hocke gehe, schmerzt das rechte Knie", ["knie-sonstiges"], "rechts")
lang("Das Knie knackt beim Aufstehen und tut danach weh", ["knie-sonstiges"], "unklar")
lang("Arthrose habe ich seit Jahren im rechten Knie", ["knie-arthrose"], "rechts")
lang("mein linkes Knie macht mir beim Radfahren seit ein paar Wochen ziemliche Schmerzen", ["knie-sonstiges"], "links")
lang("das rechte knie ist seit dem skiunfall nicht mehr stabil und schmerzt beim drehen", ["knie-sonstiges"], "rechts")
lang("Ich habe im linken Knie so ein Stechen wenn ich längere Zeit gehe", ["knie-sonstiges"], "links")
lang("mein knie tut halt immer weh wenn ich die treppe runter laufe, rechts", ["knie-sonstiges"], "rechts")
lang("Beim Joggen tut mir nach 5 km immer das rechte Knie außen weh", ["knie-sonstiges"], "rechts")
lang("Seit dem Sturz beim Wandern ist das linke Knie dick und tut beim Beugen weh", ["knie-sonstiges"], "links")
lang("ich glaube mein rechtes knie ist kaputt, es knirscht beim treppensteigen", ["knie-sonstiges"], "rechts")
lang("Im rechten Knie habe ich seit der Geburt meiner Tochter immer wieder Schmerzen", ["knie-sonstiges"], "rechts")
lang("mein linkes knie macht seit dem unfall beim joggen irgendwie schmerzn", ["knie-sonstiges"], "links")
lang("Knie rechts tut nach dem Fußball am Wochenende immer noch weh", ["knie-sonstiges"], "rechts")
lang("ich habe mir vor zwei jahren das kreuzband im linken knie gerissen", ["kreuzbandriss"], "links")
lang("Vor vier Wochen wurde mein Kreuzband operiert und ich mache noch Reha", ["kreuzbandriss"], "unklar")
lang("Mein Meniskus im rechten Knie ist seit dem Fußball angerissen, das Knie ist oft geschwollen", ["meniskus"], "rechts", erlaubt=["knie-sonstiges", "kreuzbandriss"])
# Rücken / Bandscheibe
lang("Wenn ich lange sitze tut mir der untere Rücken richtig weh", ["rueckenschmerzen-unspezifisch"])
lang("Mein Rücken tut nach der Gartenarbeit immer total weh", ["rueckenschmerzen-unspezifisch"])
lang("Beim Heben von schweren Kisten bekomme ich oft Schmerzen im unteren Rücken", ["rueckenschmerzen-unspezifisch"])
lang("mein rücken ist morgens immer ganz steif und tut beim bücken weh", ["rueckenschmerzen-unspezifisch"])
lang("Im Lendenwirbelbereich habe ich seit Jahren immer wieder Schmerzen", ["rueckenschmerzen-unspezifisch"])
lang("Ich hatte 2021 einen Bandscheibenvorfall an der LWS und spüre das manchmal noch beim Heben", ["bandscheibenvorfall-lws"])
lang("seit dem Bandscheibenvorfall vor zwei Jahren habe ich Probleme beim Bücken", ["bandscheibenvorfall-lws"], erlaubt=["rueckenschmerzen-unspezifisch"])
lang("mein Rücken ist seit dem Umzug total verspannt und blockiert", ["rueckenschmerzen-unspezifisch"])
lang("nach langem Stehen bei der Arbeit tut mir der ganze Rücken weh", ["rueckenschmerzen-unspezifisch"])
lang("Ich habe einen Bandscheibenvorfall bei L4/L5 und der Arzt sagt ich soll Sport machen", ["bandscheibenvorfall-lws"])
lang("der Ischias zieht bei mir seit Wochen bis ins linke Bein", ["bandscheibenvorfall-lws"])
lang("Mir tut seit dem Umzug der Rücken beim Aufstehen aus dem Bett ziemlich weh", ["rueckenschmerzen-unspezifisch"])
lang("Bandscheibenvorfal L5 S1 links mit ausstrahlung ins bein seit dem frühjahr", ["bandscheibenvorfall-lws"])
# Schulter
lang("die rechte schulter schmerzt wenn ich den arm über den kopf hebe", ["schulter-sonstiges"], "rechts")
lang("Meine linke Schulter tut seit dem Sturz beim Skifahren weh, besonders nachts", ["schulter-sonstiges"], "links")
lang("Beim Bankdrücken zwickt es immer vorne in der rechten Schulter", ["schulter-sonstiges"], "rechts")
lang("meine schullter rechts macht beim werfen seit wochen ärger", ["schulter-sonstiges"], "rechts")
lang("Ich kann den Arm nicht richtig heben, die Schulter tut dabei weh", ["schulter-sonstiges"], "unklar")
lang("Seit ich im Garten gearbeitet habe, tut die linke Schulter bei jeder Bewegung weh", ["schulter-sonstiges"], "links")
lang("meine rechte Schulter ist seit Monaten steif und ich komme nicht mehr hinter den Rücken", ["schulter-sonstiges"], "rechts")
lang("Nach der Schulter OP im Sommer darf ich noch nicht schwer heben", ["rotatorenmanschette"])
lang("nach der OP an der Schulter darf ich den Arm noch nicht heben", ["rotatorenmanschette"])
lang("Mir ist beim Volleyball die linke Schulter ausgekugelt und seitdem ist sie wackelig", ["schulter-instabilitaet"], "links")
# Hüfte
lang("meine hüfte links macht beim treppensteigen probleme", ["huefte-sonstiges"], "links")
lang("Seit ein paar Monaten tut mir die rechte Hüfte beim Gehen weh", ["huefte-sonstiges"], "rechts")
lang("Wenn ich auf der linken Seite liege, schmerzt die Hüfte", ["huefte-sonstiges"], "unklar")
lang("Meine rechte Hüfte tut nach dem Joggen immer stundenlang weh", ["huefte-sonstiges"], "rechts")
lang("Ich habe eine künstliche Hüfte rechts seit letztem Jahr", ["huefte-tep"], "rechts")
lang("Vor sechs Wochen wurde mir eine neue Hüfte eingesetzt", ["huefte-tep"])
lang("die Leiste rechts zieht beim Joggen", ["huefte-sonstiges"], "rechts")
lang("ich hab seit dem Unfall eine Arthrose in der linken Hüfte", ["huefte-arthrose"], "links")
lang("die hüfe links tut beim aufstehen weh", ["huefte-sonstiges"], "links")
# Sprunggelenk / Fuß
lang("ich bin vor drei wochen mit dem rechten fuß umgeknickt und es ist noch geschwollen", ["sprunggelenk-bandverletzung"], "rechts")
lang("Mein linker Knöchel ist seit dem Umknicken beim Basketball noch dick", ["sprunggelenk-bandverletzung"], "links")
lang("Das rechte Sprunggelenk tut nach längerem Laufen weh", ["fuss-sonstiges"], "rechts")
lang("Beim Laufen tut mir morgens die Ferse am linken Fuß weh", ["fuss-sonstiges"], "links")
lang("mein fuss tut seit dem unfall beim auftreten weh", ["fuss-sonstiges"], "unklar")
lang("Ich habe mir letztes Jahr den Knöchel gebrochen und er ist manchmal noch steif", ["sprunggelenk-fraktur"])
lang("Die Achillessehne rechts schmerzt seit ich mit dem Laufen angefangen habe", ["achillessehne"], "rechts")
lang("mein rechtes sprungelenk ist seit dem fußball immer noch geschwollen", ["fuss-sonstiges"], "rechts")
lang("Seit ich neue Schuhe habe tut mir der linke Fuß beim Gehen weh", ["fuss-sonstiges"], "links")
# Handgelenk / Hand / Ellbogen
lang("das handgelenk tut mir beim liegestütz echt weh", ["handgelenk"], "unklar")
lang("Mein rechtes Handgelenk tut beim Abstützen seit dem Sturz weh", ["handgelenk"], "rechts")
lang("Ich habe mir im Winter das linke Handgelenk gebrochen und es ist noch nicht ganz belastbar", ["handgelenk"], "links")
lang("der daumen links tut beim greifen seit wochen weh", ["handgelenk"], "links")
lang("Seit ich viel am PC arbeite, schlafen mir nachts die Finger ein", ["karpaltunnel"])
lang("Mein linkes Handgelenk schmerzt bei Liegestützen und beim Aufstützen auf den Tisch", ["handgelenk"], "links")
lang("mein rechtes handgelnk tut seit dem sturz beim abstützen echt weh", ["handgelenk"], "rechts")
lang("Ellenbogen rechts schmerzt beim Greifen seit ein paar Wochen", ["tennis-golferarm"], "rechts")
lang("Mein linker Ellbogen tut beim Klimmzug außen weh", ["tennis-golferarm"], "links")
lang("Beim Tennisspielen habe ich mir wohl einen Tennisarm geholt, rechts", ["tennis-golferarm"], "rechts")
lang("der rechte ellenbogen tut seit der renovierung beim schrauben richtig weh", ["tennis-golferarm"], "rechts")
# Nacken
lang("mein nacken ist total verspannt und tut beim drehen weh", ["bandscheibenvorfall-hws"])
lang("Mein Nacken tut seit Tagen weh wenn ich den Kopf drehe", ["bandscheibenvorfall-hws"])
lang("Seit dem Auffahrunfall habe ich Probleme mit der Halswirbelsäule", ["bandscheibenvorfall-hws"])
lang("Ich sitze viel am Schreibtisch und habe ständig Nackenschmerzen", ["bandscheibenvorfall-hws"])
# Herz / Kreislauf
lang("ich hatte vor einem jahr einen herzinfarkt", ["khk"])
lang("Ich habe hohen Blutdruck und nehme dafür Tabletten", ["bluthochdruck"])
lang("Mein Arzt hat bei mir eine Herzschwäche festgestellt", ["herz-kreislauf-sonstiges"])
lang("Vor zwei Jahren hab ich einen Stent bekommen und bin seitdem vorsichtig", ["khk"])
lang("Ich hab Herzrhythmusstörungen und soll mich nicht überanstrengen", ["herz-kreislauf-sonstiges"])
# Schwangerschaft / nach der Geburt
lang("ich bin in der 20. Woche schwanger und will fit bleiben", ["schwangerschaft"])
lang("Ich bin seit kurzem schwanger und weiß nicht, was ich noch machen darf", ["schwangerschaft"])
lang("Mein Baby kam vor 8 Wochen per Kaiserschnitt", ["schwangerschaft"])
# Diabetes / Atemwege / Sonstiges
lang("ich habe Typ 2 Diabetes und will abnehmen", ["diabetes"], erlaubt=["uebergewicht"])
lang("Ich bin Diabetiker und spritze seit Jahren Insulin", ["diabetes"])
lang("Ich habe Asthma und bekomme beim Laufen schnell keine Luft", ["asthma"])
lang("Mir wird beim Aufstehen oft schwindelig", ["schwindel-gleichgewicht"])
lang("Ich habe Rheuma und meine Finger sind morgens oft steif", ["rheuma"], erlaubt=["handgelenk"])

# Alltagssätze ohne Beschwerde: nichts (genau) oder höchstens „Meinst du …?“ (meinst: nur Treffer mit Sicherheit „niedrig“)
NEGATIV = []


def nichts(eingabe, meinst=False):
    NEGATIV.append(eingabe)
    if meinst:
        t(eingabe, [], [], meinst=True)
    else:
        t(eingabe, [], [], genau=True)


nichts("ich gehe gern spazieren und will fitter werden")
nichts("Ich will lange und gesund leben")
nichts("Das dauert lange, ich habe wenig Zeit")
nichts("Das Knacken der Äste im Wald hat mich erschreckt")
nichts("Schulterblick beim Autofahren nicht vergessen")
nichts("Schulterblick beim Autofahren")
nichts("Ich will im neuen Job schnell Fuß fassen")
nichts("Fuß fassen")
nichts("Ich bin mit Herz und Seele dabei")
nichts("Herz und Seele")
nichts("Hand aufs Herz, ich trainiere zu selten")
nichts("Mir liegt meine Gesundheit am Herzen")
nichts("Wir gehen zu Fuß zum Bäcker")
nichts("Ich möchte mehr Stabilität im Alltag")
nichts("Ich will mit schweren Gewichten trainieren")
nichts("Wir haben einen Hund und gehen jeden Tag eine Stunde")
nichts("Ich arbeite im Büro und sitze den ganzen Tag")
nichts("Ich will meinen Rücken stärken und eine bessere Haltung bekommen")
nichts("Ich bin Anfänger und habe noch nie trainiert")
nichts("Meine Beine sollen kräftiger werden")
nichts("Ich fahre jeden Tag mit dem Fahrrad zur Arbeit")
nichts("Das steht auf meiner Liste ganz oben")
nichts("Ich habe keine Beschwerden und bin fit")
nichts("Ich mache Kniebeugen und Bankdrücken seit Jahren ohne Probleme")
nichts("Ich hab mir vorgenommen, mehr zu laufen")
nichts("Ich habe gerade ein neues Handy bekommen")
nichts("Ich will die Treppe in den vierten Stock ohne Pause schaffen")
nichts("Ich trage meine Tochter oft auf dem Arm")
nichts("Ich spiele Fußball im Verein am Wochenende")
nichts("Ich habe das Rezept schon lange auf meiner Liste")
nichts("Ich will den Schulterstand im Yoga lernen")
nichts("Ich trainiere vorbeugend damit der Rücken stark bleibt")
nichts("Ich habe ein schlechtes Gewissen, weil ich zu wenig trainiere")
nichts("Die Hantel liegt im Keller unter der Treppe")
nichts("Mit dem Kopf durch die Wand ist nicht mein Stil")
nichts("Ich bin wieder voll belastbar und will durchstarten")
nichts("Mein Knie tut beim Joggen zum Glück nicht mehr weh")
nichts("Seit der Physio habe ich keine Schmerzen mehr im Rücken")
nichts("Die Schulter war mal verletzt, ist aber wieder komplett gesund")
nichts("Mein Knie, es tut nicht mehr weh", meinst=True)              # kurzer Abschnitt „Mein Knie“: nur grob
nichts("Mir steht das Wasser bis zum Hals, aber ich will trotzdem trainieren")
nichts("Ich will meine Arme und Schultern definieren", meinst=True)
nichts("Ich habe oft kalte Füße und kalte Hände im Winter")


# --- Opus-Prüfung 02.01.2027: lange Freitexte – Sicherheit, Fremd-/Zeitbezug, Verneinung, Vorbelegung, Tippfehler -------------
# opus(): wie lang(), dazu warn= (Warnzeichen-IDs, die erkannt werden müssen), keinwarn= (True: keine Warnzeichen, oder Liste
# verbotener IDs), bezug={id: 'fremd'|'frueher'|None}, vor_nicht={id: [Fragen ohne Vorbelegung]}.
OPUS = []


def opus(eingabe, pflicht=(), seite=None, erlaubt=(), **kw):
    assert len(eingabe) <= 200, eingabe
    OPUS.append(eingabe)
    if seite:
        kw["seiten"] = {p_: seite for p_ in pflicht}
    if pflicht or erlaubt:
        t(eingabe, pflicht, [], nur=sorted(set(pflicht) | set(erlaubt)), **kw)
    else:
        t(eingabe, [], [], genau=True, **kw)


# Sicherheit: Warnzeichen müssen erkannt werden – auch ohne passende Beschwerde
opus("Beim Joggen bekomme ich manchmal Schmerzen in der Brust und Druck im linken Arm", warn=["brustschmerz"])
opus("Ich habe ein Engegefühl in der Brust wenn ich die Treppe hochgehe", warn=["brustschmerz"])
opus("Mir wird beim Training schwarz vor Augen und ich habe Brustschmerzen", ["schwindel-gleichgewicht"], warn=["brustschmerz"])
opus("Beim Bergauflaufen zieht es mir in die Brust und in den linken Arm, nach kurzer Pause ist es weg", warn=["brustschmerz"])
opus("Ich habe seit heute Morgen ein Druckgefühl hinter dem Brustbein und mir ist übel", warn=["brustschmerz"])
opus("Ich habe manchmal Herzstechen beim Sport, der Arzt hat noch nichts gefunden", ["herz-kreislauf-sonstiges"], warn=["brustschmerz"])
opus("Seit ein paar Tagen ist mein linkes Bein taub und ich kann den Fuß schlecht heben", warn=["nerv"])
opus("Ich habe Taubheit in beiden Beinen und Probleme beim Wasserlassen", warn=["cauda", "nerv"])
opus("Ich kann seit gestern das Wasser nicht mehr richtig halten und beide Beine fühlen sich taub an", warn=["cauda"])
opus("Bandscheibenvorfall L5/S1 vor 4 Wochen, Ischias ins linke Bein, Zehen links etwas taub", ["bandscheibenvorfall-lws"], erlaubt=["fuss-sonstiges"],
     warn=["nerv"], vor={"ausfaelle": "ja", "ausstrahlung": "unterschenkel"})
opus("Ich hatte vor kurzem einen Schlaganfall und habe noch eine Schwäche rechts", warn=["schlaganfall"])
opus("Meine linke Wade ist seit dem Langstreckenflug geschwollen, warm und tut beim Gehen weh", warn=["thrombose-verdacht"])
opus("Plötzlich hatte ich beim Bankdrücken die stärksten Kopfschmerzen meines Lebens", warn=["kopfschmerz-ploetzlich"])
opus("Ich bin vor dem Training zweimal umgekippt und war kurz bewusstlos", warn=["ohnmacht"])
opus("Ich bin gerade erkältet mit leichtem Fieber, kann ich trotzdem leicht trainieren", warn=["fieber"])
opus("Mein Puls ist in Ruhe oft über 120 und mir wird dabei schwindelig", ["schwindel-gleichgewicht"], warn=["puls-ruhe"])
opus("Ich bin in der 16. SSW und hatte letzte Woche leichte Blutungen", ["schwangerschaft"], warn=["schwangerschaft-warnung"], vor={"zeit": "t2", "komplikation": "ja"})
opus("Ich bin schwanger, 34. Woche, und habe seit gestern ziehende Schmerzen im Bauch", ["schwangerschaft"], warn=["schwangerschaft-warnung"], vor={"zeit": "t3"})
opus("Ich erwarte Zwillinge und will leicht trainieren", ["schwangerschaft"], keinwarn=True)
opus("Ich bin schwngr und im dritten Monat", ["schwangerschaft"], vor={"zeit": "t1"})
opus("Ich stille noch und habe vor 4 Monaten entbunden", ["schwangerschaft"])
opus("Ich hatte vor drei Wochen eine Kreuzband OP links und darf noch nicht voll belasten", ["kreuzbandriss", "teilbelastung-bein"], warn=["op-frisch"],
     vor={"operiert": "ja", "zeit": "unter-3m", "belastung": "teil"}, seiten={"kreuzbandriss": "links"})
opus("Vor 9 Tagen hat man mir den Meniskus rechts genäht, ich laufe an Krücken", ["meniskus", "teilbelastung-bein"], warn=["op-frisch"], vor={"art": "naht"},
     seiten={"meniskus": "rechts"})
opus("Ich bin vor 5 Tagen am Blinddarm operiert worden", warn=["op-frisch"])
opus("Vor zwei Wochen hatte ich eine Bauch OP und will bald wieder trainieren", ["rektusdiastase"], warn=["op-frisch"], vor={"op": "ja"})
opus("Ich hatte vor 4 Wochen einen Kreuzbandriss rechts und warte auf die OP", ["kreuzbandriss"], "rechts", keinwarn=["op-frisch"], vor={"operiert": "geplant"})
opus("Ich hatte vor 3 Wochen eine Knie-Arthroskopie links", ["knie-tep"], warn=["op-frisch"])             # nicht Kniearthrose (Arthroskopie ≠ Arthrose)
opus("Ich mache Chemo wegen Brustkrebs und habe einen Port links", warn=["krebs"], keinwarn=["brustschmerz"])
opus("Bei mir wurde ein Bauchaortenaneurysma festgestellt, 4 cm, wird beobachtet", warn=["aneurysma"])
opus("Ich bin Dialysepatient, dreimal die Woche, und will zu Hause etwas Kraft aufbauen", warn=["niere"])
opus("Ich hatte eine Gehirnerschütterung beim Fußball und habe noch leichte Kopfschmerzen", warn=["gehirnerschuetterung"])
opus("Ich habe Brustschmerzen beim Bankdrücken, glaube es ist nur der Muskel", warn=["brustschmerz"])   # im Zweifel abklären
# Warnzeichen: Verneinung und Fremdbezug
opus("Keine Brustschmerzen, keine Atemnot, nur etwas Übergewicht", ["uebergewicht"], keinwarn=True)
opus("Ich habe keine Taubheit und keine Lähmung, nur Rückenschmerzen beim Sitzen", ["rueckenschmerzen-unspezifisch"], keinwarn=True)
opus("Mein Vater hatte einen Schlaganfall, ich bin 45 und habe leichten Bluthochdruck", ["bluthochdruck"], keinwarn=True, bezug={"bluthochdruck": None})
opus("Meine Mutter hatte Brustkrebs, ich will vorbeugen und mehr Sport machen", keinwarn=True)
# Fremdbezug: Treffer bleibt, aber „niedrig“ mit bezug=fremd und hinter den eigenen Treffern
opus("Meine Mutter hat Diabetes und ich will vorbeugen", ["diabetes"], bezug={"diabetes": "fremd"})
opus("Meine Frau ist schwanger und wir wollen zusammen trainieren", ["schwangerschaft"], bezug={"schwangerschaft": "fremd"})
opus("In meiner Familie haben viele Bluthochdruck, ich selbst aber nicht", ["bluthochdruck"], bezug={"bluthochdruck": "fremd"})
opus("Mein Mann hat eine Knie TEP, ich selbst habe nur Rückenschmerzen", ["rueckenschmerzen-unspezifisch", "knie-tep"],
     bezug={"knie-tep": "fremd", "rueckenschmerzen-unspezifisch": None}, erster="rueckenschmerzen-unspezifisch")
opus("Meine Mutter hatte eine Hüft TEP und ich habe Knieschmerzen", ["knie-sonstiges", "huefte-tep"], bezug={"huefte-tep": "fremd", "knie-sonstiges": None},
     erster="knie-sonstiges")
opus("Meine Tochter hat Asthma und ich trainiere mit ihr zusammen im Wohnzimmer", ["asthma"], bezug={"asthma": "fremd"})
opus("Mein Hund hat Arthrose in der Hüfte, ich gehe deshalb nur kurz spazieren", ["huefte-arthrose"], bezug={"huefte-arthrose": "fremd"})
opus("Seit der Geburt meiner Tochter habe ich Rückenschmerzen beim Tragen", ["rueckenschmerzen-unspezifisch"], bezug={"rueckenschmerzen-unspezifisch": None})
opus("Bei meiner Arbeit im Lager habe ich oft Rückenschmerzen", ["rueckenschmerzen-unspezifisch"], bezug={"rueckenschmerzen-unspezifisch": None})
opus("Seit der Geburt von meinem Sohn habe ich Rückenschmerzen", ["rueckenschmerzen-unspezifisch"], bezug={"rueckenschmerzen-unspezifisch": None})
opus("Bei meiner Mutter wurde Diabetes festgestellt, ich will vorbeugen", ["diabetes"], bezug={"diabetes": "fremd"})
opus("Ich habe seit Jahren Knieprobleme, die sind nie ganz weg", ["knie-sonstiges"], bezug={"knie-sonstiges": None})
opus("Die Knie OP ist 10 Jahre her und das Knie ist wieder top", ["knie-tep"], bezug={"knie-tep": "frueher"})
opus("Rückenschmerzen habe ich nicht mehr so oft, aber manchmal noch", ["rueckenschmerzen-unspezifisch"])     # kein „nicht mehr“ am Ende
opus("Mein Blutdruck ist gut eingestellt mit Ramipril", ["bluthochdruck"], vor={"eingestellt": "ja"})
# Früher / ausgeheilt: Treffer bleibt („Hast du das noch?“), aber „niedrig“ mit bezug=frueher
opus("Früher hatte ich mal Rückenschmerzen, aber die sind seit Jahren weg", ["rueckenschmerzen-unspezifisch"], bezug={"rueckenschmerzen-unspezifisch": "frueher"})
opus("Als Kind hatte ich Asthma, heute bin ich beschwerdefrei und will laufen", ["asthma"], bezug={"asthma": "frueher"})
opus("Ich hatte vor 8 Jahren einen Bandscheibenvorfall, der ist aber komplett ausgeheilt", ["bandscheibenvorfall-lws"], bezug={"bandscheibenvorfall-lws": "frueher"})
opus("Nach meiner Schulter OP rechts vor zwei Jahren ist alles wieder gut belastbar", ["rotatorenmanschette"], "rechts", bezug={"rotatorenmanschette": "frueher"},
     vor={"art": "op", "zeit": "ueber-6m"})
opus("Ich hatte 2015 einen Bänderriss im linken Sprunggelenk, seitdem knicke ich öfter um", ["sprunggelenk-bandverletzung"], "links",
     bezug={"sprunggelenk-bandverletzung": None}, vor={"zeit": "ueber-1j"})
opus("Früher Leistungssportler, heute tut mir das rechte Knie beim Treppensteigen weh", ["knie-sonstiges"], "rechts", bezug={"knie-sonstiges": None})
# Verneinung (auch nachgestellt, weder … noch) und verneinte Vorbelegung
opus("Bluthochdruck habe ich keinen, aber mein Puls ist manchmal hoch")
opus("Ich habe weder Rückenprobleme noch Knieprobleme, nur wenig Zeit")
opus("Knieschmerzen habe ich keine mehr seit der Physio, der Rücken zwickt aber noch", ["rueckenschmerzen-unspezifisch"])
opus("Ich trainiere für einen Marathon und will mein Knie stärken, ist aber gesund")
opus("Ich möchte meinen Beckenboden stärken und mehr für die Haltung tun")
opus("Ich hatte nie eine Thrombose, nehme aber Blutverdünner wegen Vorhofflimmern", ["thrombose-venen", "herz-kreislauf-sonstiges"],
     vor={"blutverduenner": "ja"}, vor_nicht={"thrombose-venen": ["zustand"]})
opus("Kreuzbandriss links, wurde nicht operiert, mache Physio", ["kreuzbandriss"], "links", vor_nicht={"kreuzbandriss": ["operiert"]})
opus("Herzinfarkt vor 2 Jahren, kein Stent, nehme aber Betablocker", ["khk"], erlaubt=["bluthochdruck"], vor={"ereignis": "ueber-1j", "betablocker": "ja"}, vor_nicht={"khk": ["brustbein"]})
opus("Bluthochdruck, nehme keine Betablocker, nur Ramipril", ["bluthochdruck"], vor_nicht={"bluthochdruck": ["betablocker"]})
opus("Rotatorenmanschettenriss rechts ohne OP, mache seit 3 Monaten Physio", ["rotatorenmanschette"], "rechts", vor={"art": "riss"})
# Mehrfachnennung: Vorbelegung bleibt bei der eigenen Beschwerde (Zeitangaben einer anderen Region zählen nicht)
opus("Bandscheibenvorfall vor 3 Wochen, Kreuzband OP vor 10 Jahren", ["bandscheibenvorfall-lws", "kreuzbandriss"], vor={"zeit": "ueber-9m"},
     vor_nicht={"bandscheibenvorfall-lws": ["zeit", "op"]}, keinwarn=["op-frisch"])
opus("Meniskus OP 2019 und Achillessehnenriss vor 3 Wochen", ["meniskus", "achillessehne"], vor_je={"meniskus": {"zeit": "ueber-1j"}, "achillessehne": {"zeit": "unter-6w"}})
opus("Schulter OP vor 3 Wochen und Knie TEP vor 2 Jahren", ["rotatorenmanschette", "knie-tep"], vor_je={"rotatorenmanschette": {"zeit": "unter-6w"}, "knie-tep": {"zeit": "ueber-1j"}})
opus("Hüft-TEP links vor 7 Wochen von vorne, Knie rechts mit Arthrose Grad 2", ["huefte-tep", "knie-arthrose"], seiten={"huefte-tep": "links", "knie-arthrose": "rechts"},
     vor_je={"huefte-tep": {"zugang": "vorne", "zeit": "6w-3m"}, "knie-arthrose": {"grad": "1-2"}})
opus("Bluthochdruck mit Betablocker, dazu Asthma, und vor 3 Monaten ein Stent", ["bluthochdruck", "asthma", "khk"], vor_je={"khk": {"ereignis": "3-12m"}})
opus("Rechts Tennisarm, links Schulter, und dann noch die Achillessehne am rechten Fuß", ["tennis-golferarm", "schulter-sonstiges", "achillessehne"],
     seiten={"tennis-golferarm": "rechts", "schulter-sonstiges": "links", "achillessehne": "rechts"})
opus("Ich habe Typ 1 Diabetes mit Insulinpumpe und will Intervallfasten ausprobieren", ["diabetes"], vor={"typ": "typ1", "unterzucker": "ja"})   # Fasten-Sperre
# Tippfehler und Umgangssprache
opus("Mein linkes Kni ist seit dem Fußball dick und schmerzt", ["knie-sonstiges"], "links")
opus("Ich hab's im Kreuz seit dem Umzug", ["rueckenschmerzen-unspezifisch"])
opus("Hab voll Rücken seit dem Umzug, kann mich kaum bücken", ["rueckenschmerzen-unspezifisch"])
opus("Hab mir beim Fußball das Sprunggelenk links verdreht, ist blau und dick", ["sprunggelenk-bandverletzung"], "links")
opus("Meine rechte Hand schläft nachts ständig ein", ["karpaltunnel"], "rechts")
opus("Mein Knöchl rechts is seit dem Umknicken letzte Woche voll dick", ["sprunggelenk-bandverletzung"], "rechts")
opus("Die rechte Schuler tut weh wenn ich den Arm seitlich hebe, schon seit Wochen", ["schulter-sonstiges"], "rechts")
opus("Mein Iscias links zieht bis in die Wade runter seit ich im Homeoffice sitze", ["bandscheibenvorfall-lws"])
opus("Meine Schulter links ist seit Monaten eingefroren, kann den Arm kaum heben", ["schulter-sonstiges"], "links", erlaubt=["frozen-shoulder"])
opus("Meine Kniescheibe rechts springt manchmal raus beim Drehen", ["knie-sonstiges"], "rechts", erlaubt=["patellofemoral-schmerz"])
opus("Ich hatte Corona und bin seitdem schnell außer Atem", ["long-covid"], erlaubt=["asthma"])
opus("mein rechtes knie tut seit wochen beim treppenlaufen wee", ["knie-sonstiges"], "rechts")

B = [
    ("Sprunggelenk rechts: Einbeinstand rechts gesperrt, links frei", [("sprunggelenk-fraktur", {"zeit": "ueber-1j", "belastung": "voll", "beugung": "etwas", "zehenstand": "beidbeinig", "stabil": "wackelig", "schmerz": "nein"}, "rechts")],
     "wadenheben-einbeinig", {"rechts": "ausblenden", "links": "ok", "status": "ok"}),
    ("Sprunggelenk links: Spiegelbild", [("sprunggelenk-fraktur", {"zeit": "ueber-1j", "belastung": "voll", "beugung": "etwas", "zehenstand": "beidbeinig", "stabil": "wackelig", "schmerz": "nein"}, "links")],
     "wadenheben-einbeinig", {"rechts": "ok", "links": "ausblenden"}),
    ("beide Seiten wie bisher", [("sprunggelenk-fraktur", {"zeit": "ueber-1j", "belastung": "voll", "beugung": "etwas", "zehenstand": "beidbeinig", "stabil": "wackelig", "schmerz": "nein"}, "beide")],
     "wadenheben-einbeinig", {"status": "ausblenden", "keine_seiten": True}),
    ("Seite unklar wie beide", [("sprunggelenk-fraktur", {"zeit": "ueber-1j", "belastung": "voll", "beugung": "etwas", "zehenstand": "beidbeinig", "stabil": "wackelig", "schmerz": "nein"}, "unklar")],
     "wadenheben-einbeinig", {"status": "ausblenden", "keine_seiten": True}),
    # Opus 04.12.2026: bei `traegt` zählt die Stützlast der Gegenseite (fuss-belastung) voll – hinterer Fuß im Split Squat trägt Gewicht
    ("Ausfallschritt-Familie bei Entlastung: hinterer Fuß trägt Gewicht -> auch die gesunde Seite ausgeblendet", [("sprunggelenk-fraktur", {"zeit": "unter-6w", "belastung": "keine"}, "rechts")],
     "split-squat", {"rechts": "ausblenden", "links": "ausblenden"}),
    ("Ausfallschritt-Familie bei Vollbelastung: Gegenseite trägt mit, höchstens Vorsicht", [("sprunggelenk-fraktur", {"zeit": "6w-3m", "belastung": "voll", "beugung": "deutlich", "zehenstand": "nein", "stabil": "nein", "schmerz": "deutlich"}, "rechts")],
     "split-squat", {"rechts": "ausblenden", "links": "vorsicht"}),
    ("Rudern einarmig nach RM-OP: Stützhand der operierten Seite -> ausgeblendet", [("rotatorenmanschette", {"art": "op", "zeit": "unter-6w"}, "rechts")],
     "kh-rudern-einarmig", {"rechts": "ausblenden", "links": "ausblenden"}),
    ("Rudern einarmig, Impingement: Stützhand unkritisch", [("schulter-impingement", {"bogen": "ja", "ueberkopf": "schmerz", "nachts": "nein", "staerke": "mittel", "op": "nein"}, "rechts")],
     "kh-rudern-einarmig", {"links": "ok"}),
    ("Step-up bei Teilbelastung: Gegenbein landet beim Abwärtsschritt -> ausgeblendet", [("teilbelastung-bein", {"belastung": "teil"}, "rechts")],
     "step-up", {"links": "ausblenden", "rechts": "ausblenden"}),
    ("Clamshell: gesunde Seite heißt Liegen auf der schmerzhaften Hüfte -> Vorsicht", [("huefte-sonstiges", {"ort": "seitlich", "ursache": "belastung", "schmerz": "mittel", "akut": "ja"}, "rechts")],
     "clamshell", {"links": "vorsicht"}),
    ("Archer-Klimmzug: Gegenarm hängt über Kopf -> kein Seitenvorteil", [("rotatorenmanschette", {"art": "op", "zeit": "unter-6w"}, "rechts")],
     "klimmzug-archer", {"status": "ausblenden", "keine_seiten": True}),
    ("beidbeinige Übung: normal bewertet", [("sprunggelenk-fraktur", {"zeit": "6w-3m", "belastung": "voll"}, "rechts")],
     "kniebeuge", {"keine_seiten": True}),
    ("Kickback stehend: betroffene Seite ist Standbein -> kein Seitenvorteil (Status gesamt)", [("sprunggelenk-fraktur", {"zeit": "6w-3m", "belastung": "keine"}, "rechts")],
     "kickback-stehend", {"status": "ausblenden", "keine_seiten": True}),
    ("Arm-Beschwerde: Beinübung unberührt", [("schulter-impingement", {}, "rechts")], "pistol-squat", {"keine_seiten": True}),
    ("Schulter rechts: einarmiges Drücken links ok", [("rotatorenmanschette", {"art": "op", "zeit": "unter-6w"}, "rechts")],
     "kh-schulterdruecken-einarmig", {"rechts": "ausblenden", "links": "ok"}),
    ("Rücken (keine Gliedmaße): keine Seitenwertung", [("bandscheibenvorfall-lws", {}, "rechts")], "kh-rudern-einarmig", {"keine_seiten": True}),
    ("Zwei Beschwerden, verschiedene Seiten: je Seite eine Einschränkung", [("sprunggelenk-fraktur", {"zeit": "6w-3m", "belastung": "keine"}, "rechts"),
                                                                          ("knie-arthrose", {}, "links")], "einbeinstand", {"rechts": "ausblenden"}),
]


def lauf_seiten(verbose=False):
    db = ce.laden()
    ex = {x["id"]: x for x in ce.lade_uebungen()}
    fehl = []
    for (name, aktiv, uid, soll) in B:
        r = ce.bewerte_alle(db, aktiv, [ex[uid]])[0]
        probleme = []
        if soll.get("keine_seiten") and "seiten" in r: probleme.append("sollte nicht seitenweise bewertet werden")
        for sd in ("links", "rechts"):
            if sd in soll:
                ist = r.get("seiten", {}).get(sd, {}).get("status")
                if ist != soll[sd]: probleme.append(f"{sd}: soll {soll[sd]}, ist {ist}")
        if "status" in soll and r["status"] != soll["status"]: probleme.append(f"status soll {soll['status']}, ist {r['status']}")
        if probleme: fehl.append((f"[Seiten] {name}", probleme, uid))
        elif verbose: print("ok  ", name)
    return len(B), fehl


def lauf(verbose=False):
    db = ce.laden()
    fehl, n = [], 0
    for (eingabe, pflicht, verboten, kw) in T:
        n += 1
        r = ce.erkenne(eingabe, db)
        ids = {x["id"] for x in r["treffer"]}
        probleme = []
        if not pflicht <= ids: probleme.append(f"fehlt {sorted(pflicht - ids)}")
        if ids & verboten: probleme.append(f"verboten {sorted(ids & verboten)}")
        if kw.get("genau") and ids: probleme.append(f"sollte nichts finden, fand {sorted(ids)}")
        if "nur" in kw and ids - set(kw["nur"]): probleme.append(f"Fehltreffer {sorted(ids - set(kw['nur']))}")
        if kw.get("meinst") and any(x["sicherheit"] != "niedrig" for x in r["treffer"]):
            probleme.append(f"nur „Meinst du“ erlaubt, fand sicher {[x['id'] for x in r['treffer'] if x['sicherheit'] != 'niedrig']}")
        by = {x["id"]: x for x in r["treffer"]}
        if kw.get("seite") and pflicht:
            sd = {by[i]["seite"] for i in pflicht if i in by}
            if kw["seite"] not in sd: probleme.append(f"Seite {kw['seite']} nicht erkannt ({sd})")
        for q, o in kw.get("vor", {}).items():
            if not any(by.get(i, {}).get("vorbelegung", {}).get(q) == o for i in pflicht): probleme.append(f"Vorbelegung {q}={o} fehlt")
        for cid_, sd in kw.get("seiten", {}).items():
            if by.get(cid_, {}).get("seite") != sd: probleme.append(f"Seite {cid_}: soll {sd}, ist {by.get(cid_, {}).get('seite')}")
        if "rf" in kw:
            for cid_ in pflicht:
                if by.get(cid_, {}).get("rueckfrage_seite") != kw["rf"]: probleme.append(f"rueckfrage_seite {cid_}: soll {kw['rf']}, ist {by.get(cid_, {}).get('rueckfrage_seite')}")
        wz = {w["id"] for w in r.get("warnzeichen", [])}
        if kw.get("warn") and not set(kw["warn"]) <= wz: probleme.append(f"Warnzeichen fehlt {sorted(set(kw['warn']) - wz)} (erkannt {sorted(wz)})")
        kw_ = kw.get("keinwarn")
        if kw_ is True and wz: probleme.append(f"unerwartete Warnzeichen {sorted(wz)}")
        elif isinstance(kw_, list) and wz & set(kw_): probleme.append(f"verbotene Warnzeichen {sorted(wz & set(kw_))}")
        for cid_, bz in kw.get("bezug", {}).items():
            if cid_ in by and by[cid_].get("bezug") != bz: probleme.append(f"bezug {cid_}: soll {bz}, ist {by[cid_].get('bezug')}")
            if cid_ in by and bz and by[cid_]["sicherheit"] != "niedrig": probleme.append(f"{cid_} mit bezug muss 'niedrig' sein")
        for cid_, fragen in kw.get("vor_nicht", {}).items():
            for q in fragen:
                if q in by.get(cid_, {}).get("vorbelegung", {}): probleme.append(f"{cid_}: Vorbelegung {q}={by[cid_]['vorbelegung'][q]} sollte fehlen")
        for cid_, soll in kw.get("vor_je", {}).items():
            for q, o in soll.items():
                if by.get(cid_, {}).get("vorbelegung", {}).get(q) != o: probleme.append(f"{cid_}: Vorbelegung {q} soll {o}, ist {by.get(cid_, {}).get('vorbelegung', {}).get(q)}")
        if kw.get("erster") and (not r["treffer"] or r["treffer"][0]["id"] != kw["erster"]): probleme.append(f"erster Treffer soll {kw['erster']} sein")
        if kw.get("wo") and not any(kw["wo"].lower() in (x["frage"] or "").lower() for x in r["rueckfragen_region"]): probleme.append(f"Rückfrage „{kw['wo']}“ fehlt ({[x['frage'] for x in r['rueckfragen_region']]})")
        if probleme:
            fehl.append((eingabe, probleme, [(x['id'], x['score']) for x in r["treffer"]]))
        elif verbose:
            print("ok  ", eingabe, [(x['id'], x['score']) for x in r["treffer"]])
    # testfaelle je Beschwerde
    nt = 0
    for c in db["conditions"]:
        for tf in c["testfaelle"]:
            nt += 1
            ids = {x["id"] for x in ce.erkenne(tf["eingabe"], db)["treffer"]}
            ok = (c["id"] in ids) == tf["erwartet"]
            if not ok:
                fehl.append((f"[{c['id']}] {tf['eingabe']}", [f"erwartet={tf['erwartet']}"], sorted(ids)))
    return n, nt, fehl


def lauf_laufzeit(verbose=False):
    """A4.1: Worst-Case-Eingaben (<= 200 Zeichen) < 150 ms; Eingabe wird nach 200 Zeichen abgeschnitten."""
    import random, time
    db = ce.laden()
    r = random.Random(7)
    zuf = lambda al, n: "".join(r.choice(al) for _ in range(n))
    faelle = {"ein Wort 2000": "x" * 2000, "5x40": ("a" * 40 + " ") * 5, "Zufall 5x40": " ".join(zuf("enrstiglk", 40) for _ in range(5)),
              "viele Fachwörter": "kniearthrose rueckenschmerz " * 10, "Tippfehler": "kneearthrose kreuzbandris " * 8,
              "Kompositum": "knieschmerzenx " * 14, "Kurzwörter": "ab " * 66, "Unicode": "ä" * 60 + "\ufdfa" * 60 + "😀" * 40 + "ﬁ" * 40, "Trenner": ",und" * 50}   # Warnzeichen-/Fremdbezug-Flut nur im TS-Test (Python-Referenz ist ~50x langsamer als die App)
    faktor = max(1.0, float(os.environ.get("ZEIT_FAKTOR") or 1))   # wie web/core/tests/harness.ts: CI setzt 2
    fehl = []
    for name, text in faelle.items():
        zs = []
        for _ in range(3):
            t0 = time.perf_counter(); ce.erkenne(text[:200], db); zs.append((time.perf_counter() - t0) * 1000)
        zs.sort()
        if verbose: print(f"  Laufzeit {name}: {zs[1]:.1f} ms")
        if zs[1] >= 150 * faktor: fehl.append((f"Laufzeit {name}", [f"{zs[1]:.0f} ms >= {150 * faktor:.0f} ms"], []))
    vorn = "Kniearthrose links, "
    if "asthma" in {x["id"] for x in ce.erkenne(vorn + " " * (200 - len(vorn)) + "Asthma", db)["treffer"]}:
        fehl.append(("Abschneiden nach 200 Zeichen", ["Treffer hinter Zeichen 200"], []))
    a = ce.erkenne(vorn + "q" * 5000, db); b = ce.erkenne((vorn + "q" * 5000)[:200], db)
    if a != b: fehl.append(("Abschneiden nach 200 Zeichen", ["Ergebnis ungleich"], []))
    return len(faelle) + 2, fehl


if __name__ == "__main__":
    n, nt, fehl = lauf("-v" in sys.argv)
    nl, fl = lauf_laufzeit("-v" in sys.argv)
    fehl += fl
    nb, fb = lauf_seiten("-v" in sys.argv)
    fehl += fb
    for e, p, ids in fehl:
        print("FEHLER:", e, "->", "; ".join(p), "| erkannt:", ids)
    print(f"{n} Freitext-Eingaben ({sum(1 for x in T if 'seite' in x[3] or 'seiten' in x[3] or 'rf' in x[3])} mit Seiten, {len(OPUS)} Opus-Sätze 02.01.2027, "
          f"{sum(1 for x in T if 'warn' in x[3])} mit Warnzeichen) + {nb} Seiten-Bewertungen + {nt} testfaelle aus conditions.json, {len(fehl)} Fehler")
    sys.exit(1 if fehl else 0)
