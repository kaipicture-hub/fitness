"""Migration Add-on v0.3 -> v1 (datenmodell.md §8, WP12).

Liest die alte SQLite-Datenbank (nur lesend), bildet sie auf das v1-Datenmodell ab und schreibt sie als gewöhnlichen Import
(Feld-LWW-Merge) in den v1-Speicher. Eigenschaften:
  * idempotent: IDs sind aus den alten IDs abgeleitet (SHA-256 -> UUID v7-Form), alle Felder tragen eine feste, uralte HLC
    (ms = 1). Ein zweiter Lauf ändert nichts; spätere Änderungen in der App (neuere HLC) werden nie überschrieben.
  * nichts geht verloren: nicht zuordenbare Übungen werden eigene Übungen (`own-`), unzulässige Feldwerte wandern in `notiz`.
    Nicht übernommene Daten stehen im Protokoll.
  * Abbruch ohne Datenverlust: Sicherung vorher, Prüfung vor dem Schreiben, Nachprüfung danach (sonst automatisch zurück).
Aufruf (Kopie der alten DB, ohne Schreiben):  python3 -m fitsync.migration --trocken pfad/zur/fitness.db
"""
import argparse
import hashlib
import json
import os
import re
import sqlite3
import sys
import unicodedata
import uuid
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from .schema import Tabellen
from .speicher import pruefe_form

HIER = os.path.dirname(os.path.abspath(__file__))
HLC = "000000000001-0000-6d696772"  # ms=1: verliert gegen jede echte Änderung, gleiche Werte bleiben unverändert
MARKER = "migration_v03"
ZEITZONE = "Europe/Berlin"
ISO_TAG = re.compile(r"\d{4}-\d{2}-\d{2}")
ZIFFERN = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
NOTIZ_MAX = {"eigene_uebungen": 2000, "uebung_einstellungen": 2000, "plaene": 4000, "plan_einheiten": 4000,
             "plan_eintraege": 4000, "workouts": 4000, "saetze": 2000, "koerperwerte": 2000, "fasten_tage": 2000}
ZEIT_TRACKING = {"zeit", "zeit_gewicht", "distanz_zeit", "zeit_cardio"}


class MigrationFehler(Exception):
    pass


# ---- Hilfen -------------------------------------------------------------------------------------------------------
def norm(s):
    s = unicodedata.normalize("NFKD", (s or "").lower().replace("ß", "ss"))
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in s if not unicodedata.combining(c))).strip()


def uid(art, schluessel):
    b = bytearray(hashlib.sha256(("fitness-v03:%s:%s" % (art, schluessel)).encode("utf-8")).digest()[:16])
    b[6] = (b[6] & 0x0F) | 0x70
    b[8] = (b[8] & 0x3F) | 0x80
    return str(uuid.UUID(bytes=bytes(b)))


def positionen(n):
    """n aufsteigende Fractional-Index-Schlüssel: a0..az, dann b00..bzz, dann c000.. (Kopf = Länge der Ziffernfolge)."""
    aus = []
    for i in range(n):
        if i < 62:
            aus.append("a" + ZIFFERN[i])
        elif i < 62 + 62 * 62:
            j = i - 62
            aus.append("b" + ZIFFERN[j // 62] + ZIFFERN[j % 62])
        else:
            j = i - 62 - 62 * 62
            aus.append("c" + ZIFFERN[j // 3844 % 62] + ZIFFERN[j // 62 % 62] + ZIFFERN[j % 62])
    return aus


def zahl(x):
    if x is None or isinstance(x, bool):
        return None
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    if v != v or v in (float("inf"), float("-inf")):
        return None
    return int(v) if v == int(v) and abs(v) < 1e15 else v


def ganz(x):
    v = zahl(x)
    return None if v is None else int(round(v))


def text(x):
    return x.strip() if isinstance(x, str) and x.strip() else None


def json_liste(x):
    try:
        v = json.loads(x) if isinstance(x, str) else x
    except ValueError:
        return []
    return [str(e) for e in v] if isinstance(v, list) else []


def kuerze(s, n):
    return s if len(s) <= n else s[: n - 1] + "…"


def lokal_zu_utc_ms(s, tz):
    """'2026-01-31T18:30:00' (lokal) -> (UTC-ms, datum) oder (None, None)."""
    if not isinstance(s, str):
        return None, None
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?", s.strip())
    if not m:
        return None, None
    j, mo, t, h, mi, sek = (int(g) if g else 0 for g in m.groups())
    try:
        dt = datetime(j, mo, t, h, mi, sek, tzinfo=tz)
    except ValueError:
        return None, None
    return int(dt.astimezone(timezone.utc).timestamp() * 1000), "%04d-%02d-%02d" % (j, mo, t)


def gueltiger_tag(s):
    if isinstance(s, str) and ISO_TAG.fullmatch(s.strip()[:10]) and len(s.strip()) >= 10:
        try:
            date.fromisoformat(s.strip()[:10])
            return s.strip()[:10]
        except ValueError:
            return None
    return None


def ort_art(name):
    n = norm(name)
    if re.search(r"studio|gym|fitness|verein", n):
        return "gym"
    if re.search(r"hotel", n):
        return "hotel"
    if re.search(r"unterwegs|draussen|park|reise|aussen", n):
        return "unterwegs"
    return "zuhause"


# ---- Lesen ------------------------------------------------------------------------------------------------------------
def lese_alt(pfad):
    if not os.path.isfile(pfad):
        raise MigrationFehler("Alte Datenbank nicht gefunden")
    con = sqlite3.connect("file:%s?mode=ro" % pfad.replace("?", "%3f").replace("#", "%23"), uri=True)
    con.row_factory = sqlite3.Row
    try:
        if con.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise MigrationFehler("Alte Datenbank ist beschädigt (quick_check)")
        vorhanden = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not vorhanden & {"exercises", "plans", "sessions", "fasting_log", "body"}:
            raise MigrationFehler("Datei ist keine Fitness-Datenbank der Version 0.3")
        alt = {}
        for t in ("exercises", "plans", "plan_items", "sessions", "session_sets", "fasting_log", "body", "settings"):
            alt[t] = [dict(r) for r in con.execute("SELECT * FROM %s" % t)] if t in vorhanden else []
        return alt
    except sqlite3.DatabaseError as e:
        raise MigrationFehler("Alte Datenbank nicht lesbar: %s" % type(e).__name__) from e
    finally:
        con.close()


# ---- Zuordnung ---------------------------------------------------------------------------------------------------------
class Zuordner:
    def __init__(self, index):
        self.index = index
        self.nach_wger, self.nach_name, self.tracking = {}, {}, {}
        for u in index["uebungen"]:
            self.tracking[u["id"]] = u.get("t")
            if u.get("w"):
                self.nach_wger.setdefault(int(u["w"]), []).append(u["id"])
            for n in [u["n"], u.get("en")] + list(u.get("al") or []):
                if n:
                    self.nach_name.setdefault(norm(n), u["id"])
        self.kuratiert = {norm(k): v for k, v in index.get("kuratiert", {}).items()}

    def finde(self, e):
        """(katalog_id|None, methode)"""
        name = text(e.get("name")) or ""
        kat = None
        try:
            kat = json.loads(e["katalog"]) if text(e.get("katalog")) else None
        except ValueError:
            kat = None
        for n in ([kat.get("name")] if isinstance(kat, dict) else []) + [name]:
            if n and norm(n) in self.kuratiert:
                v = self.kuratiert[norm(n)]
                return (v, "kuratiert") if v else (None, "kuratiert-ohne-entsprechung")
        w = ganz(e.get("wger_id"))
        if w is not None and not e.get("custom") and w in self.nach_wger:
            kandidaten = self.nach_wger[w]
            gleich = [k for k in kandidaten if self.nach_name.get(norm(name)) == k]
            return (gleich or kandidaten)[0], "wger_id" + ("" if len(kandidaten) == 1 else " (mehrdeutig)")
        for n in (name, re.sub(r"\(.*?\)", "", name), text(e.get("name_en")) or ""):
            if norm(n) and norm(n) in self.nach_name:
                return self.nach_name[norm(n)], "name"
        return None, "keine"


# ---- Abbildung ---------------------------------------------------------------------------------------------------------
class Abbild:
    def __init__(self, alt, index, optionen=None, tz=ZEITZONE):
        self.alt, self.index, self.opt = alt, index, optionen or {}
        self.tz = ZoneInfo(tz)
        self.zeilen = {}  # (tbl,id) -> data
        self.bericht = {"warnungen": [], "nicht_uebernommen": [], "uebungen": [], "reparaturen": 0}
        self.zuordner = Zuordner(index)

    def setze(self, tbl, id_, **daten):
        self.zeilen[(tbl, id_)] = {k: v for k, v in daten.items() if v is not None}
        return id_

    def warne(self, s):
        self.bericht["warnungen"].append(s)

    def bauen(self):
        a = self.alt
        ex = {e["id"]: e for e in a["exercises"]}
        sets_je_ex, items_je_ex = {}, {}
        for s in a["session_sets"]:
            sets_je_ex.setdefault(s["exercise_id"], []).append(s)
        for i in a["plan_items"]:
            items_je_ex.setdefault(i["exercise_id"], []).append(i)
        verwaist = sorted((set(sets_je_ex) | set(items_je_ex)) - set(ex), key=lambda x: (x is None, x))
        for oid in verwaist:  # Übung wurde gelöscht, Sätze/Planzeilen verweisen noch darauf
            ex[oid] = {"id": oid, "name": "Gelöschte Übung (v0.3 Nr. %s)" % oid, "_verwaist": True}
        ue = self._uebungen(ex, sets_je_ex, items_je_ex)
        orte = self._orte()
        einheit = self._plaene(ue, orte)
        self._workouts(ue, orte, einheit)
        self._fasten()
        self._koerper()
        ignoriert = sorted({s["key"] for s in a["settings"] if "key" in s})
        if ignoriert:
            self.bericht["nicht_uebernommen"].append("settings (interne Schlüssel, in v1 ersetzt): " + ", ".join(ignoriert))
        for k in ("knee_safe",):
            if any(e.get(k) is not None for e in a["exercises"]):
                self.bericht["nicht_uebernommen"].append(
                    "exercises.%s (Knie-Einstufung): ersetzt durch das Beschwerden-System, wird neu berechnet" % k)
        if any(text(e.get("image_local")) for e in a["exercises"] if e.get("custom")):
            self.bericht["nicht_uebernommen"].append("Eigene Übungs-Fotos (/data/images): bleiben liegen, v1 übernimmt keine Fremd-/Übungsbilder")
        return self

    # Übungen
    def _uebungen(self, ex, sets_je_ex, items_je_ex):
        ue = {}
        unbenutzt = 0
        for oid in sorted(ex, key=lambda x: (isinstance(x, str), x)):
            e = ex[oid]
            kat, methode = self.zuordner.finde(e)
            if (not kat and not e.get("custom") and not e.get("_verwaist") and not e.get("favorite") and not text(e.get("notes"))
                    and not sets_je_ex.get(oid) and not items_je_ex.get(oid)):
                # v0.3 legte beim Start automatisch den wger-Import (Hunderte Übungen) und 43 kuratierte an: nie benutzte,
                # unveränderte Vorgabe-Übungen ohne Katalog-Entsprechung tragen keine Nutzerdaten -> keine eigene Übung
                unbenutzt += 1
                continue
            if kat:
                nid, art = kat, "katalog"
                notiz = text(e.get("notes"))
                if e.get("favorite") or notiz:
                    self.setze("uebung_einstellungen", nid, favorit=True if e.get("favorite") else None, notiz=notiz and kuerze(notiz, 2000))
            else:
                nid, art = "own-" + uid("uebung", oid), "eigen"
                self._eigene(nid, e, sets_je_ex.get(oid, []) + items_je_ex.get(oid, []))
                if e.get("favorite"):
                    self.setze("uebung_einstellungen", nid, favorit=True)
            ue[oid] = nid
            self.bericht["uebungen"].append({"alt_id": oid, "alt_name": text(e.get("name")), "neu_id": nid, "art": art,
                                            "methode": methode, "verwaist": bool(e.get("_verwaist"))})
        if unbenutzt:
            self.bericht["nicht_uebernommen"].append(
                "%d nie benutzte Vorgabe-Übungen aus v0.3 (wger-Import/kuratiert) ohne Entsprechung im neuen Katalog" % unbenutzt)
        return ue

    def _eigene(self, nid, e, nutzung):
        name = text(e.get("name")) or "Übung (v0.3 Nr. %s)" % e["id"]
        zeit = any(ganz(x.get("duration_s")) for x in nutzung)
        wdh = any(ganz(x.get("reps")) for x in nutzung)
        gew = any(zahl(x.get("weight")) for x in nutzung)
        cardio = bool(re.search(r"cardio|ausdauer", norm(e.get("category")))) or bool(
            re.search(r"ergometer|laufband|crosstrainer|rudergerat|ellipsen|heimtrainer", norm(name)))
        if zeit and not wdh:
            tracking = "zeit_cardio" if cardio else "zeit"
        else:
            tracking = "gewicht_wdh" if gew else "wdh"
        notiz = []
        if len(name) > 80:
            notiz.append("Voller Name: " + name)
        for feld, titel in (("description", "Beschreibung (alt)"), ("notes", "Notiz (alt)")):
            if text(e.get(feld)):
                notiz.append("%s: %s" % (titel, text(e[feld])))
        prim, sek, fehl_m = [], [], []
        for lst, ziel in ((json_liste(e.get("muscles")), prim), (json_liste(e.get("muscles_secondary")), sek)):
            for m in lst:
                mid = self.index["muskeln"].get(norm(m))
                if mid is None:
                    fehl_m.append(m)
                elif mid not in ziel:
                    ziel.append(mid)
        gear, fehl_e = [], []
        for g in json_liste(e.get("equipment")):
            if norm(g) in self.index["equipment"]:
                gear.append([self.index["equipment"][norm(g)]])
            else:
                fehl_e.append(g)
        if fehl_m:
            notiz.append("Muskeln (alt): " + ", ".join(fehl_m))
        if fehl_e:
            notiz.append("Geräte (alt): " + ", ".join(fehl_e))
        self.setze("eigene_uebungen", nid, name=kuerze(name, 80), tracking=tracking, typ="cardio" if cardio else "kraft",
                   muscles={"primary": prim, "secondary": sek} if prim or sek else None,
                   equipment=gear or None, notiz=kuerze("\n".join(notiz), 2000) if notiz else None)

    # Orte
    def _orte(self):
        namen = {}
        for r in self.alt["plans"] + self.alt["sessions"]:
            n = text(r.get("location")) or "Zuhause"
            namen.setdefault(norm(n), n)
        orte = {}
        for i, (k, n) in enumerate(sorted(namen.items())):
            oid = uid("ort", k)
            self.setze("orte", oid, name=kuerze(n, 60), art=ort_art(n), equipment=[], position=positionen(len(namen))[i],
                       ist_standard=(k == "zuhause") or None)
            orte[k] = oid
        return orte

    # Pläne
    def _plaene(self, ue, orte):
        einheit = {}
        plaene = sorted(self.alt["plans"], key=lambda p: p["id"])
        pos = positionen(len(plaene))
        for i, p in enumerate(plaene):
            pid, eid = uid("plan", p["id"]), uid("einheit", p["id"])
            name = text(p.get("name")) or "Plan %s" % p["id"]
            notiz = ("Voller Name: %s\n" % name if len(name) > 80 else "") + (text(p.get("notes")) or "")
            self.setze("plaene", pid, name=kuerze(name, 80), quelle="eigen", position=pos[i], notiz=kuerze(notiz.strip(), 4000) or None)
            ort = orte[norm(text(p.get("location")) or "Zuhause")]
            self.setze("plan_einheiten", eid, plan_id=pid, name=kuerze(name, 80), position="a0", ort_id=ort)
            einheit[p["id"]] = (pid, eid, ort, {})
            items = sorted([x for x in self.alt["plan_items"] if x["plan_id"] == p["id"]], key=lambda x: (ganz(x.get("position")) or 0, x["id"]))
            for j, (it, ps) in enumerate(zip(items, positionen(len(items)))):
                n = max(1, min(ganz(it.get("sets")) or 1, 100))
                ziel = {k: v for k, v in (("wdh_min", ganz(it.get("reps"))), ("wdh_max", ganz(it.get("reps"))),
                                          ("gewicht_kg", zahl(it.get("weight"))), ("zeit_s", zahl(it.get("duration_s")))) if v is not None}
                peid = uid("plan_eintrag", it["id"])
                self.setze("plan_eintraege", peid, einheit_id=eid, uebung_id=ue[it["exercise_id"]], position=ps,
                           saetze=[{"typ": "arbeit", "ziel": dict(ziel)} for _ in range(n)], pause_s=ganz(it.get("rest_s")),
                           notiz=text(it.get("note")))
                einheit[p["id"]][3].setdefault(it["exercise_id"], peid)
        return einheit

    # Workouts
    def _workouts(self, ue, orte, einheit):
        sess = sorted(self.alt["sessions"], key=lambda s: s["id"])
        je_session = {}
        for s in self.alt["session_sets"]:
            je_session.setdefault(s["session_id"], []).append(s)
        for s in sess:
            wid = uid("workout", s["id"])
            ms, datum = lokal_zu_utc_ms(s.get("started"), self.tz)
            notiz = []
            if ms is None:  # Startzeit unlesbar: heute nicht erfindbar -> Unix-Anfang, Wert in Notiz
                ms, datum = 0, "1970-01-01"
                notiz.append("Startzeit (alt, unlesbar): %s" % s.get("started"))
                self.warne("Einheit Nr. %s: Startzeit unlesbar, Datum 1970-01-01" % s["id"])
            ende, _ = lokal_zu_utc_ms(s.get("finished"), self.tz)
            sets = sorted(je_session.get(s["id"], []), key=lambda x: (ganz(x.get("position")) or 0, ganz(x.get("set_no")) or 0, x["id"]))
            if text(s.get("finished")):
                status = "beendet"
            elif any(x.get("done") for x in sets):
                status, ende = "beendet", ms
                self.warne("Einheit Nr. %s war nie abgeschlossen, hat aber erledigte Sätze: als beendet übernommen" % s["id"])
            else:
                status = "verworfen"
                self.warne("Einheit Nr. %s war offen ohne erledigte Sätze: als verworfen übernommen (Daten bleiben erhalten)" % s["id"])
            if ende is not None and ende < ms:
                ende = ms
            if text(s.get("note")):
                notiz.append(text(s["note"]))
            pl = einheit.get(s.get("plan_id"))
            name = text(s.get("name"))
            if name and len(name) > 80:
                notiz.insert(0, "Voller Name: " + name)
            self.setze("workouts", wid, gestartet_am=ms, datum=datum, zeitzone=self.tz.key, status=status,
                       beendet_am=ende if status == "beendet" else None, name=kuerze(name, 80) if name else None,
                       plan_id=pl[0] if pl else None, einheit_id=pl[1] if pl else None,
                       ort_id=orte[norm(text(s.get("location")) or "Zuhause")], notiz=kuerze("\n".join(notiz), 4000) if notiz else None)
            wu = {}
            for x in sets:
                if x["exercise_id"] not in wu:
                    wu[x["exercise_id"]] = uid("workout_uebung", "%s:%s" % (s["id"], x["exercise_id"]))
            for (oid, wuid), ps in zip(wu.items(), positionen(len(wu))):
                self.setze("workout_uebungen", wuid, workout_id=wid, uebung_id=ue[oid], position=ps,
                           plan_eintrag_id=pl[3].get(oid) if pl else None)
            je_wu = {}
            for x in sets:
                je_wu.setdefault(x["exercise_id"], []).append(x)
            for oid, lst in je_wu.items():
                for x, ps in zip(lst, positionen(len(lst))):
                    self.setze("saetze", uid("satz", x["id"]), **self._satz(x, wid, wu[oid], ps, ue[oid]))

    def _satz(self, x, wid, wuid, ps, uebung):
        wdh, gew, zeit = ganz(x.get("reps")), zahl(x.get("weight")), zahl(x.get("duration_s"))
        kt = self.zuordner.tracking.get(uebung)
        d = {"workout_uebung_id": wuid, "workout_id": wid, "position": ps, "satz_typ": "arbeit",
             "erledigt": bool(x.get("done")), "notiz": text(x.get("note"))}
        if kt in ZEIT_TRACKING and zeit is not None and wdh is None:
            d.update(tracking=kt, zeit_s=zeit, gewicht_kg=gew if kt == "zeit_gewicht" else None)
        elif kt == "koerpergewicht_plus":
            d.update(tracking=kt, wdh=wdh, zusatz_kg=gew)
        elif kt == "assistiert":
            d.update(tracking=kt, wdh=wdh, hilfe_kg=gew)
        elif zeit is not None and wdh is None:
            d.update(tracking="zeit", zeit_s=zeit)
        elif gew is not None:
            d.update(tracking="gewicht_wdh", gewicht_kg=gew, wdh=wdh, zeit_s=zeit)
        else:
            d.update(tracking="wdh", wdh=wdh, zeit_s=zeit)
        return d

    # Fasten
    def _fasten(self):
        s = {r["key"]: r.get("value") for r in self.alt["settings"] if "key" in r}
        start = gueltiger_tag(s.get("adf_start") or self.opt.get("adf_startdatum") or "")
        erst = s.get("adf_first") or self.opt.get("adf_startet_mit") or "fasttag"
        aktiv = s.get("adf_active", "1") == "1"
        if start and aktiv:
            erster_fasttag = date.fromisoformat(start) if erst == "fasttag" else date.fromordinal(date.fromisoformat(start).toordinal() + 1)
            self.setze("fasten_plaene", uid("fastenplan", "adf"), typ="adf", gueltig_ab=start,
                       adf={"start_datum": erster_fasttag.isoformat(), "rhythmus": 2})
            self.bericht["fasten_gate"] = "offen: beim ersten Öffnen der Fasten-Seite wird die Gesundheitsabfrage (Gate) gestellt"
        elif start:
            self.warne("ADF war in v0.3 ausgeschaltet: kein Fastenplan angelegt (Startdatum %s im Protokoll)" % start)
        for r in sorted(self.alt["fasting_log"], key=lambda r: str(r.get("date"))):
            tag = gueltiger_tag(r.get("date"))
            if not tag:
                self.bericht["nicht_uebernommen"].append("fasting_log mit ungültigem Datum: %r" % (r.get("date"),))
                continue
            if r.get("done") is not None or zahl(r.get("kcal")) is not None or text(r.get("note")):
                self.setze("fasten_tage", "ft-" + tag, datum=tag, geschafft=None if r.get("done") is None else bool(r["done"]),
                           kcal=zahl(r.get("kcal")), notiz=text(r.get("note")))
            if r.get("day_type") in ("fast", "eat"):
                self.setze("fasten_ausnahmen", "fa-" + tag, datum=tag, typ="fasten" if r["day_type"] == "fast" else "essen")
            elif text(r.get("day_type")):
                self.warne("fasting_log %s: unbekannter Tagtyp ignoriert" % tag)

    # Körperwerte
    def _koerper(self):
        for r in sorted(self.alt["body"], key=lambda r: r["id"]):
            tag = gueltiger_tag(r.get("date"))
            if not tag:
                self.bericht["nicht_uebernommen"].append("body mit ungültigem Datum: %r" % (r.get("date"),))
                continue
            taille = zahl(r.get("waist"))
            self.setze("koerperwerte", uid("koerperwert", r["id"]), datum=tag, gewicht_kg=zahl(r.get("weight")),
                       masse_cm={"taille": taille} if taille is not None else None, quelle="manuell", notiz=text(r.get("note")))


# ---- Prüfen, Schreiben -------------------------------------------------------------------------------------------------
def repariere_und_pruefe(abb, tabellen, jetzt):
    """Prüft jede Zeile wie eine Client-Änderung. Unzulässige optionale Felder wandern in `notiz`; sonst Abbruch."""
    reparaturen = 0
    for (tbl, id_), data in abb.zeilen.items():
        for _ in range(4):
            c = {"tbl": tbl, "id": id_, "f": {k: [v, HLC] for k, v in data.items()}}
            ok, bad, gesamt = pruefe_form(c, tabellen, jetzt)
            if gesamt:
                raise MigrationFehler("Zeile %s/%s unzulässig (%s)" % (tbl, id_[:8], gesamt[0]))
            if not bad:
                break
            for feld, code, _t in bad:
                kandidat = data.pop(feld, None)
                if tbl not in NOTIZ_MAX or feld in ("name", "datum", "gestartet_am", "tracking", "typ"):
                    raise MigrationFehler("Feld %s.%s unzulässig (%s) und nicht ersetzbar" % (tbl, feld, code))
                data["notiz"] = kuerze((data.get("notiz", "") + "\n" if data.get("notiz") else "") +
                                       "v0.3-Wert %s: %s" % (feld, json.dumps(kandidat, ensure_ascii=False)), NOTIZ_MAX[tbl])
                reparaturen += 1
        else:
            raise MigrationFehler("Zeile %s/%s nicht reparierbar" % (tbl, id_[:8]))
    abb.bericht["reparaturen"] = reparaturen
    return reparaturen


def zaehle(abb):
    z = {}
    for tbl, _ in abb.zeilen:
        z[tbl] = z.get(tbl, 0) + 1
    return z


def selbstpruefung(abb):
    """Zählt alt gegen neu; Abweichung = Abbruch."""
    a, z = abb.alt, zaehle(abb)
    gaps = []
    erwartet = [("workouts", len(a["sessions"])), ("saetze", len(a["session_sets"])), ("plaene", len(a["plans"])),
                ("plan_eintraege", len(a["plan_items"])), ("plan_einheiten", len(a["plans"]))]
    for tbl, n in erwartet:
        if z.get(tbl, 0) != n:
            gaps.append("%s: erwartet %d, erzeugt %d" % (tbl, n, z.get(tbl, 0)))
    if gaps:
        raise MigrationFehler("Zählprüfung fehlgeschlagen: " + "; ".join(gaps))
    return {"alt": {k: len(v) for k, v in a.items()}, "neu": z}


def finde_tabellen():
    for k in (os.environ.get("FITNESS_TABLES"), os.path.join(HIER, "..", "tables.json"),
              os.path.join(HIER, "..", "..", "schema", "tables.json")):
        if k and os.path.isfile(k):
            return Tabellen.lade(k)
    raise MigrationFehler("tables.json nicht gefunden")


def lade_index():
    with open(os.path.join(HIER, "migration_index.json"), encoding="utf-8") as f:
        return json.load(f)


def lese_optionen(pfad):
    try:
        with open(pfad, encoding="utf-8") as f:
            o = json.load(f)
        return o if isinstance(o, dict) else {}
    except (OSError, ValueError):
        return {}


def plane(alt_pfad, tabellen=None, optionen=None, jetzt=None, index=None):
    """Trockenlauf: baut, prüft, zählt. Schreibt nichts. Gibt (Abbild, Bericht) zurück; wirft MigrationFehler."""
    import time
    alt = lese_alt(alt_pfad)
    abb = Abbild(alt, index or lade_index(), optionen).bauen()
    tabellen = tabellen or finde_tabellen()
    repariere_und_pruefe(abb, tabellen, jetzt or int(time.time() * 1000))
    abb.bericht["zaehlung"] = selbstpruefung(abb)
    return abb, abb.bericht


def exportformat(abb):
    return {"format": 1, "rows": [{"tbl": t, "id": i, "data": d, "hlc": {k: HLC for k in d}, "v": None}
                                 for (t, i), d in sorted(abb.zeilen.items())]}


def migriere(alt_pfad, speicher, sicherungen=None, optionen=None, protokoll=None, erneut=False, kopie_alt=None):
    """Echter Lauf. Ablauf: planen -> Sicherung -> importieren -> nachprüfen (sonst zurück) -> Marker -> Protokoll."""
    if speicher.meta_lesen(MARKER) and not erneut:
        return {"status": "bereits_erledigt"}
    abb, bericht = plane(alt_pfad, speicher.tabellen, optionen, speicher.jetzt())
    vorher = sicherungen.erstelle("vor_migration") if sicherungen else None
    if kopie_alt and not os.path.exists(kopie_alt):
        _kopiere_db(alt_pfad, kopie_alt)
    try:
        angewendet, abgelehnt = speicher.importiere(exportformat(abb))
        if abgelehnt:
            raise MigrationFehler("Import hat %d Felder abgelehnt" % len(abgelehnt))
        fehlt = [k for k, d in abb.zeilen.items() if not _enthalten(speicher._hole(*k), d)]
        if fehlt:
            raise MigrationFehler("Nachprüfung: %d Zeilen weichen ab" % len(fehlt))
    except Exception:
        if vorher:  # alles zurück auf den Stand vor der Migration
            sicherungen.stelle_wieder_her(vorher)
        raise
    speicher.meta_setzen(MARKER, json.dumps({"zeilen": len(abb.zeilen), "neu_geschrieben": angewendet}))
    bericht["status"] = "migriert"
    bericht["neu_geschrieben"] = angewendet
    if protokoll:
        schreibe_protokoll(protokoll, bericht)
    return bericht


def _enthalten(zeile, soll):
    """Jedes migrierte Feld ist vorhanden – oder trägt bereits eine neuere HLC (spätere Änderung in der App)."""
    if not zeile:
        return False
    return all(zeile["data"].get(k) == v or (zeile["hlc"].get(k) or HLC) > HLC for k, v in soll.items())


def _kopiere_db(quelle, ziel):
    s = sqlite3.connect("file:%s?mode=ro" % quelle, uri=True)
    d = sqlite3.connect(ziel + ".tmp")
    try:
        s.backup(d)
    finally:
        d.close()
        s.close()
    os.replace(ziel + ".tmp", ziel)


def schreibe_protokoll(pfad, bericht):
    tmp = pfad + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(bericht, f, ensure_ascii=False, indent=1)
    os.chmod(tmp, 0o600)
    os.replace(tmp, pfad)


def kurzbericht(b):
    z = b.get("zaehlung", {})
    zeilen = ["Alte Datenbank gelesen: " + ", ".join("%s %d" % kv for kv in z.get("alt", {}).items() if kv[1]),
              "Neu erzeugt: " + ", ".join("%s %d" % kv for kv in sorted(z.get("neu", {}).items()))]
    u = b.get("uebungen", [])
    zeilen.append("Übungen: %d gesamt, %d im Katalog zugeordnet, %d als eigene Übung (davon %d gelöscht/verwaist)" % (
        len(u), sum(1 for x in u if x["art"] == "katalog"), sum(1 for x in u if x["art"] == "eigen"), sum(1 for x in u if x["verwaist"])))
    for x in u:
        if x["art"] == "eigen":
            zeilen.append("  eigene Übung: %s (%s)" % (x["alt_name"], x["methode"]))
    zeilen += ["Warnung: " + w for w in b.get("warnungen", [])]
    zeilen += ["Nicht übernommen: " + n for n in b.get("nicht_uebernommen", [])]
    if b.get("reparaturen"):
        zeilen.append("%d unzulässige Feldwerte wurden in die Notiz der Zeile verschoben" % b["reparaturen"])
    return "\n".join(zeilen)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python3 -m fitsync.migration",
                                 description="Migration v0.3 -> v1. Ohne --ziel wird nur ein Bericht erzeugt (nichts geschrieben).")
    ap.add_argument("alt_db", help="Pfad zur alten fitness.db (am besten eine Kopie)")
    ap.add_argument("--trocken", action="store_true", help="nur Bericht (Standard, wenn --ziel fehlt)")
    ap.add_argument("--ziel", help="v1-Datenbank, in die geschrieben wird (wird angelegt)")
    ap.add_argument("--optionen", help="alte options.json (adf_startdatum, adf_startet_mit)")
    ap.add_argument("--bericht", help="Bericht (JSON) in diese Datei schreiben")
    ap.add_argument("--erneut", action="store_true", help="auch wenn der Marker gesetzt ist (ändert nichts, idempotent)")
    n = ap.parse_args(argv)
    opt = lese_optionen(n.optionen) if n.optionen else {}
    try:
        if n.trocken or not n.ziel:
            _abb, b = plane(n.alt_db, optionen=opt)
            b["status"] = "trocken"
        else:
            from .sicherung import Sicherungen
            from .speicher import Zeilenspeicher
            sp = Zeilenspeicher(n.ziel, finde_tabellen())
            b = migriere(n.alt_db, sp, Sicherungen(os.path.join(os.path.dirname(os.path.abspath(n.ziel)), "backups"), sp),
                         opt, erneut=n.erneut)
    except MigrationFehler as e:
        print("ABBRUCH, nichts wurde verändert: %s" % e, file=sys.stderr)
        return 1
    print(kurzbericht(b))
    if n.bericht:
        schreibe_protokoll(n.bericht, b)
    print("Modus:", b["status"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
