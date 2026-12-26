"""Web-Bundle über den echten Server mit Chromium (Playwright) laden – hinter simuliertem Ingress-Pfadpräfix.

Das Bundle hier ist ein kleiner Stellvertreter mit denselben Eigenschaften wie der Vite-Build (base "./", relative Pfade,
API-Basis = Verzeichnis der Seite). Das echte Bundle baut `tools/addon_bauen.sh` (braucht npm; hier offline nicht möglich).
"""
import http.server
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from helfer import Uhr, tabellen  # noqa: E402

import server  # noqa: E402
from fitsync.api import Api  # noqa: E402
from fitsync.speicher import Zeilenspeicher  # noqa: E402
from fitsync.zugriff import Konfig  # noqa: E402

PRAEFIX = "/api/hassio_ingress/Zk3-test_Token"
INDEX = """<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Fitness</title>
<link rel="stylesheet" href="./assets/app.css"></head><body><div id="app">lädt</div><script type="module" src="./assets/app.js"></script></body></html>"""
JS = """const basis = new URL('.', location.href).href;  // Verzeichnis der Seite (wie ingressBasisAus)
const r = await fetch(basis + 'api/v1/info'); const i = await r.json();
const w = await (await fetch(basis + 'api/v1/whoami')).json();
document.getElementById('app').textContent = 'ok ' + i.api + ' ' + w.besitzer_ok; document.title = basis;"""


class Praefix(http.server.BaseHTTPRequestHandler):
    """Simuliert den HA-Ingress: Präfix abschneiden, X-Remote-User-* setzen, an das Add-on weiterreichen."""
    ziel_port = 0
    abgerufen = []

    def log_message(self, *a):
        pass

    def _weiter(self):
        self.abgerufen.append(self.path)
        if not self.path.startswith(PRAEFIX + "/"):
            self.send_response(404)
            self.end_headers()
            return
        n = int(self.headers.get("Content-Length") or 0)
        koerper = self.rfile.read(n) if n else None
        kopf = {"X-Remote-User-Id": "u-besitzer", "X-Remote-User-Name": "b", "X-Remote-User-Groups": "system-admin"}
        for k in ("Content-Type", "Sec-Fetch-Site"):  # wie der Supervisor: Inhaltstyp und Fetch-Metadaten durchreichen
            if self.headers.get(k):
                kopf[k] = self.headers.get(k)
        req = urllib.request.Request("http://127.0.0.1:%d/%s" % (self.ziel_port, self.path[len(PRAEFIX) + 1:]),
                                     data=koerper, headers=kopf, method=self.command)
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                status, daten, typ = r.status, r.read(), r.headers.get("Content-Type")
        except urllib.error.HTTPError as e:
            status, daten, typ = e.code, e.read(), e.headers.get("Content-Type")
        self.send_response(status)
        self.send_header("Content-Type", typ or "application/octet-stream")
        self.send_header("Content-Length", str(len(daten)))
        self.end_headers()
        self.wfile.write(daten)

    do_GET = do_POST = do_PUT = do_DELETE = _weiter


class BundleBrowserTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            from playwright.sync_api import sync_playwright
            cls.pw = sync_playwright().start()
            cls.browser = cls.pw.chromium.launch()
        except Exception as e:  # noqa: BLE001
            raise unittest.SkipTest("Playwright/Chromium nicht verfügbar: %s" % type(e).__name__)
        cls.tmp = tempfile.TemporaryDirectory()
        stat = os.path.join(cls.tmp.name, "static")
        os.makedirs(os.path.join(stat, "assets"))
        for n, t in (("index.html", INDEX), ("assets/app.js", JS), ("assets/app.css", "body{font-family:sans-serif}")):
            with open(os.path.join(stat, n), "w", encoding="utf-8") as f:
                f.write(t)
        sp = Zeilenspeicher(":memory:", tabellen(), jetzt=Uhr())
        api = Api(sp, Konfig(besitzer=["u-besitzer"], ingress_ips=("127.0.0.1",)), "test")
        cls.srv = server.make_server("127.0.0.1", 0, stat, require_ingress=False, api=api)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        Praefix.ziel_port = cls.srv.server_address[1]
        cls.proxy = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Praefix)
        threading.Thread(target=cls.proxy.serve_forever, daemon=True).start()
        cls.port = cls.proxy.server_address[1]

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, "browser"):
            cls.browser.close()
            cls.pw.stop()
            cls.srv.shutdown()
            cls.proxy.shutdown()
            cls.tmp.cleanup()

    def test_laedt_hinter_ingress_praefix(self):
        Praefix.abgerufen.clear()
        seite = self.browser.new_page()
        fehler, anfragen = [], []
        seite.on("pageerror", lambda e: fehler.append(str(e)))
        seite.on("console", lambda m: fehler.append(m.text) if m.type == "error" else None)
        seite.on("request", lambda r: anfragen.append(r.url))
        seite.goto("http://127.0.0.1:%d%s/" % (self.port, PRAEFIX))
        seite.wait_for_function("document.getElementById('app').textContent.startsWith('ok')", timeout=10000)
        self.assertEqual(seite.inner_text("#app"), "ok 1 true")
        self.assertEqual(fehler, [])
        self.assertTrue(all(u.startswith("http://127.0.0.1:%d%s/" % (self.port, PRAEFIX)) for u in anfragen), anfragen)
        self.assertTrue(any(u.endswith("/api/v1/info") for u in anfragen))
        self.assertTrue(any(u.endswith("/assets/app.js") for u in anfragen))
        seite.close()

    def test_ohne_praefix_nichts_ausserhalb(self):
        seite = self.browser.new_page()
        antwort = seite.goto("http://127.0.0.1:%d/assets/app.js" % self.port)
        self.assertEqual(antwort.status, 404)
        seite.close()


if __name__ == "__main__":
    unittest.main()
