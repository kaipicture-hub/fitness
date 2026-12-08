#!/usr/bin/env python3
"""Ersatzübungen – Python-Referenz (WP5). Der TS-Port (web/core/src/suche/ersatz.ts) muss exakt dasselbe liefern
(Golden: web/tests/golden/ersatz.json, erzeugt von tools/golden_export.py).  Nur Entwicklung – wird nie ausgeliefert.

Regel (fachlich, deterministisch, ohne Zufall):
  Kandidat c ersetzt Übung x, wenn ALLE harten Bedingungen gelten:
    1. c != x, gleicher `typ` und gleiche `muskel_rolle` (Kraft ersetzt Kraft, Dehnung ersetzt Dehnung; kein Wechsel Training <-> Dehnung)
    2. gleiches `muster`
    3. `bewegung`: mindestens eine gemeinsame Gelenkaktion
    4. `muscles_hint.primary`: mindestens ein gemeinsamer Hauptmuskel
    5. verfügbar: jede Equipment-Gruppe von c wird vom (um „ersetzt“ abgeschlossenen) Equipment-Profil erfüllt;
       optional `ort` (zuhause|gym|unterwegs): c muss an diesem Ort machbar sein (c["orte"]; gilt nur, wenn ort angegeben ist)
    6. belastungskonform (Schnittstelle zur Beschwerden-Engine: Status je Übung, Rang ok 0 < vorsicht 1 < unbewertet 2 < ausblenden 3):
       Status von c ist ok oder vorsicht UND Rang(c) <= Rang(x)  („nicht schlechter“). Ohne Bewertung (status None, keine
       Beschwerden) sind alle ok; fehlt bei vorhandener Bewertung eine Übung, gilt sie als „unbewertet“ (fail-safe, Opus-Abnahme).
       Bei einseitigen Übungen zählt `status_schlechteste` (schlechtere Seite), sonst `status`.
    7. optional `hotel` (Hotelmodus, SPEC: unterwegs ∧ platz=klein ∧ leise ∧ ¬draussen): c muss hoteltauglich sein.
  Die Familie ist kein Filter, sondern eine Rangstufe („gleiche Familie zuerst“): so bleibt auch bei Familien mit einer
  einzigen Übung (61 von 203) ein Ersatz möglich. Der Statusrang steht VOR der Familie (Opus-Abnahme 08.12.2026): wer wegen
  einer Beschwerde ersetzt, bekommt zuerst unbedenkliche Übungen, dann die mit Vorsicht.
  Rangfolge (aufsteigend, alles deterministisch):
    (Statusrang, andere Familie 0/1, Bewegung nicht identisch 0/1, Hauptmuskeln nicht identisch 0/1, |schwierigkeit - schwierigkeit(x)|,
     prioritaet, id)      -- id nach Codepoint
  Begründung je Treffer: genau 5 Codes, in dieser Reihenfolge:
    familie:      gleiche-familie | andere-familie
    bewegung:     bewegung-gleich (Mengen identisch) | bewegung-aehnlich
    hauptmuskel:  hauptmuskel-gleich (Mengen identisch) | hauptmuskel-teilweise
    schwierigkeit: schwierigkeit-gleich | schwierigkeit-leichter | schwierigkeit-schwerer
    belastung:    belastung-ok | belastung-vorsicht
Aufruf: python3 tools/ersatz_referenz.py <uebung-id> [--have id,id,...|alles] [--ort zuhause|gym|unterwegs] [--n 5]
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(os.path.dirname(HERE), "data")
sys.path.insert(0, DATA)
import merge  # noqa: E402

STATUS_RANG = {"ok": 0, "vorsicht": 1, "unbewertet": 2, "ausblenden": 3}
STANDARD_N = 5


def status_von(erg):
    """Status einer Bewertung (Golden-Form `ergebnis`): bei einseitigen Übungen die schlechtere Seite."""
    return erg.get("status_schlechteste", erg["status"])


def lade():
    katalog = json.load(open(os.path.join(DATA, "exercises.json"), encoding="utf-8"))
    eq = {e["id"]: e for e in json.load(open(os.path.join(DATA, "equipment.json"), encoding="utf-8"))}
    return katalog, eq


def hotel_tauglich(x):
    """Hotelmodus (SPEC Orte/Umgebung): unterwegs machbar, wenig Platz, leise, drinnen."""
    u = x.get("umgebung", {})
    return "unterwegs" in x["orte"] and u.get("platz") == "klein" and u.get("leise") is True and not u.get("draussen")


def ersatz(katalog, eq, uebung_id, have, status=None, ort=None, n=STANDARD_N, hotel=False):
    """-> {"anzahl": Zahl aller geeigneten Kandidaten, "treffer": [{"id", "gruende": [5 Codes]}]} (höchstens n).
    have: Equipment-IDs, UNEXPANDIERT (der Abschluss über „ersetzt“ geschieht hier). status: {id: Status} oder None (alle ok)."""
    expand, available = merge.equipment_logik(eq)
    h = expand(have)
    by_id = {x["id"]: x for x in katalog}
    x = by_id[uebung_id]
    st = (lambda i: "ok") if status is None else (lambda i: status.get(i, "unbewertet"))
    rang_x = STATUS_RANG[st(uebung_id)]
    px, mx, bx = set(x["muscles_hint"]["primary"]), x["muskel_rolle"], set(x["bewegung"])
    kand = []
    for c in katalog:
        if c["id"] == x["id"] or c["typ"] != x["typ"] or c["muskel_rolle"] != mx or c["muster"] != x["muster"]:
            continue
        bc, pc = set(c["bewegung"]), set(c["muscles_hint"]["primary"])
        if not (bc & bx) or not (pc & px):
            continue
        if not available(c, h) or (ort is not None and ort not in c["orte"]) or (hotel and not hotel_tauglich(c)):
            continue
        s = st(c["id"])
        if s not in ("ok", "vorsicht") or STATUS_RANG[s] > rang_x:
            continue
        fam = c["familie"] == x["familie"]
        bgl, pgl = bc == bx, pc == px
        d = c["schwierigkeit"] - x["schwierigkeit"]
        gr = ["gleiche-familie" if fam else "andere-familie",
              "bewegung-gleich" if bgl else "bewegung-aehnlich",
              "hauptmuskel-gleich" if pgl else "hauptmuskel-teilweise",
              "schwierigkeit-gleich" if d == 0 else ("schwierigkeit-leichter" if d < 0 else "schwierigkeit-schwerer"),
              "belastung-ok" if s == "ok" else "belastung-vorsicht"]
        kand.append(((STATUS_RANG[s], 0 if fam else 1, 0 if bgl else 1, 0 if pgl else 1, abs(d), c["prioritaet"], c["id"]), c["id"], gr))
    kand.sort(key=lambda k: k[0])
    return {"anzahl": len(kand), "treffer": [{"id": i, "gruende": g} for _, i, g in kand[:n]]}


def main(argv):
    if not argv:
        print(__doc__); return 2
    katalog, eq = lade()
    have = None; ort = None; n = STANDARD_N
    if "--have" in argv:
        v = argv[argv.index("--have") + 1]
        have = set(eq) if v == "alles" else set(v.split(","))
    if have is None:
        have = {q for q, e in eq.items() if e["standard_vorhanden"]}
    if "--ort" in argv: ort = argv[argv.index("--ort") + 1]
    if "--n" in argv: n = int(argv[argv.index("--n") + 1])
    r = ersatz(katalog, eq, argv[0], have, None, ort, n)
    print(json.dumps(r, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
