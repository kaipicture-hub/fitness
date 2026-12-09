import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import server  # noqa: E402


def hole(port, pfad, headers=None):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{pfad}", headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        os.makedirs(os.path.join(cls.tmp.name, "static", "assets"))
        with open(os.path.join(cls.tmp.name, "static", "index.html"), "w", encoding="utf-8") as f:
            f.write("<h1>Hallo</h1>")
        with open(os.path.join(cls.tmp.name, "static", "assets", "a.js"), "w") as f:
            f.write("1")
        with open(os.path.join(cls.tmp.name, "geheim.txt"), "w") as f:
            f.write("nicht ausliefern")
        cls.srv = server.make_server("127.0.0.1", 0, os.path.join(cls.tmp.name, "static"), require_ingress=False)
        cls.port = cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()
        cls.tmp.cleanup()

    def test_info(self):
        st, h, body = hole(self.port, "/api/v1/info")
        j = json.loads(body)
        self.assertEqual(st, 200)
        self.assertEqual((j["api"], j["user_schema"]), (1, 1))
        self.assertEqual(h["Cache-Control"], "no-store")

    def test_whoami_zeigt_nur_user_header(self):
        st, _, body = hole(self.port, "/api/v1/whoami", {"X-Remote-User-Id": "abc", "Authorization": "Bearer geheim"})
        j = json.loads(body)
        self.assertEqual(j["header"]["X-Remote-User-Id"], "abc")
        self.assertNotIn("geheim", body.decode())

    def test_statisch(self):
        self.assertEqual(hole(self.port, "/")[2], b"<h1>Hallo</h1>")
        st, h, _ = hole(self.port, "/assets/a.js")
        self.assertEqual(st, 200)
        self.assertIn("javascript", h["Content-Type"])

    def test_pfadausbruch_blockiert(self):
        for p in ("/../geheim.txt", "/%2e%2e/geheim.txt", "/assets/../../geheim.txt", "/..%2fgeheim.txt", "/%00"):
            st, _, body = hole(self.port, p)
            self.assertEqual(st, 404, p)
            self.assertNotIn(b"nicht ausliefern", body)

    def test_unbekannte_api_und_post(self):
        self.assertEqual(hole(self.port, "/api/v1/gibtsnicht")[0], 404)
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}/api/v1/sync", data=b"{}", method="POST")
        with self.assertRaises(urllib.error.HTTPError) as cm:
            urllib.request.urlopen(req, timeout=5)
        # Ohne HA-Nutzer-Header kein Datenzugriff (WP7: Details in test_sync_*.py)
        self.assertEqual(cm.exception.code, 403)


class IngressTest(unittest.TestCase):
    def test_ist_ingress(self):
        self.assertTrue(server.ist_ingress("172.30.32.2"))
        self.assertFalse(server.ist_ingress("127.0.0.1"))
        self.assertFalse(server.ist_ingress("172.30.32.3"))

    def test_ohne_ingress_403(self):
        srv = server.make_server("127.0.0.1", 0, require_ingress=True)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            st, _, _ = hole(srv.server_address[1], "/api/v1/info")
            self.assertEqual(st, 403)
        finally:
            srv.shutdown()
            srv.server_close()


class KonfigTest(unittest.TestCase):
    def test_config_vorlage_gueltig(self):
        try:
            import yaml
        except ImportError:
            self.skipTest("PyYAML nicht installiert")
        with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "config.yaml.vorlage"), encoding="utf-8") as f:
            c = yaml.safe_load(f)
        self.assertTrue(c["panel_admin"])
        self.assertTrue(c["ingress"])
        self.assertEqual(c["ingress_port"], 8099)
        self.assertIsNone(c["ports"]["8100/tcp"])

    def test_config_vorlage_backup_regeln(self):
        """Ohne PyYAML: Wiederherstellungs-Marke ist aus HA-Backups ausgenommen, Sicherung im Stillstand (SQLite-WAL)."""
        with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "config.yaml.vorlage"), encoding="utf-8") as f:
            t = f.read()
        self.assertRegex(t, r"(?m)^backup: cold$")
        self.assertRegex(t, r'(?m)^backup_exclude:\n  - "\*\.marke"$')
        from fitsync.speicher import MARKE_ENDUNG
        self.assertEqual(MARKE_ENDUNG, ".marke")


if __name__ == "__main__":
    unittest.main()
