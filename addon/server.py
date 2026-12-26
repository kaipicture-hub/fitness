#!/usr/bin/env python3
"""Fitness-Add-on (WP7): Python-Stdlib-Server – statisches Web-Bundle + Sync-API v1 (sync.md).

Zwei Transporte, dieselbe API (`fitsync/api.py`):
  A) Ingress (Port 8099): nur Anfragen vom Supervisor-Gateway (172.30.32.2); Nutzer aus X-Remote-User-*-Headern,
     freigegeben über Option `besitzer` bzw. Gruppe `system-admin`.
  B) Geräteport (FITNESS_DEVICE_PORT, Standard aus): Authorization: Bearer <Geräteschlüssel>; keine Header-Auswertung,
     keine statischen Dateien. TLS übernimmt ein Reverse Proxy/VPN.

Sicherheit: kein Nutzdaten-Logging; Body ≤ 5 MB; JSON-Tiefe ≤ 8; Rate-Limit 60/min je Gerät; strenge Validierung gegen
schema/tables.json. Keine Fremdabhängigkeiten.
"""
import http.server
import mimetypes
import os
import re
import sys
import threading
import urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fitsync.api import MAX_BODY, Api  # noqa: E402
from fitsync.schema import Tabellen  # noqa: E402
from fitsync.speicher import Abgelehnt, Zeilenspeicher  # noqa: E402
from fitsync.zugriff import INGRESS_IP, USER_HEADER, Konfig  # noqa: E402

SERVER_VERSION = os.environ.get("FITNESS_VERSION", "0.0.0-dev")
STATIC_DEFAULT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
HIER = os.path.dirname(os.path.abspath(__file__))
MAX_VERWERFEN = 32 * 1024 * 1024


def ist_ingress(client_ip):
    return client_ip == INGRESS_IP


def finde_tabellen():
    kandidaten = [os.environ.get("FITNESS_TABLES"), os.path.join(HIER, "tables.json"), os.path.join(HIER, "..", "schema", "tables.json")]
    for k in kandidaten:
        if k and os.path.isfile(k):
            return Tabellen.lade(k)
    raise SystemExit("schema/tables.json nicht gefunden (Add-on-Build kopiert sie nach /app/tables.json)")


def baue_api(db_pfad, konfig, content_dir=None, jetzt=None):
    kw = {"jetzt": jetzt} if jetzt else {}
    speicher = Zeilenspeicher(db_pfad, finde_tabellen(), **kw)
    return Api(speicher, konfig, SERVER_VERSION, content_dir)


def sichere_datei(wurzel, url_pfad):
    """Löst url_pfad unterhalb von wurzel auf; None bei Ausbruchsversuch oder Nichtexistenz. Verzeichnis → index.html."""
    pfad = urllib.parse.unquote(urllib.parse.urlsplit(url_pfad).path)
    if "\0" in pfad:
        return None
    rel = pfad.lstrip("/") or "index.html"
    wurzel = os.path.realpath(wurzel)
    ziel = os.path.realpath(os.path.join(wurzel, rel))
    if os.path.commonpath([wurzel, ziel]) != wurzel:
        return None
    if os.path.isdir(ziel):
        ziel = os.path.join(ziel, "index.html")
    return ziel if os.path.isfile(ziel) else None


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = "FitnessAddon"
    sys_version = ""
    timeout = 15  # Sekunden je Socket-Operation (Slowloris-Schutz)
    static_dir = STATIC_DEFAULT
    require_ingress = True
    api = None
    modus = "ingress"

    def log_message(self, fmt, *args):  # kein Zugriffs-Log mit Nutzerdaten
        if os.environ.get("FITNESS_DEBUG"):
            sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    # ---- Antworten ---------------------------------------------------------------------------------------------
    def _senden(self, status, daten=None, roh=None, typ=None, header=None):
        import json
        if roh is None:
            roh = json.dumps(daten, ensure_ascii=False).encode("utf-8")
            typ = "application/json; charset=utf-8"
        self.send_response(status)
        self.send_header("Content-Type", typ or "application/octet-stream")
        self.send_header("Content-Length", str(len(roh)))
        h = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
        h.update(header or {})
        for k, v in h.items():
            self.send_header(k, v)
        if not getattr(self, "_body_gelesen", True):
            self.send_header("Connection", "close")
            self.close_connection = True
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(roh)

    def _json(self, status, obj):
        self._senden(status, obj)

    def _lese_body(self, limit):
        self._body_gelesen = True
        if self.headers.get("Transfer-Encoding"):
            self._body_gelesen = False
            raise Abgelehnt(411, "laenge", "Content-Length erforderlich (kein Chunked-Transfer)")
        cl = self.headers.get("Content-Length")
        if cl is None:
            self._body_gelesen = False
            raise Abgelehnt(411, "laenge", "Content-Length erforderlich")
        if not re.fullmatch(r"[0-9]{1,12}", cl):  # nicht str.isdigit(): akzeptiert z. B. "²", int() wirft dann
            self._body_gelesen = False
            raise Abgelehnt(400, "laenge", "Content-Length ungültig")
        n = int(cl)
        if n > limit:
            if n <= MAX_VERWERFEN:
                self._verwerfe(n)
            else:
                self._body_gelesen = False  # absurde Größe: nicht lesen, Verbindung schließen
            raise Abgelehnt(413, "zu_gross", "Anfrage zu groß (max. %d Bytes)" % limit)
        ct = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if ct != "application/json":
            self._verwerfe(n)
            raise Abgelehnt(415, "inhaltstyp", "Content-Type application/json erforderlich")
        daten = self.rfile.read(n)
        if len(daten) != n:
            raise Abgelehnt(400, "laenge", "Body unvollständig")
        return daten

    def _verwerfe(self, n):
        """Liest einen abgelehnten Body (begrenzt) leer, damit der Client die Fehlerantwort noch erhält."""
        rest = min(n, MAX_VERWERFEN)
        try:
            while rest > 0:
                got = self.rfile.read(min(65536, rest))
                if not got:
                    break
                rest -= len(got)
        except OSError:
            pass
        self._body_gelesen = rest <= 0 and n <= MAX_VERWERFEN

    # ---- Anfragen --------------------------------------------------------------------------------------------------
    def do_HEAD(self):
        self._bearbeite("GET")

    def do_GET(self):
        self._bearbeite("GET")

    def do_POST(self):
        self._bearbeite("POST")

    def do_DELETE(self):
        self._bearbeite("DELETE")

    def do_PUT(self):
        self._bearbeite("PUT")

    def do_PATCH(self):
        self._bearbeite("PATCH")

    def _bearbeite(self, methode):
        cl = self.headers.get("Content-Length")
        self._body_gelesen = not self.headers.get("Transfer-Encoding") and (cl is None or cl.strip() == "0")
        teile = urllib.parse.urlsplit(self.path)
        pfad = teile.path
        if pfad.startswith("/api/"):
            a = self.api.behandle(methode, pfad, teile.query, self.headers, self.client_address[0], self._lese_body, self.modus)
            return self._senden(a.status, a.daten, a.roh, a.typ, a.header)
        if self.modus != "ingress":
            return self._json(404, {"error": "nicht gefunden"})
        if self.require_ingress and not ist_ingress(self.client_address[0]):
            return self._json(403, {"error": "nur über Home-Assistant-Ingress erreichbar"})
        if methode != "GET":
            return self._json(405, {"error": "Methode nicht erlaubt"})
        ziel = sichere_datei(self.static_dir, self.path)
        if not ziel:
            return self._json(404, {"error": "nicht gefunden"})
        typ = mimetypes.guess_type(ziel)[0] or "application/octet-stream"
        with open(ziel, "rb") as f:
            daten = f.read()
        if ziel == os.path.join(os.path.realpath(self.static_dir), "index.html"):
            # Marke für die Oberfläche: sie läuft im Add-on und synchronisiert (ohne Add-on kein Sync, keine Probe-Anfrage)
            daten = daten.replace(b"<head>", b'<head><meta name="fitness-addon" content="1">', 1)
        self._senden(200, roh=daten, typ=typ + ("; charset=utf-8" if typ.startswith("text/") or typ.endswith("javascript") else ""),
                     header={"Cache-Control": "no-cache"})


def make_server(host="0.0.0.0", port=8099, static_dir=None, require_ingress=True, api=None, modus="ingress"):
    """`require_ingress=False` nur für Tests/Entwicklung: dann werden X-Remote-User-*-Header von jeder IP geglaubt."""
    if api is None:
        api = baue_api(":memory:", Konfig(vertraue_headern=not require_ingress))
    h = type("ConfiguredHandler", (Handler,), {"static_dir": static_dir or STATIC_DEFAULT, "require_ingress": require_ingress,
                                               "api": api, "modus": modus})
    return http.server.ThreadingHTTPServer((host, port), h)


def starte_dienste(env, speicher, daten_dir, optionen, hintergrund=True):
    """Migration v0.3 (einmalig), tägliche Sicherungen, optionale HA-Sensoren. Gibt `Sicherungen` zurück."""
    from fitsync import migration, sensoren
    from fitsync.sicherung import Sicherungen
    sicherungen = Sicherungen(os.path.join(daten_dir, "backups"), speicher)
    alt = env.get("FITNESS_ALT_DB", os.path.join(daten_dir, "fitness.db"))
    if os.path.isfile(alt) and not speicher.meta_lesen(migration.MARKER):
        try:
            b = migration.migriere(alt, speicher, sicherungen, optionen, os.path.join(daten_dir, "migration_v03_protokoll.json"),
                                   kopie_alt=os.path.join(daten_dir, "fitness_v03.db"))
            print("Migration v0.3 -> v1:", b.get("status"), flush=True)
        except migration.MigrationFehler as e:  # nie abstürzen: das Add-on startet leer weiter, die alte DB bleibt unberührt
            print("Migration v0.3 abgebrochen, nichts verändert:", e, flush=True)
        except Exception as e:  # noqa: BLE001 – unerwartete Altdaten: kein Neustart-Kreislauf; migriere() hat schon zurückgerollt
            print("Migration v0.3 abgebrochen (interner Fehler %s), nichts verändert" % type(e).__name__, flush=True)
    if not hintergrund:
        return sicherungen
    sicherungen.starte_thread()
    token = env.get("SUPERVISOR_TOKEN")
    if optionen.get("ha_sensoren") is True and token:
        sensoren.starte_thread(speicher, token)
    return sicherungen


def main():
    from fitsync.zugriff import lese_optionen
    env = os.environ
    os.umask(0o077)  # DB, WAL, Marke, Sicherungen, Protokoll und Kopie der Alt-DB nur für den Add-on-Prozess
    optionen = lese_optionen(env)
    port = int(env.get("FITNESS_PORT", "8099"))
    require = env.get("FITNESS_REQUIRE_INGRESS", "1") != "0"
    if not require and env.get("FITNESS_DEV") != "1":
        raise SystemExit("FITNESS_REQUIRE_INGRESS=0 ist nur mit FITNESS_DEV=1 erlaubt (Entwicklung/Tests)")
    konfig = Konfig.aus_umgebung(env)
    konfig.vertraue_headern = not require
    db = env.get("FITNESS_DB", "/data/fitness_v1.db")
    api = baue_api(db, konfig, env.get("FITNESS_CONTENT_DIR", os.path.join(HIER, "content")))
    api.sicherungen = starte_dienste(env, api.speicher, os.path.dirname(os.path.abspath(db)), optionen)
    srv = make_server(env.get("FITNESS_HOST", "0.0.0.0"), port, env.get("FITNESS_STATIC", STATIC_DEFAULT), require, api)
    print(f"Fitness-Add-on {SERVER_VERSION} lauscht auf :{srv.server_address[1]} (Ingress-Pflicht: {require}, "
          f"Besitzer konfiguriert: {bool(konfig.besitzer)})", flush=True)
    # Direktzugang (Variante B): nur wenn Option `direktzugang` an ist (und der Port in HA veröffentlicht wird) oder FITNESS_DEVICE_PORT gesetzt
    dport = int(env.get("FITNESS_DEVICE_PORT", "0") or 0) or (8100 if optionen.get("direktzugang") is True else 0)
    if dport:
        dsrv = make_server(env.get("FITNESS_HOST", "0.0.0.0"), dport, require_ingress=False, api=api, modus="geraet")
        threading.Thread(target=dsrv.serve_forever, daemon=True).start()
        print(f"Geräteport (Variante B) auf :{dsrv.server_address[1]}", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
