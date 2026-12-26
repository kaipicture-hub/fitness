"""Server-Tests WP7: Protokoll, Zugriff, Geräteschlüssel, Validierung, Grenzen (Sicherheitstests)."""
import json
import os
import random
import socket
import tempfile
import unittest

from helfer import ADMIN, HttpServer, Uhr, neue_api, rufe
from fitsync.api import Api
from fitsync.speicher import Zeilenspeicher
from fitsync.zugriff import Konfig

N = 1_800_000_000_000
U1 = "0193a1b2-c3d4-7000-8000-000000000001"
U2 = "0193a1b2-c3d4-7000-8000-000000000002"
DEV = {"device_id": "g1", "name": "Handy", "plattform": "android", "app_version": "1.0.0", "user_schema": 1}


def hlc(ms, z=0, g="aaaaaaaa"):
    return "%012x-%04x-%s" % (ms, z, g)


OHNE = object()


def sync(api, changes=(), cursor=0, geraet="g1", limit=2000, epoch=OHNE, **kw):
    """Wie ein korrekter Client: mit Cursor > 0 wird die aktuelle Epoche mitgeschickt (epoch=None → ausdrücklich keine)."""
    if epoch is OHNE:
        epoch = api.speicher.epoch if cursor > 0 else None
    return rufe(api, "POST", "/api/v1/sync", {"device_id": geraet, "user_schema": 1, "cursor": cursor, "limit": limit, "epoch": epoch, "changes": list(changes)}, **kw)


def registriere(api, geraet="g1", **kw):
    return rufe(api, "POST", "/api/v1/devices", {**DEV, "device_id": geraet}, **kw)


def aend(tbl, id_, **felder):
    ms = felder.pop("_ms", N)
    return {"tbl": tbl, "id": id_, "f": {k: [v, hlc(ms, i)] for i, (k, v) in enumerate(felder.items())}, "v": 1}


class ZugriffTest(unittest.TestCase):
    def test_ohne_header_403_aber_info_erreichbar(self):
        api, _ = neue_api()
        for methode, pfad, body in (("POST", "/api/v1/sync", {}), ("POST", "/api/v1/devices", DEV), ("GET", "/api/v1/export", None),
                                    ("POST", "/api/v1/import", {}), ("GET", "/api/v1/content/manifest", None),
                                    ("GET", "/api/v1/device-keys", None)):
            st, j, _ = rufe(api, methode, pfad, body, headers={})
            self.assertEqual((st, j["code"]), (403, "kein_nutzer"), pfad)
        st, j, _ = rufe(api, "GET", "/api/v1/info", headers={})
        self.assertEqual((st, j["besitzer_ok"]), (200, None))
        self.assertIn("warnung", j)

    def test_nicht_admin_403(self):
        api, _ = neue_api()
        h = {"X-Remote-User-Id": "u-nutzer2", "X-Remote-User-Groups": "system-users"}
        st, j, _ = registriere(api, headers=h)
        self.assertEqual((st, j["code"]), (403, "nicht_besitzer"))
        st, j, _ = rufe(api, "GET", "/api/v1/info", headers=h)
        self.assertEqual((st, j["besitzer_ok"]), (200, False))
        self.assertEqual(api.speicher.zaehle_zeilen(), 0)

    def test_besitzerliste(self):
        api, _ = neue_api(konfig=Konfig(besitzer=["u-admin1"], vertraue_headern=True))
        self.assertEqual(registriere(api, headers={"X-Remote-User-Id": "u-admin1"})[0], 200)
        # Admin, aber nicht in der Liste → 403
        self.assertEqual(registriere(api, headers=ADMIN)[0], 403)

    def test_header_von_fremder_ip_wird_nicht_geglaubt(self):
        api, _ = neue_api(konfig=Konfig())  # kein vertraue_headern
        st, j, _ = registriere(api, headers=ADMIN, ip="192.168.1.50")
        self.assertEqual((st, j["code"]), (403, "kein_ingress"))
        self.assertEqual(rufe(api, "GET", "/api/v1/whoami", headers=ADMIN, ip="192.168.1.50")[0], 403)
        self.assertEqual(rufe(api, "GET", "/api/v1/info", headers=ADMIN, ip="192.168.1.50")[0], 403)
        self.assertEqual(registriere(api, headers=ADMIN, ip="172.30.32.2")[0], 200)

    def test_header_injektion(self):
        api, _ = neue_api()
        st, j, _ = registriere(api, headers={"X-Remote-User-Id": "x'; DROP TABLE rows;--", "X-Remote-User-Groups": "system-admin"})
        self.assertEqual((st, j["code"]), (403, "nutzer_ungueltig"))

    def test_legacy_nur_lesen(self):
        api, _ = neue_api(konfig=Konfig(vertraue_headern=True, legacy_nur_lesen=True))
        self.assertEqual(sync(api, headers=ADMIN, geraet="g1")[0], 409)
        registriere(api, headers=ADMIN)
        self.assertEqual(sync(api, [aend("settings", "einheit", wert="lb")], headers={})[0], 403)
        st, j, _ = sync(api, headers={})
        self.assertEqual((st, j["changes"] != [] or True), (200, True))
        self.assertEqual(rufe(api, "GET", "/api/v1/device-keys", headers={})[0], 403)

    def test_whoami_ohne_tokens(self):
        api, _ = neue_api()
        h = dict(ADMIN, Authorization="Bearer geheim", Cookie="ingress_session=sehrgeheim")
        st, j, _ = rufe(api, "GET", "/api/v1/whoami", headers=h)
        self.assertEqual(st, 200)
        self.assertNotIn("geheim", json.dumps(j))
        self.assertEqual(j["header"]["X-Remote-User-Id"], "u-admin")
        self.assertTrue(j["besitzer_ok"])


class GeraeteschluesselTest(unittest.TestCase):
    def setUp(self):
        self.api, self.uhr = neue_api()
        st, j, _ = rufe(self.api, "POST", "/api/v1/device-keys", {"name": "Pixel"})
        self.assertEqual(st, 201)
        self.key, self.kid = j["key"], j["id"]

    def b(self, key=None, **kw):
        return {"Authorization": "Bearer " + (self.key if key is None else key)} if key != "" else {}

    def test_gueltiger_schluessel(self):
        st, j, _ = rufe(self.api, "GET", "/api/v1/info", headers=self.b(), modus="geraet", ip="10.0.0.5")
        self.assertEqual((st, j["besitzer_ok"]), (200, True))
        self.assertEqual(registriere(self.api, headers=self.b(), modus="geraet", ip="10.0.0.5")[0], 200)
        st, j, _ = sync(self.api, [aend("settings", "einheit", wert="lb")], headers=self.b(), modus="geraet", ip="10.0.0.5")
        self.assertEqual((st, j["applied"]), (200, 1))

    def test_falsche_und_fehlende_schluessel_401(self):
        teil = self.key.rsplit("_", 1)[0]
        for key in (teil + "_" + "A" * 43, "fk1_" + "0" * 8 + "_" + "A" * 43, "irgendwas", "fk1_zz_zz", self.key[:-1] + ("A" if self.key[-1] != "A" else "B")):
            st, j, _ = rufe(self.api, "GET", "/api/v1/info", headers={"Authorization": "Bearer " + key}, modus="geraet")
            self.assertEqual((st, j["code"]), (401, "schluessel_ungueltig"), key)
        self.assertEqual(rufe(self.api, "GET", "/api/v1/info", headers={}, modus="geraet")[0], 401)
        self.assertEqual(rufe(self.api, "GET", "/api/v1/info", headers={"Authorization": "Basic abc"}, modus="geraet")[0], 401)

    def test_ingress_header_zaehlen_am_geraeteport_nicht(self):
        st, j, a = rufe(self.api, "POST", "/api/v1/sync", {}, headers=ADMIN, modus="geraet")
        self.assertEqual(st, 401)
        self.assertEqual(a.header.get("WWW-Authenticate"), "Bearer")

    def test_klartext_nicht_gespeichert(self):
        geheimnis = self.key.split("_", 2)[2]
        dump = "\n".join(self.api.speicher._db.iterdump())
        self.assertNotIn(geheimnis, dump)
        self.assertNotIn(self.key, dump)

    def test_widerruf(self):
        self.assertEqual(rufe(self.api, "GET", "/api/v1/info", headers=self.b(), modus="geraet")[0], 200)
        self.assertEqual(rufe(self.api, "DELETE", "/api/v1/device-keys/" + self.kid)[0], 200)
        self.assertEqual(rufe(self.api, "GET", "/api/v1/info", headers=self.b(), modus="geraet")[0], 401)
        self.assertEqual(rufe(self.api, "DELETE", "/api/v1/device-keys/" + self.kid)[0], 404)
        self.assertEqual(rufe(self.api, "DELETE", "/api/v1/device-keys/..%2f..")[0], 404)

    def test_schluessel_gehoert_zu_einem_geraet(self):
        self.assertEqual(registriere(self.api, "g1", headers=self.b(), modus="geraet")[0], 200)
        st, j, _ = registriere(self.api, "g2", headers=self.b(), modus="geraet")
        self.assertEqual((st, j["code"]), (403, "schluessel_anderes_geraet"))
        self.assertEqual(sync(self.api, geraet="g2", headers=self.b(), modus="geraet")[0], 403)

    def test_schluessel_darf_nicht_verwalten_oder_exportieren(self):
        for m, p in (("GET", "/api/v1/export"), ("POST", "/api/v1/import"), ("GET", "/api/v1/device-keys"), ("POST", "/api/v1/device-keys"),
                     ("DELETE", "/api/v1/device-keys/" + self.kid)):
            st, j, _ = rufe(self.api, m, p, {} if m != "GET" else None, headers=self.b(), modus="geraet")
            self.assertEqual((st, j["code"]), (403, "nur_ingress"), p)

    def test_fehlversuche_werden_gesperrt(self):
        for _ in range(20):
            self.assertEqual(rufe(self.api, "GET", "/api/v1/info", headers={"Authorization": "Bearer x"}, modus="geraet", ip="6.6.6.6")[0], 401)
        st, j, a = rufe(self.api, "GET", "/api/v1/info", headers=self.b(), modus="geraet", ip="6.6.6.6")
        self.assertEqual(st, 429)
        self.assertIn("Retry-After", a.header)
        # andere IP unbeeinträchtigt
        self.assertEqual(rufe(self.api, "GET", "/api/v1/info", headers=self.b(), modus="geraet", ip="7.7.7.7")[0], 200)

    def test_geraeteport_http_liefert_keine_statischen_dateien(self):
        h = HttpServer(self.api, modus="geraet")
        try:
            self.assertEqual(h.anfrage("GET", "/")[0], 404)
            self.assertEqual(h.anfrage("GET", "/api/v1/info")[0], 401)
            st, j, _ = h.anfrage("GET", "/api/v1/info", headers=self.b())
            self.assertEqual(st, 200)
            self.assertEqual(h.anfrage("GET", "/api/v1/whoami", headers=self.b())[1]["name"], "Pixel")
        finally:
            h.schliessen()

    def test_liste_zeigt_keine_geheimnisse(self):
        st, j, _ = rufe(self.api, "GET", "/api/v1/device-keys")
        self.assertEqual(st, 200)
        self.assertNotIn(self.key.split("_", 2)[2], json.dumps(j))
        self.assertEqual(j["schluessel"][0]["name"], "Pixel")


class SyncProtokollTest(unittest.TestCase):
    def setUp(self):
        self.api, self.uhr = neue_api()
        self.uhr.ms = N
        self.assertEqual(registriere(self.api)[0], 200)

    def test_info(self):
        st, j, _ = rufe(self.api, "GET", "/api/v1/info")
        self.assertEqual(st, 200)
        self.assertEqual((j["api"], j["user_schema"], j["min_client_schema"], j["server_time_ms"], j["besitzer_ok"]), (1, 1, 1, N, True))
        self.assertRegex(j["epoch"], "^[0-9a-f]{16}$")

    def test_geraet_unbekannt_409(self):
        st, j, _ = sync(self.api, geraet="unbekannt")
        self.assertEqual((st, j["code"]), (409, "geraet_unbekannt"))

    def test_push_pull_idempotent(self):
        c = aend("settings", "einheit", wert="lb")
        st, j, _ = sync(self.api, [c])
        self.assertEqual((st, j["applied"], j["rejected"]), (200, 1, []))
        seq = j["cursor"]
        st, j2, _ = sync(self.api, [c], cursor=seq)
        self.assertEqual((j2["applied"], j2["changes"], j2["cursor"]), (0, [], seq))
        self.assertEqual(self.api.speicher.zaehle_zeilen(), 2)  # settings + geraete

    def test_lww_feldweise(self):
        sync(self.api, [{"tbl": "orte", "id": U1, "f": {"name": ["A", hlc(N, 0, "aaaaaaaa")], "art": ["gym", hlc(N, 1, "aaaaaaaa")]}, "v": 1}])
        sync(self.api, [{"tbl": "orte", "id": U1, "f": {"name": ["B", hlc(N + 5, 0, "bbbbbbbb")], "art": ["hotel", hlc(N - 5, 0, "bbbbbbbb")]}, "v": 1}])
        st, j, _ = sync(self.api, cursor=0)
        zeile = [c for c in j["changes"] if c["tbl"] == "orte"][0]
        self.assertEqual({k: v[0] for k, v in zeile["f"].items()}, {"name": "B", "art": "gym"})

    def test_paging(self):
        sync(self.api, [aend("koerperwerte", "0193a1b2-c3d4-7000-8000-00000000%04d" % i, datum="2027-01-01") for i in range(7)])
        cursor, gesehen, runden = 0, 0, 0
        while True:
            st, j, _ = sync(self.api, cursor=cursor, limit=3)
            gesehen += len(j["changes"])
            cursor = j["cursor"]
            runden += 1
            if not j["has_more"]:
                break
        self.assertEqual((gesehen, runden), (8, 3))  # 7 + Gerät
        self.assertEqual(sync(self.api, cursor=cursor)[1]["changes"], [])

    def test_zukunft_wird_abgelehnt_gueltiges_uebernommen(self):
        gut = aend("settings", "einheit", wert="lb")
        schlecht = aend("settings", "theme", wert="dunkel", _ms=N + 3 * 86_400_000)
        grenze = aend("settings", "ton", wert=True, _ms=N + 86_400_000)
        st, j, _ = sync(self.api, [gut, schlecht, grenze])
        self.assertEqual(j["applied"], 2)
        self.assertEqual([(r["i"], r["code"], r["feld"]) for r in j["rejected"]], [(1, "hlc_zukunft", "wert")])
        self.assertEqual(j["server_time_ms"], N)

    def test_ablehnungscodes(self):
        faelle = [
            ({"tbl": "gibtsnicht", "id": "x", "f": {"a": [1, hlc(N)]}}, "tabelle_unbekannt"),
            ({"tbl": "geraete", "id": "g9", "f": {"name": ["x", hlc(N)]}}, "nur_server"),
            ({"tbl": "workouts", "id": "keine-uuid", "f": {"status": ["aktiv", hlc(N)]}}, "id_regel"),
            ({"tbl": "workouts", "id": U1, "f": {"status": ["kaputt", hlc(N)]}}, "schema"),
            ({"tbl": "workouts", "id": U1, "f": {"status": ["aktiv", "kein-hlc"]}}, "hlc_ungueltig"),
            ({"tbl": "workouts", "id": U1, "f": {"__proto__": ["x", hlc(N)]}}, "feldname"),
            ({"tbl": "workouts", "id": U1, "f": {"a b": ["x", hlc(N)]}}, "feldname"),
            ({"tbl": "workouts", "id": U1, "f": {"notiz": ["x" * 300_000, hlc(N)]}}, "zu_gross"),
            ({"tbl": "workouts", "id": U1, "f": {"status": "aktiv"}}, "form"),
            ({"tbl": "workouts", "id": U1, "f": []}, "form"),
            ({"tbl": "workouts", "id": U1, "f": {"status": ["aktiv", hlc(N)]}, "v": 0}, "form"),
            ({"tbl": "Workouts", "id": U1, "f": {}}, "form"),
            ({"tbl": "workouts", "id": "x" * 121, "f": {"a": [1, hlc(N)]}}, "form"),
            ({"tbl": "workouts", "id": U1, "f": {}}, "form"),
            ("kein objekt", "form"),
            (None, "form"),
        ]
        st, j, _ = sync(self.api, [c for c, _ in faelle])
        self.assertEqual(st, 200)
        self.assertEqual(j["applied"], 0)
        self.assertEqual([r["code"] for r in j["rejected"]], [c for _, c in faelle])
        # Es bleibt nur die Geräte-Zeile
        self.assertEqual(self.api.speicher.zaehle_zeilen(), 1)

    def test_grund_enthaelt_keine_nutzdaten(self):
        st, j, _ = sync(self.api, [{"tbl": "beschwerden", "id": U2, "f": {"Mein Knie tut seit Montag sehr weh": ["x", hlc(N)]}}])
        self.assertEqual(j["rejected"][0]["code"], "feldname")
        self.assertLessEqual(len(j["rejected"][0]["grund"]), 60)

    def test_beschwerden_streng_a34(self):
        ok = {"tbl": "beschwerden", "id": U2, "f": {"condition_id": ["knie-arthrose", hlc(N, 0)], "seite": ["links", hlc(N, 1)],
                                                    "antworten": [{"q1": "o1"}, hlc(N, 2)], "aktiv": [True, hlc(N, 3)]}, "v": 1}
        self.assertEqual(sync(self.api, [ok])[1]["applied"], 1)
        schlecht = [
            {"tbl": "beschwerden", "id": U2, "f": {"notiz": ["Knie", hlc(N, 9)]}},
            {"tbl": "beschwerden", "id": U2, "f": {"antworten": [{"Mein Knie tut weh": "o1"}, hlc(N, 9)]}},
            {"tbl": "beschwerden", "id": U2, "f": {"antworten": [{"q1": "tut weh"}, hlc(N, 9)]}},
            {"tbl": "beschwerden", "id": U2, "f": {"stopp_bestaetigt": [{"freitext hier": 1}, hlc(N, 9)]}},
            {"tbl": "beschwerden", "id": U2, "f": {"quelle": ["telepathie", hlc(N, 9)]}},
            {"tbl": "beschwerden", "id": U2, "f": {"content_version": ["Knie tut weh", hlc(N, 9)]}},
        ]
        st, j, _ = sync(self.api, schlecht)
        self.assertEqual((j["applied"], len(j["rejected"])), (0, len(schlecht)))
        st, j, _ = sync(self.api)
        zeile = [c for c in j["changes"] if c["tbl"] == "beschwerden"][0]
        self.assertEqual(zeile["f"]["antworten"][0], {"q1": "o1"})
        self.assertNotIn("notiz", zeile["f"])

    def test_426(self):
        api, uhr = neue_api(min_client_schema=2)
        uhr.ms = N
        st, j, _ = rufe(api, "POST", "/api/v1/devices", dict(DEV, user_schema=1))
        self.assertEqual((st, j["code"], j["min_client_schema"]), (426, "app_aktualisieren", 2))
        rufe(api, "POST", "/api/v1/devices", dict(DEV, user_schema=2))
        st, j, _ = rufe(api, "POST", "/api/v1/sync", {"device_id": "g1", "user_schema": 1, "cursor": 0, "changes": []})
        self.assertEqual(st, 426)

    def test_epoche_und_reset(self):
        sync(self.api, [aend("settings", "einheit", wert="lb")])
        st, j, _ = sync(self.api, cursor=99)
        self.assertTrue(j.get("reset"))
        self.assertEqual(len(j["changes"]), 2)  # ab 0
        st, j, _ = sync(self.api, cursor=1, epoch=None)  # Cursor ohne Epoche: nicht prüfbar → ab 0
        self.assertTrue(j.get("reset"))
        self.assertEqual(len(j["changes"]), 2)
        self.assertNotIn("reset", sync(self.api, cursor=0, epoch=None)[1])  # Erstsync
        st, j, _ = sync(self.api, cursor=1, epoch="deadbeef")
        self.assertTrue(j.get("reset"))
        e = self.api.speicher.epoch
        st, j, _ = sync(self.api, cursor=1, epoch=e)
        self.assertNotIn("reset", j)

    def test_geraete_zeile_ruhig_und_geschuetzt(self):
        st, j, _ = sync(self.api)
        c0 = j["cursor"]
        for _ in range(5):
            self.assertEqual(sync(self.api, cursor=c0)[1]["changes"], [])
        self.uhr.ms += 10 * 60_000
        st, j, _ = sync(self.api, cursor=c0)
        self.assertEqual([c["tbl"] for c in j["changes"]], ["geraete"])  # zuletzt_sync_am aktualisiert
        # Clients dürfen `geraete` nicht schreiben
        st, j, _ = sync(self.api, [{"tbl": "geraete", "id": "g1", "f": {"name": ["Hacker", hlc(N + 10 * 60_000, 99)]}}])
        self.assertEqual(j["rejected"][0]["code"], "nur_server")

    def test_grenzen_der_felder(self):
        for body in ({"device_id": "g1", "user_schema": 0}, {"device_id": "g1", "user_schema": 1, "cursor": -1},
                     {"device_id": "g1", "user_schema": 1, "limit": 5001}, {"device_id": "g 1", "user_schema": 1},
                     {"device_id": "g1", "user_schema": True}, {"device_id": "g1", "user_schema": 1, "changes": "x"},
                     {"device_id": "g1", "user_schema": 1, "epoch": "../../x"}, [], {"user_schema": 1}):
            st, j, _ = rufe(self.api, "POST", "/api/v1/sync", body)
            self.assertEqual(st, 400, body)
        st, j, _ = sync(self.api, [aend("settings", "einheit", wert="lb")] * 5001)
        self.assertEqual(st, 400)

    def test_rate_limit_je_geraet(self):
        uhr = Uhr(0)
        sp = Zeilenspeicher(":memory:", self.api.speicher.tabellen, jetzt=Uhr(N))
        api = Api(sp, Konfig(vertraue_headern=True), uhr=lambda: uhr.ms)
        registriere(api)
        registriere(api, "g2")
        for i in range(60):
            self.assertEqual(sync(api)[0], 200, i)
        st, j, a = sync(api)
        self.assertEqual((st, j["code"]), (429, "rate_limit"))
        self.assertGreaterEqual(int(a.header["Retry-After"]), 1)
        uhr.ms += 61
        self.assertEqual(sync(api)[0], 200)

    def test_rate_limit_pro_nutzer_gegen_geraete_rotation(self):
        uhr = Uhr(0)
        sp = Zeilenspeicher(":memory:", self.api.speicher.tabellen, jetzt=Uhr(N))
        api = Api(sp, Konfig(vertraue_headern=True), uhr=lambda: uhr.ms)
        codes = set()
        for i in range(700):
            st, j, _ = rufe(api, "POST", "/api/v1/sync", {"device_id": "rot%d" % i, "user_schema": 1, "changes": []})
            codes.add(st)
        self.assertIn(429, codes)

    def test_persistenz(self):
        with tempfile.TemporaryDirectory() as d:
            pfad = os.path.join(d, "f.db")
            api, uhr = neue_api(db=pfad)
            registriere(api)
            sync(api, [aend("settings", "einheit", wert="lb")])
            epoch, seq = api.speicher.epoch, api.speicher.seq
            api.speicher.schliessen()
            api2, _ = neue_api(db=pfad)
            self.assertEqual((api2.speicher.epoch, api2.speicher.seq, api2.speicher.zaehle_zeilen()), (epoch, seq, 2))
            api2.speicher.schliessen()

    def test_backup_wiederherstellung_neue_epoche_kein_datenverlust(self):
        """HA-Backup-Restore ersetzt /data (DB mit alter Epoche, Marke ausgenommen). Ohne neue Epoche: Gerät A (Cursor
        hinter dem wiederhergestellten seq) überspringt B's neue Zeilen und sendet seine verlorene Änderung nie erneut."""
        import shutil
        with tempfile.TemporaryDirectory() as d:
            pfad = os.path.join(d, "fitness_v1.db")
            sicherung = os.path.join(d, "sicherung.db")
            api, _ = neue_api(db=pfad)
            registriere(api, "ga")
            registriere(api, "gb")
            epoch_alt = api.speicher.epoch
            api.speicher.schliessen()
            shutil.copy(pfad, sicherung)  # Backup (Marke ist per backup_exclude nicht enthalten)
            api, _ = neue_api(db=pfad)
            self.assertEqual(api.speicher.epoch, epoch_alt)  # normaler Neustart: gleiche Epoche
            st, j, _ = sync(api, [aend("settings", "einheit", wert="lb")], geraet="ga", epoch=epoch_alt)
            cursor_a = j["cursor"]
            api.speicher.schliessen()
            # Wiederherstellung: Datenordner ersetzt, Marke fehlt
            for f in os.listdir(d):
                if f.startswith("fitness_v1.db"):
                    os.remove(os.path.join(d, f))
            shutil.copy(sicherung, pfad)
            api, _ = neue_api(db=pfad)
            self.assertNotEqual(api.speicher.epoch, epoch_alt)
            # B schreibt nach der Wiederherstellung mehrere Zeilen (seq übersteigt A's Cursor)
            for i in range(5):
                sync(api, [aend("koerperwerte", "0193a1b2-c3d4-7000-8000-00000000010%d" % i, datum="2027-01-0%d" % (i + 1))], geraet="gb")
            self.assertGreater(api.speicher.seq, cursor_a)
            st, j, _ = sync(api, cursor=cursor_a, geraet="ga", epoch=epoch_alt)
            self.assertTrue(j.get("reset"))  # A holt alles ab 0 und sendet seine Zeilen erneut
            self.assertEqual(sum(1 for c in j["changes"] if c["tbl"] == "koerperwerte"), 5)
            api.speicher.schliessen()

    def test_marke_erkennt_aeltere_db_auch_wenn_sie_nicht_geloescht_wurde(self):
        import shutil
        with tempfile.TemporaryDirectory() as d:
            pfad = os.path.join(d, "f.db")
            api, _ = neue_api(db=pfad)
            registriere(api)
            api.speicher.schliessen()
            shutil.copy(pfad, pfad + ".alt")
            api, _ = neue_api(db=pfad)
            e = api.speicher.epoch
            sync(api, [aend("settings", "einheit", wert="lb")])
            api.speicher.schliessen()
            shutil.copy(pfad + ".alt", pfad)  # ältere DB, Marke (höherer seq) bleibt liegen
            for w in ("-wal", "-shm"):
                if os.path.exists(pfad + w):
                    os.remove(pfad + w)
            api, _ = neue_api(db=pfad)
            self.assertNotEqual(api.speicher.epoch, e)
            api.speicher.schliessen()
            api, _ = neue_api(db=pfad)  # danach wieder stabil
            self.assertEqual(api.speicher.epoch, api.speicher.epoch)
            e2 = api.speicher.epoch
            api.speicher.schliessen()
            api, _ = neue_api(db=pfad)
            self.assertEqual(api.speicher.epoch, e2)
            api.speicher.schliessen()


class ExportImportTest(unittest.TestCase):
    def test_roundtrip_und_merge(self):
        api, uhr = neue_api()
        uhr.ms = N
        registriere(api)
        sync(api, [aend("settings", "einheit", wert="lb"), aend("workouts", U1, status="aktiv", gestartet_am=1, datum="2027-01-01", zeitzone="Europe/Berlin")])
        st, sicherung, a = rufe(api, "GET", "/api/v1/export")
        self.assertEqual(st, 200)
        self.assertIn("attachment", a.header["Content-Disposition"])
        neu, uhr2 = neue_api()
        uhr2.ms = N
        # lokal neuerer Wert bleibt erhalten (Import = Merge)
        registriere(neu)
        sync(neu, [{"tbl": "settings", "id": "einheit", "f": {"wert": ["kg", hlc(N + 50)]}, "v": 1}])
        st, j, _ = rufe(neu, "POST", "/api/v1/import", sicherung)
        self.assertEqual(st, 200)
        zeilen = {(r["tbl"], r["id"]): r for r in neu.speicher.alle_zeilen()}
        self.assertEqual(zeilen[("settings", "einheit")]["data"]["wert"], "kg")
        self.assertIn(("workouts", U1), zeilen)

    def test_import_validiert(self):
        api, uhr = neue_api()
        uhr.ms = N
        bad = {"format": 1, "rows": [{"tbl": "beschwerden", "id": U1, "data": {"notiz": "Freitext"}, "hlc": {"notiz": hlc(N)}, "v": 1},
                                     {"tbl": "gibts", "id": "x", "data": {}, "hlc": {}, "v": 1}, "mist"]}
        st, j, _ = rufe(api, "POST", "/api/v1/import", bad)
        self.assertEqual((st, j["applied"], j["rejected_count"]), (200, 0, 3))
        self.assertEqual(rufe(api, "POST", "/api/v1/import", {"format": 2, "rows": []})[0], 400)
        self.assertEqual(api.speicher.zaehle_zeilen(), 0)


class Konvergenz(unittest.TestCase):
    def test_reihenfolge_unabhaengig(self):
        """Dieselben Änderungen in zufälliger Reihenfolge/mit Duplikaten ergeben denselben Serverstand."""
        for seed in range(25):
            rnd = random.Random(seed)
            aenderungen = []
            for i in range(40):
                g = rnd.choice(["aaaaaaaa", "bbbbbbbb", "cccccccc"])
                zeile = "0193a1b2-c3d4-7000-8000-00000000000%d" % rnd.randint(1, 3)
                feld = rnd.choice(["status", "datum", "notiz", "name"])
                wert = {"status": rnd.choice(["aktiv", "beendet"]), "datum": "2027-01-0%d" % rnd.randint(1, 9), "notiz": "n%d" % rnd.randint(0, 3),
                        "name": rnd.choice(["A", "B"])}[feld]
                aenderungen.append({"tbl": "workouts", "id": zeile, "f": {feld: [wert, hlc(N - rnd.randint(0, 5), rnd.randint(0, 2), g)]}, "v": 1})
            staende = []
            for variante in range(3):
                api, uhr = neue_api()
                uhr.ms = N
                registriere(api)
                l = list(aenderungen) + rnd.sample(aenderungen, 10)
                rnd.shuffle(l)
                for i in range(0, len(l), 7):
                    sync(api, l[i:i + 7])
                staende.append(sorted(((r["tbl"], r["id"], json.dumps(r["data"], sort_keys=True), json.dumps(r["hlc"], sort_keys=True)) for r in api.speicher.alle_zeilen() if r["tbl"] != "geraete")))
            self.assertEqual(staende[0], staende[1])
            self.assertEqual(staende[0], staende[2])


class HttpGrenzenTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.api, cls.uhr = neue_api()
        cls.uhr.ms = N
        registriere(cls.api)
        cls.h = HttpServer(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.h.schliessen()

    def sync_roh(self, roh, ctype="application/json", headers=None):
        return self.h.anfrage("POST", "/api/v1/sync", roh=roh, ctype=ctype, headers=dict(ADMIN, **(headers or {})))

    def test_normal(self):
        st, j, h = self.h.anfrage("POST", "/api/v1/sync", {"device_id": "g1", "user_schema": 1, "changes": []}, headers=ADMIN)
        self.assertEqual(st, 200)
        self.assertEqual(h["Cache-Control"], "no-store")
        self.assertEqual(h["X-Content-Type-Options"], "nosniff")

    def test_zu_grosse_anfrage_413(self):
        gross = b'{"device_id":"g1","user_schema":1,"changes":[],"x":"' + b"a" * (5 * 1024 * 1024) + b'"}'
        st, j, _ = self.sync_roh(gross)
        self.assertEqual((st, j["code"]), (413, "zu_gross"))
        # Server bleibt benutzbar
        self.assertEqual(self.sync_roh(b'{"device_id":"g1","user_schema":1}')[0], 200)

    def test_riesige_content_length_ohne_body(self):
        s = socket.create_connection(("127.0.0.1", self.h.port), timeout=5)
        kopf = "POST /api/v1/sync HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 99999999999\r\n" + \
               "".join("%s: %s\r\n" % kv for kv in ADMIN.items()) + "\r\n"
        s.sendall(kopf.encode())
        antwort = s.recv(4096)
        s.close()
        self.assertIn(b" 413 ", antwort.split(b"\r\n")[0])

    def test_chunked_und_ohne_laenge(self):
        s = socket.create_connection(("127.0.0.1", self.h.port), timeout=5)
        kopf = "POST /api/v1/sync HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n" + \
               "".join("%s: %s\r\n" % kv for kv in ADMIN.items()) + "\r\n2\r\n{}\r\n0\r\n\r\n"
        s.sendall(kopf.encode())
        self.assertIn(b" 411 ", s.recv(4096).split(b"\r\n")[0])
        s.close()
        s = socket.create_connection(("127.0.0.1", self.h.port), timeout=5)
        s.sendall(("POST /api/v1/sync HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\n" + "".join("%s: %s\r\n" % kv for kv in ADMIN.items()) + "\r\n").encode())
        self.assertIn(b" 411 ", s.recv(4096).split(b"\r\n")[0])
        s.close()

    def test_content_length_nur_ascii_ziffern(self):
        s = socket.create_connection(("127.0.0.1", self.h.port), timeout=5)
        kopf = "POST /api/v1/sync HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: \xb2\r\n" + \
               "".join("%s: %s\r\n" % kv for kv in ADMIN.items()) + "\r\n"
        s.sendall(kopf.encode("latin-1"))
        antwort = s.recv(4096)
        s.close()
        self.assertIn(b" 400 ", antwort.split(b"\r\n")[0])

    def test_interner_fehler_ohne_details(self):
        import contextlib
        import io
        from unittest import mock
        err = io.StringIO()
        with mock.patch.object(self.api.speicher, "synchronisiere", side_effect=ValueError("GEHEIM-nutzdaten")), \
                contextlib.redirect_stderr(err):
            st, j, _ = self.h.anfrage("POST", "/api/v1/sync", {"device_id": "g1", "user_schema": 1, "changes": []}, headers=ADMIN)
        self.assertEqual((st, j["code"]), (500, "intern"))
        self.assertNotIn("GEHEIM", json.dumps(j) + err.getvalue())
        self.assertIn("ValueError", err.getvalue())

    def test_doppelte_nutzer_header_403(self):
        s = socket.create_connection(("127.0.0.1", self.h.port), timeout=5)
        kopf = "GET /api/v1/export HTTP/1.1\r\nHost: x\r\nX-Remote-User-Id: fremd\r\n" + \
               "".join("%s: %s\r\n" % kv for kv in ADMIN.items()) + "\r\n"
        s.sendall(kopf.encode())
        antwort = b""
        while b"nutzer_ungueltig" not in antwort:
            d = s.recv(65536)
            if not d:
                break
            antwort += d
        s.close()
        self.assertIn(b" 403 ", antwort.split(b"\r\n")[0])
        self.assertIn(b"nutzer_ungueltig", antwort)

    def test_inhaltstyp(self):
        self.assertEqual(self.sync_roh(b"{}", ctype="text/plain")[0], 415)
        self.assertEqual(self.sync_roh(b"{}", ctype="application/json; charset=utf-8")[0], 400)  # {} ohne device_id, aber Typ ok

    def test_kaputtes_json(self):
        tief = b"[" * 100_000 + b"]" * 100_000
        for roh in (b"{", b"\xff\xfe", b'{"a":1,"a":2}', b'{"device_id":"g1","user_schema":NaN}', b'{"x":9007199254740993}', tief,
                    b'{"device_id":"g1","user_schema":1,"changes":[],"t":' + b"[" * 9 + b"]" * 9 + b"}"):
            st, j, _ = self.sync_roh(roh)
            self.assertEqual((st, j["code"]), (400, "json"), roh[:30])

    def test_json_tiefe_8_erlaubt(self):
        # plan_eintraege.saetze[].ziel erreicht Tiefe 8 und muss durchgehen
        c = {"tbl": "plan_eintraege", "id": U2, "f": {"saetze": [[{"typ": "arbeit", "ziel": {"wdh_min": 8}}], hlc(N)]}, "v": 1}
        st, j, _ = self.h.anfrage("POST", "/api/v1/sync", {"device_id": "g1", "user_schema": 1, "changes": [c]}, headers=ADMIN)
        self.assertEqual(st, 200)
        self.assertEqual(j["rejected"], [], j["rejected"])

    def test_unbekannte_pfade_und_methoden(self):
        for p in ("/api/v1/gibtsnicht", "/api/v1/../v1/sync", "/api/v1/sync/", "/api/v2/sync", "/api/"):
            self.assertEqual(self.h.anfrage("GET", p, headers=ADMIN)[0], 404, p)
        self.assertEqual(self.h.anfrage("GET", "/api/v1/sync", headers=ADMIN)[0], 405)
        self.assertEqual(self.h.anfrage("DELETE", "/api/v1/sync", headers=ADMIN)[0], 405)
        self.assertEqual(self.h.anfrage("PUT", "/api/v1/sync", {}, headers=ADMIN)[0], 405)


class InhaltPfadTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.content = os.path.join(self.tmp.name, "content")
        os.makedirs(os.path.join(self.content, "sub"))
        with open(os.path.join(self.content, "a.json"), "w") as f:
            f.write('{"a":1}')
        with open(os.path.join(self.content, "sub", "b.bin"), "wb") as f:
            f.write(b"BIN")
        with open(os.path.join(self.tmp.name, "geheim.txt"), "w") as f:
            f.write("GEHEIM")
        os.symlink(os.path.join(self.tmp.name, "geheim.txt"), os.path.join(self.content, "link.txt"))
        self.sha_a = "a" * 64
        self.sha_b = "b" * 64
        self.sha_l = "c" * 64
        man = {"content_version": "2026.12.09-1", "dateien": [{"pfad": "a.json", "sha256": self.sha_a}, {"pfad": "sub/b.bin", "sha256": self.sha_b},
                                                             {"pfad": "../geheim.txt", "sha256": "d" * 64}, {"pfad": "link.txt", "sha256": self.sha_l},
                                                             {"pfad": "/etc/passwd", "sha256": "e" * 64}]}
        with open(os.path.join(self.content, "manifest.json"), "w") as f:
            json.dump(man, f)
        self.api, _ = neue_api(content_dir=self.content)

    def tearDown(self):
        self.tmp.cleanup()

    def test_manifest_und_datei(self):
        self.assertEqual(rufe(self.api, "GET", "/api/v1/content/manifest")[1]["content_version"], "2026.12.09-1")
        self.assertEqual(rufe(self.api, "GET", "/api/v1/info")[1]["content_version"], "2026.12.09-1")
        st, _, a = rufe(self.api, "GET", "/api/v1/content/file?pfad=sub/b.bin&sha=" + self.sha_b)
        self.assertEqual((st, a.roh), (200, b"BIN"))
        self.assertIn("immutable", a.header["Cache-Control"])

    def test_pfadausbruch(self):
        schlecht = ["../geheim.txt", "..%2fgeheim.txt", "/etc/passwd", "sub/../../geheim.txt", "link.txt", "sub\\..\\..\\geheim.txt",
                    "a.json%00.png", "sub/", "", "manifest.json", "%2e%2e/geheim.txt", "....//geheim.txt"]
        for p in schlecht:
            for sha in (self.sha_a, self.sha_l, "d" * 64, "e" * 64, "f" * 64):
                st, j, a = rufe(self.api, "GET", "/api/v1/content/file?pfad=%s&sha=%s" % (p, sha))
                self.assertEqual(st, 404, (p, sha))
                self.assertIsNone(a.roh)
        # richtiger Pfad, falscher sha
        self.assertEqual(rufe(self.api, "GET", "/api/v1/content/file?pfad=a.json&sha=" + self.sha_b)[0], 404)
        self.assertEqual(rufe(self.api, "GET", "/api/v1/content/file?pfad=a.json&sha=xyz")[0], 404)
        self.assertEqual(rufe(self.api, "GET", "/api/v1/content/file")[0], 404)
        st, j, _ = rufe(self.api, "GET", "/api/v1/content/file?" + "&".join("x%d=1" % i for i in range(20)))
        self.assertEqual((st, j["code"]), (400, "form"))  # zu viele Felder: kein interner Fehler

    def test_ohne_inhalt(self):
        api, _ = neue_api()
        self.assertEqual(rufe(api, "GET", "/api/v1/content/manifest")[0], 404)
        self.assertEqual(rufe(api, "GET", "/api/v1/info")[1]["content_version"], None)


if __name__ == "__main__":
    unittest.main()
