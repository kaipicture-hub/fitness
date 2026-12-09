"""Gemeinsame Testhilfen: Api ohne HTTP (schnell), HTTP-Server in Thread, Fixtures aus schema/vertrag/."""
import json
import os
import sys
import threading
import urllib.error
import urllib.request

HIER = os.path.dirname(os.path.abspath(__file__))
ADDON = os.path.dirname(HIER)
WURZEL = os.path.dirname(ADDON)
VERTRAG = os.path.join(WURZEL, "schema", "vertrag")
sys.path.insert(0, ADDON)

import server  # noqa: E402
from fitsync.api import Api  # noqa: E402
from fitsync.schema import Tabellen  # noqa: E402
from fitsync.speicher import Abgelehnt, Zeilenspeicher  # noqa: E402
from fitsync.zugriff import Konfig  # noqa: E402

TABLES = os.path.join(WURZEL, "schema", "tables.json")
ADMIN = {"X-Remote-User-Id": "u-admin", "X-Remote-User-Name": "admin1", "X-Remote-User-Groups": "system-admin,system-users"}


class Uhr:
    def __init__(self, ms=1_800_000_000_000):
        self.ms = ms

    def __call__(self):
        return self.ms


def lade_vertrag(name):
    with open(os.path.join(VERTRAG, name), encoding="utf-8") as f:
        return json.load(f)


def tabellen(min_client_schema=None):
    with open(TABLES, encoding="utf-8") as f:
        d = json.load(f)
    if min_client_schema is not None:
        d["min_client_schema"] = min_client_schema
        d["user_schema"] = max(d["user_schema"], min_client_schema)
    return Tabellen(d)


def neue_api(uhr=None, konfig=None, db=":memory:", content_dir=None, min_client_schema=None):
    uhr = uhr or Uhr()
    konfig = konfig or Konfig(vertraue_headern=True)
    sp = Zeilenspeicher(db, tabellen(min_client_schema), jetzt=uhr)
    return Api(sp, konfig, "test", content_dir), uhr


def rufe(api, methode, pfad, body=None, headers=None, ip="127.0.0.1", modus="ingress", rohbody=None, limit_pruefen=True):
    """Ruft Api.behandle direkt; `body` wird als JSON kodiert. Gibt (status, json|None, antwortobjekt)."""
    pfad, _, query = pfad.partition("?")
    daten = rohbody if rohbody is not None else (json.dumps(body).encode() if body is not None else b"")

    def lese(limit):
        if len(daten) > limit:
            raise Abgelehnt(413, "zu_gross", "zu groß")
        return daten

    h = dict(ADMIN if headers is None else headers)
    a = api.behandle(methode, pfad, query, h, ip, lese, modus)
    return a.status, a.daten, a


class HttpServer:
    """Echter HTTP-Server in einem Thread (zufälliger Port)."""

    def __init__(self, api, modus="ingress", require_ingress=False):
        self.srv = server.make_server("127.0.0.1", 0, require_ingress=require_ingress, api=api, modus=modus)
        self.port = self.srv.server_address[1]
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def anfrage(self, methode, pfad, body=None, headers=None, roh=None, ctype="application/json"):
        h = dict(headers or {})
        daten = roh if roh is not None else (json.dumps(body).encode() if body is not None else None)
        if daten is not None and ctype:
            h.setdefault("Content-Type", ctype)
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{pfad}", data=daten, method=methode, headers=h)
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                t = r.read()
                return r.status, (json.loads(t) if t[:1] in (b"{", b"[") else t), dict(r.headers)
        except urllib.error.HTTPError as e:
            t = e.read()
            try:
                return e.code, json.loads(t), dict(e.headers)
            except ValueError:
                return e.code, t, dict(e.headers)

    def schliessen(self):
        self.srv.shutdown()
        self.srv.server_close()
