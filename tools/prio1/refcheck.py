"""Plausibilitaetstest der Normentwuerfe mit Referenzposen (reine Gelenkwinkel, kein IK, keine Requisiten).
Je Familie: ref = {start:{..}, umkehr:{..}, boden:[Punkte auf y=boden_y], boden_y, fehler:{id:{override}}, anp:{id:{kf:{override}}}}
Winkel ohne Seitensuffix gelten fuer beide Seiten. Ergebnis: Liste Befunde (Text)."""
import math, os, sys
PROJECT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(PROJECT, "render"))
import pose3d as P  # noqa: E402

NEUTRAL = P.neutral()


def build(spec, boden, boden_y=0.0, root=None):
    p = dict(NEUTRAL)
    for k, v in spec.items():
        if k in ("root_x", "root_y", "root_z") or k in P.GLOBAL_PARAMS:
            p[k] = v
        elif k in P.SIDE_PARAMS:
            p[k + "_l"] = v
            p[k + "_r"] = v
        else:
            p[k] = v
    for k in P.SIDE_PARAMS:               # explizite Seitenwerte nach den allgemeinen
        for s in "lr":
            if f"{k}_{s}" in spec:
                p[f"{k}_{s}"] = spec[f"{k}_{s}"]
    m = P.Model(mirror=False)
    if boden:
        S = m.fk(p)
        low = min(P.point(S, b)[1] for b in boden)
        p["root_y"] += boden_y - low
    return m, p


def cam_of(an, k):
    a = an["haupt"] if k == 1 else an["zweite"]
    v = {"cam": a}
    if k == 1 and an.get("yaw"):
        v["yaw"] = an["yaw"]
    if k == 2:
        v["pitch"] = an.get("pitch", 0)
    elif an.get("pitch1"):
        v["pitch"] = an["pitch1"]
    return v


def measure(m, p, an, nm):
    typ = nm["messung"]
    if typ == "kamera_pitch":
        return float(cam_of(an, nm.get("ansicht", 2)).get("pitch", 0))
    if typ == "bild_sichtbar":
        return 1.0
    if typ.startswith("bild_"):
        cam = P.camera(cam_of(an, nm.get("ansicht", 2)))
        S = m.fk(p)
        pr = lambda n: P.project(cam, P.point(S, n))
        if typ == "bild_segment_vertikal":
            o, Rm = S[nm["segment"]]
            a = P.project(cam, o)
            b = P.project(cam, P.vadd(o, P.seg_axis(nm["segment"], Rm), 10))
            return math.degrees(math.atan2(abs(b[0] - a[0]), abs(b[1] - a[1]) or 1e-9))
        if typ == "bild_winkel":
            a, b, c = pr(nm["a"]), pr(nm["b"]), pr(nm["c"])
            v1, v2 = (a[0] - b[0], a[1] - b[1]), (c[0] - b[0], c[1] - b[1])
            cv = (v1[0] * v2[0] + v1[1] * v2[1]) / ((math.hypot(*v1) * math.hypot(*v2)) or 1)
            return math.degrees(math.acos(max(-1, min(1, cv))))
        a, b = pr(nm["punkt"]), pr(nm["bezug"])
        if typ == "bild_dx":
            return a[0] - b[0]
        if typ == "bild_dy":
            return b[1] - a[1]
        if typ == "bild_abstand":
            return math.hypot(a[0] - b[0], a[1] - b[1])
    return P.measure(m, p, nm)


def inrange(v, nm):
    return (nm.get("min") is None or v >= nm["min"] - 1e-6) and (nm.get("max") is None or v <= nm["max"] + 1e-6)


def kfs_for(role):
    return {"start": ["start"], "umkehr": ["umkehr"], "alle": ["start", "umkehr"]}.get(role, [])


def _subject(m):
    import core
    return core._id(m).split("@")[0] + core._id(m).split(":", 1)[1]


def run(nf, muster_norms):
    """Gibt (befunde, protokoll) zurueck."""
    import core
    ref = nf.get("ref") or {}
    if not ref or not ref.get("start") or not ref.get("umkehr"):
        return ["ref fehlt"], []
    an = nf["ansichten"]
    boden, by = ref.get("boden"), ref.get("boden_y", 0.0)
    base_spec = {"start": ref["start"], "umkehr": ref["umkehr"]}

    def params(role, over=None):
        spec = dict(base_spec[role])
        if over:
            spec.update(over)
        b = ref.get("boden_" + role, boden)
        return build(spec, b, ref.get("boden_y_" + role, by))

    norms = [m for m in muster_norms if m.get("id") not in nf["ausnahmen"]] + nf["norms"]
    bef, log = [], []

    def evaluate(nlist, over_by_role, label, expect_ok=True, skip_roles=()):
        res = []
        for nm in nlist:
            for role in kfs_for(nm["kf"]):
                over = over_by_role.get(role)
                mdl, p = params(role, over)
                try:
                    v = measure(mdl, p, an, nm)
                except Exception as e:  # noqa
                    res.append((nm, role, None, False, f"{e}"))
                    continue
                res.append((nm, role, v, inrange(v, nm), ""))
        return res

    # Basis
    for nm, role, v, ok, err in evaluate(norms, {}, "basis"):
        t = f"{core._id(nm)}[{role}]"
        log.append(f"basis {t} = {v if v is None else round(v, 1)} {'OK' if ok else 'FEHL'} ({nm.get('min', '-')}..{nm.get('max', '-')})")
        if not ok:
            bef.append(f"BASIS {t}: {None if v is None else round(v, 1)} ausserhalb {nm.get('min', '-')}..{nm.get('max', '-')} {err}")
    # Fehler
    for f in nf["fehler"]:
        fr = (ref.get("fehler") or {}).get(f["id"])
        if not fr:
            bef.append(f"FEHLER {f['id']}: keine Referenz")
            continue
        for nm, role, v, ok, err in evaluate(f["norms"] + f["sicht"], fr, "fehler"):
            if not ok:
                bef.append(f"FEHLER {f['id']} {core._id(nm)}[{role}]: {None if v is None else round(v, 1)} ausserhalb {nm.get('min', '-')}..{nm.get('max', '-')} {err}")
        # Trennung: Basis darf nicht alle erzwingenden Normen erfuellen
        okb = [inrange(measure(*params(r), an, nm), nm) for nm in f["norms"] for r in kfs_for(nm["kf"])]
        if okb and all(okb):
            bef.append(f"FEHLER {f['id']}: Basis erfuellt die Fehlernormen bereits (keine Trennung)")
        # Sicht: Differenz Basis/Fehler in der Marker-Ansicht >= 3 % Bildbreite grob: Punktverschiebung >= 4 cm
    # Anpassungen
    for a in nf["anp"]:
        if not a["spur"]:
            continue
        ar = (ref.get("anp") or {}).get(a["id"])
        if not ar:
            bef.append(f"ANP {a['id']}: keine Referenz")
            continue
        own_subj = {}
        for nm in a["norms"]:
            own_subj.setdefault(_subject(nm), set()).update(kfs_for(nm["kf"]))
        expl = set(a["ersetzt"])
        keep = []
        for nm in norms:
            if core._id(nm) in expl:
                continue
            cov = own_subj.get(_subject(nm))
            if cov:
                rest = [r for r in kfs_for(nm["kf"]) if r not in cov]
                keep += [dict(nm, kf=r) for r in rest]
            else:
                keep.append(nm)
        for nm, role, v, ok, err in evaluate(a["norms"] + keep, ar, "anp"):
            if not ok:
                bef.append(f"ANP {a['id']} {core._id(nm)}[{role}]: {None if v is None else round(v, 1)} ausserhalb {nm.get('min', '-')}..{nm.get('max', '-')} {err}")
    return bef, log
