# Fitness

Eigene Fitness-App: Kotlin-Hülle (Android) + gemeinsame Web-Oberfläche (TypeScript) im WebView, Sync über ein Home-Assistant-Add-on.
Architektur und Pakete: siehe `docs/` bzw. die Planungsdokumente (`architektur.md`, `umsetzungsplan.md`).

| Ordner | Inhalt |
|---|---|
| `data/` `render/` `tools/` | Übungs-/Beschwerdendaten (Quelle) und Python-Pipeline, Animations-Runtime, Prüfwerkzeuge |
| `web/` | npm-Workspace (TypeScript): `core/` `ui/` `render/` `platform/` `tests/` |
| `android/` | Gradle-Projekt (`app/`), lädt das web-Bundle aus den Assets (WebViewAssetLoader) |
| `addon/` | HA-Add-on: Python-Stdlib-Server, Dockerfile, `config.yaml.vorlage`, Tests |
| `docs/` | Dokumentation (`SPEC.md`, `entwicklung.md`) |
| `.github/` | CI (`workflows/ci.yml`), Dependabot |

Nutzerdaten (Training, Gewicht, Beschwerden) liegen nie in diesem Repo; sie bleiben auf dem Gerät und im Add-on-Ordner `/data`.

## Schnellstart (lokal, nur Python nötig)
```
sh tools/install_hooks.sh                 # Datenschutz-Hook
python3 data/merge.py --quiet             # Daten prüfen/mergen (schreibt data/exercises.json)
python3 tools/conditions_build.py --check
python3 tools/conditions_erkennung_test.py && python3 tools/conditions_sim.py
python3 tools/check_descriptions.py --ohne-posen && python3 tools/muskel_check.py
python3 render/tests/run_kaputt.py        # ca. 3 Min
python3 -m unittest discover -s addon/tests
python3 tools/check_repo_privat.py
```
Web: `cd web && npm install && npm run typecheck && npm run lint && npm test && npm run build && npm run e2e`.
Android: baut in CI (`.github/workflows/ci.yml`); lokal braucht es JDK 21 + Android-SDK, dann `cd android && ./gradlew assembleDebug` (web-Bundle vorher nach `app/src/main/assets/web/` kopieren).

## Lizenz
Offen – der Eigentümer entscheidet (kein LICENSE bis dahin; ohne Lizenz gilt „alle Rechte vorbehalten“).
