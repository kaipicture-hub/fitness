#!/usr/bin/env python3
"""Fitness-Add-on (Gerüst, WP0): Python-Stdlib-Server hinter HA-Ingress.

Heute: statische Auslieferung des web-Bundles (/app/static) und
  GET /api/v1/info    Versions-/Schema-Info
  GET /api/v1/whoami  Diagnose: erkannte X-Remote-User-*-Header (Spike S1, ohne Token)
Sync-API, Zeilenspeicher, Nutzerprüfung `besitzer`, Backups folgen in WP7/WP12 (sync.md).

Sicherheit: Hinter Ingress dürfen nur Anfragen vom Supervisor-Gateway (172.30.32.2) ankommen;
FITNESS_REQUIRE_INGRESS=1 (im Container Standard) erzwingt das. Keine Fremdabhängigkeiten.
"""
import http.server
import json
import mimetypes
import os
import sys
import time
import urllib.parse

INGRESS_IP = "172.30.32.2"
SERVER_VERSION = os.environ.get("FITNESS_VERSION", "0.0.0-dev")
API = 1
USER_SCHEMA = 1
MIN_CLIENT_SCHEMA = 1
USER_HEADER = ("X-Remote-User-Id", "X-Remote-User-Name", "X-Remote-User-Display-Name", "X-Remote-User-Groups")
STATIC_DEFAULT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")


def ist_ingress(client_ip):
    return client_ip == INGRESS_IP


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
    static_dir = STATIC_DEFAULT
    require_ingress = True

    def log_message(self, fmt, *args):  # kein Zugriffs-Log mit Nutzerdaten auf stderr
        if os.environ.get("FITNESS_DEBUG"):
            sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    def _json(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _erlaubt(self):
        if self.require_ingress and not ist_ingress(self.client_address[0]):
            self._json(403, {"error": "nur über Home-Assistant-Ingress erreichbar"})
            return False
        return True

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if not self._erlaubt():
            return
        pfad = urllib.parse.urlsplit(self.path).path
        if pfad == "/api/v1/info":
            return self._json(200, {"api": API, "server_version": SERVER_VERSION, "user_schema": USER_SCHEMA,
                                    "min_client_schema": MIN_CLIENT_SCHEMA, "content_version": None,
                                    "server_time_ms": int(time.time() * 1000), "besitzer_ok": None})
        if pfad == "/api/v1/whoami":
            return self._json(200, {"header": {h: self.headers.get(h) for h in USER_HEADER}})
        if pfad.startswith("/api/"):
            return self._json(404, {"error": "unbekannter Endpunkt"})
        ziel = sichere_datei(self.static_dir, self.path)
        if not ziel:
            return self._json(404, {"error": "nicht gefunden"})
        typ = mimetypes.guess_type(ziel)[0] or "application/octet-stream"
        with open(ziel, "rb") as f:
            daten = f.read()
        self.send_response(200)
        self.send_header("Content-Type", typ + ("; charset=utf-8" if typ.startswith("text/") or typ.endswith("javascript") else ""))
        self.send_header("Content-Length", str(len(daten)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(daten)

    def do_POST(self):
        self._json(405, {"error": "noch nicht implementiert (WP7)"})


def make_server(host="0.0.0.0", port=8099, static_dir=None, require_ingress=True):
    h = type("ConfiguredHandler", (Handler,), {"static_dir": static_dir or STATIC_DEFAULT, "require_ingress": require_ingress})
    return http.server.ThreadingHTTPServer((host, port), h)


def main():
    port = int(os.environ.get("FITNESS_PORT", "8099"))
    require = os.environ.get("FITNESS_REQUIRE_INGRESS", "1") != "0"
    srv = make_server(port=port, require_ingress=require)
    print(f"Fitness-Add-on {SERVER_VERSION} lauscht auf :{port} (Ingress-Pflicht: {require})", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
