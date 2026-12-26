# Installation

Stand: 26.12.2026, Version 1.0.

Die Fitness-App besteht aus zwei Teilen:

- **Add-on** für Home Assistant (kurz „HA“). Es sammelt deine Daten und zeigt die App im Browser. Ein Add-on ist eine Zusatz-App, die in Home Assistant läuft. Neuere HA-Versionen nennen Add-ons auch „Apps“.
- **Android-App** für das Handy. Sie funktioniert auch ohne Netz.

Du kannst auch nur das Add-on nutzen.

## Noch nicht getestet

Diese Punkte sind geschrieben, aber noch nicht in echter Umgebung nachgewiesen:

- Das Add-on in einem echten Home Assistant (Seitenleiste, Anmeldung, Nutzererkennung).
- Die Android-App. Zum Stand dieser Anleitung ist nicht nachgewiesen, dass sie sich bauen lässt und auf einem Handy läuft.
- Anmeldung in der App, Verbindung zum Add-on und Hintergrund-Sync.
- Installation über Obtainium.

Wenn etwas anders aussieht als hier beschrieben, gilt das, was du siehst. Melde den Unterschied.

## Voraussetzungen

Für das Add-on:

- Home Assistant mit Add-on-Verwaltung (Home Assistant OS oder „Supervised“).
- Ein Rechner mit 64-Bit-Prozessor (amd64 oder aarch64).
- Ein Benutzer mit Administrator-Rechten. Nur Administratoren sehen den Eintrag „Fitness“.

Zusätzlich für die Android-App:

- Android 10 oder neuer, mit aktueller „Android System WebView“ (Version 120 oder neuer). Das ist der eingebaute Browser-Baustein, in dem die App läuft.
- Home Assistant ist vom Handy aus über **https** erreichbar, mit einem Zertifikat, dem das Handy von sich aus vertraut. Unverschlüsseltes http und selbst erstellte Zertifikate gehen nicht.

## Add-on installieren

Lege vorher ein Home-Assistant-Backup an.

1. Öffne in Home Assistant die Einstellungen, dann „Add-ons“ (oder „Apps“) und den Store.
2. Öffne das Menü mit den drei Punkten und wähle „Repositories“. Ein Repository ist hier die Adresse, unter der Add-ons angeboten werden.
3. Trage die Adresse ein, die du vom Betreiber bekommen hast, in der Form `https://github.com/<konto>/ha-addons`.
4. Wähle „Fitness“ und tippe auf „Installieren“.
5. Öffne den Reiter „Konfiguration“ und setze die Option `besitzer` (siehe unten).
6. Starte das Add-on. Schalte „In der Seitenleiste anzeigen“ ein, falls es angeboten wird.
7. Öffne „Fitness“ in der Seitenleiste.

### Option `besitzer` setzen

`besitzer` ist eine Liste von Nutzer-IDs. Eine Nutzer-ID ist die interne Kennung eines HA-Benutzers, nicht sein Name. Nur diese Benutzer dürfen deine Daten lesen und ändern.

Setze die Option immer. Ist sie leer, darf jeder Administrator zugreifen.

So findest du deine Nutzer-ID (die Menünamen können je nach HA-Version abweichen):

1. Schalte in deinem HA-Profil den „Erweiterten Modus“ ein, falls es den Schalter gibt.
2. Öffne Einstellungen → Personen → Reiter „Benutzer“.
3. Tippe deinen Benutzer an.
4. Kopiere den Wert bei „ID“.
5. Trage ihn in der Add-on-Konfiguration bei `besitzer` ein.
6. Speichere und starte das Add-on neu.

Die App selbst zeigt die Nutzer-ID derzeit **nicht** an.

### Weitere Optionen

| Option | Standard | Bedeutung |
|---|---|---|
| `ha_sensoren` | aus | Legt `sensor.fitness_training_heute` und `sensor.fitness_einheiten_woche` an. Alle HA-Benutzer sehen diese beiden Werte. |
| `direktzugang` | aus | Zweiter Zugang für die App ohne HA-Anmeldung. **Noch nicht nutzbar**, weil die Oberfläche keine Geräteschlüssel erzeugen kann. Lass die Option aus. |
| `erlaubte_nutzer_ids`, `adf_startdatum`, `adf_startet_mit` | | Nur für die einmalige Übernahme aus Version 0.3. |

### Umstieg von Version 0.3

Beim ersten Start übernimmt Version 1.0 die alten Daten automatisch und einmalig. Die alte Datenbank bleibt liegen. Übungen ohne Gegenstück werden zu „eigenen Übungen“. Fotos zu Übungen und alte Knie-Einstufungen werden nicht übernommen. Erfasse deine Beschwerden danach neu. Scheitert die Übernahme, startet das Add-on leer und ändert nichts. Die Meldung steht im Protokoll des Add-ons.

## Add-on aktualisieren

1. Lege ein Home-Assistant-Backup an.
2. Öffne die Add-on-Seite von „Fitness“.
3. Tippe auf „Aktualisieren“. Fehlt der Knopf, siehe [Fehlerhilfe](fehlerhilfe.md#update-kommt-nicht).
4. Aktualisiere danach auch die Android-App.

## Backups

- Ein Home-Assistant-Backup enthält die Add-on-Daten. Das Add-on wird dafür kurz angehalten.
- Zusätzlich legt das Add-on jeden Tag eine interne Sicherung an und behält die letzten sieben. Einen Knopf zum Wiederherstellen dieser Sicherungen gibt es **noch nicht**.
- Wenn du das Add-on deinstallierst, werden seine Daten gelöscht. Sichere vorher.

## Android-App über Obtainium

Obtainium ist eine App, die andere Apps direkt von ihrer Download-Seite installiert und aktualisiert.

**Vorher:** Der Betreiber muss die Anmeldeseite mit dem richtigen Fingerabdruck veröffentlicht haben (siehe [Release](release.md)). Android prüft sie bei der Installation.

1. Installiere Obtainium.
2. Erlaube Obtainium „Unbekannte Apps installieren“, wenn Android fragt.
3. Tippe auf „App hinzufügen“ und trage `https://github.com/<konto>/fitness` ein.
4. Für Testversionen (im Namen steht `-rc`): Schalte „Vorabversionen einbeziehen“ ein.
5. Ist das Repository privat, hinterlege in Obtainium ein GitHub-Token mit Leserecht. Ein Token ist ein Zugangsschlüssel.
6. Installiere die Datei `fitness.apk`.

**Signatur:** Jede Version ist mit demselben Schlüssel unterschrieben. Android installiert ein Update nur, wenn die Unterschrift passt. Eine Datei namens `fitness-unsigniert.apk` lässt sich nicht installieren.

### „Standardmäßig öffnen“ prüfen

1. Öffne die Android-Einstellungen → Apps → Fitness.
2. Tippe auf „Standardmäßig öffnen“.
3. Die Adresse der Anmeldeseite (`<konto>.github.io`) muss aktiv sein.

Ist sie nicht aktiv, funktioniert die Anmeldung trotzdem meist über einen Zwischenschritt (siehe unten).

## In der App bei Home Assistant anmelden

Du findest alles unter: Profil-Knopf oben rechts → „Einstellungen öffnen“ → „Verbindung und Gerät“.

1. Gib bei „Adresse von Home Assistant“ deine https-Adresse ein.
2. Tippe auf „Mit Home Assistant anmelden“.
3. Melde dich im Browser-Fenster an. Dein Passwort gibst du nur bei Home Assistant ein. Dieses Verfahren heißt OAuth.
4. Android öffnet danach wieder die App. Das geschieht über einen „App-Link“, also eine Web-Adresse, die zur App gehört.
5. Erscheint stattdessen eine Seite mit „Zurück zur Fitness-App“, tippe auf den Knopf.
6. Erscheint in der App „Add-on suchen“, tippe darauf.
7. Prüfe unter „Sync mit Home Assistant“, ob „Verbunden“ erscheint.

### Alternative: Langzeit-Zugriffstoken

1. Erstelle in deinem HA-Profil unter „Sicherheit“ ein Langzeit-Zugriffstoken.
2. Gib in der App die Adresse ein.
3. Öffne „Stattdessen Token einfügen“, füge das Token ein und tippe auf „Mit Token anmelden“.

Das Token ist so mächtig wie dein Passwort. Schick es niemandem und lösche es in HA, wenn du es nicht mehr brauchst.

„Abmelden“ in der App löscht das Token nur auf dem Handy. In Home Assistant bleibt es gültig, bis du es im Profil unter „Sicherheit“ löschst.

### Weitere Knöpfe in diesem Bereich

- „App-Sperre einschalten“: Die App fragt beim Öffnen nach Fingerabdruck oder Bildschirmsperre.
- „Benachrichtigungen erlauben“ und „Genauen Alarm erlauben“: für den Pausentimer. Die Knöpfe erscheinen nur, wenn die Erlaubnis fehlt.

## Panel in Home Assistant

Der Eintrag „Fitness“ in der Seitenleiste zeigt dieselbe Oberfläche im Browser. Du musst dich dort nicht extra anmelden. Der Browser gilt als eigenes Gerät namens „Browser (HA)“.

## Sync verstehen

„Sync“ heißt: Geräte gleichen ihre Änderungen über das Add-on ab.

- Du kannst mehrere Geräte nutzen. Ändern zwei Geräte dasselbe Feld, gewinnt die neuere Änderung.
- Jedes Gerät speichert zuerst bei sich. Ohne Verbindung arbeitest du weiter. Die Änderungen werden später gesendet.
- Die App und das Panel senden beim Start, kurz nach einer Änderung und alle zwei Minuten, solange sie sichtbar sind. Die Android-App versucht es außerdem etwa stündlich im Hintergrund.
- Sofort abgleichen: Einstellungen → „Sync mit Home Assistant“ → „Jetzt synchronisieren“.
- Das Panel braucht zum Laden eine Verbindung zu Home Assistant. Für Training ohne Netz nimm die Android-App.
- Öffne die App im Browser nur in **einem** Tab. Ein zweiter Tab wartet, bis der erste geschlossen ist. Bei einer http-Adresse gibt es diesen Schutz eventuell nicht.

## Datenschutz

**Wo liegen die Daten?**

- Auf dem Handy: in der Datenbank der App.
- Im Browser: im Speicher dieses Browsers für deine HA-Adresse.
- Auf Home Assistant: in den Daten des Add-ons und in deinen HA-Backups.
- Körperfotos: nur auf dem Gerät, auf dem du sie aufgenommen hast. Sie werden nicht synchronisiert.

Das Add-on schreibt keine Nutzdaten in sein Protokoll.

**Geteilte Geräte:** Das Panel speichert deine Daten im Browser. Sie bleiben dort auch nach dem Abmelden von Home Assistant. Ein anderer Administrator am selben Browser könnte sie sehen. Nutze das Panel nicht auf geteilten Geräten oder verwende ein eigenes Browser-Profil. Willst du die Daten entfernen, lösche die Website-Daten für deine HA-Adresse. Sorge vorher dafür, dass alles gesendet ist.

**Export:** Einstellungen → „Daten sichern“ → „Daten exportieren“ erzeugt eine Datei mit Training, Plänen, Körperwerten, Beschwerden und Fasten. Die Datei ist nicht verschlüsselt. Bewahre sie sicher auf. Bilder sind nicht enthalten.
