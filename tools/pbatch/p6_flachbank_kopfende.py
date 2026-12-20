"""Opus-Gate 2 (09.12.2026), Punkt 6: Flachbank-Posen (liegend, Rueckenlage auf der Flachbank) zeigen Ansicht 2 vom KOPFENDE.
Grund: Vom Fussende (pitch 58-60, orthografisch) steht die Koerperachse fast senkrecht im Bild - die Figur wirkt wie stehend.
Vom Kopfende (yaw 180) liegt der Kopf unten im Bild, die Bank ist sichtbar.  Schraegbank bleibt Fussende (Ansicht 'Front (Fussende)').
Die Bewegungspfeile der Ansicht 2 liegen in Weltkoordinaten (outward z) und gelten fuer beide Blickrichtungen unveraendert;
Marker-Offsets (offset_by_view, Bildschirm) werden gespiegelt, falls vorhanden."""
import sys, os, json
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

IDS = ["kh-bankdruecken", "lh-bankdruecken"]
for i in IDS:
    p = os.path.join(ROOT, "data", "poses", i + ".json")
    d = json.load(open(p, encoding="utf-8"))
    for v in d["views"]:
        if v["id"] == "front":
            v["yaw"] = 180
            v["titel"] = "Front (Kopfende)"
    for f in d.get("fehler", []):
        m = f.get("marker") or {}
        for vid, o in (m.get("offset_by_view") or {}).items():
            if vid == "front":
                m["offset_by_view"][vid] = [-o[0], o[1]]
    write(d)
    print(i, d["views"][1])
