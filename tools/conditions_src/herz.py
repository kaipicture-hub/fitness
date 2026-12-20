from .h import *

H_HERZ = H(
    pa=("Gleichmäßig weiteratmen (beim Anstrengen ausatmen), nicht pressen, Sätze nicht bis zum Muskelversagen.", "Schwere Lasten mit Pressatmung treiben den Blutdruck stark hoch."),
    ina=("Moderat bleiben – du solltest noch sprechen können; längere Pausen einplanen.", "Sehr intensive Belastung und Intervalle sind aktuell nicht empfohlen."),
    kt=("Kopf unter Herzhöhe: kurz halten und langsam aufrichten.", "Längere Kopf-tief-Positionen sind aktuell nicht empfohlen."),
    bd=("Druck im Bauchraum: gleichmäßig atmen, nicht pressen.", "Starker Druck im Bauchraum ist aktuell nicht empfohlen."),
    bs=("Gleichgewicht gefordert: neben Wand oder Stuhl üben.", "Sturzrisiko aktuell zu hoch."),
    sue=("Arm auf der Seite des Geräts nicht über Schulterhöhe heben.", "Arme über Kopf sind kurz nach dem Einsetzen des Geräts nicht erlaubt."),
    sen=("Arm auf der Seite des Geräts nicht weit nach hinten oder zur Seite führen.", "Weite Ausholbewegungen des Arms sind kurz nach dem Einsetzen des Geräts nicht erlaubt."),
    asz=("Nicht kräftig auf die Arme stützen, solange die Wunde heilt.", "Stütz auf den Armen ist kurz nach dem Einsetzen des Geräts nicht erlaubt."),
    gr=("Nur leichte Gewichte halten, nichts Schweres heben oder ziehen.", "Schweres Heben, Ziehen und Tragen ist kurz nach dem Einsetzen des Geräts nicht erlaubt."),
)

# „vor/seit … Tagen“ oder „vor/seit 1–6 Wochen“ (Vorbelegung: frisch eingesetztes Gerät)
ZEIT_6W = r"(vor|seit) ((\d+|ein\w*|zwei|drei|vier|fuenf|sechs|sieben|acht|zehn|zwoelf|vierzehn) tag\w*|([1-6]|ein\w*|zwei|drei|vier|fuenf|sechs) woche\w*)\b"

WARN_HERZ = ["Brustschmerz, Engegefühl, Druck auf der Brust oder Schmerz in Arm, Kiefer oder Rücken auftritt (bei anhaltenden Beschwerden: Notruf 112)",
             "Atemnot, Herzrasen, Herzstolpern oder Schwindel mit Ohnmachtsgefühl auftreten", "Sehstörungen, starke Kopfschmerzen oder kalter Schweiß auftreten"]

# ----------------------------------------------------------------------------------------------------------------
BLUTHOCHDRUCK = C(
    "bluthochdruck", "Bluthochdruck (Hypertonie)", "Bluthochdruck", "erkrankung", ["herz-kreislauf"], seiten=False,
    phrasen=["bluthochdruck", "hypertonie", "hypertension", "hoher blutdruck", "blutdruck zu hoch", "blutdruck ist hoch", "erhoehter blutdruck", "arterielle hypertonie", "blutdruck erhoeht",
             "hochdruck", "hypertonus", "essentielle hypertonie", "blutdruckmedikamente", "blutdrucktabletten", "blutdrucksenker", "antihypertensiva", "betablocker", "hypertensiv"],
    umgang=["hab hohen blutdruck", "nehm blutdrucktabletten", "blutdruck ist zu hoch", "blutdruck spinnt", "habe hohen blutdruck", "bluthochdruck seit jahren"],
    nicht=["khk", "herz-kreislauf-sonstiges"],
    fragen=[
        Q("werte", "Wie hoch ist dein Blutdruck in Ruhe meistens (unter Behandlung)?", ["unter-140|Unter 140/90", "140-159|140–159 / 90–99", "160-179|160–179 / 100–109", "ab-180|180/110 oder höher", "unklar|Weiß ich nicht|u"], "unklar"),
        Q("eingestellt", "Ist dein Blutdruck gut eingestellt (mit oder ohne Medikamente)?", ["ja|Ja", "teilweise|Teilweise", "unklar|Weiß ich nicht|u"], "unklar",
          text=[(r"(?<!nicht )gut eingestellt", "ja"), (r"nicht (gut|richtig) eingestellt|schlecht eingestellt|schwankt", "teilweise")]),
        Q("betablocker", "Nimmst du Betablocker?", ["ja|Ja", "nein|Nein", "unklar|Weiß ich nicht|u"], "unklar", text=[(r"betablocker|metoprolol|bisoprolol|nebivolol|carvedilol", "ja")]),
    ],
    basis=G(pa=(1, 3), ina=(3, None), kt=(2, 3)),
    regeln=[
        R("gut-eingestellt", {"werte": ["unter-140"], "eingestellt": ["ja"]}, G(pa=(2, None), ina=(3, None), kt=(3, None)), modus="ersetzen"),
        R("erhoeht", {"werte": ["160-179", "unklar"]}, G(pa=(1, 2), ina=(None, 3), kt=(1, 2))),
        R("schlecht-eingestellt", {"eingestellt": ["teilweise", "unklar"]}, G(pa=(1, 3), ina=(3, None))),
        R("sehr-hoch", {"werte": ["ab-180"]}, G(pa=(None, 1), ina=(2, 3), kt=(None, 1)),
          banner=("stopp", "Bei Ruhewerten ab 180/110 bitte erst ärztlich abklären, bevor du trainierst. Wir zeigen dir bis dahin nur sanfte Übungen.")),
        R("betablocker", {"betablocker": ["ja"]}, banner=("info", "Mit Betablockern steigt dein Puls weniger. Richte die Intensität nach deinem Anstrengungsgefühl (z. B. „kann noch sprechen“), nicht nach Pulszonen.")),
    ],
    hinweise=pick(H_HERZ, "pa", "ina", "kt"),
    empf=[E("gehen", "Regelmäßiges zügiges Gehen kann den Blutdruck senken.", "ok", {"werte": ["ab-180"]}),
          E("ergometer", "Moderates Radfahren ist ideal für Ausdauer bei Bluthochdruck.", "ok", {"werte": ["ab-180", "160-179", "unklar"]}),
          E("nordic-walking", "Ausdauer mit Ganzkörperbewegung, gut dosierbar.", "ok", {"werte": ["ab-180"]}),
          E("schwimmen-kraul", "Gelenkschonendes Ausdauertraining.", "vorsicht")],
    warn=WARN_HERZ,
    info="Ausdauer- und moderates Krafttraining helfen bei Bluthochdruck. Kritisch sind Pressatmung, sehr hohe Intensität und lange Kopf-tief-Positionen. Sprich dein Training mit deiner Ärztin ab.",
    tests=T(("hoher Blutdruck", True), ("bluthochdruk", True), ("Hypertonie, nehme Bisoprolol", True), ("blutdrucktabletten", True), ("kein Bluthochdruck", False), ("Blutdruck normal", False), ("keine hypertonie", False), ("Kniearthrose", False)),
    antworten={"typisch": {"werte": "unter-140", "eingestellt": "ja", "betablocker": "nein"},
               "mild": {"werte": "unter-140", "eingestellt": "ja", "betablocker": "nein"},
               "mittel": {"werte": "140-159", "eingestellt": "teilweise", "betablocker": "nein"},
               "streng": {"werte": "ab-180", "eingestellt": "teilweise", "betablocker": "ja"}})

# ----------------------------------------------------------------------------------------------------------------
KHK = C(
    "khk", "KHK / nach Herzinfarkt", "KHK / Herzinfarkt", "erkrankung", ["herz-kreislauf"], seiten=False,
    phrasen=["khk", "koronare herzkrankheit", "herzinfarkt", "herzinfarkt gehabt", "myokardinfarkt", "stent", "herzstent", "bypass", "bypass op", "herzbypass", "herz op", "herzkatheter", "herzkranzgefaesse",
             "koronarsklerose", "koronare herzerkrankung", "koronare herzerkrankungen", "koronare herzkrankheiten", "angina pectoris", "herzkranzgefaessverengung", "ptca", "herzreha", "herzsport", "stents im herzen", "verengte herzkranzgefaesse", "herzklappen op"],
    umgang=["ich hatte einen herzinfarkt", "stent im herz", "bypass bekommen", "herz op gehabt", "herz ist operiert", "engegefuehl in der brust bei anstrengung", "herzprobleme nach infarkt"],
    nicht=["bluthochdruck", "herz-kreislauf-sonstiges"],
    fragen=[
        Q("freigabe", "Hast du eine ärztliche Freigabe fürs Training?", ["ja|Ja, mit Vorgaben zur Belastung", "nein|Nein, noch nicht", "unklar|Weiß ich nicht|u"], "unklar",
          hilfe="Bei KHK gehört eine Freigabe (oft nach Belastungs-EKG oder Reha) dazu. Ohne sie bitte erst die Ärztin oder den Arzt fragen."),
        Q("ereignis", "Wie lange ist der Herzinfarkt bzw. die Stent-/Bypass-OP her?", ["unter-3m|Weniger als 3 Monate", "3-12m|3 bis 12 Monate", "ueber-1j|Mehr als ein Jahr", "keines|Kein Ereignis, nur Diagnose"], "unter-3m", text=[(r"(vor|seit) (\d+|zwei|drei|vier|fuenf|sechs|mehreren|vielen) jahren?|letztes jahr|\b(19\d\d|20[01]\d|202[0-4])\b", "ueber-1j"),
                (r"(vor|seit) ([3-9]|1[01]|drei|vier|fuenf|sechs|sieben|acht|neun|zehn|elf) monaten?", "3-12m"),
                (r"(vor|seit) (\d+|ein\w*|zwei|drei|vier|fuenf|sechs|sieben|acht|zehn|zwoelf) (tag|tagen|woche|wochen)\b|(vor|seit) (1|2|ein\w*|zwei) monaten?", "unter-3m")]),
        Q("brustbein", "Wurde dabei das Brustbein durchtrennt (z. B. Bypass- oder Herzklappen-OP)?", ["nein|Nein (Stent, Katheter oder keine OP)", "ja|Ja", "unklar|Weiß ich nicht|u"], "unklar",
          hilfe="Nach einer Operation mit durchtrenntem Brustbein muss der Knochen etwa 6–12 Wochen heilen: kein kräftiges Stützen, Drücken, Ziehen oder schweres Heben mit den Armen.",
          wenn={"ereignis": ["unter-3m"]}, text=[(r"stent|katheter|ptca", "nein"), (r"bypass|herzklappe|klappen ?op|sternotomie|brustbein|offene\w* herz", "ja")]),
        Q("angina", "Hast du bei Anstrengung Brustschmerz, Enge oder ungewöhnliche Atemnot?", ["nie|Nie", "manchmal|Manchmal", "oft|Oft"], "manchmal"),
        Q("belastbar", "Wie belastbar bist du laut Arzt oder Belastungs-EKG?", ["gut|Gut (fast wie gesund)", "maessig|Mäßig", "gering|Gering (schnell erschöpft)", "unklar|Weiß ich nicht|u"], "unklar"),
        Q("betablocker", "Nimmst du Betablocker?", ["ja|Ja", "nein|Nein", "unklar|Weiß ich nicht|u"], "unklar", text=[(r"betablocker|metoprolol|bisoprolol|nebivolol|carvedilol", "ja")]),
    ],
    basis=G(pa=(1, 2), ina=(2, 3), kt=(1, 2)),
    regeln=[
        R("freigabe-ja", {"freigabe": ["ja"]}, G(pa=(1, 3), ina=(3, None), kt=(2, 3)), modus="ersetzen"),
        R("frei-gut", {"freigabe": ["ja"], "angina": ["nie"], "belastbar": ["gut"], "ereignis": ["ueber-1j", "keines"]}, G(pa=(2, 3), ina=(3, None), kt=(2, 3)), modus="ersetzen"),
        R("freigabe-nein", {"freigabe": ["nein"]}, G(pa=(None, 1), ina=(None, 2), kt=(None, 1), bd=(2, 3)),
          banner=("stopp", "Bei Herzerkrankung bitte erst ärztlich freigeben lassen, bevor du trainierst. Bis dahin zeigen wir nur sehr sanfte Übungen.")),
        R("freigabe-unklar", {"freigabe": ["unklar"]}, banner=("warnung", "Ohne ärztliche Freigabe bleibt die App bei Herzerkrankungen vorsichtig. Frag deine Ärztin nach deiner Belastungsgrenze.")),
        R("ereignis-frisch", {"ereignis": ["unter-3m"]}, G(pa=(None, 1), ina=(2, 3), kt=(1, 2), bd=(2, 3)),
          banner=("warnung", "In den ersten Monaten nach einem Herzereignis gilt der Plan deiner Reha oder Kardiologie. Die App ergänzt ihn nur.")),
        # Opus 04.12.2026: Sternotomie – Stütz, Drücken/Ziehen, Arme über Kopf und schwere Lasten an den Armen meiden
        R("brustbein", {"brustbein": ["ja", "unklar"]}, G(asz=(1, 2), sue=(1, 2), sen=(1, 2), sha=(2, 3), gr=(2, 3), bol=(2, 3)),
          banner=("warnung", "Nach einer Operation mit durchtrenntem Brustbein gilt in den ersten Wochen: nicht kräftig auf die Arme stützen, nichts Schweres heben, drücken oder ziehen. Es gelten die Vorgaben deiner Klinik oder Herz-Reha."),
          sperre=[{"typ": ["kraft", "hiit"], "muskel": ["brust", "schulter-vorne", "schulter-seite", "schulter-hinten", "latissimus", "oberer-ruecken", "trizeps"], "status": "vorsicht"}]),
        R("angina-manchmal", {"angina": ["manchmal"]}, G(pa=(1, 2), ina=(2, 3), kt=(1, 2))),
        R("angina-oft", {"angina": ["oft"]}, G(pa=(None, 1), ina=(None, 2), kt=(None, 1), bd=(2, 3)),
          banner=("stopp", "Brustschmerz oder Enge bei Anstrengung bitte zeitnah ärztlich abklären. Bis dahin nur sehr sanfte Bewegung.")),
        R("belastbar-gering", {"belastbar": ["gering"]}, G(ina=(2, 3), pa=(1, 2), kt=(1, 2))),
        R("belastbar-maessig", {"belastbar": ["maessig", "unklar"]}, G(ina=(3, None), pa=(1, 3))),
        R("betablocker", {"betablocker": ["ja"]}, banner=("info", "Mit Betablockern steigt dein Puls weniger. Richte die Intensität nach deinem Anstrengungsgefühl (z. B. „kann noch sprechen“), nicht nach Pulszonen.")),
    ],
    hinweise={**pick(H_HERZ, "pa", "ina", "kt", "bd", "sue", "sen", "asz", "gr"),
              **H(sha=("Arme nicht kräftig vor der Brust zusammenführen.", "Querzug vor der Brust belastet das heilende Brustbein."),
                  bol=("Beim Aufstehen vom Boden nicht kräftig mit den Armen abdrücken.", "Häufiges Hinlegen und Aufstehen mit Armeinsatz ist aktuell nicht empfohlen."))},
    empf=[E("gehen", "Zügiges Gehen ist die Grundlage des Herztrainings – im Bereich, den deine Ärztin freigibt.", "vorsicht"),
          E("ergometer", "Radfahren lässt sich sehr gut dosieren – Puls und Belastung nach Vorgabe der Reha.", "vorsicht", {"freigabe": ["nein"]}),
          E("zwerchfellatmung", "Ruhige Atemübung zur Erholung.", "ok"),
          E("nordic-walking", "Gut dosierbare Ausdauer mit Ganzkörperbewegung.", "vorsicht")],
    warn=WARN_HERZ + ["der Puls in Ruhe plötzlich auffällig hoch oder unregelmäßig ist"],
    info="Bei koronarer Herzkrankheit ist Training sehr sinnvoll – aber nur mit ärztlicher Freigabe und in dosierter Intensität. Kritisch sind Pressatmung, Intervalle und sehr hohe Lasten. Halte dich an die Vorgaben von Kardiologie oder Herzgruppe.",
    tests=T(("KHK", True), ("herzinfarkt 2021", True), ("stent im herz", True), ("koronare herzkrankheit", True), ("bypass op", True), ("koronare herzkrankhet", True), ("kein herzinfarkt", False), ("Bluthochdruck", False), ("Kniearthrose", False)),
    antworten={"typisch": {"freigabe": "ja", "ereignis": "ueber-1j", "angina": "nie", "belastbar": "gut", "betablocker": "ja"},
               "mild": {"freigabe": "ja", "ereignis": "ueber-1j", "angina": "nie", "belastbar": "gut", "betablocker": "nein"},
               "mittel": {"freigabe": "ja", "ereignis": "3-12m", "angina": "manchmal", "belastbar": "maessig", "betablocker": "ja"},
               "bypass-frisch": {"freigabe": "ja", "ereignis": "unter-3m", "brustbein": "ja", "angina": "nie", "belastbar": "maessig", "betablocker": "ja"},
               "stent-frisch": {"freigabe": "ja", "ereignis": "unter-3m", "brustbein": "nein", "angina": "nie", "belastbar": "maessig", "betablocker": "ja"},
               "streng": {"freigabe": "nein", "ereignis": "unter-3m", "angina": "oft", "belastbar": "gering", "betablocker": "ja"}})

# ----------------------------------------------------------------------------------------------------------------
HERZ_SONST = C(
    "herz-kreislauf-sonstiges", "Herz-/Kreislaufbeschwerden (allgemein)", "Herz / Kreislauf", "zustand", ["herz-kreislauf"], seiten=False,
    phrasen=["herzprobleme", "herzbeschwerden", "herzerkrankung", "herzerkrankungen", "herzkrankheit", "herzkrankheiten", "herzkrank", "herzerkrankt", "herzleiden", "herzschaden", "herzpatient", "herzpatientin", "herzschwaeche", "herzinsuffizienz", "herzrhythmusstoerung", "herzrhythmusstoerungen", "vorhofflimmern", "herzrasen", "herzstolpern", "extrasystolen",
             "niedriger blutdruck", "hypotonie", "kreislaufprobleme", "kreislaufbeschwerden", "kreislaufschwaeche", "herzklappenfehler", "herzklappe", "herzklappen", "herzklappenerkrankung", "herzmuskelentzuendung", "myokarditis", "herz kreislauf", "herzschrittmacher",
             "schrittmacher", "kardiomyopathie", "herzfehler", "pfo", "marcumar", "kreislauf"],
    umgang=["herz macht probleme", "herz stolpert", "mein herz rast", "kreislauf macht schlapp", "mir wird schnell schwarz vor augen", "kreislauf kippt", "herz schwach", "hab was am herzen", "habe was am herzen", "hab es am herzen", "habe es am herzen", "herz nicht ganz gesund"],
    nicht=["khk", "bluthochdruck"],
    fragen=[
        Q("art", "Was trifft am ehesten zu?", ["rhythmus|Herzrhythmus (Vorhofflimmern, Stolpern, Schrittmacher)", "schwaeche|Herzschwäche oder Herzfehler", "niedrig|Niedriger Blutdruck, Kreislaufschwäche", "unklar|Weiß ich nicht|u"], "unklar"),
        Q("freigabe", "Hast du eine ärztliche Freigabe fürs Training?", ["ja|Ja, mit Vorgaben zur Belastung", "nein|Nein, noch nicht", "unklar|Weiß ich nicht|u"], "unklar"),
        Q("beschwerden", "Hast du bei Anstrengung Beschwerden (Brustschmerz, Atemnot, Schwindel, Herzrasen)?", ["nie|Nie", "manchmal|Manchmal", "oft|Oft"], "manchmal"),
        Q("geraet", "Wurde dir in den letzten 6 Wochen ein Herzschrittmacher oder Defibrillator eingesetzt?", ["nein|Nein", "ja|Ja", "unklar|Weiß ich nicht|u"], "unklar",
          hilfe="In den ersten Wochen darf der Arm auf der Seite des Geräts meist nicht über Schulterhöhe und nicht schwer belastet werden, damit die Kabel einwachsen.",
          wenn={"art": ["rhythmus", "schwaeche", "unklar"]},
          text=[(r"(schrittmacher|defibrillator|\bdefi\b|\bicd\b)\w*.{0,25}" + ZEIT_6W, "ja"), (ZEIT_6W + r".{0,25}(schrittmacher|defibrillator|\bdefi\b|\bicd\b)", "ja")]),
    ],
    basis=G(pa=(1, 3), ina=(2, 3), kt=(1, 2)),
    regeln=[
        R("frei", {"freigabe": ["ja"], "beschwerden": ["nie"]}, G(pa=(2, None), ina=(3, None), kt=(2, 3)), modus="ersetzen"),
        R("freigabe-nein", {"freigabe": ["nein"]}, G(pa=(None, 1), ina=(None, 2), kt=(None, 1)),
          banner=("stopp", "Bei Herz- oder Kreislauferkrankungen bitte erst ärztlich freigeben lassen, bevor du trainierst. Bis dahin zeigen wir nur sehr sanfte Übungen.")),
        R("freigabe-unklar", {"freigabe": ["unklar"]}, banner=("warnung", "Ohne ärztliche Freigabe bleibt die App bei Herz- oder Kreislaufbeschwerden vorsichtig.")),
        R("beschwerden-manchmal", {"beschwerden": ["manchmal"]}, G(pa=(1, 2), ina=(2, 3), kt=(1, 2))),
        R("beschwerden-oft", {"beschwerden": ["oft"]}, G(pa=(None, 1), ina=(None, 2), kt=(None, 1)),
          banner=("stopp", "Beschwerden bei Anstrengung bitte zeitnah ärztlich abklären. Bis dahin nur sehr sanfte Bewegung.")),
        R("niedrig", {"art": ["niedrig"]}, G(kt=(1, 2), bd=(3, None), bs=(2, 3))),
        R("schwaeche", {"art": ["schwaeche", "unklar"]}, G(pa=(None, 1), ina=(2, 3))),
        R("geraet-frisch", {"geraet": ["ja", "unklar"]}, G(sue=(1, 2), sen=(1, 2), asz=(2, 3), gr=(2, 3), pa=(1, 2)),
          banner=("warnung", "Frisch eingesetzter Schrittmacher oder Defibrillator: Arm auf der Seite des Geräts etwa 4–6 Wochen nicht über Schulterhöhe heben und nicht schwer belasten. Es gelten die Vorgaben deiner Klinik.")),
    ],
    hinweise=pick(H_HERZ, "pa", "ina", "kt", "bd", "bs", "sue", "sen", "asz", "gr"),
    empf=[E("gehen", "Gehen ist die Grundlage – in dem Tempo, das deine Ärztin freigibt.", "vorsicht"), E("zwerchfellatmung", "Ruhige Atemübung zur Erholung.", "ok"), E("ergometer", "Gut dosierbar – Belastung nach Vorgabe deiner Ärztin.", "vorsicht")],
    warn=WARN_HERZ + ["der Puls in Ruhe oder bei leichter Belastung plötzlich auffällig hoch oder unregelmäßig ist"],
    info="Diese Auffang-Beschwerde greift bei Herz- oder Kreislaufbeschwerden ohne genaue Diagnose. Die App meidet Pressatmung, hohe Intensität und lange Kopf-tief-Positionen, bis du Freigabe und Belastungsgrenzen kennst.",
    tests=T(("herzprobleme", True), ("vorhofflimmern", True), ("niedriger blutdruck", True), ("herzschwäche", True), ("herzschrittmacher", True), ("Herzschrittmacher seit 2 Wochen", True), ("Herzerkrankung", True), ("herzkrank", True), ("Herzleiden", True), ("kein herzproblem", False), ("Rückenschmerzen", False)),
    antworten={"typisch": {"art": "rhythmus", "freigabe": "ja", "beschwerden": "nie", "geraet": "nein"},
               "schrittmacher-frisch": {"art": "rhythmus", "freigabe": "ja", "beschwerden": "nie", "geraet": "ja"},
               "mild": {"art": "niedrig", "freigabe": "ja", "beschwerden": "nie"},
               "streng": {"art": "schwaeche", "freigabe": "nein", "beschwerden": "oft"}})

HERZ = [BLUTHOCHDRUCK, KHK, HERZ_SONST]
