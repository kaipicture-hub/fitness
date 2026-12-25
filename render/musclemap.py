#!/usr/bin/env python3
"""Muskelkarte: Vorder- und Rueckansicht eines stilisierten Koerpers.

    from musclemap import render_musclemap
    svg = render_musclemap({"primary": ["brust"], "secondary": ["trizeps", "schulter-vorne"]})

CLI:
    python3 render/musclemap.py --primary brust --secondary trizeps schulter-vorne -o out.svg
    python3 render/musclemap.py --primary quadrizeps --compact -o thumb.svg
    python3 render/musclemap.py --exercise kh-bankdruecken -o map.svg   (liest data/muscles.json
                                                                          bzw. data/poses/<id>.json)

Koordinaten: jede Ansicht 200 x 440 Einheiten, Mittelachse x = 100. Alle Formen
sind fuer die linke Bildhaelfte definiert und werden an x = 100 gespiegelt.
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from svgutil import (PRIMARY, SECONDARY, STRETCH, INACTIVE, CONTOUR, BODY_BASE,  # noqa: E402
                     smooth_path, mirror, fmt, load_json, PROJECT)

CX = 100
VIEW_W, VIEW_H = 200, 440

# --------------------------------------------------------------------------
# Grundsilhouette (linke Haelfte bzw. linker Arm/Bein; wird gespiegelt)
# --------------------------------------------------------------------------
TORSO_HALF = [(100, 58), (89, 60), (75, 67), (61, 72), (51, 78), (45, 92), (46, 108),
              (56, 113), (67, 113), (68, 135), (72, 166), (69, 186), (64, 204),
              (68, 222), (84, 229), (99, 233)]
NECK = [(89, 40), (111, 40), (112, 66, 1), (88, 66, 1)]
ARM = [(56, 79), (46, 90), (43.5, 110), (43, 132), (42, 150), (40.5, 164), (36, 182),
       (34, 204), (35.5, 228), (31.5, 238), (30.5, 252), (35, 264), (42, 264),
       (47, 252), (47, 236), (49, 222), (56, 196), (61, 175), (62, 162), (65, 140),
       (67.5, 118), (66, 100)]
LEG = [(66, 198), (62, 222), (61, 252), (65, 288), (70, 312), (68, 330), (66.5, 350),
       (70, 375), (74.5, 396), (72, 410), (69, 424), (76, 431), (92, 431), (95, 422),
       (90.5, 410), (88, 397), (92.5, 374), (95, 350), (93.5, 330), (90.5, 316),
       (91.5, 298), (95, 270), (98.6, 242), (99, 226), (90, 210), (78, 202)]
KNEECAP = [(76, 306), (85, 305), (88, 316), (84, 326), (77, 325), (74, 316)]


def _rrect(x0, y0, x1, y1, r=3.0, inset_bottom=0.0):
    """Abgerundetes Rechteck als Punktliste (fuer Sixpack-Segmente)."""
    return [(x0 + r, y0), (x1 - r * 0.4, y0), (x1, y0 + r * 0.6), (x1, y1 - r * 0.6),
            (x1 - r * 0.4, y1), (x0 + r + inset_bottom, y1), (x0 + inset_bottom * 0.5, y1 - r),
            (x0, y0 + r)]


# --------------------------------------------------------------------------
# Muskelflaechen.  id -> {"front": [polys], "back": [polys]}  (linke Bildhaelfte)
# --------------------------------------------------------------------------
M = {
    # ---------------- Vorderseite ----------------
    "nacken-trapez": {
        "front": [[(90.5, 56), (90, 64), (80, 69.5), (66, 73.5), (75, 67.5), (85, 61)]],
        "back": [[(100, 47, 1), (100, 97, 1), (88, 92), (76, 85.5), (63.5, 76.5), (75, 70),
                  (86, 63), (92, 52)]],
    },
    "schulter-seite": {
        "front": [[(61, 75.5, 1), (56.5, 88), (53.5, 104), (52, 124, 1), (46.5, 114), (44.5, 98), (48, 84)]],
        "back": [[(61, 75.5, 1), (56.5, 88), (53.5, 104), (52, 124, 1), (46.5, 114), (44.5, 98), (48, 84)]],
    },
    "schulter-vorne": {
        "front": [[(64.5, 76, 1), (76, 79.5, 1), (71, 92), (66, 104), (59.5, 115), (54.5, 122, 1),
                   (56.5, 104), (59.5, 88)]],
    },
    "schulter-hinten": {
        "back": [[(64.5, 77, 1), (73, 87, 1), (68, 100), (61, 112), (54.5, 122, 1), (56.5, 104), (59.5, 88)]],
    },
    "brust": {
        "front": [[(78.5, 79.5, 1), (98.4, 81, 1), (98.4, 119, 1), (90, 125.5), (80, 125), (72.5, 119),
                   (68.5, 107, 1), (73.5, 93)]],
    },
    "saegemuskel": {
        "front": [[(69.2, 118.5), (77, 120.5, 1), (78.5, 124.5, 1), (69.4, 124.5)],
                  [(69.4, 126.5), (79.5, 128.5, 1), (81, 133, 1), (69.8, 133)],
                  [(69.9, 135), (81.5, 137.5, 1), (82.5, 141.5, 1), (70.6, 141.5)]],
    },
    "bizeps": {
        "front": [[(52.5, 126.5), (60, 123.5), (65.5, 131), (65.2, 147), (60.5, 158.5), (53, 160.5), (48, 149),
                   (48, 136)]],
    },
    "unterarme": {
        "front": [[(43.5, 165), (49.5, 165.5), (47, 186), (42, 208), (38.5, 222), (36, 204), (37.5, 182)],
                  [(51.5, 166), (60.5, 168), (57.5, 188), (51, 211), (45, 225.5), (41.5, 221), (45.5, 200), (49, 184)]],
        "back": [[(43.5, 165), (49.5, 165.5), (47, 186), (42, 208), (38.5, 222), (36, 204), (37.5, 182)],
                 [(51.5, 166), (60.5, 168), (57.5, 188), (51, 211), (45, 225.5), (41.5, 221), (45.5, 200), (49, 184)]],
    },
    "bauch-gerade": {
        "front": [_rrect(88.5, 128, 98.4, 144.5),
                  _rrect(88, 147, 98.4, 163.5),
                  _rrect(87.8, 166, 98.4, 182.5),
                  [(88.5, 185.5), (98.4, 185.5, 1), (98.4, 215, 1), (95, 213), (91, 204), (88.5, 193)]],
    },
    "bauch-seitlich": {
        "front": [[(80, 144.5), (86.2, 146, 1), (86.2, 164), (86, 180), (85.2, 194, 1), (79, 199),
                   (72.5, 195), (71, 178), (72.8, 160), (74, 149)]],
    },
    "hueftbeuger": {
        "front": [[(76.5, 202.5), (84.5, 199.5), (89.5, 210), (89, 224), (83.5, 229), (78, 222), (74.5, 211)]],
    },
    "gesaess-seite": {
        "front": [[(65, 203), (71.5, 202), (73, 213), (71, 225), (66, 227.5), (62.5, 215)]],
        "back": [[(69, 188), (86, 191), (88.5, 199.5), (77, 205.5), (65.5, 212), (64, 199)]],
    },
    "quadrizeps": {
        "front": [[(65.5, 229.5), (73, 231.5, 1), (76.6, 262), (78.6, 296, 1), (75, 306.5), (69.5, 303),
                   (64.5, 284), (62.3, 256), (62.6, 240)],
                  [(74.8, 231.5, 1), (84, 231, 1), (88.2, 258), (87.2, 284), (82.6, 300.5), (80.4, 297, 1),
                   (78.4, 262)],
                  [(89.3, 278), (92.4, 292), (91.4, 309), (85, 314), (81.5, 306), (85.6, 293)]],
    },
    "adduktoren": {
        "front": [[(86, 231.5, 1), (98.2, 237.5), (96.2, 258), (91.4, 276), (89.5, 268), (89.8, 252)]],
    },
    "schienbein": {
        "front": [[(72.5, 331), (79, 329.5), (82, 350), (82, 378), (80.8, 395), (77.5, 393.5),
                   (74.5, 370), (71.2, 348)]],
    },
    "waden": {
        "front": [[(86.5, 329), (92.5, 333), (94.8, 350), (92.4, 370), (88, 380), (85.2, 360), (85, 340)],
                  [(69.3, 333), (71, 340), (70.6, 356), (72.2, 374), (68.6, 363), (67, 347)]],
        "back": [[(70.5, 322), (78, 319.5), (82, 338), (80.5, 361), (74.5, 366), (68.5, 350), (67.5, 334)],
                 [(84, 319.5), (92, 322), (95, 340), (92, 364), (86.5, 368), (83.5, 350), (83.5, 334)],
                 [(74, 370), (80.5, 372), (86, 372), (90.5, 370), (87.5, 386), (83.5, 394), (79.5, 386)]],
    },
    "beckenboden": {
        "front": [[(96.6, 218.6), (98.6, 218, 1), (98.6, 231.5, 1), (96.2, 229.6), (94.8, 223.6)]],
    },
    "fussmuskeln": {
        "front": [[(76.5, 405), (84, 403.5), (89, 409.5), (88.4, 420.5), (81, 424.5), (75.5, 419), (74.6, 411.5)]],
        "back": [[(75.5, 423.5), (82.5, 421.5), (89.5, 423.5), (90.5, 428.6), (82.5, 430), (75, 428.6)]],
    },
    # ---------------- Rueckseite ----------------
    "oberer-ruecken": {
        "back": [[(100, 99, 1), (100, 150, 1), (95.5, 140), (89.5, 127), (81.5, 118.5), (72.5, 112.5),
                  (67, 103), (72, 91), (87, 95)]],
    },
    "latissimus": {
        "back": [[(66.8, 114.5), (74.5, 116.8), (82, 123.5), (88, 135), (93.5, 150), (89.5, 165), (84, 179),
                  (77.5, 186), (72.6, 176), (70.4, 160), (68.4, 138)]],
    },
    "unterer-ruecken": {
        "back": [[(96, 154), (98.4, 153, 1), (98.4, 208, 1), (93, 212), (89, 198), (89.8, 180), (93.5, 166)]],
    },
    "trizeps": {
        "back": [[(52.5, 126.5), (58.5, 122.5), (65.5, 129.5), (65.2, 148), (61, 160), (52, 161), (47.2, 149),
                  (47.6, 134)]],
        "front": [[(46.2, 118), (47.6, 126), (46.6, 146), (44.4, 158), (42.9, 140), (43.4, 124)]],
    },
    "gesaess": {
        "back": [[(98.4, 206, 1), (98.4, 241, 1), (92, 247.5), (80, 247.5), (70, 240.5), (66, 226),
                  (68.5, 214), (80, 207.5), (90, 204.5)]],
    },
    "beinbeuger": {
        "back": [[(67.5, 251), (78.5, 251), (81.5, 276), (79.5, 304), (74, 307), (69, 290), (66, 268)],
                 [(83, 251), (95.2, 249.5), (94, 272), (89, 306), (84, 304), (82, 278)]],
    },
}

# --------------------------------------------------------------------------
# Runde 5: neue Flaechen fuer Muskeln, die bisher keine eigene Flaeche hatten.
# Die IDs sind VORSCHLAEGE (out/review/anim_v5/muskel_ids_vorschlag.md); sie stehen noch nicht in
# data/muscle_names.json/vokabular.json.  Der Renderer kennt sie schon (Namen unten), damit die Karte sofort
# funktioniert, sobald Agent 2 sie vergibt.
# TIEF: liegen unter anderen Flaechen -> werden nur gezeichnet, wenn sie aktiv sind (gestrichelte Kontur), damit sie
# eine aktive oberflaechliche Flaeche nicht mit Grau "durchloechern".
# --------------------------------------------------------------------------
M_NEU = {
    "rotatorenmanschette-aussen": {   # Supraspinatus, Infraspinatus, Teres minor (Schulterblatt-Rueckseite)
        "back": [[(75.5, 93), (88.5, 96.5), (89.5, 101.5), (76.5, 100.5), (72.8, 97)],
                 [(75, 104.5), (88.6, 106.5), (91.6, 117.5), (87, 129.5), (78.8, 127.5), (72.6, 117)]],
    },
    "rotatorenmanschette-innen": {    # Subscapularis (vorn, tief unter Brust/Achsel)
        "front": [[(61.2, 100.5), (66, 98.5), (69.4, 106), (68.4, 116.5), (64.4, 119.5), (60.4, 112)]],
    },
    "hueftrotatoren": {               # Piriformis, Gemelli, Obturatorii, Quadratus femoris (tief unter dem Gesaess)
        # R6: hoeher (Gesaessmitte) und schraeg, Linie Sakrum -> Trochanter major
        "back": [[(96.5, 205), (88, 205), (79, 207.5), (70.5, 212), (66.5, 217.5), (70, 221.5), (78, 217.5),
                  (87.5, 213.5), (96.5, 212.5)]],
    },
    "beckenboden": {
        "front": [[(96.6, 218.6), (98.6, 218, 1), (98.6, 231.5, 1), (96.2, 229.6), (94.8, 223.6)]],
    },
    "fussmuskeln": {
        "front": [[(76.5, 405), (84, 403.5), (89, 409.5), (88.4, 420.5), (81, 424.5), (75.5, 419), (74.6, 411.5)]],
        "back": [[(75.5, 423.5), (82.5, 421.5), (89.5, 423.5), (90.5, 428.6), (82.5, 430), (75, 428.6)]],
    },
    # ---------------- Rueckseite ----------------
    "oberer-ruecken": {
        "back": [[(100, 99, 1), (100, 150, 1), (95.5, 140), (89.5, 127), (81.5, 118.5), (72.5, 112.5),
                  (67, 103), (72, 91), (87, 95)]],
    },
    "latissimus": {
        "back": [[(66.8, 114.5), (74.5, 116.8), (82, 123.5), (88, 135), (93.5, 150), (89.5, 165), (84, 179),
                  (77.5, 186), (72.6, 176), (70.4, 160), (68.4, 138)]],
    },
    "unterer-ruecken": {
        "back": [[(96, 154), (98.4, 153, 1), (98.4, 208, 1), (93, 212), (89, 198), (89.8, 180), (93.5, 166)]],
    },
    "trizeps": {
        "back": [[(52.5, 126.5), (58.5, 122.5), (65.5, 129.5), (65.2, 148), (61, 160), (52, 161), (47.2, 149),
                  (47.6, 134)]],
        "front": [[(46.2, 118), (47.6, 126), (46.6, 146), (44.4, 158), (42.9, 140), (43.4, 124)]],
    },
    "gesaess": {
        "back": [[(98.4, 206, 1), (98.4, 241, 1), (92, 247.5), (80, 247.5), (70, 240.5), (66, 226),
                  (68.5, 214), (80, 207.5), (90, 204.5)]],
    },
    "beinbeuger": {
        "back": [[(67.5, 251), (78.5, 251), (81.5, 276), (79.5, 304), (74, 307), (69, 290), (66, 268)],
                 [(83, 251), (95.2, 249.5), (94, 272), (89, 306), (84, 304), (82, 278)]],
    },
}

# --------------------------------------------------------------------------
# Runde 5: neue Flaechen fuer Muskeln, die bisher keine eigene Flaeche hatten.
# Die IDs sind VORSCHLAEGE (out/review/anim_v5/muskel_ids_vorschlag.md); sie stehen noch nicht in
# data/muscle_names.json/vokabular.json.  Der Renderer kennt sie schon (Namen unten), damit die Karte sofort
# funktioniert, sobald Agent 2 sie vergibt.
# TIEF: liegen unter anderen Flaechen -> werden nur gezeichnet, wenn sie aktiv sind (gestrichelte Kontur), damit sie
# eine aktive oberflaechliche Flaeche nicht mit Grau "durchloechern".
# --------------------------------------------------------------------------
M_NEU = {
    "rotatorenmanschette-aussen": {   # Supraspinatus, Infraspinatus, Teres minor (Schulterblatt-Rueckseite)
        "back": [[(75.5, 93), (88.5, 96.5), (89.5, 101.5), (76.5, 100.5), (72.8, 97)],
                 [(75, 104.5), (88.6, 106.5), (91.6, 117.5), (87, 129.5), (78.8, 127.5), (72.6, 117)]],
    },
    "rotatorenmanschette-innen": {    # Subscapularis (vorn, tief unter Brust/Achsel)
        "front": [[(61.2, 100.5), (66, 98.5), (69.4, 106), (68.4, 116.5), (64.4, 119.5), (60.4, 112)]],
    },
    "hueftrotatoren": {               # Piriformis, Gemelli, Obturatorii, Quadratus femoris (tief unter dem Gesaess)
        "back": [[(97.5, 222.5), (89, 221.5), (78, 223.5), (67.5, 228.5), (68.4, 234.5), (78.6, 231),
                  (89.4, 229.5), (97.5, 230)]],
    },
    "beckenboden": {                  # ersetzt den alten Keil: Raute im Damm, vorn und hinten
        "front": [[(98.6, 222, 1), (94.6, 227.5), (95.8, 234.5), (98.6, 238.5, 1)]],
        "back": [[(98.6, 236, 1), (95, 241), (96, 247.5), (98.6, 250, 1)]],
    },
    "bauch-tief": {                   # Transversus abdominis (tief, unterer Bauch) - R6: quer (horizontal)
        "front": [[(73.5, 187), (85, 185), (98.6, 184.5, 1), (98.6, 199, 1), (85, 199.5), (74.6, 198), (72.6, 192)]],
    },
    "zwerchfell": {                   # Diaphragma (tief, unter dem Rippenbogen)
        "front": [[(98.6, 117.5, 1), (90, 120.6), (82, 125.8), (75.2, 132.6), (73, 139.4), (77.4, 139.4),
                   (84.2, 132.4), (91, 127.8), (98.6, 125.4, 1)]],
    },
    "halsbeuger": {                   # Sternocleidomastoideus + tiefe Halsbeuger (vorn am Hals)
        "front": [[(89.4, 43), (92.6, 42.6), (98, 60.5), (98.6, 66, 1), (95.2, 66), (90, 51)]],
    },
    "wadenbeinmuskeln": {             # Peroneus longus/brevis (seitlich am Unterschenkel, Eversion)
        "front": [[(68.8, 352), (71.4, 353), (73, 372), (72.6, 392), (70.4, 393), (68.4, 372)]],
    },
}
# UEBERLAGERT: liegt auf anderen Flaechen -> nur zeichnen, wenn aktiv.  TIEF: anatomisch tief -> Legende "(tief)".
UEBERLAGERT = {"rotatorenmanschette-aussen", "rotatorenmanschette-innen", "hueftrotatoren", "beckenboden",
               "bauch-tief", "zwerchfell", "wadenbeinmuskeln"}
TIEF = {"rotatorenmanschette-aussen", "rotatorenmanschette-innen", "hueftrotatoren", "beckenboden", "bauch-tief", "zwerchfell"}
NAMEN_VORSCHLAG = {
    "rotatorenmanschette-aussen": {"name": "Rotatorenmanschette außen", "kurz": "Rotatoren außen",
                                   "latein": "Supraspinatus, Infraspinatus, Teres minor"},
    "rotatorenmanschette-innen": {"name": "Rotatorenmanschette innen", "kurz": "Rotatoren innen",
                                  "latein": "Subscapularis"},
    "hueftrotatoren": {"name": "Hüftrotatoren", "kurz": "Hüftrotatoren",
                       "latein": "Piriformis, Gemelli, Obturatorii, Quadratus femoris"},
    "bauch-tief": {"name": "Querer Bauchmuskel", "kurz": "Querer Bauch", "latein": "Transversus abdominis"},
    "zwerchfell": {"name": "Zwerchfell", "kurz": "Zwerchfell", "latein": "Diaphragma"},
    "halsbeuger": {"name": "Halsbeuger", "kurz": "Halsbeuger", "latein": "Sternocleidomastoideus, Longus colli/capitis"},
    "wadenbeinmuskeln": {"name": "Wadenbeinmuskeln", "kurz": "Wadenbein", "latein": "Peroneus longus/brevis"},
}
for _k, _v in M_NEU.items():
    M[_k] = _v                      # beckenboden: neue, saubere Form ersetzt den Keil

# Dehnung: Gruen mit weisser Schraffur (zweites Merkmal neben der Farbe -> auch bei Farbsehschwaeche eindeutig)
DEHN_MUSTER_ID = "ffDehnung"


def dehn_pattern(pid=DEHN_MUSTER_ID, scale=1.0):
    s = 5.0 * scale
    return (f'<pattern id="{pid}" patternUnits="userSpaceOnUse" width="{fmt(s)}" height="{fmt(s)}" '
            f'patternTransform="rotate(45)"><rect width="{fmt(s)}" height="{fmt(s)}" fill="{STRETCH}"/>'
            f'<rect width="{fmt(s * 0.34)}" height="{fmt(s)}" fill="#FFFFFF" fill-opacity="0.55"/></pattern>')


# Feine Detaillinien (nur Kontur, keine Flaeche) fuer etwas mehr Anatomie
DETAIL_FRONT = []
DETAIL_BACK = [
    # Wirbelsaeulenlinie
    ("M100 98 L100 240", None),
]

ORDER = list(M.keys())


def _load_names():
    p = os.path.join(PROJECT, "data", "muscle_names.json")
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except OSError:
        return {}


def known_ids():
    return set(M.keys())


def _paths_for(view):
    """[(muscle_id, path_d)] fuer eine Ansicht, beide Seiten."""
    out = []
    for mid in ORDER:
        for poly in M[mid].get(view, []):
            out.append((mid, smooth_path(poly)))
            out.append((mid, smooth_path(mirror(poly, CX))))
    return out


def _base(stroke_w):
    """Silhouette: erst alle Formen mit dicker Kontur, dann gefuellt -> Vereinigungsumriss."""
    torso = TORSO_HALF + [(2 * CX - x, y) for (x, y) in reversed(TORSO_HALF[1:])]
    shapes = [
        smooth_path(torso),
        smooth_path(NECK),
        smooth_path(ARM), smooth_path(mirror(ARM, CX)),
        smooth_path(LEG), smooth_path(mirror(LEG, CX)),
    ]
    head = f'<ellipse cx="100" cy="27" rx="15.5" ry="19.5"/>'
    d = "".join(f'<path d="{s}"/>' for s in shapes)
    return (f'<g fill="none" stroke="{CONTOUR}" stroke-width="{fmt(stroke_w * 2)}" stroke-linejoin="round">{head}{d}</g>'
            f'<g fill="{BODY_BASE}">{head}{d}</g>')


def zeichen_muskeln(muscles):
    """Zeichensicht wie web/render/src/muskeln.ts zeichenMuskeln(): bei art = dehnung zaehlen mitgedehnte Nebenmuskeln
    (`gedehnt` aus muscles.json) wie gedehnte Hauptmuskeln (gruen schraffiert); blau bleiben nur arbeitende/stabilisierende."""
    m = dict(muscles or {})
    if m.get("art") != "dehnung":
        return m
    gd = set(m.get("gedehnt") or [])
    sec = list(m.get("secondary", []) or [])
    mit = [x for x in sec if x in gd]
    if not mit:
        return m
    m["primary"] = list(m.get("primary", []) or []) + [x for x in mit if x not in (m.get("primary") or [])]
    m["secondary"] = [x for x in sec if x not in mit]
    return m


def _fill(mid, primary, secondary, art):
    if mid in primary:
        return f"url(#{DEHN_MUSTER_ID})" if art == "dehnung" else PRIMARY
    return SECONDARY if mid in secondary else None


def _view_svg(view, primary, secondary, stroke_w, label=None, label_color="#6B7280", art=None, base_only=False):
    """base_only=True: Basiskarte fuer die Laufzeit (FitFig.colorMap) - tiefe Flaechen unsichtbar angelegt."""
    parts = [_base(stroke_w)]
    if view == "front":
        parts.append(f'<g fill="none" stroke="{CONTOUR}" stroke-width="{fmt(stroke_w * 0.8)}">'
                     f'<path d="{smooth_path(KNEECAP)}"/><path d="{smooth_path(mirror(KNEECAP, CX))}"/></g>')
    parts.append(f'<g stroke="{CONTOUR}" stroke-width="{fmt(stroke_w)}" stroke-linejoin="round">')
    deep = []
    for mid, d in _paths_for(view):
        fill = _fill(mid, primary, secondary, art)
        if mid in UEBERLAGERT:
            if base_only:
                deep.append(f'<path data-m="{mid}" data-tief="1" fill="none" stroke="none" visibility="hidden" d="{d}"/>')
            elif fill:
                deep.append(f'<path data-m="{mid}" data-tief="1" fill="{fill}" stroke="#374151" '
                            f'stroke-width="{fmt(stroke_w * 1.1)}" stroke-dasharray="{fmt(stroke_w * 2.6)} '
                            f'{fmt(stroke_w * 1.6)}" d="{d}"/>')
            continue
        parts.append(f'<path data-m="{mid}" fill="{fill or INACTIVE}" d="{d}"/>')
    parts += deep
    parts.append("</g>")
    if view == "back":
        parts.append(f'<path d="M100 99 L100 156" stroke="{CONTOUR}" stroke-width="{fmt(stroke_w)}" fill="none"/>')
    if label:
        parts.append(f'<text x="100" y="452" text-anchor="middle" font-family="Inter,Arial,sans-serif" '
                     f'font-size="13" fill="{label_color}">{label}</text>')
    return "".join(parts)


def _views_with(ids):
    v = set()
    for m in ids:
        for k in M.get(m, {}):
            v.add(k)
    return v


def render_musclemap(muscles, compact=False, labels=False, stroke_width=None, size=None, title=None,
                     legend=False, legend_color="#374151", legend_pos="bottom", legend_size=17, short=False,
                     base_only=False):
    """muscles: {"primary": [...], "secondary": [...], "art": ..., "gedehnt": [...]} -> SVG-String.

    compact=False: Vorder- + Rueckansicht nebeneinander.
    compact=True : nur die Ansicht mit den Hauptmuskeln (bei Gleichstand beide)
                   und dickere Konturen -> fuer 64-px-Thumbnails.
    """
    muscles = zeichen_muskeln(muscles)
    primary = set(muscles.get("primary", []) or [])
    secondary = set(muscles.get("secondary", []) or []) - primary
    art = muscles.get("art")
    unknown = (primary | secondary) - set(M)
    if unknown:
        raise ValueError(f"Unbekannte Muskel-IDs: {sorted(unknown)}")

    views = ["front", "back"]
    if compact:
        def score(view):
            return (sum(2 for m in primary if view in M[m] and not (len(M[m]) == 2 and _minor(m, view)))
                    + sum(1 for m in secondary if view in M[m] and not _minor(m, view)))
        sf, sb = score("front"), score("back")
        if sf > sb:
            views = ["front"]
        elif sb > sf:
            views = ["back"]
    sw = stroke_width or (1.6 if compact else 0.8)
    gap = 20
    w = len(views) * VIEW_W + (len(views) - 1) * gap
    h = VIEW_H + (18 if labels else 0) + 6
    names = {"front": "vorne", "back": "hinten"}
    body = []
    for i, v in enumerate(views):
        body.append(f'<g transform="translate({i * (VIEW_W + gap)} 2)">'
                    + _view_svg(v, primary, secondary, sw, names[v] if labels else None, art=art,
                                base_only=base_only) + "</g>")
    vb = (0, 0, w, h)
    if legend:
        names = dict(NAMEN_VORSCHLAG, **_load_names())
        pcol = f"url(#{DEHN_MUSTER_ID})" if art == "dehnung" else PRIMARY
        rows = [(m, pcol) for m in muscles.get("primary", [])] + \
               [(m, SECONDARY) for m in muscles.get("secondary", []) if m not in primary]
        key = "kurz" if short else "name"
        names = {m: {"name": v.get(key, v.get("name", m)) + (" (tief)" if m in TIEF else "")} for m, v in names.items()}
        fs = legend_size
        step = fs * 1.5
        if legend_pos == "right":
            lx, ly = w + 24, max(30, h / 2 - step * len(rows) / 2 + fs * 0.4)
            maxlen = max([len(names.get(m, {}).get("name", m)) for m, _ in rows] + [4])
            for mid, col in rows:
                nm = names.get(mid, {}).get("name", mid)
                body.append(f'<circle cx="{fmt(lx + fs * 0.4)}" cy="{fmt(ly - fs * 0.35)}" r="{fmt(fs * 0.4)}" fill="{col}"/>'
                            f'<text x="{fmt(lx + fs * 1.3)}" y="{fmt(ly)}" font-family="Inter,Arial,sans-serif" '
                            f'font-size="{fs}" fill="{legend_color}">{nm}</text>')
                ly += step
            w = lx + fs * 1.3 + maxlen * fs * 0.62 + 12
        else:
            maxlen = max([len(names.get(m, {}).get("name", m)) for m, _ in rows] + [4])
            block = fs * 1.3 + maxlen * fs * 0.55
            lx = max(4, (w - block) / 2)
            ly = h + fs * 0.6
            for mid, col in rows:
                nm = names.get(mid, {}).get("name", mid)
                body.append(f'<circle cx="{fmt(lx + fs * 0.4)}" cy="{fmt(ly)}" r="{fmt(fs * 0.4)}" fill="{col}"/>'
                            f'<text x="{fmt(lx + fs * 1.3)}" y="{fmt(ly + fs * 0.36)}" font-family="Inter,Arial,sans-serif" '
                            f'font-size="{fs}" fill="{legend_color}">{nm}</text>')
                ly += step
            h = ly
        vb = (0, 0, w, h)
    if compact and len(views) == 1:
        vb = _square_crop(views[0], primary | secondary)
    attrs = f'width="{size[0]}" height="{size[1]}" ' if size else ""
    t = f"<title>{title}</title>" if title else ""
    defs = f"<defs>{dehn_pattern()}</defs>"
    return (f'<svg xmlns="http://www.w3.org/2000/svg" {attrs}viewBox="{" ".join(fmt(v) for v in vb)}">{t}{defs}'
            + "".join(body) + "</svg>")


def _square_crop(view, active, min_h=250):
    """Quadratischer Ausschnitt um die aktiven Muskeln (fuer 64-px-Thumbnails)."""
    ys = [p[1] for m in active for poly in M[m].get(view, []) for p in poly]
    if not ys:
        return (-(VIEW_H - VIEW_W) / 2, 0, VIEW_H, VIEW_H + 6)
    lo, hi = min(ys) - 14, max(ys) + 14
    hgt = max(min_h, hi - lo)
    c = (lo + hi) / 2
    y0 = min(max(c - hgt / 2, 0), VIEW_H + 6 - hgt)
    return (CX - hgt / 2, y0 + 2, hgt, hgt)


# Flaechen, die auf einer Ansicht nur als schmale Andeutung erscheinen
_MINOR = {("nacken-trapez", "front"), ("waden", "front"), ("gesaess-seite", "front"), ("fussmuskeln", "back"),
          ("unterarme", "back"), ("schulter-seite", "back")}


def _minor(mid, view):
    return (mid, view) in _MINOR


def muscles_for_exercise(ex_id):
    """Haupt-/Nebenmuskeln: data/muscles.json (Agent 2) > exercises.json muscles_hint > Posen-Datei."""
    p = os.path.join(PROJECT, "data", "muscles.json")
    if os.path.exists(p):
        data = load_json(p)
        entry = None
        if isinstance(data, dict):
            inner = data.get("exercises", data)
            if isinstance(inner, dict):
                entry = inner.get(ex_id)
            else:
                data = inner
        if entry is None and isinstance(data, list):
            entry = next((e for e in data if e.get("id") == ex_id), None)
        if entry:
            return {"primary": entry.get("primary") or entry.get("hauptmuskeln", []),
                    "secondary": entry.get("secondary") or entry.get("nebenmuskeln", []),
                    "art": entry.get("art"), "gedehnt": entry.get("gedehnt", [])}
    pe = os.path.join(PROJECT, "data", "exercises.json")
    if os.path.exists(pe):
        data = load_json(pe)
        data = data.get("exercises", data) if isinstance(data, dict) else data
        entry = next((e for e in data if e.get("id") == ex_id), None) if isinstance(data, list) else data.get(ex_id)
        if entry and entry.get("muscles_hint"):
            return {"primary": entry["muscles_hint"].get("primary", []),
                    "secondary": entry["muscles_hint"].get("secondary", [])}
    pp = os.path.join(PROJECT, "data", "poses", f"{ex_id}.json")
    if os.path.exists(pp) and load_json(pp).get("muscles"):
        return load_json(pp)["muscles"]
    raise KeyError(f"Keine Muskeldaten fuer {ex_id}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--primary", nargs="*", default=[])
    ap.add_argument("--secondary", nargs="*", default=[])
    ap.add_argument("--exercise")
    ap.add_argument("--compact", action="store_true")
    ap.add_argument("--art", choices=["kraft", "dehnung", "cardio", "stabilisation"])
    ap.add_argument("--gedehnt", nargs="*", default=[], help="mitgedehnte Nebenmuskeln (nur mit --art dehnung)")
    ap.add_argument("--labels", action="store_true")
    ap.add_argument("-o", "--out")
    a = ap.parse_args()
    mus = muscles_for_exercise(a.exercise) if a.exercise else {"primary": a.primary, "secondary": a.secondary,
                                                                 "art": a.art, "gedehnt": a.gedehnt}
    svg = render_musclemap(mus, compact=a.compact, labels=a.labels)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(svg)
    else:
        sys.stdout.write(svg)


if __name__ == "__main__":
    main()
