# Änderungen

## 1.0.0
- Neu geschrieben: Server mit Sync-API v1 (Feld-Merge, mehrere Geräte), Web-Oberfläche der neuen App, Inhaltspaket-Auslieferung.
- Zugriff nur über Ingress; Option `besitzer` (HA-Nutzer-IDs), sonst Administratoren.
- Automatische, einmalige Übernahme der Daten aus 0.3 (Zuordnung zum neuen Übungskatalog, eigene Übungen bleiben erhalten, Protokoll und Sicherung).
- Tägliche interne Sicherungen (7 Stück), Wiederherstellung; Home-Assistant-Backup „kalt“, Wiederherstellung wird erkannt (Geräteschlüssel bleiben dabei aktuell).
- HA-Sensoren optional (Standard aus), nur „Training heute“ und „Einheiten diese Woche“. Der Sensor „Tagtyp“ entfällt.
- Optionaler Direktzugang Port 8100 (Standard aus).
- Entfernt: wger-Import und Fremdbilder.
