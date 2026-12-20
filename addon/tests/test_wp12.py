"""WP12: Zugriff (gefälschte Header), Migration v0.3 -> v1, Sicherungen/Wiederherstellung, Sensoren, Konfiguration."""
import hashlib
import json
import os
import sqlite3
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import alt_db  # noqa: E402
from helfer import ADDON, TABLES, Uhr, neue_api, rufe, tabellen  # noqa: E402

from fitsync import migration, sensoren  # noqa: E402
from fitsync.api import Api  # noqa: E402
from fitsync.sicherung import Sicherungen  # noqa: E402
from fitsync.speicher import Abgelehnt, Zeilenspeicher  # noqa: E402
from fitsync.zugriff import INGRESS_IP, Konfig  # noqa: E402

BESITZER = {"X-Remote-User-Id": "u-besitzer", "X-Remote-User-Name": "b", "X-Remote-User-Groups": "system-admin"}
FREMD = {"X-Remote-User-Id": "u-fremd", "X-Remote-User-Name": "f", "X-Remote-User-Groups": "system-users"}
ADMIN_ANDERER = {"X-Remote-User-Id": "u-admin2", "X-Remote-User-Name": "a", "X-Remote-User-Groups": "system-admin"}


def hlc(ms, geraet="aaaaaaaa"):
    return "%012x-0000-%s" % (ms, geraet)


def sha(pfad):
    with open(pfad, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def inhalt(sp):
    """Vergleichbarer Zeilenbestand (ohne seq)."""
    return {(r["tbl"], r["id"]): (r["data"], r["hlc"]) for r in sp.alle_zeilen()}


class ZugriffTest(unittest.TestCase):
    def api(self, besitzer):
        return neue_api(konfig=Konfig(besitzer=besitzer))[0]  # vertraue_headern=False wie im Betrieb

    def test_header_von_fremder_ip_wird_ignoriert(self):
        a = self.api(["u-besitzer"])
        for pfad in ("/api/v1/whoami", "/api/v1/info", "/api/v1/export"):
            st, _, _ = rufe(a, "GET", pfad, headers=BESITZER, ip="192.168.1.50")
            self.assertEqual(st, 403, pfad)
        st, d, _ = rufe(a, "GET", "/api/v1/whoami", headers=BESITZER, ip=INGRESS_IP)
        self.assertEqual((st, d["besitzer_ok"]), (200, True))

    def test_nur_besitzer_wenn_konfiguriert_sonst_nur_admins(self):
        a = self.api(["u-besitzer"])
        self.assertEqual(rufe(a, "GET", "/api/v1/export", headers=ADMIN_ANDERER, ip=INGRESS_IP)[0], 403)
        self.assertEqual(rufe(a, "GET", "/api/v1/export", headers=FREMD, ip=INGRESS_IP)[0], 403)
        self.assertEqual(rufe(a, "GET", "/api/v1/export", headers=BESITZER, ip=INGRESS_IP)[0], 200)
        b = self.api([])
        self.assertEqual(rufe(b, "GET", "/api/v1/export", headers=ADMIN_ANDERER, ip=INGRESS_IP)[0], 200)
        self.assertEqual(rufe(b, "GET", "/api/v1/export", headers=FREMD, ip=INGRESS_IP)[0], 403)
        self.assertEqual(rufe(b, "GET", "/api/v1/export", headers={}, ip=INGRESS_IP)[0], 403)

    def test_gruppenheader_zusatz_ohne_id_und_doppelte_header(self):
        a = self.api(["u-besitzer"])
        # Fälschung über Gruppen: besitzer gesetzt -> Gruppe system-admin allein reicht nicht
        self.assertEqual(rufe(a, "GET", "/api/v1/export", headers={"X-Remote-User-Id": "u-fremd",
                                                                   "X-Remote-User-Groups": "system-admin"}, ip=INGRESS_IP)[0], 403)
        self.assertEqual(rufe(a, "GET", "/api/v1/export", headers={"X-Remote-User-Groups": "system-admin"}, ip=INGRESS_IP)[0], 403)

    def test_backup_endpunkte_nur_besitzer_ueber_ingress(self):
        with tempfile.TemporaryDirectory() as d:
            a = Api(Zeilenspeicher(os.path.join(d, "v1.db"), tabellen(), jetzt=Uhr()), Konfig(besitzer=["u-besitzer"]), "t",
                    sicherungen=None)
            a.sicherungen = Sicherungen(os.path.join(d, "backups"), a.speicher)
            self.assertEqual(rufe(a, "GET", "/api/v1/backups", headers=FREMD, ip=INGRESS_IP)[0], 403)
            self.assertEqual(rufe(a, "GET", "/api/v1/backups", headers=BESITZER, ip="10.0.0.9")[0], 403)
            self.assertEqual(rufe(a, "POST", "/api/v1/backups", headers=BESITZER, ip=INGRESS_IP)[0], 201)
            st, liste, _ = rufe(a, "GET", "/api/v1/backups", headers=BESITZER, ip=INGRESS_IP)
            self.assertEqual((st, len(liste["sicherungen"])), (200, 1))
            for name in ("../../etc/passwd", "fitness_20260101T000000Z_auto.db/../x", None, 5):
                self.assertEqual(rufe(a, "POST", "/api/v1/backups/restore", {"name": name}, headers=BESITZER, ip=INGRESS_IP)[0], 400, name)
            self.assertEqual(rufe(a, "POST", "/api/v1/backups/restore", {"name": "fitness_20200101T000000Z_auto.db"},
                                  headers=BESITZER, ip=INGRESS_IP)[0], 404)
            # Geräteschlüssel dürfen nicht an die Sicherungen
            k = a.speicher.neuer_geraeteschluessel("tel")
            st, _, _ = rufe(a, "GET", "/api/v1/backups", headers={"Authorization": "Bearer " + k["key"]}, modus="geraet")
            self.assertEqual(st, 403)

    def test_optionen_besitzer_und_uebernahme_alter_option(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "options.json")

            def konfig(opt):
                with open(p, "w") as f:
                    json.dump(opt, f)
                return Konfig.aus_umgebung({"FITNESS_OPTIONS": p})
            self.assertEqual(konfig({"besitzer": ["u-1"], "erlaubte_nutzer_ids": ["u-9"]}).besitzer, {"u-1"})
            self.assertEqual(konfig({"besitzer": [], "erlaubte_nutzer_ids": ["u-9"]}).besitzer, {"u-9"})
            self.assertEqual(konfig({"besitzer": [], "erlaubte_nutzer_ids": []}).besitzer, frozenset())
            self.assertEqual(Konfig.aus_umgebung({"FITNESS_OPTIONS": os.path.join(d, "fehlt.json")}).besitzer, frozenset())


class MigrationTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.d = self.tmp.name
        self.alt = os.path.join(self.d, "fitness.db")
        alt_db.realistisch(self.alt)
        self.uhr = Uhr()

    def tearDown(self):
        self.tmp.cleanup()

    def neu(self, name="v1.db"):
        sp = Zeilenspeicher(os.path.join(self.d, name), tabellen(), jetzt=self.uhr)
        return sp, Sicherungen(os.path.join(self.d, "backups"), sp)

    def lauf(self, sp, si, **kw):
        return migration.migriere(self.alt, sp, si, kw.pop("optionen", None), kopie_alt=os.path.join(self.d, "fitness_v03.db"), **kw)

    def zeile(self, sp, tbl, filt):
        return [r for r in sp.daten_von(tbl) if filt(r)]

    def test_unbenutzte_vorgaben_keine_eigenen_uebungen(self):
        """Kais Fall (Opus WP12): v0.3 nie benutzt, aber Katalog + automatischer wger-Import in `exercises`."""
        pfad = os.path.join(self.d, "unbenutzt.db")
        alt_db.leer(pfad)
        c = sqlite3.connect(pfad)
        c.executemany("INSERT INTO exercises(id,wger_id,name,custom) VALUES(?,?,?,0)",
                      [(i, 500000 + i, "Wger-Fremdübung %d" % i) for i in range(1, 301)]
                      + [(400, None, "Kniebeuge zur Bank (Box Squat, hohe Bank)"), (401, None, "Liegestütz")])
        c.execute("INSERT INTO settings(key,value) VALUES('wger_import_version','2')")
        c.commit()
        c.close()
        abb, b = migration.plane(pfad, tabellen())
        self.assertEqual([k for k in abb.zeilen], [])  # nichts anzulegen
        self.assertTrue(any(n.startswith("301 nie benutzte") for n in b["nicht_uebernommen"]), b["nicht_uebernommen"])
        sp, si = self.neu()
        self.assertEqual(migration.migriere(pfad, sp, si)["status"], "migriert")
        self.assertEqual(sp.zaehle_zeilen(), 0)

    def test_trockenlauf_schreibt_nichts_und_aendert_alte_db_nicht(self):
        vorher = sha(self.alt)
        ziel = os.path.join(self.d, "nicht_anlegen.db")
        self.assertEqual(migration.main(["--trocken", self.alt, "--ziel", ziel]), 0)
        self.assertEqual(migration.main([self.alt]), 0)
        self.assertEqual(vorher, sha(self.alt))
        self.assertFalse(os.path.exists(ziel))
        self.assertEqual(sorted(os.listdir(self.d)), ["fitness.db"])

    def test_zuordnung_uebungen(self):
        abb, b = migration.plane(self.alt, tabellen())
        m = {u["alt_id"]: u for u in b["uebungen"]}
        self.assertEqual((m[1]["neu_id"], m[1]["methode"]), ("liegestuetz", "kuratiert"))
        self.assertEqual(m[2]["neu_id"], "plank")
        self.assertEqual((m[3]["neu_id"], m[3]["methode"]), ("liegestuetz", "wger_id"))  # nur wger_id
        self.assertEqual((m[7]["neu_id"], m[7]["methode"]), ("face-pull", "name"))  # nur Name
        self.assertEqual(m[6]["neu_id"], "ergometer")
        self.assertEqual((m[5]["neu_id"], m[5]["methode"]), ("ab-roller-kniend", "kuratiert"))  # Opus-Korrektur
        for i in (4, 8, 9, 77):  # eigene: Erfindung, überlang, ohne Treffer, gelöscht
            self.assertTrue(m[i]["neu_id"].startswith("own-"), i)
        self.assertTrue(m[77]["verwaist"])
        self.assertEqual(sum(1 for u in b["uebungen"] if u["art"] == "katalog") + sum(1 for u in b["uebungen"] if u["art"] == "eigen"),
                         len(b["uebungen"]))
        eigen = abb.zeilen[("eigene_uebungen", m[4]["neu_id"])]
        self.assertEqual(eigen["name"], "Käsekuchen-Curl mit Äpfeln & ß")
        self.assertEqual(eigen["muscles"]["primary"], ["bizeps"])
        self.assertIn("Unbekannter Muskel", eigen["notiz"])  # nichts verwerfen
        self.assertIn("Zauberstab", eigen["notiz"])
        self.assertIn("Eigene Erfindung für Ärmchen", eigen["notiz"])
        lang = abb.zeilen[("eigene_uebungen", m[8]["neu_id"])]
        self.assertLessEqual(len(lang["name"]), 80)
        self.assertIn("X" * 120, lang["notiz"])
        self.assertEqual(abb.zeilen[("uebung_einstellungen", "liegestuetz")]["notiz"], "Ellbogen eng")
        self.assertTrue(abb.zeilen[("uebung_einstellungen", "liegestuetz")]["favorit"])

    def test_vollmigration_inhalte(self):
        sp, si = self.neu()
        b = self.lauf(sp, si)
        self.assertEqual(b["status"], "migriert")
        z = b["zaehlung"]["neu"]
        self.assertEqual((z["workouts"], z["saetze"], z["plaene"], z["plan_eintraege"]), (5, 9, 3, 6))
        w = {r["datum"] + "|" + r["status"]: r for r in sp.daten_von("workouts")}
        # 10.03. 18:30 MEZ = 17:30 UTC; 29.03. 23:30 MESZ (Zeitumstellung am Morgen) = 21:30 UTC
        w1 = [r for r in sp.daten_von("workouts") if r["datum"] == "2026-03-10"][0]
        self.assertEqual(w1["gestartet_am"], int(time.mktime(time.strptime("2026-03-10 17:30", "%Y-%m-%d %H:%M")) - time.timezone) * 1000)
        self.assertEqual((w1["status"], w1["zeitzone"], w1["notiz"]), ("beendet", "Europe/Berlin", "gut"))
        w2 = [r for r in sp.daten_von("workouts") if r["datum"] == "2026-03-29"][0]
        self.assertEqual(w2["gestartet_am"], 1774819800000)  # 2026-03-29T21:30:00Z
        self.assertEqual(w2["beendet_am"], 1774822500000)  # lokal 00:15 am 30.03. (MESZ) = 22:15Z
        self.assertEqual(sorted(r["status"] for r in sp.daten_von("workouts")), ["beendet", "beendet", "beendet", "verworfen", "verworfen"])
        # Sätze: Gewicht/Wdh/Zeit/Erledigt, gelöschte Übung bleibt erhalten
        saetze = sp.daten_von("saetze")
        self.assertEqual(sum(1 for s in saetze if s["erledigt"]), 7)
        self.assertIn({"zusatz_kg": 20.5, "wdh": 8, "erledigt": True, "tracking": "koerpergewicht_plus", "notiz": "ok"},
                      [{k: s.get(k) for k in ("zusatz_kg", "wdh", "erledigt", "tracking", "notiz")} for s in saetze])
        self.assertTrue(any(s["tracking"] == "gewicht_wdh" and s["gewicht_kg"] == 0 and s["notiz"] == "Übung wurde gelöscht" for s in saetze))
        self.assertTrue(any(s["tracking"] == "zeit_cardio" and s["zeit_s"] == 1200 for s in saetze))  # Ergometer: Katalog-Tracking
        # Plan: 3 Sätze je Eintrag, Ziel, Pause; Einheit je Plan; Ort
        pe = [r for r in sp.daten_von("plan_eintraege") if r.get("notiz") == "langsam"][0]
        self.assertEqual(len(pe["saetze"]), 4)
        self.assertEqual(pe["saetze"][0], {"typ": "arbeit", "ziel": {"wdh_min": 8, "wdh_max": 8, "gewicht_kg": 20.5}})
        self.assertEqual(pe["pause_s"], 120)
        self.assertEqual(len(sp.daten_von("plan_einheiten")), 3)
        namen = sorted(o["name"] for o in sp.daten_von("orte"))
        self.assertEqual(namen, ["Hotel „Alpenblick“", "Studio", "Zuhause"])
        self.assertEqual({o["name"]: o["art"] for o in sp.daten_von("orte")}["Studio"], "gym")
        # Kaputte Werte landen in der Notiz, nicht im Nirwana
        k = [r for r in sp.daten_von("koerperwerte") if r["datum"] == "2026-05-15"][0]
        self.assertNotIn("gewicht_kg", k)
        self.assertIn("700", k["notiz"])
        self.assertIn("Tippfehler", k["notiz"])
        pl = [r for r in sp.daten_von("plaene") if r["name"].startswith("PPP")][0]
        self.assertLessEqual(len(pl["name"]), 80)
        # Fasten: ADF mit Esstag-Start -> erster Fasttag = Start + 1, Gate bleibt offen (kein gate-Feld)
        adf = sp.daten_von("fasten_plaene")[0]
        self.assertEqual((adf["typ"], adf["gueltig_ab"], adf["adf"]), ("adf", "2026-05-01", {"start_datum": "2026-05-02", "rhythmus": 2}))
        self.assertNotIn("gate", adf)
        ft = {r["datum"]: r for r in sp.daten_von("fasten_tage")}
        self.assertEqual(sorted(ft), ["2026-05-01", "2026-05-03"])
        self.assertEqual((ft["2026-05-01"]["geschafft"], ft["2026-05-01"]["kcal"], ft["2026-05-01"]["notiz"]), (True, 480, "Tee"))
        self.assertIs(ft["2026-05-03"]["geschafft"], False)
        self.assertEqual({r["datum"]: r["typ"] for r in sp.daten_von("fasten_ausnahmen")}, {"2026-05-02": "essen", "2026-05-03": "fasten"})
        self.assertTrue(any("kein-datum" in n for n in b["nicht_uebernommen"]))
        # Kopie der alten DB liegt daneben
        self.assertTrue(os.path.isfile(os.path.join(self.d, "fitness_v03.db")))

    def test_adf_aus_optionen_wenn_settings_leer(self):
        c = sqlite3.connect(self.alt)
        c.execute("DELETE FROM settings")
        c.commit()
        c.close()
        abb, _ = migration.plane(self.alt, tabellen(), {"adf_startdatum": "2026-02-02", "adf_startet_mit": "fasttag"})
        adf = [d for (t, _i), d in abb.zeilen.items() if t == "fasten_plaene"][0]
        self.assertEqual(adf["adf"]["start_datum"], "2026-02-02")

    def test_idempotent_und_spaetere_aenderungen_bleiben(self):
        sp, si = self.neu()
        self.lauf(sp, si)
        vorher = inhalt(sp)
        seq = sp.seq
        b = self.lauf(sp, si, erneut=True)
        self.assertEqual(b["neu_geschrieben"], 0)
        self.assertEqual((inhalt(sp), sp.seq), (vorher, seq))
        self.assertEqual(self.lauf(sp, si)["status"], "bereits_erledigt")
        # App ändert später etwas (neuere HLC) -> erneuter Lauf überschreibt es nicht
        pid = [r["id"] for r in sp.alle_zeilen() if r["tbl"] == "plaene" and r["data"]["name"] == "Oberkörper A"][0]
        sp.importiere({"format": 1, "rows": [{"tbl": "plaene", "id": pid, "data": {"name": "Neu benannt"}, "hlc": {"name": hlc(self.uhr.ms)}, "v": None}]})
        self.lauf(sp, si, erneut=True)
        self.assertEqual(sp._hole("plaene", pid)["data"]["name"], "Neu benannt")

    def test_vorhandene_v1_daten_bleiben(self):
        sp, si = self.neu()
        eigen = "11111111-1111-7111-8111-111111111111"
        sp.importiere({"format": 1, "rows": [{"tbl": "plaene", "id": eigen, "data": {"name": "Schon da"}, "hlc": {"name": hlc(self.uhr.ms)}, "v": None}]})
        self.lauf(sp, si)
        self.assertEqual(sp._hole("plaene", eigen)["data"]["name"], "Schon da")

    def test_leere_alte_db(self):
        os.remove(self.alt)
        alt_db.leer(self.alt)
        sp, si = self.neu()
        b = self.lauf(sp, si)
        self.assertEqual((b["status"], b["zaehlung"]["neu"]), ("migriert", {}))
        self.assertEqual(sp.zaehle_zeilen() if hasattr(sp, "zaehle_zeilen") else 0, 0)

    def test_nur_manche_tabellen_vorhanden(self):
        os.remove(self.alt)
        c = sqlite3.connect(self.alt)
        c.executescript("CREATE TABLE body (id INTEGER PRIMARY KEY, date TEXT, weight REAL, waist REAL, note TEXT);"
                        "INSERT INTO body VALUES (1,'2026-01-01',90.5,NULL,'');")
        c.commit()
        c.close()
        abb, b = migration.plane(self.alt, tabellen())
        self.assertEqual(b["zaehlung"]["neu"], {"koerperwerte": 1})

    def test_abbruch_bei_unlesbarer_alter_db_ohne_aenderung(self):
        sp, si = self.neu()
        vorher = inhalt(sp)
        for inhalt_alt in (b"das ist keine datenbank" * 50, b""):
            with open(self.alt, "wb") as f:
                f.write(inhalt_alt)
            with self.assertRaises(migration.MigrationFehler):
                self.lauf(sp, si)
        os.remove(self.alt)
        with self.assertRaises(migration.MigrationFehler):
            self.lauf(sp, si)
        self.assertEqual(inhalt(sp), vorher)
        self.assertIsNone(sp.meta_lesen(migration.MARKER))
        self.assertEqual(migration.main([self.alt]), 1)

    def test_nachpruefung_schlaegt_fehl_dann_zurueck_auf_vorherigen_stand(self):
        sp, si = self.neu()
        eigen = "22222222-2222-7222-8222-222222222222"
        sp.importiere({"format": 1, "rows": [{"tbl": "plaene", "id": eigen, "data": {"name": "Vorher"}, "hlc": {"name": hlc(self.uhr.ms)}, "v": None}]})
        vorher = inhalt(sp)
        echt = sp.importiere

        def kaputt(daten):
            r = echt(daten)
            sp._db.execute("DELETE FROM rows WHERE tbl='saetze'")  # simuliert Schreibfehler mitten im Betrieb
            return r
        sp.importiere = kaputt
        with self.assertRaises(migration.MigrationFehler):
            self.lauf(sp, si)
        sp.importiere = echt
        self.assertEqual(inhalt(sp), vorher)
        self.assertIsNone(sp.meta_lesen(migration.MARKER))

    def test_abbruch_vor_dem_schreiben_bei_nicht_reparierbarem_wert(self):
        c = sqlite3.connect(self.alt)
        c.execute("UPDATE sessions SET started='2026-01-01T00:00:00' WHERE id=1")
        c.commit()
        c.close()
        abb, _ = migration.plane(self.alt, tabellen())  # Basis ok
        abb.zeilen[("workouts", "x")] = {"datum": "kaputt"}
        with self.assertRaises(migration.MigrationFehler):
            migration.repariere_und_pruefe(abb, tabellen(), 1_800_000_000_000)

    def test_autostart_in_server_migriert_einmal(self):
        import server
        sp, _ = self.neu()
        server.starte_dienste({"FITNESS_ALT_DB": self.alt}, sp, self.d, {}, hintergrund=False)
        self.assertTrue(sp.meta_lesen(migration.MARKER))
        self.assertTrue(os.path.isfile(os.path.join(self.d, "migration_v03_protokoll.json")))
        n = sp.seq
        server.starte_dienste({"FITNESS_ALT_DB": self.alt}, sp, self.d, {}, hintergrund=False)
        self.assertEqual(sp.seq, n)

    def test_positionen_aufsteigend(self):
        p = migration.positionen(5000)
        self.assertEqual(p, sorted(p))
        self.assertEqual(len(set(p)), 5000)
        self.assertTrue(all(2 <= len(x) <= 64 and x.isalnum() for x in p))

    def test_index_aktuell(self):
        wurzel = os.path.dirname(ADDON)
        self.assertEqual(os.system("python3 -I %s --pruefen > /dev/null" % os.path.join(wurzel, "tools", "addon_migration_index.py")), 0)


class SicherungTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.d = self.tmp.name
        self.uhr = Uhr()
        self.sp = Zeilenspeicher(os.path.join(self.d, "fitness_v1.db"), tabellen(), jetzt=self.uhr)
        self.zeit = [1_800_000_000.0]
        self.si = Sicherungen(os.path.join(self.d, "backups"), self.sp, uhr=lambda: self.zeit[0])
        self.n = 0

    def tearDown(self):
        self.tmp.cleanup()

    def schreibe(self, anzahl=3, name="Plan"):
        rows = []
        for _ in range(anzahl):
            self.n += 1
            rows.append({"tbl": "plaene", "id": migration.uid("t", str(self.n)), "data": {"name": "%s %d ä" % (name, self.n)},
                         "hlc": {"name": hlc(self.uhr.ms + self.n)}, "v": None})
        self.sp.importiere({"format": 1, "rows": rows})

    def test_restore_behaelt_aktuelle_geraeteschluessel(self):
        """Opus WP12: eine ältere Sicherung darf widerrufene Schlüssel nicht wieder gültig machen."""
        alt = self.sp.neuer_geraeteschluessel("Handy")
        name = self.si.erstelle("manuell")
        self.assertTrue(self.sp.widerrufe_geraeteschluessel(alt["id"]))
        neu = self.sp.neuer_geraeteschluessel("Tablet")
        self.zeit[0] += 5
        self.si.stelle_wieder_her(name)
        self.assertIsNone(self.sp.pruefe_geraeteschluessel(alt["key"]))
        self.assertIsNotNone(self.sp.pruefe_geraeteschluessel(neu["key"]))

    def test_rotation_sieben_taegliche(self):
        self.schreibe()
        for _ in range(10):
            self.assertTrue(self.si.taeglich())
            self.assertIsNone(self.si.taeglich())  # am selben Tag nicht noch einmal
            self.zeit[0] += 25 * 3600
        auto = [e for e in self.si.liste() if e["grund"] == "auto"]
        self.assertEqual(len(auto), 7)
        self.assertEqual(auto, sorted(auto, key=lambda e: e["name"], reverse=True))

    def test_sicherung_ist_konsistent_auch_bei_laufenden_schreibzugriffen(self):
        import threading
        stopp = threading.Event()

        def schreiber():
            while not stopp.is_set():
                self.schreibe(1)
        t = threading.Thread(target=schreiber)
        t.start()
        try:
            namen = [self.si.erstelle("manuell") for _ in range(5)]
        finally:
            stopp.set()
            t.join()
        for n in namen:
            c = sqlite3.connect(os.path.join(self.d, "backups", n))
            self.assertEqual(c.execute("PRAGMA integrity_check").fetchone()[0], "ok")
            self.assertGreater(c.execute("SELECT COUNT(*) FROM rows").fetchone()[0], 0)
            c.close()

    def test_restore_echt_loeschen_zurueck_identisch_und_neue_epoche(self):
        self.schreibe(5)
        stand = inhalt(self.sp)
        epoche0, seq0 = self.sp.epoch, self.sp.seq
        name = self.si.erstelle("manuell")
        # Daten ändern und löschen, dann zurückholen
        self.schreibe(4, "Später")
        self.sp.importiere({"format": 1, "rows": [{"tbl": "plaene", "id": migration.uid("t", "1"), "data": {"geloescht": True},
                                                  "hlc": {"geloescht": hlc(self.uhr.ms + 999)}, "v": None}]})
        self.assertNotEqual(inhalt(self.sp), stand)
        epoche = self.si.stelle_wieder_her(name)
        self.assertEqual(inhalt(self.sp), stand)
        self.assertNotEqual(epoche, epoche0)
        self.assertEqual(self.sp.epoch, epoche)
        # Marker passt zur neuen Epoche (sonst würde der nächste Start sie wieder ändern)
        with open(os.path.join(self.d, "fitness_v1.db.marke")) as f:
            m = json.load(f)
        self.assertEqual((m["epoch"], m["seq"]), (epoche, self.sp.seq))
        self.assertGreaterEqual(self.sp.seq, seq0)
        # Neustart behält die neue Epoche und den Bestand
        pfad = os.path.join(self.d, "fitness_v1.db")
        self.sp.schliessen()
        sp2 = Zeilenspeicher(pfad, tabellen(), jetzt=self.uhr)
        self.assertEqual((sp2.epoch, inhalt(sp2)), (epoche, stand))
        # Rückweg: die Sicherung „vor_restore“ enthält den Stand vor der Wiederherstellung
        self.assertTrue(any(e["grund"] == "vor_restore" for e in self.si.liste()))

    def test_client_bekommt_nach_restore_reset(self):
        self.schreibe(3)
        name = self.si.erstelle("manuell")
        a = self.sp.synchronisiere(self.sp.tabellen.user_schema, 0, 100, [], None)
        cursor, epoche = a["cursor"], a["epoch"]
        self.schreibe(10)  # Server-seq übersteigt später den Cursor des Clients (Fall F1 der WP7-Abnahme)
        self.si.stelle_wieder_her(name)
        self.schreibe(20)
        b = self.sp.synchronisiere(self.sp.tabellen.user_schema, cursor, 100, [], epoche)
        self.assertTrue(b.get("reset"))
        self.assertNotEqual(b["epoch"], epoche)

    def test_datei_geloescht_dann_restore_in_frische_db(self):
        """Backup -> DB samt Marke löschen (Platte verloren) -> frischer Server -> Restore: Daten identisch."""
        self.schreibe(6)
        stand = inhalt(self.sp)
        name = self.si.erstelle("auto")
        pfad = os.path.join(self.d, "fitness_v1.db")
        self.sp.schliessen()
        for suffix in ("", "-wal", "-shm", ".marke"):
            if os.path.exists(pfad + suffix):
                os.remove(pfad + suffix)
        sp2 = Zeilenspeicher(pfad, tabellen(), jetzt=self.uhr)
        self.assertEqual(sp2.alle_zeilen(), [])
        si2 = Sicherungen(os.path.join(self.d, "backups"), sp2)
        self.assertIn(name, [e["name"] for e in si2.liste()])
        si2.stelle_wieder_her(name)
        self.assertEqual(inhalt(sp2), stand)

    def test_ha_restore_ersetzt_db_datei_ohne_marke_neue_epoche_beim_start(self):
        """HA-Backup-Restore: DB-Datei zurückgespielt, `*.marke` ist ausgeschlossen -> beim Start neue Epoche."""
        import shutil
        self.schreibe(2)
        pfad = os.path.join(self.d, "fitness_v1.db")
        kalt = os.path.join(self.d, "ha_backup.db")
        self.sp.sichere_nach(kalt)  # (kalte Kopie, wie HA sie bei Stillstand zieht)
        epoche = self.sp.epoch
        self.schreibe(2)
        self.sp.schliessen()
        shutil.copy(kalt, pfad)
        for suffix in ("-wal", "-shm", ".marke"):
            if os.path.exists(pfad + suffix):
                os.remove(pfad + suffix)
        sp2 = Zeilenspeicher(pfad, tabellen(), jetzt=self.uhr)
        self.assertNotEqual(sp2.epoch, epoche)

    def test_defekte_oder_fremde_sicherung_aendert_nichts(self):
        self.schreibe(3)
        stand = inhalt(self.sp)
        epoche = self.sp.epoch
        for inhalt_datei in (b"muell" * 100, None):
            pfad = os.path.join(self.si.verz, "fitness_20200101T000000Z_manuell.db")
            if inhalt_datei is None:
                c = sqlite3.connect(pfad)
                c.execute("CREATE TABLE x(a)")
                c.commit()
                c.close()
            else:
                with open(pfad, "wb") as f:
                    f.write(inhalt_datei)
            with self.assertRaises((Abgelehnt, sqlite3.DatabaseError)):
                self.si.stelle_wieder_her("fitness_20200101T000000Z_manuell.db")
            os.remove(pfad)
            self.assertEqual((inhalt(self.sp), self.sp.epoch), (stand, epoche))

    def test_dateirechte(self):
        self.schreibe()
        n = self.si.erstelle("auto")
        self.assertEqual(os.stat(os.path.join(self.si.verz, n)).st_mode & 0o077, 0)


class SensorTest(unittest.TestCase):
    def test_nur_zusammenfassungen(self):
        from datetime import date
        sp = Zeilenspeicher(":memory:", tabellen(), jetzt=Uhr())

        def w(i, datum, status="beendet", geloescht=None):
            d = {"gestartet_am": 1, "datum": datum, "zeitzone": "Europe/Berlin", "status": status, "notiz": "Knie links, 91 kg"}
            if geloescht:
                d["geloescht"] = True
            return {"tbl": "workouts", "id": migration.uid("w", str(i)), "data": d, "hlc": {k: hlc(5) for k in d}, "v": None}
        sp.importiere({"format": 1, "rows": [w(1, "2026-12-14"), w(2, "2026-12-16"), w(3, "2026-12-17", "aktiv"), w(4, "2026-12-18", geloescht=True),
                                             w(5, "2026-12-13")]})  # 13.12. = Sonntag Vorwoche
        z = sensoren.berechne(sp, date(2026, 12, 18))  # Freitag
        self.assertEqual(set(z), set(sensoren.SENSOREN))
        self.assertEqual((z["sensor.fitness_training_heute"][0], z["sensor.fitness_einheiten_woche"][0]), ("nein", 2))
        self.assertEqual(sensoren.berechne(sp, date(2026, 12, 16))["sensor.fitness_training_heute"][0], "ja")
        gesendet = []

        class Antwort:
            def close(self):
                pass

        def opener(req, timeout):
            gesendet.append((req.full_url, req.data.decode(), dict(req.header_items())))
            return Antwort()
        self.assertEqual(sensoren.sende(z, "tok", opener=opener), 0)
        text = " ".join(g[0] + g[1] for g in gesendet)
        for verboten in ("Knie", "kg", "notiz", "fasten", "gewicht", "beschwerde"):
            self.assertNotIn(verboten, text.lower() if verboten.islower() else text)
        self.assertEqual(len(gesendet), 2)

    def test_fehler_werden_gezaehlt_ohne_auszugeben(self):
        def opener(req, timeout):
            raise OSError("down")
        self.assertEqual(sensoren.sende({"sensor.x": ("1", {})}, "tok", opener=opener), 1)


class ConfigTest(unittest.TestCase):
    def test_config_vorlage_v1(self):
        with open(os.path.join(ADDON, "config.yaml.vorlage"), encoding="utf-8") as f:
            t = f.read()
        for muss in ('version: "1.0.0"', "ingress: true", "panel_admin: true", "backup: cold", '"*.marke"', "homeassistant_api: true",
                     "ha_sensoren: false", "direktzugang: false", "8100/tcp: null", "besitzer: []"):
            self.assertIn(muss, t)
        self.assertNotIn("besitzer: [\"u-", t)


if __name__ == "__main__":
    unittest.main()
