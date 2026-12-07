# Fitness-App – gemeinsame Spezifikation (Phase 1: Übungsdatenbank) – Version 3

Alle Agenten halten sich an diese Datei. Sprache der Inhalte: Deutsch (Du-Form).
Repo-Wurzel: `fitness/` (Monorepo; Datenpipeline in `data/`, `render/`, `tools/`). Ursprünglich lokaler Projektordner, daher ältere Verweise auf `out/…` (nicht im Repo).

## v3.1-Nachtrag (03.12.2026, nach Opus-Prüfung der Belastungsprofile)
- **38 Faktoren** (statt 35): neu `fuss-seitkippung` (Inversion/Eversion, seitliche Kipp-/Drehlast im Rückfuß), `schulter-horizontal-adduktion`
  (Querzug, AC-Gelenk) und `schulter-innenrotation-last` (Innenrotation bei angehobenem Arm, Impingement-Stellung). Alle 702 Übungen sind
  nachbewertet (fuss-seitkippung 45, horizontale Adduktion 64, Innenrotation 23 Übungen mit Wert > 0; fehlend = 0 bei `belastung_geprueft`).
- `fuss-belastung` Stufe 3 präzisiert: schwere Lasten im Stand (Langhantel, Trap-Bar, Multipresse, Maschine auf den Schultern) oder dynamisch
  (Swing, Clean). Kreuzheben mit Kurzhanteln = 2 (je Bein ≈ 65–85 % KG). `wirbelsaeule-axial` Stufe 1 enthält Kabel-/Bandzug von unten
  (Anker `kabel-curl`; Zug im Sitzen/Liegen = 0).
- Referenzprofile korrigiert: beinpresse + `bauchdruck 2`, kreuzheben + `knie-last 1`, burpee + `knie-last 3` (Familien nachgezogen).
- Sitz-Anpassungen der Schulterdrück-Familie senken zusätzlich `fuss-belastung` (→ 1) und `wirbelsaeule-streckung` (→ 1).
- Knie-Quote der Anpassungen (merge.py) zählt reine Polster-Anpassungen (`aendert` = nur `knien`) nicht mit; ohne sie 32 % (49/154), mit 39 %.
- Änderungsprotokoll: `out/review/faktoren_update.md`. Beschwerde-Regeln (Auflagen A1–A4) folgen in `data/conditions.json`.

## v3-Änderungen (gegenüber v2, Stand 03.12.2026) – zuerst lesen
1. **`belastung_geprueft`** (bool, Pflichtfeld, vorerst überall `false`). Fehlende Faktoren bedeuten „0“ **nur**, wenn
   `belastung_geprueft: true`. Ein leeres oder ungeprüftes Profil gilt in der App bei aktiven Beschwerden nie als unbedenklich,
   sondern als „Vorsicht – noch nicht bewertet“ (Referenzlogik: `bewerte()` in `data/merge.py`). Eine wirklich unbelastete Übung
   hat `{}` **und** `true`. Release-Gate: Existiert `data/conditions.json`, bricht `merge.py` bei jeder ungeprüften Übung ab.
2. **Anpassungen** (`aendert`) müssen einen im Profil vorhandenen Faktor auf einen **kleineren** Wert senken. `merge.py` prüft das,
   sobald `belastung_geprueft` true ist. Ein Ersatz durch eine andere Übung ist keine Anpassung (z. B. Taube → Figur-4). `intensitaet`
   darf nie Teil einer Anpassung sein. Ziel: Knie höchstens 40 % aller Anpassungen mit Statuswirkung, reine Polster-Anpassungen zählen nicht (Report in `merge.py`: Schulter, Rücken,
   Handgelenk, Bauchdruck, Rückenlage, Pressatmung, Seitlage, Fuß/Balance sind abgedeckt).
3. **`intensitaet` wird berechnet** (nie in der Quelle): `typ: hiit` → 3; sonst `met` < 3 → 1, 3 ≤ `met` ≤ 6 → 2, `met` > 6 → 3
   (ACSM). Die Bluthochdruck-Regeln in `conditions_schema_R3.json` v1.1 setzen „Vorsicht“ ab 3. Das MET leichter Kniebeuge-/Ausfallschritt-
   Varianten (`schwierigkeit` ≤ 2) liegt bei 3,0–3,5.
4. **Faktoren** (`data/factors.json`, 38 seit v3.1 – ursprünglich 35 statt 32; je Faktor `anker_ids` mit Übungs-IDs, dazu `referenzprofile`):
   `fuss-belastung` nach Lastanteil je Bein (1 ≲ 25 % KG, 2 ≈ 50–85 % KG, 3 ≥ 100 % KG oder schwere Last im Stand; Gehen = 3), `hueft-rotation` aufgeteilt in
   `hueft-innenrotation` (inkl. Adduktion über die Mitte) und `hueft-aussenrotation`, `hueft-beugung-tief` (Stufe 1 knapp über 90°),
   `schulter-endstellung` (plus Ausholposition Abduktion/Außenrotation; Pullover → `schulter-ueberkopf`), `sprunggelenk-streckung` (ohne
   Doppel-Anker), neu `zehen-streckung`, `knie-scherkraft` nur offene Kette (Sissy Squat/Reverse Nordic nicht mehr Anker), neu
   `knie-scherkraft-hinten` (Beinbeuger, Nordic Curl), `handgelenk-streckung` (inkl. Front-Rack), `pressatmung` (inkl. lange Isometrie).
5. **Datenschutz:** Keine Personennamen in `data/`. Die Sperrliste liegt in `tools/lint_personenbezug.json` (allgemein) und
   `tools/lint_personenbezug.local.json` (Namen); `merge.py` liest sie von dort und scannt zusätzlich alle Dateien unter `data/`.
   `tools/` wird nie ausgeliefert. `vokabular.json` enthält keine Sperrliste mehr.
6. **Neue/geänderte Felder:** `muskel_rolle` (`training` | `dehnung`), `umgebung.moebel_last` (belastet Möbel/Tür; die App zeigt im
   Hotelmodus den Text `vokabular.umgebung_hinweise.moebel_last`), `gewicht_eingabe: scheiben-einseitig` (Landmine, ohne Stangengewicht).
   `gewicht_eingabe: pro-hand` nur bei zwei Geräten gleichzeitig (Einzelhantel/KB = `gesamt`); jede `koerpergewicht_plus`-/`assistiert`-Übung hat
   `koerpergewicht_anteil`. Kategorie = Listenanker nach erstem Hauptmuskel (von `merge.py` erzwungen).
7. **Suche** (`data/suchtests.json`, gemeinsam für `merge.py` und App): Umlaut-Normalisierung, Füllwörter (`vokabular.stoppwoerter_suche`:
   übung(en), für, mit, am …), Ortswörter als Filter (zuhause, gym, hotel), Plural-Stamm auch bei Kurzformen (rdls → rdl), Tippfehler per
   Damerau-Levenshtein (≤ 1 bei ≤ 5 Zeichen, ≤ 2 ab 9 Zeichen), nur wenn kein exakter oder Präfix-Treffer vorliegt. Rangfolge: Phrase,
   Name/Alias, Kategorie/Muskel, Präfix, Tippfehler; danach `prioritaet`.
8. **Equipment:** mehr `ersetzt`-Paare (nur, was immer gilt): `ringe` → `trx`, `rack` → `tueranker`, iso-laterale Scheibenmaschinen →
   Standardmaschine, `liegeergometer` → `ergometer`. Tischbein/Tisch ist niedriger Band-Anker.

## v2-Änderungen (gegenüber v1, Stand 02.12.2026)
1. **Quelle sind `data/parts/<kategorie>.json`.** `data/exercises.json` wird nur noch von `python3 data/merge.py`
   erzeugt (inkl. der abgeleiteten Felder `level` und `orte`). Der v1-Generator ist stillgelegt (`tools/archiv_v1/`).
   Änderungen direkt in `data/parts/*.json` (Hilfsfunktion `tools/parts_edit.py`), danach `merge.py` ausführen.
2. **Entfernt:** `knie`, `knie_hinweis`, `alternativen`. Ersatzübungen berechnet die App zur Laufzeit
   (gleiche `familie`, sonst gleiches `muster` + `bewegung` + Hauptmuskel, verfügbar und belastungskonform).
3. **Neu:** `belastung` (Belastungsprofil, Faktoren in `data/factors.json`, vorerst leer `{}`), `anpassungen`,
   `kurzname`, `typ`, `prioritaet`, `familie`, `progression`, `schwierigkeit`, `bewegung`, `umgebung`, `griff`,
   `griffbreite`, `aufsatz`, `equipment_optional`, `widerstand_stufe`, `koerpergewicht_anteil`, `gewicht_eingabe`,
   `stangengewicht_kg`, `gewicht_schritt_kg`, `met`, `sek_pro_wdh`.
4. **`equipment` ist eine UND-Liste von ODER-Gruppen** (`[["hantelbank","stuhl"],["kurzhanteln"]]`).
   `equipment.json` hat neu `kurzname`, `gruppe`, `standard_vorhanden`, `ersetzt`, `aliases`.
5. **`orte` wird abgeleitet** (nicht mehr gepflegt). Hotelzimmer-Tauglichkeit über `umgebung`.
6. **`level` wird aus `schwierigkeit` abgeleitet** (1–3 anfaenger, 4–6 fortgeschritten, 7–10 profi).
7. **Neue Vokabulare:** Muster `sprung`, `balance`; Tracking `distanz_gewicht`; Muskel-IDs `beckenboden`,
   `fussmuskeln` (Agent 3 ergänzt die Karte); Belastungsfaktoren `stoss` (statt `knie-stoss`), `knie-last`,
   `fuss-belastung`, `sprunggelenk-streckung`, `hueft-rotation`, `arm-stuetz`, `bauchdruck`, `boden-lagewechsel`,
   `seitlage`; präzisiert: `knie-beugung-tief`, `knie-scherkraft`, `knie-rotation`, `schulter-endstellung`, `ellbogen`.
8. **Namenskonvention** „Grundübung (Gerät, Zusatz)“, z. B. „Bankdrücken (Kurzhantel)“, „Rudern (Kabel, einarmig)“.
9. **Kein Personenbezug in Übungsdaten.** `merge.py` lehnt Begriffe wie „rechter/linker“, „Grad 3“, Diagnosen
   (Arthrose, Kreuzband, Fraktur …) in Namen, Aliasen und Anpassungstexten ab (Liste: `tools/lint_personenbezug.json`, seit v3).
   Diagnosebezogenes gehört ausschließlich in `data/conditions.json`.
10. **Umbenannte/zusammengeführte IDs:** `data/id_umleitungen.json` (z. B. `dips-stuhl` → `dips-bank`,
    `lh-kniebeuge-tief` → `lh-kniebeuge`, `schwimmen` → `schwimmen-kraul`). Agenten mit Daten je Übungs-ID
    (Posen, Beschreibungen, Muskeln) gleichen damit ab.

## Ziel
Eine eigene Fitness-App (HA-Add-on, später native Android-App), die bei Übungsmenge,
Qualität und Tracking mit Marktstandard-Apps (Hevy, Strong, Fitbod, Freeletics) mithält.
Alle Grafiken werden selbst erzeugt, im einheitlichen Stil, ohne fremde Bilder.

## Anspruch
Die beste, innovativste Fitness-App am Markt – nicht auf eine Person zugeschnitten.
Personalisierung läuft über Nutzerangaben (Equipment, Ort, Beschwerden), nie fest in den Daten.

## Beschwerden-System (ersetzt feste Knie-Einstufung)
1. Jede Übung bekommt ein **Belastungsprofil** `belastung`: Objekt Faktor-ID → 1–3
   (1 = gering, 2 = mittel, 3 = hoch). Nur Faktoren > 0 angeben; fehlend = 0, aber nur bei `belastung_geprueft: true`. Werte gelten für die
   Standardausführung mit typischer Trainingslast. Befüllung durch Batch-Agenten anhand der Anker in `data/factors.json`.
2. **`anpassungen`**: Liste `{id, text, aendert: {faktor: neuer_wert 0–3}}` – konkrete Ausführungsänderung,
   die einzelne Faktoren senkt (z. B. „Nur bis auf eine Box beugen“ → `knie-beugung-tief: 1`). Text ≤ 120 Zeichen,
   allgemein formuliert, ohne Diagnose. Die App zeigt eine Übung als „Vorsicht + So geht's“, wenn eine Anpassung
   sie unter die Grenzwerte bringt, statt sie auszublenden.
3. Eine **Beschwerden-Datenbank** `data/conditions.json` beschreibt gängige Beschwerden
   (Knie-Arthrose, Kreuzbandriss, Sprunggelenk-Fraktur, Bandscheibe, Impingement, Bluthochdruck …):
   Synonyme/Schlagwörter für Freitext-Erkennung, Rückfragen (z. B. „Kannst du den Fuß voll beugen?“),
   und Regeln, die aus Antworten Grenzwerte je Belastungsfaktor ableiten → Übung wird „Vorsicht“
   oder „ausblenden/Alternative zeigen“, mit Hinweistext. Vorlage: `out/review/conditions_schema_R3.json`.
4. Der Nutzer hakt Beschwerden an oder schreibt frei („Trümmerbruch im Sprunggelenk“), die App erkennt
   und fragt nach. Alles ist Trainingshinweis, keine Diagnose; bei Schmerzen Physio/Ärztin.

### Belastungsfaktoren (IDs) – Register mit Definition und Ankern je Stufe: `data/factors.json`
`knie-beugung-tief`, `knie-last`, `stoss`, `knie-scherkraft` (vordere Scherkraft, offene Kette), `knie-scherkraft-hinten`,
`knie-rotation`, `knien`, `sprunggelenk-beugung`, `sprunggelenk-streckung`, `zehen-streckung`, `fuss-belastung` (Teil-/Entlastung nach
Lastanteil je Bein), `fuss-stabilitaet`, `fuss-seitkippung` (Inversion/Eversion, seitliche Kipp-/Drehlast), `hueft-beugung-tief` (> 90°), `hueft-innenrotation`, `hueft-aussenrotation`, `wirbelsaeule-axial`, `wirbelsaeule-beugung`,
`wirbelsaeule-rotation`, `wirbelsaeule-streckung`, `schulter-ueberkopf`, `schulter-endstellung` (Extension hinter
den Körper / endgradige horizontale Abduktion / Ausholposition unter Last), `schulter-horizontal-adduktion` (Querzug vor dem Körper),
`schulter-innenrotation-last` (Innenrotation bei angehobenem Arm), `handgelenk-streckung`, `ellbogen` (Last, Endstellung,
Unterarmdrehung unter Last), `griff`, `nacken`, `pressatmung` (inkl. lange Isometrie), `bauchdruck`, `intensitaet` (berechnet aus `met`, nie manuell),
`kopf-tief`, `balance-sturz`, `rueckenlage`, `bauchlage`, `arm-stuetz`, `boden-lagewechsel`, `seitlage`.
Neue Faktoren nur über `data/factors.json` (mit Ankern für Stufe 1/2/3); `merge.py` prüft dagegen.

## Beispiel-Nutzer (nur zum Testen, nicht in die Daten einbauen)
Kreuzbandrisse, Knie-Arthrose Grad 3, Sprunggelenk nach Trümmerbruch nicht voll beugbar.

## Dateien (Reihenfolge der Pipeline)
| Datei | Ersteller | Inhalt |
|---|---|---|
| `data/parts/<kategorie>.json` | Agent 1 | **Quelle** der Übungsliste |
| `data/exercises.json` | `merge.py` | zusammengeführt, geprüft, mit `level` und `orte` |
| `data/equipment.json` | Agent 1 | Equipment-Register |
| `data/factors.json` | Agent 1 | Belastungsfaktoren mit Ankern (`anker_ids`) und Referenzprofilen |
| `data/suchtests.json` | Agent 1 | Suchtests und Suchregeln (für `merge.py` und die App) |
| `tools/lint_personenbezug*.json` | Agent 1 | Sperrliste Personenbezug, nie ausgeliefert |
| `data/vokabular.json` | Agent 1 | alle erlaubten Werte (Kategorien, Muster, Bewegungen, Muskeln …) |
| `data/suchsynonyme.json` | Agent 1 | globale Suchsynonyme (Slang, EN, Plural) |
| `data/id_umleitungen.json` | Agent 1 | alte → neue Übungs-IDs |
| `data/conditions.json` | offen | Beschwerden-Datenbank |
| `data/muscles.json` | Agent 2 | Haupt-/Nebenmuskeln je Übung (verifiziert) |
| `data/descriptions/*.json` | Agent 4 (Batches) | Beschreibungen |
| `data/poses/*.json` | Agent 3/5 (Batches) | Posen-Keyframes für Figur-Animation |
| `render/` | Agent 3 | Renderer (Muskelkarte + Figur) |

## Übungs-ID
Stabiler Slug, nur `a-z0-9-`, deutsch, z. B. `kh-bankdruecken`, `liegestuetz-knie`, `kabel-rudern-sitzend`.
IDs werden nicht mehr geändert; falls doch, Eintrag in `data/id_umleitungen.json`.

## Name, Kurzname, Aliase
- `name`: „Grundübung (Gerät, Zusatz)“ – z. B. „Bankdrücken (Kurzhantel)“, „Rudern (Kurzhantel, einarmig)“,
  „Beinpresse (Füße hoch)“. Gerät-Bezeichnungen: Kurzhantel, Langhantel, SZ-Stange, Kettlebell, Kabel, Maschine,
  Multipresse, Band, Miniband, TRX, Ringe, Landmine, Trap-Bar, Gymnastikball, Medizinball, Hantelscheibe, Sliders.
  Körpergewicht nur angeben, wenn es gleichnamige Gerätevarianten gibt. Anglizismen mit Bindestrich und kleinem
  Zweitwort: Push-up, Sit-up, Step-up, Chin-up. Erklärende Zusätze (Bewegungsumfang, Hinweise) gehören in die
  Beschreibung, nicht in den Namen. Namen sind eindeutig.
- `kurzname`: ≤ 28 Zeichen für Handy-Listen (Abkürzungen KH, LH, KB, MP erlaubt).
- `name_en`: englischer Name (Hevy/Strong-Stil).
- `aliases`: mindestens 2 Suchsynonyme (DE, EN, Gym-Slang, Plural, alter Name). Nicht identisch mit `name`.
  Globale Synonyme (z. B. `po` → gesaess, `kh` → kurzhantel) stehen in `data/suchsynonyme.json`.
  Suche: wortbasiert, Umlaut-normalisiert, Plural-tolerant; Treffer in Name/Alias vor Kategorie/Muskel.

## Kategorien (`category`)
`brust`, `ruecken`, `schultern`, `bizeps`, `trizeps`, `unterarme`, `bauch`, `beine`, `gesaess`, `waden`, `ganzkoerper`, `cardio`, `mobilitaet`
Regel: Kategorie = Listenanker nach erstem Hauptmuskel (z. B. Kreuzheben → ruecken, RDL → beine, Hip Thrust → gesaess).
Muskelfilter der App laufen über `muscles.json`/`muscles_hint`, nicht über die Kategorie.

## Typ (`typ`) – für Plan-, Aufwärm- und Cool-down-Generator
`kraft`, `cardio`, `hiit`, `dehnen` (statisch), `aufwaermen` (dynamisch), `mobilitaet` (aktive Gelenkbeweglichkeit),
`faszien` (Rolle/Ball), `balance`, `reha` (therapeutische Basisübungen, nicht im normalen Plangenerator).

## Priorität, Familie, Progression, Schwierigkeit
- `prioritaet`: 1 = Basisübung (zuerst produzieren/anzeigen), 2 = Standard, 3 = Nische/Variante.
- `familie`: geräteübergreifende Bewegungsfamilie (Slug), z. B. `bankdruecken`, `curl`, `kniebeuge`, `rudern`.
- `variant_of`: nur noch Ausführungsvariante **derselben Familie mit gleichem Equipment** (Griff, Stand, Tempo) oder null.
- `progression`: `{vorher: [IDs], nachher: [IDs]}` – leichtere/schwerere Stufe (Calisthenics-Leitern, Reha → Standard);
  muss beidseitig konsistent sein.
- `schwierigkeit`: 1–10 (Technik-/Kraftanspruch). `level` wird daraus abgeleitet.

## Orte (`orte`, abgeleitet) und Umgebung (`umgebung`)
`orte` ⊆ `zuhause`, `gym`, `unterwegs` – berechnet: Eine Übung gilt an einem Ort, wenn jede ODER-Gruppe mindestens
ein Equipment enthält, dessen `ort` diesen Ort enthält (inkl. `ersetzt`). In der App sind Orte gespeicherte
Equipment-Profile des Nutzers („Zuhause“, „Gym“, „Hotel“).
`umgebung`: `{platz: klein|mittel|gross, leise: bool, draussen: bool, befestigung: bool}`
(klein ≈ Matte 2×1 m, mittel ≈ 3×2 m/Gerät, gross = Laufstrecke; leise = ohne Springen/Fallenlassen;
befestigung = braucht Anker/Tür/Fußfixierung). Hotelmodus = `unterwegs` ∧ `platz=klein` ∧ `leise` ∧ ¬`draussen`.

## Equipment (`equipment`, `equipment_optional`) – Register `data/equipment.json`
- `equipment`: UND-Liste von ODER-Gruppen. Reine Körpergewichtsübung: `[["koerpergewicht"]]`.
- `equipment_optional`: Komfort/Zusatz, kein Filterkriterium (`matte`, `kniepolster`, `gewichtsweste`).
- `equipment.json`-Felder: `id`, `name`, `kurzname`, `gruppe` (basis, haushalt, komfort, freihantel, bank, stange,
  band, aufhaengung, kleingeraet, kabel, maschine, cardio, outdoor), `ort`, `standard_vorhanden` (Haushalt:
  stuhl, tisch, tuer, wand, treppe, handtuch – einzeln abwählbar), `ersetzt` (z. B. `schraegbank` → `hantelbank`,
  `paralletten` → `liegestuetzgriffe`, `ghd` → `hyperextension-bank`), `aliases`.
- Bänder nach Typ: `band-loop` (Powerband), `band-tube` (mit Griffen), `miniband`; Ankerpunkt `tueranker`.
- Maschinen nach Bauart getrennt (z. B. `beinbeuger-liegend-maschine`, `wadenmaschine-sitzend`, `glute-drive-maschine`,
  `kickback-maschine`). Herstellerspezifische Maschinen werden nicht als eigene IDs geführt.
- Neues Equipment: Eintrag in `data/equipment.json` mit allen Feldern.

## Muskel-IDs (für Muskelkarte; Hauptmuskel = ROT, Nebenmuskel = BLAU)
Vorderseite: `brust`, `schulter-vorne`, `schulter-seite`, `bizeps`, `unterarme`, `bauch-gerade`,
`bauch-seitlich`, `hueftbeuger`, `quadrizeps`, `adduktoren`, `schienbein`, `saegemuskel`
Rückseite: `nacken-trapez`, `schulter-hinten`, `latissimus`, `oberer-ruecken` (Rhomboiden/mittlerer Trapez),
`unterer-ruecken`, `trizeps`, `gesaess`, `gesaess-seite` (Gluteus medius/Abduktoren), `beinbeuger`, `waden`
Info-Ebene: `beckenboden`, `fussmuskeln`.
Runde 5 (tief/überlagert, nur sichtbar wenn aktiv, gestrichelte Kontur; Karte in `render/musclemap.py`, vergeben nur dort, wo der Muskel gezielt arbeitet oder gedehnt wird):
Vorderseite `rotatorenmanschette-innen` (Subscapularis), `bauch-tief` (Transversus abdominis), `zwerchfell`, `halsbeuger`, `wadenbeinmuskeln` (Peroneus);
Rückseite `rotatorenmanschette-aussen` (Supra-/Infraspinatus, Teres minor), `hueftrotatoren` (Piriformis u. a.).
Kategorie-Zuordnung (`vokabular.json` → `kategorie_nach_muskel`): Rotatorenmanschette und `halsbeuger` → schultern, `bauch-tief`/`zwerchfell` → bauch, `hueftrotatoren` → gesaess, `wadenbeinmuskeln` → waden.
Vergabe und Gründe: `tools/muskel_build.py` (Overrides gegenüber `muscles_hint`, jeweils mit Grund).
Deutsche Anzeigenamen: siehe `data/muscle_names.json` (Agent 3).

## Tracking (`tracking`) – wie Hevy/Strong
`gewicht_wdh` (kg × Wdh), `wdh` (nur Wdh), `koerpergewicht_plus` (Wdh + optionales Zusatzgewicht, z. B. Weste),
`assistiert` (Wdh + Unterstützungs-kg), `zeit` (Sekunden halten), `zeit_gewicht` (Sekunden × kg),
`distanz_zeit` (km + Zeit, Cardio), `distanz_gewicht` (Meter × kg: Farmer's Walk, Schlitten),
`zeit_cardio` (Dauer + optional kcal/Puls).
- `unilateral`: true = pro Seite tracken.
- `widerstand_stufe`: true = optional Bandstufe/Farbe mitloggen (alle Band-Übungen).
- `gewicht_eingabe`: `gesamt` | `pro-hand` (Gewicht je Hantel, bei zwei Hanteln) | `pro-seite` (iso-laterale
  Scheibenmaschinen) | `stange+scheiben` (Plate-Calculator) | null (ohne Gewicht).
- `stangengewicht_kg`: Stangengewicht bei `stange+scheiben` (LH 20, SZ 10, Trap-Bar 25; Multipresse null =
  Nutzereinstellung). `gewicht_schritt_kg`: übliche Steigerung (LH 2,5; KH 2; KB 4; Steckgewicht 5; Kabel 2,5).
- `koerpergewicht_anteil`: bewegter Anteil des Körpergewichts für Volumen/e1RM (z. B. Liegestütz 0,64, Klimmzug 1,0).
- `met`: MET-Richtwert für Kalorien und `intensitaet`. `sek_pro_wdh`: Tempo-Richtwert für Zeitplanung.

## Bewegung, Muster, Mechanik, Griff
- `muster`: `druecken-horizontal`, `druecken-vertikal`, `ziehen-horizontal`, `ziehen-vertikal`, `kniebeuge`,
  `hueftbeuge`, `ausfallschritt`, `rumpf-stabil`, `rumpf-beuge`, `rumpf-rotation`, `tragen`, `sprung`, `balance`,
  `cardio`, `mobilitaet`, `isolation`. Dips (Barren, Bank, Maschine) = `druecken-vertikal` (Drücken nach unten).
- `bewegung`: Liste der Gelenkaktionen, Hauptaktion zuerst (z. B. `ellbogen-beugung`, `schulter-abduktion`,
  `hueft-streckung`, `rumpf-anti-rotation`); Vokabular in `data/vokabular.json`. Basis für Ersatz und Antagonisten.
- `mechanik`: `verbund` | `isolation`.
- `griff`: `ober` | `unter` | `neutral` | `wechsel` | null; `griffbreite`: `eng` | `mittel` | `breit` | null;
  `aufsatz` (Kabel): `stange` | `breite-stange` | `seil` | `v-griff` | `einzelgriff` | `fussschlaufe` | null.
- `wger_id`: Zahl oder null (nur Zuordnung, keine Bilder übernehmen).

## Prüfungen (`data/merge.py`)
Eindeutige IDs/Namen, erlaubte Werte, Pflichtfelder, ≥ 2 Aliase, Kurzname ≤ 28, Equipment/Faktoren/Muskeln/
Bewegungen bekannt, `variant_of` gleiche Familie, Progression beidseitig, Gewichtsfelder konsistent zum Tracking,
Personenbezug-Sperre (Muster aus `tools/`, Namens-Scan über `data/`), `belastung_geprueft`, Anpassungen senken Profilfaktoren (bei geprüftem Profil),
Kategorie-Regel, Knie-Anteil der Anpassungen mit Statuswirkung (ohne reine Polster-Anpassungen; Warnung > 40 %), wger-IDs im Abzug. Ausgabe: Statistik, Abdeckungsmatrix (Equipment-Profil × Muskelgruppe
und × Bewegungsmuster, Lückenliste) und Suchtest aus `data/suchtests.json` (42 Fälle, u. a. sqaut, po übungen, rdls, squats, curls, lat, bauch).

## Stil der Grafiken
Flach, einheitlich, auf weißem und dunklem Hintergrund lesbar. Figur: neutrales Grau, geschlechtsneutral.
Hauptmuskel `#E53935` (rot), Nebenmuskel `#1E88E5` (blau), inaktive Muskeln hellgrau `#D9DCE1`, Kontur `#9AA1AB`.
Gedehnte Muskeln (`muscles.json` art `dehnung`): Dehnfarbe `#43A047` (grün) mit weißer Schraffur (45°), damit die Dehnung auch ohne Farbwahrnehmung erkennbar ist.
Tiefe Muskeln (z. B. `bauch-tief`, `zwerchfell`, `hueftrotatoren`) werden nur gezeichnet, wenn sie aktiv sind, mit gestrichelter Kontur und „(tief)“ in der Legende.
Equipment dunkelgrau `#4B5563`. Animation: 2–4 Keyframes, Loop, ca. 2–3 s pro Wiederholung.
