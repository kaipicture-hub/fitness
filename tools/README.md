# tools/ – Entwicklungswerkzeuge

**tools/ wird nie ausgeliefert** (weder ins HA-Add-on noch in eine App). Hier liegen nur Hilfsskripte,
Lint-Konfiguration und einmalige Migrationsreste.

| Datei | Zweck |
|---|---|
| `lint_personenbezug.json` | Regex-Sperrliste (Seitenangaben, Grad, Diagnosen), von `data/merge.py` gelesen, falls vorhanden |
| `lint_personenbezug.local.json` | lokale, projektspezifische Ergänzung (Personennamen) – nie einchecken, nie ausliefern; `merge.py` scannt damit auch alle Dateien unter `data/` |
| `parts_edit.py` | Hilfsfunktion zum Bearbeiten von `data/parts/*.json` (Quelle) |
| `beispiele_md.py` | erzeugt handytaugliche Stichproben als Markdown |
| `migration/` | einmalige v1→v2-Migration und Patches `v3_patch.py`, `v3b_patch.py` (nicht erneut ausführen); `knie_orakel.json` (nur IDs und Stufen, ohne Texte) nach dem Belastungs-Abgleich löschen; `knie_alt.json` ist gelöscht |
| `archiv_v1/` | Hinweis auf den stillgelegten v1-Generator |
| `wger_index.txt`, `wger_sorted.txt` | Namensindex des wger-Abzugs für die Zuordnung |

## Inhaltspaket und Golden (WP1/WP2)
- `python3 tools/content_build.py [--out dist/content] [--ohne-pipeline] [--streng] [--vorher ALT] [--reproduzierbar]` – baut das versionierte Inhaltspaket (Manifest mit SHA-256, Größenbericht, Delta, Datenschutz-Lint). Neue Übungs-IDs: `--register-aktualisieren` (data/id_register.json).
- `python3 tools/golden_export.py [--check|--nur-zaehlung]` – erzeugt `web/tests/golden/` aus den Python-Referenzen; `--check` = CI-Drift-Prüfung.
