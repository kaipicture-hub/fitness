#!/usr/bin/env python3
"""Erzeugt data/seitenmodell.json: seitenweise Einstufung der einseitigen Übungen (unilateral: true).

Je Übung: `glied` (bein | arm = Gliedmaße, die die Seite bestimmt) und `gegenseite` (Rolle der anderen Gliedmaße, wenn die
GESUNDE Seite trainiert wird):
  frei    – Gegenseite ruht/hängt/liegt (Einbeinstand, Pistol, einarmiges Drücken): betroffene Seite zählt nur, wenn sie arbeitet
  traegt  – Gegenseite trägt mit (Ausfallschritt, Stützhand beim Rudern): Status der Gegenseite höchstens „Vorsicht“
            Ausnahme: Stützfaktoren (STUETZFAKTOREN, z. B. fuss-belastung, arm-stuetz) zählen voll – die Gegenseite trägt diese Last selbst
  steht   – Gegenseite ist Standbein/Stützglied und trägt voll (Kickback stehend): Status wie bei der betroffenen Seite
Übungen ohne Eintrag (Rumpfrotation, Seitstütz …) werden nicht seitenweise bewertet (beide Seiten gelten, konservativ).
Aufruf: python3 tools/seitenmodell_build.py   (schreibt die Datei, prüft gegen exercises.json)
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")

BEIN_TRAEGT = """kosaken-kniebeuge split-squat kh-split-squat band-split-squat mp-split-squat bulgarian-split-squat kh-bulgarian-split-squat
lh-bulgarian-split-squat trx-ausfallschritt-haengend kh-ausfallschritt-seitlich kh-rdl-b-stance hueftbeuger-dehnung-kniend
hueftbeuger-dehnung-stehend couch-stretch weltbeste-dehnung terminal-knee-extension waden-dehnung-wand
soleus-dehnung sprunggelenk-mobilisation taube seitstuetz-clamshell
step-up kh-step-up step-up-seitlich eselstritt fire-hydrant miniband-fire-hydrant clamshell clamshell-miniband seitliches-beinheben""".split()
BEIN_STEHT = """beinbeuger-stehend beinbeuger-kabel-stehend kabel-adduktion adduktion-band-stehend band-hueftbeugung kickback-stehend
kabel-gesaess-kickback kabel-kickback-gebeugt band-kickback glute-kickback-maschine stehende-abduktion kabel-abduktion
quadrizeps-dehnung-stehend beinbeuger-dehnung-stehend hueft-cars beinpendel beinpendel-seitlich massageball-fuss adduktoren-dehnung-seitlich""".split()
BEIN_FREI = """beinpresse-einbeinig band-beinpresse-liegend box-kniebeuge-einbeinig trx-pistol-assistiert skater-kniebeuge shrimp-kniebeuge
pistol-squat step-down-seitlich step-down beinstrecker-einbeinig band-beinstrecker-sitzend
quadrizeps-anspannen beinheben-gestreckt rdl-einbeinig kh-rdl-einbeinig kb-rdl-einbeinig adduktion-seitlage copenhagen-plank
copenhagen-plank-kurz einbeinstand einbeinstand-instabil y-balance glute-bridge-einbeinig hip-thrust-einbeinig
beinheben-bauchlage hip-airplane hip-hitch
wadenheben-einbeinig wadenheben-exzentrisch kh-wadenheben-einbeinig kb-wadenheben-einbeinig band-wadendruecken band-dorsalflexion
band-eversion band-inversion kurzer-fuss skorpion beinbeuger-dehnung-band fusskreisen fuss-alphabet figur-vier-dehnung
gesaess-dehnung-sitzend knie-zur-brust foam-roller-oberschenkel foam-roller-beinbeuger foam-roller-gesaess foam-roller-adduktoren
foam-roller-waden fersen-rutschen knie-streckung-passiv ischias-nervengleiten""".split()
ARM_TRAEGT = """liegestuetz-archer kh-rudern-einarmig kb-rudern landmine-rudern kabel-kickback
band-trizeps-kickback bizepscurl-handtuch turkish-get-up schulter-querzug sleeper-stretch
codman-pendel kh-aussenrotation-seitlage""".split()
# Opus 04.12.2026: Gegenarm hält Last über Kopf bzw. drückt mit voller Kraft gegen -> keine Seitenentlastung
ARM_STEHT = """klimmzug-archer klimmzug-einarmig-assistiert bizepscurl-selbstwiderstand trizeps-dehnung""".split()
ARM_FREI = """liegestuetz-einarmig kb-bodendruecken kabel-crossover-einarmig latzug-einarmig kabel-rudern-einarmig band-rudern-einarmig
trx-power-pull tuerrahmen-rudern kh-schulterdruecken-einarmig kb-schulterdruecken kb-bottoms-up-press landmine-press landmine-press-kniend
kb-push-press kh-seitheben-weggelehnt kabel-seitheben seitheben-isometrisch-wand kabel-aussenrotation
band-aussenrotation kabel-innenrotation band-innenrotation band-serratus-punch konzentrationscurl kh-scottcurl kh-scottcurl-schraegbank
kabel-curl-einarmig bayesian-curl kb-curl-einarmig kh-trizeps-ueberkopf-einarmig kabel-trizeps-einarmig kh-unterarm-rotation
kb-bottoms-up-halten handtrainer isometrischer-handgriff suitcase-carry kb-ueberkopf-tragen kb-clean kb-clean-press kb-snatch kh-snatch
kb-swing-einarmig brustdehnung-tuer massageball-brust lat-dehnung-stehend bizeps-dehnung-wand schulter-cars foam-roller-latissimus""".split()

# Stützfaktoren: bei `traegt` trägt/stützt die betroffene Gegenseite selbst -> diese Faktoren werden NICHT auf „Vorsicht“ gedeckelt
# (Opus 04.12.2026: Entlastung/Teilbelastung, Gips, Schulter-OP mit Stützhand).
STUETZFAKTOREN = {"bein": ["fuss-belastung", "knien", "seitlage"], "arm": ["arm-stuetz", "handgelenk-streckung", "seitlage"]}

TEXTE = {
    "frei": "Die andere Seite ruht oder hängt frei; nur die arbeitende Seite zählt.",
    "traegt": "Die andere Seite trägt mit (Stütz-/Standfunktion): dort höchstens „Vorsicht“ – Stützfaktoren (stuetzfaktoren) zählen voll.",
    "steht": "Die andere Seite ist Standbein bzw. Stütze und trägt voll: gleicher Status wie die betroffene Seite.",
}


def baue():
    ex = {x["id"]: x for x in json.load(open(os.path.join(DATA, "exercises.json"), encoding="utf-8"))}
    ue = {}
    for glied, rolle, ids in (("bein", "traegt", BEIN_TRAEGT), ("bein", "steht", BEIN_STEHT), ("bein", "frei", BEIN_FREI),
                              ("arm", "traegt", ARM_TRAEGT), ("arm", "steht", ARM_STEHT), ("arm", "frei", ARM_FREI)):
        for i in ids:
            if i in ue: raise SystemExit(f"doppelt: {i}")
            if i not in ex: raise SystemExit(f"unbekannt: {i}")
            if not ex[i]["unilateral"]: raise SystemExit(f"nicht unilateral: {i}")
            ue[i] = {"glied": glied, "gegenseite": rolle}
    ohne = sorted(i for i, x in ex.items() if x["unilateral"] and i not in ue)
    return {"schema_version": 1,
            "beschreibung": "Seitenmodell der einseitigen Übungen (unilateral: true). Quelle: tools/seitenmodell_build.py. "
                            "glied = Gliedmaße, nach der die Seite der Beschwerde bewertet wird; gegenseite = Rolle der anderen Gliedmaße, wenn die gesunde Seite trainiert wird. "
                            "Übungen in ohne_aufteilung (Rumpf, Rotation, Seitstütz) werden nicht seitenweise bewertet.",
            "gegenseite": TEXTE, "stuetzfaktoren": STUETZFAKTOREN, "uebungen": dict(sorted(ue.items())), "ohne_aufteilung": ohne}


if __name__ == "__main__":
    m = baue()
    json.dump(m, open(os.path.join(DATA, "seitenmodell.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    from collections import Counter
    print(len(m["uebungen"]), "Übungen im Modell,", len(m["ohne_aufteilung"]), "ohne Aufteilung;",
          dict(Counter((v["glied"], v["gegenseite"]) for v in m["uebungen"].values())))
    print("ohne:", ", ".join(m["ohne_aufteilung"]))
