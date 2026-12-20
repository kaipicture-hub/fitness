"""P3 / ruder-maschine (Eichpose rudern-maschine) und beinstrecker (Eichpose beinstrecker)."""
import sys, os, copy, json, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
FLOOR = {"type": "floor", "cx": 0, "w": 230, "d": 140}
which = sys.argv[1] if len(sys.argv) > 1 else "beide"
# ---------------------------------------------------------------- ruder-maschine
SY = 46.0
PADX = float(os.environ.get("PADX", 21))
SEAT = {"type": "maschinensitz", "ohne_lehne": True, "pivot": [-8, SY], "sitz_laenge": 36, "w": 38,
        "brustpolster": [PADX, 106, 30, 24]   # S7-Fix: schmaler (Arme laufen seitlich vorbei)}
LEV = {"type": "hebelarm", "pivot": [78, 100], "pivot_z": 34, "to": "grip_l", "griff": "d"}
CONT = [{"point": "seat", "on": {"y": SY}}, {"point": "chest", "at": [PADX, None, None]},
        {"point": "heel_l", "at": [34, 0, None]}, {"point": "ball_l", "on": "floor"}]
KEEP = [dict(f, at="keep") if f.get("point") == "heel_l" else f for f in CONT]
if which in ("rudern", "beide"):
    d = {"id": "ruder-maschine", "version": 2,
         "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
                   {"id": "ruecken", "cam": "back", "pitch": 14, "titel": "Rücken"}],
         "props": [FLOOR, SEAT, LEV],
         "keyframes": [
            {"name": "vorn", "pose": {"root": [0, 57], "trunk": 4, "hip_l": 88, "hip_abd_l": 4, "knee_l": 95, "neck": 4,
                                      "shoulder_l": 82, "shoulder_plane_l": 12, "elbow_l": 12, "scap_pro_l": 2, "scap_elev_l": 0},
             "fix": CONT + [{"point": "grip_l", "to": "shoulder_l", "offset": [52, -10, None]}],
             "free": ["root", "trunk", "neck", "leg", "shoulder", "shoulder_plane", "elbow", "scap"], "hold": 0.2},
            {"name": "hinten", "pose": {"shoulder_l": -25, "shoulder_plane_l": -35, "elbow_l": 108, "scap_pro_l": -4, "scap_elev_l": 0},
             "fix": KEEP + [{"point": "grip_l", "to": "shoulder_l", "offset": [20, -24, None]}], "hold": 0.35}],
         "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.0, "typ": "exzentrisch"}],
         "end_keyframe": "hinten",
         "phasen": {"vorn": {"titel": "Vorn", "sr": "Brust am Polster, Arme nach vorn gestreckt, Schultern unten, Rücken gerade."},
                    "hinten": {"titel": "Hinten", "sr": "Griffe zu den Rippen, Ellbogen hinter dem Rumpf, Schulterblätter zusammen, Brust bleibt am Polster."}},
         "cues": [{"phase": "vorn", "offset": 0, "text": "Brust bleibt am Polster.", "wdh": "erste"},
                  {"phase": "hinten", "offset": -0.4, "text": "Ellbogen nach hinten.", "wdh": "erste"},
                  {"phase": "hinten", "offset": 0.1, "text": "Schulterblätter zusammen.", "wdh": "jede"}],
         "pfeile": [{"point": "grip_l", "von": "vorn", "nach": "hinten", "offset": [0, 12, 0], "beide_enden": True, "views": ["seite"]},
                    {"point": "elbow_l", "von": "vorn", "nach": "hinten", "offset": [0, 0, 8], "views": ["ruecken"]}]}
    d["fehler"] = [
     {"id": "brust-loest-sich", "titel": "Brust löst sich", "text": "Brust bleibt am Polster, der Zug kommt aus dem Rücken.",
      "marker": {"point": "upper_back", "r": 13, "views": ["seite"], "kf": ["hinten"]},
      "keyframes": {"hinten": {"pose": {"trunk": -20, "hip_l": 61}, "fix": [f for f in KEEP if f.get("point") != "chest"] + [{"point": "grip_l", "to": "shoulder_l", "offset": [36, -14, None]}],
                               "free": ["root", "neck", "leg", "shoulder", "shoulder_plane", "elbow", "scap"]}}},
     {"id": "schultern-hoch", "titel": "Schultern hochgezogen", "text": "Schultern nach unten ziehen, Nacken lang.",
      "marker": {"point": "shoulder_top_l", "r": 9, "views": ["ruecken"], "kf": ["hinten"]},
      "keyframes": {"hinten": {"pose": {"scap_elev_l": 6, "neck": 16}}}}]
    write(d); check("ruder-maschine", os.environ.get("OK") == "1")
# ---------------------------------------------------------------- beinstrecker
if which in ("bein", "beide"):
    BA = 84
    PIV = (-10.0, SY)
    a = math.radians(BA)
    LINE = [[PIV[0], PIV[1]], [round(PIV[0] - math.cos(a) * 92, 2), round(PIV[1] + math.sin(a) * 92, 2)]]
    GR = {"x": 22, "y": SY + 12, "z": 24, "laenge": 14}     # Seitengriffe am Sitz (Hand-Kontakt), je Seite z +-24
    SEAT2 = {"type": "maschinensitz", "winkel": BA, "pivot": list(PIV), "w": 38, "sitz_laenge": 42, "lehne_laenge": 92, "kopf": True, "griffe": GR}
    HAND = {"point": "grip_l", "at": [GR["x"], GR["y"], GR["z"]]}
    LEV2 = {"type": "hebelarm", "pivot": [38, 50], "pivot_z": 26, "to": "shin_low_l", "griff": "polster", "polster_dx": 0, "polster_r": 4.8}
    C2 = [{"point": "upper_back", "on": LINE}, {"point": "pelvis_back", "on": LINE}, {"point": "seat", "on": {"y": SY}}]
    d = {"id": "beinstrecker", "version": 2,
         "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
                   {"id": "front", "cam": "front", "pitch": 8, "titel": "Front"}],
         "props": [FLOOR, SEAT2, LEV2],
         "keyframes": [
            {"name": "gebeugt", "pose": {"root": [0, 57], "trunk": -8, "hip_l": 84, "hip_abd_l": 4, "knee_l": 90, "ankle_l": 0, "neck": -1,
                                         "shoulder_l": -10, "elbow_l": 55},
             "fix": C2 + [HAND], "free": ["root", "trunk", "neck", "leg", "arm"], "hold": 0.15},
            {"name": "gestreckt", "pose": {"knee_l": 8}, "fix": C2 + [{"point": "grip_l", "at": "keep"}], "hold": 0.4}],
         "tempo": [{"dauer": 1.1, "typ": "konzentrisch"}, {"dauer": 1.7, "typ": "exzentrisch"}],
         "end_keyframe": "gestreckt",
         "phasen": {"gebeugt": {"titel": "Gebeugt", "sr": "Rücken an der Lehne, Knie etwa 90 Grad, Polster liegt knapp über den Füßen, Hände an den Haltegriffen."},
                    "gestreckt": {"titel": "Gestreckt", "sr": "Beine fast gestreckt, Knie nicht durchgedrückt, Oberschenkel angespannt, Rücken bleibt an der Lehne."}},
         "cues": [{"phase": "gebeugt", "offset": 0, "text": "Rücken an der Lehne.", "wdh": "erste"},
                  {"phase": "gestreckt", "offset": 0, "text": "Oben Spannung halten.", "wdh": "jede"},
                  {"phase": "gestreckt", "offset": 0.9, "text": "Langsam zurück.", "wdh": "erste"}],
         "pfeile": [{"point": "ankle_l", "von": "gebeugt", "nach": "gestreckt", "offset": [8, 0, 0], "views": ["seite"]}]}
    # Fehlerspur "schwung": Geraet unveraendert (S2). Becken rutscht nach vorn, Oberkoerper lehnt sich zurueck und holt Schwung.
    # Opus-Gate 2 (09.12.): vorher upper_back auf der Lehnenlinie -> Kopf 9 cm in der Kopfstuetze (head_back -9,4, head_top -3,5).
    # Bei Ruecklage ueber den Lehnenwinkel hinaus liegt nur der Hinterkopf an; der Ruecken loest sich vom Polster.
    C_SCHW = [{"point": "head_back", "on": LINE}, {"point": "seat", "on": {"y": SY}}, HAND]
    SCHW_POSE = {"trunk": int(os.environ.get("SCHW_TRUNK", -24)), "hip_l": 100}  # Opus-Gate 2: trunk fest (nicht frei), sonst richtet der Loeser auf -14 auf
    d["fehler"] = [
     {"id": "brust-loest-sich", "titel": "Brust löst sich", "text": "Brust bleibt am Polster, der Zug kommt aus dem Rücken.",
      "marker": {"point": "upper_back", "r": 13, "views": ["seite"], "kf": ["hinten"]},
      "keyframes": {"hinten": {"pose": {"trunk": -20, "hip_l": 61}, "fix": [f for f in KEEP if f.get("point") != "chest"] + [{"point": "grip_l", "to": "shoulder_l", "offset": [36, -14, None]}],
                               "free": ["root", "neck", "leg", "shoulder", "shoulder_plane", "elbow", "scap"]}}},
     {"id": "schultern-hoch", "titel": "Schultern hochgezogen", "text": "Schultern nach unten ziehen, Nacken lang.",
      "marker": {"point": "shoulder_top_l", "r": 9, "views": ["ruecken"], "kf": ["hinten"]},
      "keyframes": {"hinten": {"pose": {"scap_elev_l": 6, "neck": 16}}}}]
    write(d); check("ruder-maschine", os.environ.get("OK") == "1")
# ---------------------------------------------------------------- beinstrecker
if which in ("bein", "beide"):
    BA = 84
    PIV = (-10.0, SY)
    a = math.radians(BA)
    LINE = [[PIV[0], PIV[1]], [round(PIV[0] - math.cos(a) * 92, 2), round(PIV[1] + math.sin(a) * 92, 2)]]
    GR = {"x": 22, "y": SY + 12, "z": 24, "laenge": 14}     # Seitengriffe am Sitz (Hand-Kontakt), je Seite z +-24
    SEAT2 = {"type": "maschinensitz", "winkel": BA, "pivot": list(PIV), "w": 38, "sitz_laenge": 42, "lehne_laenge": 92, "kopf": True, "griffe": GR}
    HAND = {"point": "grip_l", "at": [GR["x"], GR["y"], GR["z"]]}
    LEV2 = {"type": "hebelarm", "pivot": [38, 50], "pivot_z": 26, "to": "shin_low_l", "griff": "polster", "polster_dx": 0, "polster_r": 4.8}
    C2 = [{"point": "upper_back", "on": LINE}, {"point": "pelvis_back", "on": LINE}, {"point": "seat", "on": {"y": SY}}]
    d = {"id": "beinstrecker", "version": 2,
         "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"},
                   {"id": "front", "cam": "front", "pitch": 8, "titel": "Front"}],
         "props": [FLOOR, SEAT2, LEV2],
         "keyframes": [
            {"name": "gebeugt", "pose": {"root": [0, 57], "trunk": -8, "hip_l": 84, "hip_abd_l": 4, "knee_l": 90, "ankle_l": 0, "neck": -1,
                                         "shoulder_l": -10, "elbow_l": 55},
             "fix": C2 + [HAND], "free": ["root", "trunk", "neck", "leg", "arm"], "hold": 0.15},
            {"name": "gestreckt", "pose": {"knee_l": 8}, "fix": C2 + [{"point": "grip_l", "at": "keep"}], "hold": 0.4}],
         "tempo": [{"dauer": 1.1, "typ": "konzentrisch"}, {"dauer": 1.7, "typ": "exzentrisch"}],
         "end_keyframe": "gestreckt",
         "phasen": {"gebeugt": {"titel": "Gebeugt", "sr": "Rücken an der Lehne, Knie etwa 90 Grad, Polster liegt knapp über den Füßen, Hände an den Haltegriffen."},
                    "gestreckt": {"titel": "Gestreckt", "sr": "Beine fast gestreckt, Knie nicht durchgedrückt, Oberschenkel angespannt, Rücken bleibt an der Lehne."}},
         "cues": [{"phase": "gebeugt", "offset": 0, "text": "Rücken an der Lehne.", "wdh": "erste"},
                  {"phase": "gestreckt", "offset": 0, "text": "Oben Spannung halten.", "wdh": "jede"},
                  {"phase": "gestreckt", "offset": 0.9, "text": "Langsam zurück.", "wdh": "erste"}],
         "pfeile": [{"point": "ankle_l", "von": "gebeugt", "nach": "gestreckt", "offset": [8, 0, 0], "views": ["seite"]}]}
    LINE2 = [[PIV[0], PIV[1]], [round(PIV[0] - math.cos(math.radians(66)) * 92, 2), round(PIV[1] + math.sin(math.radians(66)) * 92, 2)]]
    SEAT_FLACH = dict(SEAT2, winkel=66)
    C_FLACH = [{"point": "upper_back", "on": LINE2}, {"point": "pelvis_back", "on": LINE2}, {"point": "seat", "on": {"y": SY}}]
    d["fehler"] = [
     {"id": "schwung", "titel": "Schwung aus dem Körper", "text": "Rücken fest an der Lehne, Gewicht senken.",
      "marker": {"point": "chest", "r": 13, "views": ["seite"], "kf": ["gestreckt"]},
      "keyframes": {"gebeugt": {"pose": dict(SCHW_POSE, shoulder_l=-33, elbow_l=75), "fix": C_SCHW, "free": ["root", "neck", "leg", "arm"]},
                    "gestreckt": {"pose": SCHW_POSE, "fix": C_SCHW + [], "free": ["root", "neck", "leg", "arm"]}}},
     {"id": "huefte-hebt-ab", "titel": "Hüfte hebt ab", "text": "Becken am Sitz halten.",
      "marker": {"point": "root", "r": 13, "views": ["seite"], "kf": ["gestreckt"]},
      "keyframes": {"gestreckt": {"pose": {"hip_l": 62}, "fix": [f for f in C2 if f.get("point") not in ("pelvis_back", "seat")] + [{"point": "root", "on": {"y": 63}}, HAND],
                                  "free": ["root", "neck", "leg", "arm"]}}}]
    d["anpassungen"] = [
     {"id": "rom-90-45", "titel": "Nur zwischen 90° und 45° Kniewinkel", "text": "Leichtes Gewicht, nur zwischen 90 und 45 Grad bewegen.",
      "marke": {"point": "ankle_l", "kf": "gestreckt", "views": ["seite"]},
      "keyframes": {"gestreckt": {"pose": {"knee_l": 45}}}}]
    write(d); check("beinstrecker", os.environ.get("OK") == "1")
