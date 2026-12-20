"""Referenz-Implementierung (Python, Stdlib) + Generator für tests/fixtures/training_golden.json (WP6).
Die Erwartungswerte stammen aus dieser unabhängigen Python-Fassung (tagestyp = Port von planned_type() des Add-ons v0.3);
die TS-Tests prüfen die TS-Fassung dagegen. Das Add-on (WP12) übernimmt die Funktionen.
Aufruf: python3 -I scripts/training_golden_ref.py [ausgabe.json]
"""
import sys
import json, math
from datetime import date, timedelta

def rnd(x, s=0.1):
    n = math.floor(x / s + 0.5 + 1e-9)
    return round(n * s, 6)

# ---------- Fasten-Gate (A6.1, FACHGRUNDLAGEN §7) ----------
FRAGEN = ["schwangerschaft", "essstoerung", "diabetes_typ1", "diabetes_unterzucker", "medikamente_essen", "erkrankung", "op_gewichtsverlust"]
ARZT_BESCHW = ["khk", "bluthochdruck", "herz-kreislauf-sonstiges", "osteoporose", "schwindel-gleichgewicht", "diabetes"]

def sperre_profil(alter, bmi):
    if alter is not None and alter < 18: return True
    return bmi is not None and (bmi < 18.5 or (alter is not None and alter >= 70 and bmi < 22))

def gate_bewerte(e):
    a = e.get("antworten", {}); b = e.get("beschwerden", []); alter = e.get("alter"); bmi = e.get("bmi")
    if (sperre_profil(alter, bmi) or a.get("schwangerschaft") == "ja" or "schwangerschaft" in b
            or a.get("essstoerung") in ("ja", "keine_angabe") or a.get("diabetes_typ1") == "ja"):
        return {"ergebnis": "gesperrt", "bestaetigungen": [], "fehlt": []}
    fehlt = (["alter"] if alter is None else []) + (["bmi"] if bmi is None else []) + [f for f in FRAGEN if f not in a]
    if fehlt: return {"ergebnis": "unvollstaendig", "bestaetigungen": [], "fehlt": fehlt}
    unsicher = lambda x: x in ("ja", "keine_angabe")
    arzt = alter >= 65 or any(unsicher(a[f]) for f in FRAGEN) or any(x in ARZT_BESCHW for x in b)
    if not arzt: return {"ergebnis": "frei", "bestaetigungen": [], "fehlt": []}
    return {"ergebnis": "aerztlich", "bestaetigungen": ["aerztlich", "dosis"] if unsicher(a["diabetes_unterzucker"]) else ["aerztlich"], "fehlt": []}

def freigabe(g, d):
    if not g or not g.get("ergebnis"): return "offen"
    if g["ergebnis"] == "gesperrt": return "gesperrt"
    if g.get("pausiert_seit") and g["pausiert_seit"] <= d: return "pausiert"
    if g.get("naechste_pruefung") and d > g["naechste_pruefung"]: return "abgelaufen"
    if g["ergebnis"] == "aerztlich": return "aerztlich_bestaetigt" if g.get("bestaetigt_am") else "aerztlich_offen"
    return "frei"

def add_monate(d, n):
    y, m, t = int(d[:4]), int(d[5:7]) - 1, int(d[8:10]); m += n; y += m // 12; m %= 12
    import calendar
    return "%04d-%02d-%02d" % (y, m + 1, min(t, calendar.monthrange(y, m + 1)[1]))

def verlauf(g, p):
    if not g or not g.get("ergebnis") or g["ergebnis"] == "gesperrt" or (g.get("pausiert_seit") and g["pausiert_seit"] <= p["heute"]):
        return {"pausieren": False, "neuPruefen": False}
    b = p.get("beschwerden", []); alter = p.get("alter")
    paus = sperre_profil(alter, p.get("bmi")) or "schwangerschaft" in b
    abl = bool(g.get("naechste_pruefung")) and p["heute"] > g["naechste_pruefung"]
    arzt = (alter is not None and alter >= 65) or any(x in ARZT_BESCHW for x in b)
    return {"pausieren": paus, "neuPruefen": (not paus) and (abl or (g["ergebnis"] == "frei" and arzt))}

# ---------- Fasten (Port von planned_type aus ha-addons/fitness/app/server.py + SCHEMA.md; A6.1: nur mit erfülltem Gate) ----------
def tagestyp(d, plan, ausn):
    if not plan: return "esstag"
    if freigabe(plan.get("gate"), d) not in ("frei", "aerztlich_bestaetigt"): return "esstag"
    for a in ausn:
        if a["datum"] == d: return "fasttag" if a["typ"] == "fasten" else "esstag"
    if plan.get("gueltig_ab") and d < plan["gueltig_ab"]: return "esstag"
    if plan.get("gueltig_bis") and d > plan["gueltig_bis"]: return "esstag"
    dd = date.fromisoformat(d)
    if plan["typ"] == "adf" and plan.get("adf"):
        a = plan["adf"]; n = (dd - date.fromisoformat(a["start_datum"])).days
        if n < 0: return "esstag"
        r = max(2, int(a.get("rhythmus") or 2)); v = 1 if a.get("startet_mit") == "essen" else 0
        return "fasttag" if (n + v) % r == 0 else "esstag"
    if plan["typ"] == "fiveTwo" and plan.get("fiveTwo"):
        return "fasttag" if dd.isoweekday() in plan["fiveTwo"]["wochentage"] else "esstag"
    return "esstag"

def nxt(d, k): return (date.fromisoformat(d) + timedelta(days=k)).isoformat()

def pruefe(plan, ausn, neu):
    if neu["typ"] == "essen": return {"ok": True}
    if not plan or plan["typ"] in ("kein", "tre"): return {"ok": False, "fehler": "kein_fastenplan"}
    fr = freigabe(plan.get("gate"), neu["datum"])
    if fr not in ("frei", "aerztlich_bestaetigt"): return {"ok": False, "fehler": "gesperrt" if fr in ("gesperrt", "pausiert") else "gate_offen"}
    liste = [a for a in ausn if a["datum"] != neu["datum"]] + [neu]
    for n in (nxt(neu["datum"], -1), nxt(neu["datum"], 1)):
        if tagestyp(n, plan, liste) == "fasttag": return {"ok": False, "fehler": "aufeinanderfolgende_fasttage", "konflikt_datum": n}
    return {"ok": True}

def fzl(e):
    if not (e["bedarf_kcal"] > 0 and e["esstag_kcal"] > 0): return {"ok": False, "fehler": "eingabe_ungueltig", "kcal": 400, "angehoben": False, "begrenzt": False}
    begr = False
    if e["modus"] == "fix":
        roh = e.get("kcal", 500)
        if roh > 800: roh = 800; begr = True
    else:
        p = e.get("prozent", 25)
        if p < 15: p = 15; begr = True
        if p > 35: p = 35; begr = True
        roh = math.floor(e["bedarf_kcal"] * p / 100 + 0.5)
    ang = roh < 400
    k = 400 if ang else int(math.floor(roh + 0.5))
    if k >= e["esstag_kcal"]: return {"ok": False, "fehler": "fasttag_nicht_unter_esstag", "kcal": k, "angehoben": ang, "begrenzt": begr}
    return {"ok": True, "kcal": k, "angehoben": ang, "begrenzt": begr}

GATE_FREI = {"version": 2, "geprueft_am": "2026-11-01", "ergebnis": "frei", "naechste_pruefung": "2027-11-01"}
ADF = lambda s, **kw: {"typ": "adf", "adf": {"start_datum": s, **kw}, "gate": GATE_FREI}
out = {"_meta": {
  "beschreibung": "Gemeinsame Tabellenfälle der Trainings-/Fasten-Logik (WP6). TS: web/core/tests/training-golden.test.ts. Python-Seite (Add-on) muss dieselben Ergebnisse liefern.",
  "regeln": [
    "Datumswerte YYYY-MM-DD (Kalendertage, keine Zeitzone). ISO-Wochentag 1 = Montag.",
    "Rundung 'runde(x, s)': floor(x / s + 0.5 + 1e-9) * s, also halb nach oben (NICHT Python-round/Bankers).",
    "tagestyp: Gate nicht erfuellt (A6.1: fehlt/leer, gesperrt, aerztlich ohne bestaetigt_am, pausiert_seit <= Datum, Datum > naechste_pruefung) -> esstag; Ausnahme; gueltig_ab/bis; adf: n=Tage seit start; fasttag wenn (n+v) % rhythmus == 0 (v=1 bei startet_mit 'essen'; rhythmus >= 2, Standard 2); fiveTwo: ISO-Wochentag in wochentage.",
    "e1rm: ganze Wdh 1..10, Last > 0; Wdh 1 -> Last; Epley L*(1+r/30); Brzycki L*36/(37-r); sonst null.",
    "effektive_last: siehe core/src/training/last.ts Kopfkommentar; null = nicht bestimmbar.",
    "wochen_streak: Woche Mo-So; Ziel = Trainings je Woche; laufende offene Woche bricht nicht; ausgesetzt = beliebiger Tag der Woche."]}}

# tagestyp
cases = []
def add(name, plan, ausn, d): cases.append({"name": name, "plan": plan, "ausnahmen": ausn, "datum": d, "erwartet": tagestyp(d, plan, ausn)})
p = ADF("2026-12-01")
for i in range(-2, 9): add(f"adf start 2026-12-01 fasttag-zuerst, Tag {i:+d}", p, [], nxt("2026-12-01", i))
p2 = ADF("2026-12-01", startet_mit="essen")
for i in range(-1, 6): add(f"adf start 2026-12-01 essen-zuerst, Tag {i:+d}", p2, [], nxt("2026-12-01", i))
add("adf Monatswechsel/Schaltjahr 2028-02-29", ADF("2028-02-27"), [], "2028-02-29")
add("adf Jahreswechsel", ADF("2026-12-30"), [], "2027-01-01")
add("adf rhythmus 3 Tag 3", ADF("2026-12-01", rhythmus=3), [], "2026-12-04")
add("adf rhythmus 3 Tag 4", ADF("2026-12-01", rhythmus=3), [], "2026-12-05")
add("adf rhythmus 1 wird 2 (nie jeden Tag)", ADF("2026-12-01", rhythmus=1), [], "2026-12-02")
add("adf ausnahme essen auf Fasttag", p, [{"datum": "2026-12-03", "typ": "essen"}], "2026-12-03")
add("adf ausnahme fasten auf Esstag", p, [{"datum": "2026-12-04", "typ": "fasten"}], "2026-12-04")
add("adf ausnahme vor Start", p, [{"datum": "2026-11-20", "typ": "fasten"}], "2026-11-20")
add("adf gueltig_bis", {**p, "gueltig_bis": "2026-12-10"}, [], "2026-12-11")
add("adf gueltig_ab", {**p, "gueltig_ab": "2026-12-05"}, [], "2026-12-03")
add("adf gate gesperrt", {**p, "gate": {"ergebnis": "gesperrt"}}, [{"datum": "2026-12-01", "typ": "fasten"}], "2026-12-01")
add("adf gate frei", {**p, "gate": {"ergebnis": "frei"}}, [], "2026-12-01")
add("adf pausiert ab 2026-12-05, Tag davor", {**p, "gate": {"ergebnis": "frei", "pausiert_seit": "2026-12-05"}}, [], "2026-12-03")
add("adf pausiert ab 2026-12-05, Tag danach", {**p, "gate": {"ergebnis": "frei", "pausiert_seit": "2026-12-05"}}, [], "2026-12-07")
add("A6.1 adf ohne Gate -> esstag", {**p, "gate": None}, [], "2026-12-01")
add("A6.1 adf ohne Gate, Ausnahme fasten -> esstag", {**p, "gate": None}, [{"datum": "2026-12-02", "typ": "fasten"}], "2026-12-02")
add("A6.1 adf Gate ohne Ergebnis -> esstag", {**p, "gate": {"version": 2}}, [], "2026-12-01")
add("A6.1 adf aerztlich ohne Bestaetigung -> esstag", {**p, "gate": {"ergebnis": "aerztlich"}}, [], "2026-12-01")
add("A6.1 adf aerztlich bestaetigt -> fasttag", {**p, "gate": {"ergebnis": "aerztlich", "bestaetigt_am": "2026-11-02"}}, [], "2026-12-01")
add("A6.1 adf Gate abgelaufen (naechste_pruefung 2026-11-30) -> esstag", {**p, "gate": {"ergebnis": "frei", "naechste_pruefung": "2026-11-30"}}, [], "2026-12-01")
add("A6.1 adf Gate am Stichtag der naechsten Pruefung noch gueltig", {**p, "gate": {"ergebnis": "frei", "naechste_pruefung": "2026-12-01"}}, [], "2026-12-01")
f52 = {"typ": "fiveTwo", "fiveTwo": {"wochentage": [1, 4]}, "gate": GATE_FREI}
for d in ["2026-12-07", "2026-12-08", "2026-12-10", "2026-12-13", "2026-12-14"]: add(f"5:2 Mo+Do {d}", f52, [], d)
add("5:2 ausnahme essen am Montag", f52, [{"datum": "2026-12-07", "typ": "essen"}], "2026-12-07")
for t in ("kein", "tre", "custom"): add(f"plan {t}", {"typ": t}, [], "2026-12-08")
add("kein plan (null)", None, [], "2026-12-08")
add("kein plan, ausnahme ignoriert", None, [{"datum": "2026-12-08", "typ": "fasten"}], "2026-12-08")
out["tagestyp"] = cases

# ausnahme_pruefung
ap = []
def adda(name, plan, ausn, neu): ap.append({"name": name, "plan": plan, "ausnahmen": ausn, "neu": neu, "erwartet": pruefe(plan, ausn, neu)})
adda("adf: fasten auf Esstag neben Fasttag", p, [], {"datum": "2026-12-04", "typ": "fasten"})
adda("adf: fasten auf Esstag vor Fasttag", p, [], {"datum": "2026-12-02", "typ": "fasten"})
adda("adf: fasten auf Fasttag (bereits Fasttag)", p, [], {"datum": "2026-12-03", "typ": "fasten"})
adda("adf: essen immer ok", p, [], {"datum": "2026-12-03", "typ": "essen"})
adda("adf: Verschiebung Fasttag 12-03 -> 12-04 erst essen, dann fasten", p, [{"datum": "2026-12-03", "typ": "essen"}], {"datum": "2026-12-04", "typ": "fasten"})
adda("adf: Verschiebung auf Tag mit 1 Tag Abstand zu beiden Fasttagen fehlt (12-02 neben 12-01 und 12-03)", p, [], {"datum": "2026-12-02", "typ": "fasten"})
adda("adf: Ausnahme ersetzt bestehende gleiche Datum", p, [{"datum": "2026-12-04", "typ": "fasten"}], {"datum": "2026-12-04", "typ": "fasten"})
adda("5:2: Dienstag neben Montag", f52, [], {"datum": "2026-12-08", "typ": "fasten"})
adda("5:2: Samstag ok", f52, [], {"datum": "2026-12-12", "typ": "fasten"})
adda("5:2: Sonntag neben Montag (Wochenwechsel)", f52, [], {"datum": "2026-12-13", "typ": "fasten"})
adda("plan kein", {"typ": "kein"}, [], {"datum": "2026-12-08", "typ": "fasten"})
adda("kein Plan", None, [], {"datum": "2026-12-08", "typ": "fasten"})
adda("gate gesperrt", {**p, "gate": {"ergebnis": "gesperrt"}}, [], {"datum": "2026-12-06", "typ": "fasten"})
adda("zwei Ausnahmen nacheinander (zweite kollidiert)", {"typ": "custom"}, [{"datum": "2026-12-10", "typ": "fasten"}], {"datum": "2026-12-11", "typ": "fasten"})
adda("custom: einzelne Ausnahme ok", {"typ": "custom"}, [], {"datum": "2026-12-10", "typ": "fasten"})
out["ausnahme_pruefung"] = ap

# fasttag_ziel
fz = []
def addf(name, e): fz.append({"name": name, "eingabe": e, "erwartet": fzl(e)})
addf("fix Standard 500", {"modus": "fix", "bedarf_kcal": 2000, "esstag_kcal": 2000})
addf("fix 400 (Minimum, nicht angehoben)", {"modus": "fix", "kcal": 400, "bedarf_kcal": 2000, "esstag_kcal": 2000})
addf("fix 300 -> 400 angehoben", {"modus": "fix", "kcal": 300, "bedarf_kcal": 2000, "esstag_kcal": 2000})
addf("fix 0 -> 400 angehoben", {"modus": "fix", "kcal": 0, "bedarf_kcal": 2000, "esstag_kcal": 2000})
addf("fix 900 -> 800 begrenzt", {"modus": "fix", "kcal": 900, "bedarf_kcal": 2500, "esstag_kcal": 2500})
addf("prozent 25 von 2000", {"modus": "prozent", "prozent": 25, "bedarf_kcal": 2000, "esstag_kcal": 2000})
addf("prozent Standard 25 von 1400 -> 350 -> 400", {"modus": "prozent", "bedarf_kcal": 1400, "esstag_kcal": 1400})
addf("prozent 10 -> 15 begrenzt, 1962 -> 294 -> 400", {"modus": "prozent", "prozent": 10, "bedarf_kcal": 1962, "esstag_kcal": 1962})
addf("prozent 50 -> 35 begrenzt, 2400 -> 840", {"modus": "prozent", "prozent": 50, "bedarf_kcal": 2400, "esstag_kcal": 2400})
addf("prozent 35 von 2300 = 805", {"modus": "prozent", "prozent": 35, "bedarf_kcal": 2300, "esstag_kcal": 2300})
addf("Fasttag nicht unter Esstag (500 vs 500)", {"modus": "fix", "kcal": 500, "bedarf_kcal": 2000, "esstag_kcal": 500})
addf("Fasttag nicht unter Esstag (Mindestwert 400 >= 380)", {"modus": "fix", "kcal": 500, "bedarf_kcal": 1500, "esstag_kcal": 380})
addf("Bedarf ungueltig", {"modus": "fix", "bedarf_kcal": 0, "esstag_kcal": 2000})
out["fasttag_ziel"] = fz
out["fasttag_protein"] = [{"esstag_protein_g": g_, "fasttag_kcal": k, "erwartet": int(math.floor(min(g_, 0.4 * k / 4) + 0.5))} for g_, k in [(120, 500), (120, 400), (40, 500), (112, 800), (200, 850)]]

# e1rm
def e1(L, r, f):
    if not (L > 0) or r < 1 or r != int(r) or r > 10: return None
    if r == 1: return rnd(L)
    return rnd(L * 36 / (37 - r) if f == "brzycki" else L * (1 + r / 30))
out["e1rm"] = [{"last_kg": L, "wdh": r, "formel": f, "erwartet": e1(L, r, f)} for L, r in [(47.5, 10), (100, 5), (100, 1), (60, 8), (82.5, 3), (20, 12), (20, 11), (100, 10), (100, 0), (0, 5), (-5, 5), (142.5, 2), (67.5, 6)] for f in ("epley", "brzycki")]

# effektive_last
def el(prof, s, kg):
    t = prof["tracking"]; anteil = prof.get("koerpergewicht_anteil"); anteil = anteil if anteil and anteil > 0 else None
    kgv = kg if kg and kg > 0 else None; z = s.get("zusatz_kg") or 0
    if t in ("gewicht_wdh", "zeit_gewicht", "distanz_gewicht"):
        if s.get("gewicht_kg") is None: return None
        # Faktor nur nach Gewichtsmodus, auch bei unilateral (Opus-Abnahme 08.12.2026: pro-hand einseitig = zwei Hanteln)
        f = 2 if (s.get("gewicht_modus") or prof.get("gewicht_eingabe")) in ("pro-hand", "pro-seite") else 1
        return rnd(s["gewicht_kg"] * f, 0.001)
    if t == "wdh":
        if anteil is None: return z if z > 0 else None
        return None if kgv is None else rnd(kgv * anteil + z, 0.001)
    if t == "koerpergewicht_plus":
        return None if kgv is None else rnd(kgv * (anteil or 1) + z, 0.001)
    if t == "assistiert":
        if kgv is None or s.get("hilfe_kg") is None: return None
        return max(0, rnd(kgv * (anteil or 1) - s["hilfe_kg"], 0.001))
    return None
L = []
def adde(name, prof, s, kg=None): L.append({"name": name, "profil": prof, "satz": s, "koerpergewicht_kg": kg, "erwartet": el(prof, s, kg)})
adde("gesamt", {"tracking": "gewicht_wdh", "gewicht_eingabe": "gesamt"}, {"gewicht_kg": 80, "wdh": 8})
adde("pro-hand: Kurzhantelpaar", {"tracking": "gewicht_wdh", "gewicht_eingabe": "pro-hand"}, {"gewicht_kg": 22.5, "wdh": 10})
adde("pro-hand einseitig: zwei Hanteln (Split Squat)", {"tracking": "gewicht_wdh", "gewicht_eingabe": "pro-hand", "unilateral": True}, {"gewicht_kg": 30, "wdh": 10})
adde("gesamt einseitig: eine Hantel (Einarm-Rudern)", {"tracking": "gewicht_wdh", "gewicht_eingabe": "gesamt", "unilateral": True}, {"gewicht_kg": 30, "wdh": 10})
adde("pro-seite Maschine", {"tracking": "gewicht_wdh", "gewicht_eingabe": "pro-seite"}, {"gewicht_kg": 40, "wdh": 10})
adde("stange+scheiben (inkl. Stange)", {"tracking": "gewicht_wdh", "gewicht_eingabe": "stange+scheiben", "stangengewicht_kg": 20}, {"gewicht_kg": 100, "wdh": 5})
adde("scheiben-einseitig (ohne Stange)", {"tracking": "gewicht_wdh", "gewicht_eingabe": "scheiben-einseitig"}, {"gewicht_kg": 25, "wdh": 8})
adde("Snapshot-Modus im Satz schlägt Übungsmodus", {"tracking": "gewicht_wdh", "gewicht_eingabe": "gesamt"}, {"gewicht_kg": 20, "wdh": 8, "gewicht_modus": "pro-hand"})
adde("gewicht fehlt", {"tracking": "gewicht_wdh", "gewicht_eingabe": "gesamt"}, {"wdh": 8})
adde("wdh mit Anteil 0.64 (Liegestuetz-artig), 80 kg", {"tracking": "wdh", "koerpergewicht_anteil": 0.64}, {"wdh": 15}, 80)
adde("wdh mit Anteil + Zusatz 10", {"tracking": "wdh", "koerpergewicht_anteil": 0.64}, {"wdh": 15, "zusatz_kg": 10}, 80)
adde("wdh mit Anteil, KG unbekannt", {"tracking": "wdh", "koerpergewicht_anteil": 0.64}, {"wdh": 15})
adde("wdh ohne Anteil, ohne Zusatz", {"tracking": "wdh"}, {"wdh": 20}, 80)
adde("wdh ohne Anteil, Zusatz 5", {"tracking": "wdh"}, {"wdh": 20, "zusatz_kg": 5}, 80)
adde("koerpergewicht_plus Anteil 1.0 Zusatz 20", {"tracking": "koerpergewicht_plus", "koerpergewicht_anteil": 1.0}, {"wdh": 5, "zusatz_kg": 20}, 80)
adde("koerpergewicht_plus Anteil 0.85, Zusatz 0", {"tracking": "koerpergewicht_plus", "koerpergewicht_anteil": 0.85}, {"wdh": 10}, 90)
adde("koerpergewicht_plus negativer Zusatz (Band)", {"tracking": "koerpergewicht_plus", "koerpergewicht_anteil": 1.0}, {"wdh": 5, "zusatz_kg": -15}, 80)
adde("koerpergewicht_plus ohne Anteil -> 1.0", {"tracking": "koerpergewicht_plus"}, {"wdh": 5, "zusatz_kg": 5}, 80)
adde("assistiert 95 % Dips, Hilfe 25, KG 82", {"tracking": "assistiert", "koerpergewicht_anteil": 0.95}, {"wdh": 8, "hilfe_kg": 25}, 82)
adde("assistiert Klimmzug Anteil 1.0, Hilfe 23", {"tracking": "assistiert", "koerpergewicht_anteil": 1.0}, {"wdh": 6, "hilfe_kg": 23}, 80)
adde("assistiert Hilfe groesser als Last -> 0", {"tracking": "assistiert", "koerpergewicht_anteil": 1.0}, {"wdh": 6, "hilfe_kg": 90}, 80)
adde("assistiert ohne KG", {"tracking": "assistiert", "koerpergewicht_anteil": 1.0}, {"wdh": 6, "hilfe_kg": 20})
adde("zeit: keine Last", {"tracking": "zeit"}, {"zeit_s": 60}, 80)
adde("zeit_gewicht pro-hand", {"tracking": "zeit_gewicht", "gewicht_eingabe": "pro-hand"}, {"gewicht_kg": 16, "zeit_s": 40})
adde("distanz_gewicht pro-hand (Farmers Walk)", {"tracking": "distanz_gewicht", "gewicht_eingabe": "pro-hand"}, {"gewicht_kg": 32, "distanz_m": 40})
adde("distanz_gewicht gesamt (Schlitten)", {"tracking": "distanz_gewicht", "gewicht_eingabe": "gesamt"}, {"gewicht_kg": 60, "distanz_m": 20})
adde("distanz_zeit: keine Last", {"tracking": "distanz_zeit"}, {"distanz_m": 5000, "zeit_s": 1500})
adde("zeit_cardio: keine Last", {"tracking": "zeit_cardio"}, {"zeit_s": 1200})
out["effektive_last"] = L

# wochen_streak
def wstart(d): dd = date.fromisoformat(d); return dd - timedelta(days=dd.isoweekday() - 1)
def streak(daten, heute, ziel, aus):
    pw = {}
    for d in daten: pw[wstart(d)] = pw.get(wstart(d), 0) + 1
    skip = {wstart(d) for d in aus}; jetzt = wstart(heute); erf = pw.get(jetzt, 0) >= ziel
    first = min(pw) if pw else jetzt
    a = 0; w = jetzt if erf else jetzt - timedelta(days=7)
    while w >= first:
        if w in skip: w -= timedelta(days=7); continue
        if pw.get(w, 0) >= ziel: a += 1; w -= timedelta(days=7)
        else: break
    lg = lauf = 0; w = first
    while w <= jetzt:
        if w in skip: w += timedelta(days=7); continue
        if pw.get(w, 0) >= ziel: lauf += 1; lg = max(lg, lauf)
        elif w != jetzt: lauf = 0
        w += timedelta(days=7)
    return {"aktuell": a, "laengste": lg}
ws = []
def addw(name, daten, heute, ziel, aus=()):
    ws.append({"name": name, "daten": daten, "heute": heute, "wochenziel": ziel, "ausgesetzt": list(aus), "erwartet": streak(daten, heute, ziel, aus)})
# Heute = Mi 2026-12-09
addw("keine Trainings", [], "2026-12-09", 3)
addw("laufende Woche offen, 3 Wochen davor erfuellt (Ziel 2)", ["2026-11-16","2026-11-18","2026-11-23","2026-11-25","2026-12-01","2026-12-03"], "2026-12-09", 2)
addw("laufende Woche schon erfuellt zaehlt mit", ["2026-11-24","2026-11-26","2026-12-07","2026-12-08"], "2026-12-09", 2)
addw("Luecke bricht Serie", ["2026-11-02","2026-11-03","2026-11-16","2026-11-17","2026-11-30","2026-12-01"], "2026-12-09", 2)
addw("Woche knapp unter Ziel", ["2026-11-24","2026-12-01","2026-12-02"], "2026-12-09", 2)
addw("mehrere Trainings am selben Tag zaehlen einzeln", ["2026-12-01","2026-12-01","2026-11-24","2026-11-24"], "2026-12-09", 2)
addw("Sonntag/Montag-Grenze: Sonntag 12-06 gehoert zur Vorwoche", ["2026-11-30","2026-12-06"], "2026-12-09", 2)
addw("Montag 12-07 gehoert zur neuen Woche", ["2026-12-07","2026-12-06"], "2026-12-09", 1)
addw("ausgesetzte Woche ueberbrueckt", ["2026-11-10","2026-11-12","2026-12-01","2026-12-02"], "2026-12-09", 2, ["2026-11-18"] )
addw("ausgesetzte Woche ueberbrueckt, mehrere", ["2026-11-03","2026-11-04","2026-12-01","2026-12-02"], "2026-12-09", 2, ["2026-11-10","2026-11-17","2026-11-24"])
addw("laengste Serie frueher, aktuell 1", ["2026-10-05","2026-10-12","2026-10-19","2026-10-26","2026-12-01"], "2026-12-09", 1)
addw("Jahreswechsel 2026/27 (KW53)", ["2026-12-29","2027-01-05","2027-01-12"], "2027-01-13", 1)
addw("Ziel 1, nur laufende Woche", ["2026-12-08"], "2026-12-09", 1)
out["wochen_streak"] = ws

# gate_bewertung (A6.1, FACHGRUNDLAGEN §7)
NEIN = {f: "nein" for f in FRAGEN}
gb = []
def addg(name, e): gb.append({"name": name, "eingabe": e, "erwartet": gate_bewerte(e)})
addg("alles nein, 40 J, BMI 24 -> frei", {"alter": 40, "bmi": 24, "antworten": NEIN})
addg("unter 18 -> gesperrt", {"alter": 17, "bmi": 22, "antworten": NEIN})
addg("18 J -> frei", {"alter": 18, "bmi": 22, "antworten": NEIN})
addg("Schwangerschaft ja -> gesperrt", {"alter": 30, "bmi": 22, "antworten": {**NEIN, "schwangerschaft": "ja"}})
addg("Schwangerschaft k.A. -> aerztlich", {"alter": 30, "bmi": 22, "antworten": {**NEIN, "schwangerschaft": "keine_angabe"}})
addg("Beschwerde schwangerschaft -> gesperrt", {"alter": 30, "bmi": 22, "antworten": NEIN, "beschwerden": ["schwangerschaft"]})
addg("Essstoerung ja -> gesperrt", {"alter": 30, "bmi": 22, "antworten": {**NEIN, "essstoerung": "ja"}})
addg("Essstoerung k.A. -> gesperrt", {"alter": 30, "bmi": 22, "antworten": {**NEIN, "essstoerung": "keine_angabe"}})
addg("Typ 1 ja -> gesperrt", {"alter": 30, "bmi": 22, "antworten": {**NEIN, "diabetes_typ1": "ja"}})
addg("Typ 1 k.A. -> aerztlich", {"alter": 30, "bmi": 22, "antworten": {**NEIN, "diabetes_typ1": "keine_angabe"}})
addg("BMI 18,4 -> gesperrt", {"alter": 30, "bmi": 18.4, "antworten": NEIN})
addg("BMI 18,5 -> frei", {"alter": 30, "bmi": 18.5, "antworten": NEIN})
addg("69 J, BMI 21 -> frei? nein: ab 65 aerztlich", {"alter": 69, "bmi": 21, "antworten": NEIN})
addg("70 J, BMI 21,9 -> gesperrt", {"alter": 70, "bmi": 21.9, "antworten": NEIN})
addg("70 J, BMI 22 -> aerztlich", {"alter": 70, "bmi": 22, "antworten": NEIN})
addg("64 J -> frei", {"alter": 64, "bmi": 25, "antworten": NEIN})
addg("65 J -> aerztlich", {"alter": 65, "bmi": 25, "antworten": NEIN})
addg("Typ 2/Unterzucker-Medikamente ja -> aerztlich + Dosis", {"alter": 40, "bmi": 28, "antworten": {**NEIN, "diabetes_unterzucker": "ja"}})
addg("Unterzucker k.A. -> aerztlich + Dosis", {"alter": 40, "bmi": 28, "antworten": {**NEIN, "diabetes_unterzucker": "keine_angabe"}})
addg("Medikamente mit Essensbezug ja -> aerztlich", {"alter": 40, "bmi": 28, "antworten": {**NEIN, "medikamente_essen": "ja"}})
addg("Erkrankung ja -> aerztlich", {"alter": 40, "bmi": 28, "antworten": {**NEIN, "erkrankung": "ja"}})
addg("OP/Gewichtsverlust ja -> aerztlich", {"alter": 40, "bmi": 28, "antworten": {**NEIN, "op_gewichtsverlust": "ja"}})
for b in ARZT_BESCHW: addg("Beschwerde " + b + " -> aerztlich", {"alter": 40, "bmi": 25, "antworten": NEIN, "beschwerden": [b]})
addg("Beschwerde ohne Arztbezug -> frei", {"alter": 40, "bmi": 25, "antworten": NEIN, "beschwerden": ["uebergewicht"]})
addg("Alter fehlt -> unvollstaendig", {"alter": None, "bmi": 25, "antworten": NEIN})
addg("BMI fehlt -> unvollstaendig", {"alter": 40, "bmi": None, "antworten": NEIN})
addg("Antwort fehlt -> unvollstaendig", {"alter": 40, "bmi": 25, "antworten": {k: "nein" for k in FRAGEN[:-1]}})
addg("Alter fehlt, aber Essstoerung ja -> gesperrt", {"alter": None, "bmi": None, "antworten": {"essstoerung": "ja"}})
out["gate_bewertung"] = gb

out["gate_freigabe"] = [{"name": n, "gate": g, "datum": d, "erwartet": freigabe(g, d)} for n, g, d in [
  ("kein Gate", None, "2026-12-01"), ("leer", {}, "2026-12-01"), ("frei", GATE_FREI, "2026-12-01"),
  ("gesperrt", {"ergebnis": "gesperrt"}, "2026-12-01"), ("aerztlich offen", {"ergebnis": "aerztlich"}, "2026-12-01"),
  ("aerztlich bestaetigt", {"ergebnis": "aerztlich", "bestaetigt_am": "2026-11-01"}, "2026-12-01"),
  ("pausiert ab Stichtag", {"ergebnis": "frei", "pausiert_seit": "2026-12-01"}, "2026-12-01"),
  ("pausiert ab morgen", {"ergebnis": "frei", "pausiert_seit": "2026-12-02"}, "2026-12-01"),
  ("abgelaufen", {"ergebnis": "frei", "naechste_pruefung": "2026-11-30"}, "2026-12-01"),
]]

out["gate_monate"] = [{"datum": d, "n": n, "erwartet": add_monate(d, n)} for d, n in [("2026-12-09", 12), ("2028-02-29", 12), ("2026-01-31", 1), ("2026-12-31", 2), ("2026-03-15", -3), ("2026-12-09", 0)]]

vl = []
def addv(name, g, pr): vl.append({"name": name, "gate": g, "profil": pr, "erwartet": verlauf(g, pr)})
addv("frei, alles unveraendert", GATE_FREI, {"alter": 40, "bmi": 24, "heute": "2026-12-01"})
addv("BMI faellt unter 18,5 -> pausieren", GATE_FREI, {"alter": 40, "bmi": 18.4, "heute": "2026-12-01"})
addv("70 J, BMI 21 -> pausieren", GATE_FREI, {"alter": 70, "bmi": 21, "heute": "2026-12-01"})
addv("Schwangerschaft eingetragen -> pausieren", GATE_FREI, {"alter": 30, "bmi": 24, "beschwerden": ["schwangerschaft"], "heute": "2026-12-01"})
addv("frei, jetzt 65 -> neu pruefen", GATE_FREI, {"alter": 65, "bmi": 24, "heute": "2026-12-01"})
addv("frei, khk eingetragen -> neu pruefen", GATE_FREI, {"alter": 40, "bmi": 24, "beschwerden": ["khk"], "heute": "2026-12-01"})
addv("frei, diabetes eingetragen -> neu pruefen", GATE_FREI, {"alter": 40, "bmi": 24, "beschwerden": ["diabetes"], "heute": "2026-12-01"})
addv("aerztlich, khk -> nichts", {"ergebnis": "aerztlich", "bestaetigt_am": "2026-11-01"}, {"alter": 40, "bmi": 24, "beschwerden": ["khk"], "heute": "2026-12-01"})
addv("12 Monate um -> neu pruefen", {"ergebnis": "frei", "naechste_pruefung": "2026-11-30"}, {"alter": 40, "bmi": 24, "heute": "2026-12-01"})
addv("schon pausiert -> nichts", {"ergebnis": "frei", "pausiert_seit": "2026-11-01"}, {"alter": 40, "bmi": 10, "heute": "2026-12-01"})
addv("gesperrt -> nichts", {"ergebnis": "gesperrt"}, {"alter": 40, "bmi": 10, "heute": "2026-12-01"})
addv("kein Gate -> nichts", None, {"alter": 40, "bmi": 10, "heute": "2026-12-01"})
out["gate_verlauf"] = vl
import os
ziel = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tests", "fixtures", "training_golden.json")
with open(ziel, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
    f.write("\n")
print({k: len(v) for k, v in out.items() if isinstance(v, list)})
