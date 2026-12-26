"""WP15: Sicherheit Ende-zu-Ende gegen echte Serverprozesse/Sockets (Header-Spoofing, Geräteschlüssel, Besitzer, Pfade)."""
import http.client
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from helfer import ADDON, TABLES, tabellen  # noqa: E402

import server  # noqa: E402
from fitsync.api import Api  # noqa: E402
from fitsync.sicherung import Sicherungen  # noqa: E402
from fitsync.speicher import Zeilenspeicher  # noqa: E402
from fitsync.zugriff import Konfig  # noqa: E402

BESITZER = {"X-Remote-User-Id": "u-besitzer", "X-Remote-User-Name": "b", "X-Remote-User-Groups": "system-admin"}
FREMD = {"X-Remote-User-Id": "u-fremd", "X-Remote-User-Name": "f", "X-Remote-User-Groups": "system-admin"}


def freier_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def anfrage(port, methode, pfad, body=None, header=()):
    """Rohe Anfrage: Pfad unverändert, Header auch mehrfach (Liste von Paaren)."""
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    try:
        daten = None if body is None else json.dumps(body).encode()
        c.putrequest(methode, pfad, skip_accept_encoding=True)
        for k, v in (header.items() if isinstance(header, dict) else header):
            c.putheader(k, v)
        if daten is not None:
            c.putheader("Content-Type", "application/json")
            c.putheader("Content-Length", str(len(daten)))
        c.endheaders(daten)
        r = c.getresponse()
        return r.status, r.read()
    finally:
        c.close()


def sync_body(geraet):
    return {"device_id": geraet, "user_schema": 1, "cursor": 0, "limit": 100, "changes": []}


def geraet_body(geraet):
    return {"device_id": geraet, "name": "n", "plattform": "android", "app_version": "1", "user_schema": 1}


class BetriebsmodusTest(unittest.TestCase):
    """`server.py` wie im Add-on (Ingress-Pflicht): Von anderen IPs zählen weder Header noch statische Anfragen."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.port, cls.dport = freier_port(), freier_port()
        env = {"PATH": os.environ.get("PATH", ""), "PYTHONUNBUFFERED": "1", "FITNESS_HOST": "127.0.0.1",
               "FITNESS_PORT": str(cls.port), "FITNESS_DEVICE_PORT": str(cls.dport), "FITNESS_TABLES": TABLES,
               "FITNESS_DB": os.path.join(cls.tmp.name, "f.db"), "FITNESS_OPTIONS": os.path.join(cls.tmp.name, "o.json")}
        cls.kind = subprocess.Popen([sys.executable, "-I", os.path.join(ADDON, "server.py")], env=env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(200):
            try:
                anfrage(cls.port, "GET", "/api/v1/info")
                anfrage(cls.dport, "GET", "/api/v1/info")
                return
            except OSError:
                time.sleep(0.05)
        raise RuntimeError("Server startet nicht")

    @classmethod
    def tearDownClass(cls):
        cls.kind.terminate()
        cls.kind.wait(10)
        cls.tmp.cleanup()

    def test_gefaelschte_header_werden_nicht_geglaubt(self):
        for header in (BESITZER, {**BESITZER, "X-Forwarded-For": "172.30.32.2", "X-Real-IP": "172.30.32.2"}):
            for methode, pfad, body in (("GET", "/api/v1/whoami", None), ("GET", "/api/v1/export", None),
                                        ("POST", "/api/v1/sync", sync_body("x")), ("POST", "/api/v1/backups", {}),
                                        ("POST", "/api/v1/device-keys", {"name": "x"}), ("GET", "/index.html", None)):
                self.assertEqual(anfrage(self.port, methode, pfad, body, header)[0], 403, pfad)

    def test_geraeteport_ignoriert_header_und_liefert_keine_dateien(self):
        self.assertEqual(anfrage(self.dport, "GET", "/api/v1/export", header=BESITZER)[0], 401)
        self.assertEqual(anfrage(self.dport, "POST", "/api/v1/sync", sync_body("x"), BESITZER)[0], 401)
        self.assertEqual(anfrage(self.dport, "GET", "/index.html", header=BESITZER)[0], 404)

    def test_dev_schalter_ohne_dev_startet_nicht(self):
        env = {"PATH": os.environ.get("PATH", ""), "FITNESS_REQUIRE_INGRESS": "0", "FITNESS_TABLES": TABLES,
               "FITNESS_DB": os.path.join(self.tmp.name, "g.db"), "FITNESS_PORT": str(freier_port())}
        r = subprocess.run([sys.executable, "-I", os.path.join(ADDON, "server.py")], env=env, capture_output=True, timeout=20)
        self.assertNotEqual(r.returncode, 0)


class BesitzerUndSchluesselTest(unittest.TestCase):
    """Echter HTTP-Server; 127.0.0.1 spielt das Ingress-Gateway, Besitzer kommt aus options.json."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        opt = os.path.join(self.tmp.name, "options.json")
        with open(opt, "w", encoding="utf-8") as f:
            json.dump({"besitzer": ["u-besitzer"]}, f)
        konfig = Konfig.aus_umgebung({"FITNESS_OPTIONS": opt, "FITNESS_RATE_PRO_MINUTE": "1000"})
        konfig.ingress_ips = frozenset(["127.0.0.1"])
        self.sp = Zeilenspeicher(os.path.join(self.tmp.name, "f.db"), tabellen())
        self.api = Api(self.sp, konfig, "test", sicherungen=Sicherungen(os.path.join(self.tmp.name, "backups"), self.sp))
        static = os.path.join(self.tmp.name, "static")
        os.makedirs(static)
        with open(os.path.join(static, "index.html"), "w", encoding="utf-8") as f:
            f.write("ok")
        with open(os.path.join(self.tmp.name, "geheim.txt"), "w", encoding="utf-8") as f:
            f.write("GEHEIM")
        self.server = []
        self.port = self._starte("ingress", static)
        self.dport = self._starte("geraet", static)

    def _starte(self, modus, static):
        s = server.make_server("127.0.0.1", 0, static, require_ingress=False, api=self.api, modus=modus)
        threading.Thread(target=s.serve_forever, daemon=True).start()
        self.server.append(s)
        return s.server_address[1]

    def tearDown(self):
        for s in self.server:
            s.shutdown()
            s.server_close()
        self.sp.schliessen()
        self.tmp.cleanup()

    def test_fremder_admin_ist_nicht_besitzer(self):
        for methode, pfad, body in (("GET", "/api/v1/export", None), ("POST", "/api/v1/devices", geraet_body("x")),
                                    ("POST", "/api/v1/sync", sync_body("x")), ("GET", "/api/v1/backups", None),
                                    ("POST", "/api/v1/device-keys", {"name": "x"})):
            self.assertEqual(anfrage(self.port, methode, pfad, body, FREMD)[0], 403, pfad)
        self.assertEqual(anfrage(self.port, "GET", "/api/v1/export", header=BESITZER)[0], 200)

    def test_fremde_seite_csrf(self):
        """Opus-Abnahme Panel-Sync: Browser-Anfragen fremder Seiten (Sec-Fetch-Site) auch mit Besitzer-Sitzung abgelehnt."""
        for wert in ("cross-site", "same-site", "Cross-Site"):
            h = {**BESITZER, "Sec-Fetch-Site": wert}
            for methode, pfad, body in (("GET", "/api/v1/export", None), ("POST", "/api/v1/sync", sync_body("x")),
                                        ("POST", "/api/v1/devices", geraet_body("x")), ("GET", "/api/v1/info", None)):
                s, roh = anfrage(self.port, methode, pfad, body, h)
                self.assertEqual((s, json.loads(roh)["code"]), (403, "fremde_seite"), (wert, pfad))
        for wert in ("same-origin", "none"):
            self.assertEqual(anfrage(self.port, "GET", "/api/v1/export", header={**BESITZER, "Sec-Fetch-Site": wert})[0], 200)
        # Geräteport (Bearer) wertet den Header nicht aus: kein Browser-Cookie im Spiel
        self.assertEqual(anfrage(self.dport, "GET", "/api/v1/info", header={"Sec-Fetch-Site": "cross-site"})[0], 401)

    def test_doppelter_nutzer_header(self):
        paare = list(FREMD.items()) + [("X-Remote-User-Id", "u-besitzer")]
        self.assertEqual(anfrage(self.port, "GET", "/api/v1/export", header=paare)[0], 403)
        paare = list(BESITZER.items()) + [("x-remote-user-id", "u-fremd")]
        self.assertEqual(anfrage(self.port, "GET", "/api/v1/export", header=paare)[0], 403)

    def test_geraeteschluessel(self):
        st, roh = anfrage(self.port, "POST", "/api/v1/device-keys", {"name": "handy"}, BESITZER)
        self.assertEqual(st, 201)
        k = json.loads(roh)
        auth = {"Authorization": "Bearer " + k["key"]}
        falsch = {"Authorization": "Bearer " + k["key"][:-2] + ("AA" if not k["key"].endswith("AA") else "BB")}
        self.assertEqual(anfrage(self.dport, "POST", "/api/v1/devices", geraet_body("handy-1"), falsch)[0], 401)
        self.assertEqual(anfrage(self.dport, "POST", "/api/v1/devices", geraet_body("handy-1"), auth)[0], 200)
        self.assertEqual(anfrage(self.dport, "POST", "/api/v1/sync", sync_body("handy-1"), auth)[0], 200)
        # anderes Gerät mit demselben Schlüssel
        self.assertEqual(anfrage(self.dport, "POST", "/api/v1/sync", sync_body("dieb"), auth)[0], 403)
        for methode, pfad in (("GET", "/api/v1/export"), ("GET", "/api/v1/backups"), ("GET", "/api/v1/device-keys")):
            self.assertEqual(anfrage(self.dport, methode, pfad, header=auth)[0], 403, pfad)
        self.assertEqual(anfrage(self.port, "DELETE", "/api/v1/device-keys/" + k["id"], header=BESITZER)[0], 200)
        self.assertEqual(anfrage(self.dport, "POST", "/api/v1/sync", sync_body("handy-1"), auth)[0], 401)

    def test_fehlversuche_sperren(self):
        codes = [anfrage(self.dport, "POST", "/api/v1/sync", sync_body("x"), {"Authorization": "Bearer falsch"})[0]
                 for _ in range(25)]
        self.assertEqual(codes[0], 401)
        self.assertEqual(codes[-1], 429)

    def test_pfadausbruch_backup_und_statisch(self):
        for name in ("../geheim.txt", "..%2fgeheim.txt", "/etc/passwd", "fitness_20260101T000000Z_auto.db/../../geheim.txt",
                     "fitness_20260101T000000Z_auto.db\u0000", "fitness_20260101T000000Z_auto.db\n", ["x"], {}, None):
            st, roh = anfrage(self.port, "POST", "/api/v1/backups/restore", {"name": name}, BESITZER)
            self.assertEqual(st, 400, repr(name))
            self.assertNotIn(b"GEHEIM", roh)
        for pfad in ("/../geheim.txt", "/%2e%2e/geheim.txt", "/..%2fgeheim.txt", "/%2e%2e%2fgeheim.txt",
                     "//" + self.tmp.name.lstrip("/") + "/geheim.txt", "/index.html%00.txt"):
            st, roh = anfrage(self.port, "GET", pfad, header=BESITZER)
            self.assertEqual(st, 404, pfad)
            self.assertNotIn(b"GEHEIM", roh)


if __name__ == "__main__":
    unittest.main()
