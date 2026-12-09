"""Prüft tools/ha_spike_s1.py gegen eine kleine Fake-HA (WebSocket + Ingress-HTTP)."""
import base64
import hashlib
import importlib.util
import io
import json
import os
import socketserver
import ssl
import struct
import threading
import unittest
from contextlib import redirect_stdout
from unittest import mock

HIER = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("spike", os.path.join(HIER, "..", "..", "tools", "ha_spike_s1.py"))
spike = importlib.util.module_from_spec(spec)
spec.loader.exec_module(spike)

TOKEN = "LANGES-GEHEIMES-TOKEN-1234567890"
SESSION = "SESSION-GEHEIM-ABCDEF"


def frame(obj):
    d = json.dumps(obj).encode()
    return bytes([0x81, len(d)]) + d if len(d) < 126 else bytes([0x81, 126]) + struct.pack(">H", len(d)) + d


class FakeHa(socketserver.StreamRequestHandler):
    neue_api = True
    admin = True

    def lies_frame(self):
        b1, b2 = self.rfile.read(2)
        n = b2 & 0x7F
        if n == 126:
            n = struct.unpack(">H", self.rfile.read(2))[0]
        maske = self.rfile.read(4)
        d = bytes(b ^ maske[i % 4] for i, b in enumerate(self.rfile.read(n)))
        return json.loads(d)

    def handle(self):
        zeilen = []
        while True:
            z = self.rfile.readline()
            if z in (b"\r\n", b""):
                break
            zeilen.append(z.decode())
        kopf = {z.split(":", 1)[0].lower(): z.split(":", 1)[1].strip() for z in zeilen[1:]}
        if zeilen[0].startswith("GET /api/websocket"):
            akz = base64.b64encode(hashlib.sha1((kopf["sec-websocket-key"] + spike.GUID).encode()).digest()).decode()
            self.wfile.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n" % akz).encode())
            self.wfile.write(frame({"type": "auth_required", "ha_version": "2026.12.0"}))
            a = self.lies_frame()
            if a.get("access_token") != TOKEN:
                self.wfile.write(frame({"type": "auth_invalid"}))
                return
            self.wfile.write(frame({"type": "auth_ok", "ha_version": "2026.12.0"}))
            while True:
                try:
                    m = self.lies_frame()
                except (ValueError, OSError):
                    return
                t = m["type"]
                ok, res = True, None
                if t == "supervisor/api" and m["endpoint"] == "/addons":
                    res = {"addons": [{"slug": "abcd1234_fitness"}, {"slug": "x_other"}]}
                elif t == "supervisor/api" and m["endpoint"] == "/ingress/session":
                    res = {"session": SESSION}
                elif t == "supervisor/ingress/info" and self.neue_api:
                    res = {"ingress_url": "/api/hassio_ingress/TOK/"}
                elif t == "supervisor/ingress/session" and self.neue_api:
                    res = {"session": SESSION}
                elif t == "supervisor/ingress/validate_session" and self.neue_api:
                    res = None
                elif t == "supervisor/api" and m["endpoint"].endswith("/info"):
                    res = {"ingress_url": "/api/hassio_ingress/TOK/"}
                else:
                    ok, res = False, {"code": "unknown_command", "message": "Unknown command."}
                self.wfile.write(frame({"id": m["id"], "type": "result", "success": ok, **({"result": res} if ok else {"error": res})}))
        else:
            pfad = zeilen[0].split()[1]
            ok = SESSION in kopf.get("cookie", "") and pfad.startswith("/api/hassio_ingress/TOK/")
            if not ok:
                self.wfile.write(b"HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                return
            if pfad.endswith("/whoami"):
                g = "system-admin" if self.admin else "system-users"
                body = {"header": {"X-Remote-User-Id": "u1", "X-Remote-User-Groups": g}, "besitzer_ok": self.admin, "besitzer_konfiguriert": False}
            else:
                body = {"api": 1, "server_version": "t"}
            d = json.dumps(body).encode()
            self.wfile.write(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: %d\r\nConnection: close\r\n\r\n" % len(d) + d)


class SpikeTest(unittest.TestCase):
    def starte(self, **attr):
        h = type("H", (FakeHa,), attr)
        srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), h)
        srv.daemon_threads = True
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        return "http://127.0.0.1:%d" % srv.server_address[1]

    def laufe(self, url, token=TOKEN, slug=None):
        puffer = io.StringIO()
        with redirect_stdout(puffer):
            b, code = spike.lauf(url, token, slug, ausgabe=print)
            fcode = spike.fazit(b) if code == 0 else None
        return b, code, fcode, puffer.getvalue()

    def test_erfolg_beide_apis_und_kein_geheimnis_in_der_ausgabe(self):
        b, code, fcode, out = self.laufe(self.starte())
        self.assertEqual((code, fcode), (0, 0), out)
        self.assertTrue(b.ok["3b Ingress neue API: session"] and b.ok["3d Ingress alte API: supervisor/api /ingress/session"])
        self.assertTrue(b.ok["4c Add-on hält Nutzer für freigegeben (besitzer_ok)"])
        self.assertNotIn(TOKEN, out)
        self.assertNotIn(SESSION, out)
        self.assertIn("Variante A", out)

    def test_nur_alte_api(self):
        b, code, fcode, out = self.laufe(self.starte(neue_api=False))
        self.assertEqual((code, fcode), (0, 0), out)
        self.assertFalse(b.ok["3b Ingress neue API: session"])
        self.assertIn("alte API", out)

    def test_nicht_admin(self):
        b, code, fcode, out = self.laufe(self.starte(admin=False))
        self.assertFalse(b.ok["4b Admin-Gruppe erkannt"])
        self.assertFalse(b.ok["4c Add-on hält Nutzer für freigegeben (besitzer_ok)"])

    def test_falscher_token(self):
        b, code, fcode, out = self.laufe(self.starte(), token="falsch")
        self.assertEqual(code, 2)
        self.assertNotIn("falsch\n", out.replace("Login abgelehnt", ""))
        self.assertIn("FEHL", out)

    def test_nicht_erreichbar(self):
        b, code, _, out = self.laufe("http://127.0.0.1:1")
        self.assertEqual(code, 2)

    def test_http_ohne_freigabe_abgelehnt_vor_tokenabfrage(self):
        import contextlib
        fehler = io.StringIO()
        with mock.patch.dict(os.environ, {"HA_TOKEN": TOKEN}), mock.patch.object(spike, "lauf") as lauf, \
                contextlib.redirect_stderr(fehler):
            self.assertEqual(spike.main(["--url", "http://ha.lan:8123"]), 2)
            self.assertEqual(spike.main(["--url", "ftp://ha.lan"]), 2)
            lauf.assert_not_called()
            lauf.return_value = (spike.Bericht(), 5)
            with redirect_stdout(io.StringIO()):
                self.assertEqual(spike.main(["--url", "http://ha.lan:8123", "--http-erlauben"]), 5)
        self.assertNotIn(TOKEN, fehler.getvalue())

    def test_tls_pruefung_aktiv(self):
        """https: Zertifikat und Hostname werden geprüft (Standardkontext, kein CERT_NONE)."""
        ctx = ssl.create_default_context()
        self.assertEqual((ctx.verify_mode, ctx.check_hostname), (ssl.CERT_REQUIRED, True))
        with open(spike.__file__, encoding="utf-8") as f:
            quelle = f.read()
        for verboten in ("CERT_NONE", "check_hostname = False", "_create_unverified_context", "verify=False"):
            self.assertNotIn(verboten, quelle)


if __name__ == "__main__":
    unittest.main()
