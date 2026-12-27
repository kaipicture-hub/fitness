"""P18 / Familie kniebeuge: kniebeuge (Eichpose, Opus-Normentwurf 27.12.2026), goblet-squat, lh-kniebeuge, wandsitz
(Kopien der Eichpose).  Startwerte: opus_normen_naechste/probe/p_kniebeuge.py.  Aufruf: p18_kniebeuge.py [id ...]"""
import sys, os, copy
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

KZ = 14.0                                   # Knie-z ueber 2./3. Zeh
BH = 46                                     # Boxhoehe
FLOOR = {"type": "floor", "cx": 0, "w": 180, "d": 120}
FEET = [{"point": "heel_l", "at": [0, 0, None]}, {"point": "ball_l", "on": "floor"}]
KEEPF = [{"point": "heel_l", "at": "keep"}, {"point": "ball_l", "at": "keep"}]
ARMS = {"shoulder_l": -13, "shoulder_plane_l": 17, "shoulder_rot_l": 20, "elbow_l": 141, "wrist_l": -1}
BRUST = [{"point": "palm_l", "to": "chest_mid", "offset": [7, 0, 9]}]
LEGF = ["root", "hip", "hip_abd", "hip_rot", "knee", "ankle", "arm"]
LEGU = ["root", "hip", "hip_abd", "hip_rot", "arm"]          # Umkehr: Knie/Sprunggelenk vorgegeben
# knie-innen: Huefte fest 138 (nicht frei), Knie-dz -6,0 -> 0 Warnungen (Sweep; Probe mit hip frei: 6 Warnungen)
VALGUS_FREE = ["root", "hip_abd", "hip_rot", "knee", "ankle", "arm"]
VIEWS = [{"id": "seite", "cam": "side", "yaw": 12, "titel": "Seite"}, {"id": "front", "cam": "front", "pitch": 6, "titel": "Front"}]


def knie(dz=0):
    return {"point": "knee_l", "at": [None, None, KZ + dz]}


def box_props():
    return [{"type": "box", "at": [-48, BH - 2, 0], "size": [40, 4, 40], "color": "equip_light"},
            {"type": "box", "at": [-50, (BH - 4) / 2, 0], "size": [34, BH - 4, 34], "color": "equip"}]


BRETT = {"type": "box", "at": [-2, 1.5, 0], "size": [12, 3, 60], "color": "equip_light"}


def marker(point, view, r=7, **kw):
    return dict({"point": point, "r": r, "views": [view], "kf": ["unten"]}, **kw)


def rumpf(arms, armfix, *, trunk, root, hip, knee, ankle, hip_abd=3, hip_rot=-4, spine=4, neck=4, st_free=("arm",), legu=LEGU):
    stand = {"name": "stand", "pose": dict(arms[0], root=[2, 93], trunk=2, spine=0, neck=2, hip_l=2, hip_abd_l=1, hip_rot_l=-3, knee_l=3, ankle_l=2),
             "fix": FEET + armfix, "free": ["root", "trunk", "hip", "knee", "ankle"] + list(st_free), "hold": 0.3}
    unten = {"name": "unten", "pose": dict(arms[1], root=root, trunk=trunk, spine=spine, neck=neck, hip_l=hip, hip_abd_l=hip_abd,
                                           hip_rot_l=hip_rot, knee_l=knee, ankle_l=ankle),
             "fix": KEEPF + [knie()] + armfix, "free": list(legu), "hold": 0.2}
    return stand, unten


def basis(i, stand, unten, sr, cues, pfeil="root", props=(FLOOR,), tempo=(2.0, 1.2), pfeil_off=(-8, 0, 16)):
    return {"id": i, "version": 2, "views": copy.deepcopy(VIEWS), "props": [dict(p) for p in props],
            "keyframes": [stand, unten], "end_keyframe": "unten",
            "tempo": [{"dauer": tempo[0], "typ": "exzentrisch"}, {"dauer": tempo[1], "typ": "konzentrisch"}],
            "phasen": {"stand": {"titel": "Stand", "sr": sr[0]}, "unten": {"titel": "Unten", "sr": sr[1]}},
            "cues": [{"phase": "stand", "offset": 0.0, "text": cues[0], "wdh": "erste"},
                     {"phase": "unten", "offset": -0.6, "text": cues[1], "wdh": "erste"},
                     {"phase": "unten", "offset": 0.1, "text": cues[2], "wdh": "jede"}],
            "pfeile": [{"point": pfeil, "von": "stand", "nach": "unten", "offset": list(pfeil_off), "beide_enden": True, "views": ["seite"]}],
            "fehler": [], "anpassungen": []}


def knie_innen(unten_fix, arm=True):
    return {"id": "knie-innen", "titel": "Knie fallen nach innen", "text": "Knie in Richtung der Zehen nach außen drücken.",
            "marker": marker("knee_l", "front", offset_by_view={"front": [22, -4]}),
            "keyframes": {"unten": {"pose": {"hip_rot_l": 16, "hip_abd_l": -4, "hip_l": 138},
                                    "fix": KEEPF + [knie(-6.0)] + unten_fix, "free": VALGUS_FREE if arm else VALGUS_FREE[:-1]}}}


def fersen_fehler(unten_fix, free=LEGU):
    return {"id": "fersen-heben-ab", "titel": "Fersen heben ab", "text": "Gewicht über der Fußmitte halten, Hüfte nach hinten schieben.",
            "marker": marker("heel_l", "seite"),
            "keyframes": {"unten": {"pose": {"ankle_l": 13}, "fix": [{"point": "ball_l", "at": "keep"}, knie()] + unten_fix, "free": list(free)}}}


def anp_box(props, fix, pose, free=LEGF):
    return {"id": "tiefe-box", "titel": "Nur bis auf Stuhl/Box", "text": "Nur so tief, bis das Gesäß die Box berührt.",
            "marke": {"point": "seat", "kf": "unten"}, "props": props + box_props(),
            "keyframes": {"unten": {"pose": pose, "fix": KEEPF + [{"point": "seat", "on": {"y": BH}}, knie()] + fix, "free": list(free)}}}


def anp_ferse(props, fix, st_free=("arm",), legu=LEGU):
    return {"id": "ferse-erhoeht", "titel": "Fersen erhöht", "text": "Fersen auf ein flaches Brett oder zwei Scheiben stellen.",
            "marke": {"point": "knee_l", "kf": "unten"}, "props": props + [dict(BRETT)],
            "keyframes": {"stand": {"pose": {"ankle_l": -6},
                                    "fix": [{"point": "heel_l", "at": [0, 3, None]}, {"point": "ball_l", "on": "floor"}] + fix,
                                    "free": ["root", "trunk", "hip", "knee", "ankle"] + list(st_free)},
                          "unten": {"pose": {"ankle_l": 16, "knee_l": 116}, "fix": KEEPF + [knie()] + fix, "free": list(legu)}}}


# ------------------------------------------------------------------ Eichpose
def kniebeuge():
    st, un = rumpf((ARMS, ARMS), BRUST, trunk=44, root=[-24, 47], hip=135, knee=122, ankle=30)
    d = basis("kniebeuge", st, un,
              ("Aufrecht, Füße etwa hüftbreit, Hände vor der Brust.",
               "Oberschenkel etwa waagerecht, Oberkörper vorgeneigt, Rücken gerade, Knie über den Füßen."),
              ("Bauch fest.", "Hüfte nach hinten, tief.", "Aus den Füßen hoch."))
    rund = {"id": "ruecken-rund", "titel": "Rücken rundet sich unten", "text": "Brust offen halten, nur so tief wie der Rücken gerade bleibt.",
            "marker": marker("upper_back", "seite", r=9),
            "keyframes": {"unten": {"pose": {"spine": 28, "trunk": 38, "shoulder_l": -9, "elbow_l": 144}, "fix": KEEPF + [knie()], "free": LEGU[:-1]}}}
    d["fehler"] = [knie_innen(BRUST), fersen_fehler(BRUST), rund]
    d["anpassungen"] = [anp_box([FLOOR], BRUST, {"root": [-28, 54], "trunk": 34, "hip_l": 112, "knee_l": 104, "ankle_l": 21}),
                        anp_ferse([FLOOR], BRUST)]
    return d


# ------------------------------------------------------------------ Varianten
def goblet():
    db = {"type": "dumbbell", "attach": "grip_l+grip_r", "axis": [0, 1, 0], "at": [0, -7, 0]}
    arms = {"shoulder_l": 5, "shoulder_plane_l": 25, "shoulder_rot_l": 35, "elbow_l": 135, "wrist_l": 0}
    hold = [{"point": "grip_l", "to": "chest_mid", "offset": [9, 4, 6]}]
    st, un = rumpf((arms, arms), hold, trunk=30, root=[-21, 47], hip=124, knee=124, ankle=31)
    d = basis("goblet-squat", st, un,
              ("Stand, Kurzhantel senkrecht mit beiden Händen dicht vor der Brust.",
               "Tiefe Position, Oberkörper recht aufrecht, Hantel an der Brust, Ellbogen innerhalb der Knie."),
              ("Hantel eng an die Brust.", "Ellbogen zwischen die Knie.", "Aufrecht hoch."), props=(FLOOR, db))
    d["hands"] = {"both": "fist"}
    sinkt = {"id": "hantel-sinkt", "titel": "Hantel sinkt nach vorn", "text": "Ellbogen unten halten und die Hantel an die Brust ziehen.",
             "marker": marker("grip_l", "seite", r=8),
             "keyframes": {"unten": {"pose": {"shoulder_l": 30, "shoulder_plane_l": 15, "elbow_l": 80},
                                     "fix": KEEPF + [knie(), {"point": "grip_l", "to": "chest_mid", "offset": [30, -18, 6]}], "free": list(LEGU)}}}
    d["fehler"] = [knie_innen(hold), sinkt]
    d["anpassungen"] = [anp_box([FLOOR, db], hold, {"root": [-28, 54], "trunk": 24, "hip_l": 104, "knee_l": 104, "ankle_l": 21}),
                        anp_ferse([FLOOR, db], hold)]
    return d


def lh():
    bar = {"type": "langhantel", "from": "grip_r", "to": "grip_l", "scheibe_z": 46, "extend": 22}
    # Arme als Gelenkwinkel vorgegeben (nicht frei): Stange faehrt starr mit dem Rumpf, Lage aus FK-Suche (neck_base -4/+1, Griff z +-32)
    arms = {"shoulder_l": 61, "shoulder_plane_l": 20, "shoulder_rot_l": -78, "elbow_l": 149, "wrist_l": -4, "scap_pro_l": -5}
    grip = []
    st, un = rumpf((arms, arms), grip, trunk=42, root=[-24, 47], hip=133, knee=122, ankle=30, st_free=(), legu=LEGU[:-1])
    d = basis("lh-kniebeuge", st, un,
              ("Stand, Langhantel auf dem oberen Rücken, Hände etwas weiter als schulterbreit.",
               "Oberschenkel etwa waagerecht, Stange über der Fußmitte, Rücken gerade."),
              ("Bauch fest.", "Hüfte nach hinten, tief.", "Aus den Füßen hoch."), props=(FLOOR, bar), tempo=(2.0, 1.0))
    d["hands"] = {"both": "fist"}
    kippt = {"id": "rumpf-kippt", "titel": "Oberkörper kippt vor", "text": "Brust hoch, Ellbogen nach unten, Blick geradeaus.",
             "marker": marker("upper_back", "seite", r=9),
             "keyframes": {"unten": {"pose": {"trunk": 70, "hip_l": 138, "knee_l": 84, "ankle_l": 15, "root": [-24, 58]},
                                     "fix": KEEPF + [knie()] + grip, "free": ["root", "hip_abd", "hip_rot"]}}}
    d["fehler"] = [knie_innen(grip, arm=False), kippt]
    d["anpassungen"] = [anp_box([FLOOR, bar], grip, {"root": [-28, 54], "trunk": 40, "hip_l": 112, "knee_l": 108, "ankle_l": 21}, free=LEGF[:-1]),
                        anp_ferse([FLOOR, bar], grip, st_free=(), legu=LEGU[:-1])]
    return d


def wandsitz():
    wand = {"type": "box", "at": [-18, 105, 0], "size": [12, 210, 40], "color": "equip_light"}
    BACK = [{"point": "upper_back", "on": {"x": -12}}, {"point": "pelvis_back", "on": {"x": -12}}]
    base = {"pose": dict(ARMS, root=[0, 49], trunk=0, spine=0, neck=11, hip_l=92, hip_abd_l=1, hip_rot_l=-3, knee_l=93, ankle_l=2),
            "fix": [{"point": "heel_l", "at": [38, 0, None]}, {"point": "ball_l", "on": "floor"}] + BACK + BRUST,
            "free": ["root", "hip", "knee", "ankle", "spine", "arm"], "hold": 1.6}
    k0, k1 = dict(copy.deepcopy(base), name="stand"), dict(copy.deepcopy(base), name="unten")
    d = {"id": "wandsitz", "version": 2, "isometric": True, "views": copy.deepcopy(VIEWS), "props": [FLOOR, wand],
         "keyframes": [k0, k1], "end_keyframe": "unten",
         "tempo": [{"dauer": 2.0, "typ": "halten"}, {"dauer": 2.0, "typ": "halten"}],
         "phasen": {n: {"titel": "Halten", "sr": "Rücken an der Wand, Hüfte und Knie etwa 90 Grad, Knie über den Fersen, Hände vor der Brust."}
                    for n in ("stand", "unten")},
         "cues": [{"phase": "stand", "offset": 0.0, "text": "Rücken an die Wand.", "wdh": "erste"},
                  {"phase": "unten", "offset": 0.0, "text": "Ruhig weiteratmen.", "wdh": "jede"}],
         "pfeile": [], "anpassungen": []}

    def spur(pose, fix, free):
        return {n: {"pose": dict(pose), "fix": list(fix), "free": list(free)} for n in ("stand", "unten")}

    d["fehler"] = [
        {"id": "knie-vor", "titel": "Knie schieben nach vorn", "text": "Füße weiter nach vorn setzen, Knie über die Fersen.",
         "marker": {"point": "knee_l", "r": 8, "views": ["seite"], "kf": ["stand", "unten"]},
         "keyframes": spur({"hip_l": 92, "knee_l": 112, "ankle_l": 20},
                           [{"point": "heel_l", "at": [20, 0, None]}, {"point": "ball_l", "on": "floor"}] + BACK + BRUST,
                           ["root", "hip", "knee", "ankle", "spine", "arm"])},
        {"id": "haende-stuetzen", "titel": "Hände stützen auf den Beinen", "text": "Hände frei lassen, vor der Brust halten.",
         "marker": {"point": "grip_l", "r": 8, "views": ["seite"], "kf": ["stand", "unten"]},
         "keyframes": spur({"shoulder_l": 2, "shoulder_plane_l": 12, "shoulder_rot_l": 20, "elbow_l": 61, "wrist_l": 25},
                           [{"point": "heel_l", "at": [38, 0, None]}, {"point": "ball_l", "on": "floor"}] + BACK +
                           [{"point": "grip_l", "to": "thigh_top_l", "offset": [0, 2, 0]}],
                           ["root", "hip", "knee", "ankle", "spine", "arm"])}]
    # Anpassung 'hoeher' NICHT gebaut: Norm verlangt Knie 112-135 / Huefte 105-128 (Innenwinkel statt Beugung) -> Eichantrag
    return d


ALLE = {"kniebeuge": kniebeuge, "goblet-squat": goblet, "lh-kniebeuge": lh, "wandsitz": wandsitz}

if __name__ == "__main__":
    for i in (sys.argv[1:] or ALLE):
        write(ALLE[i]())
        print("=====", i); check(i)
