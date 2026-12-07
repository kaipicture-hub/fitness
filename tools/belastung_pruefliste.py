"""Erzeugt out/review/belastung_pruefliste.md für die Zweitprüfung (Opus).
(a) je 10 unsicherste Bewertungen je Batch (UNSICHER unten, Stand nach Abgleich), (b) alle Änderungen des Abgleichs
(out/review/belastung_aenderungen.json), (c) Zufallsstichprobe (SEED, nach Kategorie geschichtet, 40 Übungen, ohne (a)).
Nutzung: python3 tools/belastung_pruefliste.py   (reproduzierbar, Seed fest)"""
import json, glob, os, random
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED = 20261203
N = 40
ex = {}; kat = {}
for f in sorted(glob.glob(os.path.join(R, "data/parts/*.json"))):
    for x in json.load(open(f, encoding="utf-8")): ex[x["id"]] = x
B = json.load(open(os.path.join(R, "tools/belastung_batches.json"), encoding="utf-8"))["batches"]
batch_of = {}
for b in B:
    for f in b["dateien"]:
        for x in json.load(open(os.path.join(R, f), encoding="utf-8")): batch_of[x["id"]] = b["batch"]
F = {x["id"]: x for x in json.load(open(os.path.join(R, "data/factors.json"), encoding="utf-8"))["faktoren"]}
REF = json.load(open(os.path.join(R, "data/factors.json"), encoding="utf-8"))["referenzprofile"]["profile"]
UNSICHER = {
 1: [("sissy-squat", "Anker-Werte exakt, zusätzlich sprunggelenk-streckung 2 (Fersen angehoben); knie-scherkraft bewusst 0 (kniende/geschlossene Kette laut Definition) – Position der Faktoren umstritten."),
     ("reverse-nordic", "knien 3, knie-last 3, knie-beugung-tief 3; knie-scherkraft 0 nach Definition (kniende Kette) – Risiko, dass Reha-Nutzer unterschätzt werden."),
     ("trap-bar-kreuzheben", "Wie Kreuzheben-Anker (3er-Block), aber mit knie-beugung-tief/knie-last 2; Wert gegenüber kreuzheben (KL 0) abweichend."),
     ("hackenschmidt", "fuss-belastung 3 (Last im Stand) vs. Beinpresse 2; knie-last 3 laut Anker, knie-beugung-tief 2."),
     ("pendel-kniebeuge", "Wie hackenschmidt übernommen, Maschinenbauart nicht eindeutig (Pendelweg); bauchdruck 1 ohne Anker."),
     ("trx-ausfallschritt-haengend", "balance-sturz 3 / fuss-stabilitaet 3 (Fuß in Schlinge) – über Bulgarian-Referenz hinaus eingeschätzt."),
     ("adduktoren-maschine", "Nur knie-rotation 1 (Batch 1 hielt auch 0 für vertretbar) + fuss-belastung 1 (Abgleich)."),
     ("band-eversion", "Kein passender Faktor; Profil fuss-belastung 1 als Platzhalter (Vorschlag fuss-seitkippung)."),
     ("wadenheben-exzentrisch", "sprunggelenk-streckung 3 und -beugung 3 (Ferse unter Stufenkante, einbeinig exzentrisch) – Doppelanker."),
     ("pogo-spruenge", "knie-last 1 gegen Anker stoss 2 (Bewegung überwiegend Sprunggelenk) – knie-beugung-tief fehlt.")],
 2: [("spider-curl", "bauchlage 3 (Abgleich: Brust auf Schrägbank = Anker kh-rudern-schraegbank), vorher 2."),
     ("trizeps-strecken-koerpergewicht", "ellbogen 3 (Körpergewicht als Hebel), rueckenlage 0 trotz liegender Ausführung am Tisch/Bank? Schrägstütz angenommen."),
     ("bayesian-curl", "schulter-endstellung 2 (Arm hinter dem Körper) ohne Anker; axial 1 neu."),
     ("bizepscurl-tisch", "rueckenlage 2 + schulter-ueberkopf 2 (Rückenlage unter Tisch), Ausführung nicht eindeutig."),
     ("dips-assistiert", "knien 2 (Abgleich), arm-stuetz 2 (Teilgewicht) vs. dips-brust 3."),
     ("liegestuetz-knie", "knien 2 (Mindestwert), arm-stuetz 2 – Stützposition auf Knien nur Näherung."),
     ("fingerliegestuetz", "handgelenk-streckung 3, griff 2 – Fingerstütz ohne Anker."),
     ("kb-bottoms-up-halten", "handgelenk-streckung 2 (Front-Rack-Analogie), fuss-belastung 2; Haltearbeit ohne Pressatmung."),
     ("trx-fliegende", "arm-stuetz 2 (Schrägstütz), ellbogen 2, fuss-belastung 2 – Körpergewicht-Hebel schwer zu eichen."),
     ("liegestuetz-wand", "arm-stuetz 1, handgelenk 1, fuss-belastung 2 (stehend) – Referenz Stufe 1.")],
 3: [("couch-stretch", "knie-beugung-tief 3 (passive Ferse zum Gesäß) vs. Hüftbeuger-Dehnung kniend 1."),
     ("quadrizeps-dehnung-stehend", "knie-beugung-tief 3 (passiv mit Zug), fuss-belastung 3 (Einbeinstand)."),
     ("sleeper-stretch", "seitlage 3 (Druck auf unterer Schulter) – Anker nur Seitstütz/Copenhagen."),
     ("schwimmen-brust", "schulter-ueberkopf 1 (Kraul 3), knie-rotation 2 (Anker), nacken 2."),
     ("wandern", "fuss-stabilitaet 2, balance-sturz 2, knie-last 2 – Geländeabhängig, Standard unklar."),
     ("burpee-ohne-sprung", "boden-lagewechsel 3, hueft-beugung-tief 3 wie Burpee; stoss nur 1."),
     ("krabbengang", "schulter-endstellung 2 (Hände hinter dem Körper) ohne Anker."),
     ("turkish-get-up", "21 Faktoren; Mischwerte (boden-lagewechsel 2, knien 2, balance 2) bei Last-/Bewegungsphase."),
     ("kb-ueberkopf-tragen", "schulter-ueberkopf 3 + balance-sturz 2 bei Dauerlast über Kopf."),
     ("rucking", "knie-last 2, axial 2 (Rucksack) – Lastabhängigkeit.")],
 4: [("pendlay-row", "wirbelsaeule-beugung 3 (Totstart) vs. lh-rudern 2 – Anker-Auslegung."),
     ("t-bar-rudern-brustgestuetzt", "bauchlage 2 (Brustpolster im Stand) – Regel: liegend auf Bank 3."),
     ("kh-kreuzheben", "Abgleich: fuss-belastung 2 (vorher 3), wirbelsaeule-beugung 3 (vorher 2)."),
     ("curtsy-lunge", "Anker-Profil exakt; balance-sturz 2 vs. Ausfallschritt 1."),
     ("front-lever", "bauchdruck 3, hueft-beugung-tief 0 (gestreckt); nacken 1."),
     ("klimmzug-assist-maschine", "knien 2 (Kniepolster) – ohne Anpassung für Polster in der Maschine."),
     ("kb-swing-amerikanisch", "schulter-ueberkopf 3 + axial 2 dynamisch über Kopf."),
     ("hyperextension-ball", "balance-sturz 2 (Ball), bauchlage 2 – Position bauchlings über Ball."),
     ("fire-hydrant", "Vierfüßler wie bird-dog (knien/arm-stuetz/handgelenk 2); sprunggelenk-streckung bewusst 0."),
     ("kabel-pull-through", "axial 1 (Abgleich-Regel: Zug von unten), bauchdruck 1 ohne Anker.")],
 5: [("stomach-vacuum", "Position nicht festgelegt: konservativ Rückenlage (neu), Anpassung 'sitzend'."),
     ("beckenboden-training", "Vorher {}: jetzt Rückenlage 2/boden-lagewechsel 1 (konservativ); Faktor für Beckenbodenlast fehlt im Register."),
     ("ab-roller-stehend", "wirbelsaeule-streckung 3, balance-sturz 3 (Anker), arm-stuetz 3 – Hebel stark ausgelegt."),
     ("stir-the-pot", "knien 0, schulter-ueberkopf 0 (Plank auf Ball) vs. Ab-Roller 3/3."),
     ("band-crunch-kniend", "knien 2 (Anker kabel-crunch 3, Band leichter), sprunggelenk-streckung 2 (Kniestand-Regel)."),
     ("scheibenwischer-liegend", "wirbelsaeule-rotation 2 (Anker 3 nur mit Zusatzgewicht/schnell)."),
     ("crunch-gewicht", "rueckenlage 3 (Last auf dem Rumpf), bauchdruck 2."),
     ("kraehe", "14 Faktoren (arm-stuetz 3, balance 3, hueft-beugung 3, knie-beugung 3) ohne direkten Anker."),
     ("pike-liegestuetz-erhoeht", "kopf-tief 3 (Füße erhöht) vs. pike 2; nacken 2."),
     ("handstand-liegestuetz-frei", "Referenzprofil identisch zur Wandvariante übernommen (balance-sturz 3).")],
}
out = ["# Belastungsprofile – Prüfliste für die Zweitprüfung (Stand: nach Batch-Abgleich, Seed %d)\n" % SEED,
       "Profilkürzel: Faktor-ID=Wert (intensitaet wird berechnet und fehlt). Quelle: `data/parts/*.json`. "
       "Anker/Referenz: `data/factors.json`. Erzeugt von `tools/belastung_pruefliste.py`.\n"]
def prof(i): return {k: v for k, v in ex[i]["belastung"].items() if k != "intensitaet"}
def pstr(i): p = prof(i); return ", ".join(f"{k}={v}" for k, v in p.items()) or "{}"
def auto_begr(i):
    p = prof(i); teile = []
    for f, v in p.items():
        anker = F[f].get("anker_ids", {}).get(str(v), [])
        if i in anker: teile.append(f"{f}={v}: selbst Anker")
        elif anker: teile.append(f"{f}={v}: Stufe-{v}-Anker {', '.join(anker[:3])}")
        else: teile.append(f"{f}={v}: kein Anker dieser Stufe")
    ref = REF.get(i)
    s = "; ".join(teile)
    if ref: s = "Referenzprofil " + ("unverändert; " if all(p.get(k, 0) == v for k, v in ref.items()) else "ABWEICHEND; ") + s
    return s or "leeres Profil"
def zeile(i, text):
    x = ex[i]
    return (f"- **{i}** – {x['name']} (Batch {batch_of[i]}, {x['category']}, familie `{x['familie']}`, equipment {x['equipment']}, MET {x['met']})\n"
            f"  - Profil: {pstr(i)}\n  - Begründung/Unsicherheit: {text}\n")
out.append("## (a) Je 10 unsicherste Bewertungen je Batch\n")
chosen = set()
for b in range(1, 6):
    out.append(f"### Batch {b}\n")
    for i, t in UNSICHER[b]:
        assert i in ex and batch_of[i] == b, (i, b)
        chosen.add(i); out.append(zeile(i, t + " | Anker: " + auto_begr(i)))
out.append("## (b) Änderungen des Abgleichs (Faktor alt → neu)\n")
A = json.load(open(os.path.join(R, "out/review/belastung_aenderungen.json"), encoding="utf-8"))
out.append("| Übung | Faktor | alt → neu | Grund |\n|---|---|---|---|")
for a in A["aenderungen"]: out.append(f"| {a['id']} | {a['faktor']} | {a['alt']} → {a['neu']} | {a['grund']} |")
out.append("\n**Neue Anpassungen** (`anpassungen`):\n")
out.append("| Übung | id | aendert | Text | Grund |\n|---|---|---|---|---|")
for a in A["anpassungen_neu"]: out.append(f"| {a['id']} | {a['anpassung']} | {a['aendert']} | {a['text']} | {a['grund']} |")
out.append("\nWeitere Abgleich-Ergebnisse (Regeln, Faktor-Vorschläge): `out/review/belastung_abgleich.md`; Begründungen: `data/belastung_begruendungen.json`.\n")
out.append(f"## (c) Zufallsstichprobe ({N} Übungen, Seed {SEED}, nach Kategorie geschichtet, ohne Liste (a))\n")
rnd = random.Random(SEED)
cats = {}
for i, x in sorted(ex.items()):
    if i not in chosen: cats.setdefault(x["category"], []).append(i)
tot = sum(len(v) for v in cats.values())
quota = {c: max(1, int(N * len(v) / tot)) for c, v in cats.items()}
rest = sorted(cats, key=lambda c: -(N * len(cats[c]) / tot - quota[c]))
k = 0
while sum(quota.values()) < N: quota[rest[k % len(rest)]] += 1; k += 1
while sum(quota.values()) > N:
    c = max(quota, key=lambda c: quota[c]); quota[c] -= 1
for c in sorted(cats):
    out.append(f"### {c} ({quota[c]})\n")
    for i in rnd.sample(cats[c], quota[c]): out.append(zeile(i, auto_begr(i)))
open(os.path.join(R, "out/review/belastung_pruefliste.md"), "w", encoding="utf-8").write("\n".join(out) + "\n")
print("geschrieben:", len(chosen), "unsicher,", N, "Stichprobe")
