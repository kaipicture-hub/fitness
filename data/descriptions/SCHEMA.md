# Schema Übungsbeschreibungen (v2)

Datei: `data/descriptions/descriptions.json` = `{"version": 2, "beschreibungen": [ … ]}` (702 Einträge, IDs = `exercises.json`). Ursprungsdateien (Pilot, Batch 1–5) liegen unter `_quellen/`.
Eine Beschreibung je Übungs-ID (umbenannte IDs über `data/id_umleitungen.json`). Zentrale Textbausteine: `bausteine.json`. Stil: `out/review/agent4_stilleitfaden.md`.

```json
{
  "id": "liegestuetz",
  "kurz": "…",                         // 1 Satz, ≤ 20 Wörter
  "ausgangsposition": "…",             // 1–2 Sätze, ≤ 30 Wörter
  "schritte": [                         // 3–6
    {"text": "…", "phase": "oben"}      // ≤ 15 Wörter; phase = Keyframe-Name der Posen-Datei (optional ohne Pose)
  ],
  "cues": ["…"],                        // 2–3, ≤ 6 Wörter; Pose-Cues wortgleich enthalten
  "fehler": [                           // 2–3
    {"titel": "…", "korrektur": "…", "pose_fehler": "huefte-haengt"}   // pose_fehler optional = Fehler-ID der Posen-Datei
  ],
  "atmung": "…",                        // ≤ 12 Wörter
  "tempo": {                            // genau eine von sieben Formen (Feld "art"), siehe Tabelle unten
    "art": "wdh", "exz": 2, "halt_exz": 1, "kon": 1, "halt_kon": 0, "text": "…"
  },
  "tipps": {
    "einsteiger": {"text": "…", "progression": ["liegestuetz-negativ"], "anpassungen": ["knie"]},
    "profi":      {"text": "…", "progression": ["liegestuetz-diamant"], "anpassungen": []}
  },                                    // Teil-Objekt oder null, wenn nichts Passendes (nichts erfinden)
  "sicherheit": "kraft"                 // Schlüssel in bausteine.json → sicherheit
}
```

## Tempo-Arten (`tempo.art`)
`text` ist immer Pflicht (reiner Text, Anzeige). Das Prüfskript vergleicht alle Zeitangaben im Text („3 s“, „20–30 s“, „1–2 Min.“) mit den strukturierten Werten; Text und Struktur dürfen sich nicht widersprechen und keine Zeit fehlen oder zusätzlich vorkommen.

| art | Felder (Sekunden, `[min, max]` oder Zahl) | Einsatz | Bedingung |
|---|---|---|---|
| `wdh` | `exz`, `halt_exz`, `kon`, `halt_kon` (ganze Zahlen ≥ 0; `exz` = nachgebender Weg, `halt_exz` = Halten danach, `kon` = anspannender Weg, `halt_kon` = Halten danach) | Kraft mit gleichmäßigem Wiederholungsrhythmus | `exz` oder `kon` > 0; kein „explosiv“ im Text; nicht bei tracking `zeit`/`zeit_gewicht`. Mit „je“/„pro“ gilt eine Zahl für alle gleichen Werte („2 s je halber Kreis“). Richtungswörter im Text (ab/senken = exz, hoch/ziehen/drücken = kon, halten/unten/oben = Halten) müssen zum Wert passen |
| `halten` | `halten_s` `[min, max]`, `seiten` 1 oder 2 | Dehnen, Isometrie, Halte-/Trageübungen mit Zusatzgewicht | tracking `zeit` oder `zeit_gewicht`; Text nennt genau `halten_s` |
| `intervall` | `arbeit_s` und/oder `wdh` (Wiederholungen je Runde), optional `pause_s`, `runden` (auch Sätze/Läufe/Durchgänge) | HIIT/Cardio-Intervalle ohne Wiederholungsrhythmus | `arbeit_s` oder `wdh` nötig; typ `cardio`/`hiit`/`aufwaermen` oder tracking `zeit_cardio`/`distanz_zeit`; Text nennt Arbeit und Pause, `wdh`/`runden` als Zahl im Text |
| `explosiv` | optional `exz` (kontrolliertes Absenken/Ausholen, s), optional `pause_wdh_s` (Pause zwischen Wdh.) | Sprünge, olympische Lifts, Würfe, Kettlebell-Swing, Push-Press, Thruster, Muskelup | nicht bei Haltetracking; Text beschreibt „explosiv“ (kein Rhythmus für den schnellen Teil) |
| `strecke` | `strecke_m` `[min, max]`, optional `pause_s`, `gaenge` | Tragen/Gehen mit Last, Schlitten (tracking `distanz_gewicht`) | tracking `distanz_gewicht` oder `distanz_zeit` |
| `dauer` | nur Text (Sprechtest, Dauer, Frequenz) | Ausdauergeräte, Gehen, Laufen, Schwimmen, Seilspringen am Stück | typ `cardio` oder tracking `zeit_cardio`/`distanz_zeit`; Text-Zeiten werden nicht geprüft |
| `frei` | nur Text | langsame Bewegungsabläufe ohne Rhythmus je Wiederholung (Türkischer Aufstieg, Aufstehen vom Boden, Sonnengruß, Fuß-Alphabet) | Text beschreibt Takt in Worten |

Entscheidung Strecke: Gehstrecken mit Last (Farmer's Walk, Carry, Schlitten) bekommen eine eigene Art `strecke`, weil die App Meter, Pause und Gänge strukturiert braucht; `dauer` bleibt für Ausdauer nach Sprechtempo (Gehen, Laufen, Rad).

## Regeln (vom Prüfskript `tools/check_descriptions.py` erzwungen)
- Alle Pflichtfelder außer `tipps.*` vorhanden; Längen wie oben.
- `schritte[].phase` und Reihenfolge: gültige Keyframe-Namen; alle Keyframes der Pose kommen vor.
- Alle `cues` der Posen-Datei stehen wortgleich in `cues` (max. 3 insgesamt).
- `pose_fehler` nur gültige Fehler-IDs der Posen-Datei; jeder Pose-Fehler kommt vor.
- `tipps.*.progression` ⊆ `progression.vorher` (Einsteiger) bzw. `.nachher` (Profi); `anpassungen` ⊆ `anpassungen[].id` in `exercises.json`.
- `tempo.art` und Felder wie in der Tabelle oben; Tempo-Text gegen strukturierte Werte geprüft.
- `tipps.*.progression` müssen in `exercises.json` existieren.
- `descriptions.json`: genau eine Beschreibung je ID aus `exercises.json`, keine fehlenden oder überzähligen IDs.
- `sicherheit` ∈ Schlüssel von `bausteine.json`: `kraft`, `kraft-frei`, `dehnen`, `cardio`, `balance`, `plyometrie` (Sprünge/Landungen), `faszien` (Rolle/Massageball), `olympisch` (Technik vor Gewicht, Gewicht fallen lassen/absetzen), `kopfueber` (Handstand/Inversion an der Wand, seitlich abrollen), `sanft` (sanfte Reha-/Mobilisationsübungen ohne Gewicht: angenehmer Bereich, bei Kribbeln/Taubheit aufhören; 15 Übungen).
- Keine Personennamen, kein Personenbezug (Sperrliste `tools/`), keine Diagnosen, kein „man/sollte“, kein „!“, keine Emojis.
- Reiner Text, kein Markdown.
- Kein Feld für Beschwerden: „Vorsicht/So geht's“ erzeugt die App aus `belastung` + `anpassungen`.

## Anzeige-Zuordnung (App)
Kopf: Name + Kurz. Block „So geht's“: Ausgangsposition + Schritte (nummeriert, Phase-Schritt springt zum Keyframe der Animation). Cues als Chips. Aufklappbar: Fehler, Atmung & Tempo, Tipps, Sicherheit. Phasentitel/-text der Animation (`phasen`) bleiben in der Posen-Datei (Screenreader), nicht hier.
