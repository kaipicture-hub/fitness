"""Optionale HA-Sensoren (Standard aus, sync.md/freigabe Nr. 6 Option A): nur neutrale Zusammenfassungen.

Sichtbar für ALLE HA-Nutzer – daher ausschließlich `Training heute` (ja/nein) und `Einheiten diese Woche` (Zahl).
Kein Tagtyp, kein Gewicht, keine Beschwerden, keine Übungsnamen.
"""
import json
import threading
import time
import urllib.request
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

SENSOREN = ("sensor.fitness_training_heute", "sensor.fitness_einheiten_woche")


def berechne(speicher, heute=None):
    """-> {entity_id: (zustand, attribute)}; `heute` = lokales Datum (Standard Europe/Berlin)."""
    heute = heute or datetime.now(ZoneInfo("Europe/Berlin")).date()
    montag = (heute - timedelta(days=heute.weekday())).isoformat()
    tage = [w.get("datum") for w in speicher.daten_von("workouts") if w.get("status") == "beendet" and not w.get("geloescht")]
    tage = [t for t in tage if isinstance(t, str)]
    return {
        SENSOREN[0]: ("ja" if heute.isoformat() in tage else "nein", {"friendly_name": "Training heute", "icon": "mdi:dumbbell"}),
        SENSOREN[1]: (sum(1 for t in tage if montag <= t <= heute.isoformat()),
                      {"friendly_name": "Einheiten diese Woche", "icon": "mdi:calendar-week", "state_class": "measurement"}),
    }


def sende(zustaende, token, basis="http://supervisor/core/api/states/", opener=urllib.request.urlopen):
    fehler = 0
    for entity, (zustand, attr) in zustaende.items():
        req = urllib.request.Request(basis + entity, data=json.dumps({"state": zustand, "attributes": attr}).encode(),
                                     headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"}, method="POST")
        try:
            opener(req, timeout=10).close()
        except Exception:  # noqa: BLE001 – kein Inhalt ins Log
            fehler += 1
    return fehler


def starte_thread(speicher, token, intervall_s=600):
    def lauf():
        while True:
            try:
                if sende(berechne(speicher), token):
                    print("HA-Sensoren: Senden fehlgeschlagen", flush=True)
            except Exception as e:  # noqa: BLE001
                print("HA-Sensoren:", type(e).__name__, flush=True)
            time.sleep(intervall_s)
    t = threading.Thread(target=lauf, daemon=True)
    t.start()
    return t
