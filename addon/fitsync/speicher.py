"""Zeilenspeicher (SQLite) des Add-ons: generische Zeilen mit Feld-HLCs, server_seq, Geräte, Geräteschlüssel (datenmodell.md §1).

Der Server kennt keine Fachlogik: Er validiert Form und Feldwerte (schema.py), mischt feldweise per LWW und liefert
Änderungen seitenweise ab einem Cursor. Alle Operationen laufen unter einem Lock in einer Transaktion.
"""
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import urllib.parse

from .hlc import MAX_ZUKUNFT_MS, ServerUhr, hlc_ms, ist_hlc
from .jsonutil import kanonisch_ge
from .schema import TABELLEN_RE

MAX_ID_LAENGE = 120
GERAET_ID_RE = re.compile(r"[A-Za-z0-9_.:\-]{1,80}", re.ASCII)
SCHLUESSEL_RE = re.compile(r"fk1_([0-9a-f]{8})_([A-Za-z0-9_\-]{43})", re.ASCII)
MAX_ZEILEN_VERSION = 10_000
GERAET_AKTUALISIERUNG_MS = 5 * 60 * 1000
PLATTFORMEN = ("android", "web")
# Wiederherstellungs-Marke neben der DB (`<db>.marke`, in config.yaml per `backup_exclude: ["*.marke"]` aus HA-Backups
# ausgenommen). Fehlt sie, passt die Epoche nicht oder ist ihr seq größer als der der DB, wurde die DB ersetzt (Backup-
# Wiederherstellung, Kopie) → neue Epoche, alle Clients bekommen `reset` und senden ihre Zeilen erneut.
MARKE_ENDUNG = ".marke"
# Bewusster Rücksprung (Wiederherstellen im Panel): Meta `rueckspruch` = {"epoch", "am_ms", "sicherung_s"}. Solange `epoch` der
# aktuellen Epoche entspricht, nimmt der Server von einem Gerät erst dann wieder Änderungen an, wenn es seinen alten Stand
# verworfen hat (Anfrage mit epoch=null und cursor=0 → Eintrag in `rueckspruch_ok`). Vorher: alle Änderungen abgelehnt
# (Code `rueckspruch`), Antwort mit `verwerfen: true`. Ältere Clients kennen `verwerfen` nicht; sie behalten ihre Daten lokal und
# sehen die Ablehnungen als „Nicht synchronisiert“ (kein stiller Verlust, kein Zurückholen auf den Server).
# Unterschied zur ersetzten DB (HA-Backup, fehlende Marke): dort neue Epoche OHNE Rücksprung → Geräte füllen den Server auf.
CODE_RUECKSPRUCH = "rueckspruch"
TEXT_RUECKSPRUCH = "Daten wurden auf eine Sicherung zurückgesetzt; dieses Gerät muss seinen alten Stand verwerfen (App aktualisieren)"


def jetzt_ms():
    return int(time.time() * 1000)


class Abgelehnt(Exception):
    """Ganze Anfrage ungültig (HTTP-Status + Code)."""

    def __init__(self, status, code, text, extra=None):
        super().__init__(text)
        self.status, self.code, self.text, self.extra = status, code, text, extra or {}


def _grund(code, text):
    return {"code": code, "grund": text}


def pruefe_form(c, tabellen, jetzt):
    """Strukturprüfung einer Änderung (entspricht pruefeChangeForm + Tabellen-/ID-/HLC-Regeln).

    Liefert (felder_ok, abgelehnte_felder, gesamtfehler): `gesamtfehler` = (code, text) lehnt die ganze Änderung ab;
    sonst sind `felder_ok` (feld → (wert, hlc)) anzuwenden und `abgelehnte_felder` [(feld, code, text)] zu melden.
    """
    if not isinstance(c, dict):
        return None, None, ("form", "keine Änderung")
    tbl, id_, f, v = c.get("tbl"), c.get("id"), c.get("f"), c.get("v")
    if not isinstance(tbl, str) or not TABELLEN_RE.fullmatch(tbl):
        return None, None, ("form", "tbl ungültig")
    if not isinstance(id_, str) or not 0 < len(id_) <= MAX_ID_LAENGE:
        return None, None, ("form", "id ungültig")
    if not isinstance(f, dict):
        return None, None, ("form", "f fehlt")
    if v is not None and (isinstance(v, bool) or not isinstance(v, int) or not 1 <= v <= MAX_ZEILEN_VERSION):
        return None, None, ("form", "v ungültig")
    if not tabellen.kennt(tbl):
        return None, None, ("tabelle_unbekannt", "Tabelle unbekannt")
    if tabellen.nur_server(tbl):
        return None, None, ("nur_server", "Tabelle wird vom Server gepflegt")
    if not tabellen.id_ok(tbl, id_):
        return None, None, ("id_regel", "ID passt nicht zur ID-Regel der Tabelle")
    if not f and v is None:
        return None, None, ("form", "Änderung ohne Felder")
    ok, bad = {}, []
    for feld, e in f.items():
        if not isinstance(e, list) or len(e) != 2:
            return None, None, ("form", "Feld %s: [wert, hlc] erwartet" % feld[:20])
        wert, hlc = e
        if not ist_hlc(hlc):
            bad.append((feld, "hlc_ungueltig", "HLC ungültig"))
            continue
        if hlc_ms(hlc) > jetzt + MAX_ZUKUNFT_MS:
            bad.append((feld, "hlc_zukunft", "HLC liegt mehr als 24 h in der Zukunft"))
            continue
        fehler = tabellen.pruefe_feld(tbl, id_, feld, wert)
        if fehler:
            bad.append((feld,) + fehler)
            continue
        ok[feld] = (wert, hlc)
    return ok, bad, None


def merge_feld(row, feld, wert, hlc):
    """Feld-LWW (identisch zu mergeFeld in merge.ts). True, wenn der neue Wert übernommen wurde."""
    alt = row["hlc"].get(feld)
    if alt is not None:
        if hlc < alt:
            return False
        if hlc == alt and kanonisch_ge(row["data"].get(feld), wert):
            return False
    row["data"][feld] = wert
    row["hlc"][feld] = hlc
    return True


def merge_change(row, felder, v):
    n = 0
    for feld, (wert, hlc) in felder.items():
        if merge_feld(row, feld, wert, hlc):
            n += 1
    if v is not None and v > row["v"]:
        row["v"] = v
        n += 1
    return n


def zeile_zu_change(row):
    return {"tbl": row["tbl"], "id": row["id"], "f": {k: [row["data"].get(k), row["hlc"][k]] for k in row["hlc"]}, "v": row["v"]}


class Zeilenspeicher:
    def __init__(self, pfad, tabellen, jetzt=jetzt_ms):
        self.tabellen = tabellen
        self.jetzt = jetzt
        self._lock = threading.RLock()
        self._db = sqlite3.connect(pfad, check_same_thread=False, isolation_level=None)
        self._db.execute("PRAGMA journal_mode=WAL")
        self._db.execute("PRAGMA foreign_keys=ON")
        self._uhr = ServerUhr()
        self._marke = None if pfad == ":memory:" or str(pfad).startswith("file:") else str(pfad) + MARKE_ENDUNG
        self._marke_seq = None
        self._init()

    # ---- Einrichtung ---------------------------------------------------------------------------------------
    def _init(self):
        with self._lock:
            self._db.executescript(
                """
                CREATE TABLE IF NOT EXISTS rows (
                  tbl TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, hlc TEXT NOT NULL,
                  v INTEGER NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (tbl, id));
                CREATE INDEX IF NOT EXISTS rows_seq ON rows(seq);
                CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS geraeteschluessel (
                  id TEXT PRIMARY KEY, name TEXT NOT NULL, hash TEXT NOT NULL, geraet_id TEXT,
                  erstellt INTEGER NOT NULL, zuletzt INTEGER, widerrufen INTEGER);
                CREATE TABLE IF NOT EXISTS rueckspruch_ok (geraet_id TEXT PRIMARY KEY, epoch TEXT NOT NULL);
                """
            )
            if self._meta("epoch") is None:
                self._setze_meta("epoch", secrets.token_hex(8))
                self._setze_meta("seq", "0")
            r = self._db.execute("SELECT MAX(seq) FROM rows").fetchone()[0]
            if r and r > self.seq:
                self._setze_meta("seq", str(r))
            self._pruefe_wiederherstellung()

    def _pruefe_wiederherstellung(self):
        """Erkennt eine ersetzte DB (Backup-Wiederherstellung). Die Epoche steckt in der DB und wird mit ihr wiederhergestellt;
        ohne neue Epoche würden Clients mit Cursor ≤ neuem seq Zeilen überspringen und bereits bestätigte, durch die
        Wiederherstellung verlorene Änderungen nie erneut senden (Datenverlust)."""
        if not self._marke:
            return
        m = None
        try:
            with open(self._marke, encoding="utf-8") as f:
                m = json.load(f)
        except (OSError, ValueError):
            m = None
        gueltig = isinstance(m, dict) and m.get("epoch") == self.epoch and isinstance(m.get("seq"), int) and m["seq"] <= self.seq
        if not gueltig:
            self._setze_meta("epoch", secrets.token_hex(8))
        self._marke_aktualisieren(erzwingen=True)

    def _marke_aktualisieren(self, erzwingen=False):
        """Nach jedem Commit, der seq erhöht hat: Marke atomar schreiben (Fehler nur zählen, nie Nutzdaten loggen)."""
        if not self._marke:
            return
        seq = self.seq
        if not erzwingen and seq == self._marke_seq:
            return
        tmp = self._marke + ".tmp"
        try:
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump({"epoch": self.epoch, "seq": seq}, f)
            os.replace(tmp, self._marke)
            self._marke_seq = seq
        except OSError:
            pass  # ohne Marke: nächster Start wählt vorsichtshalber eine neue Epoche (nur Mehraufwand, kein Verlust)

    def _meta(self, k):
        r = self._db.execute("SELECT v FROM meta WHERE k=?", (k,)).fetchone()
        return r[0] if r else None

    def _setze_meta(self, k, v):
        self._db.execute("INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (k, v))

    def meta_lesen(self, k):
        with self._lock:
            return self._meta(k)

    def meta_setzen(self, k, v):
        with self._lock:
            self._setze_meta(k, str(v))

    # ---- Sicherung / Wiederherstellung (WP12) --------------------------------------------------------------------
    def sichere_nach(self, ziel):
        """Konsistente Momentaufnahme über die SQLite-Backup-API (unter Sperre, WAL-sicher) in die neue Datei `ziel`."""
        tmp = ziel + ".tmp"
        with self._lock:
            kopie = sqlite3.connect(tmp)
            try:
                self._db.backup(kopie)
            finally:
                kopie.close()
        os.replace(tmp, ziel)
        return ziel

    def stelle_wieder_her(self, quelle, rueckspruch=True, sicherung_s=None):
        """Ersetzt den gesamten Inhalt durch die Sicherung `quelle` und wählt IMMER eine neue Epoche (abnahme_WP7 F1).
        `rueckspruch=True` (Wiederherstellen im Panel): echter Rücksprung – Geräte müssen ihren Stand verwerfen und laden die
        Sicherung (siehe CODE_RUECKSPRUCH). `rueckspruch=False`: Clients bekommen nur `reset` und senden ihre Zeilen erneut
        (Neueres kommt zurück). Die Sicherung wird vorher geprüft; bei Fehler bleibt alles unverändert (Backup-API arbeitet
        transaktional im Ziel)."""
        q = sqlite3.connect("file:%s?mode=ro" % urllib.parse.quote(quelle), uri=True)
        try:
            if q.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise Abgelehnt(400, "sicherung_defekt", "Sicherung ist beschädigt")
            tabellen = {r[0] for r in q.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if not {"rows", "meta"} <= tabellen:
                raise Abgelehnt(400, "sicherung_form", "Datei ist keine Sicherung dieses Add-ons")
            with self._lock:
                # Geräteschlüssel sind Zugangsdaten, keine Nutzdaten: der aktuelle Stand (inkl. Widerrufe) bleibt erhalten,
                # sonst würde eine ältere Sicherung widerrufene Schlüssel wieder gültig machen
                schluessel = self._db.execute(
                    "SELECT id,name,hash,geraet_id,erstellt,zuletzt,widerrufen FROM geraeteschluessel").fetchall()
                q.backup(self._db)
                self._db.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS rows (
                      tbl TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, hlc TEXT NOT NULL,
                      v INTEGER NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (tbl, id));
                    CREATE INDEX IF NOT EXISTS rows_seq ON rows(seq);
                    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
                    CREATE TABLE IF NOT EXISTS geraeteschluessel (
                      id TEXT PRIMARY KEY, name TEXT NOT NULL, hash TEXT NOT NULL, geraet_id TEXT,
                      erstellt INTEGER NOT NULL, zuletzt INTEGER, widerrufen INTEGER);
                    CREATE TABLE IF NOT EXISTS rueckspruch_ok (geraet_id TEXT PRIMARY KEY, epoch TEXT NOT NULL);
                    """
                )
                self._db.execute("BEGIN IMMEDIATE")
                try:
                    self._db.execute("DELETE FROM geraeteschluessel")
                    self._db.executemany("INSERT INTO geraeteschluessel(id,name,hash,geraet_id,erstellt,zuletzt,widerrufen) "
                                         "VALUES(?,?,?,?,?,?,?)", schluessel)
                    self._db.execute("COMMIT")
                except Exception:
                    self._db.execute("ROLLBACK")
                    raise
                hoechste = self._db.execute("SELECT MAX(seq) FROM rows").fetchone()[0] or 0
                self._setze_meta("seq", str(max(hoechste, int(self._meta("seq") or 0))))
                self._setze_meta("epoch", secrets.token_hex(8))
                if rueckspruch:
                    self._beginne_rueckspruch(sicherung_s)
                else:
                    self._db.execute("DELETE FROM meta WHERE k='rueckspruch'")
                self._marke_aktualisieren(erzwingen=True)
        finally:
            q.close()

    def _beginne_rueckspruch(self, sicherung_s=None):
        """Markiert die aktuelle Epoche als Rücksprung-Epoche: kein Gerät gilt als „verworfen“ (unter Sperre aufrufen)."""
        self._db.execute("DELETE FROM rueckspruch_ok")
        self._setze_meta("rueckspruch", json.dumps({"epoch": self.epoch, "am_ms": self.jetzt(),
                                                    "sicherung_s": sicherung_s if isinstance(sicherung_s, int) else None}))

    def rueckspruch(self):
        """Aktiver Rücksprung ({epoch, am_ms, sicherung_s}) oder None (keiner oder durch neue Epoche abgelöst)."""
        with self._lock:
            return self._rueckspruch_aktiv()

    def _rueckspruch_aktiv(self):
        try:
            r = json.loads(self._meta("rueckspruch") or "null")
        except ValueError:
            return None
        return r if isinstance(r, dict) and r.get("epoch") == self.epoch else None

    @property
    def epoch(self):
        return self._meta("epoch")

    @property
    def seq(self):
        return int(self._meta("seq"))

    def schliessen(self):
        with self._lock:
            self._db.close()

    def __del__(self):
        try:
            self._db.close()
        except Exception:  # noqa: BLE001 – Aufräumen darf nie werfen
            pass

    # ---- Zeilen ----------------------------------------------------------------------------------------------
    def _hole(self, tbl, id_):
        r = self._db.execute("SELECT data,hlc,v,seq FROM rows WHERE tbl=? AND id=?", (tbl, id_)).fetchone()
        if not r:
            return None
        return {"tbl": tbl, "id": id_, "data": json.loads(r[0]), "hlc": json.loads(r[1]), "v": r[2], "seq": r[3]}

    def _schreibe(self, row, seq):
        self._db.execute(
            "INSERT INTO rows(tbl,id,data,hlc,v,seq) VALUES(?,?,?,?,?,?) ON CONFLICT(tbl,id) DO UPDATE SET "
            "data=excluded.data,hlc=excluded.hlc,v=excluded.v,seq=excluded.seq",
            (row["tbl"], row["id"], json.dumps(row["data"], ensure_ascii=False), json.dumps(row["hlc"]), row["v"], seq),
        )
        row["seq"] = seq

    def _naechste_seq(self):
        s = self.seq + 1
        self._setze_meta("seq", str(s))
        return s

    def _wende_an(self, tbl, id_, felder, v, standard_v):
        """Mischt eine geprüfte Änderung. True, wenn sich die Zeile geändert hat."""
        row = self._hole(tbl, id_) or {"tbl": tbl, "id": id_, "data": {}, "hlc": {}, "v": v or standard_v, "seq": 0}
        if merge_change(row, felder, v) == 0:
            return False
        self._schreibe(row, self._naechste_seq())
        return True

    def zaehle_zeilen(self):
        with self._lock:
            return self._db.execute("SELECT COUNT(*) FROM rows").fetchone()[0]

    def alle_zeilen(self):
        with self._lock:
            return [self._hole(t, i) for t, i in self._db.execute("SELECT tbl,id FROM rows ORDER BY tbl,id").fetchall()]

    def daten_von(self, tbl):
        """Nur die Datenfelder aller Zeilen einer Tabelle (Soft-gelöschte inklusive, `geloescht` steht in den Daten)."""
        with self._lock:
            return [json.loads(r[0]) for r in self._db.execute("SELECT data FROM rows WHERE tbl=?", (tbl,)).fetchall()]

    # ---- Geräte ------------------------------------------------------------------------------------------------
    def geraet_bekannt(self, geraet_id):
        with self._lock:
            row = self._hole("geraete", geraet_id)
            # Entfernte Geräte gelten als unbekannt: nutzt es doch noch jemand, registriert es sich neu (409 → POST /devices)
            return row is not None and row["data"].get("geloescht") is not True

    def liste_geraete(self):
        """Registrierte, nicht entfernte Geräte; zuletzt aktive zuerst."""
        aus = []
        with self._lock:
            for (gid, data) in self._db.execute("SELECT id,data FROM rows WHERE tbl='geraete'").fetchall():
                d = json.loads(data)
                if d.get("geloescht") is True:
                    continue
                aus.append({"id": gid, "name": d.get("name"), "plattform": d.get("plattform"),
                            "app_version": d.get("app_version"), "zuletzt_sync_am": d.get("zuletzt_sync_am")})
        return sorted(aus, key=lambda g: g["zuletzt_sync_am"] or 0, reverse=True)

    def entferne_geraet(self, geraet_id):
        """Löschmarke in `geraete` (wird synchronisiert) und Widerruf der an das Gerät gebundenen Schlüssel.
        Trainingsdaten bleiben unberührt. False, wenn unbekannt oder schon entfernt."""
        with self._lock:
            alt = self._hole("geraete", geraet_id)
            if alt is None or alt["data"].get("geloescht") is True:
                return False
            jetzt = self.jetzt()
            self._db.execute("BEGIN IMMEDIATE")
            try:
                self._wende_an("geraete", geraet_id, {"geloescht": (True, self._uhr.tick(jetzt))}, None, 1)
                self._db.execute("UPDATE geraeteschluessel SET widerrufen=? WHERE geraet_id=? AND widerrufen IS NULL",
                                 (jetzt, geraet_id))
                self._db.execute("COMMIT")
                self._marke_aktualisieren()
            except BaseException:
                self._db.execute("ROLLBACK")
                raise
            return True

    def registriere_geraet(self, geraet_id, name, plattform, app_version, user_schema, ha_user_id=None):
        """Legt die servergepflegte Zeile in `geraete` an/aktualisiert sie (nur bei Änderung oder alt genug)."""
        with self._lock:
            jetzt = self.jetzt()
            alt = self._hole("geraete", geraet_id)
            neu = {"name": name, "plattform": plattform, "app_version": app_version, "user_schema": user_schema}
            if ha_user_id:
                neu["ha_user_id"] = ha_user_id
            if alt is not None:
                if alt["data"].get("geloescht") is True:
                    neu["geloescht"] = False  # wieder da
                gleich = all(alt["data"].get(k) == v for k, v in neu.items())
                if gleich and jetzt - alt["data"].get("zuletzt_sync_am", 0) < GERAET_AKTUALISIERUNG_MS:
                    return
            neu["zuletzt_sync_am"] = jetzt
            felder = {k: (v, self._uhr.tick(jetzt)) for k, v in neu.items()}
            self._db.execute("BEGIN IMMEDIATE")
            try:
                self._wende_an("geraete", geraet_id, felder, None, 1)
                self._db.execute("COMMIT")
                self._marke_aktualisieren()
            except BaseException:
                self._db.execute("ROLLBACK")
                raise

    def aktualisiere_geraet_sync(self, geraet_id):
        with self._lock:
            alt = self._hole("geraete", geraet_id)
            if alt is None:
                return
            jetzt = self.jetzt()
            if jetzt - alt["data"].get("zuletzt_sync_am", 0) < GERAET_AKTUALISIERUNG_MS:
                return
            self._db.execute("BEGIN IMMEDIATE")
            try:
                self._wende_an("geraete", geraet_id, {"zuletzt_sync_am": (jetzt, self._uhr.tick(jetzt))}, None, 1)
                self._db.execute("COMMIT")
                self._marke_aktualisieren()
            except BaseException:
                self._db.execute("ROLLBACK")
                raise

    # ---- Sync ----------------------------------------------------------------------------------------------------
    def synchronisiere(self, user_schema, cursor, limit, changes, epoch=None, geraet_id=None):
        """Push + Pull in einer Transaktion (sync.md §2). Gibt das Antwortobjekt (ohne server_time_ms) zurück."""
        with self._lock:
            jetzt = self.jetzt()
            rejected = []
            angewendet = 0
            self._db.execute("BEGIN IMMEDIATE")
            try:
                rs = self._rueckspruch_aktiv()
                verwerfen = False
                if rs is not None:
                    ok = geraet_id is not None and self._db.execute(
                        "SELECT 1 FROM rueckspruch_ok WHERE geraet_id=? AND epoch=?", (geraet_id, rs["epoch"])).fetchone() is not None
                    if not ok and geraet_id is not None and epoch is None and cursor == 0:
                        # Neues Gerät oder Gerät, das seinen alten Stand schon verworfen hat: ab jetzt normal
                        self._db.execute("INSERT OR REPLACE INTO rueckspruch_ok(geraet_id, epoch) VALUES(?,?)", (geraet_id, rs["epoch"]))
                        ok = True
                    verwerfen = not ok
                for i, c in enumerate(changes):
                    ok, bad, gesamt = pruefe_form(c, self.tabellen, jetzt)
                    kopf = {"i": i}
                    if isinstance(c, dict):
                        t, d = c.get("tbl"), c.get("id")
                        kopf["tbl"] = t if isinstance(t, str) and len(t) <= 64 else None
                        kopf["id"] = d if isinstance(d, str) and len(d) <= MAX_ID_LAENGE else None
                    else:
                        kopf["tbl"] = kopf["id"] = None
                    if verwerfen:
                        # Stand von vor dem Rücksprung: nie anwenden (sonst käme Gelöschtes/Geändertes zurück)
                        rejected.append({**kopf, "feld": None, "code": CODE_RUECKSPRUCH, "grund": TEXT_RUECKSPRUCH})
                        continue
                    if gesamt:
                        rejected.append({**kopf, "feld": None, "code": gesamt[0], "grund": gesamt[1]})
                        continue
                    for feld, code, text in bad:
                        rejected.append({**kopf, "feld": feld[:64], "code": code, "grund": text})
                    if self._wende_an(c["tbl"], c["id"], ok, c.get("v"), user_schema):
                        angewendet += 1
                reset = False
                # Cursor ohne Epoche ist nicht prüfbar (z. B. Hintergrund-Worker ohne sync_state) → sicherheitshalber ab 0
                if (epoch is None and cursor > 0) or (epoch is not None and epoch != self.epoch) or cursor > self.seq:
                    reset, cursor = True, 0
                if verwerfen and reset:
                    zeilen = []  # Gerät verwirft ohnehin; ältere Clients holen nach dem Reset normal ab 0
                else:
                    zeilen = self._db.execute(
                        "SELECT tbl,id,data,hlc,v,seq FROM rows WHERE seq > ? ORDER BY seq LIMIT ?", (cursor, limit + 1)
                    ).fetchall()
                self._db.execute("COMMIT")
                self._marke_aktualisieren()
            except BaseException:
                self._db.execute("ROLLBACK")
                raise
            has_more = len(zeilen) > limit
            zeilen = zeilen[:limit]
            ausgabe = []
            for tbl, id_, data, hlc, v, seq in zeilen:
                d, h = json.loads(data), json.loads(hlc)
                ausgabe.append({"tbl": tbl, "id": id_, "f": {k: [d.get(k), h[k]] for k in h}, "v": v, "seq": seq})
            neuer_cursor = zeilen[-1][5] if has_more else (0 if verwerfen and reset else self.seq)
            antwort = {"applied": angewendet, "rejected": rejected, "cursor": neuer_cursor, "has_more": has_more,
                       "changes": ausgabe, "epoch": self.epoch}
            if reset:
                antwort["reset"] = True
            if verwerfen:
                antwort["verwerfen"] = True
                antwort["rueckspruch"] = {"am_ms": rs.get("am_ms"), "sicherung_s": rs.get("sicherung_s")}
            return antwort

    # ---- Export / Import -----------------------------------------------------------------------------------------
    def exportiere(self):
        with self._lock:
            return {"format": 1, "user_schema": self.tabellen.user_schema, "exportiert_ms": self.jetzt(),
                    "rows": [{"tbl": r["tbl"], "id": r["id"], "data": r["data"], "hlc": r["hlc"], "v": r["v"]} for r in self.alle_zeilen()]}

    def importiere(self, daten):
        """Import = Merge (nie Überschreiben). Jede Zeile wird wie eine Änderung geprüft. Gibt (angewendet, abgelehnt) zurück."""
        if not isinstance(daten, dict) or daten.get("format") != 1 or not isinstance(daten.get("rows"), list):
            raise Abgelehnt(400, "form", "Sicherung hat kein gültiges Format")
        changes = []
        for r in daten["rows"]:
            if not isinstance(r, dict) or not isinstance(r.get("data"), dict) or not isinstance(r.get("hlc"), dict):
                changes.append(None)
                continue
            f = {k: [r["data"].get(k), h] for k, h in r["hlc"].items()}
            changes.append({"tbl": r.get("tbl"), "id": r.get("id"), "f": f, "v": r.get("v")})
        with self._lock:
            jetzt = self.jetzt()
            angewendet, abgelehnt = 0, []
            self._db.execute("BEGIN IMMEDIATE")
            try:
                for i, c in enumerate(changes):
                    ok, bad, gesamt = pruefe_form(c, self.tabellen, jetzt)
                    if gesamt:
                        abgelehnt.append({"i": i, "code": gesamt[0]})
                        continue
                    abgelehnt.extend({"i": i, "feld": b[0][:64], "code": b[1]} for b in bad)
                    if self._wende_an(c["tbl"], c["id"], ok, c.get("v"), self.tabellen.user_schema):
                        angewendet += 1
                self._db.execute("COMMIT")
                self._marke_aktualisieren()
            except BaseException:
                self._db.execute("ROLLBACK")
                raise
            return angewendet, abgelehnt

    # ---- Geräteschlüssel (Variante B) --------------------------------------------------------------------------
    @staticmethod
    def _hash(geheimnis):
        return hashlib.sha256(geheimnis.encode("ascii")).hexdigest()

    def neuer_geraeteschluessel(self, name):
        """Erzeugt einen Schlüssel; der Klartext wird nur hier zurückgegeben, gespeichert wird nur der SHA-256."""
        kid = secrets.token_hex(4)
        geheimnis = secrets.token_urlsafe(32)
        with self._lock:
            self._db.execute("INSERT INTO geraeteschluessel(id,name,hash,erstellt) VALUES(?,?,?,?)",
                             (kid, name, self._hash(geheimnis), self.jetzt()))
        return {"id": kid, "name": name, "key": "fk1_%s_%s" % (kid, geheimnis)}

    def liste_geraeteschluessel(self):
        with self._lock:
            return [{"id": i, "name": n, "geraet_id": g, "erstellt": e, "zuletzt": z, "widerrufen": w is not None}
                    for i, n, g, e, z, w in self._db.execute(
                        "SELECT id,name,geraet_id,erstellt,zuletzt,widerrufen FROM geraeteschluessel ORDER BY erstellt")]

    def widerrufe_geraeteschluessel(self, kid):
        with self._lock:
            n = self._db.execute("UPDATE geraeteschluessel SET widerrufen=? WHERE id=? AND widerrufen IS NULL",
                                 (self.jetzt(), kid)).rowcount
            return n > 0

    def pruefe_geraeteschluessel(self, schluessel):
        """Konstantzeit-Vergleich. Gibt {id,name,geraet_id} oder None zurück."""
        m = SCHLUESSEL_RE.fullmatch(schluessel or "")
        with self._lock:
            r = None
            if m:
                r = self._db.execute("SELECT id,name,hash,geraet_id,widerrufen FROM geraeteschluessel WHERE id=?", (m.group(1),)).fetchone()
            soll = r[2] if r else "0" * 64
            ist = self._hash(m.group(2)) if m else "f" * 64
            passt = hmac.compare_digest(soll, ist)
            if not (m and r and passt) or r[4] is not None:
                return None
            self._db.execute("UPDATE geraeteschluessel SET zuletzt=? WHERE id=?", (self.jetzt(), r[0]))
            return {"id": r[0], "name": r[1], "geraet_id": r[3]}

    def binde_schluessel_an_geraet(self, kid, geraet_id):
        """Bindet den Schlüssel beim ersten Gebrauch an eine Geräte-ID. Gibt False zurück, wenn er schon an eine andere gebunden ist."""
        with self._lock:
            r = self._db.execute("SELECT geraet_id FROM geraeteschluessel WHERE id=?", (kid,)).fetchone()
            if not r:
                return False
            if r[0] is None:
                self._db.execute("UPDATE geraeteschluessel SET geraet_id=? WHERE id=? AND geraet_id IS NULL", (geraet_id, kid))
                return True
            return r[0] == geraet_id
