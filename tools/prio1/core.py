"""Kern fuer den Prio-1-Normenvorschlag: Helfer + Registrierung der Familien (NF = Norm-Familie).

Alle NF-Module (nf_*.py) rufen `fam(...)` auf. `bauen.py` setzt daraus data/poses/normen_prio1_vorschlag.json zusammen,
prueft sie und schreibt die Pruefliste. Keine Aenderung an normen.json.
"""
NF = {}          # name -> dict
ORDER = []


def _n(kf, messung, text, lo, hi, why, **kw):
    m = {"kf": kf, "messung": messung, "text": text}
    if lo is not None:
        m["min"] = lo
    if hi is not None:
        m["max"] = hi
    m.update({k: v for k, v in kw.items() if v is not None})
    m["kommentar"] = why
    return m


def g(kf, gelenk, lo, hi, text, why):
    return _n(kf, "gelenk", text, lo, hi, why, gelenk=gelenk)


def py(kf, punkt, lo, hi, text, why, ax="y"):
    return _n(kf, "punkt_" + ax, text, lo, hi, why, punkt=punkt)


def d(kf, ax, punkt, bezug, lo, hi, text, why):
    return _n(kf, "d" + ax, text, lo, hi, why, punkt=punkt, bezug=bezug)


def sh(kf, seg, lo, hi, text, why):
    return _n(kf, "segment_horizontal", text, lo, hi, why, segment=seg)


def sv(kf, seg, lo, hi, text, why):
    return _n(kf, "segment_vertikal", text, lo, hi, why, segment=seg)


def svs(kf, seg, lo, hi, text, why):
    return _n(kf, "segment_vertikal_seite", text, lo, hi, why, segment=seg)


def ab(kf, lo, hi, text, why):
    return _n(kf, "arm_abspreizung", text, lo, hi, why)


def dist(kf, punkt, bezug, lo, hi, text, why):
    return _n(kf, "abstand", text, lo, hi, why, punkt=punkt, bezug=bezug)


def lin(kf, punkt, a, b, lo, hi, text, why):
    return _n(kf, "abstand_linie", text, lo, hi, why, punkt=punkt, a=a, b=b)


def bx(an, kf, ax, punkt, bezug, lo, hi, text, why):          # ax: dx | dy
    return _n(kf, "bild_" + ax, text, lo, hi, why, ansicht=an, punkt=punkt, bezug=bezug)


def bab(an, kf, punkt, bezug, lo, hi, text, why):
    return _n(kf, "bild_abstand", text, lo, hi, why, ansicht=an, punkt=punkt, bezug=bezug)


def bw(an, kf, a, b, c, lo, hi, text, why):
    return _n(kf, "bild_winkel", text, lo, hi, why, ansicht=an, a=a, b=b, c=c)


def bsv(an, kf, seg, lo, hi, text, why):
    return _n(kf, "bild_segment_vertikal", text, lo, hi, why, ansicht=an, segment=seg)


def bs(an, kf, punkt, text, why):
    return _n(kf, "bild_sichtbar", text, 1, 1, why, ansicht=an, punkt=punkt)


def pitch(lo, hi, text, why):
    return _n("start", "kamera_pitch", text, lo, hi, why, ansicht=2)


def fe(id, titel, quelle, punkt, ansicht, norms, sicht, kf="umkehr", warum=""):
    """Fehler: norms = erzwingende Normen; sicht = Normen, die die Sichtbarkeit in der Marker-Ansicht belegen.
    ansicht = 1|2 (Ansicht, in der der Marker erscheinen soll; die Sichtbarkeitsnormen messen dort)."""
    return {"id": id, "titel": titel, "quelle": quelle, "marker_punkt": punkt, "marker_ansicht": ansicht,
            "marker_kf": kf, "norms": norms, "sicht": sicht, "warum": warum}


def an(id, titel, norms=None, ersetzt=None, spur=True, warum="", ersatz=None):
    """Anpassung. spur=False: nicht als Pose-Spur abbildbar (Begruendung in warum)."""
    return {"id": id, "titel": titel, "norms": norms or [], "ersetzt": ersetzt or [], "spur": spur, "warum": warum}


import json as _json, os as _os
_NJ = _json.load(open(_os.path.join(_os.path.dirname(__file__), "..", "..", "data", "poses", "normen.json")))


def fam(name, muster, members, umkehr, ansichten, start, props, norms, fehler, anp=(), ausnahmen=None, unsicher=(),
        isometrisch=False, ende=None, erbt=None, basis_drop=(), ref=None):
    """name: Norm-Familie. umkehr: umkehr_typ (exzentrisch|konzentrisch|explosiv|None).
    ansichten: dict(haupt, zweite, pitch, yaw, zeigt). start: Startkeyframe-Konvention (Text). props: Liste Requisiten
    mit Kontaktflaechen. ende: Name/Beschreibung der Umkehr-Stellung."""
    assert name not in NF, name
    base = list(norms)
    if erbt:
        pn = NF[erbt]["norms"] if erbt in NF else _NJ["familien"][erbt]["pruefungen"]
        keep = [dict(m, kommentar=m.get("kommentar") or f"geerbt aus Familie {erbt} (freigegeben)") for m in pn if _id(m) not in set(basis_drop)]
        assert len(keep) == len(pn) - len(set(basis_drop)), ("basis_drop unbekannt", name, basis_drop)
        base = keep + base
    NF[name] = dict(name=name, muster=muster, members=list(members), umkehr=umkehr, ansichten=ansichten, start=start,
                    props=props, norms=base, fehler=list(fehler), anp=list(anp), ausnahmen=ausnahmen or {},
                    unsicher=list(unsicher), isometrisch=isometrisch, ende=ende, erbt=erbt, ref=ref or {})
    ORDER.append(name)
    return NF[name]


def _id(m):
    """Gleiche Regel wie posecheck.norm_id (ohne Import, damit core.py allein laeuft)."""
    if m["messung"] == "bild_winkel":
        subj = f"{m.get('a')}-{m.get('b')}-{m.get('c')}"
    elif m["messung"] == "abstand_linie":
        subj = f"{m.get('punkt')}|{m.get('a')}-{m.get('b')}"
    else:
        subj = m.get("gelenk") or m.get("segment") or m.get("punkt") or ""
        if m.get("bezug"):
            subj += "|" + m["bezug"]
    s = f"{m['messung']}:{subj}" + (f"#{m['ansicht']}" if m.get("ansicht") else "")
    i = s.index(":")
    return f"{s[:i]}@{m['kf']}{s[i:]}"


def A(haupt, zweite, pitch=0, yaw=None, zeigt="", pitch1=0):
    return dict(haupt=haupt, zweite=zweite, pitch=pitch, yaw=yaw, zeigt=zeigt, pitch1=pitch1)


def pitch1(lo, hi, text, why):
    return _n("start", "kamera_pitch", text, lo, hi, why, ansicht=1)


ERG = {}      # Ergaenzungen bestehender (freigegebener) Familien: name -> dict(fehler, anp, members, unsicher)


def erg(name, members, fehler=(), anp=(), unsicher=()):
    ERG[name] = dict(name=name, members=list(members), fehler=list(fehler), anp=list(anp), unsicher=list(unsicher))
