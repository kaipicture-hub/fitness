# Posen-Format v2 (`data/poses/<übungs-id>.json`)

Eine Datei pro Übung. Dateiname und `id` entsprechen der Übungs-ID aus `data/exercises.json`, umbenannte IDs stehen in `data/id_umleitungen.json`.
Schema: `pose.schema.json` (v2). Die alten v1-Dateien (eine Ansicht, 2D) und die v1-Doku liegen in `data/poses_v1/`.

**Grundidee:** Eine Pose wird **einmal in 3D** beschrieben: ein Skelett mit Gelenkwinkeln und Fixpunkten. Daraus werden **zwei
Ansichten projiziert**. Beide Ansichten laufen dadurch immer im Takt und haben dieselben Gelenkwinkel. Pro Ansicht wird
nur die Kamera festgelegt.

```bash
python3 render/pose3d.py data/poses/<id>.json --check            # Prüfung inkl. Normwerte (pruefungen)
python3 render/pose3d.py data/poses/<id>.json --report           # Winkel + Punktkoordinaten je Keyframe
python3 render/pose3d.py --points                                # alle Punktnamen
python3 render/tools/preview3d.py <id> -o /tmp/x.png --kf        # beide Ansichten je Keyframe (echter JS-Renderer)
python3 render/pose3d.py --compile-all                           # -> data/poses_kompiliert/*.json + render/runtime/assets.json
python3 render/pose3d.py --compile <id> [<id> …]                 # nur abgenommene Posen (bricht bei --check-Fehlern ab; §8 Batch-Ablauf)
python3 render/build_demo_v3.py                                  # Demo + GIF-Seite in out/review/anim_v5/
```
Muskeln stehen nicht in der Posen-Datei. Quelle ist `data/muscles.json`, ersatzweise `muscles_hint` aus `exercises.json`.
Farben: Hauptmuskel rot, Nebenmuskel blau; bei `art: "dehnung"` werden die Hauptmuskeln **grün mit weißer Schraffur**
(`#43A047`) gezeichnet – auf der Figur und auf der Muskelkarte (Nutzerentscheidung Runde 5), Nebenmuskeln bleiben blau.
Namen ebenfalls nicht, sie kommen aus `exercises.json`.

## Koordinaten
- cm. **x** = vorn (Blickrichtung im Stand), **y** = oben (Boden y = 0), **z** = links (zur Seitenkamera hin).
- Suffix `_l` = linke Körperseite, `_r` = rechte. `"mirror": true` (Standard) übernimmt die `_r`-Werte von `_l`.
  Asymmetrisch: `"mirror": false`, `_r`-Werte ausdrücklich setzen **und** `"asymmetrisch": true` (sonst ist |l − r| > 8° bzw.
  > 3 cm ein Fehler). Einseitige Übungen (`unilateral` in exercises.json) brauchen `"mirror": false`.
- Körper (≈ 176 cm): Hüftgelenk im Stand y ≈ 94, Hüftgelenke z = ±9,2, Schultergelenke z = ±17, Oberarm 31,
  Unterarm 27, Oberschenkel 43, Unterschenkel 43, unterer Rumpf 22, oberer Rumpf 30.
- Liegen: `trunk` −90 = Rückenlage mit Kopf bei −x. +90 = Bauchlage bzw. Stütz mit Kopf bei +x.
- Seitlage (Opus Prio 1, verbindlich; Vorzeichen der Normen hängen daran):
  - **Matten-Seitlage** (seitliches Beinheben, Clamshell, Open Book): `trunk` 0, `roll` −90, `yaw` 0 → Körper entlang z, Kopf bei −z,
    linke Seite oben, Brust zeigt +x, Rücken −x. Front-Kamera = Körpervorderseite in voller Länge, Seiten-Kamera = Blick vom Fußende.
    Becken kippt nach hinten = `dx hip_l|hip_r` negativ; Öffnen nach hinten (Open Book) = `spine_rot` negativ, Blick zur Decke = `neck_rot` negativ.
  - **Seitstütz**: `trunk` 0, `roll` −90, `yaw` −90 → Körper entlang x, Kopf bei +x, linke Seite oben, Brust zur Seitenkamera (+z),
    Front = Kopfende. `abstand_linie` wie Plank (positiv = Hüfte unter der Linie).
- `abstand_linie` (Punkt zu Gerade a→b, Seitenebene): positiv = rechts der Richtung a→b. Zeigt a→b nach +x (Bauchlage/Stütz, Kopf +x),
  heißt positiv „unter der Linie“; bei Rückenlage/Rücklage (Kopf −x, z. B. umgekehrtes Rudern, Türrahmen-Rudern) heißt Durchhängen **negativ**.

## Ansichten (`views`) – immer genau zwei
```json
"views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
          {"id": "front", "cam": "front", "pitch": 16, "titel": "Front (Fußende)"}]
```
`kurz` (optional, ≤ 10 Zeichen): Kurztitel für Tabs und Bildmarken, z. B. `"titel": "Über die Schulter", "kurz": "Schulter"`.
`cam`: `side` (von links), `front` (von +x, also von vorn bzw. vom Kopf- oder Fußende bei Liegeübungen), `back` (von hinten).
`yaw` dreht die Kamera um die Senkrechte. `pitch` > 0 heißt: Kamera oben, Blick schräg nach unten. Bei Liegeübungen in der
Front-/Rückansicht mindestens 30 wählen, sonst ist der Rumpf nur ein Strich. Soll die zweite Ansicht einen **Winkel in der
Horizontalebene** zeigen (Ellbogenabspreizung bei Bank/Liegestütz, Kniestellung bei Beinpresse), dann **Pitch 45–65**
(Liegestütz/Bank 55–65, Plank 35–40, Glute Bridge ~30, Beinpresse „über die Schulter“ 45–55). Die Werte stehen als Norm `kamera_pitch` in `normen.json`. Die **erste Ansicht ist die Hauptansicht**
(groß in Liste B). Den Ausschnitt rechnet der Compiler je Ansicht aus.

### Welches Ansichtspaar? (Regel, `--check` warnt bei Abweichung ohne `"ansichten_begruendung"`)
| Muster (`muster`) | Hauptansicht | Zweite Ansicht | zeigt in der zweiten Ansicht |
|---|---|---|---|
| druecken-horizontal (Bank, Liegestütz) | side | front (Fuß- bzw. Kopfende) | Griffbreite, Ellbogen 45–60° vom Rumpf, Unterarme senkrecht |
| druecken-vertikal (Schulterdrücken, Dips) | side | front | Stangenbahn, Ellbogenposition |
| ziehen-vertikal (Latzug, Klimmzug) | **back** | side | Latissimus/Schulterblätter; seitlich: Stange **vor** dem Kopf, Rücklage |
| ziehen-horizontal (Rudern) | side | back | Schulterblätter zusammen, Ellbogen eng, Symmetrie |
| kniebeuge, ausfallschritt, sprung | side | front | Knie über dem Fuß (kein Valgus), Standbreite |
| hueftbeuge (RDL, Kreuzheben, Hip Thrust, Bridge) | side | front | Stand-/Griffbreite, Knie über den Füßen, Becken waagerecht |
| rumpf-stabil, rumpf-beuge | side | front | Becken/Schultern waagerecht, Ellbogen/Füße |
| rumpf-rotation, tragen, balance | front | side | Achsen, Symmetrie |
| isolation: schulter-abduktion, hueft-ab/adduktion | **front** | side | Arm-/Beinebene; seitlich Schulterblattebene, kein Hohlkreuz |
| isolation: schulter-horizontale-abduktion (exercises.json: `schulter-horiz-abduktion`) | back | side | hintere Schulter |
| isolation: schulter-aussenrotation, hueft-aussenrotation | front | side | Rotationsebene, Ellbogen bzw. Knie bleibt; Becken stabil |
| isolation: ellbogen-streckung / -beugung | side | back / front | Ellbogen bleibt am Körper |

## Gelenkwinkel (Grad) in `pose`
| Name | Bedeutung | Grenzen |
|---|---|---|
| `root` | `[x, y]` oder `[x, y, z]`: Beckenmitte (zwischen den Hüftgelenken) | – |
| `trunk` | Neigung unterer Rumpf: 0 aufrecht, + nach vorn (90 waagerecht, Kopf vorn), − nach hinten | −125…180 |
| `roll`, `yaw` | ganzer Körper seitlich gekippt / um die Senkrechte gedreht (Seitstütz, Drehungen) | ±95 / ±180 |
| `spine`, `spine_lat`, `spine_rot` | oberer gegen unteren Rumpf: Beugung (+ rund), Seitneigung, Rotation | −30…65 / ±35 / ±45 |
| `neck`, `neck_rot` | Kopf: + Kinn zur Brust; Drehung | −45…60 / ±70 |
| `scap_elev_*`, `scap_pro_*` | Schultergürtel in cm: heben (+) / senken (−); vor (+, Protraktion) / zurück (−, Retraktion) | −8…6 / −5…6 |
| `shoulder_*` | **Elevation** des Oberarms (0 = hängt am Rumpf, 90 = waagerecht, 180 = über Kopf, − = nach hinten) | −70…185 |
| `shoulder_plane_*` | **Ebene** der Elevation: 0 = nach vorn (Flexion), 90 = seitlich (Abduktion), **50–60 = Schulterblattebene** (≈ 30–40° vor der Frontalebene, „Scaption“), > 90 = hinter die Körperebene. Bei **negativer** Elevation (Arm nach hinten, z. B. Rudern) bringt ein **negativer** Wert den Ellbogen nach außen | −45…135 |
| `shoulder_rot_*` | Rotation um den Oberarm, + = innen. 0 heißt: Unterarm zeigt bei gebeugtem Ellbogen nach vorn (relativ zur Ebene) | ±90 |
| `elbow_*`, `wrist_*` | Ellbogenbeugung; Hand + nach vorn | 0…150 / ±90 |
| `hip_*`, `hip_abd_*`, `hip_rot_*` | Hüftbeugung (+ vorn, − Streckung), Abspreizen, Rotation (+ innen = Knie nach innen) | −35…140 / −25…70 / ±45 |
| `knee_*`, `ankle_*` | Kniebeugung; Sprunggelenk (+ Zehen zum Schienbein) | 0…155 / −55…35 |
| `toe_*` | Zehengrundgelenk (Drehung um den Ballen `ball_*`): + = Zehen relativ zum Fuß nach oben (Extension). Fersenhub mit flachen Zehen: `toe ≈ −ankle` bzw. `abs {"toes_l": 90}`. A3-Normalbereich 0…60 | −10…70 |
| `pelvis_rot` | Becken um die eigene Längsachse (letzte Drehung am unteren Rumpf, nimmt den Oberkörper mit; Ausgleich mit `spine_rot` in Gegenrichtung, z. B. einbeiniger Hip Thrust „Becken kippt“: `pelvis_rot` 15 / `spine_rot` −15) | ±30 |

`toe` und `pelvis_rot` sind **nicht** in den Gruppen `leg`/`root`: Eine Pose nimmt sie ausdrücklich in `pose` oder `free` auf
(Standard 0 = altes Verhalten, Kompilat ohne diese Spalten). Zehenpunkte `toe_*`, `toe_tip_*` hängen am Segment `toes_*`.

Fehlende Werte werden vom vorigen Keyframe übernommen, der erste Keyframe startet von der Neutralpose (Stand).
`abs` als Abkürzung für absolute Richtungen: `{"uarm_l": 0}` (Seitenebene: 0 unten, 90 vorn, 180 oben) oder
`{"uarm_l": [0, -1, 0.2]}` (3D-Vektor). Segmente: `torso_lo, torso_up, head, uarm, farm, hand, thigh, shin, foot, toes` (+ `_l/_r`).

## Fixpunkte (`fix`) und freie Größen (`free`)
Der IK-Löser bewegt nur die Größen aus `free`. Dabei bleibt er so nah wie möglich an den angegebenen Winkeln und hält
die Gelenkgrenzen ein. Nach dem Lösen wird **jeder Kontakt in 3D festgehalten**, sodass Übergänge nicht wandern.

| Fix | Bedeutung |
|---|---|
| `{"point": "heel_l", "at": [x, y]}` / `[x, y, z]` | Punkt genau dort (`null` = Achse frei) |
| `{"point": "palm_l", "at": "keep"}` | gleiche Stelle wie im vorigen Keyframe (**Standard für Boden-/Gerätekontakte**) |
| `{"point": "ball_l", "on": "floor"}`, `"on": {"y": 43}`, `"on": {"y": 1.6, "z": 17}` | auf Boden/Ebene |
| `{"point": "heel_l", "on": [[x1,y1],[x2,y2]]}` | auf einer Linie in der Seitenebene (Schiene, Platte) |
| `{"point": "root", "line": ["knee_l", "shoulder_l"]}` | auf der Linie durch zwei Körperpunkte (z. B. Bridge-Endstellung) |
| `{"point": "palm_l", "to": "temple", "offset": [dx, dy, dz]}` | Körperkontakt. Bewegt nur die Kette dieses Punkts. `null` im Offset = Achse frei, z. B. `"to": "sternum_low", "offset": [0, null, null]` |
| `{"segment": "farm_l", "dir": [0, 1, 0], "weight": 0.6}` | Segmentrichtung (weiches Ziel über `weight`, zählt nicht zum cm-Rest) |
| `{"segment": "farm_l", "dir": [null, null, 0]}` | nur einzelne Komponenten der Richtung vorgeben (hier: Unterarm ohne Seitneigung, also senkrecht in Front-/Rückansicht) |
| `{"segment": "foot_l", "angle": 200}` | Richtung in der Seitenebene (Fuß flach auf schräger Platte) |

`free`: Parameternamen oder Gruppen `root` (x+y), `root3`, `arm` (shoulder, plane, rot, elbow, wrist), `leg` (hip, abd, rot,
knee, ankle), `scap`. Ohne Suffix gilt der Name für `_l` und bei `mirror` auch für `_r`.
`linear: [{"point": "grip_l", "free": ["arm"]}]` im Start-Keyframe eines Übergangs: Der Punkt läuft auf **gerader Linie**
(Hantel-, Stangen- und Griffbahn). Bei Freihanteln mit Hüft- oder Kniebeuge ist das Pflicht, mit der Hantel über dem Mittelfuß.

**Tipps:**
- Den Zielwert direkt als Fixpunkt formulieren, statt Winkel zu raten. Beispiel Liegestütz unten: `chest_mid on {"y": 10}`, Unterarm `dir [0,-1,0]`.
- Stand-/Griffbreite über `hip_abd` bzw. `shoulder_plane` steuern. Die z-Koordinate von Fußkontakten meist frei lassen (sonst kämpft der Löser).
- Sitzkontakt bei Bewegungen mit Rumpfneigung als `"on": {"y": …}` (Becken rollt auf dem Sitz), nicht als `"at"`.
- Bleiben Vorgabe und Lösung > 20° auseinander (Warnung), erst die Geometrie prüfen; ist die Pose richtig, die Vorgabe auf den
  gelösten Wert setzen (`--report`). Dieselbe Armrichtung lässt sich mit verschiedenen Elevation/Ebene-Paaren beschreiben.
- Gelenke, die nicht frei sein sollen (Handgelenk, Rotation), **nicht** in `free` aufnehmen und als Wert vorgeben.
- Widersprüchliche Vorgaben erkennt `--check` (Fixpunkt-Rest). Dann die Geometrie nachrechnen, nicht die Gewichte hochdrehen.

## Zeitachse
- `keyframes`: 2–4 (Isometrie: 2 gleiche mit `hold`). Felder: `name` (eindeutig), `pose`, `abs`, `fix`, `free`, `hold` (s), `linear`.
- `tempo`: ein Eintrag je Übergang i→i+1 (der letzte führt zurück zu Keyframe 0): `{"dauer": 1.4, "typ": "exzentrisch"}`.
  `typ` ist `exzentrisch` | `konzentrisch` | `neutral` | `halten`. `ease` ist optional: `kontrolliert` (Standard exzentrisch,
  gleichmäßig mit weichen Enden), `kraftvoll` (Standard konzentrisch, schneller Anlauf, weiches Abbremsen), `weich`, `linear`.
  Ziel sind 2–3 s pro Wiederholung, exzentrisch langsamer.
- Natürliche Abläufe mit 3–4 Keyframes: Rudern = vorn → aufrichten → ziehen → Arme strecken → zurück.
- `end_keyframe`: aussagekräftigste Phase. Das Standbild zeigt Start + Endposition als halbtransparenten Geist + Pfeil.

## Texte (nie in die Grafik)
- `phasen`: `{"<keyframe>": {"titel": "Unten", "sr": "Screenreader-/Phasentext …"}}`. Pflicht für jeden Keyframe.
- `cues`: Sprach-Coaching `{"phase": "<keyframe>", "offset": -0.5, "text": "Brust bis kurz über den Boden.", "wdh": "erste"|"jede"}`.
  Wird beim Erreichen des Keyframes (+ `offset` s) gesprochen. Kurz halten (≤ 6 Wörter), Du-Form.
- `pfeile`: `{"point": "grip_l", "von": "oben", "nach": "unten", "offset": [dx, dy, dz], "views": ["seite"], "beide_enden": true}`.
  Der Pfeil folgt der echten Punktbahn.

## Typische Fehler (`fehler`) und Anpassungen (`anpassungen`)
```json
"fehler": [{"id": "huefte-haengt", "titel": "Hüfte hängt durch", "text": "Kurz, positiv formuliert …",
            "marker": {"point": "root", "r": 13},
            "keyframes": {"unten": {"pose": {"hip_l": -22, "spine": -14}}}}],
"anpassungen": [{"id": "rom-90", "titel": "Nur bis 90° Kniewinkel", "text": "…",
                 "marke": {"point": "heel_l", "kf": "gebeugt"},
                 "keyframes": {"gebeugt": {"pose": {"knee_l": 88}}}, "props": ["… optional, ersetzt die Requisiten …"]}]
```
- Varianten überschreiben nur, was sie angeben: `pose`/`abs` werden zusammengeführt, `fix`/`free`/`linear` ersetzt. Tempo bleibt gleich.
- Fehler: `marker` = `{"point": …, "r": …, "r_by_view": {"front": 6}, "views": [Ansicht-IDs], "kf": [Keyframes]}` (`r_by_view` optional, wenn eine Ansicht enger geschnitten ist). **`views` und `kf` sind Pflicht.**
  Der rote Ring erscheint nur dort, wo der Fehler sichtbar ist, und nur in Keyframes mit Fehlerpose. Text außerhalb der Grafik.
  Wähle den Fehler so, dass ihn mindestens eine Ansicht klar zeigt (z. B. Knie-Valgus frontal oder über die Schulter).
- Anpassung: grüne „bis hier“-Marke an `marke.point` in Keyframe `marke.kf`. Die `id` muss in `anpassungen` von
  `exercises.json` stehen (sonst Fehler). Fehlt sie dort, an Agent 1 melden und weglassen.
- Jede Fehler- und Anpassungs-ID braucht einen Eintrag mit Prüfungen in `normen.json` (Muster oder Familie), sonst Fehler.

## Normwerte – zentral in `data/poses/normen.json`
Normen werden **nicht** in der Posen-Datei festgelegt, sondern zentral je Bewegungsmuster (`muster`) und Familie
(`familie` aus `exercises.json`), physio-geprüft. Batch-Agenten ändern `normen.json` nicht. Fehlt eine Familie, gelten die Muster-Normen.
Fehlende Fehler-/Anpassungsnormen melden.
```json
"familien": {"bankdruecken": {
  "pruefungen": [{"kf": "umkehr", "messung": "arm_abspreizung", "min": 45, "max": 65, "text": "…"},
                 {"kf": "umkehr", "messung": "bild_winkel", "ansicht": 2, "a": "elbow_l", "b": "shoulder_l", "c": "hip_l", "min": 45, "max": 72, "text": "…"}],
  "fehler": {"ellbogen-90": {"pruefungen": [ … ]}},
  "anpassungen": {"…": {"pruefungen": [ … ]}},
  "muster_ausnahmen": {"kopf": "Begründung"}}}
```
- `kf`: Rolle `start` (erster Keyframe), `umkehr` (= `end_keyframe`), `alle` oder ein Keyframe-Name.
- Messungen 3D: `punkt_x|y|z`, `dx|dy|dz` (Punkt − Bezug), `abstand`, `gelenk`, `segment_horizontal` (+ = Ende höher),
  `segment_vertikal`, `segment_vertikal_seite`, `arm_abspreizung` (Oberarm zur Rumpflängsachse), `abstand_linie` (Punkt zu Gerade a–b).
- Messungen im **Bild einer Ansicht** (`"ansicht": 1|2`, orthografische Projektion, cm): `bild_dx`, `bild_dy` (+ = höher),
  `bild_abstand`, `bild_winkel` (Winkel a–b–c im Bild), `bild_segment_vertikal`, `bild_sichtbar` (1 = nicht verdeckt), `kamera_pitch`.
- Pflicht je Familie bzw. Muster: mindestens eine Norm für `umkehr` und mindestens eine in Ansicht 2.
- Ein Feld `pruefungen` in der Posen-Datei ist nur als **Zusatz** erlaubt. Es ersetzt keine zentrale Norm.
- **Norm-Familie** (Opus Prio 1): `normen.json` → `zuordnung` (Übungs-id → Norm-Familie) hat Vorrang vor `familie` aus
  exercises.json (die App-Gruppierung bleibt). `--check` nennt die Familie und ihren **Normstatus** (`_status`):
  „freigegeben Opus …“, „vorläufig – Eichung an erster Pose“ oder „gesperrt bis …“. Vorläufige Normen sind voll bindend; geeicht wird
  nur nach der Kalibrierregel (`out/review/normen_prio1_review.md` §3) – nie durch Batch-Agenten. Familien-`_meta` enthält
  Ansichtspaar (`zeigt` = Text für `ansichten_begruendung`), Startkonvention und Requisiten/Kontaktflächen.

## `--check` – was geprüft wird (Fehler blockieren die Abnahme)
| Klasse | Prüfung | Schwelle |
|---|---|---|
| Vorgaben widersprüchlich | Fixpunkt-Rest (größte Einzelabweichung je Kontakt) in Keyframes und Übergängen | ≥ 1,0 cm Fehler, ≥ 0,5 cm Warnung |
| Kontakte wandern | Drift fester Kontakte im Übergang gegenüber gerader Bahn | ≥ 1,0 cm Fehler |
| Löser versteckt Reste | Gelenk am Anschlag (± 2°), obwohl nicht so vorgegeben | Handgelenk/Rotationen: Fehler, sonst Warnung |
| | Lösung weicht > 20° vom Wert ab, der in **diesem** Keyframe vorgegeben ist | Warnung |
| Überschwinger | Kollision Segment–Segment (Kapseln: Beine untereinander, Unterarme/Unterschenkel gegen Rumpf, Oberarm gegen Kopf) | > 0 cm nach 2,5 cm Weichteiltoleranz |
| | Körper im Boden | > 1,5 cm |
| Normen | zentrale Normen Basis + jede Variante; Pflicht: Umkehr-Norm, Ansicht-2-Norm, Norm je Fehler/Anpassung | – |
| Variante ohne Wirkung | an jedem Marker-Keyframe: ≥ 10° Gelenk- oder ≥ 4 cm Punktunterschied zur Basis | Fehler |
| Fehler unsichtbar | je Marker-Ansicht: ≥ 3 % Bildbreite Verschiebung; Marker-Punkt nicht verdeckt (Tiefentest gegen Kapseln) | Fehler |
| Format | 2 Ansichten, Phasentexte für alle Keyframes, gültige Phasen in Cues/Pfeilen, Anpassungs-IDs in exercises.json, Ansichtspaar laut Tabelle | Fehler/Warnung |

**Ab Runde 5 zusätzlich (Auflagen A1–A7, alle Fehler, wenn nicht anders vermerkt):**

| Klasse | Prüfung | Schwelle |
|---|---|---|
| A1 Requisitenkontakt | Jeder Welt-Kontaktpunkt aus `fix` (palm, fingertip, heel, ball, toe, seat, pelvis_back, upper_back, shoulder_blade, head_back, forearm_under …) liegt in jedem Keyframe auf Boden oder Requisit, **inklusive Breite in z**. Hand, die ohne gehaltenes Requisit an einer festen Stelle greift (`grip_* at`), muss an einem Requisit liegen. | ≤ 1,5 cm |
| | `dumbbell`/`kettlebell` hängen an `grip_*`, `cable` endet an `grip_*` (bzw. Fußschlaufe), `bar` zwischen `grip_*` | – |
| | Körperpunkt steckt im (nicht angehängten) Requisit → Requisit verschoben | > 4 cm |
| A2 Verdeckung durch Requisiten | `bild_sichtbar` und Marker prüfen auch Requisiten, **so wie der Renderer zeichnet** (Tiefe wie fitfig.js). Ausnahmen: `layer: "under"`, Opazität ≤ 0,3, Requisit hängt am Punkt selbst (Hantel am Griff) | – |
| A3 Physiologie | Handgelenk ±30° (flache Hand im Stütz: \|wrist\| 60–95°, Modellanschlag 90 beachten), `shoulder_rot` ±60° (Außenrotation bis −80°, wenn der Oberarm ≥ 60° gehoben ist: Überkopfdrücken, Face Pull), `hip_rot` ±35°, `neck` −20…40° – für Lösung **und** Vorgabe. Ausnahme nur in Fehlerspuren, deren Fehlernorm den Wert verlangt. Ellbogen 0° im Handstütz = Warnung | – |
| A4 Symmetrie | `mirror: false` ohne `"asymmetrisch": true`; `unilateral` ohne `mirror: false` | > 8° / > 3 cm |
| A5 Tempo/Cues | Exzentrik ≥ Konzentrik (außer `isometric`, Muster `sprung`); Weg zur Umkehr = `umkehr_typ` (Muster/Familie), Rückweg = Gegenteil (`neutral`/`halten` erlaubt); Cue ≤ 6 Wörter; Cue-`offset` zwischen −(Übergang davor) und Hold + Übergang danach | – |
| A6 Anpassungen | Anpassungsspuren erfüllen alle Basisnormen, außer `ersetzt` (Norm-ids) oder eigene Norm gleicher Messung. Norm-ids: `python3 render/tests/norm_ids.py <familie>` | – |
| A7 Bodenkontakt | In jedem Keyframe und Stützpunkt liegt mindestens ein Kontaktpunkt auf Boden/tragendem Requisit (gehaltene Requisiten zählen nicht). Ausnahme: Familie mit `"flug": {"max_cm": n}` in normen.json (Seilspringen 18, Hampelmann 10, Laufen 12, Burpee 30) – Flugphase bis n cm, darüber Fehler | ≤ 1,5 cm |

`umkehr_typ` und `ersetzt` stehen in `normen.json` (freigegeben Opus 2026-12-04). Familien mit `umkehr_typ: "isometrisch"` verlangen
`"isometric": true` in der Pose (sonst Fehler A5). Außerdem prüft `--check` das Schema (`pose.schema.json`).

**Pilot P1–P7 (Opus 08.12.2026), Fehler:**
| Klasse | Prüfung |
|---|---|
| S1 starre Stange | `langhantel`/`bar`/`trapbar`: Abstand grip_l–grip_r schwankt je Spur höchstens 2 cm (Hände rutschen nicht) |
| S2 Gerät in Fehlerspur | Fehlerspur mit eigenen `props`, die ein Gerät ändern (nicht Hantel/Kabel/Band/Linie): nur mit `"requisit_fehler": true` am Fehler in normen.json (Einstellungsfehler wie „Bank zu steil“) |
| S3 isometric-Flag | `"isometric": true` in einer Familie mit umkehr_typ exzentrisch/konzentrisch. Die Umkehr-Norm-Pflicht erfüllen `alle`-Normen nur bei umkehr_typ `isometrisch` (zentral) |
| Muster ziehen-vertikal | Norm `ellbogen-unter-griff`: Griff ≥ 5 cm über dem Ellbogen (Last hängt am Griff; anderer IK-Zweig = Fehler) |

**Startbedingungen V1/V2 (Runde 6):**
- V1: Eine Anpassung ersetzt eine Basisnorm implizit (eigene Norm gleicher Messung) **nur an den Keyframes, die ihre eigene Norm abdeckt**. An allen übrigen Keyframes bleibt die Basisnorm aktiv (z. B. `spine@alle` im Stand, wenn die Anpassung nur an der Umkehr eine eigene `spine`-Norm hat).
- V2: `umkehr_typ` kommt nur aus `normen.json` (Familie vor Muster), es gibt keinen Rückfall. Fehlt er bei einer nicht isometrischen Pose mit exzentrisch/konzentrisch-Phasen, ist das ein **Fehler**.

**Kontaktregel (Runde 6, Opus R5 §5a):** Feste Kontakte (`at`, `on` Boden/Ebene) dürfen zwischen aufeinanderfolgenden Keyframes gleiten:
- **ablegende** Kontakte (Hand neben dem Körper/am Kopf, keine Stützlast): ≤ 3 cm, mit Vermerk im Batch-Protokoll;
- **lasttragende** Kontakte (Stütz-Hand, Fuß, Ferse, Ballen, Schulterblatt, Unterarm, Knie): ≤ 1,5 cm.
Ausgenommen: Fingerspitzen/Zehen (rollen ab), Sitz und Kopf (rollen auf der Auflage), Kontakte auf Linien/Schlitten. Verstoß = Fehler (`Kontaktregel`), > 0,5 cm lasttragend bzw. > 1,5 cm ablegend = Warnung.

**Fehlermarker versetzen:** `marker.offset_by_view: {"front": [dx, dy]}` (Bildeinheiten, + = rechts/unten) setzt den Ring neben die Stelle; eine kurze Linie zeigt auf den Punkt. Nutzen, wenn der Ring das Kriterium verdeckt (Glute Bridge „Knie innen“).

Nachweis: `python3 render/tests/run_kaputt.py` erzeugt je Fehlerklasse ein absichtlich kaputtes Beispiel
(`render/tests/kaputt/*.json`). Jedes muss gefangen werden, und die Originale müssen fehlerfrei durchlaufen.
**Abnahmebedingung für Batch-Posen:** `--check` ohne Fehler und ohne Warnungen der Klassen Anschlag/Abweichung/Rest.

## Requisiten (`props`) – 3D
| type | Felder |
|---|---|
| `floor` | Boden (`cx`, `w`, `d` für geneigte Kameras) |
| `mat` | `x: [x0, x1]`, `w` (Breite in z) |
| `bench` | `x: [x0, x1]`, `height` (Polsteroberkante), `w`; `"quer": true` = Bank quer zur Blickrichtung (Länge `w` in z, z. B. Hände erhöht) |
| `box` | `at: [x, y, z]` (Mitte), `size: [sx, sy, sz]`, `rot_z`, `color` (`equip`/`equip_dark`/`equip_light`) |
| `cyl` | `at`, `axis`, `r`, `length`, `sides` (6 = Sechskant), `hub` |
| `roller` | Polsterrolle: `at`, `axis`, `r`, `length` |
| `dumbbell` | `attach: "grip_l"`, `axis: [0, 0, 1]` (Weltachse; 0,0,1 = quer, Obergriff; 1,0,0 = neutral) |
| `kettlebell` | `attach` |
| `cable` | `pulley: [x, y, z]`, `to: "grip_l"` oder `"grip_l+grip_r"`, `handle: "d"` \| `"v"` \| `"none"` |
| `bar` | Stange zwischen zwei Punkten: `from: "grip_r"`, `to: "grip_l"`, `extend` |
| `line` | `from`, `to` (Punkt oder Koordinate), `w` |

Gemeinsame Felder:
- `attach`: Koordinaten relativ zum Körperpunkt, z. B. Beinpressen-Schlitten an `heel_l`.
- `layer: "under"`: immer hinter der Figur, z. B. Bank, Matte, Bodenrahmen. Ohne `layer` wird nach Tiefe sortiert.
- `bias` (cm) verschiebt die Tiefe, z. B. Sitz +8 = knapp hinter dem Becken.
- `views: ["seite"]` zeigt das Requisit nur in dieser Ansicht.
- `opacity_by_view: {"front": 0.15}` macht Verdeckendes durchscheinend.
- `crop: false` heißt: zählt nicht für den Ausschnitt.

## Auslieferung (Laufzeit)
- `data/poses_kompiliert/<id>.json`: vorab gelöste Spuren (Basis, Fehler, Anpassungen). Je Übergang sind es 13 Stützpunkte
  mit allen Gelenkwinkeln, dazu Ansichten mit Ausschnitt, Phasen, Cues, Pfeile und Requisiten-Primitive (≈ 2–3 KB gz je Übung).
- `render/runtime/fitfig.js`: Renderer ohne Abhängigkeiten. Er interpoliert mit Easing, rechnet die 3D-Kinematik (identisch
  zu `pose3d.py`, Test `out/review/anim_v3/konsistenz.html`) und zeichnet beide Ansichten als SVG. Muskelkarte:
  eine Basis-SVG, die zur Laufzeit eingefärbt wird (`FitFig.colorMap`).
- `render/runtime/assets.json`: Skelettmaße, Punkte, Sprites (2D-Formen je Segment und Blickrichtung), Farben, Easings.

## Arbeitsweise (bewährt)
1. Vorlage kopieren: Stütz `liegestuetz`/`plank`, Bank `kh-bankdruecken`, Kabel sitzend `kabel-rudern-sitzend`,
   Rückansicht `latzug-breit`, Stand mit Hantel `kh-rdl`, Front `kh-seitheben`, Rückenlage `glute-bridge`/`crunch`,
   Maschine `beinpresse` (Geometrie per Skript `render/tools/build_legpress_v2.py`).
2. Keyframe 0 mit grober `pose` + Kontakten (`fix`) + `free`. Prüfe zuerst, welche Normen in `normen.json` für Familie/Muster gelten,
   und erzwinge die Zielwerte direkt als Fixpunkte. Fehlende Normen nicht selbst erfinden, sondern melden.
3. `--check` bis alles OK ist, dann `preview3d.py --kf` ansehen (alle Spuren). Beide Ansichten prüfen: Kontakte, Verdeckung, Requisit in der Hand.
   Danach Sichtprüfung durch das stärkste Modell: alle Fehler-/Anpassungsspuren, Basis als Stichprobe.
4. Je Übung einen typischen Fehler, wo sinnvoll eine Anpassung, Phasentexte, 1–3 Cues.
