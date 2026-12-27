# Fehlerhilfe

Sichere im Zweifel zuerst deine Daten: Einstellungen → „Daten sichern“ → „Daten exportieren“. Deinstalliere die App nicht und lösche keine Website-Daten, solange noch etwas ungesendet ist.

## Sync zeigt einen Fehler

Du findest den Zustand unter Einstellungen → „Sync mit Home Assistant“.

| Meldung | Lösung |
|---|---|
| „Offline“ | Prüfe das Netz und ob Home Assistant läuft. Die Änderungen werden später gesendet. |
| „Zugriff abgelehnt“ (Browser) | Lade die Seite neu. Bleibt es dabei, prüfe die Option `besitzer`. |
| „Zugriff abgelehnt“ (Android) | Melde dich unter „Verbindung und Gerät“ ab und neu an. Prüfe `besitzer`. |
| „App oder Add-on aktualisieren“ | Bringe beide auf den neuesten Stand. |
| „Synchronisierung fehlgeschlagen“ | „Jetzt synchronisieren“. Hilft das nicht, starte das Add-on neu und lies sein Protokoll. |

## „Nicht synchronisiert“: Änderungen abgelehnt

Das Add-on hat einzelne Änderungen nicht angenommen. Sie bleiben auf dem Gerät.

1. Lies die Liste unter dem Hinweis.
2. „Der Wert ist ungültig“: Ändere den Wert und speichere erneut.
3. „Die Gerätezeit weicht zu stark ab“: Stelle am Gerät die automatische Uhrzeit ein.
4. „Daten wurden auf eine Sicherung zurückgesetzt …“: Die App ist zu alt für einen Rücksprung. Aktualisiere sie (siehe „Backup wiederherstellen“).
5. „Meldung ausblenden“ entfernt nur den Hinweis. Die abgelehnte Änderung wird dadurch nicht gesendet.

## „Fitness ist schon in einem anderen Tab offen“

1. Schließe den anderen Tab oder das andere Fenster.
2. Warte kurz. Es geht von selbst weiter.

## „Nicht gespeichert“ oder Speicher voll

1. Tippe auf „Daten exportieren“.
2. Schaffe Platz auf dem Gerät.
3. Im Browser: Nutze kein privates Fenster und erlaube das Speichern für deine HA-Adresse.
4. Schließe die App erst, wenn die Meldung weg ist oder der Export gesichert ist. Sonst gehen neue Eingaben verloren.

## Anmeldung in der Android-App klappt nicht

Hinweis: Diese Anmeldung ist noch nicht auf echten Geräten getestet.

- **„Nur HTTPS ist erlaubt“:** Verwende die https-Adresse.
- **Seite „Zurück zur Fitness-App“ statt App:** Tippe auf den Knopf. Prüfe „Standardmäßig öffnen“ unter Android-Einstellungen → Apps → Fitness.
- **App-Link nicht aktiv:** Der Betreiber muss prüfen, ob unter `https://<konto>.github.io/.well-known/assetlinks.json` der richtige Fingerabdruck steht. Android prüft das bei Installation und Updates.
- **„Home Assistant nicht erreichbar oder Anmeldung abgelehnt“:** Öffne deine Adresse im Handy-Browser. Lädt sie nicht oder erscheint eine Zertifikatswarnung, behebe das zuerst. Die App nimmt nur Zertifikate an, denen Android von sich aus vertraut (z. B. Let's Encrypt). Ein selbst signiertes Zertifikat oder eine eigene Zertifizierungsstelle funktioniert nicht.
- **„Kein Anmeldeversuch offen“:** Starte die Anmeldung in der App neu.
- **„Kein Fitness-Add-on gefunden“:** Ist das Add-on installiert und gestartet? Bist du Administrator?
- Als Ausweg: Melde dich mit einem Langzeit-Zugriffstoken an (siehe [Installation](installation.md#alternative-langzeit-zugriffstoken)).

## Add-on meldet 403 oder „nicht freigegeben“

„403“ heißt: Zugriff verboten.

1. Rufe die App über die Seitenleiste auf, nicht über eine eigene Adresse mit Port.
2. Vergleiche die Nutzer-ID in `besitzer` mit deiner ID in Home Assistant. Ein Benutzername ist falsch.
3. Ist `besitzer` leer, trage deine ID ein.
4. Speichere und starte das Add-on neu.

## Update kommt nicht

**Add-on:**

1. Öffne im Add-on-Store das Menü mit den drei Punkten und suche nach Updates.
2. Der Betreiber muss den Änderungsvorschlag im Add-on-Repository übernommen haben (siehe [Release](release.md)).
3. Schlägt der Download fehl, sind die Pakete beim ersten Release eventuell noch nicht öffentlich.

**Android:**

1. Öffne Obtainium und suche nach Updates.
2. Bei Testversionen muss „Vorabversionen einbeziehen“ an sein.
3. Ein Release ohne Unterschrift bleibt ein Entwurf. Obtainium sieht ihn nicht.
4. Meldet Android einen Konflikt bei der Installation, passt die Unterschrift nicht. Exportiere zuerst deine Daten und frage den Betreiber.

Ist das Add-on neuer als die App, zeigt die App unter Einstellungen → „Verbindung und Gerät“ den Hinweis „Neue Version verfügbar“ mit einem Knopf zur Download-Seite. Eine neuere App-Version ohne neueres Add-on meldet nur Obtainium.

## Backup wiederherstellen

**Home-Assistant-Backup (empfohlen):**

1. Stelle in Home Assistant das Backup mit dem Add-on „Fitness“ wieder her.
2. Starte das Add-on.
3. Öffne die App auf jedem Gerät und tippe auf „Jetzt synchronisieren“.

Das Add-on erkennt die Wiederherstellung. Alle Geräte gleichen dann einmal vollständig ab. Was nach dem Backup auf einem Gerät noch vorhanden ist, kommt dadurch zurück. Das gilt auch für Daten, die du loswerden wolltest. Für einen echten Rücksprung nimm die internen Sicherungen.

**Interne Sicherungen (echter Rücksprung):** Im HA-Panel unter Einstellungen → „Verbindung und Gerät“ → „Sicherungen“ → „Wiederherstellen“ (nur Besitzer, Häkchen nötig).

1. Das Add-on legt vorher eine Sicherung „vor einer Wiederherstellung“ an. Damit kannst du den Schritt rückgängig machen.
2. Danach gilt auf allen Geräten der Stand der Sicherung. Was seit der Sicherung dazukam, geändert oder gelöscht wurde, ist weg, auch noch nicht Gesendetes.
3. Jedes Gerät legt vor dem Verwerfen automatisch eine lokale Sicherung seines Stands an. Das passiert beim nächsten Abgleich, auf dem Handy spätestens beim nächsten Öffnen der App.
4. Danach erscheint der Hinweis „Auf Sicherung zurückgesetzt“. „Vorherigen Stand speichern“ lädt die lokale Sicherung als Datei. „Verstanden“ blendet den Hinweis aus. Die lokale Sicherung bleibt (die letzten 3).
5. Eine solche Datei unter „Datei importieren“ einlesen holt **alles** von damals zurück, nicht nur einzelne Einträge.

Ältere App-Versionen kennen den Rücksprung nicht. Sie behalten ihren Stand und zeigen ihre Änderungen als „Nicht synchronisiert“. Aktualisiere die App. Danach verwirft sie ihren Stand wie oben.

**Export-Datei:** Einstellungen → „Daten sichern“ → „Datei importieren“.

## Daten auf ein neues Handy bringen

Die App wird **nicht** durch das Android-Backup gesichert.

**Mit Add-on:**

1. Altes Handy: „Jetzt synchronisieren“. Warte auf „Alles gesendet“.
2. Neues Handy: App installieren und anmelden.
3. Warte, bis „Verbunden“ erscheint.

**Ohne Add-on:**

1. Altes Handy: „Daten exportieren“.
2. Übertrage die Datei sicher auf das neue Handy.
3. Neues Handy: „Datei importieren“ → „Jetzt zusammenführen“.

In beiden Fällen ziehen **Körperfotos nicht mit um**. Die App-Sperre und die Anmeldung richtest du neu ein. Lösche das alte Handy erst, wenn du alles geprüft hast.
