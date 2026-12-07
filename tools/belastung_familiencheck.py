"""Familiencheck nach der Belastungs-Befüllung. Nutzung: python3 tools/belastung_familiencheck.py [--min-diff 2] [--strikt]
Liest data/parts/*.json (Quelle) und data/belastung_vorgaben.json. Berücksichtigt Übungen mit nicht-leerem Profil oder belastung_geprueft.
`intensitaet` wird nie geprüft (berechnet aus met durch merge.py, steht nicht in data/parts).
Meldet: (1) Ausreißer je Familie und je (muster, Hauptbewegung): Faktor-Spanne >= min-diff ohne Begründung,
(2) Profilwerte unter den Mindestwerten aus Anpassungen, (3) Abweichung von Anker/Referenzprofil,
(4) Lage im Namen (liegend, kniend, Bauchlage, Seitlage, Schrägbank …), aber Lagefaktor fehlt im Profil.
Vergleichsgruppen (SPEC v3, Befüllregel 3: Unterschiede nur durch Gerät/Position/Last):
- Lage-/Stützfaktoren (rueckenlage, bauchlage, seitlage, knien, kopf-tief, arm-stuetz, boden-lagewechsel, fuss-belastung,
  fuss-stabilitaet, balance-sturz, zehen-streckung, sprunggelenk-streckung, handgelenk-streckung) werden nur innerhalb einer
  Familie mit gleicher Lage-Signatur (übrige gesetzte Lagefaktoren) verglichen;
- Lastfaktoren (wirbelsaeule-axial, pressatmung, bauchdruck, griff) nur innerhalb gleicher Geräteklasse
  (stange | hand | landmine | kabel | band | maschine | koerper | zug);
- alle übrigen Faktoren (Gelenkwinkel, Bewegung) über die ganze Familie. `--strikt` vergleicht alles über die ganze Familie (viele Median-0-Artefakte).
Begründungen (optional): data/belastung_begruendungen.json {uebungs_id: {faktor: "Text"}} – begründete Abweichungen werden nicht gemeldet.
Ausnahme-Schlüssel "_lage" je Übung: {"_lage": {"rueckenlage": "Text"}} begründet fehlende Lagefaktoren (Prüfung 4).
Exit-Code 1, wenn Meldungen vorliegen."""
import json, glob, os, re, sys
from collections import defaultdict
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
mind = 2
if "--min-diff" in sys.argv: mind = int(sys.argv[sys.argv.index("--min-diff") + 1])
STRIKT = "--strikt" in sys.argv
SIM = float(sys.argv[sys.argv.index("--sim") + 1]) if "--sim" in sys.argv else 0.8
V = json.load(open(os.path.join(R, "data/belastung_vorgaben.json"), encoding="utf-8"))["uebungen"]
bp = os.path.join(R, "data/belastung_begruendungen.json")
beg = json.load(open(bp, encoding="utf-8")) if os.path.exists(bp) else {}
ex = {}
for f in sorted(glob.glob(os.path.join(R, "data/parts/*.json"))):
    for x in json.load(open(f, encoding="utf-8")): ex[x["id"]] = x
def prof(x): return {k: v for k, v in x.get("belastung", {}).items() if k != "intensitaet"}
bef = {i: x for i, x in ex.items() if prof(x) or x.get("belastung_geprueft")}
def aehnlich(a, b, f):
    """Anteil gleicher Werte über die Vereinigung der Faktoren (ohne f)."""
    ks = (set(a) | set(b)) - {f}
    if not ks: return 0.0
    return sum(1 for k in ks if a.get(k, 0) == b.get(k, 0)) / len(ks)
meld = []
def gruppe(name, keyf):
    g = defaultdict(list)
    for i, x in bef.items(): g[keyf(i, x)].append(i)
    for key, ids in g.items():
        for a_ in range(len(ids)):
            for b_ in range(a_ + 1, len(ids)):
                i, j = ids[a_], ids[b_]
                pi, pj = prof(ex[i]), prof(ex[j])
                for f in set(pi) | set(pj):
                    di = pi.get(f, 0) - pj.get(f, 0)
                    if abs(di) < mind: continue
                    sim = aehnlich(pi, pj, f) if not STRIKT else 1.0
                    if sim < SIM: continue
                    # höherer/niedrigerer Wert: beide Übungen melden, sofern nicht begründet
                    if f in beg.get(i, {}) or f in beg.get(j, {}): continue
                    meld.append(f"{name} {key}: {i} {f}={pi.get(f, 0)} vs {j} {f}={pj.get(f, 0)} (Ähnlichkeit {sim:.2f})")
gruppe("Familie", lambda i, x: x["familie"])
gruppe("Muster/Bewegung", lambda i, x: f"{x['muster']}/{(x['bewegung'] or ['-'])[0]}")
for i, x in bef.items():
    v = V.get(i, {}); p = prof(x)
    for f, m in v.get("mindestwerte", {}).items():
        if p.get(f, 0) < m: meld.append(f"Mindestwert {i}: {f}={p.get(f, 0)} < {m} (Anpassung)")
    for src in ("anker", "referenzprofil"):
        for f, s in v.get(src, {}).items():
            if f == "intensitaet": continue  # berechnet, nicht in der Quelle
            if p.get(f, 0) != s and f not in beg.get(i, {}): meld.append(f"{src} {i}: {f}={p.get(f, 0)} statt {s}")
# (4) Lage im Namen/Equipment, aber Lagefaktor fehlt
NAME = [("rueckenlage", r"(?<!f)liegend|rückenlage|bankdrücken|bodendrücken|fliegende \((kurzhantel|kabel)\)|crunch \(negativ|bridge|hip thrust|pullover|sit-up"),
        ("bauchlage", r"bauchlage|superman|brustauflage"),
        ("seitlage", r"seitlage|clamshell|seitstütz"),
        ("knien", r"kniend|vierfüßler|bird dog|fire hydrant")]
AUSNAHME = {"rueckenlage": r"kniend|stehend|\(ohne|hindu|spiderman|beinbeuger", "knien": r"zum ellbogen"}
for i, x in bef.items():
    n = x["name"].lower(); p = prof(x)
    for fk, rx in NAME:
        if re.search(rx, n) and not re.search(AUSNAHME.get(fk, "(?!x)x"), n) and fk not in p and fk not in beg.get(i, {}).get("_lage", {}):
            meld.append(f"Lage {i}: Name '{x['name']}' deutet auf {fk}, Profil ohne {fk}")
meld = sorted(set(meld))
print(f"{len(bef)} befüllte Übungen geprüft, {len(meld)} Meldungen{' (strikt)' if STRIKT else ''}")
for m in meld: print(" -", m)
sys.exit(1 if meld else 0)
