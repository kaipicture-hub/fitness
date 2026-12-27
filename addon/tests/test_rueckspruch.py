"""Echter Rücksprung (Wiederherstellen im Panel): Geräte verwerfen ihren Stand, der Server gilt (out/review/rueckspruch)."""
import os
import tempfile
import unittest

from helfer import Uhr, rufe, tabellen
from fitsync.api import Api
from fitsync.sicherung import Sicherungen
from fitsync.speicher import CODE_RUECKSPRUCH, Zeilenspeicher
from fitsync.zugriff import Konfig

N = 1_800_000_000_000
DEV = {"name": "Handy", "plattform": "android", "app_version": "1.0.0", "user_schema": 1}


def hlc(ms, z=0, g="aaaaaaaa"):
    return "%012x-%04x-%s" % (ms, z, g)


def aend(tbl, id_, ms, **felder):
    return {"tbl": tbl, "id": id_, "f": {k: [v, hlc(ms, i)] for i, (k, v) in enumerate(felder.items())}, "v": 1}


class Geraet:
    """Minimaler Client wie TS/Kotlin: merkt Cursor + Epoche; `verwirf()` = alter Stand weg, Neustart mit epoch=null/cursor=0."""

    def __init__(self, api, gid):
        self.api, self.gid, self.cursor, self.epoch = api, gid, 0, None
        st, _, _ = rufe(api, "POST", "/api/v1/devices", dict(DEV, device_id=gid))
        assert st == 200

    def sync(self, changes=()):
        st, j, _ = rufe(self.api, "POST", "/api/v1/sync", {"device_id": self.gid, "user_schema": 1, "cursor": self.cursor,
                                                           "limit": 2000, "epoch": self.epoch, "changes": list(changes)})
        assert st == 200, j
        if not j.get("verwerfen"):
            self.cursor, self.epoch = j["cursor"], j["epoch"]
        return j

    def verwirf(self):
        self.cursor, self.epoch = 0, None


def daten(api):
    return {(r["tbl"], r["id"]): r["data"] for r in api.speicher.alle_zeilen() if r["tbl"] != "geraete"}


class RueckspruchTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.uhr = Uhr()
        sp = Zeilenspeicher(os.path.join(self.tmp.name, "fitness_v1.db"), tabellen(), jetzt=self.uhr)
        self.api = Api(sp, Konfig(vertraue_headern=True), "t", sicherungen=Sicherungen(os.path.join(self.tmp.name, "b"), sp))
        self.a, self.b = Geraet(self.api, "ga"), Geraet(self.api, "gb")

    def tearDown(self):
        self.tmp.cleanup()

    def restore(self, name, **extra):
        st, j, _ = rufe(self.api, "POST", "/api/v1/backups/restore", {"name": name, **extra})
        self.assertEqual(st, 200, j)
        return j

    def sicherung(self):
        st, j, _ = rufe(self.api, "POST", "/api/v1/backups")
        self.assertEqual(st, 201)
        return j["name"]

    def test_rueckspruch_aenderungen_und_loeschungen_kommen_nicht_zurueck(self):
        self.a.sync([aend("settings", "einheit", N, wert="kg"), aend("settings", "wochenziel", N, wert=3)])
        self.b.sync()
        name = self.sicherung()
        stand = daten(self.api)
        # Nach der Sicherung: A ändert, B löscht (beide bestätigt), A hat zusätzlich noch Ungesendetes
        self.uhr.ms += 1000
        self.a.sync([aend("settings", "einheit", N + 1000, wert="lb")])
        self.b.sync([aend("settings", "wochenziel", N + 1000, geloescht=True)])
        self.assertNotEqual(daten(self.api), stand)
        j = self.restore(name)
        self.assertEqual(j["modus"], "rueckspruch")
        self.assertEqual(daten(self.api), stand)
        # A kommt mit alter Epoche und ungesendeter Änderung: nichts wird angewendet, Antwort verlangt Verwerfen
        r = self.a.sync([aend("settings", "einheit", N + 2000, wert="lb")])
        self.assertTrue(r["verwerfen"])
        self.assertTrue(r["reset"])
        self.assertEqual((r["applied"], r["changes"], r["cursor"]), (0, [], 0))
        self.assertEqual([x["code"] for x in r["rejected"]], [CODE_RUECKSPRUCH])
        self.assertEqual(r["rueckspruch"]["sicherung_s"] is not None, True)
        self.assertEqual(daten(self.api), stand)
        # A verwirft und holt den Serverstand; danach gelten seine Änderungen wieder
        self.a.verwirf()
        r = self.a.sync()
        self.assertNotIn("verwerfen", r)
        self.assertNotIn("reset", r)
        geholt = {(c["tbl"], c["id"]): {k: v[0] for k, v in c["f"].items()} for c in r["changes"] if c["tbl"] != "geraete"}
        self.assertEqual(geholt, stand)
        # B (alte Epoche) ebenso: seine Löschung kommt nicht zurück
        r = self.b.sync([aend("settings", "wochenziel", N + 3000, geloescht=True)])
        self.assertTrue(r["verwerfen"])
        self.assertEqual(daten(self.api), stand)
        self.b.verwirf()
        self.assertNotIn("verwerfen", self.b.sync())
        # Neue Änderungen nach dem Rücksprung werden normal übernommen und verteilt
        self.uhr.ms += 5000
        r = self.a.sync([aend("settings", "einheit", N + 9000, wert="lb")])
        self.assertEqual((r["applied"], r["rejected"]), (1, []))
        r = self.b.sync()
        self.assertIn(("settings", "einheit"), {(c["tbl"], c["id"]) for c in r["changes"]})

    def test_alter_client_ohne_verwerfen_kann_rueckspruch_nicht_aufheben(self):
        """Client kennt `verwerfen` nicht (heutiger Stand): übernimmt Epoche, sendet nach `reset` alles erneut – wird abgelehnt."""
        self.a.sync([aend("settings", "einheit", N, wert="kg")])
        name = self.sicherung()
        self.a.sync([aend("settings", "einheit", N + 1000, wert="lb")])
        self.restore(name)
        st, j, _ = rufe(self.api, "POST", "/api/v1/sync", {"device_id": "ga", "user_schema": 1, "cursor": self.a.cursor, "limit": 2000,
                                                          "epoch": self.a.epoch, "changes": []})
        self.assertTrue(j["reset"])
        # Repush mit neuer Epoche ab Cursor 0 (wie der alte TS-Client)
        st, j, _ = rufe(self.api, "POST", "/api/v1/sync", {"device_id": "ga", "user_schema": 1, "cursor": 0, "limit": 2000,
                                                          "epoch": j["epoch"], "changes": [aend("settings", "einheit", N + 1000, wert="lb")]})
        self.assertEqual(st, 200)
        self.assertNotIn("reset", j)  # kein Reset-Kreislauf
        self.assertTrue(j["verwerfen"])
        self.assertEqual([x["code"] for x in j["rejected"]], [CODE_RUECKSPRUCH])  # sichtbar als „Nicht synchronisiert“
        self.assertGreater(len(j["changes"]), 0)  # Serverstand kommt normal an
        self.assertEqual(daten(self.api)[("settings", "einheit")]["wert"], "kg")

    def test_neues_geraet_nach_rueckspruch_normal(self):
        name = self.sicherung()
        self.restore(name)
        c = Geraet(self.api, "gc")
        r = c.sync([aend("settings", "einheit", N + 10, wert="lb")])
        self.assertNotIn("verwerfen", r)
        self.assertEqual(r["applied"], 1)

    def test_modus_auffuellen_wie_bisher(self):
        self.a.sync([aend("settings", "einheit", N, wert="kg")])
        name = self.sicherung()
        self.a.sync([aend("settings", "einheit", N + 1000, wert="lb")])
        self.assertEqual(self.restore(name, modus="auffuellen")["modus"], "auffuellen")
        r = self.a.sync([aend("settings", "einheit", N + 1000, wert="lb")])
        self.assertTrue(r["reset"])
        self.assertNotIn("verwerfen", r)
        self.assertEqual(r["applied"], 1)  # Gerät füllt den Server wieder auf
        st, _, _ = rufe(self.api, "POST", "/api/v1/backups/restore", {"name": name, "modus": "egal"})
        self.assertEqual(st, 400)

    def test_ha_restore_neue_epoche_beendet_rueckspruch(self):
        """Ersetzte DB (fehlende Marke) = Server verloren: Geräte füllen auf, auch wenn vorher ein Rücksprung lief."""
        name = self.sicherung()
        self.restore(name)
        self.assertIsNotNone(self.api.speicher.rueckspruch())
        pfad = os.path.join(self.tmp.name, "fitness_v1.db")
        self.api.speicher.schliessen()
        os.remove(pfad + ".marke")
        sp2 = Zeilenspeicher(pfad, tabellen(), jetzt=self.uhr)
        self.assertIsNone(sp2.rueckspruch())
        r = sp2.synchronisiere(1, 5, 100, [aend("settings", "einheit", N + 1, wert="lb")], "0000", "ga")
        self.assertTrue(r["reset"])
        self.assertNotIn("verwerfen", r)
        self.assertEqual(r["applied"], 1)
        sp2.schliessen()

    def test_rueckspruch_ueberlebt_neustart_und_info_meldet_ihn(self):
        name = self.sicherung()
        self.restore(name)
        st, j, _ = rufe(self.api, "GET", "/api/v1/info")
        self.assertIn("rueckspruch", j)
        pfad = os.path.join(self.tmp.name, "fitness_v1.db")
        self.api.speicher.schliessen()
        sp2 = Zeilenspeicher(pfad, tabellen(), jetzt=self.uhr)
        self.assertIsNotNone(sp2.rueckspruch())
        r = sp2.synchronisiere(1, 3, 100, [], "00ff", "ga")
        self.assertTrue(r["verwerfen"])
        sp2.schliessen()

    def test_restore_aus_alter_sicherung_ohne_tabelle(self):
        """Sicherung eines älteren Add-ons hat keine Tabelle rueckspruch_ok: Wiederherstellen legt sie an."""
        import sqlite3
        name = self.sicherung()
        pfad = os.path.join(self.tmp.name, "b", name)
        c = sqlite3.connect(pfad)
        c.execute("DROP TABLE rueckspruch_ok")
        c.commit()
        c.close()
        self.restore(name)
        self.a.verwirf()
        self.assertNotIn("verwerfen", self.a.sync())


if __name__ == "__main__":
    unittest.main()
