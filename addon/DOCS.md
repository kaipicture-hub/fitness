# Fitness (Version 1.0)

Privater Trainings- und Fasten-Tracker. Das Add-on ist die **Sammelstelle** für die Fitness-App (Android) und bietet dieselbe Oberfläche im Browser an (Seitenleiste „Fitness“). Alle Daten bleiben auf deinem Home Assistant.

## Zugriff
- Das Add-on ist nur über die Home-Assistant-Seitenleiste (Ingress) erreichbar und nur für Administratoren sichtbar.
- Option **besitzer**: Liste von HA-Nutzer-IDs, die Zugriff haben. Leer = jeder Nutzer mit der Gruppe „Administrator“. Die eigene Nutzer-ID findest du in Home Assistant unter Einstellungen → Personen → Benutzer (erweiterter Modus im Profil nötig) → dein Benutzer → „ID“. **Empfehlung: immer setzen**, dann haben andere Administratoren keinen Zugriff auf deine Daten.
- Die alte Option `erlaubte_nutzer_ids` aus Version 0.3 wird übernommen, solange `besitzer` leer ist.
- Die Android-App meldet sich über Home Assistant an (Standard, „Variante A“).

## Optionen
| Option | Standard | Bedeutung |
|---|---|---|
| `besitzer` | leer | HA-Nutzer-IDs mit Zugriff (siehe oben) |
| `ha_sensoren` | aus | Legt zwei neutrale Sensoren an: `sensor.fitness_training_heute` (ja/nein) und `sensor.fitness_einheiten_woche` (Zahl). **Alle HA-Nutzer sehen sie.** Keine Gewichte, Beschwerden, Übungen oder Fastentage. |
| `direktzugang` | aus | Öffnet zusätzlich Port 8100 für die App ohne HA-Anmeldung („Variante B“, Geräteschlüssel). Nur hinter Reverse Proxy mit TLS oder VPN verwenden; zusätzlich den Port in der Add-on-Netzwerkkonfiguration eintragen. |
| `erlaubte_nutzer_ids`, `adf_startdatum`, `adf_startet_mit` | – | Nur für die einmalige Übernahme aus Version 0.3. Danach ohne Wirkung. |

## Daten und Sicherung
- Die Daten liegen in `/data` (Datei `fitness_v1.db`).
- **Tägliche interne Sicherung**: die letzten 7 Stück (`/data/backups`), jeweils konsistent. Zusätzlich je 3 Sicherheitskopien vor einer Migration oder Wiederherstellung.
- **Home-Assistant-Backup**: das Add-on wird für das Backup kurz angehalten (`backup: cold`), damit die Datenbank konsistent ist. Die Datei `*.marke` ist vom Backup ausgenommen – daran erkennt das Add-on eine Wiederherstellung und lässt alle Geräte ihre Daten einmal vollständig abgleichen. Es geht nichts verloren.
- Wiederherstellung einer internen Sicherung: im HA-Panel unter Einstellungen → „Verbindung und Gerät“ → „Sicherungen“ bzw. über `GET /api/v1/backups` (Liste) und `POST /api/v1/backups/restore` (nur Besitzer, nur über Ingress). Das ist ein echter Rücksprung: Alle Geräte verwerfen ihren Stand (nach einer lokalen Sicherung auf dem Gerät) und übernehmen die Sicherung; Neueres kommt nicht zurück. `{"modus": "auffuellen"}` stellt stattdessen nur den Server wieder her und lässt die Geräte ihre Daten erneut senden. Vorher wird automatisch eine Kopie des aktuellen Stands angelegt. Geräteschlüssel (Direktzugang) bleiben dabei auf dem aktuellen Stand; widerrufene Schlüssel werden nicht wieder gültig. Achtung: Ein komplettes Home-Assistant-Backup stellt auch die Geräteschlüssel von damals wieder her – danach die verbundenen Geräte prüfen.
- Export als Datei: `GET /api/v1/export` (in der App unter Einstellungen).

## Übernahme aus Version 0.3
Beim ersten Start von 1.0 wird die alte Datenbank `/data/fitness.db` automatisch übernommen (einmalig, mit Sicherung vorher):
- Übungen werden dem neuen Katalog zugeordnet; Übungen ohne Entsprechung bleiben als **eigene Übungen** erhalten. Pläne, Trainings, Sätze, Fastentage, Körperwerte werden übertragen.
- Die alte Datenbank bleibt unverändert liegen; eine Kopie heißt `/data/fitness_v03.db`. Das Protokoll steht in `/data/migration_v03_protokoll.json`.
- Nie benutzte Vorgabe-Übungen aus 0.3 (automatischer wger-Import) ohne Entsprechung im neuen Katalog werden nicht übernommen.
- Nicht übernommen: Knie-Einstufungen (das Beschwerden-System rechnet neu), Fremdbilder, eigene Übungsfotos.
- Fasten: Der Plan wird übernommen, die Gesundheitsabfrage (Gate) wird beim ersten Öffnen der Fasten-Seite gestellt.
- Bricht die Übernahme ab, startet das Add-on ohne Daten weiter und ändert nichts. Die Meldung steht im Add-on-Protokoll.

## Datenschutz
Es werden keine Nutzdaten ins Add-on-Protokoll geschrieben. Zugriffe von anderen Adressen als dem Home-Assistant-Gateway werden abgewiesen; mitgesendete `X-Remote-User-*`-Kopfzeilen werden dort nicht beachtet.
