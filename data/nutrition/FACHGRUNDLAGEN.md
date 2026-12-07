# Ernährungsmodul – Fachliche Grundlagen und Recherche (Entwurf)

Stand 07.12.2026, Opus-Review eingearbeitet (Änderungen: `out/nutrition/opus_aenderungen.md`). Trainings-/Ernährungshinweise, **keine Diagnose, keine Therapie**. Kennzeichnung: [live] = Quelle in dieser Sitzung abgerufen; [Fundstelle] = Publikation per Websuche identifiziert (PMID), Zahlen aus Fachwissen, Volltext nicht geöffnet; [Wissen] = aus Fachwissen, vor Release gegenprüfen.

## 1. Datenquellen
| Quelle | Inhalt / Lizenz | Bewertung |
|---|---|---|
| **Open Food Facts (OFF)** | Datenbank ODbL 1.0, Inhalte DbCL 1.0, Bilder CC BY-SA 3.0 [live: openfoodfacts.github.io/documentation/docs/Product-Opener/api/]. Produkt-Lookup `GET /api/v2/product/{ean}` (Alternative v3.x); Rate-Limit **15 Produkt-Abfragen/min und 10 Such-Abfragen/min je IP**, Missbrauch → IP-Sperre, Suche nicht für Search-as-you-type [live]. User-Agent `AppName/Version (Kontakt)` verlangt [live]. Für mehr als einige hundert Produkte: CSV/JSONL-Dump von world.openfoodfacts.org/data, nicht die API [live; Seite selbst wurde nicht geöffnet – Größen/Delta-Details [Wissen]: JSONL/Parquet-Volldump mehrere GB gepackt, tägliche Delta-Dateien existieren, Volldump täglich neu]. Volltextsuche v2 nicht verfügbar, außer `/cgi/search.pl` (Legacy) und Search-a-licious (search.openfoodfacts.org) [live]. | Beste Quelle für **Barcode** und Marken-Produkte; deutsche Abdeckung gut für gängige Supermarktartikel, Qualität schwankt (Nutzerbeiträge) → Plausibilitätsprüfung, `unvollstaendig`-Flag, eigene Korrektur-Kopie. |
| **BLS 4.0** (Max Rubner-Institut) | 7 140 Lebensmittel/Gerichte, bis zu 138 Nährstoffe, seit 2025 kostenfrei nutzbar, „use without restriction“ laut Meldung [live: heise.de/-11123877]; ZHAW-Meldung titelt „Bundeslebensmittelschlüssel ist jetzt lizenzfrei“ [Fundstelle, nur Titel]. Konkrete Lizenz (CC-Typ, Namensnennung, Weitergabe) **weiterhin nicht geprüft** (Opus-Review: MRI-Seite per Proxy gesperrt, Abruf-Limit) → Lizenzdatei beim MRI-Download lesen, bevor BLS-Daten in die App kommen. | Beste Quelle für **unverpackte/generische deutsche Lebensmittel** („Haferflocken“, „Gurke“, Gerichte), Referenzwerte für Rezepte. Kein Barcode. |
| **USDA FoodData Central** | Public Domain / CC0 [Wissen], API-Key kostenlos, Daten englischsprachig, US-Produkte. | Nur Ergänzung für Lücken; nicht empfohlen als Primärquelle (Sprache, US-Handelsware). |
| Eigene Eingabe | – | Pflicht-Fallback (Etikett abtippen). |

**Empfehlung:** OFF (Barcode + Marken) + BLS (generische Lebensmittel, wenn Lizenz passt) + eigene Lebensmittel. USDA nicht einbauen.

## 2. Standard-Funktionen führender Apps (Bewertungsgrundlage für Funktionsumfang) [Wissen]
- **Yazio / Lifesum / MyFitnessPal:** Tagesprotokoll nach Mahlzeiten, Kalorienring, Makro-Balken, Barcode-Scan, Suche, Favoriten/Zuletzt, eigene Lebensmittel & Rezepte, Wasser, Gewicht, Wochenstatistik; MFP/Lifesum Premium: Makro-Ziele je Tag, Fasten teils integriert (Yazio: Intervallfasten-Timer).
- **Cronometer:** sehr genaue Daten (Mikronährstoffe, Quellenangabe je Lebensmittel), Ziele je Wochentag, Rezept-Importer, Fasten-Timer.
- **Zero / Fastic:** Fasten-Timer (16:8 usw.), Fastenphasen, Streaks, Erinnerungen; Fastenphasen-Anzeigen („Fettverbrennung beginnt“) sind wissenschaftlich schwach belegt → **nicht übernehmen**.
- **Übernehmen:** Tagesring, Mahlzeiten-Slots, Barcode, Favoriten/Zuletzt, Eigene, Rezepte, Wochen-Ø, Kalender mit Fasttagen, Tagesziel je Tagestyp. **Bewusst weglassen:** Streak-Druck, „Verbrannte Kalorien“-Gamification, Fastenphasen-Behauptungen, Bild-Stress („Du liegst 300 kcal drüber“ in Rot).

## 3. Barcode-Scan
- **Browser/HA-Add-on:** Barcode Detection API ist laut MDN **experimentell, nicht Baseline**, nur sicherer Kontext (HTTPS), EAN-13 unterstützt [live: developer.mozilla.org/docs/Web/API/Barcode_Detection_API]. Chrome Android hat sie meist; Firefox/Safari nicht [Wissen, vor Release bei caniuse prüfen]. → Feature-Detect mit `BarcodeDetector.getSupportedFormats()`; Fallback: **ZXing** (zxing-js/library bzw. zxing-wasm; Apache-2.0 [Wissen]) und immer manuelles Eingeben der EAN. Kamera nur über HTTPS (HA-Add-on über Ingress/Nabu-Casa/Reverse-Proxy).
- **Android:** Google ML Kit Barcode Scanning: gebündelt `com.google.mlkit:barcode-scanning:17.3.0` (+ ca. 2,4 MB, sofort offline nutzbar) oder ungebündelt über Google Play Services (+ ca. 200 KB, Modell wird nachgeladen); minSdk 23; unterstützt EAN-13, EAN-8, UPC-A/E, Code 128 u. a. [live: developers.google.com/ml-kit/vision/barcode-scanning/android]. Empfehlung **gebündelt** (offline zuverlässig).

## 4. Energiebedarf
- **Mifflin-St Jeor** (Ruheumsatz ≈ Grundumsatz, kcal/Tag): `10·kg + 6,25·cm − 5·Alter + 5` (Männer), `… − 161` (Frauen), `… − 78` (k. A., Mittelwert) [Fundstelle: Mifflin et al., Am J Clin Nutr 1990;51:241–247, PMID 2305711; Formel geprüft, korrekt]. Gilt als genaueste einfache Formel für Erwachsene (Frankenfield 2005: bei Nicht-Adipösen meist innerhalb ± 10 %, bei Adipositas seltener) [Wissen].
- **PAL (Gesamtumsatz = GU · PAL)** – Opus-Korrektur der Stufen nach DGE: 1,2 (ausschließlich sitzend/liegend, z. B. gebrechlich), 1,4–1,5 (ausschließlich sitzend, wenig Freizeitbewegung), 1,6–1,7 (überwiegend sitzend, zeitweise gehend/stehend), 1,8–1,9 (überwiegend gehend/stehend), 2,0–2,4 (körperlich anstrengende Arbeit); Sport 4–5×/Woche je 30–60 min: +0,3 [Wissen: DGE-Referenzwerte Energie]. App: 5 Stufen (1,2 / 1,4 / 1,6 / 1,8 / 2,0) mit diesen Texten; nie Trainingskalorien zusätzlich addieren, wenn Sport schon im PAL steckt (Doppelzählung).
- **Eingabegrenzen (Plausibilität):** Alter 18–100 (unter 18: keine Defizit- und Fastenziele), Größe 120–230 cm, Gewicht 30–300 kg, PAL 1,2–2,4. Hinweis bei BMI ≥ 40 oder Alter > 80: „Formel hier ungenauer.“
- Ergebnis immer als **Schätzung (± 10 %)** anzeigen. Warnschwellen Esstag: unter 1,0 × GU oder unter 1 200 kcal (Frauen) / 1 500 kcal (Männer und „k. A.“) → neutraler Hinweis „Sprich mit Ärztin/Arzt oder Ernährungsberatung“.
- Ziele: Halten (±0), Abnehmen (−10 bis −25 %, Standard −15 %), Aufbauen (+5 bis +15 %). **„Abnehmen“ nicht anbieten** bei BMI < 18,5, Schwangerschaft/Stillzeit, Essstörung (Gate) oder Alter < 18; bei BMI 18,5–20 nur mit Hinweis.
- **Mit ADF/5:2 kombiniert (Opus-Ergänzung):** Das Defizit entsteht an den Fasttagen. ADF-Esstag Standard = Halten (100 %), wählbar bis 125 % (Trepanowski-Protokoll); „Abnehmen“ an ADF-Esstagen max. −10 %. Wochen-Ø wird angezeigt; liegt er unter dem GU → neutraler Hinweis (Beispiel 70 kg/170 cm/40 J/w, PAL 1,4: ADF 500/1 962 → Ø 1 231 kcal < GU 1 402).

## 5. Fasten-Logik
| Plan | Regel | Kalorienlogik |
|---|---|---|
| **ADF** (alternierend) | jeden 2. Tag Fasttag | Fasttag ca. **25 % des Bedarfs**, Esstag **125 %** (Trepanowski et al. 2017: Ø 75 % des Bedarfs) oder fix 500 kcal; Esstag-Standard in der App: Halten (s. Abschnitt 4). App zeigt Ø der Woche. [Fundstelle: PMID 28459931; Protokoll aus Fachwissen] |
| **5:2** | 2 nicht aufeinanderfolgende Fasttage/Woche | Fasttag ca. 500 kcal (Frauen) / 600 kcal (Männer) als gängige Praxis, bzw. 25 %; [Wissen] |
| **16:8 / TRE** | tägliches Essfenster (z. B. 12–20 Uhr) | keine kcal-Änderung je Tag; Ziel gilt für das Fenster; Lowe et al., JAMA Intern Med 2020 (TREAT, 116 Erwachsene, 16:8 über 12 Wochen): kein signifikanter Gewichtsunterschied zur Kontrollgruppe, signifikanter Rückgang der appendikulären Magermasse in der TRE-Gruppe → Protein und Krafttraining ernst nehmen [Fundstelle: PMID 32986097, PMC7522780; Zahlen Fachwissen] |
| **Kein Fasten** | – | Standardziel |
- Evidenz-Ton in der App: „Fasten ist eine von mehreren Methoden, Kalorien zu steuern. Es ist nicht überlegen, wenn du dich nicht daran halten kannst.“ (Trepanowski 2017, 100 Erwachsene mit Adipositas, 12 Monate: ADF vs. tägliche Kalorienreduktion ähnliche Gewichtsabnahme, Abbruch 38 % bei ADF vs. 29 % bei Kalorienreduktion [Fundstelle: PMID 28459931; Zahlen Fachwissen]).
- Fasttag-Ziel konfigurierbar: `fix` (Standard 500 kcal, Regler 400–800) oder `prozent` (Standard 25 %, Spanne 15–35 %). **Mindestwert 400 kcal ist hart:** Prozent-Ergebnisse darunter werden auf 400 angehoben (mit Hinweis) – Opus-Korrektur, das Mockup übernahm vorher Werte < 400. Fasttag-Ziel muss < Esstag-Ziel sein. Keine Null-Kalorien-Tage, keine Fasten > 1 Tag am Stück: Ausnahmen, die zwei Fasttage hintereinander erzeugen, werden abgelehnt (ADF/5:2).
- Fasttag-Protein-**Ziel** (kein Deckel) = min(Esstag-Protein, 40 % der Fasttag-kcal / 4); bei 500 kcal = 50 g. Mehr ist erlaubt (Rezepte bis 64 %). Es wird **nicht** auf Esstage „nachgeholt“ (sonst > 2,2 g/kg); ein niedrigerer Wochen-Ø an Protein ist bei ADF erwartbar.
- Fasttage immer mit Hinweis (für alle, da Gate-Antworten nicht gespeichert werden): „Bei Schwindel, Zittern, Schwitzen, Herzklopfen oder Unwohlsein: Fasttag beenden und etwas essen – wer Diabetes-Medikamente nimmt, zuerst schnell wirksamen Zucker.“
- **Training an Fasttagen:** App zeigt Hinweis; Verknüpfung mit Trainingsplan = nur Hinweis (intensive Einheit an Esstag legen), keine automatische Planänderung.

## 6. Protein und Makros
- **Proteinziel Muskelerhalt/-aufbau mit Krafttraining: 1,4–2,0 g/kg/Tag** (ISSN Position Stand, Jäger et al., JISSN 2017;14:20) [Fundstelle: PMID 28642676, PMC5477153; Zahl aus Fachwissen, deckt sich mit dem bekannten Abstract]. Meta-Analyse **Morton et al. 2018** (Br J Sports Med 52:376–384): Plateau bei **1,62 g/kg/Tag**, 95-%-KI 1,03–2,20 [Fundstelle: PMID 28698222, PMC5867436; Zahlen Fachwissen]. Im Kaloriendefizit bei schlanken Trainierenden teils höher (2,3–3,1 g/kg fettfreie Masse, Helms et al. 2014) [Wissen] – für Alltags-App auf **max. 2,2 g/kg** begrenzen.
- **Standard der App:** 1,6 g/kg; Regler 1,2–2,2. **Bezugsgewicht (Opus-Präzisierung):** BMI < 30 = Istgewicht. BMI ≥ 30 = Zielgewicht, wenn gesetzt und plausibel (BMI des Ziels ≥ 18,5 und ≤ Istgewicht), sonst Gewicht bei BMI 25 (= 25 × Größe in m²). Grundlage ist der **berechnete BMI**, nicht die Beschwerde `uebergewicht` (die wird auch durch „abnehmen“ ausgelöst). Die frühere Formel „Ideal + 25 % der Differenz“ entfällt (Idealgewicht war nicht definiert).
- **Zielgewicht:** nur Werte mit BMI ≥ 18,5 annehmen; neutrale Meldung „Wir unterstützen Zielgewichte im Normalbereich.“
- **DGE-Referenz für Bevölkerung (ohne Training):** 0,8 g/kg (ab 65 Jahre 1,0 g/kg, DGE 2017) [Fundstelle: DGE-Pressemeldung 08/2017 „Referenzwert Protein“; Zahlen Fachwissen]. 0,8 ist **kein** Reglerwert im Trainingsmodus, nur im Modus „ärztlich vorgegeben“.
- **Nierenerkrankung (Opus-Korrektur):** Der frühere Vorschlag „bei `gate = aerztlich` Protein max. 1,2“ entfällt – `aerztlich` umfasst Herz, Gicht, OP usw. und speichert keinen Grund. Stattdessen: Wer im Gate „Nierenerkrankung“ bejaht, bekommt den Protein-Modus `bezug: "aerztlich"` (Einstellung, keine Diagnose): kein g/kg-Vorschlag, Wert wird aus ärztlicher Vorgabe eingetragen, Hinweis über 1,3 g/kg [Wissen: KDIGO-CKD-Leitlinie empfiehlt, > 1,3 g/kg zu meiden].
- **Plausibilität Esstag:** Protein-Anteil > 35 % der kcal → Hinweis; Fett < 20 % → Hinweis; Kohlenhydrate = Rest, nie negativ (sonst Fett auf 20 % senken, dann Hinweis).
- **Verteilung:** Protein auf 3–4 Mahlzeiten (ca. 0,3–0,4 g/kg je Mahlzeit) – nur Hinweis, kein Zwang [Wissen].
- **Makro-Standard Esstag:** Protein nach g/kg, Fett 25–35 % kcal, Rest Kohlenhydrate; Ballaststoffe ≥ 30 g (DGE) [Wissen]. Fett Untergrenze 20 % kcal (Warnung).
- **Fasttag:** Protein hoch gewichtet (40 % der kcal), Fett ca. 30 %, Kohlenhydrate Rest (aus Gemüse, Hülsenfrüchten); bei 500 kcal = 50 g P / 17 g F / 37 g KH. Ziel „Sättigung“.
- Anzeige-Option: Gramm, Prozent, beides (siehe Freigabe).

## 7. Warnhinweise und Sicherheitsdesign
**Fasten-Gate (Opus-Fassung).** Fragen mit Ja / Nein / Möchte ich nicht sagen; gespeichert wird nur das Ergebnis. Alter und BMI kommen aus dem Profil.
- **Hart gesperrt (`gesperrt`, kein Umgehen):**
  - unter 18 Jahre (Wachstum; keine Defizitziele),
  - Schwangerschaft oder Stillzeit (auch über `conditions.json` `schwangerschaft`),
  - Essstörung jetzt oder früher, oder „möchte ich nicht sagen“,
  - BMI < 18,5; ab 70 Jahren BMI < 22 (GLIM-Grenzwert für niedrigen BMI im Alter) [Wissen],
  - **neu:** Typ-1-Diabetes – Fasttage mit 400–800 kcal brauchen Insulin-Anpassung und engmaschige Zuckerkontrolle (Unterzucker, Ketoazidose); das kann die App nicht begleiten. Nicht betroffen: TRE mit Essfenster ≥ 12 h (ungegatet) und „Kein Fasten“.
- **`aerztlich`** (Freischaltung nur mit „Ich habe Fastenart und Kalorienziel mit meiner Ärztin/meinem Arzt besprochen.“; Hinweiszeile bleibt):
  - Typ-2-Diabetes; Medikamente mit Unterzucker-Risiko (Insulin, Sulfonylharnstoffe, Glinide) – Zusatzbestätigung: „… und weiß, wie ich meine Medikamente an Fasttagen anpasse.“,
  - weitere Medikamente mit Essensbezug: SGLT2-Hemmer („Gliflozine“, Ketoazidose-Risiko bei sehr wenig Kohlenhydraten), GLP-1-Mittel (z. B. „Abnehmspritze“; zusammen mit Fasttagen sehr geringe Zufuhr), Blutdruck-/Entwässerungsmittel, Blutverdünner (Vitamin-K-Antagonisten), Lithium, Antiepileptika, Mittel, die „mit dem Essen“ einzunehmen sind,
  - Nieren-, Leber-, Herz-Kreislauf-Erkrankung (inkl. niedriger Blutdruck/Ohnmachten), Gicht, Gallensteine, Krebserkrankung in Behandlung,
  - OP oder schwere Krankheit in den letzten 3 Monaten; ungewollter Gewichtsverlust (≥ 5 % in 6 Monaten),
  - **neu:** ab 65 Jahren (Sarkopenie-Risiko; Protein mind. 1,0–1,2 g/kg).
  - „Möchte ich nicht sagen“ bei diesen Fragen → `aerztlich`.
- **Im Verlauf (neu):** Bei jedem Gewichtseintrag und jeder Profiländerung wird neu geprüft. Fällt der BMI unter die Sperrgrenze, wird eine Schwangerschaft eingetragen oder Alter/Beschwerden ändern das Ergebnis, **pausiert der Fastenplan automatisch** (alle Tage = Esstag), neutrale Meldung ohne Zahl: „Wir haben das Fasten pausiert, weil sich deine Angaben geändert haben.“ Gewichtsabnahme > 1 % pro Woche über 4 Wochen (7-Tage-Mittel) → Hinweis, auch wenn das Gewicht ausgeblendet ist. Gate-Wiederholung spätestens nach 12 Monaten.
- **Texte:** keine Diagnosen, keine Heilversprechen. Grundsatz: „Orientierung, kein Ersatz für ärztliche oder ernährungsberaterische Beratung.“ Sperrtext begründet sachlich („In diesen Situationen braucht der Körper verlässlich Energie. Das ist keine Bewertung von dir.“).
- **Essstörungs-Schutz:** keine Kalorien-Rot-Warnungen, kein Streak-Zwang, Gewicht ausblendbar, Mindestziele, kein Schuldton. Bei Ja/„möchte ich nicht sagen“ zusätzlich: Abnehm-Ziele aus, optional „Ansicht ohne Kalorienzahlen“ anbieten (nicht erzwingen). Hilfe-Hinweis: BIÖG (früher BZgA) essstoerungen.bioeg.de [Fundstelle: Domain per Suche bestätigt]; Telefonnummer des BIÖG-Infotelefons vor Release auf der Seite prüfen, nicht aus dem Gedächtnis eintragen. Der Hinweis erscheint auch ohne Gate in den Einstellungen („Hilfe & Beratung“).
- **Verknüpfung mit `data/conditions.json`** (v1.3, 39 Beschwerden, Stand geprüft): vorhanden `schwangerschaft`, `uebergewicht`, `bluthochdruck`, `khk`, `herz-kreislauf-sonstiges`, `osteoporose`, `schwindel-gleichgewicht`. **Nicht vorhanden:** Diabetes, Essstörung, Untergewicht, Nieren-/Lebererkrankung (Suche im Dateitext: kein Treffer). Vorschlag:
  - Beschwerden-Engine **unverändert lassen**; Ernährungsmodul liest nur `aktive_beschwerden[].id` und leitet ab:
    - `schwangerschaft` → Fasten gesperrt, Defizitziele aus, Hinweis auf ärztliche/Hebammen-Beratung.
    - `khk`, `bluthochdruck`, `herz-kreislauf-sonstiges` → Gate-Ergebnis mindestens `aerztlich`.
    - `osteoporose` → Hinweis: ausreichend Protein/Kalzium, keine starke Kalorienreduktion; Fasten `aerztlich`.
    - `schwindel-gleichgewicht` → Fasttag-Hinweis „bei Schwindel essen und ruhen“; Gate `aerztlich`.
    - `uebergewicht` → keine Sperre; **kein** Einfluss auf das Bezugsgewicht (das folgt dem berechneten BMI, Abschnitt 6), da die Beschwerde auch durch „abnehmen“ erkannt wird.
  - Wird die Beschwerde später ergänzt/entfernt, läuft die Verlaufsprüfung (oben) – nicht nur beim ersten Gate.
  - Diabetes, Essstörung, Untergewicht als **Fragen im Fasten-Gate** (nicht als Freitext-Beschwerde) – vermeidet Neuerfassung/Review im Beschwerden-Katalog und speichert keine Details. Falls der Nutzer Diabetes als Beschwerde eingibt: Katalogerweiterung nötig (Opus-Fachprüfung A1–A4), Empfehlung: nicht jetzt.
  - Rückrichtung: Ernährungsmodul beeinflusst Trainingsstatus nie.

## 8. Quellenliste
- Open Food Facts API-Doku: https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/ [live]
- BLS 4.0 Meldung: https://heise.de/-11123877 [live]; MRI: https://www.mri.bund.de (BLS-Seite)
- MDN Barcode Detection API: https://developer.mozilla.org/docs/Web/API/Barcode_Detection_API [live]
- ML Kit Barcode Android: https://developers.google.com/ml-kit/vision/barcode-scanning/android [live]
- ISSN Position Stand Protein (Jäger 2017): https://pubmed.ncbi.nlm.nih.gov/28642676/ , https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5477153/ [Fundstelle]
- Morton et al. 2018, Br J Sports Med: https://pubmed.ncbi.nlm.nih.gov/28698222/ , https://pmc.ncbi.nlm.nih.gov/articles/PMC5867436/ [Fundstelle]
- Trepanowski et al. 2017, JAMA Intern Med: https://pubmed.ncbi.nlm.nih.gov/28459931/ , https://pmc.ncbi.nlm.nih.gov/articles/PMC5680777 [Fundstelle]
- Lowe et al. 2020, JAMA Intern Med (TREAT): https://pubmed.ncbi.nlm.nih.gov/32986097/ , https://pmc.ncbi.nlm.nih.gov/articles/PMC7522780 [Fundstelle]
- Mifflin et al. 1990, Am J Clin Nutr: PMID 2305711 [Fundstelle]
- DGE Referenzwert Protein 2017: https://www.dge.de/fileadmin/dok/presse/meldungen/2011-2018/DGE-Pressemeldung-aktuell-08-2017-Referenzwert-Protein.pdf ; DGE-FAQ Protein 2021: https://www.dge.de/fileadmin/dok/gesunde-ernaehrung/faq/DGE-FAQ-Protein-2021.pdf [Fundstelle]
- BIÖG Essstörungen: https://essstoerungen.bioeg.de [Fundstelle]
- Opus-Review: Volltexte nicht geöffnet (WebFetch-Limit, Proxy sperrt pubmed/dge/mri). Zahlen in den Fundstellen-Zeilen stammen aus Fachwissen und decken sich mit den bekannten Abstracts; vor Release einmal im Volltext gegenlesen.
- Nicht abrufbar (Berechtigung/Bot-Schutz): world.openfoodfacts.org/data, wiki.openfoodfacts.org, openfoodfacts.github.io/openfoodfacts-server/api/ (Seite Product-Opener-API wurde ersatzweise gelesen).
