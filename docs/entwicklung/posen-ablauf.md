# Posen-Ablauf (Bau → Opus-Gate → Auslieferung)

Kurzfassung der Arbeitsregeln für neue Übungsposen. Format: `data/poses/FORMAT.md`. Normen: `data/poses/normen.json`.

## Rollen

- **Bau (Sonnet):** baut Posen, kalibriert nichts Abgenommenes, ändert `normen.json` nie.
- **Opus-Gate:** prüft Bilder und Zahlen, kalibriert (≤ 3° bzw. ≤ 2 cm je Wert, sonst zurück an Bau), passt Normen an, trägt die Pose in `posen_abgenommen` ein, kompiliert, committet.
- Nur abgenommene Posen werden kompiliert und ausgeliefert (`render/tests/test_sperre.py`).

## Bau einer Familie

1. Bauskript `tools/pbatch/pNN_<familie>.py` (reproduzierbar, nutzt `tools/pbatch/lib.py`). Nächste freie Nummer nehmen.
2. **Eichpose zuerst** (Grundübung der Familie), dann Varianten aus der Eichpose ableiten.
3. Fehler- und Anpassungsspuren aus `data/exercises.json` (Fehler, Anpassungen) und den Familiennormen in `normen.json`.
4. Asymmetrische Übungen: `"mirror": false`, `"asymmetrisch": true`. Kurzhantel-Achse `achse: "hand"`.
5. Prüfung: `python3 render/pose3d.py data/poses/<id>.json --check` → **0 Fehler, 0 Warnungen** (bekannte, begründete Warnungen im Protokoll nennen).
6. Kaputtfall: je Familie mind. ein absichtlich falscher Fall in `render/tests/kaputt/` + Eintrag in `render/tests/run_kaputt.py` (nur ergänzen, vor dem Bearbeiten neu lesen – parallele Agenten). `python3 render/tests/run_kaputt.py` muss grün sein.
7. Prüfmaterial für Opus (außerhalb des Repos):
   - Kontaktbögen hell + dunkel: `python3 render/tools/preview3d.py <id> --kf -o <out>/<id>_kf.png` (+ `--dark`), alle Spuren (`--tracks`).
   - GIF: `sh tools/pbatch/gif.sh <id> <out>`.
   - Bilder selbst ansehen, `protokoll.md` mit Befunden und offenen Punkten.
8. Nicht nach `data/poses_kompiliert/`, nicht in `posen_abgenommen`, keine Commits (macht der Hauptagent).
9. `python3 tools/check_repo_privat.py` sauber (keine Personennamen, keine absoluten Pfade).

## Prüfklassen (Auswahl)

- S1–S5: Gelenkgrenzen, physiologische Bereiche, Fixpunkt-Reste, Bodenkontakt, Tempo/Umkehr.
- S6/S7: Körper nicht in Lehne/Gerät. S8: Hand nicht in Fläche. S9/S10: Requisitenlage, Griffachsen.
- HA: Hantelachse folgt der Hand. Zehengelenk `toe_l/r` (0–85°), Beckendrehung `pelvis_rot`.

## Opus-Gate

- Bögen und GIFs aller Spuren ansehen (Front + Seite synchron, keine Überschneidung, Muskelfarben: Haupt rot, Neben blau, Dehnung grün schraffiert).
- Kalibrieren ≤ 3°/2 cm, Normen schärfen, `posen_abgenommen` ergänzen.
- `python3 render/pose3d.py --compile-all`, `python3 render/tests/run_kaputt.py`, `python3 -m pytest render/tests -q`, `python3 tools/content_build.py`, `python3 tools/golden_export.py --check`.
