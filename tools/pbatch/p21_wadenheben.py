"""P21 / Familie wadenheben: Eichpose wadenheben (Zehengelenk, Rig-Paket 27.12.2026).
Startwerte: out/review/rig_paket/probe/p_wadenheben.py.  Spuren: Basis, Fehler nicht-ganz-hoch, Anpassung halt.
knie-aussen bewusst NICHT gebaut (Rig ohne Fuss-Inversion; Opus entscheidet).
Tempo/Cues/Texte = descriptions.json (Regel Gate 10, wie p18), nicht 0,9/1,4 aus der Probe.
Aufruf: p21_wadenheben.py"""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *  # noqa

ARME = {"shoulder_l": 4, "shoulder_plane_l": 70, "elbow_l": 8}
STAND = {"knee_l": 1, "hip_l": 0, "hip_abd_l": -2}                     # hip_abd -2: Knie ueber den Zehen
FIX_U = [fx("heel_l", at=[-5, 0, None]), fx("ball_l", on="floor")]
FIX_O = [fx("ball_l", at="keep"), fx("toe_l", on="floor")]             # Zehen flach, Ballen = Drehpunkt


def oben_pose(ankle):
    return dict(STAND, ankle_l=ankle, toe_l=-ankle)


unten = {"name": "unten", "pose": dict(ARME, root=[0, 94.1, 0], trunk=1, ankle_l=0, toe_l=0, **STAND),
         "fix": FIX_U, "free": ["root"], "hold": 0.3}
oben = {"name": "oben", "pose": oben_pose(-40), "fix": FIX_O, "free": ["root", "toe"], "hold": 1.0}

# Anpassung halt: nur die linke Hand am Gelaender vorn-seitlich.  Dafuer mirror false (Abweichung von der Probe):
# bei mirror true verlangt A1 den Griffkontakt auch fuer die rechte Hand.  Basis/Fehler werden in beidseitig()
# exakt symmetrisch ausgeschrieben (Werte und Fusskontakte _r = _l).
RY, RZ = 92.0, 27.0
RAIL = [{"type": "cyl", "at": [30.0, RY, RZ], "axis": [0, 0, 1], "r": 2.0, "length": 18, "color": "equip"},
        {"type": "box", "at": [30.0, (RY - 2) / 2, RZ], "size": [4, RY - 2, 4], "color": "equip_dark"},
        {"type": "box", "at": [32.0, 1.0, RZ], "size": [16, 2, 12], "color": "equip_dark"}]
RECHTS = {"shoulder_r": 4, "shoulder_plane_r": 70, "elbow_r": 8}      # rechter Arm haengt wie in der Basis
GRIFF = [fx("grip_l", at=[30.0, RY, RZ])]
halt = {"id": "halt", "titel": "Mit einer Hand festhalten", "text": "Mit einer Hand an Wand oder Geländer festhalten.",
        "marke": {"point": "wrist_l", "kf": "unten"}, "props": [{"type": "floor", "cx": 0, "w": 200, "d": 120}] + RAIL,
        "keyframes": {
            "unten": {"pose": dict(RECHTS, shoulder_l=25, shoulder_plane_l=25, elbow_l=50), "fix": FIX_U + GRIFF,
                      "free": ["root", "arm"]},
            "oben": {"pose": dict(oben_pose(-40), **RECHTS), "fix": FIX_O + GRIFF, "free": ["root", "toe", "arm"]}}}

d = {"id": "wadenheben", "version": 2, "mirror": False, "asymmetrisch": True,
     "views": [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"}, {"id": "front", "cam": "front", "titel": "Front"}],
     "props": [{"type": "floor", "cx": 0, "w": 200, "d": 120}],
     "keyframes": [unten, oben], "end_keyframe": "oben",
     "tempo": [{"dauer": 1.0, "typ": "konzentrisch"}, {"dauer": 2.0, "typ": "exzentrisch"}],
     "phasen": {"unten": {"titel": "Unten", "sr": "Stand, Fersen am Boden, Knie fast gestreckt."},
                "oben": {"titel": "Oben", "sr": "Fersen hoch, Gewicht auf den Fußballen."}},
     "cues": [{"phase": "unten", "offset": 0.1, "text": "Fersen hoch.", "wdh": "jede"},
              {"phase": "oben", "offset": 0.0, "text": "Oben kurz halten.", "wdh": "erste"},
              {"phase": "oben", "offset": 1.1, "text": "Langsam absenken.", "wdh": "erste"}],
     "pfeile": [{"point": "heel_l", "von": "unten", "nach": "oben", "offset": [-9, 0, 8], "views": ["seite"]}],
     "fehler": [{"id": "nicht-ganz-hoch", "titel": "Nicht ganz hoch",
                 "text": "Bis zur höchsten Position auf die Zehen kommen.",
                 "marker": {"point": "heel_l", "r": 7, "views": ["seite"], "kf": ["oben"]},
                 "keyframes": {"oben": {"pose": oben_pose(-14), "fix": FIX_O, "free": ["root", "toe"]}}}],
     "anpassungen": [halt]}

def beidseitig(kf):
    """_r = _l fuer alle Vorgaben und Fusskontakte, die nicht ausdruecklich rechts gesetzt sind."""
    p = kf["pose"]
    for k in [k for k in p if k.endswith("_l")]:
        p.setdefault(k[:-2] + "_r", p[k])
    kf["fix"] = kf["fix"] + [dict(f, point=f["point"][:-2] + "_r") for f in kf["fix"]
                             if f["point"].split("_")[0] in ("heel", "ball", "toe")]


for kf in d["keyframes"] + [k for spur in d["fehler"] + d["anpassungen"] for k in spur["keyframes"].values()]:
    beidseitig(kf)

if __name__ == "__main__":
    write(d)
    check(d["id"])
