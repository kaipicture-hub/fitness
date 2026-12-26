# Release (für den Betreiber)

Ein Release ist eine neue, veröffentlichte Version. `<konto>` steht für dein GitHub-Konto.

## Stand

- Der komplette Release-Ablauf wurde **noch nie ausgeführt**: Signieren, Images, GitHub-Release, Änderungsvorschlag.
- Die Android-App ist zum Stand dieser Anleitung nicht nachweislich gebaut worden.
- Die Prüfläufe bei GitHub waren noch nicht durchgehend nachgewiesen grün. Plane mehrere Runden ein.

**Anderes Konto:** Im Code stehen feste Adressen des ursprünglichen Kontos. Passe sie vorher an, in `android/app/src/main/kotlin/…/AppConfig.kt`, `android/app/src/main/AndroidManifest.xml`, `.github/workflows/release.yml`, `addon/config.yaml.vorlage` und `docs/github-io/`.

## 1. Repository anlegen

1. Lege das Repository `fitness` an.
2. Entscheide: öffentlich oder privat. Öffentlich sind Code und Lauf-Protokolle für alle lesbar. Privat brauchst du für Obtainium ein Token, und die kostenlosen Laufzeiten sind begrenzt.
3. Bei öffentlich: Settings → Actions → General → „Require approval for all outside collaborators“.
4. Schütze dein Konto mit Zwei-Faktor-Anmeldung.

## 2. Keystore erzeugen und sichern

Der Keystore ist die Datei mit dem Signierschlüssel. Du erzeugst ihn **einmal** auf deinem eigenen Rechner (Java muss installiert sein).

```
keytool -genkeypair -v -keystore fitness-release.jks -alias fitness -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Fitness"
```

`-dname` sorgt dafür, dass dein Name nicht im öffentlich lesbaren App-Zertifikat steht.

- Sichere Datei und Passwort im Passwortmanager und zusätzlich offline.
- **Verlierst du den Schlüssel, sind Updates nur nach Deinstallation möglich. Dabei gehen die Daten auf dem Gerät verloren.**
- Die Datei gehört nie in ein Repository.

In Text umwandeln (Text nicht speichern oder verschicken, nur als Secret einfügen):

- Linux: `base64 -w0 fitness-release.jks`
- macOS: `base64 -i fitness-release.jks`
- Windows PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("fitness-release.jks"))`

Fingerabdruck anzeigen und die Zeile `SHA256:` notieren. Er darf öffentlich sein.

```
keytool -list -v -keystore fitness-release.jks -alias fitness
```

## 3. Umgebung und Secrets

Ein Secret ist ein geheimer Wert, den GitHub verdeckt speichert.

1. Repository → Settings → Environments → New environment, Name `release`.
2. Trage dich bei „Required reviewers“ ein (Freigabe von Hand).
3. „Deployment branches and tags“ → „Selected“ → nur Tags `v*`.
4. Lege **in dieser Umgebung** an:

| Name | Inhalt |
|---|---|
| `ANDROID_KEYSTORE_B64` | Keystore als Text |
| `ANDROID_KEYSTORE_PASS` | Passwort |
| `ANDROID_KEY_ALIAS` | `fitness` |
| `ANDROID_KEY_PASS` | dasselbe Passwort |
| `HA_ADDONS_TOKEN` | optional: „Fine-grained token“ nur für das Repository `ha-addons`, Rechte „Contents“ und „Pull requests“ (Lesen und Schreiben), mit Ablaufdatum |

Optional auf Repository-Ebene (Settings → Secrets → Actions): `FITNESS_PRIVAT_PATTERNS`, Suchmuster für Begriffe, die nie im Code stehen dürfen. Die Signier-Secrets gehören **nicht** auf diese Ebene.

Fehlen alle vier Signier-Secrets, entsteht nur eine unsignierte, nicht installierbare Datei und ein Release-Entwurf. Fehlen nur einige, bricht der Lauf ab.

## 4. Anmeldeseite veröffentlichen

1. Lege das öffentliche Repository `<konto>.github.io` an.
2. Übernimm aus `docs/github-io/` diese Dateien mit gleicher Ordnerstruktur: `.nojekyll`, `.well-known/assetlinks.json`, `fitness/index.html`, `fitness/auth-callback/index.html`. Dateien mit Punkt am Anfang legst du am besten über „Add file → Create new file“ mit vollem Pfad an.
3. Ersetze in `assetlinks.json` die Nullen durch deinen Fingerabdruck.
4. Settings → Pages → Branch `main`, Ordner `/ (root)`.
5. Prüfe: `https://<konto>.github.io/fitness/` zeigt „Fitness“, und `https://<konto>.github.io/.well-known/assetlinks.json` zeigt deinen Fingerabdruck.

**Das muss stehen, bevor jemand die App installiert.**

## 5. Code hochladen und prüfen

1. Lade den Stand auf den Hauptzweig `main` hoch.
2. Öffne „Actions“ und warte, bis alle Prüfungen grün sind.
3. Fehlt `web/package-lock.json`, lade das Artefakt (erzeugte Datei) `web-lock` herunter und checke es als `web/package-lock.json` ein.

## 6. Tag setzen und freigeben

Ein Tag markiert eine Version. Erlaubt sind `v1.2.3` und `v1.2.3-rc1` (Testversion).

```
git tag v1.0.0-rc1
git push origin v1.0.0-rc1
```

Lege das Release **nicht** über „Draft a new release“ an, sonst bricht der Lauf ab.

1. Öffne „Actions“ → „Release“.
2. Gib die wartenden Schritte frei (APK und ha-addons).
3. Prüfe in der Zusammenfassung den Fingerabdruck. Es darf keine Warnung zu `assetlinks.json` erscheinen.

Willst du denselben Tag erneut laufen lassen, lösche vorher das Release und den Zweig `fitness-<Version>` in `ha-addons`.

## 7. GHCR-Pakete öffentlich machen (nur beim ersten Mal)

GHCR ist der Speicher von GitHub für Container-Images, also die fertigen Add-on-Pakete.

1. Profil → Packages.
2. Öffne `fitness-addon-amd64` → Package settings → Visibility → „Public“.
3. Ebenso `fitness-addon-aarch64`.

## 8. Änderungsvorschlag in `ha-addons` übernehmen

Ein „Pull Request“ ist ein Vorschlag für eine Änderung, den du übernimmst („mergen“).

1. Lege auf deinem Home Assistant ein Backup an.
2. Mergen: Pull Request „Fitness <Version>“ in `ha-addons`.
3. Aktualisiere das Add-on in Home Assistant.

Soll eine Testversion noch nicht auf dein Home Assistant, lass den Pull Request offen.

Ohne `HA_ADDONS_TOKEN` entsteht kein Pull Request. Dann übernimmst du `config.yaml` (aus `addon/config.yaml.vorlage` mit richtiger `version`), `DOCS.md` und `CHANGELOG.md` von Hand in den Ordner `fitness/`.

## 9. Handy

Weiter mit [Installation → Android-App](installation.md#android-app-über-obtainium). Teste danach Anmeldung, Sync, Pausentimer und Export auf dem echten Gerät.

## Vor einer Verteilung an andere Geräte

Google führt eine Entwicklerverifizierung für Android-Apps ein, auch außerhalb des Play Store. Prüfe rechtzeitig die aktuellen Regeln. Geplant ist ein kostenloses Konto mit „eingeschränkter Verteilung“, in dem du den Paketnamen der App (`applicationId` in `android/app/build.gradle.kts`) und das Zertifikat registrierst. Das ist **noch nicht erledigt**.
