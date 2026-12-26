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
              "Kompositum": "knieschmerzenx " * 14, "Kurzwörter": "ab " * 66, "Unicode": "ä" * 60 + "\ufdfa" * 60 + "😀" * 40 + "ﬁ" * 40, "Trenner": ",und" * 50}
    fehl = []
    for name, text in faelle.items():
        zs = []
        for _ in range(3):
            t0 = time.perf_counter(); ce.erkenne(text[:200], db); zs.append((time.perf_counter() - t0) * 1000)
        zs.sort()
        if verbose: print(f"  Laufzeit {name}: {zs[1]:.1f} ms")
        if zs[1] >= 150: fehl.append((f"Laufzeit {name}", [f"{zs[1]:.0f} ms >= 150 ms"], []))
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
    print(f"{n} Freitext-Eingaben ({sum(1 for x in T if 'seite' in x[3] or 'seiten' in x[3] or 'rf' in x[3])} mit Seiten) + {nb} Seiten-Bewertungen + {nt} testfaelle aus conditions.json, {len(fehl)} Fehler")
    sys.exit(1 if fehl else 0)
