# Entwicklung (Stand WP0)

## Datenschutz
- `tools/check_repo_privat.py` prüft Dateien auf Geheimnisse, Schlüssel-/Datenbankdateien, E-Mail-Adressen, Heimpfade und auf die Namens-Sperrliste. Treffer werden nur mit Datei/Zeile gemeldet, nie mit Text.
- Lokal: Sperrliste `tools/lint_personenbezug.local.json` (Schlüssel `muster_lokal`, in `.gitignore`, nie einchecken). Hook: `sh tools/install_hooks.sh`.
- CI: GitHub-Secret `FITNESS_PRIVAT_PATTERNS` (JSON-Liste oder ein Regex je Zeile, dieselben Muster wie `muster_lokal`). Es wird nur bei `push` an den Job gereicht, nie bei Pull Requests; ohne Secret laufen nur die generischen Muster (Hinweis im Log).

## Gradle-Wrapper
`android/gradle/wrapper/gradle-wrapper.jar` wurde offline mit `gradle wrapper --gradle-version 8.14.3` aus der lokal installierten Gradle-Distribution erzeugt (kein Download). CI prüft ihn mit `gradle/actions/wrapper-validation`. Offen: `distributionSha256Sum` in `gradle-wrapper.properties` (Prüfsumme siehe gradle.org/release-checksums).
Neu erzeugen: `cd android && gradle wrapper --gradle-version <x> --distribution-type bin`.

## Abhängigkeiten
Versionsangaben, die offline nicht prüfbar waren, tragen `TODO(in CI prüfen)`: `android/gradle/libs.versions.toml`, `android/app/build.gradle.kts` (compileSdk), `web/package.json` (Hauptversionen als Bereiche), `requirements-dev.txt`. `web/package-lock.json` fehlt noch: Der erste CI-Lauf lädt ihn als Artefakt `web-lock` hoch; einchecken, danach `npm ci` + `cache: npm`.

## Bekannte offene Punkte
- `tools/check_descriptions.py` (ohne `--ohne-posen`): 53 Meldungen – die Beschreibungen sind noch nicht an die neuen Pose-Dateien angeglichen (Keyframe-Schritte, Cues, Pose-Fehler). In CI als nicht-blockierender Schritt.
- Skripte `tools/build_mockup.py`, `shoot_mockup.py`, `contrast_check.py`, `nutrition_shots.sh`, `render/tools/legende_shot.js` erwarten Mockup-Ausgaben unter `out/` (nicht im Repo, gitignored).
- `data/merge.py`: wger-Abzug nicht im Repo (`--wger` oder `FITNESS_WGER_JSON`); ohne ihn sind `wger_id`s „ungeprüft“.
