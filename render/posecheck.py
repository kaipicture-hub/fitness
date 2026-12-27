#!/usr/bin/env python3
"""Pruefungen fuer Posen v2 (--check).  Wird von pose3d.py aufgerufen.

Fehlerklassen, die automatisch gefunden werden (Prueferliste R1 v3, Abschnitt 4):
  1  Variante ohne Wirkung        -> Pflicht-Normen je Fehler/Anpassung aus normen.json + Mindestunterschied zur Basis
  2  Loeser versteckt Reste        -> Gelenk am Anschlag (nicht vorgegeben) / > 20 Grad von der Vorgabe; Fixpunkt-Rest >= 1 cm
  3  Ueberschwinger                -> Kollision Segment-Segment (Kapseln)
  4  Zweite Ansicht zeigt nichts   -> Pflicht: mind. eine Norm in Ansicht 2 (Bildprojektion); Fehler muessen in ihren
                                      Marker-Ansichten sichtbar (nicht verdeckt) und >= 3 % Bildbreite verschoben sein
  5  Normen "um das Ergebnis"      -> Normwerte zentral in data/poses/normen.json (je Muster und Familie)

Runde 5 (Auflagen A1-A8, anim_review_opus_r4.md) - alles Fehler, sofern nicht anders vermerkt:
  A1 Requisitenkontakt   -> jeder Welt-Kontaktpunkt aus `fix` liegt in jedem Keyframe auf Boden/Requisit (inkl. Breite,
                            <= 1,5 cm); Hantel/Kettlebell/Kabel/Stange haengen an grip_*; Hand ohne Requisit, die an einer
                            festen Stelle greift, muss an einem Requisit liegen; Koerper nicht im Requisit (> 4 cm).
  A2 Verdeckung          -> Requisiten-Primitive in der Sichtbarkeitspruefung (bild_sichtbar, Marker), wie der Renderer
                            zeichnet; Ausnahmen: layer "under", Opazitaet <= 0,3.
  A3 Physiologie         -> Normalbereich unabhaengig von Vorgaben (Handgelenk +-30, Handstuetz 60-95, shoulder_rot +-60,
                            hip_rot +-35, neck -20..40); Ueberschreitung nur in Fehlerspuren mit passender Fehlernorm.
                            Ellbogen verriegelt im Handstuetz = Warnung.
  A4 Symmetrie           -> mirror:false ohne "asymmetrisch": |l-r| > 8 Grad / 3 cm; einseitige Uebung braucht mirror:false.
  A5 Tempo/Cues          -> Exzentrik >= Konzentrik, Typ passt zur Lastphase (umkehr_typ), Cue <= 6 Woerter, Cue-Offset
                            innerhalb Hold + Uebergang.
  A6 Anpassungen         -> erfuellen alle Basisnormen ausser den ersetzten (normen: "ersetzt", sonst gleiche Messung).
  A7 Bodenkontakt        -> in jedem Keyframe und Stuetzpunkt liegt ein Kontaktpunkt <= 1,5 cm ueber Boden/Requisit.
"""
import math
import os

import pose3d as P
import propgeom as G
from svgutil import PROJECT, load_json

NORMEN = os.path.join(PROJECT, "data", "poses", "normen.json")
SLIDE_LOAD, SLIDE_REST = 1.5, 3.0   # Kontaktregel: Gleiten lasttragender / ablegender Kontakte zwischen Keyframes (cm)
REST_BASES = ("palm", "fingertip", "knuckles")   # ablegend, solange keine flache Handstuetz-Last (s. _handstuetz)
CONTACT_TOL = 1.5             # A1/A7: Kontakt <= 1,5 cm ueber Boden/Requisit
PENETRATION_ERR = 4.0         # A1: Koerperpunkt tiefer als 4 cm im Requisit
SYM_DEG, SYM_CM = 8.0, 3.0    # A4
CUE_WORDS = 6                 # A5
PHYS = {"wrist": (-30, 30), "shoulder_rot": (-60, 60), "hip_rot": (-35, 35), "neck": (-20, 40),
        "toe": (0, 85)}   # A3; toe = MTP-Extension unter Last (Rig-Paket 27.12.2026): Plan 0..60 war zu eng - FK hinterer Fuss im
                          # tiefen Ausfallschritt (Knie 6-11 cm ueber dem Boden, Zehen flach) 78-80 (rig_paket/probe/p_split_toe.py);
                          # Kniestand mit aufgestellten Zehen ~90.  Wadenheben 35-50, Abdruck/Ballenstand 30-60.
PHYS_HANDSTUETZ = (60, 95)    # A3: |wrist| bei flacher Hand im Stuetz
PHYS_ER_HOCH, PHYS_ER_HOCH_AB = -80, 60   # A3 (Opus Prio 1): Aussenrotation bis -80, wenn der Oberarm >= 60 Grad gehoben ist
                                          # (Ueberkopfdruecken, Face Pull: Unterarm senkrecht verlangt shoulder_rot ~ -Ebene)
# Kontaktfaehige Punkte (Welt-Fixpunkte auf diesen Punkten sind Auflagen, keine Zielmarken wie chest_mid/root)
CONTACT_BASES = {"palm", "fingertip", "knuckles", "heel", "ball", "toe", "toe_tip", "sole", "midfoot", "knee_front",
                 "shin_front", "shin_low", "elbow_tip", "forearm_under", "forearm_under_end", "thigh_back"}
CONTACT_CENTER = {"seat", "pelvis_back", "low_back", "upper_back", "shoulder_blade", "head_back", "head_top", "chest",
                  "belly", "face"}
SUPPORT_PTS = ["heel_l", "heel_r", "ball_l", "ball_r", "toe_tip_l", "toe_tip_r", "knee_front_l", "knee_front_r",
               "palm_l", "palm_r", "fingertip_l", "fingertip_r", "elbow_tip_l", "elbow_tip_r", "forearm_under_l",
               "forearm_under_r", "seat", "pelvis_back", "low_back", "upper_back", "shoulder_blade", "head_back",
               "head_top", "chest", "belly", "thigh_back_l", "thigh_back_r", "grip_l", "grip_r"]   # grip: Haengen/Stuetz an Stange/Holm (Prio 1 P2)
PENETRATION_PTS = ["head", "chest", "belly", "root", "seat", "knee_l", "knee_r", "heel_l", "heel_r", "toe_l", "toe_r",
                   "elbow_l", "elbow_r", "shoulder_l", "shoulder_r", "hip_l", "hip_r"]
HELD_TYPES = ("dumbbell", "kettlebell")
# "Koerper im Boden": Kontaktpunkte + beide Zehen und Ballen (Rig-Paket: Zehen haben ein eigenes Gelenk; Fersenhub ohne
# toe-Ausgleich drueckt toe/toe_tip in den Boden -> Fehler)
BODEN_PTS = list(dict.fromkeys(P.CONTACT_PTS + ["toe_r", "ball_l", "ball_r"]))
EXPLOSIV_MUSTER = {"sprung"}
RES_WARN, RES_ERR = 0.5, 1.0
LIMIT_TOL = 2.0
DEV_WARN = 20.0
HARD_LIMIT = ("wrist", "shoulder_rot", "hip_rot", "neck_rot", "spine_rot")   # Anschlag = Fehler
MIN_DIFF_DEG, MIN_DIFF_CM, MIN_SHIFT_IMG = 10.0, 4.0, 0.03
COLL_TOL = 2.5
KEYPTS = ["head", "chest", "root", "shoulder_blade", "shoulder_l", "shoulder_r", "elbow_l", "elbow_r", "grip_l",
          "grip_r", "knee_l", "knee_r", "heel_l", "heel_r", "toe_l", "toe_r", "neck_base"]

# Kapseln: Segment -> (Laenge entlang Segmentachse, Radius)
# Rig-Paket (27.12.2026): Fuss 18 -> 13,5 (Ferse bis ueber den Ballen), Zehen eigene Kapsel ab der Ballenlinie (ZEHEN_KAPSEL);
# Kopf 23 -> 14: die alte Kapsel reichte ~7 cm ueber head_top hinaus und blockierte Stirnauflagen (opus_normen_r3 §3a.4).
CAPS = {"torso_lo": (22, 11), "torso_up": (30, 12), "neck": (8.5, 4.5), "head": (14, 9.5), "uarm": (31, 4.5),
        "farm": (27, 3.8), "hand": (9, 3.0), "thigh": (43, 6.5), "shin": (43, 4.8), "foot": (13.5, 3.5),
        "toes": (7.6, 3.0)}
ZEHEN_KAPSEL = (-5.8, -12.0)    # Start im Zehen-System (= Fuss-lokal): Ballenlinie, 2,4 cm ueber der Sohle; Achse nach vorn
ADJ = {"torso_lo": ["torso_up", "thigh_l", "thigh_r"], "torso_up": ["torso_lo", "neck", "uarm_l", "uarm_r", "head"],
       "neck": ["torso_up", "head"], "head": ["neck", "torso_up"]}
for _s in "lr":
    ADJ.update({f"uarm_{_s}": ["torso_up", f"farm_{_s}"], f"farm_{_s}": [f"uarm_{_s}", f"hand_{_s}"],
                f"hand_{_s}": [f"farm_{_s}"], f"thigh_{_s}": ["torso_lo", f"shin_{_s}"],
                f"shin_{_s}": [f"thigh_{_s}", f"foot_{_s}"], f"foot_{_s}": [f"shin_{_s}", f"toes_{_s}"],
                f"toes_{_s}": [f"foot_{_s}", f"shin_{_s}"]})
COLL_PAIRS = [("thigh_l", "thigh_r"), ("shin_l", "shin_r"), ("thigh_l", "shin_r"), ("thigh_r", "shin_l"),
              ("foot_l", "foot_r"), ("toes_l", "toes_r"), ("foot_l", "toes_r"), ("toes_l", "foot_r"), ("uarm_l", "uarm_r"), ("farm_l", "farm_r"), ("farm_l", "uarm_r"),
              ("farm_r", "uarm_l"), ("farm_l", "torso_lo"), ("farm_r", "torso_lo"), ("farm_l", "torso_up"),
              ("farm_r", "torso_up"), ("shin_l", "torso_lo"), ("shin_r", "torso_lo"), ("shin_l", "torso_up"),
              ("shin_r", "torso_up"), ("uarm_l", "head"), ("uarm_r", "head")]


# --------------------------------------------------------------------------
# Geometrie
# --------------------------------------------------------------------------
def capsules(S):
    out = {}
    for seg, (o, R) in S.items():
        L, r = CAPS[P.base_name(seg)]
        ax = P.seg_axis(seg, R)
        if P.base_name(seg) == "foot":
            ax = P.mv(R, (0, -1, 0))
        if P.base_name(seg) == "toes":
            o = P.vadd(o, P.mv(R, (ZEHEN_KAPSEL[0], ZEHEN_KAPSEL[1], 0.0)))
        out[seg] = (o, P.vadd(o, ax, L), r)
    return out


def seg_seg_dist(p1, q1, p2, q2):
    """Kleinster Abstand zweier Strecken in 3D."""
    d1 = [q1[i] - p1[i] for i in range(3)]
    d2 = [q2[i] - p2[i] for i in range(3)]
    r = [p1[i] - p2[i] for i in range(3)]
    a, e, f = sum(x * x for x in d1), sum(x * x for x in d2), sum(d2[i] * r[i] for i in range(3))
    c = sum(d1[i] * r[i] for i in range(3))
    b = sum(d1[i] * d2[i] for i in range(3))
    den = a * e - b * b
    s = min(max((b * f - c * e) / den, 0), 1) if den > 1e-9 else 0.0
    t = (b * s + f) / e if e > 1e-9 else 0.0
    if t < 0:
        t, s = 0.0, min(max(-c / a, 0), 1) if a > 1e-9 else 0.0
    elif t > 1:
        t, s = 1.0, min(max((b - c) / a, 0), 1) if a > 1e-9 else 0.0
    c1 = [p1[i] + d1[i] * s for i in range(3)]
    c2 = [p2[i] + d2[i] * t for i in range(3)]
    return math.dist(c1, c2)


def collisions(S):
    C = capsules(S)
    out = []
    for a, b in COLL_PAIRS:
        d = seg_seg_dist(C[a][0], C[a][1], C[b][0], C[b][1])
        pen = C[a][2] + C[b][2] - COLL_TOL - d
        if pen > 0:
            out.append((a, b, pen))
    return out


def occluded(S, cam, name):
    """True, wenn der Punkt in dieser Ansicht von einem nicht benachbarten Segment verdeckt wird."""
    if "+" in name:
        return False
    owner = P.POINTS[name][0]
    skip = {owner} | set(ADJ.get(owner, []))
    px, py, pd = _proj3(cam, P.point(S, name))
    for seg, (a, b, r) in capsules(S).items():
        if seg in skip:
            continue
        ax, ay, ad = _proj3(cam, a)
        bx, by, bd = _proj3(cam, b)
        dx, dy = bx - ax, by - ay
        ll = dx * dx + dy * dy
        t = min(max(((px - ax) * dx + (py - ay) * dy) / ll, 0), 1) if ll > 1e-9 else 0.0
        if math.hypot(ax + dx * t - px, ay + dy * t - py) < r * 0.85:
            if ad + (bd - ad) * t + r * 0.3 < pd:      # Segmentoberflaeche liegt vor dem Punkt
                return True
    return False


def _proj3(cam, Pt):
    F, Rr, U = cam
    return (sum(Pt[i] * Rr[i] for i in range(3)), -sum(Pt[i] * U[i] for i in range(3)), sum(Pt[i] * F[i] for i in range(3)))


# --------------------------------------------------------------------------
# Normen
# --------------------------------------------------------------------------
def load_normen():
    return load_json(NORMEN) if os.path.exists(NORMEN) else {"muster": {}, "familien": {}}


def norm_subject(m):
    """Gegenstand einer Norm (fuer implizites Ersetzen in Anpassungen und automatische ids)."""
    if m["messung"] == "bild_winkel":
        subj = f"{m.get('a')}-{m.get('b')}-{m.get('c')}"
    elif m["messung"] == "abstand_linie":
        subj = f"{m.get('punkt')}|{m.get('a')}-{m.get('b')}"
    else:
        subj = m.get("gelenk") or m.get("segment") or m.get("punkt") or ""
        if m.get("bezug"):
            subj += "|" + m["bezug"]
    return f"{m['messung']}:{subj}" + (f"#{m['ansicht']}" if m.get("ansicht") else "")


def norm_id(m):
    """Explizite id aus normen.json, sonst abgeleitet: <messung>@<kf>:<gegenstand>[#ansicht]."""
    if m.get("id"):
        return m["id"]
    sub = norm_subject(m)
    i = sub.index(":")
    return f"{sub[:i]}@{m['kf']}{sub[i:]}"


def norm_familie(meta, data, N=None):
    """Norm-Familie einer Pose: normen.json 'zuordnung' (Uebungs-id) vor 'familie' aus exercises.json bzw. der Datei
    (Opus Prio 1, Entscheidung 1). Die App-Gruppierung in exercises.json bleibt unberuehrt."""
    N = N if N is not None else load_normen()
    meta = meta or {}
    return N.get("zuordnung", {}).get(meta.get("id") or data.get("id")) or meta.get("familie") or data.get("familie") or ""


def norms_for(data, meta):
    """Zentrale Normen (Muster + Familie) + Zusatzpruefungen der Datei."""
    N = load_normen()
    meta = meta or {}
    mu = N.get("muster", {}).get(meta.get("muster"), {})
    fname = norm_familie(meta, data, N)
    fa = N.get("familien", {}).get(fname, {})
    ausn = fa.get("muster_ausnahmen", {})
    out = {"pruefungen": [m for m in mu.get("pruefungen", []) if m.get("id") not in ausn] + list(fa.get("pruefungen", [])),
           "fehler": dict(mu.get("fehler", {}), **fa.get("fehler", {})),
           "anpassungen": dict(mu.get("anpassungen", {}), **fa.get("anpassungen", {})),
           "quelle": f"muster:{meta.get('muster')}" + (f" + familie:{fname}" if fa else "")
                     + (f" [Normstatus: {fa['_status']}]" if fa.get("_status") else "")}
    for m in data.get("pruefungen", []):      # Zusatz (kann zentrale Normen nicht ersetzen)
        out["pruefungen"].append(dict(m, _zusatz=True))
    return out


def kf_names(data, role, track):
    names = [k["name"] for k in track.kfs]
    if role == "alle":
        return names
    if role == "start":
        return [names[0]]
    if role == "umkehr":
        return [data.get("end_keyframe", names[1] if len(names) > 1 else names[0])]
    return [role] if role in names else []


def measure(data, tr, params, m, views):
    typ = m["messung"]
    if typ == "kamera_pitch":
        return float(views[m.get("ansicht", 2) - 1].get("pitch", 0))
    if typ.startswith("bild_"):
        cam = P.camera(views[m.get("ansicht", 2) - 1])
        S = tr.model.fk(params)
        if typ == "bild_sichtbar":     # Koerper (Kapseln) UND Requisiten wie gezeichnet (A2)
            vid = views[m.get("ansicht", 2) - 1]["id"]
            if occluded(S, cam, m["punkt"]):
                return 0.0
            return 0.0 if G.prop_occluder(S, P.expand_props(tr.props), cam, vid, m["punkt"]) else 1.0
        pr = lambda n: P.project(cam, P.point(S, n))
        if typ == "bild_segment_vertikal":   # Winkel des projizierten Segments gegen die Bild-Senkrechte
            o, Rm = S[m["segment"]]
            a = P.project(cam, o)
            b = P.project(cam, P.vadd(o, P.seg_axis(m["segment"], Rm), 10))
            return math.degrees(math.atan2(abs(b[0] - a[0]), abs(b[1] - a[1]) or 1e-9))
        if typ == "bild_winkel":
            a, b, c = pr(m["a"]), pr(m["b"]), pr(m["c"])
            v1, v2 = (a[0] - b[0], a[1] - b[1]), (c[0] - b[0], c[1] - b[1])
            cosv = (v1[0] * v2[0] + v1[1] * v2[1]) / ((math.hypot(*v1) * math.hypot(*v2)) or 1)
            return math.degrees(math.acos(max(-1, min(1, cosv))))
        p, q = pr(m["punkt"]), pr(m["bezug"])
        if typ == "bild_dx":
            return p[0] - q[0]
        if typ == "bild_dy":
            return q[1] - p[1]          # + = Punkt im Bild hoeher
        if typ == "bild_abstand":
            return math.hypot(p[0] - q[0], p[1] - q[1])
    return P.measure(tr.model, params, m)


def run_norms(data, ex, norms_list, track, label, views, errs, warns, lines):
    for m in norms_list:
        kfs = kf_names(data, m["kf"], track)
        if not kfs:
            errs.append(f"[{label}] Norm '{m.get('text')}': Keyframe/Rolle {m['kf']} nicht gefunden")
            continue
        for kn in kfs:
            v = measure(data, track, track.kf(kn)["params"], m, views)
            ok = (m.get("min") is None or v >= m["min"] - 1e-6) and (m.get("max") is None or v <= m["max"] + 1e-6)
            tag = ("Ansicht 2 · " if m.get("ansicht") == 2 else "") + ("Zusatz · " if m.get("_zusatz") else "")
            lines.append(f"{'OK  ' if ok else 'FEHL'} {label}/{kn}: {tag}{m.get('text', m['messung'])} = {v:.1f} "
                         f"(Soll {m.get('min', '-')}..{m.get('max', '-')})")
            if not ok:
                (warns if m.get("schwere") == "warnung" else errs).append(
                    f"[{label}/{kn}] Normwert verfehlt: {m.get('text', m['messung'])} = {v:.1f}")


# --------------------------------------------------------------------------
# Hauptpruefung
# --------------------------------------------------------------------------
def check(data, meta=None):
    errs, warns, lines = [], [], []
    for k in ("id", "views", "keyframes", "tempo", "phasen"):
        if k not in data:
            errs.append(f"Pflichtfeld fehlt: {k}")
    if errs:
        return errs, warns, lines
    try:                                    # Format laut pose.schema.json (falls jsonschema vorhanden)
        import jsonschema
        jsonschema.validate(data, load_json(os.path.join(PROJECT, "data", "poses", "pose.schema.json")))
    except ImportError:
        pass
    except Exception as e:  # noqa: BLE001
        errs.append(f"Schema: {getattr(e, 'message', e)}"[:200])
    _ha = []
    for _q in list(data.get("props", [])) + [q for v in data.get("fehler", []) + data.get("anpassungen", []) for q in (v.get("props") or [])]:
        if isinstance(_q, dict) and _q.get("type") == "dumbbell":     # Achsbezug vor dem Kompilieren pruefen (HA)
            try:
                P.dumbbell_frame(_q)
            except ValueError as e:
                _ha.append(f"{e} (HA Hantelachse)")
        if isinstance(_q, dict) and _q.get("type") in ("kettlebell", "cable"):   # Griffachsen KB / D-Griff (Opus Gate 11)
            try:
                P.expand_props([_q])
            except (ValueError, KeyError, TypeError) as e:
                _ha.append(f"{e} (HA Griffachse)")
    if _ha:
        return errs + _ha, warns, lines
    views = data["views"]
    if len(views) != 2 or len({v["cam"] for v in views}) != 2:
        errs.append("Genau zwei Ansichten mit verschiedenen Kameras erforderlich")
    if meta:
        exp = P.expected_views(meta)
        cams = tuple(v["cam"] for v in views)
        if exp and cams != exp and not data.get("ansichten_begruendung"):
            warns.append(f"Ansichtspaar {list(cams)} weicht von der Regel {list(exp)} ab - 'ansichten_begruendung' angeben")
    names = [k["name"] for k in data["keyframes"]]
    if len(set(names)) != len(names):
        errs.append("Keyframe-Namen muessen eindeutig sein")
    for n in names:
        if n not in data.get("phasen", {}):
            errs.append(f"Phase '{n}' ohne Text (phasen)")
    for c in data.get("cues", []):
        if c["phase"] not in names:
            errs.append(f"Cue verweist auf unbekannte Phase {c['phase']}")
    for h in data.get("pfeile", []):
        if h["von"] not in names or h["nach"] not in names:
            errs.append(f"Pfeil verweist auf unbekannte Phase {h.get('von')}->{h.get('nach')}")
    view_ids = [v["id"] for v in views]
    if meta:
        known = {a["id"] for a in meta.get("anpassungen", [])}
        for a in data.get("anpassungen", []):
            if a["id"] not in known:
                errs.append(f"Anpassung {a['id']} fehlt in exercises.json")
    try:
        ex = P.Exercise(data)
    except (KeyError, ValueError) as e:
        errs.append(f"{type(e).__name__}: {e}")
        return errs, warns, lines
    warns += ex.warn
    total = sum(k["hold"] for k in ex.base.kfs) + sum(t["dauer"] for t in ex.base.trans)
    if not data.get("isometric") and not 1.8 <= total <= 5.0:
        warns.append(f"Wiederholung {total:.1f} s (Ziel 2-3 s)")

    # --- Klasse 2: Fixpunkt-Rest, Anschlaege, Abweichung von Vorgaben --------------------
    for lbl, tr in ex.tracks():
        for where, r in tr.res:
            if r >= RES_ERR:
                errs.append(f"[{lbl}] {where}: Fixpunkt-Rest {r:.1f} cm (>= {RES_ERR}) - Vorgaben widersprechen sich")
            elif r >= RES_WARN:
                warns.append(f"[{lbl}] {where}: Fixpunkt-Rest {r:.1f} cm")
        for k in tr.kfs:
            prm, exp, gvn = k["params"], k["explicit"], k["given"]
            for q in P.PARAMS:
                lim = P.limit_of(q)
                if not lim or q.startswith("root"):
                    continue
                if q.endswith("_r") and tr.model.mirror and q not in tr.model.explicit_r:
                    continue
                v = prm[q]
                given = exp.get(q)
                g_all = gvn.get(q)
                at_lim = v <= lim[0] + LIMIT_TOL or v >= lim[1] - LIMIT_TOL
                if at_lim and not (g_all is not None and abs(g_all - v) <= LIMIT_TOL):
                    msg = f"[{lbl}/{k['name']}] {q} = {v:.0f} am Anschlag {lim} (nicht vorgegeben)"
                    (errs if P.base_name(q) in HARD_LIMIT else warns).append(msg)
                elif given is not None and abs(given - v) > DEV_WARN:
                    warns.append(f"[{lbl}/{k['name']}] {q} = {v:.0f} weicht {abs(given - v):.0f} Grad von der Vorgabe "
                                 f"{given:.0f} ab - Fixpunkte ueberstimmen die Pose")
        # Drift
        drift, dname = 0.0, ""
        for t in tr.trans:
            A, B = tr.kf(t["von"]), tr.kf(t["nach"])
            pts = {f["point"] for f in A["fix"] if "at" in f} & {f["point"] for f in B["fix"] if "at" in f}
            for pn in pts:
                p0 = P.point(tr.model.fk(t["samples"][0]), pn)
                p1 = P.point(tr.model.fk(t["samples"][-1]), pn)
                for j, sm in enumerate(t["samples"]):
                    u = j / P.N_SAMPLES
                    dd = math.dist(P.point(tr.model.fk(sm), pn), [P._lerp(a, b, u) for a, b in zip(p0, p1)])
                    if dd > drift:
                        drift, dname = dd, f"{pn} ({t['von']}->{t['nach']})"
        if drift >= RES_ERR:
            errs.append(f"[{lbl}] Fixpunkt-Drift {drift:.1f} cm: {dname}")
        elif drift >= RES_WARN:
            warns.append(f"[{lbl}] Fixpunkt-Drift {drift:.1f} cm: {dname}")
        # --- Kontaktregel: Gleiten fester Kontakte zwischen aufeinanderfolgenden Keyframes ---------------
        for t in tr.trans:
            A, B = tr.kf(t["von"]), tr.kf(t["nach"])
            SA, SB = tr.model.fk(A["params"]), tr.model.fk(B["params"])
            fa, fb = _slide_pts(A["fix"]), _slide_pts(B["fix"])
            for pn in sorted(fa & fb):
                sl = math.dist(P.point(SA, pn), P.point(SB, pn))
                base = pn[:-2] if pn[-2:] in ("_l", "_r") else pn
                side = pn[-1] if pn[-2:] in ("_l", "_r") else "l"
                ablegend = base in REST_BASES and not (_handstuetz(SA, A["fix"], side, data.get("hands", {}), tr.props)
                                                       or _handstuetz(SB, B["fix"], side, data.get("hands", {}), tr.props))
                lim = SLIDE_REST if ablegend else SLIDE_LOAD
                if sl > lim + 1e-6:
                    errs.append(f"[{lbl}] Kontakt {pn} gleitet {sl:.1f} cm ({t['von']}->{t['nach']}); erlaubt "
                                f"{lim:g} cm ({'ablegend' if ablegend else 'lasttragend'}) (Kontaktregel)")
                elif sl > 0.5 and not ablegend or sl > 1.5:
                    warns.append(f"[{lbl}] Kontakt {pn} gleitet {sl:.1f} cm ({t['von']}->{t['nach']}) "
                                 f"({'ablegend' if ablegend else 'lasttragend'}, Grenze {lim:g} cm)")
        # --- Klasse 3: Kollisionen + Boden ------------------------------------------------
        worst = {}
        for sm in tr.full_samples():
            for a, b, pen in collisions(tr.model.fk(sm)):
                worst[(a, b)] = max(worst.get((a, b), 0), pen)
        for (a, b), pen in worst.items():
            errs.append(f"[{lbl}] Kollision {a} / {b}: Durchdringung {pen:.1f} cm")
        if any(p.get("type") in ("floor", "mat") for p in tr.props):
            low = min(P.point(tr.model.fk(sm), pn)[1] for sm in tr.full_samples()[::2] for pn in BODEN_PTS)
            if low < -1.5:
                errs.append(f"[{lbl}] Koerper {abs(low):.1f} cm im Boden")

    # --- Klasse 5 + 4: zentrale Normen, Pflicht Ansicht 2 ---------------------------------
    nm = norms_for(data, meta)
    lines.append(f"Normen aus {nm['quelle']}")
    base_norms = [m for m in nm["pruefungen"]]
    if not any(m.get("ansicht") == 2 for m in base_norms if not m.get("_zusatz")):
        errs.append("Keine zentrale Norm in Ansicht 2 (Bildprojektion) - zweite Ansicht ungeprueft")
    _iso_fam = _umkehr_typ(meta, data, load_normen())[0] == "isometrisch"   # Opus Pilot 08.12.: zentral (normen.json), nicht Posen-Flag
    if not any(m["kf"] == "umkehr" or (data.get("isometric") and _iso_fam and m["kf"] == "alle") for m in base_norms if not m.get("_zusatz")):   # P7: isometrische Familien (umkehr_typ isometrisch) duerfen die Endstellung mit 'alle'-Normen pruefen
        errs.append("Keine zentrale Norm fuer die Umkehr-/Endstellung")
    run_norms(data, ex, base_norms, ex.base, "basis", views, errs, warns, lines)
    lying = 60 <= abs(ex.base.kfs[0]["params"]["trunk"]) <= 105   # Rumpf haengt nach unten (>105, z. B. Hyperextension unten): keine Liegeuebung
    if lying and views[1]["cam"] in ("front", "back") and views[1].get("pitch", 0) < 25:
        warns.append(f"Liegeuebung: Ansicht 2 mit Pitch {views[1].get('pitch', 0)} - Rumpf/Winkel kaum lesbar (>= 30, "
                     f"fuer Winkel in der Horizontalebene >= 45)")

    # --- Klasse 1 + 4: Varianten ------------------------------------------------------------
    vb = P.viewboxes(ex, views)
    for kind, key, items in (("fehler", "marker", data.get("fehler", [])), ("anpassung", "marke", data.get("anpassungen", []))):
        catalog = nm["fehler" if kind == "fehler" else "anpassungen"]
        for it in items:
            lbl = f"{kind}:{it['id']}"
            tr = ex.variants[lbl]
            entry = catalog.get(it["id"])
            if not entry or not entry.get("pruefungen"):
                errs.append(f"[{lbl}] keine zentrale Norm in normen.json ({kind} '{it['id']}') - Pflicht")
            else:
                run_norms(data, ex, entry["pruefungen"], tr, lbl, views, errs, warns, lines)
            mk = it.get(key) or {}
            mk_kfs = mk.get("kf") if isinstance(mk.get("kf"), list) else ([mk["kf"]] if mk.get("kf") else
                                                                            list(it.get("keyframes", {}).keys()))
            if kind == "fehler":
                if not mk.get("views"):
                    errs.append(f"[{lbl}] marker.views fehlt (Ansichten, in denen der Fehler sichtbar ist)")
                if not mk_kfs:
                    errs.append(f"[{lbl}] marker.kf fehlt")
            mviews = [i for i, v in enumerate(views) if v["id"] in (mk.get("views") or view_ids)]
            for kn in mk_kfs:
                if kn not in names:
                    errs.append(f"[{lbl}] Marker-Keyframe {kn} unbekannt")
                    continue
                pb, pv = ex.base.kf(kn)["params"], tr.kf(kn)["params"]
                dj = max((abs(pv[q] - pb[q]), q) for q in P.PARAMS if not q.startswith("root"))
                Sb, Sv = ex.base.model.fk(pb), tr.model.fk(pv)
                dp = max((math.dist(P.point(Sb, n), P.point(Sv, n)), n) for n in KEYPTS)
                if dj[0] < MIN_DIFF_DEG and dp[0] < MIN_DIFF_CM:
                    errs.append(f"[{lbl}/{kn}] Variante ohne Wirkung: max. {dj[0]:.1f} Grad ({dj[1]}) bzw. "
                                f"{dp[0]:.1f} cm ({dp[1]}) Unterschied zur Basis (min. {MIN_DIFF_DEG:.0f} Grad / "
                                f"{MIN_DIFF_CM:.0f} cm)")
                else:
                    lines.append(f"OK   {lbl}/{kn}: Unterschied zur Basis {dj[0]:.0f} Grad ({dj[1]}), {dp[0]:.1f} cm ({dp[1]})")
                for vi in mviews:
                    cam = P.camera(views[vi])
                    sh = max(math.dist(P.project(cam, P.point(Sb, n)), P.project(cam, P.point(Sv, n))) for n in KEYPTS)
                    rel = sh / vb[vi][2]
                    if rel < MIN_SHIFT_IMG:
                        errs.append(f"[{lbl}/{kn}] in Ansicht '{views[vi]['id']}' kaum sichtbar: max. Verschiebung "
                                    f"{100 * rel:.1f} % der Bildbreite (min. {100 * MIN_SHIFT_IMG:.0f} %)")
                    else:
                        lines.append(f"OK   {lbl}/{kn}: in Ansicht '{views[vi]['id']}' {100 * rel:.1f} % Bildbreite verschoben")
                    if mk.get("point") and occluded(Sv, cam, mk["point"]):
                        errs.append(f"[{lbl}/{kn}] Marker-Punkt {mk['point']} in Ansicht '{views[vi]['id']}' verdeckt")
                    elif mk.get("point"):
                        occ = G.prop_occluder(Sv, P.expand_props(tr.props), cam, views[vi]["id"], mk["point"])
                        if occ:
                            errs.append(f"[{lbl}/{kn}] Marker-Punkt {mk['point']} in Ansicht '{views[vi]['id']}' von "
                                        f"Requisit {occ} verdeckt (A2)")
    check_r5(data, meta, ex, nm, views, errs, warns, lines)
    return list(dict.fromkeys(errs)), list(dict.fromkeys(warns)), lines


# --------------------------------------------------------------------------
# Runde 5: Auflagen A1-A7
# --------------------------------------------------------------------------
def _is_contact_point(name):
    if name in CONTACT_CENTER:
        return True
    b = name[:-2] if name[-2:] in ("_l", "_r") else None
    return b in CONTACT_BASES


def _world_contacts(fix):
    """Welt-Fixpunkte auf kontaktfaehigen Punkten (at/on, nicht 'to'/'line'/Richtungen)."""
    return [f["point"] for f in fix if "point" in f and "to" not in f and "line" not in f
            and ("at" in f or "on" in f) and _is_contact_point(f["point"])]


# Kontaktregel ausgenommen: Fingerspitzen/Zehen (rollen ab), Sitz/Kopf (rollen auf der Auflage, FORMAT-Tipp), Linien/Schlitten
SLIDE_SKIP = ("fingertip", "knuckles", "toe_tip", "toe", "seat", "head_back", "head_top")


def _slide_pts(fix):
    out = set()
    on_line = {f.get("point") for f in fix if isinstance(f.get("on"), list)}   # Schiene/Schlitten: Gleiten gewollt
    for f in fix:
        p = f.get("point", "")
        if p in on_line:
            continue
        base = p[:-2] if p[-2:] in ("_l", "_r") else p
        if not p or "to" in f or "line" in f or base in SLIDE_SKIP or not _is_contact_point(p):
            continue
        o = f.get("on")
        if "at" in f or o == "floor" or isinstance(o, dict):
            out.add(p)
    return out


def _held_grips(prims):
    out = set()
    for pr in prims:
        for k in ("attach", "from", "to"):
            v = pr.get(k)
            if isinstance(v, str):
                out |= {x for x in v.split("+") if x.startswith(("grip_", "palm_"))}
    return out


def _wand_normale(S, pt, props):
    """Waagerechte Normale der senkrechten Flaeche (Wand, Pfosten ab 8 cm), auf der der Punkt liegt, sonst None."""
    for pr, _weich in _s7_volumes_props(props):
        if pr["type"] != "box" or abs(G.sdist(S, pr, pt)) > CONTACT_TOL or sorted(pr["size"])[1] < 8:
            continue
        e = 0.1
        g = [G.sdist(S, pr, tuple(pt[m] + (e if m == i else 0) for m in range(3)))
             - G.sdist(S, pr, tuple(pt[m] - (e if m == i else 0) for m in range(3))) for i in range(3)]
        n = math.sqrt(sum(x * x for x in g))
        if n > 1e-9 and abs(g[1]) / n < 0.3:
            return tuple(x / n for x in g)
    return None


def _handstuetz(S, fix, side, hands, props=()):
    """Flache Hand stuetzt: palm-Weltkontakt, keine Faust, und Unterarm hoechstens 50 Grad gegen die Flaechennormale
    (Boden/Bank: Lot; Wand: waagerechte Normale der Wandflaeche)."""
    if (hands.get(f"{side}") or hands.get("both")) == "fist":
        return False
    wc = _world_contacts(fix)
    if f"palm_{side}" not in wc and not (side == "r" and "palm_l" in wc):   # gespiegelt: Kontakt steht nur links
        return False
    o, R = S[f"farm_{side}"]
    ax = P.seg_axis(f"farm_{side}", R)
    nrm = _wand_normale(S, P.point(S, f"palm_{side}"), props)
    cos = abs(sum(a * b for a, b in zip(ax, nrm))) if nrm else abs(ax[1])
    return math.degrees(math.acos(min(1, cos))) < 50


def _norm_requests(entry, q, lo, hi):
    """Fehlernorm verlangt den Wert ausserhalb des Normalbereichs (Grenze der Norm liegt jenseits)."""
    for m in (entry or {}).get("pruefungen", []):
        if m.get("messung") != "gelenk":
            continue
        g = m.get("gelenk", "")
        if g not in (q, P.base_name(q) + "_l", P.base_name(q)):
            continue
        if (m.get("min") is not None and m["min"] >= hi) or (m.get("max") is not None and m["max"] <= lo):
            return True
        if (m.get("max") is not None and m["max"] > hi) or (m.get("min") is not None and m["min"] < lo):
            return True
    return False


def _umkehr_typ(meta, data, nm_raw):
    """umkehr_typ nur aus normen.json (Familie vor Muster). Kein Rueckfall (V2)."""
    mu, fa = (meta or {}).get("muster"), norm_familie(meta, data, nm_raw)
    ft = nm_raw.get("familien", {}).get(fa, {}).get("umkehr_typ")
    if ft:
        return ft, f"normen.json familie:{fa}"
    mt = nm_raw.get("muster", {}).get(mu, {}).get("umkehr_typ")
    if mt:
        return mt, f"normen.json muster:{mu}"
    return None, None


P56_BAND_ENDEN = ("grip_", "ball_", "heel_", "ankle_", "shin_low_", "knee_", "thigh_")


def _check_p56_props(ex, errs):
    """Pilot P5/P6 (Requisiten ab_roller, band, trx, kabel_griffe, ergometer, crosstrainer): Geometrie-Regeln je Keyframe.
    Haengende Teile enden an grip_*, Rad rollt auf dem Boden, Gurte/Arme bleiben gleich lang, Ballen liegt auf dem Kurbelkreis."""
    for lbl, tr in ex.tracks():
        lens = {}
        for pr in tr.props:
            t = pr["type"]
            if t == "kabel_griffe" and not all(x.startswith("grip_") for x in str(pr.get("to", "grip_l+grip_r")).split("+")):
                errs.append(f"[{lbl}] Kabel/Seil endet an '{pr.get('to')}' statt an grip_* (A1, kabel_griffe)")
            if t == "band":
                bad = [x for seg in pr["segmente"] for x in seg if isinstance(x, str) and not x.startswith(P56_BAND_ENDEN)]
                if bad:
                    errs.append(f"[{lbl}] Band haengt an '{bad[0]}' (nur grip_*, Fuss, Knoechel, Unterschenkel, Knie; A1, band)")
        for k in tr.kfs:
            S = tr.model.fk(k["params"])
            for i, pr in enumerate(tr.props):
                t = pr["type"]
                if t == "ab_roller":
                    gy = min(P.point(S, "grip_l")[1], P.point(S, "grip_r")[1]) - pr.get("r", 6.0)
                    if abs(gy) > 2.0:
                        errs.append(f"[{lbl}/{k['name']}] Rad des Ab-Rollers {'schwebt' if gy > 0 else 'steckt im Boden'} ({gy:+.1f} cm; "
                                    f"Griffhoehe = Radradius, A1)")
                elif t == "trx":
                    for sg, g in ((1, "grip_l"), (-1, "grip_r")):
                        a = (pr["anker"][0], pr["anker"][1] - 1, sg * 4)
                        lens.setdefault((i, g), []).append((k["name"], math.dist(a, P.point(S, g))))
                elif t == "crosstrainer":
                    px, py = pr.get("pivot", [38, 125])
                    hx, hy = pr.get("hinten", [-52, 22])
                    for sg, g, b in ((1, "grip_l", "ball_l"), (-1, "grip_r", "ball_r")):
                        lens.setdefault((i, g), []).append((k["name"], math.dist((px, py, sg * 17), P.point(S, g))))
                        lens.setdefault((i, b), []).append((k["name"], math.dist((hx, hy, sg * 18), P.point(S, b))))
                elif t == "ergometer":
                    kx, ky = pr["kurbel"]
                    for b in ("ball_l", "ball_r"):
                        q = P.point(S, b)
                        r = math.hypot(q[0] - kx, q[1] - ky)
                        if abs(r - pr.get("kurbel_r", 17)) > 3.5:
                            errs.append(f"[{lbl}/{k['name']}] Pedal {b} liegt {r:.0f} cm vom Tretlager statt auf dem Kurbelkreis "
                                        f"({pr.get('kurbel_r', 17)} cm, A1 ergometer)")
        for (i, nm_), vals in lens.items():
            lo, hi = min(v for _, v in vals), max(v for _, v in vals)
            if hi - lo > (6.0 if tr.props[i]["type"] == "trx" else 5.0):
                errs.append(f"[{lbl}] {tr.props[i]['type']}: Laenge zu {nm_} schwankt {lo:.0f}..{hi:.0f} cm (starre Teile bleiben gleich lang, A1)")



STARR_STANGE = ("bar", "langhantel", "trapbar")   # starre Stange: Griffabstand bleibt in jeder Spur gleich
STARR_TOL = 2.0                                   # cm Spannweite je Spur
FEHLER_PROPS_FREI = ("dumbbell", "kettlebell", "bar", "langhantel", "line", "cable", "band", "kabel_griffe")   # haengen am Koerper


HA_MIN_GRAD = 40.0    # Hantelgriff gegen Unterarm: Faust umschliesst den Griff quer (real ~90 Grad); bestehende Posen >= 48 Grad


def _check_hantelachse(ex, errs):
    """HA Hantelachse ∥ Unterarm (Requisit-Batch Hantelachse 27.12.2026, Befund Gate 9 hammercurl): der Griff einer
    Kurzhantel liegt quer in der Faust.  Je Spur und Abtastpunkt Winkel Griffachse (Welt; mit `achse` relativ zur Hand)
    gegen die Unterarmachse >= HA_MIN_GRAD.  Eine weltfeste Achse beim Neutralgriff (Curl) laeuft hier durch."""
    for lbl, tr in ex.tracks():
        for pr in tr.props:
            if pr["type"] != "dumbbell" or not str(pr.get("attach", "")).startswith("grip_"):
                continue
            sd = pr["attach"][-1]
            try:
                fr = P.dumbbell_frame(pr)
            except ValueError as e:
                errs.append(f"[{lbl}] {e} (HA Hantelachse)")
                continue
            q = {"axis": pr.get("axis", [0, 0, 1]), "frame": fr}
            schlecht = None
            for s in tr.full_samples():
                S = tr.model.fk(s)
                ax = P.prim_world(S, q)[1]
                fa = P.seg_axis(f"farm_{sd}", S[f"farm_{sd}"][1])
                n = math.sqrt(sum(x * x for x in fa)) or 1.0
                w = math.degrees(math.acos(min(abs(sum(a * b for a, b in zip(ax, fa))) / n, 1.0)))
                if schlecht is None or w < schlecht:
                    schlecht = w
            if schlecht is not None and schlecht < HA_MIN_GRAD:
                errs.append(f"[{lbl}] Hantel an {pr['attach']}: Griffachse fast parallel zum Unterarm (min {schlecht:.0f} Grad, "
                            f"Soll >= {HA_MIN_GRAD:.0f}; Neutralgriff: \"achse\": \"hand\") (HA Hantelachse)")


def _check_trapbar(ex, errs):
    """Trap-Bar (09.12.): Fuesse stehen in Basis-Keyframes mittig IM Rahmen (x zwischen den Quer-Streben, z innerhalb der Griffe);
    die Haende halten die Griffe (Rahmen haengt an grip_*, Haelse entlang z)."""
    for lbl, tr in ex.tracks():
        if lbl != "basis":
            continue
        for pr in tr.props:
            if pr["type"] != "trapbar":
                continue
            L, zg = pr.get("laenge", 56), pr.get("griff_z", 26)
            for k in tr.kfs:
                S = tr.model.fk(k["params"])
                g = P.point(S, str(pr.get("attach", "grip_l")))
                for pn in ("heel_l", "ball_l", "toe_l"):
                    q = P.point(S, pn)
                    dx, az = q[0] - g[0], abs(q[2])
                    if abs(dx) > L / 2 or az > abs(g[2]) - 3:
                        errs.append(f"[{lbl}/{k['name']}] {pn} steht nicht im Rahmen der Trap-Bar (dx {dx:+.0f} zum Griff, Rahmen +-{L / 2:.0f}; "
                                    f"z {az:.0f} bei Griff {abs(g[2]):.0f}) (A1, trapbar)")
                if abs(abs(g[2]) - zg) > 3:
                    errs.append(f"[{lbl}/{k['name']}] Hand haelt die Trap-Bar nicht am Griff (z {abs(g[2]):.0f} statt {zg:.0f}; A1, trapbar)")


# --------------------------------------------------------------------------
# Opus-Gate 2 (09.12.2026), Stopp-Regel: Klassen, die die Sichtpruefung fand und --check nicht meldete.
# Ursache U6: keine Durchdringungspruefung Koerper gegen Requisit (Kontakte sind nur Punkte auf Linien).
# --------------------------------------------------------------------------
S6_PUNKTE = ("upper_back", "head_back", "waist", "head_top")
S6_TOL = 3.0                  # cm hinter der Polsterflaeche (Haut im Polster; Polster gibt ~3 cm nach)
S6_RUNDUNG = 0.05             # Rundung der Fixpunkt-Ausgabe (Grenzfall -3,0 zaehlt nicht)
S7_POLSTER_TYPEN = ("schraegbank", "maschinensitz", "scottbank", "hyperextensionbank", "hackmaschine", "mat", "box", "bench")
S7_FAKTOR = 0.75              # Kapselradius = Haut-/Weichteilhuelle; fuer die Durchdringung zaehlt 75 % (Gewebe ist nachgiebig,
                              # die Kapsel ueberschaetzt die Rumpfdicke: Rueckenpunkt auf der Polsterflaeche liegt Achse+~9 cm)
S7_TOL_WEICH = 3.0            # cm: Polster (Sitz, Lehne, Kopfstuetze, Armpolster) gibt bis ~3 cm nach (Schaumstoff 5-8 cm Dicke)
S8_TOL = 1.5                  # cm: Hand ohne Griff im harten Teil (Polster: wie S7 weich)
S8_GRIFF_R, S8_GRIFF_KANTE = 5.0, 6.0
S7_TOL_HART = 1.5             # cm: Rahmen, Stapel, Pfosten, Platten, Wand - kein Nachgeben, nur Rundung/Gelenkpunkt-Toleranz


def _s7_volumes(tr):
    return _s7_volumes_props(tr.props)


def _s7_volumes_props(props):
    """(prim, weich) fuer alle ruhenden Requisit-Volumina (box/cyl): ohne gehaltene/am Koerper haengende Teile, ohne Griffstangen (r < 3)."""
    out = []
    for pr in props:
        for q in P.expand_props([pr]):
            if q["type"] not in ("box", "cyl") or G.is_held(q) or q.get("attach"):
                continue
            if q["type"] == "cyl" and q.get("r", 0) < 3:
                continue
            weich = pr["type"] in S7_POLSTER_TYPEN and q["type"] == "box" and min(q["size"]) <= 12 \
                and q.get("color") in (None, "equip_light", "equip") and (pr["type"] != "box" or q.get("color") in (None, "equip_light"))
            out.append((q, weich))
    return out


def _check_s6_s7(ex, errs):
    """S6 Koerper hinter Lehne: upper_back/head_back/head_top/waist innerhalb der Lehnenlaenge hoechstens 3 cm hinter der
    Polsterflaeche (schraegbank/maschinensitz mit winkel, nicht ohne_lehne) - in jedem Keyframe und Uebergangs-Zwischenschritt.
    S7 Koerperteil im Geraet: Kapseln (ohne Haende, Radius x 0,75) gegen box/cyl-Requisite; weiche Polster <= 3 cm, harte Teile <= 1,5 cm."""
    for lbl, tr in ex.tracks():
        sams = [(k["name"], k["params"]) for k in tr.kfs]
        for t in tr.trans:
            sams += [(f"{t['von']}->{t['nach']} ({j}/{P.N_SAMPLES})", s) for j, s in enumerate(t["samples"][1:-1], 1)]
        lehnen = [p for p in tr.props if p.get("type") in ("schraegbank", "maschinensitz") and "winkel" in p and not p.get("ohne_lehne")]
        vols = _s7_volumes(tr)
        worst6, worst7 = {}, {}
        for where, params in sams:
            S = tr.model.fk(params)
            for sb in lehnen:
                a = math.radians(sb["winkel"])
                px, py = sb["pivot"]
                L = sb.get("lehne_laenge", 95)
                ux, uy = -math.cos(a), math.sin(a)
                for n in S6_PUNKTE:
                    try:
                        x, y, _z = P.point(S, n)
                    except Exception:
                        continue
                    t_ = (x - px) * ux + (y - py) * uy
                    if t_ < 0 or t_ > L:
                        continue
                    dist = (x - px) * uy - (y - py) * ux          # > 0 vor der Lehne (Sitzseite)
                    if dist < -S6_TOL - S6_RUNDUNG and dist < worst6.get(n, (0, ""))[0]:
                        worst6[n] = (dist, where)
            if not vols:
                continue
            for seg, (a0, b0, r) in capsules(S).items():
                if P.base_name(seg) == "hand":     # Haende greifen Griffe/Stangen/Pfosten per Definition (Kontakt, A1)
                    continue
                # Zehen (Rig-Paket): Kontakt ueber A1/A7 und Eindringen toe_* (PENETRATION_PTS), nicht S7 - wie vor dem
                # Zehengelenk (alte Fusskapsel lag auf Knoechelhoehe).  Befund dazu: sz-scottcurl steht im Bodenrahmen.
                if P.base_name(seg) == "toes":
                    continue
                re_ = r * S7_FAKTOR
                for i in range(5):
                    q = tuple(a0[m] + (b0[m] - a0[m]) * i / 4 for m in range(3))
                    for vi, (pr, weich) in enumerate(vols):
                        pen = re_ - G.sdist(S, pr, q)
                        tol = S7_TOL_WEICH if weich else S7_TOL_HART
                        if pen > tol:
                            key = (P.base_name(seg), pr["type"], vi)
                            if pen - tol > worst7.get(key, (0, "", 0))[0]:
                                worst7[key] = (pen - tol, where, pen, weich)
        for n, (dist, where) in worst6.items():
            errs.append(f"[{lbl}/{where}] {n} liegt {abs(dist):.1f} cm hinter der Lehnenflaeche (max. {S6_TOL:g} cm) - "
                        f"Koerper steckt hinter der Lehne (S6)")
        for (seg, ty, vi), (_ex, where, pen, weich) in worst7.items():
            errs.append(f"[{lbl}/{where}] Koerperteil {seg} steckt {pen:.1f} cm im Geraet ({ty}#{vi}, "
                        f"{'weiches Polster, max. ' + format(S7_TOL_WEICH, 'g') if weich else 'harter Teil, max. ' + format(S7_TOL_HART, 'g')} cm) (S7)")


def _greifbar(pr):
    """Griff/Stange/Holm: Zylinder r <= 5 oder stabfoermiger Quader (zwei kleinste Kanten <= 6 cm)."""
    if pr["type"] == "cyl":
        return pr.get("r", 0) <= S8_GRIFF_R
    return sorted(pr["size"])[1] <= S8_GRIFF_KANTE


def _check_s8(ex, errs):
    """S8 Hand ohne Griff in einer Flaeche (Boden, Matte, Wand, Bank, Polster): Handsegment wrist->fingertip hoechstens
    1,5 cm unter der Oberflaeche (Polster 3 cm wie S7), in jedem Keyframe und Uebergangs-Zwischenschritt.  Ausgenommen sind nur Griffe/Stangen
    (_greifbar) an Haenden mit grip-Kontakt oder gehaltenem Requisit; ein 'grip'-Fixpunkt an einer Flaeche zaehlt nicht."""
    for lbl, tr in ex.tracks():
        sams = [(k["name"], k["params"], k["fix"]) for k in tr.kfs]
        for t in tr.trans:
            sams += [(f"{t['von']}->{t['nach']} ({j}/{P.N_SAMPLES})", s, tr.kf(t["von"])["fix"])
                     for j, s in enumerate(t["samples"][1:-1], 1)]
        vols = _s7_volumes(tr)
        boden = any(p.get("type") in ("floor", "mat") for p in tr.props)
        held = _held_grips(tr.props)
        worst = {}
        for where, params, fix in sams:
            S = tr.model.fk(params)
            for sd in ("l", "r"):
                wr, ft = P.point(S, f"wrist_{sd}"), P.point(S, f"fingertip_{sd}")
                # Opus-Gate 4: seitengenau; nur bei gespiegelter Pose (mirror) gilt der grip_l-Fixpunkt auch rechts
                gp = {str(f.get("point", "")) for f in fix}
                greift = f"grip_{sd}" in held or f"grip_{sd}" in gp or (tr.model.mirror and "grip_l" in gp)
                for i in range(9):
                    q = tuple(wr[m] + (ft[m] - wr[m]) * i / 8 for m in range(3))
                    hits = [(("Boden", 0), -q[1], S8_TOL)] if boden else []
                    hits += [((pr["type"], vi), -G.sdist(S, pr, q), S7_TOL_WEICH if weich else S8_TOL)
                             for vi, (pr, weich) in enumerate(vols) if not (greift and _greifbar(pr))]
                    for key, pen, tol in hits:
                        if pen > tol and pen > worst.get((sd,) + key, (0,))[0]:
                            worst[(sd,) + key] = (pen, where, tol)
        for (sd, ty, vi), (pen, where, tol) in worst.items():
            errs.append(f"[{lbl}/{where}] Hand {sd} ohne Griff steckt {pen:.1f} cm in der Flaeche ({ty}#{vi}, "
                        f"max. {tol:g} cm) (S8)")


def _check_pilot_opus(data, meta, ex, nm_raw, errs):
    """Opus Pilot P1-P7 (08.12.2026), Stopp-Regel: Klassen, die die Sichtpruefung fand und --check nicht meldete.
    S1 starre Stange: Griffabstand grip_l-grip_r je Spur konstant (Haende rutschen nicht auf der Stange).
    S2 Fehlerspur aendert ein Geraet: nur erlaubt, wenn der Fehler selbst ein Einstellungsfehler ist
       (normen.json fehler.<id>.requisit_fehler = true, z. B. 'Bank zu steil').
    S3 isometric:true in einer Familie mit dynamischem umkehr_typ (umgeht A5 und die Umkehr-Norm-Pflicht)."""
    for lbl, tr in ex.tracks():
        if any(pr["type"] in STARR_STANGE for pr in tr.props):
            ds = [(k["name"], math.dist(P.point(tr.model.fk(k["params"]), "grip_l"), P.point(tr.model.fk(k["params"]), "grip_r")))
                  for k in tr.kfs]
            lo, hi = min(v for _, v in ds), max(v for _, v in ds)
            if hi - lo > STARR_TOL:
                errs.append(f"[{lbl}] Griffabstand an der starren Stange schwankt {lo:.0f}..{hi:.0f} cm "
                            f"({', '.join(f'{n} {v:.0f}' for n, v in ds)}) - Haende rutschen auf der Stange (S1)")
    fam = nm_raw.get("familien", {}).get(norm_familie(meta, data, nm_raw), {})
    base_props = data.get("props", [])
    for it in data.get("fehler", []):
        if "props" not in it:
            continue
        geaendert = [p.get("type") for p in it["props"] if p not in base_props and p.get("type") not in FEHLER_PROPS_FREI]
        geaendert += [p.get("type") for p in base_props if p not in it["props"] and p.get("type") not in FEHLER_PROPS_FREI]
        entry = fam.get("fehler", {}).get(it["id"], {}) or nm_raw.get("muster", {}).get((meta or {}).get("muster"), {}).get("fehler", {}).get(it["id"], {})
        if geaendert and not entry.get("requisit_fehler"):
            errs.append(f"[fehler:{it['id']}] Fehlerspur veraendert das Geraet ({', '.join(sorted(set(geaendert)))}) - "
                        f"ein Bewegungsfehler laesst das Geraet unveraendert; Einstellungsfehler brauchen "
                        f"'requisit_fehler': true in normen.json (S2)")
    ut = _umkehr_typ(meta, data, nm_raw)[0]
    if data.get("isometric") and ut in ("exzentrisch", "konzentrisch"):
        errs.append(f"Pose ist \"isometric\": true, Familie '{norm_familie(meta, data, nm_raw)}' ist aber dynamisch "
                    f"(umkehr_typ {ut}) (S3/A5)")


def check_r5(data, meta, ex, nm, views, errs, warns, lines):
    names = [k["name"] for k in data["keyframes"]]
    hands = data.get("hands", {})
    nm_raw = load_normen()

    # ---- A1: haengende Requisiten an grip_* -------------------------------------------------------------
    for lbl, tr in ex.tracks():
        for pr in tr.props:
            t = pr["type"]
            if t in HELD_TYPES and not str(pr.get("attach", "")).startswith("grip_"):
                errs.append(f"[{lbl}] {t} haengt an '{pr.get('attach')}' statt an grip_l/grip_r (A1: Requisit in der Hand)")
            if t == "cable":
                tos = str(pr.get("to", "")).split("+")
                ok = all(x.startswith(("grip_", "ankle_", "shin_low_")) for x in tos)
                if not ok:
                    errs.append(f"[{lbl}] Kabel endet an '{pr.get('to')}' statt an grip_* (A1)")
            if t == "hebelarm" and not str(pr.get("to", "")).startswith(("grip_", "shin_low_", "ankle_", "forearm_under", "elbow_tip")):
                errs.append(f"[{lbl}] Hebelarm endet an '{pr.get('to')}' statt an grip_*/shin_low_* (A1)")
            if t in ("bar", "langhantel"):
                for k in ("from", "to"):
                    v = pr.get(k)
                    if isinstance(v, str) and not v.startswith(("grip_", "upper_back", "shoulder_top")):
                        errs.append(f"[{lbl}] Stange haengt an '{v}' statt an grip_* (A1)")

    _check_p56_props(ex, errs)
    _check_trapbar(ex, errs)
    _check_hantelachse(ex, errs)
    _check_pilot_opus(data, meta, ex, nm_raw, errs)
    _check_s6_s7(ex, errs)
    _check_s8(ex, errs)

    # ---- A1 Kontakte, A7 Bodenkontakt, Eindringen ---------------------------------------------------------
    for lbl, tr in ex.tracks():
        prims = P.expand_props(tr.props)
        held = _held_grips(prims)
        for k in tr.kfs:
            S = tr.model.fk(k["params"])
            pts = _world_contacts(k["fix"])
            # Hand greift an fester Stelle ohne gehaltenes Requisit -> muss an einem Requisit liegen (Griff, Stange)
            for f in k["fix"]:
                pn = f.get("point", "")
                if pn.startswith("grip_") and "at" in f and pn not in held and all(c is not None for c in f["at"]):
                    pts.append(pn)
            if tr.model.mirror:
                pts += [p[:-2] + "_r" for p in pts if p.endswith("_l")]
            for pn in dict.fromkeys(pts):
                d, who = G.nearest_support(S, prims, P.point(S, pn))
                if d > CONTACT_TOL:
                    pt = P.point(S, pn)
                    errs.append(f"[{lbl}/{k['name']}] Kontakt {pn} liegt nicht auf Boden/Requisit: {d:.1f} cm daneben "
                                f"(naechstes: {who}; Punkt {pt[0]:.0f}/{pt[1]:.0f}/{pt[2]:.0f}) (A1)")
            for pn in PENETRATION_PTS:
                pt = P.point(S, pn)
                for i, pr in enumerate(prims):
                    if pr["type"] in ("floor", "line") or G.is_held(pr) or pr.get("attach"):
                        continue
                    d = G.sdist(S, pr, pt)
                    if d < -PENETRATION_ERR:
                        errs.append(f"[{lbl}/{k['name']}] {pn} steckt {abs(d):.0f} cm im Requisit {pr['type']}#{i} "
                                    f"(Requisitenposition pruefen, A1)")
        if True:   # A7 gilt auch fuer Isometrie
            worst, wname = 0.0, ""
            for t in tr.trans:
                for j, sm in enumerate(t["samples"]):
                    S = tr.model.fk(sm)
                    best = min(G.nearest_support(S, prims, P.point(S, pn))[0] for pn in SUPPORT_PTS)
                    if best > worst:
                        worst, wname = best, f"{t['von']}->{t['nach']} ({j}/{P.N_SAMPLES})"
            fam_n = norm_familie(meta, data, nm_raw)
            flug = nm_raw.get("familien", {}).get(fam_n, {}).get("flug")   # A7-Ausnahme Flugphase (Opus Prio 1, Entsch. 3)
            if worst > CONTACT_TOL and flug and worst <= flug["max_cm"] + 1e-6:
                lines.append(f"OK   [{lbl}] Flugphase {worst:.1f} cm bei {wname} <= Flug-Grenze {flug['max_cm']} cm "
                             f"der Familie {fam_n} (A7-Ausnahme)")
            elif worst > CONTACT_TOL:
                errs.append(f"[{lbl}] schwebt: kein Kontaktpunkt <= {CONTACT_TOL} cm ueber Boden/Requisit, "
                            f"Abstand {worst:.1f} cm bei {wname}"
                            + (f"; Flug-Grenze {flug['max_cm']} cm der Familie {fam_n} ueberschritten" if flug else "")
                            + " (A7)")

    # ---- A3 Physiologie -----------------------------------------------------------------------------------
    cat_f = nm["fehler"]
    for lbl, tr in ex.tracks():
        entry = cat_f.get(lbl.split(":", 1)[1]) if lbl.startswith("fehler:") else None
        seen = set()
        for i, k in enumerate(tr.kfs):
            tr_next = tr.trans[i]
            kb = tr.kf(tr_next["nach"])
            S = tr.model.fk(k["params"])
            for sd in ("l", "r"):
                if sd == "r" and tr.model.mirror and not any(q.endswith("_r") for q in tr.model.explicit_r):
                    continue
                hs_k = _handstuetz(S, k["fix"], sd, hands, tr.props)
                hs_t = hs_k and _handstuetz(tr.model.fk(kb["params"]), kb["fix"], sd, hands, tr.props)
                for base, (lo, hi) in PHYS.items():
                    q = base if base == "neck" else f"{base}_{sd}"
                    if base == "neck" and sd == "r":
                        continue
                    for where, params, hs in [(k["name"], k["params"], hs_k)] + \
                            [(f"{tr_next['von']}->{tr_next['nach']}", s, hs_t) for s in tr_next["samples"][1:-1]]:
                        v = tr.model.full(params)[q]
                        a, b = (lo, hi)
                        if base == "shoulder_rot" and tr.model.full(params)[f"shoulder_{sd}"] >= PHYS_ER_HOCH_AB:
                            a = PHYS_ER_HOCH
                        if base == "wrist" and hs:
                            a, b = PHYS_HANDSTUETZ
                            v = abs(v)
                        if a - 0.5 <= v <= b + 0.5:
                            continue
                        if entry and _norm_requests(entry, q, a, b):
                            continue
                        key = (q, where.split("->")[0])
                        if key in seen:
                            continue
                        seen.add(key)
                        errs.append(f"[{lbl}/{where}] {q} = {v:.0f} ausserhalb des physiologischen Normalbereichs "
                                    f"{a}..{b}{' (Handstuetz)' if (base == 'wrist' and hs) else ''} (A3)")
                # Vorgabe selbst (auch wenn der Loeser sie ueberstimmt): Batch-Agenten schreiben Extremwerte explizit
                for base, (lo, hi) in PHYS.items():
                    q = base if base == "neck" else f"{base}_{sd}"
                    gv = k["explicit"].get(q)
                    if gv is None or (base == "neck" and sd == "r"):
                        continue
                    a, b = (PHYS_HANDSTUETZ if (base == "wrist" and hs_k) else (lo, hi))
                    if base == "shoulder_rot" and tr.model.full(k["params"])[f"shoulder_{sd}"] >= PHYS_ER_HOCH_AB:
                        a = PHYS_ER_HOCH
                    vv = abs(gv) if (base == "wrist" and hs_k) else gv
                    if not (a - 0.5 <= vv <= b + 0.5) and not (entry and _norm_requests(entry, q, a, b)) \
                            and (q, k["name"]) not in seen:
                        seen.add((q, k["name"]))
                        errs.append(f"[{lbl}/{k['name']}] Vorgabe {q} = {gv:.0f} ausserhalb des physiologischen "
                                    f"Normalbereichs {a}..{b} (A3)")
                if hs_k and tr.model.full(k["params"])[f"elbow_{sd}"] < 2:
                    warns.append(f"[{lbl}/{k['name']}] Ellbogen {sd} im Stuetz verriegelt (0 Grad) (A3)")

    # ---- A4 Symmetrie -------------------------------------------------------------------------------------
    if meta and meta.get("unilateral") and data.get("mirror", True):
        errs.append("Einseitige Uebung (unilateral in exercises.json), aber mirror nicht false (A4)")
    if data.get("mirror", True) is False and not data.get("asymmetrisch"):
        for lbl, tr in ex.tracks():
            for k in tr.kfs:
                p = k["params"]
                for b in P.SIDE_PARAMS:
                    dv = abs(p[f"{b}_l"] - p[f"{b}_r"])
                    lim = SYM_CM if b.startswith("scap") else SYM_DEG
                    if dv > lim:
                        errs.append(f"[{lbl}/{k['name']}] Seiten ungleich: {b}_l {p[b + '_l']:.0f} / {b}_r "
                                    f"{p[b + '_r']:.0f} (mirror:false ohne \"asymmetrisch\": true, A4)")
                        break

    # ---- A5 Tempo + Cues ----------------------------------------------------------------------------------
    tempo = ex.base.trans
    if not data.get("isometric"):
        n = len(names)
        end = data.get("end_keyframe", names[1] if n > 1 else names[0])
        u = names.index(end) if end in names else 1
        ut, src = _umkehr_typ(meta, data, nm_raw)
        if ut == "isometrisch":     # Opus Prio 1: isometrische Familie verlangt eine isometrische Pose
            errs.append(f"Tempo: Familie '{norm_familie(meta, data, nm_raw)}' ist isometrisch (umkehr_typ in normen.json), "
                        f"die Pose ist aber nicht \"isometric\": true (A5)")
            ut = "isometrisch-fehler"
        ecc = sum(t["dauer"] for t in tempo if t["typ"] == "exzentrisch")
        con = sum(t["dauer"] for t in tempo if t["typ"] == "konzentrisch")
        explosiv = (meta or {}).get("muster") in EXPLOSIV_MUSTER or any(t["ease"] == "explosiv" for t in tempo)
        if not explosiv and ecc + 1e-6 < con:
            errs.append(f"Tempo: exzentrisch {ecc:.2f} s kuerzer als konzentrisch {con:.2f} s (A5)")
        if not ut and any(t["typ"] in ("exzentrisch", "konzentrisch") for t in tempo):
            errs.append(f"Tempo: kein umkehr_typ in normen.json fuer Familie '{norm_familie(meta, data, nm_raw)}' "
                        f"/ Muster '{(meta or {}).get('muster')}', Pose ist nicht isometrisch (V2: Norm-Eintrag "
                        f"umkehr_typ durch Opus noetig)")
        if ut and ut != "isometrisch-fehler":
            opp = "konzentrisch" if ut == "exzentrisch" else "exzentrisch"
            hin, rueck = tempo[:u], tempo[u:]
            bad = [t for t in hin if t["typ"] not in (ut, "neutral", "halten")] + \
                  [t for t in rueck if t["typ"] not in (opp, "neutral", "halten")]
            if bad or not any(t["typ"] == ut for t in hin) or not any(t["typ"] == opp for t in rueck):
                errs.append(f"Tempo: Weg zur Umkehr ({end}) muss '{ut}' sein, zurueck '{opp}' "
                            f"(ist {[t['typ'] for t in tempo]}; umkehr_typ aus {src}) (A5)")
            else:
                lines.append(f"OK   Tempo: zur Umkehr {ut}, zurueck {opp} (umkehr_typ aus {src}); "
                             f"exzentrisch {ecc:.2f} s >= konzentrisch {con:.2f} s")
    for c in data.get("cues", []):
        words = [w for w in c["text"].split() if any(ch.isalnum() for ch in w)]
        if len(words) > CUE_WORDS:
            errs.append(f"Cue zu lang ({len(words)} Woerter, max. {CUE_WORDS}): '{c['text']}' (A5)")
        if c["phase"] in names:
            i = names.index(c["phase"])
            d_in = tempo[i - 1]["dauer"]
            d_out = ex.base.kfs[i]["hold"] + tempo[i]["dauer"]
            off = c.get("offset", 0) or 0
            if not -d_in - 1e-6 <= off <= d_out + 1e-6:
                errs.append(f"Cue '{c['text']}': offset {off} ausserhalb von Uebergang/Hold ({-d_in:.2f}..{d_out:.2f} s) (A5)")

    # ---- A6 Anpassungen gegen Basisnormen -----------------------------------------------------------------
    fam = norm_familie(meta, data, nm_raw)
    base_norms = [m for m in nm["pruefungen"] if not m.get("_zusatz")]
    for a in data.get("anpassungen", []):
        lbl = "anpassung:" + a["id"]
        entry = nm["anpassungen"].get(a["id"]) or {}
        expl = set(entry.get("ersetzt", []))
        # V1: implizites Ersetzen nur fuer die Keyframes, die die eigene Norm der Anpassung tatsaechlich abdeckt
        own = {}
        for m in entry.get("pruefungen", []):
            own.setdefault(norm_subject(m), set()).update(kf_names(data, m["kf"], ex.variants[lbl]))
        keep = []
        for m in base_norms:
            if norm_id(m) in expl:
                lines.append(f"--   {lbl}: Basisnorm {norm_id(m)} ersetzt (ausdruecklich)")
                continue
            cov = own.get(norm_subject(m))
            if not cov:
                keep.append(m)
                continue
            allk = kf_names(data, m["kf"], ex.variants[lbl])
            rest = [k for k in allk if k not in cov]
            if not rest:
                lines.append(f"--   {lbl}: Basisnorm {norm_id(m)} ersetzt (eigene Norm, gleiche Keyframes)")
            else:
                lines.append(f"--   {lbl}: Basisnorm {norm_id(m)} nur an {sorted(set(allk) & cov) or '-'} ersetzt, "
                             f"bleibt aktiv an {rest} (V1)")
                keep += [dict(m, kf=k) for k in rest]
        e2 = []
        run_norms(data, ex, keep, ex.variants[lbl], lbl + " (Basisnorm)", views, e2, warns, lines)
        errs += [x.replace("Normwert verfehlt", "Basisnorm verfehlt (A6, id " +
                           next((norm_id(m) for m in keep if m.get("text", m["messung"]) in x), "?") + ")")
                 for x in e2]
        known = {norm_id(m) for m in base_norms}
        for x in expl - known:
            errs.append(f"[{lbl}] 'ersetzt' nennt unbekannte Norm-id {x} (A6)")
