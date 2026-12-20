#!/usr/bin/env python3
"""Simulation der Beschwerden-Datenbank (data/conditions.json) gegen alle Übungen (data/exercises.json).

Je Beschwerde: Szenarien aus tools/conditions_szenarien.json (standard = keine Frage beantwortet, typisch, mild, streng …),
dazu Kombinationen (z. B. Kreuzband + Arthrose + Sprunggelenk). Ausgabe: Anteile ok / Vorsicht / ausgeblendet gesamt und je Ort und Kategorie,
dazu die Prüfliste möglicher Falsch-Negative und die „Wächter“ (Übungen, die in einem Szenario mindestens/höchstens einen Status haben MÜSSEN).

Aufruf:  python3 tools/conditions_sim.py [--md out/review/conditions_sim.md] [--nur ID]
Exit-Code 1, wenn ein Wächter verletzt ist oder ein typisches Szenario > 35 % „Vorsicht“ hat (Soll, siehe Auftrag).
"""
import json, os, sys, collections

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import conditions_engine as ce  # noqa: E402

DATA = os.path.join(os.path.dirname(HERE), "data")
TRAINING = {"kraft", "hiit", "cardio", "balance"}          # „Trainingstypen“ (ohne reha, dehnen, mobilitaet, aufwaermen, faszien)
RANG = {"ok": 0, "vorsicht": 1, "ausblenden": 2}
VORSICHT_SOLL = 35.0

# Kombinationen: Name -> [(Beschwerde, Szenario)]   (Szenario = Name aus conditions_szenarien.json oder "standard")
KOMBIS = {
    "Beispielnutzer realistisch (Kreuzband + Arthrose + Sprunggelenk)": [("kreuzbandriss", "typisch"), ("knie-arthrose", "typisch"), ("sprunggelenk-fraktur", "typisch")],
    "Beispielnutzer, alle Standardantworten": [("kreuzbandriss", "standard"), ("knie-arthrose", "standard"), ("sprunggelenk-fraktur", "standard")],
    "Beispielnutzer, Beugung „deutlich“": [("kreuzbandriss", "typisch"), ("knie-arthrose", "typisch"), ("sprunggelenk-fraktur", "streng-beugung")],
    "Beispielnutzer mit stabilem Sprunggelenk": [("kreuzbandriss", "typisch"), ("knie-arthrose", "typisch"), ("sprunggelenk-fraktur", "mild")],
    "Bandscheibe LWS + Schulter-Impingement": [("bandscheibenvorfall-lws", "typisch"), ("schulter-impingement", "typisch")],
    "Hüft-TEP + Bluthochdruck": [("huefte-tep", "typisch"), ("bluthochdruck", "typisch")],
    "Knie-TEP + Übergewicht + Bluthochdruck": [("knie-tep", "typisch"), ("uebergewicht", "typisch"), ("bluthochdruck", "typisch")],
    "Schwangerschaft (2. Trimester) + Rückenschmerzen": [("schwangerschaft", "typisch"), ("rueckenschmerzen-unspezifisch", "typisch")],
    "Impingement + Tennisarm": [("schulter-impingement", "typisch"), ("tennis-golferarm", "typisch")],
    "Osteoporose + Schwindel + Bluthochdruck": [("osteoporose", "typisch"), ("schwindel-gleichgewicht", "typisch"), ("bluthochdruck", "typisch")],
    "Teilbelastung + Rotatorenmanschette (Krücken und Schulter)": [("teilbelastung-bein", "typisch"), ("rotatorenmanschette", "typisch")],
    "Rücken + Hüftarthrose + Knie-Arthrose": [("rueckenschmerzen-unspezifisch", "typisch"), ("huefte-arthrose", "typisch"), ("knie-arthrose", "typisch")],
}

# Wächter: (Beschwerde, Szenario, Übung, Status) – Status „>= vorsicht“ / „= ausblenden“ / „<= ok“ / „<= vorsicht“ (Operator im String)
W = []


def w(cid, szen, ex, soll, grund=""):
    W.append((cid, szen, ex, soll, grund))


# A1: hinteres Kreuzband greift auch bei „unklar“
for e in ("nordic-curl", "glute-ham-raise", "beinbeuger-sitzend", "beinbeuger-liegend"):
    w("kreuzbandriss", "standard", e, ">= vorsicht", "A1 hinteres Kreuzband bei „unklar“")
w("kreuzbandriss", "hinteres", "nordic-curl", "= ausblenden", "A1 hinteres Kreuzband")
w("kreuzbandriss", "hinteres", "glute-ham-raise", "= ausblenden", "A1")
w("kreuzbandriss", "typisch", "box-jumps", ">= vorsicht", "Landung")
w("kreuzbandriss", "typisch", "beinstrecker", ">= vorsicht", "vordere Scherkraft")
w("kreuzbandriss", "typisch", "seitwaerts-shuffle", ">= vorsicht", "Richtungswechsel")
w("kreuzbandriss", "typisch", "curtsy-lunge", ">= vorsicht", "Drehung auf belastetem Bein")
w("kreuzbandriss", "typisch", "ergometer", "<= ok", "Reha-Klassiker")
w("kreuzbandriss", "typisch", "terminal-knee-extension", "<= ok", "Reha-Klassiker")
w("kreuzbandriss", "frisch", "box-jumps", "= ausblenden", "")
w("kreuzbandriss", "frisch", "joggen", "= ausblenden", "")
w("knie-arthrose", "typisch", "box-jumps", ">= vorsicht", "")
w("knie-arthrose", "typisch", "joggen", ">= vorsicht", "")
w("knie-arthrose", "typisch", "sissy-squat", ">= vorsicht", "")
w("knie-arthrose", "typisch", "lh-kniebeuge", ">= vorsicht", "")
w("knie-arthrose", "typisch", "lh-power-clean", ">= vorsicht", "Opus-Befund Profil")
w("knie-arthrose", "typisch", "farmers-walk", ">= vorsicht", "Opus-Befund Profil (Carries)")
w("knie-arthrose", "typisch", "klimmzug-springend", ">= vorsicht", "Opus-Befund Profil")
w("knie-arthrose", "typisch", "y-balance", ">= vorsicht", "Opus-Befund Profil")
w("knie-arthrose", "typisch", "seitstuetz-knie", ">= vorsicht", "Opus-Befund Profil")
w("knie-arthrose", "typisch", "ergometer", "<= ok", "")
w("knie-arthrose", "typisch", "glute-bridge", "<= ok", "")
# Sprunggelenk (A2, A3, neue Faktoren)
w("sprunggelenk-fraktur", "typisch", "wadenheben-einbeinig", "= ausblenden", "Zehenstand nur beidbeinig")
w("sprunggelenk-fraktur", "typisch", "pistol-squat", ">= vorsicht", "")
w("sprunggelenk-fraktur", "typisch", "seitwaerts-shuffle", ">= vorsicht", "fuss-seitkippung")
w("sprunggelenk-fraktur", "typisch", "box-jumps", ">= vorsicht", "")
w("sprunggelenk-fraktur", "typisch", "kh-curl", "<= ok", "A2: „etwas wackelig“ → balance-sturz erst ab 2")
w("sprunggelenk-fraktur", "typisch", "kh-bankdruecken", "<= ok", "")
w("sprunggelenk-fraktur", "typisch", "lh-bankdruecken", "<= ok", "")
w("sprunggelenk-fraktur", "typisch", "band-eversion", "<= vorsicht", "Reha-Übung bleibt sichtbar")
w("sprunggelenk-fraktur", "gips", "kh-bankdruecken", "<= ok", "A3: Sitzen/Liegen mit fuss-belastung 1")
w("sprunggelenk-fraktur", "gips", "latzug-breit", "<= ok", "A3")
w("sprunggelenk-fraktur", "gips", "kabel-rudern-sitzend", "<= ok", "A3")
w("sprunggelenk-fraktur", "gips", "joggen", "= ausblenden", "")
w("sprunggelenk-fraktur", "gips", "kniebeuge", "= ausblenden", "")
w("sprunggelenk-fraktur", "teilbelastung", "kh-bankdruecken", "<= ok", "A3")
w("sprunggelenk-fraktur", "teilbelastung", "beinpresse", "= ausblenden", "Druck auf den Fuß")
w("sprunggelenk-fraktur", "teilbelastung", "kniebeuge", "= ausblenden", "")
w("sprunggelenk-fraktur", "standard", "joggen", "= ausblenden", "")
w("teilbelastung-bein", "typisch", "kh-bankdruecken", "<= ok", "A3")
w("teilbelastung-bein", "typisch", "latzug-breit", "<= ok", "A3")
w("teilbelastung-bein", "typisch", "kh-schulterdruecken-stehend", ">= vorsicht", "Stand = fuss-belastung 2")
w("teilbelastung-bein", "typisch", "joggen", "= ausblenden", "")
w("teilbelastung-bein", "typisch", "lh-kniebeuge", "= ausblenden", "")
w("sprunggelenk-bandverletzung", "typisch", "seitwaerts-shuffle", ">= vorsicht", "")
w("sprunggelenk-bandverletzung", "typisch", "skater-sprung", ">= vorsicht", "")
w("sprunggelenk-bandverletzung", "frisch", "seitwaerts-shuffle", "= ausblenden", "")
w("sprunggelenk-bandverletzung", "typisch", "band-eversion", "<= ok", "Reha-Übung")
w("achillessehne", "riss-frueh", "wadenheben", "= ausblenden", "")
w("achillessehne", "riss-frueh", "joggen", "= ausblenden", "")
w("achillessehne", "typisch", "seilspringen", ">= vorsicht", "")
w("plantarfasziitis", "typisch", "seilspringen", ">= vorsicht", "")
w("plantarfasziitis", "typisch", "waden-dehnung-wand", "<= ok", "")
# Hüfte
w("huefte-tep", "frisch-hinten", "goblet-squat", "= ausblenden", "tiefe Beugung nach hinterem Zugang")
w("huefte-tep", "frisch-hinten", "kindhaltung", "= ausblenden", "")
w("huefte-tep", "frisch-hinten", "90-90-hueftwechsel", "= ausblenden", "Innenrotation")
w("huefte-tep", "frisch-hinten", "joggen", "= ausblenden", "")
w("huefte-tep", "frisch-hinten", "glute-bridge", "<= ok", "")
w("huefte-tep", "frisch-hinten", "clamshell", "<= vorsicht", "")
w("huefte-tep", "standard", "kindhaltung", ">= vorsicht", "")
w("huefte-arthrose", "typisch", "box-jumps", ">= vorsicht", "")
w("huefte-arthrose", "typisch", "ergometer", "<= ok", "")
w("huefte-impingement", "typisch", "goblet-squat", ">= vorsicht", "")
w("huefte-impingement", "typisch", "curtsy-lunge", ">= vorsicht", "")
w("huefte-sonstiges", "typisch", "clamshell", ">= vorsicht", "Seitenlage")
# Rücken
w("bandscheibenvorfall-lws", "akut", "kreuzheben", "= ausblenden", "")
w("bandscheibenvorfall-lws", "akut", "lh-kniebeuge", "= ausblenden", "")
w("bandscheibenvorfall-lws", "typisch", "kreuzheben", "= ausblenden", "")
w("bandscheibenvorfall-lws", "typisch", "kh-good-morning", ">= vorsicht", "")
w("bandscheibenvorfall-lws", "typisch", "russian-twist", ">= vorsicht", "Rotation")
w("bandscheibenvorfall-lws", "typisch", "sit-up", ">= vorsicht", "Beugung")
w("bandscheibenvorfall-lws", "typisch", "bird-dog", "<= ok", "")
w("bandscheibenvorfall-lws", "typisch", "gehen", "<= ok", "")
w("bandscheibenvorfall-lws", "typisch", "kh-rudern-vorgebeugt", ">= vorsicht", "Beugung unter Last")
w("bandscheibenvorfall-hws", "vorfall", "handstand-wand", "= ausblenden", "")
w("bandscheibenvorfall-hws", "vorfall", "crunch", ">= vorsicht", "Kopf frei halten")
w("spinalkanalstenose", "typisch", "superman", ">= vorsicht", "Überstreckung")
w("spinalkanalstenose", "typisch", "hyperextension", ">= vorsicht", "Überstreckung")
w("spinalkanalstenose", "typisch", "ergometer", "<= ok", "")
w("spondylolisthese", "typisch", "hyperextension", ">= vorsicht", "")
w("spondylolisthese", "typisch", "lh-kniebeuge", ">= vorsicht", "")
w("rueckenschmerzen-unspezifisch", "typisch", "kreuzheben", ">= vorsicht", "")
w("rueckenschmerzen-unspezifisch", "typisch", "lh-kniebeuge", ">= vorsicht", "")
w("rueckenschmerzen-unspezifisch", "typisch", "gehen", "<= ok", "")
w("osteoporose", "typisch", "sit-up", ">= vorsicht", "Rundrücken unter Last")
w("osteoporose", "typisch", "crunch", ">= vorsicht", "")
w("osteoporose", "typisch", "kreuzheben", ">= vorsicht", "")
w("osteoporose", "typisch", "gehen", "<= ok", "")
# Schulter (A4)
w("schulter-impingement", "typisch", "kh-seitheben", ">= vorsicht", "A4: schulter-innenrotation-last ab 1")
w("schulter-impingement", "typisch", "kh-frontheben", ">= vorsicht", "A4")
w("schulter-impingement", "typisch", "lh-aufrechtes-rudern", "= ausblenden", "A4")
w("schulter-impingement", "typisch", "kh-fliegende", ">= vorsicht", "A4: horizontale Adduktion ab 2")
w("schulter-impingement", "typisch", "kh-bankdruecken", "<= ok", "A4: Drücken (sha 1) bleibt ok")
w("schulter-impingement", "typisch", "liegestuetz", "<= vorsicht", "")
w("schulter-impingement", "typisch", "lh-schulterdruecken", ">= vorsicht", "Überkopf unter Last")
w("schulter-impingement", "typisch", "dips-bank", ">= vorsicht", "")
w("schulter-impingement", "typisch", "band-aussenrotation", "<= ok", "Reha-Klassiker")
w("ac-gelenk", "typisch", "kabel-crossover-einarmig", "= ausblenden", "Querzug 3")
w("ac-gelenk", "typisch", "kh-fliegende", ">= vorsicht", "")
w("ac-gelenk", "typisch", "dips-brust", ">= vorsicht", "")
w("ac-gelenk", "typisch", "kh-bankdruecken", "<= ok", "A4: Drücken bleibt ok")
w("rotatorenmanschette", "op-frisch", "kh-curl", "= ausblenden", "Sperre Muskeln")
w("rotatorenmanschette", "op-frisch", "kh-seitheben", "= ausblenden", "")
w("rotatorenmanschette", "op-frisch", "latzug-breit", "= ausblenden", "")
w("rotatorenmanschette", "op-frisch", "ergometer", "<= ok", "")
w("rotatorenmanschette", "op-frisch", "kh-kniebeuge", "<= vorsicht", "Beine bleiben möglich")
w("rotatorenmanschette", "op-mittel", "kh-curl", ">= vorsicht", "")
w("schulter-instabilitaet", "typisch", "dips-bank", ">= vorsicht", "")
w("schulter-instabilitaet", "typisch", "kh-fliegende", ">= vorsicht", "")
w("schulter-instabilitaet", "frisch", "lh-schulterdruecken", ">= vorsicht", "")
w("frozen-shoulder", "streng", "lh-schulterdruecken", "= ausblenden", "")
w("frozen-shoulder", "typisch", "codman-pendel", "<= ok", "")
# Ellbogen / Hand
w("tennis-golferarm", "typisch", "dead-hang", ">= vorsicht", "Griff 3")
w("tennis-golferarm", "typisch", "klimmzug", ">= vorsicht", "")
w("tennis-golferarm", "typisch", "farmers-walk", ">= vorsicht", "Griff 3")
w("karpaltunnel", "typisch", "liegestuetz", ">= vorsicht", "")
w("karpaltunnel", "typisch", "kh-handgelenk-curl", ">= vorsicht", "Sperre Unterarm")
w("handgelenk", "gips", "liegestuetz", "= ausblenden", "")
# Herz / Sonstiges
w("bluthochdruck", "standard", "lh-kniebeuge", ">= vorsicht", "")
w("bluthochdruck", "standard", "handstand-wand", "= ausblenden", "")
w("bluthochdruck", "typisch", "burpee", ">= vorsicht", "")
w("bluthochdruck", "typisch", "gehen", "<= ok", "")
w("khk", "typisch", "burpee", ">= vorsicht", "")
w("khk", "typisch", "kreuzheben", ">= vorsicht", "")
w("khk", "typisch", "gehen", "<= vorsicht", "")
w("khk", "streng", "gehen", "<= vorsicht", "")
w("herz-kreislauf-sonstiges", "streng", "burpee", "= ausblenden", "")
w("schwangerschaft", "typisch", "crunch", ">= vorsicht", "")
w("schwangerschaft", "typisch", "superman", ">= vorsicht", "Bauchlage")
w("schwangerschaft", "typisch", "box-jumps", "= ausblenden", "")
w("schwangerschaft", "typisch", "handstand-wand", ">= vorsicht", "")
w("schwangerschaft", "typisch", "kh-bankdruecken", ">= vorsicht", "Rückenlage")
w("schwangerschaft", "typisch", "gehen", "<= ok", "")
w("rektusdiastase", "typisch", "plank", ">= vorsicht", "")
w("rektusdiastase", "typisch", "v-up", ">= vorsicht", "")
w("rektusdiastase", "typisch", "dragon-flag", "= ausblenden", "")
w("rektusdiastase", "typisch", "zwerchfellatmung", "<= ok", "")
w("beckenboden-schwaeche", "typisch", "seilspringen", ">= vorsicht", "")
w("beckenboden-schwaeche", "typisch", "box-jumps", ">= vorsicht", "")
w("beckenboden-schwaeche", "typisch", "beckenboden-training", "<= ok", "")
w("uebergewicht", "typisch", "box-jumps", ">= vorsicht", "")
w("uebergewicht", "typisch", "ergometer", "<= ok", "")
w("schwindel-gleichgewicht", "typisch", "handstand-wand", "= ausblenden", "")
w("schwindel-gleichgewicht", "typisch", "kindhaltung", ">= vorsicht", "")
w("asthma", "typisch", "burpee", ">= vorsicht", "")
# --- Opus-Prüfung 04.12.2026: neue Wächter für gefundene Falsch-Negative ---
w("kreuzbandriss", "frisch", "nordic-curl", "= ausblenden", "Opus: Beinbeuger-Sehne als Transplantat, frühe Phase")
w("kreuzbandriss", "frisch", "glute-ham-raise", "= ausblenden", "Opus")
w("kreuzbandriss", "frisch", "beinbeuger-sitzend", ">= vorsicht", "Opus")
w("meniskus", "frisch-naht", "glute-ham-raise", "= ausblenden", "Opus: Beinbeuger nach Meniskusnaht")
w("meniskus", "frisch-naht", "beinbeuger-liegend", "= ausblenden", "Opus")
w("meniskus", "frisch-naht", "terminal-knee-extension", ">= vorsicht", "Opus: Stand bei Teilbelastung")
w("meniskus", "frisch-naht", "glute-bridge", ">= vorsicht", "Opus: Fußdruck bei Teilbelastung")
w("meniskus", "frisch-naht", "ergometer", ">= vorsicht", "Opus: Beugung >90° nach Naht")
w("meniskus", "naht-entlastung", "glute-bridge", "= ausblenden", "Opus: Entlastung")
w("meniskus", "naht-entlastung", "terminal-knee-extension", "= ausblenden", "Opus: Entlastung")
w("knie-tep", "streng", "terminal-knee-extension", ">= vorsicht", "Opus: Teilbelastung")
w("knie-tep", "frisch-entlastung", "glute-bridge", "= ausblenden", "Opus: Entlastung")
w("knie-tep", "frisch-entlastung", "terminal-knee-extension", "= ausblenden", "Opus: Entlastung")
w("knie-tep", "typisch", "terminal-knee-extension", "<= ok", "Reha-Klassiker bleibt ok")
w("huefte-tep", "streng", "glute-bridge", ">= vorsicht", "Opus: Teilbelastung")
w("huefte-tep", "frisch-hinten", "ergometer", ">= vorsicht", "Opus: Beugung nach hinterem Zugang")
w("huefte-tep", "frisch-vorne", "couch-stretch", "= ausblenden", "Opus: Streckung + Ausdrehen nach vorderem Zugang")
w("huefte-tep", "frisch-vorne", "hueftbeuger-dehnung-kniend", "= ausblenden", "Opus")
w("huefte-tep", "frisch-vorne", "taube", "= ausblenden", "Opus")
w("huefte-tep", "typisch", "couch-stretch", "<= vorsicht", "lange her: keine Sperre")
w("sprunggelenk-fraktur", "standard", "sprunggelenk-mobilisation", "= ausblenden", "Opus: Ausfallschritt mit Vollbelastung bei unklarer Belastung")
w("sprunggelenk-fraktur", "teilbelastung", "waden-dehnung-wand", "= ausblenden", "Opus")
w("sprunggelenk-fraktur", "typisch", "sprunggelenk-mobilisation", "<= vorsicht", "Vollbelastung: empfohlen, Vorsicht + So geht's")
w("sprunggelenk-bandverletzung", "streng", "tibialis-heben", "= ausblenden", "Opus: Stand bei Teilbelastung")
w("achillessehne", "riss-frueh", "band-dorsalflexion", "= ausblenden", "Opus: Fußheben über neutral dehnt die heilende Sehne")
w("achillessehne", "riss-frueh", "fusskreisen", ">= vorsicht", "Opus")
w("achillessehne", "standard", "band-dorsalflexion", ">= vorsicht", "Opus: Standard = Riss, 6 Wochen bis 3 Monate")
w("achillessehne", "typisch", "band-dorsalflexion", "<= ok", "Reizung: empfohlen")
w("bluthochdruck", "standard", "burpee", "= ausblenden", "Opus: Werte unbekannt -> keine hohe Intensität")
w("bluthochdruck", "standard", "ergometer", ">= vorsicht", "Opus")
w("bluthochdruck", "streng", "ergometer", "= ausblenden", "Opus: ab 180/110 Stopp-Banner")
w("bluthochdruck", "streng", "gehen", ">= vorsicht", "Opus")
w("bluthochdruck", "typisch", "ergometer", "<= ok", "gut eingestellt")
w("khk", "streng", "ergometer", "= ausblenden", "Opus: ohne Freigabe")
w("khk", "bypass-frisch", "liegestuetz", "= ausblenden", "Opus: Brustbein heilt (Sternotomie)")
w("khk", "bypass-frisch", "plank", "= ausblenden", "Opus")
w("khk", "bypass-frisch", "latzug-breit", ">= vorsicht", "Opus: Sperre Oberkörper-Kraft")
w("khk", "stent-frisch", "liegestuetz", "<= vorsicht", "Stent: keine Brustbein-Regel")
w("huefte-tep", "standard", "kabel-abduktion", ">= vorsicht", "Opus: Abduktoren nach seitlichem Zugang")
w("herz-kreislauf-sonstiges", "schrittmacher-frisch", "lh-schulterdruecken", "= ausblenden", "Opus: Arm nicht über Schulterhöhe")
w("herz-kreislauf-sonstiges", "schrittmacher-frisch", "klimmzug", "= ausblenden", "Opus")
w("herz-kreislauf-sonstiges", "schrittmacher-frisch", "liegestuetz", ">= vorsicht", "Opus")
w("herz-kreislauf-sonstiges", "typisch", "lh-schulterdruecken", "<= vorsicht", "kein frisches Gerät")
w("huefte-sonstiges", "bruch-frisch", "joggen", "= ausblenden", "Opus: Hüftbruch")
w("huefte-sonstiges", "bruch-frisch", "kniebeuge", ">= vorsicht", "Opus: Teilbelastung")
w("ac-gelenk", "bruch-frisch", "klimmzug", "= ausblenden", "Opus: Schlüsselbeinbruch")
w("ac-gelenk", "bruch-frisch", "liegestuetz", "= ausblenden", "Opus")
w("ac-gelenk", "bruch-frisch", "farmers-walk", ">= vorsicht", "Opus: Last am hängenden Arm")
w("ac-gelenk", "bruch-frisch", "kh-curl", ">= vorsicht", "Opus: Sperre Schultergürtel")
w("ac-gelenk", "frisch", "scapula-pull", "= ausblenden", "Opus: Hängen zieht am frisch verletzten AC-Gelenk")
w("schulter-instabilitaet", "frisch", "scapula-liegestuetz", "= ausblenden", "Opus")
w("bandscheibenvorfall-lws", "streng", "schwimmen-ruecken", "= ausblenden", "Opus: neurologische Ausfälle")
w("bandscheibenvorfall-hws", "streng", "scapula-pull", "= ausblenden", "Opus: neurologische Ausfälle")
w("osteoporose", "standard", "pistol-squat", ">= vorsicht", "Opus: Sturzrisiko")
w("osteoporose", "standard", "einbeinstand-instabil", ">= vorsicht", "Opus")
w("schwangerschaft", "standard", "battle-ropes", "= ausblenden", "Opus: Neueinstieg -> keine hohe Intensität")
w("schwangerschaft", "typisch", "battle-ropes", "<= vorsicht", "trainiert: Vorsicht")
w("asthma", "streng", "ergometer", "= ausblenden", "Opus: schlecht kontrolliert")
w("asthma", "typisch", "gehen", "<= ok", "")

# Neue Beschwerden (Diabetes, Rheuma, Migräne, Epilepsie, Thrombose, Skoliose, Bechterew, Long Covid, Fibromyalgie): Opus-Prüfung offen
w("diabetes", "typ1", "burpee", ">= vorsicht", "Hypo-Risiko bei hoher Intensität")
w("diabetes", "typisch", "gehen", "<= ok", "")
w("diabetes", "fuss-wunde", "gehen", "= ausblenden", "offene Stelle am Fuß")
w("diabetes", "fuss-wunde", "joggen", "= ausblenden", "")
w("diabetes", "mittel", "kh-negativ-bankdruecken", ">= vorsicht", "Netzhaut/Niere: Kopf tief")
w("rheuma", "schub", "klimmzug", "= ausblenden", "Schub: kein Krafttraining")
w("rheuma", "schub", "joggen", "= ausblenden", "Schub: keine Stöße")
w("rheuma", "typisch", "ergometer", "<= ok", "")
w("migraene", "attacke", "joggen", "= ausblenden", "akute Attacke: Stopp")
w("migraene", "typisch", "gehen", "<= ok", "")
w("migraene", "typisch", "kreuzheben", ">= vorsicht", "Pressatmung")
w("epilepsie", "allein", "lh-bankdruecken", "= ausblenden", "E1: gewicht-ueber-kopf 3; Anpassung Schrägbank senkt ihn nicht")
w("epilepsie", "standard", "lh-bankdruecken", "= ausblenden", "unklar = allein (E1)")
w("epilepsie", "allein", "lh-schulterdruecken", "= ausblenden", "E1: Langhantel über Kopf; Anpassung sitzend senkt nicht")
w("epilepsie", "allein", "mp-bankdruecken", "<= vorsicht", "E1: Multipresse mit Sicherung = sichere Alternative")
w("epilepsie", "allein", "glute-bridge", "<= ok", "E1: ohne Zusatzgewicht kein Gewicht über Gesicht")
w("epilepsie", "allein", "klimmzug", "= ausblenden", "Hängen ohne Sicherung")
w("epilepsie", "allein", "box-jumps", "= ausblenden", "Sturzrisiko")
w("epilepsie", "allein", "handstand-wand", "= ausblenden", "Sturzrisiko")
w("epilepsie", "typisch", "ergometer", "<= ok", "")
w("epilepsie", "typisch", "gehen", "<= ok", "")
w("thrombose-venen", "streng", "joggen", "= ausblenden", "akute Thrombose: Stopp")
w("thrombose-venen", "streng", "kniebeuge", "= ausblenden", "")
w("thrombose-venen", "typisch", "gehen", "<= ok", "Wadenpumpe")
w("thrombose-venen", "nach-frisch", "box-jumps", ">= vorsicht", "")
w("thrombose-venen", "nach-frisch", "kreuzheben", ">= vorsicht", "Pressen")
w("skoliose", "op-frisch", "lh-kniebeuge", "= ausblenden", "Versteifung <6 Monate")
w("skoliose", "op-frisch", "crunch", "= ausblenden", "")
w("skoliose", "mittel", "kreuzheben", ">= vorsicht", "schwere Last auf der Wirbelsäule")
w("skoliose", "typisch", "gehen", "<= ok", "")
w("morbus-bechterew", "mittel", "box-jumps", ">= vorsicht", "Stoß bei steifer Wirbelsäule")
w("morbus-bechterew", "schub", "joggen", "= ausblenden", "")
w("morbus-bechterew", "typisch", "zwerchfellatmung", "<= ok", "")
w("long-covid", "pem", "joggen", "= ausblenden", "PEM: Pacing")
w("long-covid", "pem", "burpee", "= ausblenden", "")
w("long-covid", "pem", "lh-kniebeuge", "= ausblenden", "")
w("long-covid", "typisch", "zwerchfellatmung", "<= ok", "")
w("diabetes", "fuss-wunde", "sitz-steh", ">= vorsicht", "Opus 20.12.: Empfehlung darf Fußwunde nicht übersteuern")
w("diabetes", "fuss-wunde", "ergometer", ">= vorsicht", "Opus 20.12.: Pedaldruck auf Fußwunde")
w("skoliose", "op-frisch", "katze-kuh", "= ausblenden", "Opus 20.12.: Empfehlung darf Versteifungs-OP <6 M nicht übersteuern")
w("long-covid", "streng", "ergometer", "= ausblenden", "Opus 20.12.: Herz offen = Stopp, Empfehlung entfällt")
w("thrombose-venen", "streng", "ergometer", "= ausblenden", "akute Thrombose: Empfehlung entfällt")
w("fibromyalgie", "schub", "burpee", "= ausblenden", "")
w("fibromyalgie", "schub", "lh-kniebeuge", "= ausblenden", "")
w("fibromyalgie", "typisch", "gehen", "<= ok", "")


# Seiten-Wächter: (Beschwerde, Szenario, betroffene Seite, Übung, Seite der Ausführung, Soll)
WS = []


def ws(cid, szen, seite, ex, ausfuehrung, soll, grund=""):
    WS.append((cid, szen, seite, ex, ausfuehrung, soll, grund))


for _s, _g in (("rechts", "links"), ("links", "rechts")):
    ws("sprunggelenk-fraktur", "typisch", _s, "wadenheben-einbeinig", _s, "= ausblenden", "betroffene Seite zählt")
    ws("sprunggelenk-fraktur", "typisch", _s, "wadenheben-einbeinig", _g, "<= ok", "gesunde Seite wieder ok")
    ws("sprunggelenk-fraktur", "typisch", _s, "pistol-squat", _g, "<= ok", "Einbeinstand auf gesundem Bein")
    ws("sprunggelenk-fraktur", "typisch", _s, "pistol-squat", _s, ">= vorsicht", "Einbeinstand auf betroffenem Bein")
    ws("sprunggelenk-fraktur", "gips", _s, "split-squat", _g, "= ausblenden", "Opus: hinterer Fuß trägt Gewicht, Entlastung -> Stützfaktor fuss-belastung zählt voll")
    ws("sprunggelenk-fraktur", "typisch", _s, "split-squat", _g, "<= vorsicht", "Vollbelastung: Gegenseite trägt mit, höchstens Vorsicht")
    ws("sprunggelenk-fraktur", "gips", _s, "split-squat", _s, "= ausblenden", "betroffene Seite")
    ws("sprunggelenk-fraktur", "gips", _s, "kickback-stehend", _g, "= ausblenden", "betroffenes Bein ist Standbein")
    ws("kreuzbandriss", "typisch", _s, "pistol-squat", _s, ">= vorsicht", "")
    ws("kreuzbandriss", "typisch", _s, "pistol-squat", _g, "<= ok", "")
    ws("kreuzbandriss", "frisch", _s, "bulgarian-split-squat", _s, "= ausblenden", "")
    ws("knie-arthrose", "typisch", _s, "step-up", _g, "<= vorsicht", "Opus: Step-up = traegt (Gegenbein landet beim Abwärtsschritt)")
    ws("teilbelastung-bein", "typisch", _s, "step-up", _g, "= ausblenden", "Opus: Gegenbein landet mit vollem Gewicht")
    ws("teilbelastung-bein", "typisch", _s, "bulgarian-split-squat", _g, "= ausblenden", "Opus: hinterer Fuß trägt Gewicht")
    ws("knie-arthrose", "streng", _s, "fire-hydrant", _g, "= ausblenden", "Opus: Stützknie = betroffenes Knie, Knien „nein“")
    ws("huefte-sonstiges", "typisch", _s, "clamshell", _g, ">= vorsicht", "Opus: gesunde Seite heißt Liegen auf der schmerzhaften Hüfte")
    ws("rotatorenmanschette", "op-frisch", _s, "codman-pendel", _g, "= ausblenden", "Opus: Stützhand auf der operierten Seite")
    ws("rotatorenmanschette", "op-frisch", _s, "codman-pendel", _s, "<= ok", "Pendeln mit der operierten Seite bleibt empfohlen")
    ws("rotatorenmanschette", "op-frisch", _s, "kh-schulterdruecken-einarmig", _s, "= ausblenden", "Sperre betroffene Seite")
    ws("rotatorenmanschette", "op-frisch", _s, "kh-schulterdruecken-einarmig", _g, "<= ok", "gesunde Seite ohne Sperre")
    ws("rotatorenmanschette", "op-frisch", _s, "kh-rudern-einarmig", _g, "= ausblenden", "Opus: Stützhand der operierten Seite (arm-stuetz zählt voll)")
    ws("rotatorenmanschette", "op-frisch", _s, "klimmzug-archer", _g, "= ausblenden", "Opus: Gegenarm hängt über Kopf (steht)")
    ws("schulter-impingement", "typisch", _s, "kb-schulterdruecken", _g, "<= ok", "")
    ws("tennis-golferarm", "typisch", _s, "kh-curl-konzentriert" if False else "konzentrationscurl", _g, "<= ok", "")


def pruefe_seiten_waechter(db, ex, szen):
    verletzt, cache = [], {}
    for (cid, sz, seite, eid, ausf, soll, grund) in WS:
        if cid not in szen or sz not in szen[cid]:
            verletzt.append((cid, sz, eid, soll, "Szenario existiert nicht")); continue
        key = (cid, sz, seite)
        if key not in cache:
            cache[key] = {r["id"]: r for r in ce.bewerte_alle(db, [(cid, szen[cid][sz], seite)], ex)}
        r = cache[key].get(eid)
        if r is None:
            verletzt.append((cid, sz, eid, soll, "Übung existiert nicht")); continue
        st = r["seiten"][ausf]["status"] if "seiten" in r else r["status"]
        op, ziel = soll.split()
        ok = {">=": RANG[st] >= RANG[ziel], "<=": RANG[st] <= RANG[ziel], "=": st == ziel}[op]
        if not ok:
            verletzt.append((cid, f"{sz}, Beschwerde {seite}, Ausführung {ausf}", eid, soll, f"ist {st}" + (f" ({grund})" if grund else "")))
    return verletzt


def seiten_effekt(db, ex, szen, modell):
    """Je seitenbezogene Beschwerde (typisch, betroffene Seite rechts): Effekt auf die einseitigen Übungen des passenden Glieds."""
    zeilen = []
    for c in db["conditions"]:
        if not c.get("seitenbezogen") or "typisch" not in szen.get(c["id"], {}):
            continue
        a = szen[c["id"]]["typisch"]
        voll = {r["id"]: r for r in ce.bewerte_alle(db, [(c["id"], a, None)], ex)}
        seit = {r["id"]: r for r in ce.bewerte_alle(db, [(c["id"], a, "rechts")], ex)}
        ids = [i for i, m in modell.items() if m["glied"] == c["glied"]]
        z = {"n": len(ids), "voll_ok": 0, "links_ok": 0, "rechts_ok": 0, "wieder_ok": 0, "von_aus": 0, "beste_ok_gewinn": 0, "aus_links_sichtbar": 0}
        for i in ids:
            v, r = voll[i], seit[i]
            sd = r.get("seiten") or {"links": r, "rechts": r}
            z["voll_ok"] += v["status"] == "ok"
            z["links_ok"] += sd["links"]["status"] == "ok"
            z["rechts_ok"] += sd["rechts"]["status"] == "ok"
            z["wieder_ok"] += v["status"] != "ok" and sd["links"]["status"] == "ok"
            z["von_aus"] += v["status"] == "ausblenden" and sd["links"]["status"] != "ausblenden"
        zeilen.append((c, z))
    return zeilen


KOMBIS_SEITEN = {
    "Beispielnutzer realistisch, alles rechts (Kreuzband, Arthrose, Sprunggelenk)": [("kreuzbandriss", "typisch", "rechts"), ("knie-arthrose", "typisch", "rechts"), ("sprunggelenk-fraktur", "typisch", "rechts")],
    "Beispielnutzer: Kreuzband rechts, Arthrose links, Sprunggelenk rechts": [("kreuzbandriss", "typisch", "rechts"), ("knie-arthrose", "typisch", "links"), ("sprunggelenk-fraktur", "typisch", "rechts")],
    "Sprunggelenk rechts + Schulter links (Impingement)": [("sprunggelenk-fraktur", "typisch", "rechts"), ("schulter-impingement", "typisch", "links")],
    "Hüft-TEP rechts (frisch, hinten) + Knie-TEP links": [("huefte-tep", "frisch-hinten", "rechts"), ("knie-tep", "typisch", "links")],
}


def lade():
    db = ce.laden()
    ex = ce.lade_uebungen()
    szen = json.load(open(os.path.join(HERE, "conditions_szenarien.json"), encoding="utf-8"))
    F = json.load(open(os.path.join(DATA, "factors.json"), encoding="utf-8"))
    return db, ex, szen, {f["id"]: f for f in F["faktoren"]}


def szen_ant(szen, cid, name):
    if name == "standard":
        return {}
    if name == "streng-beugung" and cid == "sprunggelenk-fraktur":
        a = dict(szen[cid]["typisch"]); a["beugung"] = "deutlich"; return a
    return szen[cid][name]


def auswerten(db, ex, aktiv):
    res = ce.bewerte_alle(db, aktiv, ex)
    return {r["id"]: r for r in res}


def zaehle(ex, res, filt=None):
    n = collections.Counter()
    hinweis = 0
    for x in ex:
        if filt and not filt(x): continue
        r = res[x["id"]]
        n[r["status"]] += 1
        if r["status"] == "ok" and r["hinweis"]: hinweis += 1
    tot = sum(n.values()) or 1
    return {"ok": 100 * n["ok"] / tot, "vorsicht": 100 * n["vorsicht"] / tot, "ausblenden": 100 * n["ausblenden"] / tot, "n": tot, "hinweis": hinweis,
            "ok_n": n["ok"], "v_n": n["vorsicht"], "a_n": n["ausblenden"]}


def fmt(z): return f"{z['ok']:.0f} / {z['vorsicht']:.0f} / {z['ausblenden']:.0f}"


def orte_zeilen(ex, res):
    out = {}
    for o in ("zuhause", "gym", "unterwegs"):
        out[o] = zaehle(ex, res, lambda x, o=o: o in x["orte"] and x["typ"] in TRAINING)
    return out


def kat_zeilen(ex, res):
    cats = sorted({x["category"] for x in ex})
    return {c: zaehle(ex, res, lambda x, c=c: x["category"] == c and x["typ"] in TRAINING) for c in cats}


def pruefe_waechter(db, ex, szen, cache):
    verletzt = []
    for (cid, sz, eid, soll, grund) in W:
        if cid not in szen or (sz != "standard" and sz not in szen[cid] and sz != "streng-beugung"):
            verletzt.append((cid, sz, eid, soll, "Szenario existiert nicht")); continue
        key = (cid, sz)
        if key not in cache:
            cache[key] = auswerten(db, ex, [(cid, szen_ant(szen, cid, sz))])
        if eid not in cache[key]:
            verletzt.append((cid, sz, eid, soll, "Übung existiert nicht")); continue
        st = cache[key][eid]["status"]
        op, ziel = soll.split()
        ok = {">=": RANG[st] >= RANG[ziel], "<=": RANG[st] <= RANG[ziel], "=": st == ziel}[op]
        if not ok:
            verletzt.append((cid, sz, eid, soll, f"ist {st}" + (f" ({grund})" if grund else "")))
    return verletzt


def falsch_negativ_kandidaten(db, ex, szen, faktoren, cache, szenario="typisch", max_pro=10):
    """Heuristik: Status „ok“, aber ein Faktor ≥ 2 der Beschwerde-Region hat in diesem Szenario keine wirksame Grenze (weder Vorsicht noch Hinweis)."""
    out = {}
    for c in db["conditions"]:
        cid = c["id"]
        if szenario != "standard" and szenario not in szen.get(cid, {}): continue
        key = (cid, szenario)
        if key not in cache:
            cache[key] = auswerten(db, ex, [(cid, szen_ant(szen, cid, szenario))])
        res = cache[key]
        g, _, _ = ce.grenzen_berechnen(c, szen_ant(szen, cid, szenario))
        regs = set(c["region"])
        rel = {f for f, d in faktoren.items() if regs & set(d["region"])} - {"intensitaet", "balance-sturz", "rueckenlage", "bauchlage", "seitlage", "boden-lagewechsel"}
        rel |= set(g)
        offen = {f for f in rel if f not in g or (g[f].get("vorsicht_ab") is None and g[f].get("ausblenden_ab") is None and g[f].get("hinweis_ab") is None)}
        liste = []
        for x in ex:
            r = res[x["id"]]
            if r["status"] != "ok" or r["anpassung"]: continue
            if x["typ"] not in TRAINING: continue
            cand = {f: v for f, v in x["belastung"].items() if f in offen and v >= 2 and f in faktoren and (regs & set(faktoren[f]["region"]))}
            if cand:
                liste.append((x["id"], cand))
        out[cid] = liste
    return out


def main(argv):
    db, ex, szen, faktoren = lade()
    nur = argv[argv.index("--nur") + 1] if "--nur" in argv else None
    md_pfad = argv[argv.index("--md") + 1] if "--md" in argv else None
    cache = {}
    L = []   # Markdown-Zeilen
    P = lambda s="": (L.append(s), print(s) if not md_pfad else None)

    # 1. je Beschwerde ------------------------------------------------------------------------------------------------
    P("## Je Beschwerde: ok / Vorsicht / ausgeblendet in % (alle 702 Übungen)")
    P()
    P("„standard“ = keine Frage beantwortet (konservative Standardwerte). „typisch“ = übliche Antworten. Die Anteile gelten für alle Übungen; Reha, Dehnen und Mobilität bleiben meist ok.")
    P()
    P("| Beschwerde | standard | typisch | mild | streng | weitere |")
    P("|---|---|---|---|---|---|")
    ueberschr = []
    for c in db["conditions"]:
        cid = c["id"]
        if nur and cid != nur: continue
        zellen = {}
        andere = []
        for name in ["standard"] + list(szen[cid]):
            res = cache.setdefault((cid, name), auswerten(db, ex, [(cid, szen_ant(szen, cid, name))]))
            z = zaehle(ex, res)
            zellen[name] = z
            if name not in ("standard", "typisch", "mild", "streng"): andere.append(f"{name}: {fmt(z)}")
        P(f"| {c['name_kurz']} | {fmt(zellen['standard'])} | {fmt(zellen['typisch'])} | {fmt(zellen['mild']) if 'mild' in zellen else '–'} | {fmt(zellen['streng']) if 'streng' in zellen else '–'} | {'; '.join(andere) or '–'} |")
        if zellen["typisch"]["vorsicht"] > VORSICHT_SOLL: ueberschr.append((cid, zellen["typisch"]["vorsicht"]))
    P()
    P(f"Typische Antworten mit mehr als {VORSICHT_SOLL:.0f} % „Vorsicht“: " + (", ".join(f"{a} ({b:.0f} %)" for a, b in ueberschr) if ueberschr else "keine."))
    P()

    # 2. Orte und Kategorien für typische Szenarien ---------------------------------------------------------------------
    P("## Typisches Szenario je Ort (nur Trainingsübungen: kraft, hiit, cardio, balance): Vorsicht-Anteil % / ausgeblendet %")
    P()
    P("| Beschwerde | zuhause | Gym | unterwegs |")
    P("|---|---|---|---|")
    for c in db["conditions"]:
        cid = c["id"]
        if nur and cid != nur: continue
        o = orte_zeilen(ex, cache[(cid, "typisch")])
        P(f"| {c['name_kurz']} | " + " | ".join(f"{o[k]['vorsicht']:.0f} / {o[k]['ausblenden']:.0f}" for k in ("zuhause", "gym", "unterwegs")) + " |")
    P()

    # 3. Kombinationen ---------------------------------------------------------------------------------------------------
    P("## Kombinationen")
    P()
    P("| Kombination | ok | Vorsicht | ausgeblendet | zuhause V/A | Gym V/A | unterwegs V/A |")
    P("|---|---|---|---|---|---|---|")
    komb_res = {}
    for name, teile in KOMBIS.items():
        aktiv = [(cid, szen_ant(szen, cid, sz)) for cid, sz in teile]
        res = auswerten(db, ex, aktiv)
        komb_res[name] = res
        z = zaehle(ex, res)
        zt = zaehle(ex, res, lambda x: x["typ"] in TRAINING)
        o = orte_zeilen(ex, res)
        P(f"| {name} | {z['ok']:.0f} % | {z['vorsicht']:.0f} % | {z['ausblenden']:.0f} % | " + " | ".join(f"{o[k]['vorsicht']:.0f} / {o[k]['ausblenden']:.0f}" for k in ("zuhause", "gym", "unterwegs")) + " |")
    P()

    # 4. Muskelgruppen (Kategorie) je Kombination ---------------------------------------------------------------------
    P("## Kategorien (Muskelgruppen) – Referenz-Kombinationen, nur Trainingsübungen: ok / Vorsicht / ausgeblendet (Anzahl)")
    P()
    for name in list(KOMBIS)[:2] + ["Rücken + Hüftarthrose + Knie-Arthrose", "Teilbelastung + Rotatorenmanschette (Krücken und Schulter)"]:
        k = kat_zeilen(ex, komb_res[name])
        P(f"**{name}**")
        P()
        P("| Kategorie | " + " | ".join(k) + " |")
        P("|---|" + "---|" * len(k))
        P("| ok / V / A | " + " | ".join(f"{v['ok_n']}/{v['v_n']}/{v['a_n']}" for v in k.values()) + " |")
        P()
        leer = [c for c, v in k.items() if v["ok_n"] == 0]
        P("Kategorien ohne eine einzige ok-Übung: " + (", ".join(leer) if leer else "keine") + ".")
        P()
    # Orte-Abdeckung je Kategorie für die Referenz-Kombination
    P("## Abdeckung je Ort und Kategorie – Beispielnutzer realistisch (Anzahl ok + Vorsicht der Trainingsübungen)")
    P()
    res = komb_res[list(KOMBIS)[0]]
    cats = sorted({x["category"] for x in ex})
    P("| Ort | " + " | ".join(cats) + " |")
    P("|---|" + "---|" * len(cats))
    for o in ("zuhause", "gym", "unterwegs"):
        zeile = []
        for ccat in cats:
            z = zaehle(ex, res, lambda x, o=o, ccat=ccat: o in x["orte"] and x["category"] == ccat and x["typ"] in TRAINING)
            zeile.append(f"{z['ok_n']}+{z['v_n']}")
        P(f"| {o} | " + " | ".join(zeile) + " |")
    P()

    # 4b. Seiten ---------------------------------------------------------------------------------------------------------
    modell = ce.lade_seitenmodell()
    P("## Seitenweise Bewertung (Schema v1.3)")
    P()
    P("Betroffene Seite = rechts, typische Antworten. Spalte „einseitige Übungen“ = Übungen mit Seitenmodell der passenden Gliedmaße (Bein bzw. Arm). "
      "„ok gesamt“ = ok ohne Seitenmodell (beide Seiten gleich), „links ok“ = ok bei Ausführung auf der gesunden linken Seite, „wieder ok“ = ohne Seitenmodell nicht ok, links ok, "
      "„nicht mehr gesperrt“ = ohne Seitenmodell ausgeblendet, links jetzt sichtbar.")
    P()
    P("| Beschwerde (rechts) | einseitige Übungen | ok gesamt | links ok | rechts ok | wieder ok | nicht mehr gesperrt |")
    P("|---|---|---|---|---|---|---|")
    sum_w = sum_a = 0
    for c, z in seiten_effekt(db, ex, szen, modell):
        if nur and c["id"] != nur: continue
        P(f"| {c['name_kurz']} | {z['n']} | {z['voll_ok']} | {z['links_ok']} | {z['rechts_ok']} | {z['wieder_ok']} | {z['von_aus']} |")
    P()
    P("Kombinationen mit Seiten (alle 702 Übungen, ok / Vorsicht / ausgeblendet in %; „beste Seite“ = Status, mit dem die Übung in der Liste erscheint; „ohne Seitenmodell“ = alle Beschwerden beidseitig):")
    P()
    P("| Kombination | ohne Seitenmodell | beste Seite | nur linke Ausführung | nur rechte Ausführung | einseitige Übungen mit Seiten |")
    P("|---|---|---|---|---|---|")
    for name, teile in KOMBIS_SEITEN.items():
        aktiv = [(cid, szen_ant(szen, cid, sz), sd) for cid, sz, sd in teile]
        ohne = auswerten(db, ex, [(a[0], a[1], None) for a in aktiv])
        mit = ce.bewerte_alle(db, aktiv, ex)
        mit_d = {r["id"]: r for r in mit}
        def zeile(f):
            n = collections.Counter(f(r) for r in mit_d.values())
            tot = sum(n.values())
            return f"{100*n['ok']/tot:.0f} / {100*n['vorsicht']/tot:.0f} / {100*n['ausblenden']/tot:.0f}"
        n0 = collections.Counter(r["status"] for r in ohne.values()); tot = sum(n0.values())
        gesplittet = sum(1 for r in mit if "seiten" in r)
        P(f"| {name} | {100*n0['ok']/tot:.0f} / {100*n0['vorsicht']/tot:.0f} / {100*n0['ausblenden']/tot:.0f} | {zeile(lambda r: r['status'])} | "
          f"{zeile(lambda r: r['seiten']['links']['status'] if 'seiten' in r else r['status'])} | {zeile(lambda r: r['seiten']['rechts']['status'] if 'seiten' in r else r['status'])} | {gesplittet} |")
    P()
    vs = pruefe_seiten_waechter(db, ex, szen)
    P(f"Seiten-Wächter: {len(WS)} geprüft, {len(vs)} verletzt.")
    for (cid, sz, eid, soll, info) in vs:
        P(f"- **VERLETZT** {cid}/{sz}: {eid} soll {soll} – {info}")
    P()

    # 5. Wächter -------------------------------------------------------------------------------------------------------
    verletzt = pruefe_waechter(db, ex, szen, cache)
    P(f"## Wächter (Pflicht-Status einzelner Übungen): {len(W)} geprüft, {len(verletzt)} verletzt")
    P()
    for (cid, sz, eid, soll, info) in verletzt:
        P(f"- **VERLETZT** {cid}/{sz}: {eid} soll {soll} – {info}")
    if not verletzt: P("Alle Wächter bestanden.")
    P()

    # 6. Falsch-Negativ-Kandidaten ------------------------------------------------------------------------------------
    P("## Mögliche Falsch-Negative (Heuristik)")
    P()
    P("Übung ist „ok“ (ohne Anpassung), hat aber einen Faktor ≥ 2 aus der Region der Beschwerde, für den in diesem Szenario **keine** Grenze (auch kein Hinweis) gesetzt ist. "
      "Das sind Kandidaten zur Prüfung, keine Fehler – oft ist die Lücke gewollt (z. B. Reha-Übungen).")
    P()
    fn_gesamt = 0
    for szenario in ("typisch", "standard"):
        fn = falsch_negativ_kandidaten(db, ex, szen, faktoren, cache, szenario)
        P(f"**Szenario {szenario}:**")
        P()
        P("| Beschwerde | Kandidaten | Beispiele (Übung: ungeregelte Faktoren) |")
        P("|---|---|---|")
        for cid, liste in fn.items():
            if nur and cid != nur: continue
            if not liste: continue
            fn_gesamt += len(liste) if szenario == "typisch" else 0
            bsp = "; ".join(f"{e}: " + ", ".join(f"{f} {v}" for f, v in c.items()) for e, c in liste[:5])
            P(f"| {cid} | {len(liste)} | {bsp} |")
        P()

    if md_pfad:
        open(md_pfad, "w", encoding="utf-8").write("\n".join(L) + "\n")
        print(f"geschrieben: {md_pfad}")
    print(f"Wächter: {len(W)} geprüft, {len(verletzt)} verletzt; Seiten-Wächter: {len(WS)} geprüft, {len(vs)} verletzt; typische Szenarien über {VORSICHT_SOLL:.0f} % Vorsicht: {len(ueberschr)}; Falsch-Negativ-Kandidaten (typisch): {fn_gesamt}")
    return 1 if (verletzt or ueberschr or vs) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
