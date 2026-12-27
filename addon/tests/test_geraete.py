"""Geräteliste und Entfernen (nur Besitzer über Ingress)."""
import unittest

from helfer import ADMIN, neue_api, rufe

DEV = {"name": "Browser (HA)", "plattform": "web", "app_version": "1.0.0", "user_schema": 1}
G1 = "0193a1b2-c3d4-7000-8000-000000000001"
G2 = "0193a1b2-c3d4-7000-8000-000000000002"


def registriere(api, gid, **kw):
    return rufe(api, "POST", "/api/v1/devices", {**DEV, "device_id": gid}, **kw)


def sync(api, gid, **kw):
    return rufe(api, "POST", "/api/v1/sync", {"device_id": gid, "user_schema": 1, "cursor": 0, "changes": []}, **kw)


def ids(api):
    st, j, _ = rufe(api, "GET", "/api/v1/devices")
    assert st == 200, (st, j)
    return sorted(g["id"] for g in j["geraete"])


class GeraeteTest(unittest.TestCase):
    def test_liste_und_entfernen(self):
        api, uhr = neue_api()
        registriere(api, G1)
        uhr.ms += 1000
        registriere(api, G2)
        st, j, _ = rufe(api, "GET", "/api/v1/devices")
        self.assertEqual((st, [g["id"] for g in j["geraete"]]), (200, [G2, G1]))
        self.assertEqual((j["geraete"][0]["name"], j["geraete"][0]["plattform"], j["geraete"][0]["zuletzt_sync_am"]),
                         ("Browser (HA)", "web", uhr.ms))
        self.assertNotIn("ha_user_id", j["geraete"][0])
        self.assertEqual(rufe(api, "DELETE", "/api/v1/devices/" + G1)[0], 200)
        self.assertEqual(ids(api), [G2])
        self.assertEqual(rufe(api, "DELETE", "/api/v1/devices/" + G1)[0], 404)  # schon weg
        self.assertEqual(rufe(api, "DELETE", "/api/v1/devices/gibtsnicht")[0], 404)
        self.assertEqual(rufe(api, "DELETE", "/api/v1/devices/a%2F..%2Fb")[0], 404)

    def test_loeschmarke_wird_synchronisiert_und_geraet_kann_wiederkommen(self):
        api, _ = neue_api()
        registriere(api, G1)
        registriere(api, G2)
        rufe(api, "DELETE", "/api/v1/devices/" + G1)
        _, j, _ = sync(api, G2)
        zeile = next(c for c in j["changes"] if c["tbl"] == "geraete" and c["id"] == G1)
        self.assertIs(zeile["f"]["geloescht"][0], True)
        st, j, _ = sync(api, G1)
        self.assertEqual((st, j["code"]), (409, "geraet_unbekannt"))
        self.assertEqual(registriere(api, G1)[0], 200)
        self.assertEqual(sync(api, G1)[0], 200)
        self.assertEqual(ids(api), [G1, G2])

    def test_gebundener_schluessel_wird_widerrufen(self):
        api, _ = neue_api()
        k = rufe(api, "POST", "/api/v1/device-keys", {"name": "Handy"})[1]
        h = {"Authorization": "Bearer " + k["key"]}
        self.assertEqual(registriere(api, G1, headers=h, modus="geraet")[0], 200)
        registriere(api, G2)
        self.assertEqual(sync(api, G1, headers=h, modus="geraet")[0], 200)
        rufe(api, "DELETE", "/api/v1/devices/" + G1)
        self.assertEqual(sync(api, G1, headers=h, modus="geraet")[0], 401)

    def test_nur_besitzer_ueber_ingress(self):
        api, _ = neue_api()
        registriere(api, G1)
        k = rufe(api, "POST", "/api/v1/device-keys", {"name": "Handy"})[1]
        h = {"Authorization": "Bearer " + k["key"]}
        fremd = {"X-Remote-User-Id": "u-zwei", "X-Remote-User-Groups": "system-users"}
        for methode, pfad in (("GET", "/api/v1/devices"), ("DELETE", "/api/v1/devices/" + G1)):
            st, j, _ = rufe(api, methode, pfad, headers=h, modus="geraet")
            self.assertEqual((st, j["code"]), (403, "nur_ingress"), pfad)
            st, j, _ = rufe(api, methode, pfad, headers=fremd)
            self.assertEqual((st, j["code"]), (403, "nicht_besitzer"), pfad)
            st, j, _ = rufe(api, methode, pfad, headers={})
            self.assertEqual((st, j["code"]), (403, "kein_nutzer"), pfad)
            st, j, _ = rufe(api, methode, pfad, headers={**ADMIN, "Sec-Fetch-Site": "cross-site"})
            self.assertEqual((st, j["code"]), (403, "fremde_seite"), pfad)
        self.assertEqual(ids(api), [G1])
        self.assertEqual(rufe(api, "PUT", "/api/v1/devices/" + G1)[0], 405)


if __name__ == "__main__":
    unittest.main()
