"""Vertragstests: gemeinsame Fixtures aus schema/vertrag/ (dieselben Dateien prüft web/core/tests/sync-vertrag.test.ts)."""
import copy
import json
import os
import tempfile
import unittest

from helfer import lade_vertrag, neue_api, rufe, tabellen
from fitsync.jsonutil import kanonisch
from fitsync.speicher import merge_change


class KanonischTest(unittest.TestCase):
    def test_fixtures(self):
        for f in lade_vertrag("canonical.json")["faelle"]:
            self.assertEqual(kanonisch(f["wert"]), f["erwartet"], f["wert"])


class MergeTest(unittest.TestCase):
    def test_fixtures(self):
        for f in lade_vertrag("merge.json")["faelle"]:
            ch = f["change"]
            felder = {k: (w, h) for k, (w, h) in ch["f"].items()}
            if f["start"] is None:
                row = {"data": {}, "hlc": {}, "v": ch.get("v", 1)}
            else:
                row = copy.deepcopy(f["start"])
            n = merge_change(row, felder, ch.get("v"))
            e = f["erwartet"]
            self.assertEqual((row["data"], row["hlc"], row["v"]), (e["data"], e["hlc"], e["v"]), f["name"])
            self.assertEqual(n, f["geaendert"], f["name"])
            # Idempotenz
            self.assertEqual(merge_change(row, felder, ch.get("v")), 0, f["name"])


class ValidierungTest(unittest.TestCase):
    def test_fixtures(self):
        t = tabellen()
        for c in lade_vertrag("validierung.json")["faelle"]:
            ergebnis = None
            if not t.id_ok(c["tbl"], c["id"]):
                ergebnis = "id"
            else:
                for k, v in c["felder"].items():
                    r = t.pruefe_feld(c["tbl"], c["id"], k, v)
                    if r:
                        ergebnis = r[0]
                        break
            self.assertEqual(ergebnis, None if c["ok"] else c["python_code"], c["name"])


class SzenarienTest(unittest.TestCase):
    """Jeder Schritt der Szenarien muss die festgehaltene Antwort des Servers ergeben (feste Serverzeit)."""

    def test_szenarien(self):
        doc = lade_vertrag("sync_szenarien.json")
        for s in doc["szenarien"]:
            api, uhr = neue_api(min_client_schema=s["server"].get("min_client_schema"))
            uhr.ms = doc["now_ms"]
            epoch = api.speicher.epoch

            def mit_epoch(o):
                return json.loads(json.dumps(o).replace("<epoch>", epoch))

            for v in s["vorher"]:
                st, j, _ = rufe(api, "POST", v["pfad"], mit_epoch(v["request"]))
                self.assertEqual(st, 200, s["name"])
            if s["server"].get("rueckspruch"):
                # Echter Rücksprung auf eine Sicherung des eben aufgebauten Stands (neue Epoche)
                with tempfile.TemporaryDirectory() as d:
                    api.speicher.sichere_nach(os.path.join(d, "s.db"))
                    api.speicher.stelle_wieder_her(os.path.join(d, "s.db"))
                epoch = api.speicher.epoch
            for i, schritt in enumerate(s["schritte"]):
                st, j, _ = rufe(api, "POST", schritt["pfad"], mit_epoch(schritt["request"]))
                j = json.loads(json.dumps(j).replace(epoch, "<epoch>"))
                self.assertEqual(st, schritt["status"], "%s Schritt %d" % (s["name"], i))
                self.assertEqual(j, schritt["antwort"], "%s Schritt %d" % (s["name"], i))


if __name__ == "__main__":
    unittest.main()
