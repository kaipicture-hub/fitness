"""Zugriffsprüfung (sync.md §1): Ingress-Header gegen Besitzerliste, Geräteschlüssel (Variante B), Rate-Limit."""
import json
import os
import re
import threading
import time
from collections import deque

INGRESS_IP = "172.30.32.2"
ADMIN_GRUPPE = "system-admin"
USER_HEADER = ("X-Remote-User-Id", "X-Remote-User-Name", "X-Remote-User-Display-Name", "X-Remote-User-Groups")
_NUTZER_ID_RE = re.compile(r"[A-Za-z0-9_.:\-]{1,80}", re.ASCII)


class Konfig:
    """Laufzeit-Konfiguration. `besitzer` leer → alle mit Gruppe `system-admin`."""

    def __init__(self, besitzer=(), ingress_ips=(INGRESS_IP,), legacy_nur_lesen=False, vertraue_headern=False,
                 rate_pro_minute=60, auth_fehler_pro_minute=20):
        self.besitzer = frozenset(besitzer)
        self.ingress_ips = frozenset(ingress_ips)
        # Alte HA-Versionen ohne X-Remote-User-*: sync.md §1 sieht „nur lesend + Warnung“ vor. Standard hier: aus (403).
        self.legacy_nur_lesen = legacy_nur_lesen
        # Nur Tests/lokale Entwicklung: Header auch von anderen IPs glauben.
        self.vertraue_headern = vertraue_headern
        self.rate_pro_minute = rate_pro_minute
        self.auth_fehler_pro_minute = auth_fehler_pro_minute

    @classmethod
    def aus_umgebung(cls, env=None):
        env = os.environ if env is None else env
        besitzer = [b.strip() for b in env.get("FITNESS_BESITZER", "").split(",") if b.strip()]
        if not besitzer:
            o = lese_optionen(env)
            # `besitzer` (v1); übernommen wird auch die alte Option `erlaubte_nutzer_ids` (v0.3), falls `besitzer` leer ist
            for schluessel in ("besitzer", "erlaubte_nutzer_ids"):
                liste = o.get(schluessel)
                besitzer = [x for x in liste if isinstance(x, str) and x] if isinstance(liste, list) else []
                if besitzer:
                    break
        rate = int(env.get("FITNESS_RATE_PRO_MINUTE", "60") or 60)  # Tests erhöhen das Limit
        return cls(besitzer=besitzer, legacy_nur_lesen=env.get("FITNESS_LEGACY_NUR_LESEN") == "1", rate_pro_minute=rate)


def lese_optionen(env=None):
    """Add-on-Optionen aus /data/options.json (FITNESS_OPTIONS); {} wenn nicht lesbar."""
    env = os.environ if env is None else env
    pfad = env.get("FITNESS_OPTIONS", "/data/options.json")
    try:
        with open(pfad, encoding="utf-8") as f:
            o = json.load(f)
        return o if isinstance(o, dict) else {}
    except (OSError, ValueError):
        return {}


class Prinzipal:
    """Ergebnis der Zugriffsprüfung."""

    def __init__(self, art, user_id=None, user_name=None, schluessel=None, nur_lesen=False):
        self.art = art  # "ingress" | "geraet"
        self.user_id = user_id
        self.user_name = user_name
        self.schluessel = schluessel  # dict (id, name, geraet_id) bei Geräteschlüssel
        self.nur_lesen = nur_lesen

    @property
    def id_fuer_limit(self):
        return ("k:" + self.schluessel["id"]) if self.schluessel else ("u:" + (self.user_id or "?"))


def gruppen(wert):
    return {g for g in re.split(r"[,\s;]+", wert or "") if g}


def pruefe_ingress(headers, konfig):
    """Gibt (prinzipal|None, status, code, text) zurück. status 200 bei Erfolg."""
    uid = headers.get("X-Remote-User-Id")
    get_all = getattr(headers, "get_all", None)
    if get_all is not None and any(len(get_all(h) or []) > 1 for h in USER_HEADER):
        # Doppelte Nutzer-Header: Der Supervisor setzt jeden genau einmal → Manipulationsversuch, nie den ersten glauben
        return None, 403, "nutzer_ungueltig", "Nutzer-Header mehrfach vorhanden"
    if not uid:
        if konfig.legacy_nur_lesen:
            return Prinzipal("ingress", None, None, None, True), 200, "kein_nutzer_header", "Header fehlt (alte HA-Version): nur lesend"
        return None, 403, "kein_nutzer", "Kein HA-Nutzer erkannt (X-Remote-User-Id fehlt)"
    if not _NUTZER_ID_RE.fullmatch(uid):
        return None, 403, "nutzer_ungueltig", "Nutzer-ID ungültig"
    if konfig.besitzer:
        ok = uid in konfig.besitzer
    else:
        ok = ADMIN_GRUPPE in gruppen(headers.get("X-Remote-User-Groups"))
    if not ok:
        return None, 403, "nicht_besitzer", "Dieser HA-Nutzer ist nicht freigegeben"
    return Prinzipal("ingress", uid, (headers.get("X-Remote-User-Name") or "")[:80]), 200, None, None


def bearer(headers):
    a = headers.get("Authorization") or ""
    m = re.fullmatch(r"Bearer ([A-Za-z0-9_\-]{1,100})", a.strip())
    return m.group(1) if m else None


class Fensterzaehler:
    """Gleitendes Fenster je Schlüssel (Anfragen pro Minute). Thread-sicher, begrenzter Speicher."""

    def __init__(self, maximal, fenster_s=60.0, uhr=time.monotonic, max_schluessel=5000):
        self.maximal, self.fenster, self.uhr, self.max_schluessel = maximal, fenster_s, uhr, max_schluessel
        self._d = {}
        self._lock = threading.Lock()

    def erlaube(self, schluessel):
        """(ok, retry_after_s)"""
        jetzt = self.uhr()
        with self._lock:
            q = self._d.get(schluessel)
            if q is None:
                if len(self._d) >= self.max_schluessel:
                    self._aufraeumen(jetzt)
                q = self._d.setdefault(schluessel, deque())
            while q and jetzt - q[0] >= self.fenster:
                q.popleft()
            if len(q) >= self.maximal:
                return False, max(1, int(self.fenster - (jetzt - q[0])) + 1)
            q.append(jetzt)
            return True, 0

    def zaehle_nur(self, schluessel):
        """Zählt ein Ereignis (z. B. Fehlversuch) ohne Prüfung."""
        jetzt = self.uhr()
        with self._lock:
            if schluessel not in self._d and len(self._d) >= self.max_schluessel:
                self._aufraeumen(jetzt)
            q = self._d.setdefault(schluessel, deque())
            q.append(jetzt)
            while q and jetzt - q[0] >= self.fenster:
                q.popleft()

    def gesperrt(self, schluessel):
        jetzt = self.uhr()
        with self._lock:
            q = self._d.get(schluessel)
            if not q:
                return False
            while q and jetzt - q[0] >= self.fenster:
                q.popleft()
            return len(q) >= self.maximal

    def _aufraeumen(self, jetzt):
        for k in [k for k, q in self._d.items() if not q or jetzt - q[-1] >= self.fenster]:
            del self._d[k]
        if len(self._d) >= self.max_schluessel:  # Notbremse gegen Schlüsselflut: älteste Hälfte verwerfen
            for k in list(self._d)[: self.max_schluessel // 2]:
                del self._d[k]
