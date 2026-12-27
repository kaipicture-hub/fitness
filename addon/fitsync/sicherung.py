"""Tägliche interne Sicherungen (WP12): konsistente Momentaufnahmen über die SQLite-Backup-API, 7 Stück, Wiederherstellung.

Ergänzt (ersetzt nicht) das HA-Backup (`backup: cold` in config.yaml). Dateien: <verzeichnis>/fitness_<UTC>_<grund>.db.
Grund `auto` = täglich (Rotation: die neuesten 7); `vor_restore`/`vor_migration` = Sicherheitskopien (die neuesten 3 bleiben).
"""
import calendar
import os
import re
import threading
import time

from .speicher import Abgelehnt

NAME_RE = re.compile(r"fitness_[0-9]{8}T[0-9]{6}Z_(auto|manuell|vor_restore|vor_migration)\.db", re.ASCII)
BEHALTE = {"auto": 7, "manuell": 7, "vor_restore": 3, "vor_migration": 3}
TAG_S = 24 * 3600


def _zeit_aus_name(n):
    return calendar.timegm(time.strptime(n[len("fitness_"):len("fitness_") + 16], "%Y%m%dT%H%M%SZ"))


class Sicherungen:
    def __init__(self, verzeichnis, speicher, uhr=time.time):
        self.verz, self.speicher, self.uhr = verzeichnis, speicher, uhr
        self._lock = threading.RLock()
        os.makedirs(verzeichnis, mode=0o700, exist_ok=True)

    def _name(self, grund):
        s = int(self.uhr())
        while True:  # zwei Sicherungen in derselben Sekunde: eine Sekunde weiterzählen (Namen bleiben sortierbar)
            n = "fitness_%s_%s.db" % (time.strftime("%Y%m%dT%H%M%SZ", time.gmtime(s)), grund)
            if not os.path.exists(os.path.join(self.verz, n)):
                return n
            s += 1

    def liste(self):
        """Neueste zuerst: [{name, grund, groesse, zeit_s}]"""
        aus = []
        for n in os.listdir(self.verz):
            m = NAME_RE.fullmatch(n)
            if m:
                st = os.stat(os.path.join(self.verz, n))
                aus.append({"name": n, "grund": m.group(1), "groesse": st.st_size, "zeit_s": _zeit_aus_name(n)})
        return sorted(aus, key=lambda e: e["name"], reverse=True)

    def erstelle(self, grund="auto"):
        if grund not in BEHALTE:
            raise ValueError("Grund unbekannt")
        with self._lock:
            name = self._name(grund)
            pfad = os.path.join(self.verz, name)
            self.speicher.sichere_nach(pfad)
            os.chmod(pfad, 0o600)
            self._aufraeumen()
            return name

    def _aufraeumen(self):
        for grund, n in BEHALTE.items():
            for alt in [e for e in self.liste() if e["grund"] == grund][n:]:
                try:
                    os.remove(os.path.join(self.verz, alt["name"]))
                except OSError:
                    pass

    def faellig(self):
        auto = [e for e in self.liste() if e["grund"] == "auto"]
        return not auto or self.uhr() - auto[0]["zeit_s"] >= TAG_S

    def taeglich(self):
        """Legt eine Sicherung an, wenn die letzte automatische älter als 24 h ist. Gibt den Namen oder None zurück."""
        with self._lock:
            return self.erstelle("auto") if self.faellig() else None

    def stelle_wieder_her(self, name, rueckspruch=True):
        """Spielt die Sicherung `name` ein. `rueckspruch=True`: echter Rücksprung (alle Geräte verwerfen ihren Stand und laden
        die Sicherung), sonst nur neue Epoche (Geräte senden ihre Zeilen erneut, Neueres kommt zurück)."""
        if not isinstance(name, str) or not NAME_RE.fullmatch(name):
            raise Abgelehnt(400, "name", "Sicherungsname ungültig")
        pfad = os.path.join(self.verz, name)
        if not os.path.isfile(pfad):
            raise Abgelehnt(404, "nicht_gefunden", "Sicherung nicht gefunden")
        with self._lock:
            self.erstelle("vor_restore")  # Rückweg bleibt offen
            self.speicher.stelle_wieder_her(pfad, rueckspruch=rueckspruch, sicherung_s=_zeit_aus_name(name))
        return self.speicher.epoch

    def starte_thread(self, intervall_s=3600):
        def lauf():
            while True:
                try:
                    self.taeglich()
                except Exception as e:  # noqa: BLE001 – nie Nutzdaten loggen
                    print("Sicherung fehlgeschlagen:", type(e).__name__, flush=True)
                time.sleep(intervall_s)
        t = threading.Thread(target=lauf, daemon=True)
        t.start()
        return t
