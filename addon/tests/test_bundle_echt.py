"""Auflage A2 (WP12): echtes Vite-Bundle aus addon/static über den echten Server, hinter simuliertem Ingress-Präfix.

Läuft nur mit FITNESS_ECHTES_BUNDLE=1 (nach `sh tools/addon_bauen.sh`); dann ist fehlendes Playwright ein Fehler.
"""
import http.server
import os
import threading
import unittest

from helfer import ADDON, Uhr, tabellen  # noqa: F401  (setzt auch sys.path)

import server
from fitsync.api import Api
from fitsync.speicher import Zeilenspeicher
from fitsync.zugriff import Konfig
from test_bundle_browser import PRAEFIX, Praefix

SEITEN = (("/heute", "heute"), ("/plaene", "plaene"), ("/uebungen", "uebungen"), ("/fortschritt", "fortschritt"),
          ("/profil", "profil"), ("/uebungen/liegestuetz", "uebung-detail"))


@unittest.skipUnless(os.environ.get("FITNESS_ECHTES_BUNDLE") == "1", "nur mit FITNESS_ECHTES_BUNDLE=1 (CI)")
class EchtesBundleTest(unittest.TestCase):
    def test_bundle_hinter_ingress(self):
        from playwright.sync_api import sync_playwright

        static = os.environ.get("FITNESS_STATIC", os.path.join(ADDON, "static"))
        self.assertTrue(os.path.isfile(os.path.join(static, "index.html")), "addon/static fehlt (tools/addon_bauen.sh)")
        api = Api(Zeilenspeicher(":memory:", tabellen(), jetzt=Uhr()),
                  Konfig(besitzer=["u-besitzer"], ingress_ips=("127.0.0.1",)), "test", os.path.join(ADDON, "content"))
        srv = server.make_server("127.0.0.1", 0, static, require_ingress=False, api=api)
        proxy = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Praefix)
        for s in (srv, proxy):
            threading.Thread(target=s.serve_forever, daemon=True).start()
            self.addCleanup(s.server_close)
            self.addCleanup(s.shutdown)
        Praefix.ziel_port = srv.server_address[1]
        basis = "http://127.0.0.1:%d%s/" % (proxy.server_address[1], PRAEFIX)
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            seite = browser.new_page(viewport={"width": 390, "height": 844})
            fehler, anfragen = [], []
            seite.on("pageerror", lambda e: fehler.append(str(e)))
            seite.on("console", lambda m: fehler.append(m.text) if m.type == "error" else None)
            seite.on("request", lambda r: anfragen.append(r.url))
            seite.on("response", lambda r: fehler.append("HTTP %d %s" % (r.status, r.url)) if r.status >= 400 else None)
            for route, name in SEITEN:
                seite.goto(basis + "#" + route)
                seite.wait_for_selector('[data-seite="%s"]' % name, timeout=20000)
                seite.wait_for_load_state("networkidle")
            seite.wait_for_selector(".seite-detail[data-bereit]", timeout=20000)
            browser.close()
        self.assertEqual(fehler, [])
        aussen = [u for u in anfragen if not u.startswith(basis) and not u.startswith(("data:", "blob:"))]
        self.assertEqual(aussen, [])
        self.assertTrue(any("/content/katalog.json" in u for u in anfragen), "Inhalte nicht geladen")


if __name__ == "__main__":
    unittest.main()
