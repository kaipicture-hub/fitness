# Inhalt für das Repo `kaipicture-hub.github.io`

Alles in diesem Ordner (auch `.nojekyll` und `.well-known/`) in die oberste Ebene des öffentlichen Repos
`kaipicture-hub.github.io` legen, dann Settings → Pages → Branch `main`, Ordner `/ (root)`. Diese README muss nicht mit.

| Datei | Zweck |
|---|---|
| `.nojekyll` | ohne sie liefert GitHub Pages `.well-known/` nicht aus |
| `.well-known/assetlinks.json` | beweist Android, dass die Domain zur App gehört |
| `fitness/index.html` | client_id `https://kaipicture-hub.github.io/fitness/` |
| `fitness/auth-callback/index.html` | Ausweichseite, falls Android die App nicht selbst öffnet |

## Fingerabdruck eintragen

Nach dem Erzeugen des Keystores (nur der Fingerabdruck ist öffentlich, die `.jks`-Datei nie ins Repo):

    keytool -list -v -keystore fitness-release.jks -alias fitness

Die Zeile `SHA256:` (32 Paare wie `AB:CD:…`) in `.well-known/assetlinks.json` anstelle der Nullen einsetzen.
Alternativ steht er nach dem ersten signierten Release in der Zusammenfassung des Laufs „Release“.

**Reihenfolge:** Die Datei muss mit dem echten Fingerabdruck online sein, *bevor* die App installiert wird. Android prüft
den Link bei der Installation (und bei Updates); war die Datei da noch falsch, erst nach dem nächsten Update erneut
(oder per `adb shell pm verify-app-links --re-verify de.kaipicture.fitness`).

## Prüfen, ob Android den Link verifiziert hat

- Handy: Einstellungen → Apps → Fitness → Standardmäßig öffnen: `kaipicture-hub.github.io` muss als
  unterstützter Link aktiv sein.
- Mit adb: `adb shell pm get-app-links de.kaipicture.fitness` → `verified`.
  Erneut prüfen lassen: `adb shell pm verify-app-links --re-verify de.kaipicture.fitness`.
- In der App wäre das ab Android 12 (API 31) über `DomainVerificationManager.getDomainVerificationUserState`
  abfragbar. Die App tut das nicht: Die Rückleitung ist in beiden Fällen dieselbe; scheitert die Verifikation,
  erscheint die Ausweichseite mit Knopf.

Debug-Builds tragen einen anderen Schlüssel, dort erscheint immer die Ausweichseite.
