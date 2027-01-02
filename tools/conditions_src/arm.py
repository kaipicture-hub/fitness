from .h import *
from .knie import JAHR_TEXT

H_ARM = H(
    gr=("Griff entlasten: Zughilfen (Gurte) oder dickere Griffe nutzen, Gewicht reduzieren.", "Die Griffbelastung ist aktuell zu hoch – nimm die Alternative."),
    el=("Ellbogen: leichtere Last, kontrolliert, nicht endgradig strecken, Handgelenk gerade halten.", "Die Ellbogenlast ist aktuell zu hoch."),
    hgs=("Handgelenk entlasten: auf Fäusten, Griffen oder Hantelgriffen stützen, Hände erhöht oder auf den Knien beginnen.", "Stütz auf den Händen ist aktuell zu viel."),
    asz=("Stütz auf den Armen: erhöht (Wand, Bank) oder auf den Knien beginnen.", "Stütz auf den Armen ist aktuell zu viel."),
    sue=("Arme über Kopf: leichtere Last, nur bis zur schmerzfreien Höhe.", "Arbeit über Kopf ist aktuell zu viel."),
    pa=("Gleichmäßig weiteratmen, nicht pressen.", "Schwere Lasten mit Pressatmung sind aktuell nicht empfohlen."),
)

# ----------------------------------------------------------------------------------------------------------------
TENNISARM = C(
    "tennis-golferarm", "Tennisarm / Golferarm (Ellbogenschmerz)", "Tennis-/Golferarm", "erkrankung", ["ellbogen"], seiten=True,
    phrasen=["tennisarm", "golferarm", "tennisellbogen", "golferellbogen", "tennisellenbogen", "golferellenbogen", "epikondylitis", "epicondylitis", "epicondylitis lateralis", "epicondylitis medialis",
             "epikondylopathie", "epicondylopathie", "mausarm", "ellbogenschmerzen", "ellenbogenschmerzen", "ellbogen schmerzen", "ellbogen tut weh", "ellenbogen tut weh", "ellbogenentzuendung",
             "ellenbogenentzuendung", "ellbogen reizung", "sehnenansatz ellbogen", "bizepssehne ellbogen", "trizepssehne ellbogen", "ellbogenarthrose", "ellenbogenarthrose", "schleimbeutel ellbogen",
             "tennis elbow", "golfer elbow", "golfers elbow"],
    umgang=["ellbogen schmerzt", "ellenbogen schmerzt", "ellbogen aussen tut weh", "ellbogen innen tut weh", "schmerz am ellenbogen beim greifen", "ellbogen ziept", "unterarm schmerzt am ellbogen", "kaffeetasse heben tut weh am ellbogen"],
    nicht=["handgelenk", "karpaltunnel"],
    fragen=[
        Q("seite", "Wo sitzt der Schmerz am Ellbogen?", ["aussen|Außen (Tennisarm)", "innen|Innen (Golferarm)", "hinten|Hinten oder oben (Trizeps)", "unklar|Weiß ich nicht|u"], "unklar"),
        Q("staerke", "Wie stark sind die Schmerzen bei Belastung?", ["gering|Gering (bis 3 von 10)", "mittel|Mittel (4–6)", "stark|Stark (7 oder mehr)"], "mittel"),
        Q("dauer", "Seit wann bestehen die Beschwerden?", ["unter-6w|Unter 6 Wochen", "ueber-6w|Länger als 6 Wochen"], "unter-6w"),
        Q("greifen", "Tut Greifen (z. B. Kaffeetasse heben, Händeschütteln) weh?", ["nein|Nein", "etwas|Etwas", "ja|Ja, deutlich"], "etwas"),
    ],
    basis=G(gr=(2, 3), el=(2, 3), hgs=(3, None), asz=(3, None)),
    regeln=[
        R("gering", {"staerke": ["gering"], "greifen": ["nein"]}, G(gr=(3, None), el=(3, None), hgs=(None, None)), modus="ersetzen"),
        R("greifen-etwas", {"greifen": ["etwas", "ja"]}, G(gr=(2, 3), el=(2, 3))),
        R("greifen-ja", {"greifen": ["ja"]}, G(gr=(1, 3), el=(1, 3), hgs=(2, 3))),
        R("stark", {"staerke": ["stark"]}, G(gr=(1, 2), el=(1, 3), hgs=(2, 3), asz=(3, None)),
          banner=("warnung", "Bei starken Schmerzen die Sehnen schonen: Greifen und Zug reduzieren und die Beschwerden physiotherapeutisch abklären lassen.")),
        R("akut", {"dauer": ["unter-6w"]}, G(gr=(2, 3), el=(2, 3))),
        R("hinten", {"seite": ["hinten"]}, G(el=(2, 3), asz=(3, None))),
    ],
    hinweise=pick(H_ARM, "gr", "el", "hgs", "asz"),
    empf=[E("kh-handgelenk-strecken", "Langsames, kontrolliertes Handgelenk-Strecken mit leichter Hantel ist ein bewährter Reiz für Tennisarm – im schmerzarmen Bereich.", "vorsicht", {"seite": ["innen"]}),
          E("kh-handgelenk-curl", "Langsames Handgelenk-Beugen mit leichter Hantel ist ein bewährter Reiz für Golferarm – im schmerzarmen Bereich.", "vorsicht", {"seite": ["aussen"]}),
          E("handgelenk-dehnung", "Sanftes Dehnen der Unterarmmuskeln.", "ok"),
          E("band-fingerstrecken", "Gleicht die Greifkraft aus und entlastet die Sehnen.", "ok"),
          E("handtuch-auswringen", "Leichte Griffkräftigung – nur im schmerzarmen Bereich.", "vorsicht")],
    warn=["die Schmerzen nachts oder in Ruhe zunehmen", "Taubheit, Kribbeln oder Kraftverlust in Hand oder Fingern auftreten", "der Ellbogen deutlich anschwillt, heiß oder gerötet ist", "der Ellbogen nach einem Sturz stark schmerzt oder sich nicht mehr strecken lässt"],
    info="Beim Tennis- oder Golferarm sind die Sehnenansätze am Ellbogen gereizt. Kritisch sind kräftiger Griff, Zug mit schwerer Last (Klimmzug, Rudern, Kreuzheben) und Ellbogenlast. Zughilfen und angepasste Last helfen.",
    tests=T(("Tennisarm", True), ("golferarm rechts", True), ("ellenbogen schmerzen", True), ("epikondylitis", True), ("ellbogen tut weh", True), ("mausarm", True), ("kein tennisarm", False), ("Handgelenk gebrochen", False), ("Kniearthrose", False)),
    antworten={"typisch": {"seite": "aussen", "staerke": "mittel", "dauer": "ueber-6w", "greifen": "etwas"},
               "mild": {"seite": "aussen", "staerke": "gering", "dauer": "ueber-6w", "greifen": "nein"},
               "streng": {"seite": "innen", "staerke": "stark", "dauer": "unter-6w", "greifen": "ja"}})

# ----------------------------------------------------------------------------------------------------------------
KARPAL = C(
    "karpaltunnel", "Karpaltunnelsyndrom", "Karpaltunnel", "erkrankung", ["handgelenk", "hand"], seiten=True,
    phrasen=["karpaltunnel", "karpaltunnelsyndrom", "carpaltunnel", "carpaltunnelsyndrom", "karpaltunnel op", "karpaltunnelspaltung", "mediankompression", "nervus medianus", "medianuskompression",
             "kts", "ckts", "karpaltunnel syndrom", "karpaltunnelsyndrom op", "karpaltunnel kribbeln", "carpal tunnel", "karpal tunnel"],
    umgang=["finger schlafen ein", "hand schlaeft", "haende schlafen", "finger schlafen", "finger schlafen nachts ein", "haende schlafen ein", "haende schlafen nachts ein", "hand schlaeft nachts ein", "finger sind eingeschlafen", "haende schlafen nachts ein", "kribbeln in den fingern", "taubheit in daumen und zeigefinger", "hand eingeschlafen nachts", "kribbeln in der hand", "finger kribbeln nachts", "hand schlaeft ein beim radfahren",
           "schlafen mir die finger ein", "schlafen mir nachts die finger ein", "schlafen die finger ein", "schlafen nachts die finger ein", "schlafen mir die haende ein"],
    nicht=["handgelenk", "tennis-golferarm", "bandscheibenvorfall-hws"],
    fragen=[
        Q("symptome", "Was trifft zu?", ["kribbeln|Nachts oder morgens Kribbeln/Einschlafen der Finger", "taub|Dauerhafte Taubheit oder Schmerzen in der Hand", "kraft|Kraftverlust oder Muskelschwund am Daumenballen", "unklar|Weiß ich nicht|u"], "taub"),
        Q("op", "Wurde der Karpaltunnel operiert?", ["nein|Nein", "ja-frisch|Ja, vor weniger als 3 Monaten", "ja-spaet|Ja, vor mehr als 3 Monaten"], "ja-frisch", text=[(r"\bop\b|operiert|spaltung", "ja-spaet")]),
        Q("schiene", "Trägst du nachts oder bei Belastung eine Schiene?", ["nein|Nein", "ja|Ja"], "nein"),
        Q("staerke", "Wie stark sind die Beschwerden bei Belastung?", ["gering|Gering", "mittel|Mittel", "stark|Stark"], "mittel"),
    ],
    basis=G(hgs=(2, 3), gr=(3, None), asz=(3, None)),
    regeln=[
        R("gering", {"symptome": ["kribbeln"], "staerke": ["gering"], "op": ["nein", "ja-spaet"]}, G(hgs=(3, None), gr=(None, None), asz=(None, None)), modus="ersetzen"),
        R("taub", {"symptome": ["taub", "unklar", "kraft"]}, G(hgs=(1, 3), gr=(2, 3), asz=(2, 3)),
          sperre=[{"typ": ["kraft"], "muskel": ["unterarme"], "status": "vorsicht"}]),
        R("kraft", {"symptome": ["kraft"]}, G(hgs=(1, 2), gr=(1, 3), asz=(2, 3), el=(2, 3)),
          banner=("warnung", "Kraftverlust oder Muskelschwund am Daumenballen bitte zeitnah ärztlich abklären lassen – ein längeres Warten kann den Nerv schädigen.")),
        R("stark", {"staerke": ["stark"]}, G(hgs=(1, 2), gr=(2, 3), asz=(2, 3))),
        R("op-frisch", {"op": ["ja-frisch"]}, G(hgs=(None, 1), gr=(1, 2), asz=(None, 2), el=(2, 3)),
          banner=("warnung", "Nach einer Karpaltunnel-OP gelten die Vorgaben deiner Klinik für Belastung und Stützen. Die App ergänzt sie nur.")),
    ],
    hinweise=pick(H_ARM, "gr", "hgs", "asz", "el"),
    empf=[E("band-fingerstrecken", "Hält Finger und Hand beweglich und gleicht die Greifmuskeln aus.", "ok"),
          E("handgelenk-dehnung", "Sanfte Beweglichkeit – nur bis zum angenehmen Zug, Kribbeln ist ein Stoppsignal.", "vorsicht"),
          E("kh-aussenrotation-seitlage", "Kräftigt Schulter ohne Handgelenkbelastung.", "ok"),
          E("ergometer", "Radfahren mit weichem Griff oder Handschuhen – Handgelenk neutral halten.", "ok")],
    warn=["Kraftverlust, Muskelschwund am Daumenballen oder Ungeschicklichkeit auftreten", "die Taubheit dauerhaft wird oder dich nachts regelmäßig weckt", "Schmerzen von der Hand in den Arm oder die Schulter ziehen", "nach einer OP Schwellung, Rötung oder Fieber auftreten"],
    info="Beim Karpaltunnelsyndrom ist der Nerv am Handgelenk eingeengt. Kritisch sind Stütz auf den Händen mit überstrecktem Handgelenk, kräftiger Griff und lange Beugung oder Streckung. Handgelenk möglichst in neutraler Stellung belasten.",
    tests=T(("Karpaltunnel", True), ("karpaltunnelsyndrom rechts", True), ("finger schlafen nachts ein", True), ("karpaltunel op", True), ("kribbeln in den fingern", True), ("kein karpaltunnel", False), ("Tennisarm", False)),
    antworten={"typisch": {"symptome": "kribbeln", "op": "nein", "schiene": "ja", "staerke": "mittel"},
               "mild": {"symptome": "kribbeln", "op": "nein", "schiene": "nein", "staerke": "gering"},
               "streng": {"symptome": "kraft", "op": "ja-frisch", "schiene": "ja", "staerke": "stark"}})

# ----------------------------------------------------------------------------------------------------------------
HANDGELENK = C(
    "handgelenk", "Handgelenk / Hand (Bruch, Zerrung)", "Handgelenk", "zustand", ["handgelenk", "hand"], seiten=True,
    phrasen=["handgelenk", "handgelenksbruch", "handgelenkbruch", "handgelenkfraktur", "handgelenksfraktur", "speichenbruch", "radiusfraktur", "distale radiusfraktur", "kahnbeinbruch", "kahnbeinfraktur",
             "skaphoidfraktur", "handgelenksschmerzen", "handgelenk schmerzen", "handgelenk tut weh", "handgelenk verstaucht", "handgelenkzerrung", "handgelenksarthrose", "handarthrose", "rhizarthrose",
             "daumensattelgelenk", "tfcc", "tfcc riss", "ganglion", "sehnenscheidenentzuendung", "tendovaginitis", "de quervain", "handgelenk gebrochen", "handgelenk op", "handwurzel", "fingerbruch",
             "fingerarthrose", "daumenbruch", "daumen gebrochen", "mittelhandbruch", "handprobleme", "handschmerzen", "handgelenk gips"],
    kombis=[("handgelenk", "bruch")],
    umgang=["handgelenk ist verstaucht", "handgelenk macht probleme", "handgelenk knackt und tut weh", "hand tut weh beim abstuetzen", "kann mich nicht aufs handgelenk stuetzen", "handgelenk nach sturz", "gebrochene hand", "daumen verstaucht"],
    nicht=["karpaltunnel", "tennis-golferarm"],
    fragen=[
        Q("art", "Was trifft am ehesten zu?", ["bruch|Bruch oder OP", "zerrung|Zerrung, Verstauchung oder Sehnenreizung", "arthrose|Arthrose oder dauerhafte Beschwerden", "unklar|Weiß ich nicht|u"], "unklar",
          text=[(r"bruch|fraktur|gebrochen|gips|\bop\b|operiert", "bruch"), (r"arthrose|verschleiss", "arthrose"), (r"verstaucht\w*|zerrung|reizung|entzuendung", "zerrung")]),
        Q("zeit", "Wie lange ist die Verletzung bzw. OP her?", ["unter-6w|Weniger als 6 Wochen", "6w-3m|6 Wochen bis 3 Monate", "ueber-3m|Länger als 3 Monate"], "unter-6w", wenn={"art": ["bruch", "zerrung", "unklar"]},
          text=[(r"(vor|seit) (\d+|zwei|drei|vier|fuenf|sechs|mehreren|vielen) jahren?|letztes jahr|\b(19\d\d|20[01]\d|202[0-4])\b", "ueber-3m")]),
        Q("gips", "Trägst du noch Gips, Schiene oder Orthese?", ["ja|Ja", "nein|Nein"], "ja", wenn={"art": ["bruch", "zerrung", "unklar"], "zeit": ["unter-6w", "6w-3m"]}),
        Q("stuetz", "Kannst du dich schmerzfrei auf die Hand stützen (Vierfüßlerstand)?", ["ja|Ja", "etwas|Mit leichtem Schmerz", "nein|Nein"], "etwas"),
    ],
    basis=G(hgs=(2, 3), asz=(3, None), gr=(3, None)),
    regeln=[
        R("frei", {"art": ["zerrung", "arthrose"], "stuetz": ["ja"]}, G(hgs=(3, None), asz=(None, None), gr=(None, None)), modus="ersetzen"),
        R("gips", {"gips": ["ja"]}, G(hgs=(None, 1), asz=(None, 1), gr=(None, 1), el=(2, 3)),
          banner=("warnung", "Mit Gips oder Schiene sind Stützen und Greifen mit der betroffenen Hand tabu. Die App zeigt Übungen ohne Handbelastung; Übungen für die Hand macht deine Physiotherapie mit dir.")),
        R("frisch", {"zeit": ["unter-6w", "6w-3m"], "art": ["bruch", "unklar"]}, G(hgs=(1, 2), asz=(1, 3), gr=(1, 3)),
          banner=("warnung", "Nach einem Handgelenkbruch gelten die Vorgaben deiner Ärztin für Belastung und Stützen. Die App ergänzt sie nur.")),
        R("stuetz-etwas", {"stuetz": ["etwas", "nein"]}, G(hgs=(2, 3), asz=(2, 3))),
        R("stuetz-nein", {"stuetz": ["nein"]}, G(hgs=(1, 2), asz=(2, 3), gr=(2, 3))),
    ],
    hinweise=pick(H_ARM, "gr", "hgs", "asz", "el"),
    empf=[E("handgelenk-dehnung", "Sanftes Dehnen – nur bis zum angenehmen Zug.", "vorsicht", {"gips": ["ja"]}),
          E("band-fingerstrecken", "Hält die Finger beweglich.", "ok"),
          E("faustschluss", "Sanfte Beweglichkeit der Finger – auch im Gips oft möglich.", "ok"),
          E("ergometer", "Radfahren mit weichem Griff – Handgelenk neutral halten.", "ok", {"stuetz": ["nein"]})],
    warn=["die Hand sich bläulich, kalt oder taub anfühlt", "Schwellung, Rötung oder Überwärmung deutlich zunehmen", "nach einem Sturz starke Schmerzen am Handgelenk auftreten und das Handgelenk verformt aussieht", "ein Knacken oder Blockieren mit starkem Schmerz auftritt"],
    info="Beim Handgelenk zählen Stütz auf den Händen (überstrecktes Handgelenk) und kräftiger Griff. Sind Gips oder Schiene noch drauf, zeigt die App nur Übungen ohne Handbelastung. Bei Unsicherheit frag deine Ärztin oder Physiotherapie.",
    tests=T(("handgelenk gebrochen", True), ("Handgelenk Bruch", True), ("handgelenk tut weh", True), ("kahnbeinbruch", True), ("speichenbruch rechts", True), ("daumen verstaucht", True), ("Karpaltunnel", False), ("kein handgelenkbruch", False), ("Knöchel gebrochen", False)),
    antworten={"typisch": {"art": "zerrung", "zeit": "ueber-3m", "stuetz": "etwas"},
               "mild": {"art": "zerrung", "zeit": "ueber-3m", "stuetz": "ja"},
               "gips": {"art": "bruch", "zeit": "unter-6w", "gips": "ja", "stuetz": "nein"},
               "streng": {"art": "bruch", "zeit": "unter-6w", "gips": "ja", "stuetz": "nein"}})

ARM = [TENNISARM, KARPAL, HANDGELENK]
