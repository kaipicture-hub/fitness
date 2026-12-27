#!/usr/bin/env python3
"""Parametrische 2D-Bewegungsfigur fuer Uebungs-Lernclips.

    python3 render/figure.py data/poses/liegestuetz.json -o out/x      # -> x.svg, x_start.svg, x_ende.svg
    python3 render/figure.py data/poses/liegestuetz.json --check        # nur pruefen

Koordinaten (Posen-Datei): Zentimeter, x nach rechts, y nach OBEN, Boden y = 0.
Die Figur blickt (Seitenansicht) nach rechts; "facing": "left" spiegelt nur die Darstellung.
Seitenansicht: Suffix _l = linke Koerperseite = dem Betrachter zugewandt (hell),
               Suffix _r = rechte Seite = abgewandt (dunkler, leicht versetzt).
Details: data/poses/FORMAT.md
"""
import argparse
import copy
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from svgutil import (PRIMARY, SECONDARY, CONTOUR, EQUIP, smooth_path, fmt,  # noqa: E402
                     load_json, PROJECT, STRETCH, STRETCH_FAR)

# --------------------------------------------------------------------------
# Stil
# --------------------------------------------------------------------------
FIG_NEAR = "#C9CED6"
FIG_FAR = "#A9B0BA"
LINE_NEAR = CONTOUR
LINE_FAR = "#8C949F"
PRIMARY_FAR = "#B8302D"
SECONDARY_FAR = "#1A6DB5"
EQUIP_LIGHT = "#6B7280"
EQUIP_DARK = "#374151"
EQUIP_EDGE = "#9AA1AB"
FLOOR_COL = "#B9BFC8"
HINT_COL = "#F59E0B"
FAR_OFFSET = (1.6, 1.6)        # Weltversatz (cm) der abgewandten Gliedmassen -> Tiefenwirkung
FPS = 30
CAM_YAW = -0.37                 # sin(~22 Grad), Kamera leicht von vorn: leichte 3/4-Kamera fuer seitlich abgespreizte Arme (abd_*)
UA_LEN, FA_LEN = 31.0, 27.0     # Oberarm / Unterarm (cm)

# --------------------------------------------------------------------------
# Gelenke
# --------------------------------------------------------------------------
SIDE_JOINTS = ["shoulder", "elbow", "wrist", "hip", "knee", "ankle", "abd_uarm", "abd_farm", "flex_thigh"]
LIMITS = {
    "side": {"trunk": (-125, 180), "spine": (-30, 65), "neck": (-45, 60), "shoulder": (-70, 185),
             "elbow": (0, 150), "wrist": (-90, 90), "hip": (-35, 140), "knee": (0, 155),
             "ankle": (-55, 35), "abd_uarm": (-20, 85), "abd_farm": (-20, 85), "flex_thigh": (0, 0)},
    "front": {"trunk": (-35, 35), "spine": (-35, 35), "neck": (-40, 40), "shoulder": (-15, 185),
              "elbow": (-20, 150), "wrist": (-60, 60), "hip": (-25, 70), "knee": (-25, 130),
              "ankle": (-30, 30), "abd_uarm": (-20, 85), "abd_farm": (-20, 85), "flex_thigh": (-30, 140)},
}
NEUTRAL = {"root": [0.0, 94.0], "trunk": 0.0, "spine": 0.0, "neck": 0.0}
for _j in SIDE_JOINTS:
    for _s in "lr":
        NEUTRAL[f"{_j}_{_s}"] = 0.0
FRONT_NEUTRAL_EXTRA = {"shoulder_l": 6.0, "shoulder_r": 6.0, "hip_l": 4.0, "hip_r": 4.0,
                       "elbow_l": 8.0, "elbow_r": 8.0}


LIMITS["back"] = LIMITS["front"]


def limit_of(view, name):
    base = name.rsplit("_", 1)[0] if name.endswith(("_l", "_r")) else name
    return LIMITS[view].get(base)


# --------------------------------------------------------------------------
# Formen (lokale Koordinaten in cm: y entlang des Segments ab proximalem Gelenk,
# x = Vorderseite (anterior); Fuss: x = Fussruecken)
# --------------------------------------------------------------------------
S = 1  # Eckpunkt-Markierung

SIDE_SHAPES = {
    "torso_lo": {
        "outline": [(2, -9), (7.6, -5.2), (10.2, 1.5), (11.4, 9.5), (11.4, 17.5), (11.0, 25),
                    (-9.6, 25.5), (-9.2, 19), (-9.6, 12.5), (-11.8, 7), (-14.2, 1), (-14, -4.6),
                    (-10.8, -8.8), (-4.5, -10.2)],
        "muscles": [
            ("bauch-gerade", [(5.6, -1), (14, -1), (14, 27), (5.8, 27), (5.2, 12)]),
            ("bauch-seitlich", [(-1.5, 7), (3.8, 4.5), (4, 15), (3.8, 26), (-3.4, 26), (-4.2, 15)]),
            ("hueftbeuger", [(1.5, -11), (13, -9), (12, -2.2), (5.6, -0.6), (2.6, -4)]),
            ("gesaess", [(-16, -13), (-3.2, -12.5), (-3.6, -3), (-6, 4.6), (-12.4, 8.4), (-16, 4)]),
            ("gesaess-seite", [(-10.6, 8.2), (-5.4, 5.6), (-0.6, 6.5), (-1.8, 12), (-9, 12.6)]),
            ("unterer-ruecken", [(-16, 10.4), (-8.6, 13.6), (-6.8, 27), (-16, 27)]),
            ("beckenboden", [(-5.4, -12), (3.4, -12), (2.4, -7.4), (-4.6, -8.2)]),
        ],
    },
    "torso_up": {
        "outline": [(10.6, -4), (12.2, 5), (13.6, 12), (14, 18), (12.4, 24), (9, 28.8), (3.8, 31.4),
                    (-3.6, 32.6), (-8.4, 30), (-11, 23.5), (-11.2, 14), (-10.2, 4), (-9.8, -4)],
        "muscles": [
            ("brust", [(5, 11.6), (15.5, 10.4), (15.5, 27), (8, 29.8), (4, 24.4)]),
            ("saegemuskel", [(1.4, 6.4), (6.4, 5.4), (6.8, 9.6), (4, 12.6), (1, 11.6)]),
            ("bauch-gerade", [(7.2, -6), (15, -6), (15, 9.4), (8.4, 10.4), (7.6, 2)]),
            ("bauch-seitlich", [(-1, -6), (6, -6), (6.4, 3.6), (1.4, 5.4), (-1.4, 2)]),
            ("latissimus", [(-11.5, -1), (-3.4, -0.4), (1, 5.6), (1.4, 13.6), (-2.2, 19.4), (-8, 18.8),
                            (-11.5, 10)]),
            ("oberer-ruecken", [(-12, 18.6), (-6, 19.8), (-3.6, 25.4), (-6.6, 29.6), (-12, 27.4)]),
            ("nacken-trapez", [(-12, 28), (-6.4, 30.6), (-1.6, 34), (-6, 36), (-12, 33)]),
        ],
    },
    "neck": {
        "outline": [(-4.4, -2), (4.2, -1), (4.3, 10), (-4.3, 10.5)],
        "muscles": [("nacken-trapez", [(-6, -3), (-1.2, -3), (-1.8, 5.5), (-6, 7)])],
    },
    "head": {
        "outline": [(2.6, -0.4), (6.4, 0.2), (8.9, 2.6), (9.5, 5.2), (10.1, 7.3), (11.8, 9.6), (10.5, 11.1),
                    (10.8, 13.6), (10.2, 16.6), (8.2, 20.2), (4.2, 22.8), (-1, 23.4), (-5.6, 21.8),
                    (-8.8, 18.4), (-10.2, 13.6), (-9.6, 8.6), (-7.2, 4.4), (-3.6, 1.2), (0, -0.4)],
        "muscles": [],
        "details": ["M-0.4 9 C-0.8 7.2 -3.6 7.2 -3.8 9.9 C-4 12.6 -1.2 13.8 -0.4 12.2"],
    },
    "uarm": {
        "outline": [(0, -6.6), (5, -4.6), (6.5, 1), (5.9, 8), (5.3, 14), (4.6, 21), (3.7, 27), (2.6, 31),
                    (-1, 32.5), (-3.8, 30.2), (-4.7, 24), (-5.3, 15), (-6, 7), (-6.2, 0), (-4.5, -4.8)],
        "muscles": [
            ("schulter-vorne", [(1.2, -9), (9, -8), (9, 3.5), (5.4, 9), (0.6, 12)]),
            ("schulter-seite", [(-2, -9), (1.2, -9), (0.6, 12), (-0.8, 12), (-2.4, 3)]),
            ("schulter-hinten", [(-9, -8), (-2, -9), (-2.4, 3), (-0.8, 12), (-5.4, 9), (-9, 3.5)]),
            ("bizeps", [(1.6, 12.4), (8, 10.6), (8, 27.6), (2.6, 28), (0.9, 20)]),
            ("trizeps", [(-0.9, 13), (-8, 10), (-8, 28), (-2.6, 30), (-1.2, 21)]),
        ],
    },
    "farm": {
        "outline": [(3, -3), (4.3, 2), (4.6, 8), (3.6, 15), (2.5, 22), (2.2, 26.6), (-2.2, 27),
                    (-2.6, 22), (-3.6, 12), (-4.4, 4), (-3.8, -2), (0, -4)],
        "muscles": [("unterarme", [(-6, 0.4), (6, 0.4), (6, 17), (1, 19.5), (-6, 17)])],
    },
    "hand_fist": {
        "outline": [(2.8, -1), (3.8, 3.2), (4.2, 7.2), (3, 10.4), (0, 11.4), (-2.8, 10.4), (-3.6, 6.4),
                    (-3.4, 2.2), (-2.6, -0.6)],
        "muscles": [],
        "details": ["M3.4 2.6 C2 5.6 0.4 6.8 -1.6 7.2", "M2.6 9.4 C1 8.4 -0.6 8.6 -2 9.4"],
    },
    "hand_flat": {
        "outline": [(1.9, -1), (2.4, 5), (2.0, 9.5), (1.4, 14), (0.7, 17.6), (-0.5, 18.4), (-1.6, 15),
                    (-2.0, 10), (-2.2, 5), (-2.3, 1.2), (-1.5, -1.2)],
        "muscles": [],
        "details": ["M1.8 2.2 C2.9 5.4 2.6 8.2 1.2 10.4"],
    },
    "thigh": {
        "outline": [(7.5, -4), (8.6, 4), (8.3, 14), (7.1, 25), (5.8, 34), (5.4, 41), (4.1, 45.5), (0, 46.5),
                    (-4.5, 45), (-5.5, 40), (-6.6, 32), (-7.8, 22), (-8.6, 10), (-8.4, 1), (-5.5, -6),
                    (0, -8)],
        "muscles": [
            ("quadrizeps", [(1.4, 1.5), (10, -3), (10, 41), (4, 41.5), (1.8, 30), (0.7, 15)]),
            ("beinbeuger", [(-1.8, 11), (-10, 4), (-10, 41), (-4.2, 41), (-2.2, 28)]),
            ("adduktoren", [(-1.5, 1.4), (0.8, 0.8), (0.6, 13), (-0.4, 24), (-1.6, 13)]),
        ],
    },
    "shin": {
        "outline": [(4.6, -3), (4.7, 6), (4.2, 18), (3.4, 30), (2.6, 40), (2.7, 44), (-2.6, 45),
                    (-3.2, 40), (-4.2, 31), (-6, 22), (-6.9, 12), (-6.2, 4), (-4.8, -2.5), (0, -4.6)],
        "muscles": [
            ("waden", [(-0.6, 2), (-9, 0), (-9, 30), (-2.6, 34.5), (-1.1, 20)]),
            ("schienbein", [(1, 4), (6, 3), (6, 34), (2.1, 37), (0.6, 20)]),
        ],
    },
    "foot": {
        "outline": [(3.8, -2.5), (3.2, 3), (0.6, 9), (-3, 15), (-5.4, 19.2), (-7, 20), (-8, 18.5),
                    (-8.2, 10), (-8.3, 2), (-8, -3.5), (-6.5, -5.8), (-3.5, -6), (0, -4.6)],
        "muscles": [("fussmuskeln", [(-9.5, -2), (-5.4, -1.4), (-4.6, 7), (-5.6, 15.5), (-9.5, 16.5)])],
    },
}

FRONT_SHAPES = {
    "torso_lo": {
        "outline": [(0, -8.5, S), (7, -6.5), (13.5, -3.4), (16.8, 1.5), (16.4, 8), (14.6, 15), (14, 22),
                    (14.2, 27), (-14.2, 27), (-14, 22), (-14.6, 15), (-16.4, 8), (-16.8, 1.5),
                    (-13.5, -3.4), (-7, -6.5)],
        "muscles": [
            ("bauch-gerade", [(0.5, -3), (5.6, -1.5), (5.8, 27.5), (0.5, 27.5)]),
            ("bauch-gerade", [(-0.5, -3), (-5.6, -1.5), (-5.8, 27.5), (-0.5, 27.5)]),
            ("bauch-seitlich", [(6.8, 5), (13.2, 8.5), (14, 27.5), (6.9, 27.5)]),
            ("bauch-seitlich", [(-6.8, 5), (-13.2, 8.5), (-14, 27.5), (-6.9, 27.5)]),
            ("hueftbeuger", [(4.6, -6.6), (9.6, -3.6), (11.4, 3.6), (6.2, 3)]),
            ("hueftbeuger", [(-4.6, -6.6), (-9.6, -3.6), (-11.4, 3.6), (-6.2, 3)]),
            ("gesaess-seite", [(12.6, -2), (18, -1), (17.4, 7.4), (13.4, 6)]),
            ("gesaess-seite", [(-12.6, -2), (-18, -1), (-17.4, 7.4), (-13.4, 6)]),
            ("beckenboden", [(-3.2, -10.5), (3.2, -10.5), (2.6, -5.6), (-2.6, -5.6)]),
        ],
    },
    "torso_up": {
        "outline": [(14.1, -4), (15, 6), (16.4, 13.5), (17.6, 20), (19, 25.6), (17.6, 28.8), (10.5, 31.2),
                    (5.4, 33.4), (-5.4, 33.4), (-10.5, 31.2), (-17.6, 28.8), (-19, 25.6), (-17.6, 20),
                    (-16.4, 13.5), (-15, 6), (-14.1, -4)],
        "muscles": [
            ("brust", [(0.6, 13.4), (12.4, 14.6), (15.4, 21.4), (12.6, 26.6), (0.6, 27.4)]),
            ("brust", [(-0.6, 13.4), (-12.4, 14.6), (-15.4, 21.4), (-12.6, 26.6), (-0.6, 27.4)]),
            ("bauch-gerade", [(0.5, -5), (5.8, -5), (5.6, 11.6), (0.5, 12)]),
            ("bauch-gerade", [(-0.5, -5), (-5.8, -5), (-5.6, 11.6), (-0.5, 12)]),
            ("bauch-seitlich", [(7, -5), (14.6, -5), (15, 4), (8.4, 9.6)]),
            ("bauch-seitlich", [(-7, -5), (-14.6, -5), (-15, 4), (-8.4, 9.6)]),
            ("saegemuskel", [(11.6, 5.4), (16, 6.4), (16.8, 13.6), (12.6, 12.6)]),
            ("saegemuskel", [(-11.6, 5.4), (-16, 6.4), (-16.8, 13.6), (-12.6, 12.6)]),
            ("nacken-trapez", [(4.6, 29.6), (11, 28.6), (17.6, 26.2), (18.6, 30), (10, 34), (4.6, 35)]),
            ("nacken-trapez", [(-4.6, 29.6), (-11, 28.6), (-17.6, 26.2), (-18.6, 30), (-10, 34), (-4.6, 35)]),
        ],
    },
    "neck": {"outline": [(-5, -2), (5, -2), (4.6, 10), (-4.6, 10)], "muscles": []},
    "head": {"outline": [(0, -0.4), (4.8, 1.2), (7.6, 4.6), (8.8, 8.6), (10, 9.2), (10.4, 11.6), (9.6, 13.8),
                         (9.2, 16.4), (7.8, 19.8), (4.6, 22.4), (0, 23.2), (-4.6, 22.4), (-7.8, 19.8),
                         (-9.2, 16.4), (-9.6, 13.8), (-10.4, 11.6), (-10, 9.2), (-8.8, 8.6), (-7.6, 4.6),
                         (-4.8, 1.2)],
             "muscles": [], "details": []},
    # Gliedmassen fuer die linke Seite (x = lateral); rechte Seite wird gespiegelt
    "uarm": {
        "outline": [(0, -6.8), (5.8, -4.8), (7.4, 1.6), (6.4, 10), (5.2, 20), (4.2, 29), (0, 31.4),
                    (-4.2, 29), (-4.8, 20), (-5.4, 10), (-5.8, 2), (-4.8, -4.6)],
        "muscles": [
            ("schulter-seite", [(-0.4, -9), (10, -8), (9, 9), (3.2, 13.2), (0.6, 4)]),
            ("schulter-vorne", [(-7, -8), (-0.4, -9), (0.6, 4), (3.2, 13.2), (-1.6, 11.4), (-7, 4)]),
            ("bizeps", [(-6, 13.4), (2.4, 14), (3.4, 27.4), (-4.6, 27.4)]),
            ("trizeps", [(3.8, 13.6), (8, 12), (7, 27), (4.4, 26)]),
        ],
    },
    "farm": {"outline": [(4.2, -2.4), (4.7, 6), (3.3, 18), (2.4, 26.2), (-2.4, 26.2), (-3.4, 16),
                         (-4.5, 6), (-3.8, -2.4)],
             "muscles": [("unterarme", [(-6, 0.6), (6, 0.6), (5, 18.4), (-5, 18.4)])]},
    "hand_fist": {"outline": [(3.2, -1), (4.2, 4.6), (3.6, 9.4), (0, 10.8), (-3.4, 9.6), (-4, 4.6), (-3.2, -1)],
                  "muscles": [], "details": ["M-3.6 3.4 C-2 5.4 -0.4 6.2 1.4 6"]},
    "hand_flat": {"outline": [(3.2, -1), (4, 7), (3, 15.6), (-2.6, 16.4), (-4, 7), (-3.2, -1)],
                  "muscles": []},
    "thigh": {
        "outline": [(7.6, -2.6), (8.7, 8), (7.5, 25), (6, 40), (5.2, 45), (-5.2, 45.4), (-6.2, 38),
                    (-7.2, 22), (-8.2, 6), (-7.4, -3)],
        "muscles": [
            ("quadrizeps", [(-2.4, 4), (10, 1), (8.4, 40), (-1.6, 40.4)]),
            ("quadrizeps", [(-6.4, 29), (-2, 31), (-2.2, 42.4), (-6.6, 42)]),
            ("adduktoren", [(-9, -1), (-3.2, 3.6), (-4.4, 26), (-9, 22)]),
        ],
    },
    "shin": {
        "outline": [(5.4, -2), (5.9, 8), (4.8, 20), (3.1, 38), (3.1, 43.4), (-3.1, 43.4), (-3.2, 36),
                    (-5.5, 18), (-6.1, 8), (-5, -2)],
        "muscles": [
            ("waden", [(-7, 4), (-2.6, 6), (-3.2, 25), (-7, 22)]),
            ("waden", [(4.4, 6), (7, 6), (7, 20), (3.8, 23)]),
            ("schienbein", [(0.6, 4), (4, 5), (3, 31), (1, 33)]),
        ],
    },
    "foot": {"outline": [(3.6, -1), (5.2, 3.6), (7.4, 7.2), (6.6, 8.6), (-3.2, 8.6), (-4.6, 6.6),
                         (-3.8, 2.6), (-3.4, -1)],
             "muscles": [("fussmuskeln", [(-2.8, 2.4), (4, 2.4), (6, 7), (-3.4, 7)])]},
}

def _scale_y(shape, k):
    shape["outline"] = [(p[0], p[1] * k) + tuple(p[2:]) for p in shape["outline"]]
    shape["muscles"] = [(m, [(q[0], q[1] * k) for q in pts]) for m, pts in shape["muscles"]]


for _shapes in (SIDE_SHAPES, FRONT_SHAPES):
    _scale_y(_shapes["uarm"], UA_LEN / 29.0)
    _scale_y(_shapes["farm"], FA_LEN / 26.0)


def _back_shapes():
    b = copy.deepcopy(FRONT_SHAPES)
    m = {
        "torso_up": [
            ("nacken-trapez", [(0.5, 22), (5, 31), (11, 29.4), (18.4, 27.2), (19, 30.6), (8, 35), (0.5, 35)]),
            ("nacken-trapez", [(-0.5, 22), (-5, 31), (-11, 29.4), (-18.4, 27.2), (-19, 30.6), (-8, 35), (-0.5, 35)]),
            ("oberer-ruecken", [(0.6, 4), (0.6, 21), (5, 28.6), (11.6, 26.6), (12.4, 19.4), (7, 12)]),
            ("oberer-ruecken", [(-0.6, 4), (-0.6, 21), (-5, 28.6), (-11.6, 26.6), (-12.4, 19.4), (-7, 12)]),
            ("latissimus", [(2.4, -5), (8, 11), (13.2, 19.4), (16.6, 21), (18, 12), (16, -5)]),
            ("latissimus", [(-2.4, -5), (-8, 11), (-13.2, 19.4), (-16.6, 21), (-18, 12), (-16, -5)]),
        ],
        "torso_lo": [
            ("unterer-ruecken", [(0.6, 4), (5.6, 4), (6.6, 27.5), (0.6, 27.5)]),
            ("unterer-ruecken", [(-0.6, 4), (-5.6, 4), (-6.6, 27.5), (-0.6, 27.5)]),
            ("gesaess-seite", [(7, 4.6), (15.6, 2), (18, 9), (13, 12.6), (7.4, 9)]),
            ("gesaess-seite", [(-7, 4.6), (-15.6, 2), (-18, 9), (-13, 12.6), (-7.4, 9)]),
            ("gesaess", [(0.6, -11), (0.6, 3.4), (8, 4), (17.4, 0.6), (17.6, -6), (11, -10.6)]),
            ("gesaess", [(-0.6, -11), (-0.6, 3.4), (-8, 4), (-17.4, 0.6), (-17.6, -6), (-11, -10.6)]),
        ],
        "neck": [("nacken-trapez", [(1, -3), (7, -3), (5, 8), (1, 8)]),
                 ("nacken-trapez", [(-1, -3), (-7, -3), (-5, 8), (-1, 8)])],
        "uarm": [("schulter-seite", [(1.6, -9), (10, -8), (9, 9.6), (3.4, 14)]),
                 ("schulter-hinten", [(-7, -8), (1.6, -9), (3.4, 14), (-1.6, 12), (-7, 4)]),
                 ("trizeps", [(-6.6, 13.4), (6.6, 13), (5, 30), (-5, 30)])],
        "farm": [("unterarme", [(-6, 0.6), (6, 0.6), (5, 19.6), (-5, 19.6)])],
        "thigh": [("beinbeuger", [(-6.6, 6), (8.4, 6), (7.2, 40), (-5.6, 40)]),
                  ("adduktoren", [(-9, -1), (-5.2, 1), (-6.4, 16), (-9, 14)])],
        "shin": [("waden", [(-6.6, 3), (-0.4, 3.6), (-0.8, 26), (-5, 24)]),
                 ("waden", [(0.4, 3.6), (6.6, 3), (5, 23), (0.8, 25)])],
        "foot": [("fussmuskeln", [(-3.2, 6), (4.8, 6), (5.8, 9.6), (-3.6, 9.6)])],
        "hand_fist": [], "hand_flat": [], "head": [],
    }
    for k, v in m.items():
        b[k]["muscles"] = v
    b["head"]["details"] = []
    return b


BACK_SHAPES = _back_shapes()


def _mir(pts):
    return [(-x, y) for x, y in pts]


# Runde 5: Flaechen fuer vorgeschlagene Muskel-IDs (out/review/anim_v5/muskel_ids_vorschlag.md).  Muskelflaechen
# der Figur werden nur gezeichnet, wenn der Muskel aktiv ist; die neuen (teils tiefen) Flaechen liegen deshalb
# einfach obenauf und stoeren inaktiv nichts.
_NEU = {
    "side": {
        "torso_up": [("rotatorenmanschette-aussen", [(-11.6, 19.6), (-6.6, 20.6), (-4.8, 24.6), (-10.6, 25.4)]),
                     ("zwerchfell", [(2.6, 8.4), (11.4, 6.2), (12.6, 9.2), (3.4, 11.6)])],
        "torso_lo": [("bauch-tief", [(-1.2, 15.6), (4.2, 14.8), (4.4, 24.4), (-2, 24.6)]),
                     ("hueftrotatoren", [(-12.4, -2.6), (-5.2, -3.4), (-5.6, 0.8), (-11.8, 2.4)])],
        "neck": [("halsbeuger", [(3.6, -1.2), (1.4, -1.6), (-2.6, 9.6), (-0.4, 10.2)])],
    },
    "front": {
        "torso_up": [("zwerchfell", [(0.5, 10), (8, 8.6), (13.6, 5.2), (14.6, 7.6), (9, 11.6), (0.5, 13)]),
                     ("zwerchfell", _mir([(0.5, 10), (8, 8.6), (13.6, 5.2), (14.6, 7.6), (9, 11.6), (0.5, 13)])),
                     ("rotatorenmanschette-innen", [(14.6, 19), (17.6, 20), (18.6, 25), (16, 26.4)]),
                     ("rotatorenmanschette-innen", _mir([(14.6, 19), (17.6, 20), (18.6, 25), (16, 26.4)]))],
        "torso_lo": [("bauch-tief", [(5, 12), (12.6, 10), (14, 20), (6, 26)]),
                     ("bauch-tief", _mir([(5, 12), (12.6, 10), (14, 20), (6, 26)]))],
        "neck": [("halsbeuger", [(4.4, 9.6), (2.2, 9.8), (-0.2, -1.8), (2.2, -1.8)]),
                 ("halsbeuger", _mir([(4.4, 9.6), (2.2, 9.8), (-0.2, -1.8), (2.2, -1.8)]))],
        "shin": [("wadenbeinmuskeln", [(4.2, 16), (5.6, 16), (4.4, 34), (3.2, 34)])],
    },
    "back": {
        "torso_up": [("rotatorenmanschette-aussen", [(5.6, 14), (12.4, 16), (13, 22.5), (8, 24), (4.8, 19.5)]),
                     ("rotatorenmanschette-aussen", _mir([(5.6, 14), (12.4, 16), (13, 22.5), (8, 24), (4.8, 19.5)]))],
        "torso_lo": [("hueftrotatoren", [(1.5, -3.5), (9, -5.5), (17.2, -3.8), (17, -0.8), (9, -2), (1.5, -0.5)]),
                     ("hueftrotatoren", _mir([(1.5, -3.5), (9, -5.5), (17.2, -3.8), (17, -0.8), (9, -2), (1.5, -0.5)])),
                     ("beckenboden", [(-1.6, -11), (1.6, -11), (1.2, -8), (-1.2, -8)])],
    },
}
for _view, _tab in (("side", SIDE_SHAPES), ("front", FRONT_SHAPES), ("back", BACK_SHAPES)):
    for _seg, _ms in _NEU[_view].items():
        _tab[_seg]["muscles"] = list(_tab[_seg]["muscles"]) + _ms


# Rig-Paket Zehengelenk (27.12.2026): Seiten-Fuss an der Ballenlinie geteilt (Fuss-lokale Koordinaten, Drehpunkt = Ballen
# auf der Sohle (-8,2 | 12)).  Nur Laufzeit-Sprites (assets.json); fitfig.js zeichnet sie nur bei toe != 0 als Vereinigung
# (erst beide Konturen, dann beide Flaechen) - bei toe = 0 bleibt das alte Sprite "foot" (pixelgleich).  Die Teile
# ueberlappen keilfoermig um den Drehpunkt (Ferse bis 13,5 oben, Zehen ab 10,5 oben, beide an der Sohle bei 12), damit
# beim Strecken der Zehen keine Luecke entsteht.  Front/Rueck: beide Teile nutzen das alte Front-/Rueck-Fuss-Sprite.
def _fuss_teile():
    o = SIDE_SHAPES["foot"]
    mus = o["muscles"]
    hinten = [(3.8, -2.5), (3.2, 3), (0.6, 9), (-2.1, 13.5, 1), (-5.15, 12.75), (-8.2, 12, 1), (-8.2, 10), (-8.3, 2),
              (-8, -3.5), (-6.5, -5.8), (-3.5, -6), (0, -4.6)]
    zehen = [(-0.3, 10.5, 1), (-3, 15), (-5.4, 19.2), (-7, 20), (-8, 18.5), (-8.2, 12, 1), (-4.25, 11.25)]
    return {"foot_rear": {"outline": hinten, "muscles": mus}, "toes": {"outline": zehen, "muscles": mus}}


FUSS_TEILE_SIDE = _fuss_teile()


# Benannte Punkte: name -> (segment-basis, (x, y) lokal).  Suffix _l/_r wird angehaengt.
SIDE_POINTS = {
    "shoulder": ("uarm", (0, 0)), "elbow": ("farm", (0, 0)), "wrist": ("hand", (0, 0)),
    "grip": ("hand", (0, 5.4)), "palm": ("hand", (-2.0, 8)), "fingertip": ("hand", (-0.6, 17.6)),
    "knuckles": ("hand", (0, 10.6)),
    "forearm_under": ("farm", (-4, 3.6)), "forearm_under_end": ("farm", (-2.4, 24.4)),
    "elbow_tip": ("uarm", (-1.2, 34.6)),
    "hip": ("thigh", (0, 0)), "knee": ("thigh", (0, 43)), "knee_front": ("thigh", (4, 45.6)),
    "ankle": ("shin", (0, 43)), "heel": ("foot", (-8.2, -3)), "toe": ("foot", (-8, 17.4)),
    "ball": ("foot", (-8.2, 12)), "toe_tip": ("foot", (-6.5, 19.6)),
    "thigh_back": ("thigh", (-8.2, 18)), "thigh_top": ("thigh", (7.2, 30)),
    "shin_front": ("shin", (4.3, 22)), "shin_low": ("shin", (3.2, 34)),
}
SIDE_POINTS_CENTER = {
    "root": ("torso_lo", (0, 0)), "seat": ("torso_lo", (-6.5, -9.2)),
    "pelvis_back": ("torso_lo", (-13.2, 1)), "low_back": ("torso_lo", (-9, 17)),
    "belly": ("torso_lo", (10.4, 12)), "waist": ("torso_lo", (0, 22)),
    "upper_back": ("torso_up", (-10, 16)), "shoulder_blade": ("torso_up", (-9.6, 22)),
    "chest": ("torso_up", (12.6, 17)), "neck_base": ("torso_up", (-1, 30)),
    "head_top": ("head", (0.5, 22)), "head_back": ("head", (-9.6, 11)), "face": ("head", (11, 10)),
    "head": ("head", (0.5, 11)), "ear": ("head", (-1.8, 10.4)), "temple": ("head", (2.5, 14.5)),
    "chin": ("head", (6.4, 0.6)), "hip_front": ("torso_lo", (9.5, 2)),
}
FRONT_POINTS = {
    "shoulder": ("uarm", (0, 0)), "elbow": ("farm", (0, 0)), "wrist": ("hand", (0, 0)),
    "grip": ("hand", (0, 5.2)), "palm": ("hand", (0, 7)), "hip": ("thigh", (0, 0)),
    "knee": ("thigh", (0, 43)), "ankle": ("shin", (0, 43)), "heel": ("foot", (0, 8.6)),
    "toe": ("foot", (2, 8.6)), "sole": ("foot", (0, 8.6)),
}
FRONT_POINTS_CENTER = {"root": ("torso_lo", (0, 0)), "neck_base": ("torso_up", (0, 31)),
                       "head_top": ("head", (0, 22.8)), "head": ("head", (0, 11)),
                       "seat": ("torso_lo", (0, -9))}


# --------------------------------------------------------------------------
# Vorwaertskinematik
# --------------------------------------------------------------------------
def _seg(o, th, s=1, f=1.0, ths=None):
    """Segment: (ox, oy, theta_bild, s, f, theta_sagittal); f = Verkuerzung durch Abspreizen aus der Ebene."""
    return (o[0], o[1], th, s, f, th if ths is None else ths)


def seg_point(seg, lx, ly):
    ox, oy, th, s, f = seg[:5]
    r = math.radians(th)
    c, si = math.cos(r), math.sin(r)
    ly = ly * f
    return (ox + lx * s * c + ly * si, oy + lx * s * si - ly * c)


def _proj(th_sag, abd, side_sign, view="side"):
    """Segment mit Richtung th_sag in der Bildebene, um abd Grad aus der Ebene abgespreizt ->
    (theta im Bild, Laengenfaktor). Leichte 3/4-Kamera: Querversatz erscheint als x-Verschiebung."""
    if not abd:
        return th_sag, 1.0
    a, t = math.radians(abd), math.radians(th_sag)
    vx = math.cos(a) * math.sin(t) + math.sin(a) * CAM_YAW * side_sign
    vy = -math.cos(a) * math.cos(t)
    f = max(math.hypot(vx, vy), 0.25)
    return math.degrees(math.atan2(vx, -vy)), f


def fk(p, view):
    """Gelenkwinkel -> {segment: (ox, oy, theta, s)} in Weltkoordinaten (y oben)."""
    segs = {}
    root = (p["root"][0], p["root"][1])
    if view == "side":
        tl = 180 - p["trunk"]
        segs["torso_lo"] = _seg(root, tl, -1)
        tu = tl - p["spine"]
        segs["torso_up"] = _seg(seg_point(segs["torso_lo"], 0, 22), tu, -1)
        segs["neck"] = _seg(seg_point(segs["torso_up"], -1, 30), tu - 8 - 0.5 * p["neck"], -1)
        segs["head"] = _seg(seg_point(segs["neck"], 0, 8.5), tu - p["neck"], -1)
        for sd in "lr":
            sgn = 1  # beide Seiten gleich projizieren: abgewandter Arm bleibt hinter dem nahen
            sh = seg_point(segs["torso_up"], 0.5, 25.5)
            ua = tu - 180 + p[f"shoulder_{sd}"]
            th_b, f = _proj(ua, p.get(f"abd_uarm_{sd}", 0.0), sgn)
            segs[f"uarm_{sd}"] = _seg(sh, th_b, 1, f, ua)
            fa = ua + p[f"elbow_{sd}"]
            th_b, f = _proj(fa, p.get(f"abd_farm_{sd}", 0.0), sgn)
            segs[f"farm_{sd}"] = _seg(seg_point(segs[f"uarm_{sd}"], 0, UA_LEN), th_b, 1, f, fa)
            segs[f"hand_{sd}"] = _seg(seg_point(segs[f"farm_{sd}"], 0, FA_LEN), th_b + p[f"wrist_{sd}"], 1, 1.0,
                                      fa + p[f"wrist_{sd}"])
            th = tl - 180 + p[f"hip_{sd}"]
            segs[f"thigh_{sd}"] = _seg(root, th)
            sn = th - p[f"knee_{sd}"]
            segs[f"shin_{sd}"] = _seg(seg_point(segs[f"thigh_{sd}"], 0, 43), sn)
            segs[f"foot_{sd}"] = _seg(seg_point(segs[f"shin_{sd}"], 0, 43), sn + 90 + p[f"ankle_{sd}"])
    else:  # front: Figur blickt zum Betrachter (_l = Bildschirm rechts); back: Rueckansicht (_l = links)
        tl = 180 + p["trunk"]
        segs["torso_lo"] = _seg(root, tl, -1)
        tu = tl + p["spine"]
        segs["torso_up"] = _seg(seg_point(segs["torso_lo"], 0, 22), tu, -1)
        segs["neck"] = _seg(seg_point(segs["torso_up"], 0, 30.5), tu + 0.5 * p["neck"], -1)
        segs["head"] = _seg(seg_point(segs["neck"], 0, 8.5), tu + p["neck"], -1)
        sides = (("l", 1), ("r", -1)) if view == "front" else (("l", -1), ("r", 1))
        for sd, sg in sides:
            sh = seg_point(segs["torso_up"], 17.0 * sg, 25.2)
            ua = tu - 180 + sg * p[f"shoulder_{sd}"]
            fu = max(math.cos(math.radians(p.get(f"abd_uarm_{sd}", 0.0))), 0.25)
            segs[f"uarm_{sd}"] = _seg(sh, ua, sg, fu)
            fa = ua + sg * p[f"elbow_{sd}"]
            ff = max(math.cos(math.radians(p.get(f"abd_farm_{sd}", 0.0))), 0.25)
            segs[f"farm_{sd}"] = _seg(seg_point(segs[f"uarm_{sd}"], 0, UA_LEN), fa, sg, ff)
            segs[f"hand_{sd}"] = _seg(seg_point(segs[f"farm_{sd}"], 0, FA_LEN), fa + sg * p[f"wrist_{sd}"], sg)
            hp = seg_point(segs["torso_lo"], 9.2 * sg, 0)
            th = tl - 180 + sg * p[f"hip_{sd}"]
            ft = max(math.cos(math.radians(p.get(f"flex_thigh_{sd}", 0.0))), 0.12)
            segs[f"thigh_{sd}"] = _seg(hp, th, sg, ft)
            sn = th - sg * p[f"knee_{sd}"]
            segs[f"shin_{sd}"] = _seg(seg_point(segs[f"thigh_{sd}"], 0, 43), sn, sg)
            segs[f"foot_{sd}"] = _seg(seg_point(segs[f"shin_{sd}"], 0, 43), sn + sg * p[f"ankle_{sd}"], sg)
    return segs


def _norm180(a):
    a = (a + 180) % 360 - 180
    return 180.0 if a == -180 else a


def apply_abs(p, absd, view):
    """Absolute Segmentrichtungen (0 = nach unten, 90 = nach vorn, 180 = nach oben) in Gelenkwinkel umrechnen."""
    order = ["torso_lo", "torso_up", "head", "uarm_l", "farm_l", "hand_l", "thigh_l", "shin_l", "foot_l",
             "uarm_r", "farm_r", "hand_r", "thigh_r", "shin_r", "foot_r"]
    for seg in order:
        if seg not in absd:
            continue
        a = float(absd[seg])
        s = fk(p, view)
        sd = seg[-1]
        sg = 1 if (view == "side" or sd == "l") else -1
        if seg == "torso_lo":
            p["trunk"] = _norm180(180 - a) if view == "side" else _norm180(a - 180)
        elif seg == "torso_up":
            p["spine"] = _norm180(s["torso_lo"][5] - a) if view == "side" else _norm180(a - s["torso_lo"][5])
        elif seg == "head":
            p["neck"] = _norm180(s["torso_up"][5] - a) if view == "side" else _norm180(a - s["torso_up"][5])
        elif seg.startswith("uarm"):
            p[f"shoulder_{sd}"] = sg * _norm180(a - s["torso_up"][5] + 180)
        elif seg.startswith("farm"):
            p[f"elbow_{sd}"] = sg * _norm180(a - s[f"uarm_{sd}"][5])
        elif seg.startswith("hand"):
            p[f"wrist_{sd}"] = sg * _norm180(a - s[f"farm_{sd}"][5])
        elif seg.startswith("thigh"):
            p[f"hip_{sd}"] = sg * _norm180(a - s["torso_lo"][5] + 180)
        elif seg.startswith("shin"):
            p[f"knee_{sd}"] = sg * _norm180(s[f"thigh_{sd}"][5] - a)
        elif seg.startswith("foot"):
            p[f"ankle_{sd}"] = _norm180(a - s[f"shin_{sd}"][5] - 90) if view == "side" \
                else sg * _norm180(a - s[f"shin_{sd}"][5])
    return p


class Figure:
    """Figur einer Uebung: Ansicht, Spiegelung (_r folgt _l) und benannte Punkte."""

    def __init__(self, view="side", mirror=True, hands=None):
        self.view = view
        self.mirror = mirror
        self.hands = hands or {}
        self.points = SIDE_POINTS if view == "side" else FRONT_POINTS
        self.cpoints = SIDE_POINTS_CENTER if view == "side" else FRONT_POINTS_CENTER
        self.shapes = {"side": SIDE_SHAPES, "front": FRONT_SHAPES, "back": BACK_SHAPES}[view]
        self.explicit_r = set()

    def full(self, p):
        q = dict(p)
        if self.mirror:
            for j in SIDE_JOINTS:
                if f"{j}_r" not in self.explicit_r:
                    q[f"{j}_r"] = q[f"{j}_l"]
        return q

    def segs(self, p):
        return fk(self.full(p), self.view)

    def point(self, segs, name):
        if "+" in name:   # Mittelpunkt, z. B. "grip_l+grip_r"
            a, b = name.split("+", 1)
            pa, pb = self.point(segs, a), self.point(segs, b)
            return ((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2)
        if name in self.cpoints:
            base, loc = self.cpoints[name]
            return seg_point(segs[base], *loc)
        base_name, sd = name.rsplit("_", 1)
        if base_name not in self.points or sd not in "lr":
            raise KeyError(f"Unbekannter Punkt: {name}")
        base, loc = self.points[base_name]
        return seg_point(segs[f"{base}_{sd}"], *loc)

    def point_names(self):
        return sorted(list(self.cpoints) + [f"{n}_{s}" for n in self.points for s in "lr"])


# --------------------------------------------------------------------------
# IK-Loeser (Levenberg-Marquardt, numerische Jacobi-Matrix)
# --------------------------------------------------------------------------
def _linsolve(A, b):
    n = len(b)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for c in range(n):
        piv = max(range(c, n), key=lambda r: abs(M[r][c]))
        if abs(M[piv][c]) < 1e-12:
            continue
        M[c], M[piv] = M[piv], M[c]
        for r in range(n):
            if r != c:
                f = M[r][c] / M[c][c]
                if f:
                    for k in range(c, n + 1):
                        M[r][k] -= f * M[c][k]
    return [M[i][n] / M[i][i] if abs(M[i][i]) > 1e-12 else 0.0 for i in range(n)]


def fix_key(f):
    return f.get("point") or ("seg:" + f.get("segment", "?"))


def _fix_residual(fig, segs, fix, floor_y=0.0):
    w = fix.get("weight", 1.0)
    if "segment" in fix:
        d = _norm180(segs[fix["segment"]][5] - fix["angle"])
        return [w * 0.4 * d]
    pt = fig.point(segs, fix["point"])
    if "to" in fix:
        q = fig.point(segs, fix["to"])
        ox, oy = fix.get("offset", [0, 0])
        return [w * (pt[0] - q[0] - ox), w * (pt[1] - q[1] - oy)]
    if "at" in fix:
        out = []
        tx, ty = fix["at"]
        if tx is not None:
            out.append(w * (pt[0] - tx))
        if ty is not None:
            out.append(w * (pt[1] - ty))
        return out
    on = fix.get("on")
    if on == "floor":
        return [w * (pt[1] - floor_y)]
    (x1, y1), (x2, y2) = on
    dx, dy = x2 - x1, y2 - y1
    ln = math.hypot(dx, dy) or 1
    return [w * ((pt[0] - x1) * dy - (pt[1] - y1) * dx) / ln]


def expand_free(free, fig):
    out = []
    for f in free:
        if f == "root":
            out += ["root_x", "root_y"]
        elif f in ("root_x", "root_y", "trunk", "spine", "neck"):
            out.append(f)
        elif f in SIDE_JOINTS:
            out.append(f"{f}_l")
            if not fig.mirror:
                out.append(f"{f}_r")
        else:
            out.append(f)
    seen = []
    for o in out:
        if o not in seen:
            seen.append(o)
    return seen


def _get(p, n):
    if n == "root_x":
        return p["root"][0]
    if n == "root_y":
        return p["root"][1]
    return p[n]


def _set(p, n, v):
    if n == "root_x":
        p["root"] = [v, p["root"][1]]
    elif n == "root_y":
        p["root"] = [p["root"][0], v]
    else:
        p[n] = v


_ARM_PTS = ("grip", "wrist", "palm", "fingertip", "knuckles", "elbow", "forearm_under", "forearm_under_end",
            "elbow_tip")
_LEG_PTS = ("heel", "toe", "ball", "toe_tip", "ankle", "knee", "knee_front", "shin_front", "shin_low")


def _chain_free(point):
    base = point.rsplit("_", 1)[0]
    if base in _ARM_PTS:
        return ["shoulder", "elbow", "wrist"] if base not in ("elbow", "elbow_tip") else ["shoulder"]
    if base in _LEG_PTS:
        return ["hip", "knee", "ankle"]
    return []


def solve(fig, params, fixes, free, ref=None, floor_y=0.0, iters=60):
    """Passt freie Parameter so an, dass alle Fixpunkte erfuellt sind (min. Abweichung von ref).
    Koerper-relative Fixpunkte ({"point", "to"}, z. B. Hand am Kopf) bewegen nur die eigene Gliedmassenkette
    und werden nach den Welt-Fixpunkten geloest."""
    rel = [f for f in fixes if "to" in f]
    if rel:
        world = [f for f in fixes if "to" not in f]
        p1, e1 = _solve(fig, params, world, [x for x in free], ref, floor_y, iters) if world else (params, 0.0)
        cf = []
        for f in rel:
            cf += _chain_free(f["point"])
        p2, e2 = _solve(fig, p1, rel, list(dict.fromkeys(cf)), ref, floor_y, iters)
        return p2, max(e1, e2)
    return _solve(fig, params, fixes, free, ref, floor_y, iters)


def _solve(fig, params, fixes, free, ref=None, floor_y=0.0, iters=60):
    if not fixes or not free:
        return params, 0.0
    names = expand_free(free, fig)
    ref = ref or params
    p = copy.deepcopy(params)
    lims = [limit_of(fig.view, n) for n in names]
    regw = [0.006 if n.startswith("root") else 0.05 for n in names]

    def resid(x):
        q = copy.deepcopy(p)
        for n, v in zip(names, x):
            _set(q, n, v)
        segs = fig.segs(q)
        r = []
        for fx in fixes:
            r += _fix_residual(fig, segs, fx, floor_y)
        nfix = len(r)
        for n, v, w in zip(names, x, regw):
            r.append(w * (v - _get(ref, n)))
        return r, nfix

    def clamp(x):
        return [min(max(v, l[0]), l[1]) if l else v for v, l in zip(x, lims)]

    x = clamp([_get(p, n) for n in names])
    r, nfix = resid(x)
    cost = sum(v * v for v in r)
    mu = 1e-3
    for _ in range(iters):
        J = []
        for j in range(len(x)):
            xd = x[:]
            xd[j] += 1e-3
            rd, _ = resid(xd)
            J.append([(a - b) / 1e-3 for a, b in zip(rd, r)])
        n = len(x)
        A = [[sum(J[i][k] * J[j][k] for k in range(len(r))) for j in range(n)] for i in range(n)]
        g = [sum(J[i][k] * r[k] for k in range(len(r))) for i in range(n)]
        improved = False
        for _try in range(8):
            Am = [row[:] for row in A]
            for i in range(n):
                Am[i][i] += mu * (1 + A[i][i])
            dx = _linsolve(Am, [-v for v in g])
            xn = clamp([a + b for a, b in zip(x, dx)])
            rn, _ = resid(xn)
            cn = sum(v * v for v in rn)
            if cn < cost:
                x, r, cost = xn, rn, cn
                mu = max(mu * 0.3, 1e-7)
                improved = True
                break
            mu *= 10
        if not improved or cost < 1e-10:
            break
    for nme, v in zip(names, x):
        _set(p, nme, v)
    fix_err = math.sqrt(sum(v * v for v in r[:nfix]) / max(nfix, 1))
    return p, fix_err


# --------------------------------------------------------------------------
# Posen-Datei laden -> Keyframes aufloesen -> Zeitachse abtasten
# --------------------------------------------------------------------------
def ease(u, kind="inout"):
    if kind == "linear":
        return u
    if kind == "in":
        return u * u
    if kind == "out":
        return 1 - (1 - u) * (1 - u)
    return 0.5 - 0.5 * math.cos(math.pi * u)


def _lerp(a, b, t):
    return a + (b - a) * t


def lerp_params(a, b, t):
    out = {}
    for k in a:
        if k == "root":
            out[k] = [_lerp(a[k][0], b[k][0], t), _lerp(a[k][1], b[k][1], t)]
        else:
            out[k] = _lerp(a[k], b.get(k, a[k]), t)
    return out


class Exercise:
    def __init__(self, data, warnings=None):
        self.data = data
        self.id = data.get("id", "uebung")
        self.view = data.get("view", "side")
        self.facing = data.get("facing", "right")
        self.floor_y = 0.0
        self.warnings = warnings if warnings is not None else []
        hands = data.get("hands", {})
        self.fig = Figure(self.view, data.get("mirror", True), hands)
        self.props = data.get("props", [])
        self.kfs = []
        self._resolve()

    # -- Keyframes ---------------------------------------------------------
    def _resolve(self):
        p = copy.deepcopy(NEUTRAL)
        if self.view in ("front", "back"):
            p.update(FRONT_NEUTRAL_EXTRA)
        for k, v in self.data.get("base_pose", {}).items():
            p[k] = list(v) if k == "root" else float(v)
        prev_fix, prev_free = [], ["root"]
        for i, kf in enumerate(self.data["keyframes"]):
            p = copy.deepcopy(p)
            for k, v in kf.get("pose", {}).items():
                if k.endswith("_r"):
                    self.fig.explicit_r.add(k)
                p[k] = list(v) if k == "root" else float(v)
            if kf.get("abs"):
                for k in kf["abs"]:
                    if k.endswith("_r"):
                        jn = {"uarm": "shoulder", "farm": "elbow", "hand": "wrist", "thigh": "hip",
                              "shin": "knee", "foot": "ankle"}[k[:-2]]
                        self.fig.explicit_r.add(f"{jn}_r")
                p = apply_abs(self.fig.full(p), kf["abs"], self.view)
            for k, v in list(p.items()):
                lim = limit_of(self.view, k) if k != "root" else None
                if lim and not (lim[0] - 1e-6 <= v <= lim[1] + 1e-6):
                    self.warnings.append(f"Keyframe {i}: {k}={v:.0f} ausserhalb Grenze {lim}")
            fix = kf.get("fix", prev_fix if kf.get("inherit_fix", True) else [])
            fix = self._resolve_keep(fix, i)
            free = kf.get("free", prev_free)
            authored = copy.deepcopy(p)
            solved, err = solve(self.fig, p, fix, free, ref=authored, floor_y=self.floor_y)
            if err > 1.0:
                self.warnings.append(f"Keyframe {i}: Fixpunkte nicht erfuellbar (Rest {err:.1f} cm) "
                                     f"- weitere Gelenke in 'free' aufnehmen?")
            self.kfs.append({"name": kf.get("name", f"kf{i}"), "params": solved, "fix": fix,
                             "free": free, "hold": float(kf.get("hold", 0.25)),
                             "props": kf.get("props", {}), "ease": kf.get("ease", "inout"),
                             "linear": kf.get("linear", [])})
            p = solved
            prev_fix, prev_free = fix, free

    def _resolve_keep(self, fix, i):
        out = []
        for f in fix:
            f = dict(f)
            if f.get("at") == "keep":
                if not self.kfs:
                    raise ValueError(f"Keyframe {i}: 'keep' im ersten Keyframe nicht moeglich ({f.get('point')})")
                segs = self.fig.segs(self.kfs[-1]["params"])
                f["at"] = list(self.fig.point(segs, f["point"]))
            out.append(f)
        return out

    # -- Zeitachse ---------------------------------------------------------
    def timeline(self):
        tempo = self.data.get("tempo", 1.2)
        n = len(self.kfs)
        if isinstance(tempo, (int, float)):
            tempo = [float(tempo)] * n
        tempo = list(tempo) + [tempo[-1]] * (n - len(tempo))
        if not self.data.get("loop_back", True) and n > 1:
            tempo[-1] = 0.0
        return tempo

    def sample(self):
        """Liste von (t, params, propstate, (kf_index, u)) ueber eine Wiederholung."""
        tempo = self.timeline()
        n = len(self.kfs)
        frames = []
        t = 0.0
        for i, kf in enumerate(self.kfs):
            nxt = self.kfs[(i + 1) % n]
            frames.append((t, kf["params"], self._propstate(kf, nxt, 0.0), (i, 0.0)))
            if kf["hold"] > 0:
                t += kf["hold"]
                frames.append((t, kf["params"], self._propstate(kf, nxt, 0.0), (i, 0.0)))
            dur = tempo[i] if n > 1 else 0
            if dur <= 0:
                continue
            steps = max(6, int(round(dur * FPS / 1.2)))
            fixA = {fix_key(f): f for f in kf["fix"]}
            fixB = {fix_key(f): f for f in nxt["fix"]}
            common = [p for p in fixA if p in fixB]
            free = list(dict.fromkeys(list(kf["free"]) + list(nxt["free"])))
            worst = 0.0
            for s in range(1, steps):
                u = s / steps
                e = ease(u, kf["ease"])
                ref = lerp_params(kf["params"], nxt["params"], e)
                fixes = []
                for pn in common:
                    fa, fb = fixA[pn], fixB[pn]
                    f = dict(fa)
                    if "angle" in fa and "angle" in fb:
                        f["angle"] = _lerp(fa["angle"], _lerp(fa["angle"], fb["angle"], 1), e)
                    if "at" in fa and "at" in fb:
                        f["at"] = [None if (fa["at"][j] is None or fb["at"][j] is None) else _lerp(fa["at"][j], fb["at"][j], e)
                                   for j in range(2)]
                    fixes.append(f)
                lin_free = []
                for ln in kf["linear"] or nxt["linear"]:
                    pa = self.fig.point(self.fig.segs(kf["params"]), ln["point"])
                    pb = self.fig.point(self.fig.segs(nxt["params"]), ln["point"])
                    fixes.append({"point": ln["point"], "at": [_lerp(pa[0], pb[0], e), _lerp(pa[1], pb[1], e)]})
                    lin_free += ln.get("free", ["shoulder", "elbow"])
                prm, err = solve(self.fig, ref, fixes, list(dict.fromkeys(free + lin_free)), ref=ref,
                                 floor_y=self.floor_y)
                worst = max(worst, err)
                frames.append((t + dur * u, prm, self._propstate(kf, nxt, e), (i, u)))
            if worst > 1.0:
                self.warnings.append(f"Uebergang {i}->{(i + 1) % n}: Fixpunkt-Rest bis {worst:.1f} cm")
            t += dur
        total = t
        if n > 1:
            frames.append((total, self.kfs[0]["params"], self._propstate(self.kfs[0], self.kfs[1 % n], 0), (0, 0)))
        return frames, total

    def _propstate(self, a, b, e):
        st = {}
        ids = set(a["props"]) | set(b["props"])
        for pid in ids:
            pa = a["props"].get(pid, {})
            pb = b["props"].get(pid, {})
            st[pid] = {k: _lerp(pa.get(k, 0.0), pb.get(k, 0.0), e) for k in ("dx", "dy", "angle")}
        return st


# --------------------------------------------------------------------------
# Requisiten
# --------------------------------------------------------------------------
def _rect(x, y, w, h, rx=0, fill=EQUIP, extra=""):
    return (f'<rect x="{fmt(x)}" y="{fmt(y)}" width="{fmt(w)}" height="{fmt(h)}" rx="{fmt(rx)}" '
            f'fill="{fill}"{extra}/>')


def _circle(cx, cy, r, fill=EQUIP, extra=""):
    return f'<circle cx="{fmt(cx)}" cy="{fmt(cy)}" r="{fmt(r)}" fill="{fill}"{extra}/>'


EDGE = f' stroke="{EQUIP_EDGE}" stroke-width="0.6"'


def prop_elements(prop, fig):
    """-> Liste von Elementen: dict(layer, svg (lokal), anchor)
    anchor: ("world",) | ("point", name, rotate, angle) | ("line", A, B, thick, color)
    Lokale Koordinaten bei ("world",): SVG-Welt (x, -y).  Bei "point": Ursprung = Punkt,
    y-Achse entlang des Segments (rotate) bzw. nach unten (nicht rotiert)."""
    t = prop["type"]
    pid = prop.get("id", t)
    layer = prop.get("layer")
    att = prop.get("attach")
    near = att.endswith("_l") if isinstance(att, str) else True
    hand_layer = layer or ("front" if (near or fig.view != "side") else "far")
    els = []

    def W(svg, lay=None):
        els.append({"layer": lay or layer or "back", "svg": svg, "anchor": ("world",), "pid": pid})

    if t == "floor":
        return [{"layer": "floor", "svg": "", "anchor": ("floor",), "pid": pid}]
    if t == "mat":
        x0, x1 = prop.get("x", [-90, 90])
        W(_rect(x0, -1.6, x1 - x0, 1.6, 0.8, EQUIP_LIGHT, ' opacity="0.75"'), "back")
    elif t == "bench":
        x, h = prop.get("at", [0, 43])[0], prop.get("height", 43)
        L = prop.get("length", 120)
        inc = prop.get("incline", 0)
        seat = prop.get("seat_length", 45)
        th = 8
        legs = (f'<path d="M{fmt(x - L / 2 + 10)} {fmt(-h + th)} L{fmt(x - L / 2 + 4)} 0 L{fmt(x - L / 2 + 14)} 0 '
                f'L{fmt(x - L / 2 + 18)} {fmt(-h + th)}Z M{fmt(x + L / 2 - 18)} {fmt(-h + th)} '
                f'L{fmt(x + L / 2 - 14)} 0 L{fmt(x + L / 2 - 4)} 0 L{fmt(x + L / 2 - 10)} {fmt(-h + th)}Z" '
                f'fill="{EQUIP_DARK}"{EDGE} stroke-linejoin="round"/>'
                + _rect(x - L / 2 + 8, -h + th - 1, L - 16, 4, 1, EQUIP_DARK, EDGE))
        if not inc:
            W(legs + _rect(x - L / 2, -h, L, th, 3, EQUIP, EDGE), "mid")
        else:
            hx = x + L / 2 - seat   # Scharnier links vom Sitz; Lehne steigt nach links an
            back_len = prop.get("back_length", L - seat)
            W(legs + _rect(hx, -h, seat, th, 3, EQUIP, EDGE)
              + f'<g transform="translate({fmt(hx)} {fmt(-h)}) rotate({fmt(inc)})">'
              + _rect(-back_len, 0, back_len, th, 3, EQUIP, EDGE) + "</g>", "mid")
    elif t == "pullup_bar":
        x, y = prop["at"]
        W(_rect(x - 1.6, -y - 30, 3.2, 30, 1, EQUIP_DARK, EDGE) + _circle(x, -y, 2.4, EQUIP, EDGE), "back")
    elif t == "chair":
        x, h = prop.get("at", [0, 0])[0], prop.get("seat_height", 46)
        d = prop.get("depth", 42)
        dirn = prop.get("back_side", -1)
        bx = x if dirn < 0 else x + d
        W(_rect(x, -h, d, 4, 1.5, EQUIP, EDGE)
          + _rect(x + 2, -h + 4, 3, h - 4, 1, EQUIP_DARK, EDGE) + _rect(x + d - 5, -h + 4, 3, h - 4, 1, EQUIP_DARK, EDGE)
          + _rect(bx - 1.5, -h - 44, 3.4, 46, 1.5, EQUIP_DARK, EDGE), "mid")
    elif t == "ball":
        x = prop.get("at", [0, 0])[0]
        r = prop.get("r", 32.5)
        W(_circle(x, -r, r, EQUIP_LIGHT, EDGE) + _circle(x - r * 0.35, -r * 1.35, r * 0.18, "#7C8491"), "mid")
    elif t == "step":
        x = prop.get("at", [0, 0])[0]
        w, h = prop.get("w", 80), prop.get("h", 20)
        W(_rect(x - w / 2, -h, w, h, 3, EQUIP, EDGE), "mid")
    elif t in ("rect", "circle", "line", "poly"):
        col = {"equip": EQUIP, "dark": EQUIP_DARK, "light": EQUIP_LIGHT}.get(prop.get("color", "equip"),
                                                                             prop.get("color", EQUIP))
        edge = EDGE
        if t == "rect":
            cx, cy = prop["at"]
            w, h = prop["size"]
            a = prop.get("angle", 0)
            svg = (f'<g transform="translate({fmt(cx)} {fmt(-cy)}) rotate({fmt(-a)})">'
                   + _rect(-w / 2, -h / 2, w, h, prop.get("r", min(w, h) * 0.3), col, edge) + "</g>")
        elif t == "circle":
            cx, cy = prop["at"]
            r = prop["r"]
            svg = _circle(cx, -cy, r, col, edge)
            if prop.get("roller"):
                svg += _circle(cx, -cy, r * 0.35, EQUIP_DARK)
        elif t == "line":
            (x1, y1), (x2, y2) = prop["from"], prop["to"]
            dd = f'M{fmt(x1)} {fmt(-y1)} L{fmt(x2)} {fmt(-y2)}'
            w = prop.get("w", 3)
            svg = (f'<path d="{dd}" stroke="{EQUIP_EDGE}" stroke-width="{fmt(w + 1.2)}" stroke-linecap="round" '
                   f'fill="none"/><path d="{dd}" stroke="{col}" stroke-width="{fmt(w)}" stroke-linecap="round" '
                   f'fill="none"/>')
        else:
            pts = " ".join(f"{fmt(x)},{fmt(-y)}" for x, y in prop["points"])
            svg = f'<polygon points="{pts}" fill="{col}"{edge} stroke-linejoin="round"/>'
        if prop.get("attach"):
            loc = _prop_bbox(dict(prop, attach=None))
            els.append({"layer": layer or "front", "svg": svg, "anchor": ("point", prop["attach"], False, 0),
                        "pid": pid, "bbox": [(x, -y) for x, y in loc]})
        else:
            W(svg, layer or "back")
    elif t == "dumbbell":
        orient = prop.get("orient", "end")
        if orient == "end":
            r = 7.6 * prop.get("size", 1)
            hexa = " ".join(f"{fmt(r * math.cos(math.radians(30 + 60 * k)))},"
                            f"{fmt(r * math.sin(math.radians(30 + 60 * k)))}" for k in range(6))
            svg = (f'<polygon points="{hexa}" fill="{EQUIP}" stroke="{EQUIP_EDGE}" stroke-width="0.6" '
                   f'stroke-linejoin="round"/>' + _circle(0, 0, r * 0.42, EQUIP_DARK))
            els.append({"layer": hand_layer, "svg": svg, "anchor": ("point", att, False, 0), "pid": pid})
        else:
            hl = 7.5
            svg = (_rect(-hl - 4, -1.4, 2 * hl + 8, 2.8, 1, EQUIP_DARK)
                   + _rect(-hl - 8, -6.5, 6.5, 13, 2, EQUIP, EDGE) + _rect(hl + 1.5, -6.5, 6.5, 13, 2, EQUIP, EDGE))
            els.append({"layer": hand_layer, "svg": svg,
                        "anchor": ("point", att, True, prop.get("angle", 0)), "pid": pid})
    elif t == "barbell":
        r = prop.get("plate_r", 22.5)
        svg = (_circle(0, 0, r, EQUIP, EDGE) + _circle(0, 0, r * 0.62, EQUIP_DARK, ' opacity="0.35"')
               + _circle(0, 0, 2.6, EQUIP_DARK))
        els.append({"layer": prop.get("layer", "front"), "svg": svg, "anchor": ("point", att, False, 0), "pid": pid})
    elif t == "kettlebell":
        svg = (f'<path d="M-4.2 1.5 C-5.6 -6.5 5.6 -6.5 4.2 1.5" fill="none" stroke="{EQUIP}" stroke-width="2.4"/>'
               + _circle(0, 11, 10, EQUIP, EDGE) + _rect(-6.5, 18.2, 13, 3, 1.2, EQUIP_DARK))
        els.append({"layer": hand_layer, "svg": svg, "anchor": ("point", att, prop.get("rotate", False),
                                                                prop.get("angle", 0)), "pid": pid})
    elif t in ("band", "cable"):
        a = prop.get("from") or prop.get("pulley")
        b = prop.get("to") or att
        if t == "cable":
            px, py = prop["pulley"]
            if prop.get("tower", True):
                tw = prop.get("tower") if isinstance(prop.get("tower"), dict) else {}
                tx = tw.get("x", px + (6 if tw.get("side", 1) > 0 else -6))
                top = tw.get("top", max(py + 20, 200))
                beam = ""
                if abs(tx - px) > 1:
                    beam = _rect(min(px, tx), -py - 1.6, abs(tx - px), 3.2, 1.2, EQUIP_DARK, EDGE)
                W(beam + _rect(tx - 4, -top, 8, top, 2, EQUIP_DARK, EDGE), "back")
            W(_circle(px, -py, 4.6, EQUIP, EDGE) + _circle(px, -py, 1.4, EQUIP_DARK), "back")
            els.append({"layer": "back", "svg": "", "anchor": ("line", (px, py), b, 0.9, EQUIP_DARK), "pid": pid})
            hd = prop.get("handle", "d")
            if hd == "none":
                pass
            elif hd == "bar":
                L = prop.get("bar_length", 0)
                svg = _circle(0, 0, 3.2, EQUIP, EDGE) + _circle(0, 0, 1.2, EQUIP_DARK)
                if L:
                    svg = _rect(-L / 2, -1.6, L, 3.2, 1.6, EQUIP, EDGE)
                els.append({"layer": hand_layer, "svg": svg,
                            "anchor": ("point", b, True, prop.get("angle", 90)) if L else ("point", b, False, 0),
                            "pid": pid})
            elif hd == "v":
                svg = (f'<path d="M0 0 L-3 -7 L3 -7 Z" fill="none" stroke="{EQUIP}" stroke-width="2" '
                       f'stroke-linejoin="round"/>' + _circle(0, 0, 2.2, EQUIP, EDGE))
                els.append({"layer": hand_layer, "svg": svg, "anchor": ("point", b, False, 0), "pid": pid})
            elif hd == "rope":
                svg = _circle(0, 0, 2.3, EQUIP_DARK) + _circle(0, 3.4, 2.2, EQUIP, EDGE)
                els.append({"layer": hand_layer, "svg": svg, "anchor": ("point", b, True, 0), "pid": pid})
            else:
                svg = f'<path d="M-3.4 0 A3.6 3.6 0 0 1 3.4 0" fill="none" stroke="{EQUIP}" stroke-width="1.8"/>' \
                      + _circle(0, 0, 1.9, EQUIP, EDGE)
                els.append({"layer": hand_layer, "svg": svg, "anchor": ("point", b, False, 0), "pid": pid})
        else:
            els.append({"layer": prop.get("layer", "front"), "svg": "",
                        "anchor": ("line", tuple(a) if isinstance(a, list) else a, b, prop.get("w", 2.2),
                                   prop.get("color", "#7C8491")), "pid": pid})
    elif t == "bar2":   # Stange zwischen zwei Punkten (z. B. beide Haende), seitlich verlaengert
        els.append({"layer": prop.get("layer", "back"), "svg": "",
                    "anchor": ("line", prop["from"], prop["to"], prop.get("w", 3.2), EQUIP, prop.get("extend", 12)),
                    "pid": pid})
    else:
        raise ValueError(f"Unbekannter Requisiten-Typ: {t}")
    return els


# --------------------------------------------------------------------------
# SVG-Erzeugung
# --------------------------------------------------------------------------
DRAW_ORDER_SIDE = [("far", ["uarm_r", "farm_r", "hand_r"]), ("far", ["thigh_r", "shin_r", "foot_r"]),
                   ("farprops", []), ("mid", []),
                   ("body", ["torso_lo", "torso_up", "neck", "head"]),
                   ("near", ["thigh_l", "shin_l", "foot_l"]), ("near", ["uarm_l", "farm_l", "hand_l"]),
                   ("front", [])]
DRAW_ORDER_FRONT = [("mid", []), ("far", ["shin_r", "foot_r", "shin_l", "foot_l"]),
                    ("body", ["thigh_r", "thigh_l", "torso_lo", "torso_up", "neck", "head"]),
                    ("near", ["uarm_r", "farm_r", "hand_r", "uarm_l", "farm_l", "hand_l"]),
                    ("front", [])]


def _seg_shape_key(seg, fig, ex_props):
    base = seg.rsplit("_", 1)[0] if seg.endswith(("_l", "_r")) else seg
    if base == "hand":
        sd = seg[-1]
        mode = fig.hands.get(sd) or fig.hands.get("both")
        if not mode:
            held = any(isinstance(p.get("attach"), str) and p["attach"].endswith("_" + sd)
                       and p["attach"].startswith(("grip", "wrist", "palm")) for p in ex_props) \
                or any(p.get("type") == "cable" and str(p.get("to", "")).endswith("_" + sd) for p in ex_props)
            mode = "fist" if held or fig.view != "side" else "flat"
        return f"hand_{mode}"
    return base


def _seg_matrix(seg, off=(0.0, 0.0)):
    """Segment (Welt, y oben) -> (tx, ty, rot, s, sx, sy) in SVG-Koordinaten (y unten)."""
    ox, oy, th, s, f = seg[:5]
    return (ox + off[0], -(oy + off[1]), -th, s, 1.0, f)


def _geo(tx, ty, rot, s=1, sx=1.0, sy=1.0):
    return (tx, ty, rot, s, sx, sy)


def _tf_str(tx, ty, rot, s=1, sx=1.0, sy=1.0):
    out = f"translate({fmt(tx)}px,{fmt(ty)}px) rotate({fmt(rot)}deg)"
    kx = s * sx
    if abs(kx - 1) > 1e-4 or abs(sy - 1) > 1e-4:
        out += f" scale({kx:.4f},{sy:.4f})"
    return out


def _tf_attr(tx, ty, rot, s=1, sx=1.0, sy=1.0):
    out = f"translate({fmt(tx)} {fmt(ty)}) rotate({fmt(rot)})"
    kx = s * sx
    if abs(kx - 1) > 1e-4 or abs(sy - 1) > 1e-4:
        out += f" scale({kx:.4f} {sy:.4f})"
    return out


def _unwrap(seq):
    out = [seq[0]]
    for a in seq[1:]:
        prev = out[-1]
        while a - prev > 180:
            a -= 360
        while a - prev < -180:
            a += 360
        out.append(a)
    return out


class Renderer:
    def __init__(self, ex, muscles=None, prefix=None, style="muscle"):
        self.style = style            # muscle | silhouette | stick
        self.ex = ex
        self.fig = ex.fig
        from musclemap import zeichen_muskeln
        # Dehnung: mitgedehnte Nebenmuskeln (muscles.json `gedehnt`) wie gedehnte Hauptmuskeln gruen schraffiert
        self.mus = zeichen_muskeln(muscles or ex.data.get("muscles") or {"primary": [], "secondary": []})
        self.dehnung = self.mus.get("art") == "dehnung"
        self.prefix = prefix or ("f" + "".join(c for c in ex.id if c.isalnum())[:18])
        self.prop_els = []
        for pr in ex.props:
            self.prop_els += prop_elements(pr, self.fig)

    # ---- Geometrie pro Frame ---------------------------------------------
    def frame_geometry(self, params, propstate):
        segs = self.fig.segs(params)
        geo = {}
        far = set()
        if self.fig.view == "side":
            far = {k for k in segs if k.endswith("_r")}
        for name, sg in segs.items():
            off = FAR_OFFSET if name in far else (0.0, 0.0)
            geo[("seg", name)] = _seg_matrix(sg, off)
        for i, el in enumerate(self.prop_els):
            a = el["anchor"]
            st = propstate.get(el["pid"], {})
            dx, dy, da = st.get("dx", 0.0), st.get("dy", 0.0), st.get("angle", 0.0)
            if a[0] == "world":
                geo[("prop", i)] = _geo(dx, -dy, -da)
            elif a[0] == "point":
                p = self.fig.point(segs, a[1])
                off = FAR_OFFSET if (self.fig.view == "side" and a[1].endswith("_r")) else (0, 0)
                base_seg = self._point_seg(a[1])
                rot = -(segs[base_seg][2]) - a[3] if a[2] else -a[3]
                geo[("prop", i)] = _geo(p[0] + off[0], -(p[1] + off[1]), rot)
            elif a[0] == "line":
                A = self._resolve_anchor(a[1], segs)
                B = self._resolve_anchor(a[2], segs)
                ln = math.hypot(B[0] - A[0], B[1] - A[1])
                ext = a[5] if len(a) > 5 else 0
                if ext and ln > 0:
                    ux, uy = (B[0] - A[0]) / ln, (B[1] - A[1]) / ln
                    A = (A[0] - ux * ext, A[1] - uy * ext)
                    ln += 2 * ext
                ang = math.degrees(math.atan2(-(B[1] - A[1]), B[0] - A[0]))
                geo[("prop", i)] = _geo(A[0], -A[1], ang, 1, ln)
        return geo, segs

    def _point_seg(self, name):
        if name in self.fig.cpoints:
            return self.fig.cpoints[name][0]
        b, sd = name.rsplit("_", 1)
        return f"{self.fig.points[b][0]}_{sd}"

    def _resolve_anchor(self, a, segs):
        if isinstance(a, str):
            p = self.fig.point(segs, a)
            if self.fig.view == "side" and a.endswith("_r"):
                p = (p[0] + FAR_OFFSET[0], p[1] + FAR_OFFSET[1])
            return p
        return (float(a[0]), float(a[1]))

    # ---- Bausteine ---------------------------------------------------------
    def _colors(self, mid, far):
        if mid in self.mus.get("primary", []):
            if self.dehnung:
                return f"url(#{self.prefix}dehn{'f' if far else ''})", "p"
            return PRIMARY_FAR if far else PRIMARY, "p"
        if mid in self.mus.get("secondary", []):
            return SECONDARY_FAR if far else SECONDARY, "s"
        return None, None

    def seg_svg(self, seg, shape_key, far, mode="full"):
        """mode: full | stroke (nur dicke Kontur, fuer Vereinigungsumriss) | fill (ohne Kontur)."""
        shp = self.fig.shapes[shape_key]
        mirror_x = False  # Spiegelung der rechten Seite erfolgt ueber s = -1 im Segment-Transform
        pts = [(-p[0], p[1]) + tuple(p[2:]) for p in shp["outline"]] if mirror_x else shp["outline"]
        d = smooth_path(pts)
        fill = FIG_FAR if far else FIG_NEAR
        line = LINE_FAR if far else LINE_NEAR
        cid = f"{self.prefix}c{seg.replace('_', '')}"
        parts = []
        mus = []
        for mid, mpts in shp["muscles"]:
            col, kind = self._colors(mid, far)
            if not col:
                continue
            mp = [(-p[0], p[1]) for p in mpts] if mirror_x else mpts
            mus.append(f'<path class="{self.prefix}m{kind}" d="{smooth_path(mp, tension=0.6)}" fill="{col}"/>')
        if self.style == "silhouette":
            mus = []
        if mode == "stroke":
            return f'<path d="{d}" fill="none" stroke="{line}" stroke-width="1.5" stroke-linejoin="round"/>'
        if mode == "fill":
            parts.append(f'<path d="{d}" fill="{fill}"/>')
        else:
            parts.append(f'<path d="{d}" fill="{fill}" stroke="{line}" stroke-width="0.75" stroke-linejoin="round"/>')
        if mus:
            parts.append(f'<clipPath id="{cid}"><path d="{d}"/></clipPath>'
                         f'<g clip-path="url(#{cid})">{"".join(mus)}</g>')
            if mode == "full":
                parts.append(f'<path d="{d}" fill="none" stroke="{line}" stroke-width="0.75" stroke-linejoin="round"/>')
        for dd in shp.get("details", []):
            parts.append(f'<path d="{dd}" fill="none" stroke="{line}" stroke-width="0.6" stroke-linecap="round"/>')
        for (cx, cy, r) in shp.get("dots", []):
            parts.append(f'<circle cx="{fmt(cx)}" cy="{fmt(cy)}" r="{fmt(r)}" fill="{line}"/>')
        return "".join(parts)

    def stick_svg(self, seg, far):
        """Strichfigur-Variante: Knochenlinie + Gelenkpunkte."""
        col = "#8C949F" if far else "#5B6470"
        base = seg.rsplit("_", 1)[0] if seg.endswith(("_l", "_r")) else seg
        L = {"torso_lo": 22, "torso_up": 30, "neck": 8.5, "uarm": UA_LEN, "farm": FA_LEN, "hand": 8, "thigh": 43,
             "shin": 43, "foot": 0}.get(base, 0)
        if base == "head":
            return f'<circle cx="0" cy="11" r="10" fill="{col}"/>'
        if base == "foot":
            ln = (f'<path d="M0 0 L-6 -3 M-6 -3 L-6 16" stroke="{col}" stroke-width="3.6" stroke-linecap="round" '
                  f'fill="none"/>') if self.fig.view == "side" else \
                f'<path d="M0 0 L0 7" stroke="{col}" stroke-width="3.6" stroke-linecap="round"/>'
            return ln
        w = 5.5 if base.startswith("torso") else 4.2
        out = f'<path d="M0 0 L0 {L}" stroke="{col}" stroke-width="{w}" stroke-linecap="round"/>'
        if base in ("uarm", "farm", "thigh", "shin", "torso_up"):
            out += f'<circle cx="0" cy="0" r="3.4" fill="#FFFFFF" stroke="{col}" stroke-width="1.6"/>'
        return out

    def bbox_points(self, geo, segs):
        pts = []
        for (kind, name), g in geo.items():
            if kind == "seg":
                key = _seg_shape_key(name, self.fig, self.ex.props)
                tx, ty, rot, s, _sx, sy = g
                r = math.radians(rot)
                for p in self.fig.shapes[key]["outline"][::2]:
                    x, y = p[0] * s, p[1] * sy
                    pts.append((tx + x * math.cos(r) - y * math.sin(r), ty + x * math.sin(r) + y * math.cos(r)))
        return pts

    # ---- Ausgabe ---------------------------------------------------------
    def render(self, animate=True, keyframe=0, hints=True, size=(480, 360), title=None,
               viewbox=None, frames=None):
        ex = self.ex
        if frames is None:
            frames, total = ex.sample()
        else:
            total = frames[-1][0] if frames else 1.0
        if animate:
            use = frames
        else:
            kf = ex.kfs[keyframe]
            nxt = ex.kfs[(keyframe + 1) % len(ex.kfs)]
            use = [(0.0, kf["params"], ex._propstate(kf, nxt, 0.0), (keyframe, 0.0))]
        geos = []
        for (_t, prm, pst, _k) in use:
            geo, segs = self.frame_geometry(prm, pst)
            geos.append(geo)
        vb = viewbox or self.compute_viewbox(frames)
        # ---- Animierte Transform-Spuren --------------------------------------
        keys = list(geos[0].keys())
        css = []
        tf_attr = {}
        cls = {}
        times = [f[0] for f in use]
        for ki, key in enumerate(keys):
            seq = [g[key] for g in geos]
            rots = _unwrap([s[2] for s in seq])
            seq = [(s[0], s[1], r) + tuple(s[3:]) for s, r in zip(seq, rots)]
            first = seq[0]
            tf_attr[key] = _tf_attr(*first)
            static = all(max(abs(a - b) for a, b in zip(s_, first)) < 0.01 for s_ in seq)
            if animate and not static and total > 0:
                c = f"{self.prefix}a{ki}"
                cls[key] = c
                kfr = []
                last_pct = None
                for t, s in zip(times, seq):
                    pct = 100.0 * t / total
                    if last_pct is not None and pct - last_pct < 0.001:
                        pct = last_pct + 0.001
                    last_pct = pct
                    kfr.append(f"{pct:.3f}%{{transform:{_tf_str(*s)}}}")
                css.append(f"@keyframes {c}{{{''.join(kfr)}}}")
                css.append(f".{c}{{animation:{c} {total:.3f}s linear infinite}}")
        # ---- Ebenen zusammenbauen -------------------------------------------
        layers = {"floor": [], "back": [], "far": [], "farprops": [], "mid": [], "body": [], "near": [],
                  "front": [], "hints": []}

        def g_open(key):
            c = f' class="{cls[key]}"' if key in cls else ""
            return f'<g transform="{tf_attr[key]}"{c}>'

        order = DRAW_ORDER_SIDE if self.fig.view == "side" else DRAW_ORDER_FRONT
        for lay, seglist in order:
            uset = ("torso_lo", "torso_up", "neck")
            if self.fig.view in ("front", "back"):
                uset += ("thigh_l", "thigh_r")
            union = [sg for sg in seglist if sg in uset]
            for mode in (("stroke", "fill") if union and self.style != "stick" else ()):
                for seg in union:
                    shape_key = _seg_shape_key(seg, self.fig, ex.props)
                    layers[lay].append(g_open(("seg", seg)) + self.seg_svg(seg, shape_key, False, mode) + "</g>")
            for seg in seglist:
                if seg in union and self.style != "stick":
                    continue
                key = ("seg", seg)
                far = self.fig.view == "side" and seg.endswith("_r")
                shape_key = _seg_shape_key(seg, self.fig, ex.props)
                inner = self.stick_svg(seg, far) if self.style == "stick" else self.seg_svg(seg, shape_key, far)
                layers[lay].append(g_open(key) + inner + "</g>")
        for i, el in enumerate(self.prop_els):
            key = ("prop", i)
            a = el["anchor"]
            lay = el["layer"]
            if lay == "far":
                lay = "farprops"
            if a[0] == "floor":
                x0, x1 = vb[0] - 50, vb[0] + vb[2] + 50
                layers["floor"].append(f'<path d="M{fmt(x0)} 0.6 L{fmt(x1)} 0.6" stroke="{FLOOR_COL}" '
                                       f'stroke-width="1.2" fill="none"/>')
                continue
            if a[0] == "line":
                thick, col = a[3], a[4]
                svg = f'<rect x="0" y="{fmt(-thick / 2)}" width="1" height="{fmt(thick)}" fill="{col}"/>'
                if len(a) > 5:   # Stange: mit Kante
                    svg = (f'<rect x="0" y="{fmt(-thick / 2 - 0.6)}" width="1" height="{fmt(thick + 1.2)}" '
                           f'fill="{EQUIP_EDGE}"/>' + svg)
                layers[lay].append(g_open(key) + svg + "</g>")
                continue
            if a[0] == "world" and key not in cls and tf_attr[key].startswith("translate(0 0) rotate(0)"):
                layers[lay].append(el["svg"])
            else:
                layers[lay].append(g_open(key) + el["svg"] + "</g>")
        if hints:
            layers["hints"] += self.hints_svg(frames)
        if ex.data.get("isometric") and animate:
            css.append(f"@keyframes {self.prefix}pulse{{0%,100%{{opacity:1}}50%{{opacity:.55}}}}")
            css.append(f".{self.prefix}mp{{animation:{self.prefix}pulse 1.6s ease-in-out infinite}}")
        if animate:
            css.append("@media (prefers-reduced-motion:reduce){*{animation:none!important}}")
        # ---- Spiegelung (facing left) --------------------------------------
        body = "".join(layers["back"] + layers["far"] + layers["farprops"] + layers["mid"] + layers["body"]
                       + layers["near"] + layers["front"])
        floor = "".join(layers["floor"])
        vx, vy, vw, vh = vb
        if ex.facing == "left":
            body = f'<g transform="scale(-1 1)">{floor}{body}</g>'
            vx = -(vx + vw)
        else:
            body = floor + body
        style = f"<style>{''.join(css)}</style>" if css else ""
        if self.dehnung and self.style != "silhouette" and self.mus.get("primary"):
            from musclemap import dehn_pattern
            f = dehn_pattern(f"{self.prefix}dehnf").replace(f'fill="{STRETCH}"', f'fill="{STRETCH_FAR}"')
            style += f"<defs>{dehn_pattern(f'{self.prefix}dehn')}{f}</defs>"
        t = f"<title>{title}</title>" if title else ""
        w_attr = f'width="{size[0]}" height="{size[1]}" ' if size else ""
        return (f'<svg xmlns="http://www.w3.org/2000/svg" {w_attr}viewBox="{fmt(vx)} {fmt(vy)} {fmt(vw)} {fmt(vh)}">'
                f'{t}{style}{body}{"".join(layers["hints"])}</svg>')

    def compute_viewbox(self, frames, size=None, margin=10, ar_range=(1.0, 1.85)):
        """Zuschnitt nach Bounding-Box: Koerper ueber alle Frames + Handrequisiten + Geraete (ausser
        "crop": false). Seitenverhaeltnis wird auf ar_range (Breite/Hoehe) begrenzt."""
        if self.ex.data.get("viewbox"):
            return tuple(self.ex.data["viewbox"])
        xs, ys = [], []
        for (_t, prm, pst, _k) in frames[:: max(1, len(frames) // 30)] + [frames[-1]]:
            geo, segs = self.frame_geometry(prm, pst)
            for x, y in self.bbox_points(geo, segs):
                xs.append(x)
                ys.append(y)
            for i, el in enumerate(self.prop_els):
                if el["anchor"][0] == "point":
                    tx, ty = geo[("prop", i)][:2]
                    xs += [tx - 9, tx + 9]
                    ys += [ty - 9, ty + 9]
                    for bx, by in el.get("bbox", []):
                        xs.append(tx + bx)
                        ys.append(ty + by)
        for pr in self.ex.props:
            if pr.get("crop") is False:
                continue
            for x, y in _prop_bbox(pr):
                xs.append(x)
                ys.append(-y)
        for h in self.ex.data.get("hints", []):
            if h.get("type", "arrow") == "arrow":
                for x, y in (self._hint_points(h, frames) or []):
                    xs += [x - 5, x + 5]
                    ys += [-y - 5, -y + 5]
            elif h.get("type") == "label":
                x, y = h["at"]
                half = len(h["text"]) * h.get("size", 9) * 0.3
                xs += [x - half, x + half]
                ys += [-y - h.get("size", 9), -y + 3]
        has_floor = any(p.get("type") == "floor" for p in self.ex.props)
        x0, x1 = min(xs) - margin, max(xs) + margin
        y0 = min(ys) - margin
        y1 = 5.0 if has_floor else max(ys) + margin
        w, h = x1 - x0, y1 - y0
        lo, hi = ar_range
        if w / h < lo:
            nw = h * lo
            x0 -= (nw - w) / 2
            w = nw
        elif w / h > hi:
            nh = w / hi
            y0 -= (nh - h) * (0.75 if has_floor else 0.5)
            h = nh
        return (x0, y0, w, h)

    def _hint_points(self, h, frames):
        """Weltpunkte eines Bewegungspfeils (Bahn des Punkts zwischen zwei Keyframes, versetzt, gekuerzt)."""
        ex = self.ex
        a, b = h.get("from", 0), h.get("to", 1)
        pts = []
        for (_t, prm, pst, (ki, u)) in frames:
            if ki == a and (u > 0 or not pts):
                segs = self.fig.segs(prm)
                p = self.fig.point(segs, h["point"])
                if self.fig.view == "side" and h["point"].endswith("_r"):
                    p = (p[0] + FAR_OFFSET[0], p[1] + FAR_OFFSET[1])
                pts.append(p)
        segs = self.fig.segs(ex.kfs[b]["params"])
        pts.append(self.fig.point(segs, h["point"]))
        dx, dy = h.get("offset", [0, 0])
        pts = [(x + dx, y + dy) for x, y in pts]
        L = sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
        if L < 4:
            return None
        trim = h.get("trim", 0.12)
        return _trim_poly(pts, L * trim, L * trim)

    def hints_svg(self, frames):
        out = []
        ex = self.ex
        for h in ex.data.get("hints", []):
            typ = h.get("type", "arrow")
            if typ == "arrow":
                pts = self._hint_points(h, frames)
                if pts is None:
                    continue
                if ex.facing == "left":
                    pts = [(-x, y) for x, y in pts]
                sp = [(x, -y) for x, y in pts]
                d = "M" + " L".join(f"{fmt(x)} {fmt(y)}" for x, y in sp)
                (x1, y1), (x2, y2) = sp[-2], sp[-1]
                ang = math.atan2(y2 - y1, x2 - x1)
                hl, hw = 4.6, 3.4
                tip = (x2 + math.cos(ang) * 2.4, y2 + math.sin(ang) * 2.4)
                l1 = (tip[0] - hl * math.cos(ang) + hw * math.sin(ang), tip[1] - hl * math.sin(ang) - hw * math.cos(ang))
                l2 = (tip[0] - hl * math.cos(ang) - hw * math.sin(ang), tip[1] - hl * math.sin(ang) + hw * math.cos(ang))
                out.append(f'<path d="{d}" fill="none" stroke="{HINT_COL}" stroke-width="1.8" '
                           f'stroke-linecap="round" stroke-linejoin="round" opacity="0.95"/>'
                           f'<polygon points="{fmt(tip[0])},{fmt(tip[1])} {fmt(l1[0])},{fmt(l1[1])} '
                           f'{fmt(l2[0])},{fmt(l2[1])}" fill="{HINT_COL}"/>')
                if h.get("both"):
                    (x1, y1), (x2, y2) = sp[1], sp[0]
                    ang = math.atan2(y2 - y1, x2 - x1)
                    tip = (x2 + math.cos(ang) * 2.4, y2 + math.sin(ang) * 2.4)
                    l1 = (tip[0] - hl * math.cos(ang) + hw * math.sin(ang), tip[1] - hl * math.sin(ang) - hw * math.cos(ang))
                    l2 = (tip[0] - hl * math.cos(ang) - hw * math.sin(ang), tip[1] - hl * math.sin(ang) + hw * math.cos(ang))
                    out.append(f'<polygon points="{fmt(tip[0])},{fmt(tip[1])} {fmt(l1[0])},{fmt(l1[1])} '
                               f'{fmt(l2[0])},{fmt(l2[1])}" fill="{HINT_COL}"/>')
                if h.get("label"):
                    mx, my = sp[len(sp) // 2]
                    lx, ly = h.get("label_offset", [0, -6])
                    out.append(_text(mx + lx, my - ly if False else my + (-ly), h["label"]))
            elif typ == "label":
                x, y = h["at"]
                if ex.facing == "left":
                    x = -x
                out.append(_text(x, -y, h["text"], h.get("size", 9)))
        return out


def _text(x, y, s, size=9):
    return (f'<text x="{fmt(x)}" y="{fmt(y)}" text-anchor="middle" font-family="Inter,Roboto,Arial,sans-serif" '
            f'font-size="{fmt(size)}" font-weight="600" fill="{HINT_COL}">{s}</text>')


def _trim_poly(pts, a, b):
    def trim_start(p, d):
        out = list(p)
        while len(out) > 2 and d > 0:
            seg = math.dist(out[0], out[1])
            if seg > d:
                t = d / seg
                out[0] = (out[0][0] + (out[1][0] - out[0][0]) * t, out[0][1] + (out[1][1] - out[0][1]) * t)
                return out
            d -= seg
            out.pop(0)
        return out
    p = trim_start(pts, a)
    p = list(reversed(trim_start(list(reversed(p)), b)))
    return p


def _prop_bbox(pr):
    t = pr["type"]
    if pr.get("attach") and t in ("rect", "circle", "line", "poly"):
        return []
    if t == "bench":
        x, L, h = pr.get("at", [0, 43])[0], pr.get("length", 120), pr.get("height", 43)
        return [(x - L / 2, 0), (x + L / 2, h + 8)]
    if t == "mat":
        x0, x1 = pr.get("x", [-90, 90])
        return [(x0, 0), (x1, 2)]
    if t == "cable":
        px, py = pr["pulley"]
        return [(px - 6, py - 6), (px + 6, py + 6)]
    if t == "pullup_bar":
        x, y = pr["at"]
        return [(x, y + 10)]
    if t in ("rect",):
        (cx, cy), (w, h) = pr["at"], pr["size"]
        a = math.radians(pr.get("angle", 0))
        return [(cx + sx * w / 2 * math.cos(a) - sy * h / 2 * math.sin(a),
                 cy + sx * w / 2 * math.sin(a) + sy * h / 2 * math.cos(a)) for sx in (-1, 1) for sy in (-1, 1)]
    if t == "circle":
        (cx, cy), r = pr["at"], pr["r"]
        return [(cx - r, cy - r), (cx + r, cy + r)]
    if t == "line":
        return [tuple(pr["from"]), tuple(pr["to"])]
    if t == "poly":
        return [tuple(p) for p in pr["points"]]
    if t == "chair":
        x = pr.get("at", [0, 0])[0]
        return [(x, 0), (x + pr.get("depth", 42), pr.get("seat_height", 46) + 44)]
    if t == "ball":
        x, r = pr.get("at", [0, 0])[0], pr.get("r", 32.5)
        return [(x - r, 0), (x + r, 2 * r)]
    if t == "step":
        x = pr.get("at", [0, 0])[0]
        return [(x - pr.get("w", 80) / 2, 0), (x + pr.get("w", 80) / 2, pr.get("h", 20))]
    return []


# --------------------------------------------------------------------------
# Pruefung (leichtgewichtiger Schema-Check + Biomechanik)
# --------------------------------------------------------------------------
CONTACT_POINTS_SIDE = ["heel_l", "toe_l", "toe_tip_l", "knee_front_l", "head_top", "head_back", "fingertip_l",
                       "pelvis_back", "seat", "elbow_tip_l", "chest", "belly"]


def check(data):
    errs, warns = [], []
    for k in ("id", "view", "keyframes"):
        if k not in data:
            errs.append(f"Pflichtfeld fehlt: {k}")
    if errs:
        return errs, warns
    if data["view"] not in ("side", "front", "back"):
        errs.append("view muss 'side', 'front' oder 'back' sein")
    if not 1 <= len(data["keyframes"]) <= 4:
        errs.append("1-4 Keyframes erlaubt (2-4 fuer Animationen)")
    try:
        ex = Exercise(data, warns)
        frames, total = ex.sample()
    except (KeyError, ValueError) as e:
        errs.append(f"{type(e).__name__}: {e}")
        return errs, warns
    if len(data["keyframes"]) > 1 and not (1.5 <= total <= 4.5):
        warns.append(f"Wiederholungsdauer {total:.1f} s (Ziel 2-3 s)")
    has_floor = any(p.get("type") == "floor" for p in data.get("props", []))
    if has_floor and ex.view == "side":
        worst = 0
        for (_t, prm, _ps, _k) in frames:
            segs = ex.fig.segs(prm)
            for pn in CONTACT_POINTS_SIDE:
                try:
                    y = ex.fig.point(segs, pn)[1]
                except KeyError:
                    continue
                worst = min(worst, y)
        if worst < -1.5:
            warns.append(f"Koerper dringt {abs(worst):.1f} cm in den Boden ein")
    pts = set(ex.fig.point_names())
    pts |= {v for pr in data.get("props", []) for k in ("attach", "to", "from")
            for v in [pr.get(k)] if isinstance(v, str) and "+" in v and all(q in pts for q in v.split("+"))}
    for kf in data["keyframes"]:
        for f in kf.get("fix", []):
            if "point" in f and f["point"] not in pts:
                errs.append(f"Unbekannter Fixpunkt {f['point']}")
    for pr in data.get("props", []):
        for k in ("attach", "to"):
            v = pr.get(k)
            if isinstance(v, str) and v not in pts:
                errs.append(f"Requisit {pr.get('id')}: unbekannter Punkt {v}")
    return errs, list(dict.fromkeys(warns))


# --------------------------------------------------------------------------
# High-Level-API
# --------------------------------------------------------------------------
def render_exercise(data, muscles=None, size=(480, 360), style="muscle", hints=True, prefix=None):
    """-> dict(anim=svg, start=svg, end=svg, duration=s, warnings=[...])
    style: muscle (Standard) | silhouette | stick"""
    warns = []
    ex = Exercise(data, warns)
    if muscles is None:
        try:
            from musclemap import muscles_for_exercise
            muscles = muscles_for_exercise(ex.id)
        except (KeyError, ImportError):
            muscles = data.get("muscles")
    r = Renderer(ex, muscles, prefix=prefix, style=style)
    frames, total = ex.sample()
    vb = r.compute_viewbox(frames)
    size = (size[0], int(round(size[0] * vb[3] / vb[2])))
    name = data.get("name", ex.id)
    end_kf = data.get("end_keyframe", 1 if len(ex.kfs) > 1 else 0)
    out = {
        "anim": r.render(animate=True, size=size, title=name, viewbox=vb, frames=frames, hints=hints),
        "start": r.render(animate=False, keyframe=0, size=size, title=f"{name} - Start", viewbox=vb, frames=frames,
                          hints=hints),
        "end": r.render(animate=False, keyframe=end_kf, size=size, title=f"{name} - Ende", viewbox=vb,
                        frames=frames, hints=hints),
        "duration": total,
        "size": size,
        "viewbox": vb,
        "warnings": list(dict.fromkeys(warns)),
    }
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pose", nargs="?", help="Posen-Datei (JSON)")
    ap.add_argument("--points", choices=["side", "front", "back"], help="benannte Punkte einer Ansicht auflisten")
    ap.add_argument("-o", "--out", help="Ausgabe-Praefix (ohne .svg)")
    ap.add_argument("--check", action="store_true", help="nur pruefen")
    ap.add_argument("--size", default="480x360")
    a = ap.parse_args()
    if a.points:
        print("\n".join(Figure(a.points).point_names()))
        return
    if not a.pose:
        ap.error("Posen-Datei fehlt")
    data = load_json(a.pose)
    errs, warns = check(data)
    for w in warns:
        print("WARNUNG:", w)
    for e in errs:
        print("FEHLER:", e)
    if errs:
        sys.exit(1)
    if a.check:
        print("OK" if not warns else "OK (mit Warnungen)")
        return
    w, h = (int(v) for v in a.size.split("x"))
    res = render_exercise(data, size=(w, h))
    pre = a.out or os.path.join(PROJECT, "out", data["id"])
    for k, suf in (("anim", ""), ("start", "_start"), ("end", "_ende")):
        with open(pre + suf + ".svg", "w", encoding="utf-8") as f:
            f.write(res[k])
    print(f"geschrieben: {pre}.svg, {pre}_start.svg, {pre}_ende.svg  ({res['duration']:.2f} s)")


if __name__ == "__main__":
    main()
