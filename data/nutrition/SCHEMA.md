# Ernährungsmodul – Datenmodell (Entwurf v0.1)

Stand 07.12.2026, Agent 7; Opus-Review eingearbeitet (v0.2, Änderungen: `out/nutrition/opus_aenderungen.md`). Deutsch, Du-Form. Allgemein konfigurierbar (kein Personenbezug im Code). Keine Diagnose, keine Therapie.
Fachliche Herleitung und Quellen: `FACHGRUNDLAGEN.md`. Beispiel-/Seed-Daten: `zutaten_basis.json`, `rezepte.json`.

## Grundregeln
- `kh_g` immer **ohne** Ballaststoffe (EU-Konvention). USDA-„Carbohydrate, by difference“ enthält Ballaststoffe → beim Import abziehen.
- Alle Nährwerte intern **je 100 g (oder 100 ml)** in festen Einheiten: `kcal`, `protein_g`, `fett_g`, `kh_g`, `ballaststoffe_g` (Pflicht); optional `zucker_g`, `gesaettigt_g`, `salz_g`, `natrium_mg`.
- `kcal` wird gespeichert (Herstellerangabe), nie aus Makros neu berechnet. Plausibilitätswarnung in der Eingabemaske, wenn |kcal − (4·P + 4·KH + 9·F + 2·Ballaststoffe)| > 20 %.
- IDs: Strings. Eigene Einträge `own_<uuid>`, Open Food Facts `off_<ean>`, BLS `bls_<code>`, Seed `<slug>`. Zeitstempel ISO 8601 UTC; Datum lokal `YYYY-MM-DD`.
- Mahlzeiteneinträge speichern einen **Snapshot** der Nährwerte (`naehrwerte_snapshot`), damit spätere Änderungen/Quellenupdates alte Tage nicht verändern.
- Gewichte in kg, Längen in cm, Energie in kcal (kJ nur Anzeige: kcal · 4,184).

## 1. `lebensmittel` (Food)
| Feld | Typ | Hinweis |
|---|---|---|
| id | string | siehe IDs |
| quelle | enum | `off`, `bls`, `usda`, `eigen`, `rezept`, `seed` |
| quelle_ref | string? | EAN (OFF), BLS-Code, FDC-ID |
| name | string | Pflicht |
| marke | string? | |
| ean | string? | EAN-13/EAN-8/UPC, nur Ziffern |
| je_100g | object | Nährwerte, s. o. |
| einheit | enum | `g` oder `ml` |
| dichte_g_pro_ml | number? | für ml → g (Standard 1) |
| portionen[] | array | `{id, name, menge_g, standard}` z. B. „1 Scheibe“ 30 g, „1 Ei (M)“ 50 g (essbarer Anteil). Genau eine mit `standard: true`; immer zusätzlich implizit „100 g“ und „1 g“. |
| allergene[] | string[]? | OFF-Tags (`en:milk`); Seed-Daten: EU-Hauptallergene deutsch (`milch`, `ei`, `gluten`, `soja`, `fisch`, `krebstiere`, `senf`, `sellerie` …) |
| allergene_moeglich[] | string[]? | je nach Produkt (z. B. Brühe: `sellerie`, `gluten`) → „Etikett prüfen“ |
| nutriscore | enum? | a–e (Anzeige, nicht Berechnung) |
| bild_ref | string? | OFF-Bild-URL, nur Link (Lizenz CC BY-SA, Quelle anzeigen) |
| lizenz | object | `{name:"ODbL 1.0 / DbCL 1.0", attribution:"Open Food Facts"}` bei OFF/BLS (siehe Lizenzhinweis) |
| abgerufen_am | datetime | Cache-Alter |
| unvollstaendig | bool | true, wenn kcal oder Protein fehlt (Eintrag nicht für Tagessummen verwenden, Nutzer ergänzt) |
| verifiziert | bool | Seed-Daten: geprüft gegen BLS/Packung (erst `true`, wenn tatsächlich abgeglichen) |
| pruefung | string? | Prüfvermerk (wer/wann/wogegen, Änderungsgrund) |

## 2. `eigene_lebensmittel`
Gleiches Schema wie Food mit `quelle: "eigen"`, `id: own_…`. Zusatz: `kopie_von` (ID, wenn OFF-Eintrag korrigiert wurde – Original bleibt unverändert, Nutzerkopie hat Vorrang in Suche), `erstellt_am`, `geaendert_am`. Eigene Lebensmittel werden nie an Open Food Facts zurückgeschrieben (Upload nur als bewusste, separate Aktion, später).

## 3. `mahlzeiten_eintraege` (LogEntry)
| Feld | Typ | Hinweis |
|---|---|---|
| id | string | uuid |
| datum | date | lokaler Kalendertag |
| zeit | time? | |
| slot | enum | `fruehstueck`, `mittag`, `abend`, `snack` (Anzeigenamen konfigurierbar) |
| typ | enum | `lebensmittel`, `rezept`, `schnell` (nur kcal/Makros ohne Lebensmittel) |
| lebensmittel_id / rezept_id | string? | |
| menge_g | number | immer in Gramm normalisiert |
| portion_id | string? | angezeigte Portion |
| anzahl_portionen | number? | z. B. 1,5 |
| naehrwerte_snapshot | object | absolute Werte dieses Eintrags |
| geloescht | bool + `geaendert_am` | Soft-Delete für Sync |

## 4. `tagesziele` (DailyTargets, versioniert nach Gültigkeit)
| Feld | Typ | Hinweis |
|---|---|---|
| gueltig_ab | date | Ziele pro Zeitraum, alte Tage behalten ihr Ziel |
| profil | object | `geschlecht` (`m`,`w`,`k.A.`), `alter`, `groesse_cm`, `gewicht_kg`, `zielgewicht_kg?`, `pal` (1,2–2,4), `formel` (`mifflin_st_jeor`) |
| bedarf_kcal | number | GU · PAL (berechnet, überschreibbar) |
| ziel_modus | enum | `halten`, `abnehmen`, `aufbauen` mit `anpassung_prozent` (−25…+15). `abnehmen` gesperrt bei BMI < 18,5, Alter < 18, Gate-Sperre wegen Schwangerschaft/Essstörung. Bei ADF: Esstag Standard `halten`, bis +25 % wählbar, `abnehmen` max. −10 % |
| esstag | object | `{kcal, protein_g, fett_g, kh_g, ballaststoffe_g}` |
| fasttag | object | `{modus: "fix"|"prozent", kcal_fix: 500 (400–800), prozent_vom_bedarf: 25 (15–35), kcal, protein_g, fett_g, kh_g}`; `kcal = max(400, …)` hart, `kcal < esstag.kcal`; `protein_g = min(esstag.protein_g, round(0,4·kcal/4))` ist Ziel, kein Deckel |
| protein | object | `{g_pro_kg: 1.6, bezug: "ist"|"ziel"|"bmi25"|"aerztlich", min_g_pro_kg:1.2, max_g_pro_kg:2.2, aerztlich_g?: number}`. `bezug` automatisch aus berechnetem BMI (< 30 → `ist`; ≥ 30 → `ziel` falls plausibel, sonst `bmi25` = 25·m²). `aerztlich`: kein g/kg-Vorschlag, Nutzer trägt `aerztlich_g` ein, Hinweis > 1,3 g/kg |
| makro_anteile | object | `{fett_pct, kh_pct}` Rest Protein; Fasttag eigene Verteilung |
| makro_anzeige | enum | `gramm`, `prozent`, `beides` |
| wasser_ml | number? | optional |

## 5. `fastenplan` (FastingPlan)
| Feld | Typ | Hinweis |
|---|---|---|
| id, gueltig_ab, gueltig_bis? | | Planwechsel erzeugt neuen Eintrag |
| typ | enum | `kein`, `adf`, `fiveTwo`, `tre` (16:8 u. a.), `custom` |
| adf | object? | `{start_datum, rhythmus: 2}` – Fasttag, wenn (Tage seit `start_datum`) gerade; Verschieben einzelner Tage über `ausnahmen` |
| fiveTwo | object? | `{wochentage: [1,4]}` (ISO 1 = Mo; nicht aufeinanderfolgend empfohlen) |
| tre | object? | `{essfenster_start:"12:00", essfenster_ende:"20:00"}` (Dauer 8 h bei 16:8, frei einstellbar) |
| ausnahmen[] | array | `{datum, typ: "essen"|"fasten"}` Einzeltag überschreiben; `fasten`-Ausnahmen, die zwei Fasttage hintereinander erzeugen, werden abgelehnt |
| erinnerungen | object | `{aktiv, zeit}` lokal |
| gate | object | **Freischaltung**, siehe 5a |

**Tagestyp-Auflösung** `tagestyp(datum)`: erst `ausnahmen`, dann Plan → `esstag` | `fasttag`. TRE ändert den Tagestyp nicht (immer `esstag` mit Zeitfenster-Anzeige).

### 5a. `gate` (Fasten-Check, wichtigster Sicherheitsbaustein)
```
gate: { version: 2, geprueft_am: date, ergebnis: "frei"|"gesperrt"|"aerztlich", bestaetigt_am: date?, pausiert_seit: date?, naechste_pruefung: date }
```
- Beim ersten Aktivieren eines Fastenplans (außer `tre`-Fenster ≥ 12 h) erscheint ein Fragebogen (Ja/Nein/Möchte ich nicht sagen). **Gespeichert wird nur das Ergebnis, nicht die einzelnen Antworten** (Datensparsamkeit; keine Gesundheitsdiagnose im Datensatz).
- Vollständige Fragen- und Regelliste: `FACHGRUNDLAGEN.md` Abschnitt 7 (maßgeblich).
- Hart gesperrt (`gesperrt`, kein Umgehen): unter 18 Jahre, Schwangerschaft/Stillzeit, aktuelle oder frühere Essstörung (oder „möchte ich nicht sagen“), BMI < 18,5 (ab 70 J. < 22, berechnet), Typ-1-Diabetes.
- `aerztlich` (Plan nur nach ausdrücklicher Bestätigung „Ich habe Fastenart und Kalorienziel mit meiner Ärztin / meinem Arzt besprochen“, bei Unterzucker-Medikamenten zusätzlich Dosisanpassung bestätigt; Hinweis bleibt sichtbar): Typ-2-Diabetes, Medikamente mit Essensbezug (Insulin, Sulfonylharnstoffe, Glinide, SGLT2-Hemmer, GLP-1-Mittel, Blutdruck-/Entwässerungsmittel, Blutverdünner, Lithium, Antiepileptika u. a.), Nieren-/Lebererkrankung, Herz-Kreislauf-Erkrankung, Gicht, Gallensteine, Krebs in Behandlung, OP/schwere Krankheit < 3 Monate, ungewollter Gewichtsverlust, Alter ≥ 65. „Möchte ich nicht sagen“ → `aerztlich`.
- Einzige gespeicherte Folge einer Einzelantwort: Nierenerkrankung → `tagesziele.protein.bezug = "aerztlich"` (Einstellung, keine Diagnose).
- **Verlaufsprüfung:** bei jedem Gewichtseintrag/Profil-/Beschwerdewechsel neu auswerten; neues Sperr-Ergebnis → `pausiert_seit` setzen, alle Tage `esstag`. `naechste_pruefung` = `geprueft_am` + 12 Monate.
- Nutzer kann Gate jederzeit neu starten. Ergebnis ändert nie Trainingsdaten.
- Verknüpfung mit `conditions.json`: siehe `FACHGRUNDLAGEN.md` Abschnitt 6 (nur lesend; Beschwerden-Engine unverändert).

## 6. `rezepte` (Recipe) – Format wie `rezepte.json`
`id`, `titel`, `kategorie` (`fruehstueck|mittag|abend|snack`), `portionen` (Basis 1), `zeit_min`, `tags[]` (`vegan`, `vegetarisch`, `pescetarisch`, `glutenfrei`, `ohne-kochen`, `vorbereiten` …), `fasttag_geeignet` (bool), `allergene[]`, `allergene_moeglich[]` (aus Zutaten abgeleitet; bei Tag `glutenfrei` und möglichem Gluten Hinweis „glutenfreie Brühe wählen“), `zutaten[]` `{lebensmittel_id, menge_g, anzeige}`, `schritte[]`, `tipp`, `naehrwerte_je_portion` (berechnet), `protein_kcal_anteil_pct`. Nährwerte werden **immer aus den Zutaten berechnet** (nie von Hand eingetragen); die App rechnet beim Skalieren neu. Nutzer-Rezepte: `quelle: "eigen"`, gleiches Schema. Beim Erfassen eines Rezepts entsteht ein Eintrag `typ: "rezept"` mit Snapshot.
`tageskombis[]`: Vorschläge `{name, rezepte[], kcal, protein_g}` mit kcal ≤ Fasttag-Ziel.

## 7. `favoriten` und `zuletzt`
- `favoriten`: `{objekt_typ: "lebensmittel"|"rezept", objekt_id, hinzugefuegt_am, sortierung}`.
- `zuletzt`: abgeleitet aus `mahlzeiten_eintraege` (letzte 60 Tage, distinct, nach Häufigkeit × Aktualität), kein eigener Speicher nötig; zusätzlich `standard_menge_g` = zuletzt gewählte Menge pro Lebensmittel.
- `mahlzeit_vorlagen`: `{name, slot, eintraege[]}` („Mein Standard-Frühstück“) – optional.

## 8. `koerperwerte` (nur Ernährungsbezug)
`{datum, gewicht_kg, taille_cm?}`. Keine automatische Bewertung („zu viel/zu wenig“); Trend = gleitender 7-Tage-Mittelwert. Gewichtsverlauf nur auf Wunsch sichtbar (Option „Gewicht ausblenden“).

## 9. Offline-Cache Open Food Facts (technisch)
- Tabelle `off_produkte` (gleiches Food-Schema, `abgerufen_am`). Barcode-Treffer und Suchtreffer werden lokal gecacht (LRU, Standard 5 000 Einträge, Ablauf 90 Tage, Nutzereinträge nie löschen).
- Optionaler **Offline-Paket-Download** „Deutschland-Kern“: vorgefilterte JSONL (nur Länder `en:germany`, Pflichtfelder nicht leer, wenige Felder) – Größe siehe `agent7_freigabe.md`. Aktualisierung: kompletter Neuabzug monatlich; OFF bietet nur tägliche Delta-Dateien für Volldumps – eigener Delta-Bau lohnt für Privat-App nicht.
- Lookup-Reihenfolge: eigene Lebensmittel → Favoriten/Zuletzt → lokaler OFF/BLS-Index → Online-API (nur bei Verbindung, Rate-Limit beachten) → „manuell anlegen“.

## 10. Synchronisations-Hinweise (HA-Add-on ↔ Android)
- **Quelle der Wahrheit = Gerät mit Eintrag; Server (HA-Add-on) = Sammelstelle.** Ereignisbasiert: jeder Datensatz hat `id`, `geaendert_am` (UTC, ms), `geloescht`. Merge je Datensatz: Last-Writer-Wins nach `geaendert_am`; Gleichstand → höhere Geräte-ID.
- Mahlzeiteneinträge werden **nur angehängt/soft-gelöscht** (keine Updates auf Summen); Tagessummen werden immer neu berechnet, nie gespeichert (Cache ok).
- Zeitzone: `datum` ist lokales Kalenderdatum und wird beim Erfassen fixiert (Reisen/Zeitumstellung verschieben nichts).
- `tagesziele`/`fastenplan`: versionierte Einträge (`gueltig_ab`), kein Überschreiben – bei Konflikt gewinnt der neuere `gueltig_ab`, bei Gleichstand der neuere `geaendert_am`.
- Nicht synchronisieren: OFF-Cache (pro Gerät aufbaubar), Barcode-Scanner-Einstellungen. Synchronisieren: eigene Lebensmittel, Favoriten, Rezepte, Einträge, Ziele, Fastenplan inkl. `gate.ergebnis`.
- Das `gate` gilt je Konto; Android-Gerät muss es nicht erneut abfragen, zeigt aber die ärztliche Hinweiszeile.
- Backup/Export: JSON-Export aller Tabellen; Import mit ID-Zusammenführung. Kein Cloud-Dienst nötig (privat, offline-fähig).
- Datenschutz: keine Ernährungs- oder Fastendaten an Dritte; OFF-Anfragen enthalten nur EAN bzw. Suchbegriff und einen generischen User-Agent (`AppName/Version (Kontakt)`, ohne personenbezogene Angaben).

## Lizenzhinweis (Kurzfassung)
Open Food Facts: Datenbank ODbL 1.0, Inhalte DbCL 1.0, Produktbilder CC BY-SA 3.0 → Quellenangabe „Open Food Facts“ in der App (Info-Seite + beim Produkt), abgeleitete Datenbanken (z. B. verteilter Offline-Index) wieder unter ODbL. Für eine private App ohne Weitergabe unkritisch; bei Veröffentlichung Anwalt/Lizenztext prüfen. BLS 4.0: kostenfrei nutzbar (MRI, 2025); exakte Weitergabe-/Namensnennungsbedingungen der Lizenzdatei **vor Einbau lesen** (auch im Opus-Review nicht abrufbar: MRI-Seite gesperrt).
