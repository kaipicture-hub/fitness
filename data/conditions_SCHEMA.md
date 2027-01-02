# conditions.json – Schema v1.3 (Entwurf)

Beschwerden-Datenbank der App. Nur Trainingshinweise, keine Diagnose. Referenz-Engine: `tools/conditions_engine.py`
(Erkennung + Bewertung), Bau und Prüfung: `tools/conditions_build.py` (Quellen in `tools/conditions_src/`), JSON-Schema:
`data/conditions.schema.json`. Basis ist das Schema v1.1 aus `out/review/conditions_schema_R3.json`; unten stehen nur
die Erweiterungen und die genaue Engine-Logik.

## Aufbau

Top-Level: `schema_version` ("1.2"), `beschreibung`, `texte`, `regionen`, `lexikon`, `conditions`.

- `texte`: `warnzeichen_einleitung`, `warnzeichen_allgemein`, `physio_hinweis`, `unklar_hinweis`, `ausblenden_hinweis`
  (gemeinsame Bausteine; je Beschwerde nur Ergänzungen).
- `regionen[]`: `id`, `name`, `begriffe` (für "Wo?"-Rückfrage), `koerperkarte`, `generisch_condition` (Auffang-Beschwerde).
- `lexikon`: `arten` (Beschwerdetyp -> Wörter, z. B. bruch, op, riss), `negationen` (vor dem Treffer, Fenster
  `negation_fenster`), `negationen_nach` (nach dem Treffer, z. B. "nein", "ausgeschlossen", "negativ"), `seiten`,
  `trenner`, `fuzzy` (Schwellen, `ausnahmen`, `kompositum_ausnahmen`).
- Beschwerde: `id`, `name`, `name_kurz`, `kategorie`, `region[]`, `seitenbezogen`, `erkennung`, `rueckfragen`,
  `basis_grenzen`, `regeln`, `hinweistexte`, `empfohlen`, `warnzeichen` (mindestens 3), `info`, `testfaelle` (mindestens 5),
  optional `sperre`.

## Erweiterungen gegenüber v1.1

1. `hinweis_ab` (neben `vorsicht_ab`, `ausblenden_ab`): Faktor-Wert ab dem nur ein Hinweistext erscheint, Status bleibt "ok".
   Beispiel A3: `fuss-belastung` `{hinweis_ab:1, vorsicht_ab:2}` – Sitzen mit abgestelltem Fuß ist kein "Vorsicht".
2. `hinweistexte.<faktor>.hinweis`: Text für `hinweis_ab`.
3. `sperre[]` (Pauschalsperre): `{typ, muskel, status, text}`; trifft alle Übungen des Typs (z. B. `kraft`) und der Muskelgruppe
   (`muscles_hint`), unabhängig von Faktoren. Gilt auch für `empfohlen`. Genutzt bei Rotatorenmanschette nach OP
   (Schultermuskeln < 6 Wochen ausblenden, 6 Wochen bis 3 Monate Vorsicht) und Karpaltunnel (Unterarm-Kraft: Vorsicht), weil es keinen Zug-/Rudern-Faktor gibt.
4. `erkennung`: `phrasen`, `kombinationen` (`{region, art}`, z. B. Fuß + Bruch), `umgangssprache`, `nicht_verwechseln_mit`.
5. `rueckfragen[].antwort_aus_text[]`: `{muster (Regex auf normalisiertem Text), option}` – Vorbelegung aus dem Freitext
   ("vor 8 Wochen" -> `6w-3m`). Vorbelegte Antworten sind nur Vorschläge, die Nutzerin bestätigt.
6. `rueckfragen[].hilfe`, `zeige_wenn` (Frage nur bei bestimmter Vorantwort), Option mit `unklar: true` ("Weiß ich nicht").
7. `empfohlen[]`: `{uebung, text, max_status, nicht_wenn}`. `nicht_wenn` ist UND-verknüpft: die Begrenzung entfällt nur, wenn ALLE genannten Bedingungen zutreffen (nicht schon bei einer). Eine Empfehlung deckelt auch ausblendende Regeln; jede Empfehlung deshalb gegen alle Stopp-Zustände ihrer Beschwerde prüfen.
8. `lexikon.negationen_nach`, `fuzzy.ausnahmen` (Wörter, die nie unscharf getroffen werden, z. B. "kruecken"),
   `fuzzy.kompositum_ausnahmen` ("druecken" in "Bankdrücken" ist kein "Rücken").
9. Validierung im Build: Faktor- und Übungs-IDs existieren, Optionen/Regex gültig, Warnzeichen >= 3, `info` enthält
   "keine Diagnose" und Physio-/Arzthinweis, Testfälle >= 5, alle 702 Übungen `belastung_geprueft`.

## Engine-Regeln (Bewertung)

1. Grenzen je Faktor = `basis_grenzen`.
2. `regeln` in Dateireihenfolge, deren `wenn` erfüllt ist (alle Fragen, je Frage eine der Optionen):
   - `modus: "ersetzen"`: überschreibt den Faktor-Eintrag (auch Lockerung). Reihenfolge entscheidet (spätere gewinnen).
   - `modus: "verschaerfen"`: je Wert das Minimum von bisheriger und neuer Grenze (`null` = nie).
3. Ergebnis je Übung = schlechtester Faktor: `wert >= ausblenden_ab` -> ausblenden; `>= vorsicht_ab` -> Vorsicht;
   `>= hinweis_ab` -> ok mit Hinweis. Mehrere Beschwerden: schlechtester Status.
4. Anpassung (`anpassungen` der Übung): senkt sie den Status, bleibt "Vorsicht + So geht's" (nie "ok").
5. `empfohlen` begrenzt den Status nach oben (`max_status`), nur der letzte Eintrag je Übung zählt; trifft `nicht_wenn` zu (alle Bedingungen, UND), entfällt die Begrenzung; die Begrenzung gilt auch über ausblendende Regeln hinweg.
   `sperre` wird danach angewendet und gewinnt.
6. Unbeantwortete sichtbare Frage -> `standard` (konservativ). Versteckte Frage (`zeige_wenn` nicht erfüllt) -> keine Antwort,
   Regeln darauf greifen nicht.

## Erkennung (Freitext)

Normalisierung (ä->ae, ß->ss, Satzzeichen), Abschnitte an Trennern. Treffer: Phrasen, Kombination Region + Art,
Umgangssprache, unscharf per Damerau-Levenshtein (Schwelle nach Wortlänge, Ausnahmen s. o.). Verneinung vor ("kein", "nicht", Fenster 2)
und nach dem Treffer ("Knie ist gesund", "Blutdruck normal"), auch innerhalb des Treffer-Spans; exakte Phrasen mit "nicht" im Text
("darf das Bein nicht voll belasten") sind ausgenommen. Seite (links/rechts/beidseits) wird erkannt. Art ohne Region -> Rückfrage "Wo?";
Region ohne Art -> generische Beschwerde der Region. Mehrdeutige Treffer liefern `meinst_du`.

Lange Sätze (WP16-F2, 27.12.2026; Schema bleibt 1.3, neue Lexikon-Felder optional):
- `lexikon.redewendungen`: feste Wendungen ohne Beschwerde ("Fuß fassen", "Herz und Seele") werden vor der Abschnittsbildung
  aus dem normalisierten Text entfernt (ganze Wortfolge, Wortgrenzen).
- `lexikon.fuzzy.alltagswoerter`: Wörter im Text, die nie unscharf getroffen werden (exakt weiter): "bekommen" ≠ "benommen",
  "steht" ≠ "Stent", "über" ≠ "Weber", "Liste" ≠ "Leiste". Mehrwort-Begriffe unscharf nur, wenn jedes Wort einzeln passt:
  kurze Wörter (< 5 Zeichen, z. B. op, tep, l5, mein), `fuzzy.ausnahmen` und Alltagswörter müssen exakt stimmen
  ("Rücken an" ≠ "Rücken OP", "der Hüfte" ≠ "TEP Hüfte").
- Satz-Regel: Region und Beschwerdewort im selben Abschnitt, aber weiter auseinander als der Nahbereich (4 Wörter) und noch
  nicht von einem Treffer belegt -> Kombination (falls vorhanden) sonst Auffang-Beschwerde der Region, Score 4, Sicherheit
  `niedrig` (App: "Meinst du …?" mit "Nur grob erkannt"). Beschwerdewort = Art (auch Schmerz) oder `lexikon.beschwerde_hinweise`
  ("geschwollen", "steif", "Sturz", "verspannt" …, nur exakt). Nur sichere Fundstellen: exakt oder Tippfehler in Regionsbegriffen
  ab 8 und Art-Begriffen ab 9 Zeichen. Region schon durch einen Treffer derselben Region abgedeckt -> keine Satz-Regel.
- Nachbarabschnitt: Abschnitt nur mit Region (ohne Treffer, ohne Beschwerdewort), der nächste nur mit Beschwerdewort (ohne Region,
  ohne Treffer, ohne Verneinung) -> wie Satz-Regel ("… mein linkes Knie, es sticht dann innen"); Seite aus dem Regions-Abschnitt.
- Verneinung für `niedrig`-Treffer am Abschnittsende: auch das erste Nicht-Füllwort der folgenden Abschnitte
  ("Knie war mal verletzt, ist aber wieder komplett gesund").

Opus-Prüfung 02.01.2027 (lange Sätze, Sicherheit; Schema bleibt 1.3, neue Lexikon-Felder optional):
- Verneinung zusätzlich nachgestellt mit Hilfsverb ("Bluthochdruck habe ich keinen", "Rückenschmerzen hab ich nicht mehr":
  höchstens 3 Füllwörter inkl. habe/hab/hatte/hat, dann kein*/nie bzw. "nicht"/"nicht mehr" am Abschnittsende) und
  "weder X noch Y" (beide verneint).
- `lexikon.bezug`: `fremd` (Regex vor dem Treffer im Abschnitt: "Meine Mutter hat …", "bei meinem Vater wurde …", Familie),
  `frueher` (davor: "früher", "als Kind", ohne späteres "jetzt/heute/wieder/seit"), `ausgeheilt` (danach, inkl. folgender
  Abschnitte, höchstens 8 Wörter, nicht verneint: "… ist seit Jahren weg", "keine Beschwerden mehr"). Treffer bleibt, bekommt
  `bezug` (`fremd`|`frueher`) und Sicherheit `niedrig`; App fragt "Betrifft das dich selbst?" bzw. "Hast du das noch?".
  Ein eigener Treffer derselben Beschwerde gewinnt immer gegen einen mit Bezug; Reihenfolge: eigene vor Bezug, dann Score.
- Vorbelegung (`antwort_aus_text`) wird am Ende berechnet: eigener Abschnitt, sonst der übrige Text ohne Abschnitte mit
  sicheren Treffern (nicht `niedrig`) einer anderen Körperregion ("Bandscheibenvorfall vor 3 Wochen, Kreuzband-OP vor 10 Jahren":
  die 10 Jahre gehören zum Kreuzband). Verneinte Fundstellen (`negationen` im Fenster davor) zählen nicht ("kein Stent",
  "nicht operiert", "keine Betablocker").
- `lexikon.warnzeichen[]`: `{id, text, notruf, muster[]}`; Regex auf dem ganzen normalisierten Text (Abschnitte mit " | "
  verbunden: `[^|]` bleibt im Abschnitt, `.` darf Abschnitte überspannen). Verneinte Fundstellen und Fremdbezug im selben
  Abschnitt zählen nicht. Ausgabe `warnzeichen: [{id, text, notruf}]` unabhängig von Treffern (auch wenn nichts erkannt wurde);
  die App zeigt sie vor den Treffern bzw. auf "Nichts erkannt" (notruf: "Stopp", sonst "Vorsicht").

## Umsetzung der Opus-Auflagen

- A1 Hinteres Kreuzband: Regel `hinteres-unklar` gilt für "hinteres" und "Weiß ich nicht" (Beinbeuger/`knie-scherkraft-hinten`).
- A2 Sprunggelenk "etwas wackelig": `balance-sturz` erst ab Stufe 2 (Regel `instabil-etwas`).
- A3 Teilbelastung: `fuss-belastung` 1 nur Hinweis, Vorsicht ab 2 (Bruch, Teilbelastung, Knie-/Hüft-TEP, Meniskus).
- A4 Impingement: `schulter-horizontal-adduktion` ab 2, `schulter-innenrotation-last` ab 1 Vorsicht; Bandscheibe: Beugung/Rotation unter Last, Axiallast, Streckung nach Akutlage.

## Opus-Fachprüfung (04.12.2026)

Freigegeben nach Korrekturen, Details: `out/review/conditions_opus_review.md`, Änderungen: `out/review/conditions_opus_aenderungen.md`.
Neu in den Daten (Schema unverändert 1.3): Stützfaktoren im Seitenmodell (`traegt`), Rolle `steht` auch für Arme, neue Rückfragen
(KHK `brustbein`, Herz/Kreislauf `geraet`, Hüfte allgemein `zeit`/`belastung` bei Bruch, AC-Gelenk Option `bruch`), Sperren als Ersatz
für fehlende Faktoren (Hüft-TEP: Hüftstreckung über Hüftbeuger-Dehnungen, Abduktoren nach seitlichem Zugang; KHK: Oberkörper-Kraft nach Sternotomie;
AC-Gelenk: Schultergürtel nach Schlüsselbeinbruch).

## Seitenmodell (v1.3)

Nutzerentscheidung: Beschwerden werden seitengenau geführt. Zustand je aktiver Beschwerde: `{id, antworten, seite}`, `seite` = `links` | `rechts` | `beide` | `unklar`.

- **Daten:** Top-Level `seitenmodell` (Werte, Rückfrage „Welche Seite ist betroffen?“ mit Optionen, Texte), `regionen[].glied` (`bein`: knie, huefte, sprunggelenk, fuss, bein; `arm`: schulter, ellbogen, handgelenk, hand), `conditions[].glied` (aus `region` abgeleitet, nur bei `seitenbezogen: true`; Rücken, Herz, Atmung, Schwangerschaft … haben kein Glied und keine Seitenwertung). Einstufung der Übungen: `data/seitenmodell.json` (erzeugt von `tools/seitenmodell_build.py`, geprüft von `merge.py`; jede Übung mit `unilateral: true` steht in `uebungen` oder `ohne_aufteilung`).
- **Erkennung:** Seite je Treffer (nächstes Seitenwort, höchstens 3 Wörter Abstand; sonst einzige Seite des Abschnitts; „rechts und links“ = `beide`; „…seitig“ wird erkannt). Ergebnis je Treffer: `seite` (`links`/`rechts`/`beide`/`unklar`, bei Beschwerden ohne Seitenbezug `None` oder die genannte Seite) und `rueckfrage_seite` (true, wenn die Beschwerde seitenbezogen ist und keine Seite genannt wurde). Die App stellt dann die Frage aus `seitenmodell.frage`; „Weiß ich nicht“ = `unklar`.
- **Bewertung:** `seite` = `beide`, `unklar` oder fehlend: wie bisher beide Seiten (konservativ). Bei `links`/`rechts`:
  1. Übung ohne `unilateral` (beidseitig, auch Wechsel-Ausfallschritte): normal bewertet, die betroffene Seite trägt mit.
  2. Einseitige Übung mit anderer Gliedmaße als die Beschwerde (z. B. einarmig Rudern bei Kniebeschwerde) oder in `ohne_aufteilung`: normal bewertet.
  3. Einseitige Übung derselben Gliedmaße: Status je Ausführungsseite. Arbeitet die betroffene Seite: volle Wertung. Arbeitet die gesunde Seite, entscheidet `gegenseite`: `frei` (andere Seite ruht: Beschwerde wirkt nicht, auch keine `sperre`, kein Hinweis), `traegt` (Status höchstens „Vorsicht“ – **außer** bei den Stützfaktoren der Gliedmaße aus `seitenmodell.json` → `stuetzfaktoren` (Bein: `fuss-belastung`, `knien`, `seitlage`; Arm: `arm-stuetz`, `handgelenk-streckung`, `seitlage`): diese werden voll bewertet, weil die betroffene Seite die Last selbst trägt, z. B. hinterer Fuß im Split Squat bei Entlastung, Stützhand beim einarmigen Rudern nach Schulter-OP), `steht` (Standbein/Stütze bzw. Gegenarm unter voller Last: volle Wertung, kein Seitenvorteil). Einbeinstand und Sprünge auf einem Bein: arbeitende Seite = Standseite, also zählt die betroffene Seite nur dann, wenn sie dran ist.
     Formel `traegt`: `status_gesund = max(min(status_alle_faktoren, Vorsicht), status_nur_stuetzfaktoren)` (Opus-Prüfung 04.12.2026).
  4. Mehrere Beschwerden: je Ausführungsseite der schlechteste Status über alle Beschwerden.
  5. Ergebnis: `seiten: {links: {...}, rechts: {...}}` (jeweils `status`, `status_ohne_anpassung`, `anpassung`, `hinweis`, `gruende`), `status` = bester Seitenstatus (Übung bleibt sichtbar, die App zeigt den Status je Seite, z. B. „rechts: ausgeblendet, links: ok“), `status_schlechteste` = Wertung ohne Seitenmodell. `seiten` fehlt, wenn beide Seiten gleich bewertet werden müssen.
- Tests: `tools/conditions_erkennung_test.py` (Seiten-Erkennung, Rückfrage, 11 Seitenbewertungen), `tools/conditions_sim.py` (Abschnitt „Seitenweise Bewertung“, 32 Seiten-Wächter). Bericht: `out/review/conditions_seiten.md`.
