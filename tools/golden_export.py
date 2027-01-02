#!/usr/bin/env python3
"""Golden-Export (WP2): erzeugt aus den Python-Referenzen die Golden-Dateien unter web/tests/golden/, die die TS-Ports EXAKT treffen müssen.

Referenzen: tools/conditions_engine.py (erkenne, bewerte_alle, grenzen_berechnen, norm, dl), tools/conditions_erkennung_test.py
(184 Freitexte, 17 Seiten-Bewertungen, 312 testfaelle), tools/conditions_sim.py (207 Wächter, 48 Seiten-Wächter, Szenarien, Kombinationen),
data/merge.py (Suche inkl. 42 Suchtests, Equipment/Orte-Ableitung).  Nur Entwicklung – wird nie ausgeliefert.

Aufruf:
  python3 tools/golden_export.py [--out web/tests/golden]      schreibt die Golden-Dateien (Verzeichnis wird neu aufgebaut)
  python3 tools/golden_export.py --check                       erzeugt neu und vergleicht mit dem eingecheckten Stand (CI-Drift-Prüfung), Exit 1 bei Abweichung
  python3 tools/golden_export.py --nur-zaehlung                nur Vollständigkeitsnachweis (Zählung je Kategorie)

Format (Version 1) – alle Dateien UTF-8-JSON, Schlüssel sortiert, Listen stabil; *.json.gz = gzip(JSON) (Vergleich im TS-Test auf dem Inhalt):
  meta.json            Hashes der Eingabedateien (Daten + Referenz-Code), Zählung je Kategorie, Dateiverzeichnis
  erkennung.json       je Eingabe die vollständige Ausgabe von erkenne(): treffer (Reihenfolge der Engine: eigene vor Fremd-/Früher-Bezug,
                       dann Score absteigend, bei Gleichstand Fundreihenfolge; optional bezug, meinst_du), rueckfragen_region, abschnitte,
                       warnzeichen; dazu die Erwartung des Python-Tests (pflicht/verboten/Optionen)
  seiten_bewertungen.json   17 Seiten-Bewertungsfälle aus conditions_erkennung_test.py (aktiv, Übung, Soll, Ist)
  grenzen.json         grenzen_berechnen()/antworten_komplett() je Beschwerde × Szenario (grenzen, banner, sperren, antworten)
  bewertung/<beschwerde>__<szenario>[__<seite>].json.gz   bewerte_alle() für alle Übungen; seite = links|rechts nur bei seitenbezogenen
                       Beschwerden (ohne Suffix: Seite None; beide/unklar/None sind identisch – im Export geprüft)
  bewertung/kombi-NN.json.gz   alle Kombinationen aus conditions_sim.py (KOMBIS, KOMBIS_SEITEN)
  waechter.json        207 Wächter w() + 48 Seiten-Wächter ws() mit Soll und Ist (Ist erfüllt Soll – sonst bricht der Export ab)
  suche.json           42 Suchtests mit Top-10-Rangfolge + erweiterte Anfragen (Namen, Kurznamen, Synonyme, Tippfehler, Orte) mit Top 5 und Trefferzahl
  equipment.json       Ersetzt-Abschluss je Equipment, ort_eq je Ort, orte je Übung (702), Profile mit Zählern 238/321/423/702
  ersatz.json          Ersatzübungen (tools/ersatz_referenz.py): Fälle = Profil × Übung × Beschwerden-Szenario (Bewertungsdatei als Eingabe) mit Treffern + Begründungscodes
  primitive.json       norm()/norm_keep()/stem()/dl() Beispiele für die Basisfunktionen
Sortierung `gruende`: Tupel [beschwerde, faktor, wert, rang] aufsteigend (Zeichenketten nach Codepoint).
"""
import argparse, collections, gzip, hashlib, io, json, os, shutil, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, "data")
sys.path.insert(0, HERE)
sys.path.insert(0, DATA)
import conditions_engine as ce  # noqa: E402
import conditions_erkennung_test as et  # noqa: E402
import conditions_sim as sim  # noqa: E402
import merge  # noqa: E402
import ersatz_referenz as er  # noqa: E402

FORMAT = 1
STANDARD_OUT = os.path.join(ROOT, "web", "tests", "golden")
RANG = ce.RANG
# Referenzprofile für Zähler (ia_flows F1): Zähler 238 / 321 / 423 / 702
PROFILE = [
    ("ohne-geraete", "Standard vorhanden (Körpergewicht, Stuhl, Tisch, Tür, Wand, Treppe, Handtuch)", []),
    ("kurzhanteln-bank", "+ Kurzhanteln & Flachbank", ["kurzhanteln", "hantelbank"]),
    ("homegym-beispiel", "Homegym-Beispiel (rekonstruiert: + Kurzhanteln, Flachbank, Loop-Band, Klimmzugstange, Kettlebell)",
     ["kurzhanteln", "hantelbank", "band-loop", "klimmzugstange", "kettlebell"]),
    ("alles", "alle Geräte", None),
]
PROFIL_SOLL = {"ohne-geraete": 238, "kurzhanteln-bank": 321, "homegym-beispiel": 423, "alles": 702}


class ExportFehler(Exception):
    pass


# ------------------------------------------------------------------------------------------------ Ausgabe
def kompakt(o):
    return json.dumps(o, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def zeilenweise(o):
    """Kompaktes JSON, aber Listen/Dict-Einträge der obersten Ebene je Zeile (lesbare Git-Diffs). Parsen liefert dasselbe wie kompakt()."""
    if isinstance(o, list):
        return "[\n" + ",\n".join(kompakt(e) for e in o) + "\n]\n"
    teile = []
    for k in sorted(o):
        v = o[k]
        if isinstance(v, list) and len(v) > 1 and any(isinstance(e, (dict, list)) for e in v):
            teile.append(json.dumps(k, ensure_ascii=False) + ":[\n" + ",\n".join(kompakt(e) for e in v) + "\n]")
        else:
            teile.append(json.dumps(k, ensure_ascii=False) + ":" + kompakt(v))
    return "{\n" + ",\n".join(teile) + "\n}\n"


def sha_datei(pfad):
    return hashlib.sha256(open(pfad, "rb").read().replace(b"\r\n", b"\n")).hexdigest()


class Ausgabe:
    def __init__(self, wurzel):
        self.wurzel = wurzel
        self.dateien = {}   # relativer Pfad -> Inhalt (bytes, bei .gz: unkomprimiertes JSON)

    def json(self, pfad, obj):
        self.dateien[pfad] = zeilenweise(obj).encode("utf-8")

    def schreiben(self):
        if os.path.isdir(self.wurzel):
            for e in os.listdir(self.wurzel):
                p = os.path.join(self.wurzel, e)
                if os.path.isdir(p):
                    shutil.rmtree(p)
                elif e.endswith((".json", ".gz")):
                    os.remove(p)
        for pfad, b in self.dateien.items():
            fp = os.path.join(self.wurzel, pfad)
            os.makedirs(os.path.dirname(fp), exist_ok=True)
            with open(fp, "wb") as f:
                f.write(gzip.compress(b, 9, mtime=0) if pfad.endswith(".gz") else b)


def lese_golden(wurzel):
    """-> {pfad: Inhalt als Python-Objekt}; .gz wird entpackt (Vergleich auf Inhalt, nicht auf gzip-Bytes)."""
    out = {}
    if not os.path.isdir(wurzel):
        return out
    for dp, _, fns in os.walk(wurzel):
        for fn in fns:
            fp = os.path.join(dp, fn)
            rel = os.path.relpath(fp, wurzel).replace(os.sep, "/")
            b = open(fp, "rb").read()
            if fn.endswith(".gz"):
                b = gzip.decompress(b)
            if fn.endswith((".json", ".json.gz")):
                out[rel] = json.loads(b)
    return out


# ------------------------------------------------------------------------------------------------ Normalisierung der Engine-Ausgaben
def grund_sortiert(gr):
    return sorted([[c, f, w, r] for (c, f, w, r) in gr])


def ergebnis(r):
    o = {"id": r["id"], "status": r["status"], "status_ohne_anpassung": r["status_ohne_anpassung"], "anpassung": r["anpassung"],
         "hinweis": r["hinweis"], "empfohlen": r["empfohlen"], "gruende": grund_sortiert(r["gruende"])}
    if "seiten" in r:
        o["status_schlechteste"] = r["status_schlechteste"]
        o["seiten"] = {sd: {"status": s["status"], "status_ohne_anpassung": s["status_ohne_anpassung"], "anpassung": s["anpassung"],
                            "hinweis": s["hinweis"], "gruende": grund_sortiert(s["gruende"])} for sd, s in sorted(r["seiten"].items())}
    return o


def erkennung_ausgabe(r):
    treffer = []
    for t in r["treffer"]:
        o = {"id": t["id"], "score": t["score"], "seite": t["seite"], "rueckfrage_seite": t["rueckfrage_seite"], "sicherheit": t["sicherheit"],
             "quelle": t["quelle"], "vorbelegung": dict(sorted(t["vorbelegung"].items()))}
        if "meinst_du" in t:
            o["meinst_du"] = list(t["meinst_du"])
        if "bezug" in t:
            o["bezug"] = t["bezug"]
        treffer.append(o)
    return {"treffer": treffer,
            "rueckfragen_region": [{"art": x["art"], "frage": x["frage"], "optionen": x["optionen"]} for x in r["rueckfragen_region"]],
            "abschnitte": r["abschnitte"],
            "warnzeichen": [{"id": w["id"], "text": w["text"], "notruf": w["notruf"]} for w in r["warnzeichen"]]}


# ------------------------------------------------------------------------------------------------ Bewertungen
class Bewerter:
    def __init__(self):
        self.db, self.ex, self.szen, self.faktoren = sim.lade()
        self.modell = ce.lade_seitenmodell()
        self.stuetz = ce.lade_stuetzfaktoren()
        self.cache = {}

    def szenarien(self, cid):
        names = ["standard"] + list(self.szen[cid])
        if cid == "sprunggelenk-fraktur":
            names.append("streng-beugung")
        return names

    def bewerte(self, aktiv):
        return ce.bewerte_alle(self.db, aktiv, self.ex, self.modell, self.stuetz)

    def einzel(self, cid, sz, seite):
        key = (cid, sz, seite)
        if key not in self.cache:
            self.cache[key] = {r["id"]: r for r in self.bewerte([(cid, sim.szen_ant(self.szen, cid, sz), seite)])}
        return self.cache[key]


def bewertungen(out, B, z):
    nur_none = 0
    for c in B.db["conditions"]:
        cid = c["id"]
        sb = bool(c.get("seitenbezogen"))
        for sz in B.szenarien(cid):
            ant = sim.szen_ant(B.szen, cid, sz)
            basis = B.einzel(cid, sz, None)
            # Seite None == beide == unklar; bei nicht seitenbezogenen Beschwerden auch links/rechts
            for s2 in ("beide", "unklar") + (() if sb else ("links", "rechts")):
                if [ergebnis(r) for r in B.einzel(cid, sz, s2).values()] != [ergebnis(r) for r in basis.values()]:
                    raise ExportFehler(f"{cid}/{sz}: Seite {s2} weicht von Seite None ab (Annahme der Golden-Struktur verletzt)")
            varianten = [None] + (["links", "rechts"] if sb else [])
            for seite in varianten:
                res = [ergebnis(r) for r in B.einzel(cid, sz, seite).values()]
                name = f"bewertung/{cid}__{sz}" + (f"__{seite}" if seite else "") + ".json.gz"
                out.json(name, {"beschwerde": cid, "szenario": sz, "seite": seite, "antworten": ant, "ergebnisse": res})
                z["bewertung_dateien"] += 1
                z["bewertung_ergebnisse"] += len(res)
                z["bewertung_mit_seite"] += seite is not None
            nur_none += 1
    z["bewertung_beschwerde_szenario"] = nur_none
    # Kombinationen
    n = 0
    for gruppe, kombis, mit_seite in (("KOMBIS", sim.KOMBIS, False), ("KOMBIS_SEITEN", sim.KOMBIS_SEITEN, True)):
        for name, teile in kombis.items():
            n += 1
            if mit_seite:
                aktiv = [(cid, sim.szen_ant(B.szen, cid, sz), sd) for cid, sz, sd in teile]
                beschr = [{"beschwerde": cid, "szenario": sz, "seite": sd} for cid, sz, sd in teile]
            else:
                aktiv = [(cid, sim.szen_ant(B.szen, cid, sz), None) for cid, sz in teile]
                beschr = [{"beschwerde": cid, "szenario": sz, "seite": None} for cid, sz in teile]
            res = [ergebnis(r) for r in B.bewerte(aktiv)]
            out.json(f"bewertung/kombi-{n:02d}.json.gz", {"gruppe": gruppe, "name": name, "aktiv": beschr,
                                                       "antworten": [[a[0], a[1], a[2]] for a in aktiv], "ergebnisse": res})
            z["kombinationen"] += 1
            z["bewertung_ergebnisse"] += len(res)
    # Grenzen
    gl = []
    for c in B.db["conditions"]:
        for sz in B.szenarien(c["id"]):
            ant = sim.szen_ant(B.szen, c["id"], sz)
            g, banner, sperren = ce.grenzen_berechnen(c, ant)
            gl.append({"beschwerde": c["id"], "szenario": sz, "antworten_eingabe": ant, "antworten": ce.antworten_komplett(c, ant),
                       "grenzen": g, "banner": banner, "sperren": sperren})
    out.json("grenzen.json", gl)
    z["grenzen"] = len(gl)


def waechter(out, B, z):
    ws, verletzt = [], []
    for (cid, sz, eid, soll, grund) in sim.W:
        if cid not in B.szen or sz not in B.szenarien(cid):
            raise ExportFehler(f"Wächter: Szenario {cid}/{sz} existiert nicht")
        r = B.einzel(cid, sz, None)[eid]
        op, ziel = soll.split()
        ok = {">=": RANG[r["status"]] >= RANG[ziel], "<=": RANG[r["status"]] <= RANG[ziel], "=": r["status"] == ziel}[op]
        if not ok:
            verletzt.append((cid, sz, eid, soll, r["status"]))
        ws.append({"art": "waechter", "beschwerde": cid, "szenario": sz, "seite": None, "uebung": eid, "ausfuehrung": None,
                   "soll": soll, "grund": grund, "ist": r["status"]})
    for (cid, sz, seite, eid, ausf, soll, grund) in sim.WS:
        r = B.einzel(cid, sz, seite)[eid]
        ist = r["seiten"][ausf]["status"] if "seiten" in r else r["status"]
        op, ziel = soll.split()
        ok = {">=": RANG[ist] >= RANG[ziel], "<=": RANG[ist] <= RANG[ziel], "=": ist == ziel}[op]
        if not ok:
            verletzt.append((cid, sz, seite, eid, ausf, soll, ist))
        ws.append({"art": "seiten_waechter", "beschwerde": cid, "szenario": sz, "seite": seite, "uebung": eid, "ausfuehrung": ausf,
                   "soll": soll, "grund": grund, "ist": ist})
    if verletzt:
        raise ExportFehler(f"{len(verletzt)} Wächter verletzt (Referenz bricht eigene Tests): {verletzt[:3]}")
    out.json("waechter.json", ws)
    z["waechter"] = sum(w["art"] == "waechter" for w in ws)
    z["seiten_waechter"] = sum(w["art"] == "seiten_waechter" for w in ws)


# ------------------------------------------------------------------------------------------------ Erkennung
def erkennung(out, B, z):
    eintraege = []
    for (eingabe, pflicht, verboten, kw) in et.T:
        r = ce.erkenne(eingabe, B.db)
        eintraege.append({"quelle": "freitext", "eingabe": eingabe, "ergebnis": erkennung_ausgabe(r),
                          "erwartung": {"pflicht": sorted(pflicht), "verboten": sorted(verboten), "optionen": kw}})
    z["erkennung_freitext"] = len(eintraege)
    for c in B.db["conditions"]:
        for tf in c["testfaelle"]:
            r = ce.erkenne(tf["eingabe"], B.db)
            eintraege.append({"quelle": "testfall", "eingabe": tf["eingabe"], "ergebnis": erkennung_ausgabe(r),
                              "erwartung": {"beschwerde": c["id"], "erwartet": tf["erwartet"]}})
            z["erkennung_testfaelle"] += 1
    out.json("erkennung.json", eintraege)
    # Seiten-Bewertungsfälle (B in conditions_erkennung_test.py)
    ex = {x["id"]: x for x in B.ex}
    sb = []
    for (name, aktiv, uid, soll) in et.B:
        r = ce.bewerte_alle(B.db, aktiv, [ex[uid]], B.modell, B.stuetz)[0]
        sb.append({"name": name, "aktiv": [[a[0], a[1], a[2]] for a in aktiv], "uebung": uid, "soll": soll, "ergebnis": ergebnis(r)})
    out.json("seiten_bewertungen.json", sb)
    z["seiten_bewertungen"] = len(sb)


# ------------------------------------------------------------------------------------------------ Suche
def suche(out, B, z):
    V = merge.load("vokabular.json")
    katalog = B.ex
    search, syn = merge.baue_suche(katalog, V)
    tests = merge.load("suchtests.json")["tests"]
    ids = lambda res, n: [x["id"] for x in res[:n]]
    t_out = []
    for t in tests:
        res = search(t["q"])
        p = t["pruefung"]
        t_out.append({"q": t["q"], "pruefung": p, "beschreibung": t["beschreibung"], "treffer_anzahl": len(res), "top": ids(res, 10)})
    z["suche_tests"] = len(t_out)
    # erweiterte Anfragen
    qs = []
    gesehen = set()

    def q(text, art):
        text = text.strip()
        if text and text not in gesehen:
            gesehen.add(text); qs.append((text, art))

    for t in tests:
        gesehen.add(t["q"])
    for x in katalog:
        q(x["name"], "name"); q(x["kurzname"], "kurzname"); q(x["name_en"], "name_en")
        k = x["kurzname"]
        if len(k) >= 6:
            q(k[:2] + k[3] + k[2] + k[4:], "tippfehler")          # Vertauschung an Position 2/3
    for a in sorted({a for x in katalog for a in x["aliases"]})[:400]:
        q(a, "alias")
    for k in sorted(syn):
        q(k, "synonym")
    mn = merge.load("muscle_names.json")
    for m in sorted(mn):
        q(mn[m]["name"], "muskel"); q(mn[m]["kurz"], "muskel")
    for kat in V["category"]:
        q(kat, "kategorie")
    for ort in sorted(V["ortswoerter_suche"]):
        for basis in ("kniebeuge", "liegestütz", "rudern", "bauch", "dehnen"):
            q(f"{basis} {ort}", "ort")
    for s in ("uebung", "training", "kurzhantel curls", "bizeps", "rücken", "bein", "popo", "klimmzüge", "kreuzheben langhantel"):
        q(s, "sonstige")
    erw = []
    for text, art in qs:
        res = search(text)
        erw.append({"q": text, "art": art, "treffer_anzahl": len(res), "top": ids(res, 5)})
    z["suche_erweitert"] = len(erw)
    out.json("suche.json", {"tests": t_out, "erweitert": erw,
                            "regeln": "Rangfolge: Reihenfolge der Referenz merge.baue_suche() (Score absteigend, prioritaet, Namenslänge, Name, dann Katalogreihenfolge)"})


# ------------------------------------------------------------------------------------------------ Equipment / Orte
def equipment(out, B, z):
    eq_list = merge.load("equipment.json")
    eq = {e["id"]: e for e in eq_list}
    V = merge.load("vokabular.json")
    expand, available = merge.equipment_logik(eq)
    abschluss = {i: sorted(expand({i})) for i in eq}
    ort_eq = {o: expand({q for q, e in eq.items() if o in e["ort"]}) for o in V["orte"]}
    orte = {}
    for x in B.ex:
        o = merge.orte_fuer(x, ort_eq, V, available)
        if o != x["orte"]:
            raise ExportFehler(f"{x['id']}: abgeleitete orte {o} != exercises.json {x['orte']}")
        orte[x["id"]] = o
    std = {q for q, e in eq.items() if e["standard_vorhanden"]}
    profile = []
    for pid, beschr, extra in PROFILE:
        have = set(eq) if extra is None else std | set(extra)
        h = expand(have)
        ids = [x["id"] for x in B.ex if available(x, h)]
        if len(ids) != PROFIL_SOLL[pid]:
            raise ExportFehler(f"Profil {pid}: {len(ids)} statt {PROFIL_SOLL[pid]} Übungen (ia_flows F1)")
        profile.append({"id": pid, "beschreibung": beschr, "have": sorted(have), "expandiert": sorted(h), "anzahl": len(ids), "uebungen": ids})
    out.json("equipment.json", {"ersetzt_abschluss": abschluss, "ort_eq": {o: sorted(s) for o, s in ort_eq.items()}, "orte": orte,
                               "orte_zaehler": {o: sum(o in v for v in orte.values()) for o in V["orte"]},
                               "standard_vorhanden": sorted(std), "profile": profile})
    z["equipment_abschluss"] = len(abschluss)
    z["orte_uebungen"] = len(orte)
    z["profile"] = {p["id"]: p["anzahl"] for p in profile}


# ------------------------------------------------------------------------------------------------ Ersatzübungen (WP5)
ERSATZ_OHNE = 50      # Fälle ohne Beschwerden (alle Übungen ok)
ERSATZ_BEVORZUGT = 220  # Fälle mit bevorzugter Ersatzübung (A5.1)
ERSATZ_MIT = 200      # Fälle mit Beschwerden-Szenario (Bewertung aus bewertung/*.json.gz)
ERSATZ_PROFILE = [(pid, None) for pid, _, _ in PROFILE] + [("ohne-geraete", "unterwegs"), ("kurzhanteln-bank", "zuhause"), ("alles", "gym")]


def ersatz(out, B, z):
    """Fälle deterministisch (feste Schrittweiten, keine Zufallszahlen) über Profile × Übungen × Beschwerden-Szenarien."""
    katalog = B.ex
    eq = {e["id"]: e for e in merge.load("equipment.json")}
    std = {q for q, e in eq.items() if e["standard_vorhanden"]}
    profil_have = {pid: (set(eq) if extra is None else std | set(extra)) for pid, _, extra in PROFILE}
    # Bewertungsquellen: (Dateiname relativ zum Golden-Verzeichnis, Status je Übung)
    quellen = []
    for c in B.db["conditions"]:
        sb = bool(c.get("seitenbezogen"))
        for sz in B.szenarien(c["id"]):
            for seite in [None] + (["links", "rechts"] if sb else []):
                quellen.append((f"bewertung/{c['id']}__{sz}" + (f"__{seite}" if seite else "") + ".json.gz", (c["id"], sz, seite)))
    ids = [x["id"] for x in katalog]
    faelle = []

    def bev_status(datei):
        cid, sz, seite = [q for b, q in quellen if b == datei][0] if datei.startswith("bewertung/") and not datei.startswith("bewertung/kombi") else (None, None, None)
        if cid is None:
            return kombi_status[datei]
        return {e["id"]: er.status_von(e) for e in (ergebnis(r) for r in B.einzel(cid, sz, seite).values())}
    kombi_status = {}

    def fall(i, bew, status):
        pid, ort = ERSATZ_PROFILE[i % len(ERSATZ_PROFILE)]
        if status is None:
            kandidaten = ids
        else:   # Ausgangsübung bevorzugt eine, die durch die Beschwerde betroffen ist (nicht ok), sonst beliebig
            kandidaten = [u for u in ids if status.get(u, "ok") != "ok"] or ids
        uid = kandidaten[(i * 37 + 11) % len(kandidaten)]
        r = er.ersatz(katalog, eq, uid, profil_have[pid], status, ort, er.STANDARD_N)
        faelle.append({"profil": pid, "ort": ort, "uebung": uid, "bewertung": bew, "n": er.STANDARD_N, "anzahl": r["anzahl"], "treffer": r["treffer"]})

    for i in range(ERSATZ_OHNE):
        fall(i, None, None)
    for i in range(ERSATZ_MIT):
        bew, (cid, sz, seite) = quellen[(i * 53 + 7) % len(quellen)]
        status = {e["id"]: er.status_von(e) for e in (ergebnis(r) for r in B.einzel(cid, sz, seite).values())}
        fall(i, bew, status)
    # ein paar Kombinationen (Bewertungsdatei kombi-NN)
    n = 0
    for kombis, mit_seite in ((sim.KOMBIS, False), (sim.KOMBIS_SEITEN, True)):
        for name, teile in kombis.items():
            n += 1
            aktiv = [(cid, sim.szen_ant(B.szen, cid, sz), sd) for cid, sz, sd in teile] if mit_seite else \
                    [(cid, sim.szen_ant(B.szen, cid, sz), None) for cid, sz in teile]
            status = {e["id"]: er.status_von(e) for e in (ergebnis(r) for r in B.bewerte(aktiv))}
            kombi_status[f"bewertung/kombi-{n:02d}.json.gz"] = status
            fall(n + ERSATZ_MIT, f"bewertung/kombi-{n:02d}.json.gz", status)
    ohne_treffer = sum(1 for f in faelle if not f["treffer"])
    # Bevorzugte Ersatzübung (Opus A5.1): eigene Fälle, damit `faelle` unverändert bleibt. Je Fall wird die bevorzugte Übung
    # deterministisch gewählt: gerade i = eine Übung aus der Kandidatenliste (tiefer als Platz 1), ungerade i = beliebige Übung.
    bev_faelle = []
    grund_zaehler = {}
    for i in range(ERSATZ_BEVORZUGT):
        f = faelle[(i * 7) % len(faelle)]
        pid, ort = f["profil"], f["ort"]
        status = None if f["bewertung"] is None else bev_status(f["bewertung"])
        voll = er.ersatz(katalog, eq, f["uebung"], profil_have[pid], status, ort, 50)
        if i % 2 == 0 and len(voll["treffer"]) > 1:
            bev = voll["treffer"][min(len(voll["treffer"]) - 1, 1 + i % 5)]["id"]
        else:
            bev = ids[(i * 131 + 17) % len(ids)]
        if i == ERSATZ_BEVORZUGT - 1:
            bev = f["uebung"]       # Grund „gleiche-uebung“ bleibt unabhängig von der Beschwerdenzahl im Golden vertreten
        hotel = (i % 9 == 4)
        ueberschreibe = None   # synthetische Status-Überschreibungen (None = Eintrag entfernen -> „unbewertet“)
        if i % 11 == 3:
            bev = "gibt-es-nicht"
        elif i % 11 == 5 and status is not None:
            ueberschreibe = {f["uebung"]: "ok", bev: "vorsicht"}      # Ersatz schlechter als Original
        elif i % 11 == 7 and status is not None:
            ueberschreibe = {f["uebung"]: "vorsicht", bev: None}      # Bewertung fehlt -> unbewertet
        if ueberschreibe:
            status = dict(status)
            for k, v in ueberschreibe.items():
                if v is None:
                    status.pop(k, None)
                else:
                    status[k] = v
        r = er.ersatz(katalog, eq, f["uebung"], profil_have[pid], status, ort, er.STANDARD_N, hotel, bev)
        g = r["bevorzugt"]["grund"] or "verwendet"
        grund_zaehler[g] = grund_zaehler.get(g, 0) + 1
        bev_faelle.append({"profil": pid, "ort": ort, "hotel": hotel, "uebung": f["uebung"], "bewertung": f["bewertung"], "bevorzugt": bev, "status_ueberschreibt": ueberschreibe, "n": er.STANDARD_N,
                           "anzahl": r["anzahl"], "treffer": r["treffer"], "bevorzugt_ergebnis": r["bevorzugt"]})
    out.json("ersatz.json", {"regel": "tools/ersatz_referenz.py", "profile": [{"id": p, "ort": o} for p, o in ERSATZ_PROFILE], "faelle": faelle, "bevorzugt_faelle": bev_faelle})
    z["ersatz_bevorzugt_faelle"] = len(bev_faelle)
    z["ersatz_bevorzugt_gruende"] = dict(sorted(grund_zaehler.items()))
    z["ersatz_faelle"] = len(faelle)
    z["ersatz_ohne_treffer"] = ohne_treffer


# ------------------------------------------------------------------------------------------------ Primitive
def primitive(out, B, z):
    texte = [e[0] for e in et.T] + [tf["eingabe"] for c in B.db["conditions"] for tf in c["testfaelle"]]
    texte += ["Größenwahn ÄÖÜ ß", "  Mehrfach   Leerzeichen ", "Kreuzband-OP (2019)!", "Hüft/TEP; links,rechts\nneue Zeile", "ﬁ ligatur ǆ", "Café Naïve", "L5/S1 – Vorfall", ""]
    nn = [{"in": t, "norm": ce.norm(t), "norm_keep": ce.norm_keep(t)} for t in texte]
    tokens = sorted({tok for x in B.ex for p in [x["name"], x["kurzname"], x["name_en"]] + x["aliases"] for tok in merge.norm(p).split()})
    stem = [{"in": t, "stem": merge.stem(t)} for t in tokens]
    stem += [{"in": t, "stem": merge.stem(t)} for t in ("rdls", "dips", "abs", "ab", "kniebeugen", "squats", "liegestuetze", "klimmzuege")]
    dl = []
    n = len(tokens)
    for i, a in enumerate(tokens):
        for b in (tokens[(i * 7 + 3) % n], tokens[(i * 13 + 5) % n], tokens[(i + 1) % n]):
            for md in (1, 2):
                dl.append({"a": a, "b": b, "max": md, "d": ce.dl(a, b, md)})
        if len(a) >= 4:
            t = a[:1] + a[2] + a[1] + a[3:]            # Vertauschung -> OSA = 1
            dl.append({"a": a, "b": t, "max": 2, "d": ce.dl(a, t, 2)})
    out.json("primitive.json", {"norm": nn, "stem": stem, "dl": dl})
    z["primitive_norm"], z["primitive_stem"], z["primitive_dl"] = len(nn), len(stem), len(dl)


# ------------------------------------------------------------------------------------------------ Meta / Hauptablauf
EINGABEN = ["data/conditions.json", "data/exercises.json", "data/seitenmodell.json", "data/factors.json", "data/suchsynonyme.json",
            "data/suchtests.json", "data/vokabular.json", "data/equipment.json", "data/muscle_names.json", "tools/conditions_szenarien.json",
            "tools/conditions_engine.py", "tools/conditions_erkennung_test.py", "tools/conditions_sim.py", "data/merge.py", "tools/ersatz_referenz.py"]


def quellen_zaehlung(B):
    """Zählung direkt an den Python-Quellen (Soll für die Vollständigkeit)."""
    return {"erkennung_freitext": len(et.T), "erkennung_testfaelle": sum(len(c["testfaelle"]) for c in B.db["conditions"]),
            "seiten_bewertungen": len(et.B), "waechter": len(sim.W), "seiten_waechter": len(sim.WS),
            "suche_tests": len(merge.load("suchtests.json")["tests"]), "orte_uebungen": len(B.ex),
            "beschwerden": len(B.db["conditions"]),
            "szenarien": sum(len(B.szen[c["id"]]) for c in B.db["conditions"]),
            "kombinationen": len(sim.KOMBIS) + len(sim.KOMBIS_SEITEN)}


def erzeugen(wurzel):
    B = Bewerter()
    out = Ausgabe(wurzel)
    z = collections.Counter()
    erkennung(out, B, z)
    bewertungen(out, B, z)
    waechter(out, B, z)
    suche(out, B, z)
    equipment(out, B, z)
    ersatz(out, B, z)
    primitive(out, B, z)
    soll = quellen_zaehlung(B)
    fehl = [f"{k}: Golden {z[k]} != Quelle {v}" for k, v in soll.items() if k in z and z[k] != v]
    if fehl:
        raise ExportFehler("Unvollständig: " + "; ".join(fehl))
    z["beschwerden"] = soll["beschwerden"]
    z["szenarien"] = soll["szenarien"]
    z["uebungen"] = len(B.ex)
    if z["bewertung_beschwerde_szenario"] != soll["szenarien"] + soll["beschwerden"] + 1:
        raise ExportFehler(f"Bewertungen: {z['bewertung_beschwerde_szenario']} Beschwerde×Szenario != {soll['szenarien']} + {soll['beschwerden']} (standard) + 1 (streng-beugung)")
    meta = {"golden_format": FORMAT, "eingaben_sha256": {p: sha_datei(os.path.join(ROOT, p)) for p in EINGABEN},
            "zaehlung": dict(sorted(z.items())), "referenz": {"engine": "tools/conditions_engine.py", "suche": "data/merge.py baue_suche()",
                                                              "equipment": "data/merge.py equipment_logik()/orte_fuer()", "ersatz": "tools/ersatz_referenz.py ersatz()"},
            "nicht_vorhanden": [],
            "dateien": sorted(out.dateien)}
    out.json("meta.json", meta)
    return out, z


def vergleichen(neu, alt_wurzel):
    alt = lese_golden(alt_wurzel)
    neu_obj = {p: json.loads(b) for p, b in neu.dateien.items()}
    diffs = []
    for p in sorted(set(alt) | set(neu_obj)):
        if p not in alt:
            diffs.append(f"fehlt im Repo: {p}")
        elif p not in neu_obj:
            diffs.append(f"überzählig im Repo: {p}")
        elif alt[p] != neu_obj[p]:
            diffs.append(f"geändert: {p}")
    return diffs


def zaehlung_ausgeben(z):
    gruppen = [("Erkennung", ["erkennung_freitext", "erkennung_testfaelle", "seiten_bewertungen"]),
               ("Bewertung", ["beschwerden", "szenarien", "bewertung_beschwerde_szenario", "bewertung_dateien", "bewertung_mit_seite", "kombinationen", "bewertung_ergebnisse", "grenzen"]),
               ("Wächter", ["waechter", "seiten_waechter"]), ("Suche", ["suche_tests", "suche_erweitert"]),
               ("Equipment/Orte", ["equipment_abschluss", "orte_uebungen", "profile"]), ("Ersatz", ["ersatz_faelle", "ersatz_ohne_treffer", "ersatz_bevorzugt_faelle", "ersatz_bevorzugt_gruende"]), ("Primitive", ["primitive_norm", "primitive_stem", "primitive_dl"])]
    for g, ks in gruppen:
        print(f"  {g}: " + ", ".join(f"{k}={z[k]}" for k in ks if k in z))


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=STANDARD_OUT)
    ap.add_argument("--check", action="store_true", help="neu erzeugen und mit --out vergleichen (kein Schreiben)")
    ap.add_argument("--nur-zaehlung", action="store_true")
    a = ap.parse_args(argv)
    try:
        if a.check or a.nur_zaehlung:
            tmp = tempfile.mkdtemp(prefix="golden_")
            try:
                out, z = erzeugen(tmp)
            finally:
                shutil.rmtree(tmp, ignore_errors=True)
            print(f"Golden neu erzeugt: {len(out.dateien)} Dateien")
            zaehlung_ausgeben(z)
            if a.nur_zaehlung:
                return 0
            diffs = vergleichen(out, a.out)
            if diffs:
                print(f"DRIFT: Golden in {os.path.relpath(a.out, ROOT)} weicht von den Python-Referenzen ab ({len(diffs)} Dateien):", file=sys.stderr)
                for dd in diffs[:30]:
                    print("  ", dd, file=sys.stderr)
                print("  -> python3 tools/golden_export.py  ausführen, Änderung prüfen (fachlich: zuerst Python, dann TS) und einchecken", file=sys.stderr)
                return 1
            print("OK: Golden entspricht den Python-Referenzen")
            return 0
        out, z = erzeugen(a.out)
        out.schreiben()
        größe = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(a.out) for f in fs)
        print(f"{len(out.dateien)} Golden-Dateien -> {a.out} ({größe / 1024 / 1024:.2f} MB)")
        zaehlung_ausgeben(z)
        return 0
    except ExportFehler as e:
        print("FEHLER:", e, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
