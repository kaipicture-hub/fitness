"""Add-on-API v1 (sync.md §2): Routing, Zugriff, Validierung der Anfragen. Transportunabhängig (Ingress oder Geräteport)."""
import json
import os
import re
import urllib.parse

from .jsonutil import JsonFehler, lade_json
from .speicher import GERAET_ID_RE, PLATTFORMEN, Abgelehnt
from .zugriff import USER_HEADER, Fensterzaehler, Konfig, Prinzipal, bearer, pruefe_ingress

API = 1
MAX_BODY = 5 * 1024 * 1024
MAX_IMPORT_BODY = 50 * 1024 * 1024
MAX_AENDERUNGEN = 5000
STANDARD_LIMIT = 2000
MAX_TIEFE = 8
_SHA_RE = re.compile(r"[0-9a-f]{64}", re.ASCII)


class Antwort:
    def __init__(self, status, daten=None, roh=None, typ=None, header=None):
        self.status, self.daten, self.roh, self.typ, self.header = status, daten, roh, typ, header or {}


def fehler(status, code, text, **extra):
    h = {"WWW-Authenticate": "Bearer"} if status == 401 else {}
    if "retry_after" in extra:
        h["Retry-After"] = str(extra.pop("retry_after"))
    return Antwort(status, {"error": text, "code": code, **extra}, header=h)


def _int(v, minimum, maximum):
    return isinstance(v, int) and not isinstance(v, bool) and minimum <= v <= maximum


class Api:
    """`modus`: "ingress" (Header vom Supervisor-Gateway) oder "geraet" (Bearer-Schlüssel, Variante B)."""

    def __init__(self, speicher, konfig=None, version="0.0.0-dev", content_dir=None, uhr=None, sicherungen=None):
        import time
        self.speicher = speicher
        self.sicherungen = sicherungen  # fitsync.sicherung.Sicherungen oder None
        self.konfig = konfig or Konfig()
        self.version = version
        self.content_dir = content_dir
        self.zaehler_geraet = Fensterzaehler(self.konfig.rate_pro_minute, uhr=uhr or time.monotonic)
        self.zaehler_prinzipal = Fensterzaehler(self.konfig.rate_pro_minute * 10, uhr=uhr or time.monotonic)
        self.auth_fehler = Fensterzaehler(self.konfig.auth_fehler_pro_minute, uhr=uhr or time.monotonic)

    # ---- Zugriff ---------------------------------------------------------------------------------------------------
    def _prinzipal(self, modus, headers, client_ip):
        """(prinzipal|None, Antwort|None)"""
        if modus == "geraet":
            if self.auth_fehler.gesperrt("ip:" + client_ip):
                return None, fehler(429, "zu_viele_fehlversuche", "Zu viele fehlgeschlagene Anmeldungen", retry_after=60)
            k = bearer(headers)
            info = self.speicher.pruefe_geraeteschluessel(k) if k else None
            if info is None:
                self.auth_fehler.zaehle_nur("ip:" + client_ip)
                return None, fehler(401, "schluessel_ungueltig", "Geräteschlüssel fehlt oder ist ungültig")
            return Prinzipal("geraet", schluessel=info), None
        if not (client_ip in self.konfig.ingress_ips or self.konfig.vertraue_headern):
            return None, fehler(403, "kein_ingress", "nur über Home-Assistant-Ingress erreichbar")
        p, status, code, text = pruefe_ingress(headers, self.konfig)
        if p is None:
            return None, fehler(status, code, text)
        return p, None

    def _limit(self, p, geraet_id=None):
        """Je Prinzipal grob (vor dem Lesen des Bodys), je Gerät genau (60/min, sobald die Geräte-ID bekannt ist)."""
        if geraet_id is None:
            ok, ra = self.zaehler_prinzipal.erlaube(p.id_fuer_limit)
        else:
            ok, ra = self.zaehler_geraet.erlaube(p.id_fuer_limit + "|" + geraet_id)
        return None if ok else fehler(429, "rate_limit", "Zu viele Anfragen", retry_after=ra)

    # ---- Einstieg ----------------------------------------------------------------------------------------------------
    def behandle(self, methode, pfad, query, headers, client_ip, lese_body, modus="ingress"):
        """`lese_body(limit)` liefert Bytes oder wirft Abgelehnt (413/411/400). Gibt Antwort zurück."""
        try:
            return self._route(methode, pfad, query, headers, client_ip, lese_body, modus)
        except Abgelehnt as e:
            return fehler(e.status, e.code, e.text, **e.extra)
        except Exception as e:  # noqa: BLE001 – nie Traceback/Nutzdaten ins Add-on-Log, nur der Fehlertyp
            import sys
            import traceback
            sys.stderr.write("interner Fehler: %s\n" % type(e).__name__)
            if os.environ.get("FITNESS_DEBUG"):
                traceback.print_exc()
            return fehler(500, "intern", "Interner Fehler")

    def _route(self, methode, pfad, query, headers, client_ip, lese_body, modus):
        # CSRF-Zusatzschutz (Opus-Abnahme Panel-Sync): Die Oberfläche fragt immer same-origin. Fremde Seiten (auch
        # Nachbar-Subdomains, die SameSite-Cookies mitsenden) lehnt der Browser-Header ab; ohne Header (App, curl) wie bisher.
        if modus == "ingress" and (headers.get("Sec-Fetch-Site") or "").strip().lower() in ("cross-site", "same-site"):
            return fehler(403, "fremde_seite", "Anfrage von fremder Seite abgelehnt")
        if pfad == "/api/v1/info" and methode == "GET":
            return self._info(modus, headers, client_ip)
        if pfad == "/api/v1/whoami" and methode == "GET":
            return self._whoami(modus, headers, client_ip)
        bekannt = {"/api/v1/devices": ("GET", "POST"), "/api/v1/sync": "POST", "/api/v1/content/manifest": "GET",
                   "/api/v1/content/file": "GET", "/api/v1/export": "GET", "/api/v1/import": "POST",
                   "/api/v1/device-keys": ("GET", "POST"), "/api/v1/backups": ("GET", "POST"),
                   "/api/v1/backups/restore": "POST"}
        ist_schluessel_pfad = pfad.startswith("/api/v1/device-keys/")
        ist_geraet_pfad = pfad.startswith("/api/v1/devices/")
        ist_einzel_pfad = ist_schluessel_pfad or ist_geraet_pfad
        if pfad not in bekannt and not ist_einzel_pfad:
            return fehler(404, "unbekannt", "unbekannter Endpunkt")
        erlaubt = ("DELETE",) if ist_einzel_pfad else (bekannt[pfad] if isinstance(bekannt[pfad], tuple) else (bekannt[pfad],))
        if methode not in erlaubt:
            return fehler(405, "methode", "Methode nicht erlaubt")
        p, f = self._prinzipal(modus, headers, client_ip)
        if f:
            return f
        # Geräte auflisten/entfernen nur Besitzer; registrieren (POST /devices) auch mit Geräteschlüssel
        nur_besitzer = ist_einzel_pfad or (pfad == "/api/v1/devices" and methode == "GET") or pfad in ("/api/v1/export", "/api/v1/import", "/api/v1/device-keys",
                                              "/api/v1/backups", "/api/v1/backups/restore")
        if nur_besitzer and (p.art != "ingress" or p.nur_lesen):
            return fehler(403, "nur_ingress", "Nur für den Besitzer über Home-Assistant")
        lim = self._limit(p)
        if lim:
            return lim
        if pfad == "/api/v1/sync":
            return self._sync(p, lese_body)
        if pfad == "/api/v1/devices":
            if methode == "GET":
                return Antwort(200, {"geraete": self.speicher.liste_geraete()})
            return self._geraet(p, lese_body)
        if ist_geraet_pfad:
            return self._geraet_entfernen(pfad)
        if pfad == "/api/v1/content/manifest":
            return self._manifest()
        if pfad == "/api/v1/content/file":
            return self._datei(query)
        if pfad == "/api/v1/export":
            return Antwort(200, self.speicher.exportiere(), header={"Content-Disposition": 'attachment; filename="fitness-backup.json"'})
        if pfad == "/api/v1/import":
            return self._import(p, lese_body)
        if pfad == "/api/v1/device-keys":
            return self._schluessel(methode, lese_body)
        if pfad in ("/api/v1/backups", "/api/v1/backups/restore"):
            return self._backups(pfad, methode, lese_body)
        return self._schluessel_loeschen(pfad)

    # ---- Endpunkte ---------------------------------------------------------------------------------------------------
    def _ingress_status(self, headers, client_ip):
        """(Antwort|None, besitzer_ok, warnung, prinzipal) für info/whoami im Ingress-Modus."""
        if not (client_ip in self.konfig.ingress_ips or self.konfig.vertraue_headern):
            return fehler(403, "kein_ingress", "nur über Home-Assistant-Ingress erreichbar"), None, None, None
        p, _, code, _ = pruefe_ingress(headers, self.konfig)
        if p is not None and not p.nur_lesen:
            return None, True, None, p
        if p is not None:
            return None, None, "kein HA-Nutzer-Header: nur lesend", p
        if code == "kein_nutzer":
            return None, None, "kein HA-Nutzer-Header erkannt", None
        return None, False, None, None

    def _info(self, modus, headers, client_ip):
        warnung = None
        if modus == "geraet":
            _, f = self._prinzipal(modus, headers, client_ip)
            if f:
                return f
            ok = True
        else:
            f, ok, warnung, _ = self._ingress_status(headers, client_ip)
            if f:
                return f
        t = self.speicher.tabellen
        return Antwort(200, {"api": API, "server_version": self.version, "user_schema": t.user_schema,
                             "min_client_schema": t.min_client_schema, "content_version": self._content_version(),
                             "server_time_ms": self.speicher.jetzt(), "besitzer_ok": ok, "epoch": self.speicher.epoch,
                             **({"warnung": warnung} if warnung else {}), **self._rueckspruch_info()})

    def _rueckspruch_info(self):
        rs = self.speicher.rueckspruch()
        return {"rueckspruch": {"am_ms": rs.get("am_ms"), "sicherung_s": rs.get("sicherung_s")}} if rs else {}

    def _whoami(self, modus, headers, client_ip):
        if modus == "geraet":
            p, f = self._prinzipal(modus, headers, client_ip)
            if f:
                return f
            return Antwort(200, {"modus": "geraet", "schluessel_id": p.schluessel["id"], "name": p.schluessel["name"]})
        f, ok, _, _ = self._ingress_status(headers, client_ip)
        if f:
            return f
        return Antwort(200, {"modus": "ingress", "header": {h: headers.get(h) for h in USER_HEADER},
                             "besitzer_ok": ok, "besitzer_konfiguriert": bool(self.konfig.besitzer)})

    def _lese_json(self, lese_body, limit=MAX_BODY):
        daten = lese_body(limit)
        try:
            return lade_json(daten, MAX_TIEFE)
        except JsonFehler as e:
            raise Abgelehnt(400, "json", str(e))

    def _sync(self, p, lese_body):
        body = self._lese_json(lese_body)
        if not isinstance(body, dict):
            return fehler(400, "form", "Objekt erwartet")
        geraet_id = body.get("device_id")
        if not isinstance(geraet_id, str) or not GERAET_ID_RE.fullmatch(geraet_id):
            return fehler(400, "form", "device_id ungültig")
        lim = self._limit(p, geraet_id)
        if lim:
            return lim
        us, cursor, limit, changes = body.get("user_schema"), body.get("cursor", 0), body.get("limit", STANDARD_LIMIT), body.get("changes", [])
        epoch = body.get("epoch")
        if not _int(us, 1, 10_000) or not _int(cursor, 0, 2**53) or not _int(limit, 1, MAX_AENDERUNGEN):
            return fehler(400, "form", "user_schema/cursor/limit ungültig")
        if not isinstance(changes, list) or len(changes) > MAX_AENDERUNGEN:
            return fehler(400, "form", "changes ungültig oder zu viele (max. %d)" % MAX_AENDERUNGEN)
        if epoch is not None and not (isinstance(epoch, str) and re.fullmatch(r"[0-9a-f]{1,32}", epoch)):
            return fehler(400, "form", "epoch ungültig")
        t = self.speicher.tabellen
        if us < t.min_client_schema:
            return fehler(426, "app_aktualisieren", "App aktualisieren", min_client_schema=t.min_client_schema, user_schema=t.user_schema)
        f = self._geraet_pruefen(p, geraet_id)
        if f:
            return f
        if not self.speicher.geraet_bekannt(geraet_id):
            return fehler(409, "geraet_unbekannt", "Gerät zuerst registrieren (POST /api/v1/devices)")
        if p.nur_lesen and changes:
            return fehler(403, "nur_lesen", "Nur lesender Zugriff (kein HA-Nutzer-Header)")
        self.speicher.aktualisiere_geraet_sync(geraet_id)
        antwort = self.speicher.synchronisiere(us, cursor, limit, changes, epoch, geraet_id)
        antwort["server_time_ms"] = self.speicher.jetzt()
        return Antwort(200, antwort)

    def _geraet_pruefen(self, p, geraet_id):
        if p.art == "geraet" and not self.speicher.binde_schluessel_an_geraet(p.schluessel["id"], geraet_id):
            return fehler(403, "schluessel_anderes_geraet", "Dieser Schlüssel gehört zu einem anderen Gerät")
        return None

    def _geraet(self, p, lese_body):
        b = self._lese_json(lese_body, 16 * 1024)
        if not isinstance(b, dict):
            return fehler(400, "form", "Objekt erwartet")
        gid, name, plat, ver, us = b.get("device_id"), b.get("name"), b.get("plattform"), b.get("app_version", ""), b.get("user_schema")
        if not isinstance(gid, str) or not GERAET_ID_RE.fullmatch(gid):
            return fehler(400, "form", "device_id ungültig")
        if not isinstance(name, str) or not 1 <= len(name) <= 80 or any(ord(c) < 32 for c in name):
            return fehler(400, "form", "name ungültig")
        if plat not in PLATTFORMEN:
            return fehler(400, "form", "plattform ungültig")
        if not isinstance(ver, str) or len(ver) > 40 or any(ord(c) < 32 for c in ver):
            return fehler(400, "form", "app_version ungültig")
        if not _int(us, 1, 10_000):
            return fehler(400, "form", "user_schema ungültig")
        f = self._geraet_pruefen(p, gid)
        if f:
            return f
        if us < self.speicher.tabellen.min_client_schema:
            return fehler(426, "app_aktualisieren", "App aktualisieren", min_client_schema=self.speicher.tabellen.min_client_schema)
        self.speicher.registriere_geraet(gid, name, plat, ver, us, p.user_id)
        return Antwort(200, {"ok": True, "server_time_ms": self.speicher.jetzt()})

    def _geraet_entfernen(self, pfad):
        gid = urllib.parse.unquote(pfad[len("/api/v1/devices/"):])
        if not GERAET_ID_RE.fullmatch(gid) or not self.speicher.entferne_geraet(gid):
            return fehler(404, "unbekannt", "Gerät nicht gefunden")
        return Antwort(200, {"ok": True})

    def _import(self, p, lese_body):
        daten = self._lese_json(lese_body, MAX_IMPORT_BODY)
        angewendet, abgelehnt = self.speicher.importiere(daten)
        return Antwort(200, {"applied": angewendet, "rejected": abgelehnt[:200], "rejected_count": len(abgelehnt)})

    def _backups(self, pfad, methode, lese_body):
        if self.sicherungen is None:
            return fehler(404, "nicht_aktiv", "Sicherungen sind nicht eingerichtet")
        if pfad.endswith("/restore"):
            b = self._lese_json(lese_body, 4096)
            name = b.get("name") if isinstance(b, dict) else None
            # modus: "rueckspruch" (Standard, Panel) = Geräte verwerfen ihren Stand; "auffuellen" = Geräte senden ihn erneut
            modus = b.get("modus", "rueckspruch") if isinstance(b, dict) else "rueckspruch"
            if modus not in ("rueckspruch", "auffuellen"):
                return fehler(400, "form", "modus ungültig")
            epoch = self.sicherungen.stelle_wieder_her(name, rueckspruch=modus == "rueckspruch")
            return Antwort(200, {"ok": True, "epoch": epoch, "modus": modus})
        if methode == "POST":
            return Antwort(201, {"name": self.sicherungen.erstelle("manuell")})
        return Antwort(200, {"sicherungen": self.sicherungen.liste()})

    def _schluessel(self, methode, lese_body):
        if methode == "GET":
            return Antwort(200, {"schluessel": self.speicher.liste_geraeteschluessel()})
        b = self._lese_json(lese_body, 4096)
        name = b.get("name") if isinstance(b, dict) else None
        if not isinstance(name, str) or not 1 <= len(name) <= 80 or any(ord(c) < 32 for c in name):
            return fehler(400, "form", "name ungültig")
        return Antwort(201, self.speicher.neuer_geraeteschluessel(name))

    def _schluessel_loeschen(self, pfad):
        kid = pfad.rsplit("/", 1)[1]
        if not re.fullmatch(r"[0-9a-f]{8}", kid) or not self.speicher.widerrufe_geraeteschluessel(kid):
            return fehler(404, "unbekannt", "Schlüssel nicht gefunden")
        return Antwort(200, {"ok": True})

    # ---- Inhalte -------------------------------------------------------------------------------------------------------
    def _manifest_laden(self):
        if not self.content_dir:
            return None
        try:
            with open(os.path.join(self.content_dir, "manifest.json"), encoding="utf-8") as f:
                m = json.load(f)
            return m if isinstance(m, dict) else None
        except (OSError, ValueError):
            return None

    def _content_version(self):
        m = self._manifest_laden()
        v = m.get("content_version") if m else None
        return v if isinstance(v, str) else None

    def _manifest(self):
        m = self._manifest_laden()
        if m is None:
            return fehler(404, "kein_inhalt", "kein Inhaltspaket vorhanden")
        return Antwort(200, m)

    def _datei(self, query):
        """Nur Dateien, die im Manifest stehen, und nur mit passendem sha256 (unveränderlich cachebar)."""
        m = self._manifest_laden()
        try:
            q = urllib.parse.parse_qs(query, keep_blank_values=True, max_num_fields=8)
        except ValueError:  # zu viele Felder
            return fehler(400, "form", "Anfrage ungültig")
        pfad = (q.get("pfad") or [""])[0]
        sha = (q.get("sha") or [""])[0]
        if m is None or not isinstance(m.get("dateien"), list) or not _SHA_RE.fullmatch(sha):
            return fehler(404, "unbekannt", "Datei nicht gefunden")
        eintrag = next((d for d in m["dateien"] if isinstance(d, dict) and d.get("pfad") == pfad and d.get("sha256") == sha), None)
        ziel = self._sicherer_pfad(pfad) if eintrag else None
        if ziel is None:
            return fehler(404, "unbekannt", "Datei nicht gefunden")
        with open(ziel, "rb") as f:
            daten = f.read()
        return Antwort(200, roh=daten, typ="application/octet-stream", header={"Cache-Control": "private, max-age=31536000, immutable"})

    def _sicherer_pfad(self, rel):
        if "\0" in rel or "\\" in rel or rel.startswith("/") or ".." in rel.split("/"):
            return None
        wurzel = os.path.realpath(self.content_dir)
        ziel = os.path.realpath(os.path.join(wurzel, rel))
        if os.path.commonpath([wurzel, ziel]) != wurzel or not os.path.isfile(ziel):
            return None
        return ziel
