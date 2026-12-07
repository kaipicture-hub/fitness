# Posen-Format für Übungsclips (`data/poses/<übungs-id>.json`)

Eine Datei pro Übung, Dateiname = Übungs-ID aus `data/exercises.json`. Schema: `pose.schema.json`.
Muskeln stehen **nicht** in der Posen-Datei. Der Renderer nimmt sie aus `data/muscles.json` (Agent 2),
sonst aus `muscles_hint` in `exercises.json`. Ein Feld `muscles` gibt es nur als Notlösung für IDs, die in keiner der beiden Dateien vorkommen.

```bash
python3 render/figure.py data/poses/<id>.json --check     # prüfen (Fehler/Warnungen)
python3 render/figure.py data/poses/<id>.json -o /tmp/x    # -> /tmp/x.svg, _start.svg, _ende.svg
python3 render/figure.py --points side                     # alle Punktnamen anzeigen
python3 render/build_samples.py --ids <id> ...             # nach out/samples/ + PNG
node render/check_anim.js out/samples out/samples/check <id>   # Chromium-Screenshots 0/50/100 %
```

## Koordinaten und Konventionen
- Einheit **cm**. x nach rechts, **y nach oben**, Boden ist y = 0.
- Seitenansicht (`"view": "side"`): Die Figur blickt **nach rechts**. Für Liegeübungen liegt der Kopf
  links (`trunk` < 0) oder rechts (`trunk` > 0). `"facing": "left"` spiegelt nur das Bild, die Zahlen bleiben gleich.
- Suffix `_l` ist die linke Körperseite: in der Seitenansicht dem Betrachter **zugewandt** (hell, vorn gezeichnet).
  `_r` ist abgewandt (dunkler, leicht versetzt). Standard ist `"mirror": true`: Alle `_r`-Gelenke übernehmen die `_l`-Werte.
  Asymmetrische Übungen (Ausfallschritt, einarmig) setzen `_r`-Werte ausdrücklich. Das gilt dann für dieses Gelenk dauerhaft.
- Frontansicht (`"view": "front"`): Die Figur schaut zum Betrachter. `_l` liegt auf der Bildschirmseite rechts.
- Rückansicht (`"view": "back"`): Die Figur steht mit dem Rücken zum Betrachter, `_l` liegt links. Gleiche Gelenke wie in
  der Frontansicht, eingefärbt sind die Rückenmuskeln. Gut für Zugübungen mit breiter Armführung (Latzug, Klimmzug, Rudern vorgebeugt von hinten).
- Welche Ansicht? Bewegung in der Seitenebene (Drücken, Beugen, Kniebeuge) → `side`. Arme oder Beine seitlich (Seitheben,
  Abduktion) → `front`. Breites Ziehen, bei dem die Hauptmuskeln hinten liegen → `back`.
- Körpermaße (≈ 176 cm): Oberschenkel 43, Unterschenkel 43, Knöchelhöhe 8, Hüftgelenk im Stand bei y ≈ 93–94,
  unterer Rumpf 22, oberer Rumpf 30, Oberarm 31, Unterarm 27, Griffpunkt 5,4 hinter dem Handgelenk.

## Gelenkwinkel (Grad) in `pose`
| Name | Seitenansicht | Frontansicht | Grenzen (Seite) |
|---|---|---|---|
| `root` | `[x, y]` Hüftgelenk | Beckenmitte | – |
| `trunk` | Neigung des unteren Rumpfs: 0 = aufrecht, +90 = waagrecht mit Kopf nach vorn/rechts (Liegestütz), −90 = Rückenlage mit Kopf links | Seitneigung | −125…180 |
| `spine` | oberer gegen unteren Rumpf, + = Rundrücken/Crunch, − = Hohlkreuz | seitlich | −30…65 |
| `neck` | + = Kinn zur Brust | seitlich | −45…60 |
| `shoulder_l/_r` | Flexion: 0 = Arm hängt am Rumpf, 90 = nach vorn, 180 = über Kopf, − = nach hinten | **Abduktion** (seitlich heben) | −70…185 |
| `elbow_l/_r` | Beugung 0…150 | Beugung in der Bildebene | 0…150 |
| `wrist_l/_r` | + = Hand kippt Richtung Vorderseite des Unterarms | – | −90…90 |
| `hip_l/_r` | Flexion: 0 = Bein in Rumpfverlängerung, 90 = Sitzen, − = Streckung | Abduktion | −35…140 |
| `knee_l/_r` | Beugung 0…155 | – | 0…155 |
| `ankle_l/_r` | 0 = Fuß 90° zum Schienbein, + = Zehen zum Schienbein, − = Spitzfuß | – | −55…35 |
| `abd_uarm_l/_r`, `abd_farm_l/_r` | Ober- bzw. Unterarm **aus der Bildebene** abgespreizt (0…85). Das Segment wird verkürzt gezeichnet, eine leichte 3/4-Kamera verschiebt es etwas nach hinten. Für Ellbogen „nach außen“ (Bankdrücken unten, Crunch). | Arm zum Betrachter hin/weg | −20…85 |
| `flex_thigh_l/_r` | – | Oberschenkel zeigt aus der Bildebene (Sitzen in Front-/Rückansicht, z. B. 90) | −30…140 |

Werte, die in einem Keyframe fehlen, werden vom vorherigen Keyframe geerbt. Der erste Keyframe erbt die Neutralpose (aufrechter Stand).
Oft leichter: **`abs`**, also absolute Segmentrichtungen statt Gelenkwinkel: `0` = nach unten, `90` = nach vorn (rechts),
`180` = nach oben, `−90` = nach hinten. Segmente: `torso_lo, torso_up, head, uarm_l, farm_l, hand_l, thigh_l, shin_l, foot_l`
(und `_r`). Beispiel: Arme hängen senkrecht, egal wie der Rumpf geneigt ist: `"abs": {"uarm_l": 0, "farm_l": 0}`.

## Fixpunkte (Bodenkontakt, Hantel bleibt in der Hand)
`fix` ist eine Liste von Bedingungen. Ein IK-Löser verschiebt und dreht dafür nur die Größen aus `free`.
Dabei weicht er so wenig wie möglich von den angegebenen Winkeln ab und hält die Gelenkgrenzen ein.
- `{"point": "heel_l", "at": [x, y]}`: Punkt sitzt genau dort. `null` lässt eine Achse frei, z. B. `[null, 0]`.
- `{"point": "ball_l", "on": "floor"}` bzw. `"on": [[x1,y1],[x2,y2]]`: Punkt liegt auf einer Linie (Bank, Platte, Schiene).
- `{"point": "palm_l", "at": "keep"}`: gleiche Position wie im vorigen Keyframe. **Standard für alle Kontakte ab Keyframe 2.**
- `{"segment": "foot_l", "angle": 200}`: absolute Richtung eines Segments, z. B. Fuß flach auf schräger Platte.
- `{"point": "palm_l", "to": "temple", "offset": [dx, dy]}`: Körperkontakt (Hände an den Schläfen, Hände in der Hüfte,
  Hantel an der Brust). Dafür bewegt der Löser **nur die Gliedmaßenkette dieses Punkts** (Arm bzw. Bein), nicht den Rumpf.
- `free`: z. B. `["root", "trunk", "hip", "knee", "ankle"]`. `"root"` steht für x+y, `"root_y"` nur für die Höhe.
  Gelenknamen ohne Suffix stehen für `_l`, bei `mirror` folgt `_r` automatisch. `fix` und `free` werden geerbt, wenn sie fehlen.
- Während der Übergänge bleiben alle Fixpunkte erfüllt, die in **beiden** Keyframes vorkommen (Ziel wird interpoliert).
- `linear: [{"point": "grip_l", "free": ["shoulder", "elbow", "wrist"]}]` im Start-Keyframe eines Übergangs:
  Der Punkt läuft auf **gerader Linie** statt auf dem Gelenkbogen. Das ist bei Drück- und Zugbewegungen wichtig.

Wichtige Punkte (`--points side` zeigt alle): `heel, ball, toe, toe_tip, ankle, knee, knee_front, hip, shoulder, elbow,
wrist, grip, palm, fingertip, forearm_under, forearm_under_end, elbow_tip, thigh_back, shin_front` (jeweils `_l/_r`).
Dazu Rumpf und Kopf: `root, seat` (Sitzbeinhöcker), `pelvis_back, low_back, upper_back, shoulder_blade, chest, belly, neck_base,
head, head_top, head_back, face, ear, temple, chin, hip_front`. Frontansicht und Rückansicht: `sole_l` (Fußsohle), `grip_l`, `seat`, `head_top`.
Mittelpunkt zweier Punkte: `"grip_l+grip_r"`, z. B. als Kabelende an einer Stange.
Typische Kontakte: Stand `heel_l at` + `ball_l on floor`. Liegestütz `toe_tip_l` + `palm_l` + `fingertip_l on floor`.
Plank `forearm_under(_end)_l`. Rückenlage `shoulder_blade`, `pelvis_back`, `head_back`. Sitz `seat`.

## Keyframe-Felder
```json
{"name": "unten", "pose": {...}, "abs": {...}, "fix": [...], "free": [...],
 "hold": 0.2, "ease": "inout", "props": {"schlitten": {"dx": 0, "dy": -20, "angle": 0}}, "linear": [...]}
```
- 2–4 Keyframes. Danach läuft der Clip zurück zu Keyframe 0 (Loop).
- `hold`: Haltezeit in s. Mit `tempo` (Zahl oder Liste, eine Dauer je Übergang i→i+1) ergibt sich die Wiederholung. Ziel: 2–3 s.
  Typisch ist eine kürzere konzentrische und eine längere exzentrische Phase, z. B. `[1.0, 1.4]`.
- `props`: Weltrequisiten pro Keyframe verschieben (`dx`, `dy`, `angle`), das wird interpoliert.
- `"end_keyframe"` (oberste Ebene, Standard 1): welcher Keyframe als Endbild exportiert wird.
- `"isometric": true`: Haltübung, aktive Hauptmuskeln pulsieren (2 gleiche Keyframes mit `hold`, `tempo` 0).

## Requisiten (`props`)
Alle in Equipment-Grau. `layer`: `back` (hinter allem), `mid` (zwischen abgewandten Gliedmaßen und Körper,
z. B. Bank und Sitz), `front` (vor allem, z. B. Beinpolster). Für Handrequisiten wird die Ebene automatisch gewählt.
| type | Felder |
|---|---|
| `floor` | Bodenlinie |
| `mat` | `x: [x0, x1]` |
| `bench` | `at: [x_mitte, 0]`, `length`, `height` (Polster-Oberkante, Std. 43), `incline` (Grad, Lehne steigt nach links), `seat_length` |
| `dumbbell` | `attach: "grip_l"`, `orient: "end"` (Stirnansicht, Std.) \| `"side"` (+`angle`), `size` |
| `barbell` | `attach` (`grip_l` oder `upper_back`), `plate_r` (Std. 22,5) |
| `kettlebell` | `attach`, `rotate` (folgt Hand), `angle` |
| `cable` | `pulley: [x,y]`, `to: "grip_l"` (oder `"grip_l+grip_r"`), `handle: "d"\|"v"\|"rope"\|"bar"\|"none"`, `tower: {"x":…, "top":…}` oder `false` |
| `bar2` | Stange zwischen zwei Punkten, z. B. Latzugstange in der Rückansicht: `from: "grip_r"`, `to: "grip_l"`, `extend` (cm über die Hände hinaus), `w` |
| `band` | `from: [x,y]` oder Punktname, `to`: Punktname, `w` |
| `pullup_bar` | `at: [x,y]` |
| `chair` | `at: [x_vorn, 0]`, `seat_height`, `depth`, `back_side` (−1 = Lehne links) |
| `ball` | `at: [x, 0]`, `r` (Std. 32,5) |
| `step` | `at: [x, 0]`, `w`, `h` |
| Maschinen: `rect` / `circle` / `line` / `poly` | `rect`: `at` (Mitte), `size`, `angle`, `r`. `circle`: `at`, `r`, `roller: true`. `line`: `from`, `to`, `w`. `poly`: `points`. Alle: `color: "equip"\|"dark"\|"light"`, optional `attach: "<punkt>"` (Koordinaten dann relativ zum Punkt, z. B. Beinpressen-Schlitten an `heel_l`) |

`"crop": false` an einem Requisit: Es zählt nicht für den Bildausschnitt und darf am Rand abgeschnitten werden (hohe Säulen, lange Schienen).
Der Ausschnitt ergibt sich automatisch aus der Bounding-Box (Körper über alle Frames, Handrequisiten, Geräte, Pfeile).
Das Seitenverhältnis liegt zwischen 1:1 und 1,85:1, die Breite ist 480, die Höhe passend. `"viewbox": [x, y, w, h]` erzwingt einen festen Ausschnitt.

Kurz- und Langhantel, Kettlebell und Kabelgriff sind am Griffpunkt verankert. Sie bleiben dadurch immer in der Hand.

## Hinweise (`hints`)
- `{"type": "arrow", "point": "grip_l", "from": 0, "to": 1, "offset": [dx, dy], "both": true, "trim": 0.1, "label": "…"}`:
  Der Pfeil folgt der tatsächlichen Bahn des Punkts zwischen den Keyframes, um `offset` versetzt. `both` setzt eine Spitze an beide Enden.
- `{"type": "label", "at": [x, y], "text": "…", "size": 9}`
Pfeile bitte neben den Körper legen und Überdeckung vermeiden. Labels sparsam einsetzen, die App zeigt Text ohnehin daneben.

## Arbeitsweise für neue Übungen (bewährt)
1. Eine ähnliche Datei kopieren (Stand: `kh-rdl`, Liegestütz: `liegestuetz`, Rückenlage: `glute-bridge`/`crunch`,
   Bank: `kh-bankdruecken`, Kabel sitzend: `kabel-rudern-sitzend`, Maschine: `beinpresse`, Front: `kh-seitheben`,
   Rückansicht: `latzug-breit`).
   Natürliche Abläufe brauchen oft 3–4 Keyframes. Beim Rudern z. B. erst den Rumpf aufrichten, dann die Arme ziehen,
   und beim Zurückgehen erst die Arme strecken, dann nach vorn lehnen (siehe `kabel-rudern-sitzend`).
2. Keyframe 0 mit `pose` + `abs` beschreiben, Kontakte in `fix`, dazu passende `free`. Kontakte in den folgenden Keyframes mit `"keep"` halten.
3. `--check` ausführen. Warnungen ernst nehmen: Fixpunkt-Rest > 1 cm heißt, es fehlt ein Gelenk in `free`. Grenzverletzung oder Eindringen in den Boden sind Fehler.
4. Rendern, PNG anschauen (`rsvg-convert -w 800 x_ende.svg -b white -o x.png`) und vor allem Hände, Füße und Requisiten prüfen.
5. Gerätepositionen (Sitzhöhe, Rolle, Platte) lassen sich mit Python/FK ausrechnen (`figure.fk`, `Figure.point`), damit sie zum Körper passen.
