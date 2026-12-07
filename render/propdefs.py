#!/usr/bin/env python3
"""Zusammengesetzte Requisiten (Prio-1-Piloten P1-P7) -> Primitive (box, cyl, sphere, line).
Wird von pose3d.expand_props aufgerufen.  Alle Masse in cm, Koordinaten wie FORMAT.md.
A1-Kontaktflaechen ergeben sich aus den Primitiven (propgeom.sdist), Verdeckung aus der Zeichenreihenfolge (layer)."""
import math


def _box(at, size, color=None, rot=0, **kw):
    d = {"type": "box", "at": [round(v, 2) for v in at], "size": [round(v, 2) for v in size]}
    if rot:
        d["rot_z"] = round(rot, 3)
    if color:
        d["color"] = color
    d.update(kw)
    return d


def _cyl(at, axis, r, length, **kw):
    d = {"type": "cyl", "at": [round(v, 2) for v in at], "axis": list(axis), "r": r, "length": length}
    d.update(kw)
    return d


def langhantel(pr):
    """Stange zwischen from/to (Griffpunkte) + Scheiben (r 22,5) an der Stangenmitte."""
    a, b = pr["from"], pr["to"]
    n = pr.get("scheiben", 2)
    reach = pr.get("extend", 26)
    out = [{"type": "line", "from": a, "to": b, "w": 2.8, "extend": reach, "color": "equip",
            "layer": pr.get("layer", "auto")}]
    mid = a + "+" + b
    z0 = pr.get("scheibe_z", 52)           # erste Scheibe ab Stangenmitte
    for sg in (-1, 1):
        for i in range(n):
            out.append(_cyl([0, 0, sg * (z0 + i * 4.4)], [0, 0, 1], 22.5, 4.0, attach=mid, hub=3.0,
                            layer=pr.get("scheiben_layer", "under")))
    return out


def rack(pr):
    """Hantelstaender: 2 Pfosten (z +-zp), J-Haken, Fussbalken, Safety-Arme.  Alles hinter der Figur (layer under)."""
    x = pr["x"]                      # Pfosten-Mitte (x)
    zp = pr.get("zp", 54)
    h = pr.get("height", 150)
    hook_y = pr["hook_y"]
    safe_y = pr.get("safety_y")
    ly = pr.get("layer", "under")
    out = []
    for sg in (-1, 1):
        out.append(_box([x, h / 2, sg * zp], [6.4, h, 6.4], "equip_dark", layer=ly))
        out.append(_box([x + 6, 1.5, sg * zp], [78, 3, 6.4], "equip_dark", layer=ly))                  # Fussbalken
        out.append(_box([x + 3.5, hook_y - 2, sg * (zp - 7.2)], [9, 4, 8.0], "equip", layer=ly))       # Haken (J)
        out.append(_box([x + 7.2, hook_y + 0.5, sg * (zp - 7.2)], [2.4, 6, 8.0], "equip", layer=ly))   # Hakenlippe
        if safe_y is not None:
            out.append(_box([x + 16, safe_y, sg * (zp - 7.2)], [32, 3, 8.0], "equip", layer=ly))        # Safety-Arm
    out.append(_box([x, h - 2, 0], [6.4, 4, 2 * zp], "equip_dark", layer=ly))                           # Querstrebe oben
    return out


def schraegbank(pr):
    """Schraegbank: waagerechter Sitz + um die Sitzkante geneigte Lehne (winkel = Lehne ueber der Waagerechten).
    Kopfende bei -x.  pivot = [x, y] der Oberkante an der Sitz-/Lehnenkante.  Lehnenflaeche: pivot + t*(-cos a, sin a)."""
    a = math.radians(pr["winkel"])
    px, py = pr["pivot"]
    w = pr.get("w", 30)
    sl = pr.get("sitz_laenge", 32)
    bl = pr.get("lehne_laenge", 92)
    th = pr.get("dicke", 8)
    ly = pr.get("layer", "under")
    d = (-math.cos(a), math.sin(a))        # Richtung der Lehne (Kopf)
    n = (math.sin(a), math.cos(a))         # Flaechennormale (zur Figur)
    c = (px + d[0] * bl / 2 - n[0] * th / 2, py + d[1] * bl / 2 - n[1] * th / 2)
    out = [_box([c[0], c[1], 0], [bl, th, w], rot=-pr["winkel"], layer=ly),
           _box([px + sl / 2, py - th / 2, 0], [sl, th, w], layer=ly)]
    # Rahmen: Standfuesse + Stuetzstrebe der Lehne
    out.append(_box([px + sl - 3, (py - th) / 2, 0], [6, py - th, w - 8], "equip_dark", layer=ly))
    ex, ey = px + d[0] * bl * 0.8, py + d[1] * bl * 0.8 - th
    out.append(_box([ex - 2, ey / 2, 0], [6, max(ey, 1), w - 8], "equip_dark", layer=ly))
    out.append(_box([(ex + px + sl) / 2, 2, 0], [px + sl - ex + 10, 4, 8], "equip_dark", layer=ly))
    return out


def pullbar(pr):
    """Klimmzugstange: Stange (cyl, Achse z, r 1,6) zwischen zwei Pfosten; optional neutrale Griffe (zwei Handgriffe, Achse x).
    x/y = Stangenmitte, zb = halbe Stangenlaenge (Pfosten bei +-zb)."""
    x, y = pr["x"], pr["y"]
    zb = pr.get("zb", 62)
    ly = pr.get("layer", "under")
    out = [_cyl([x, y, 0], [0, 0, 1], 1.6, 2 * zb, color="equip", hub=1.0)]
    for sg in (-1, 1):
        out.append(_box([x - 4, y / 2, sg * (zb + 3)], [7, y + 4, 6], "equip_dark", layer=ly))
        out.append(_box([x + 4, 1.5, sg * (zb + 3)], [50, 3, 8], "equip_dark", layer=ly))
    out.append(_box([x - 4, y + 1, 0], [6, 4, 2 * zb + 12], "equip_dark", layer=ly))
    if pr.get("neutral_z"):
        for sg in (-1, 1):
            out.append(_cyl([x, y - 1.2, sg * pr["neutral_z"]], [1, 0, 0], 1.6, 14, color="equip"))
            out.append(_box([x - 5, y - 1.2, sg * pr["neutral_z"]], [3, 6, 3], "equip_dark"))
            out.append(_box([x + 5, y - 1.2, sg * pr["neutral_z"]], [3, 6, 3], "equip_dark"))
    return out


def dipstation(pr):
    """Barrenholme: zwei parallele Holme (Achse x, r 1,8) bei z +-zb, y = Holmmitte, Laenge L; Pfosten + Fussbalken."""
    x, y = pr["x"], pr["y"]
    zb = pr.get("zb", 24)
    L = pr.get("laenge", 62)
    ly = pr.get("layer", "under")
    out = []
    for sg in (-1, 1):
        out.append(_cyl([x, y, sg * zb], [1, 0, 0], 1.8, L, color="equip", hub=1.0))
        for ex in (-1, 1):
            out.append(_box([x + ex * (L / 2 - 4), y / 2, sg * zb], [5, y, 5], "equip_dark", layer=ly))
        out.append(_box([x, 1.5, sg * zb], [L + 24, 3, 7], "equip_dark", layer=ly))
    out.append(_box([x - L / 2 + 4, y - 18, 0], [4, 4, 2 * zb], "equip_dark", layer=ly))
    out.append(_box([x + L / 2 - 4, y - 18, 0], [4, 4, 2 * zb], "equip_dark", layer=ly))
    return out


def maschinensitz(pr):
    """Maschinensitz: waagerechter Sitz + Rueckenlehne (winkel ueber der Waagerechten, 80-90) + Grundrahmen.
    pivot = [x, y] Oberkante an Sitz-/Lehnenkante.  Optional kopfstuetze, fussplatte [x, y, breite_y]."""
    ly = pr.get("layer", "under")
    px, py = pr["pivot"]
    w = pr.get("w", 38)
    if pr.get("ohne_lehne"):    # Sitz ohne Lehne (Brustpolster-Maschinen): Sitz + Saeule + Grundplatte + optional Brustpolster
        sl = pr.get("sitz_laenge", 34)
        out = [_box([px + sl / 2, py - 4, 0], [sl, 8, w], layer=ly), _box([px + sl / 2, (py - 8) / 2, 0], [8, py - 8, 14], "equip_dark", layer=ly),
               _box([px + 20, 3, 0], [90, 6, w - 6], "equip_dark", layer=ly)]
        bp = pr.get("brustpolster")      # [x_vorderflaeche_hinten, y_mitte, hoehe, breite]
        if bp:
            out.append(_box([bp[0] + 4.5, bp[1], 0], [9, bp[2], bp[3]], "equip_light", layer=ly))
            out.append(_box([bp[0] + 14, bp[1] / 2, 0], [8, bp[1], 16], "equip_dark", layer=ly))
        return out
    out = schraegbank(dict(pr, layer=pr.get("layer", "under")))
    a = math.radians(pr["winkel"])
    out.append(_box([px + 6, 3, 0], [pr.get("sitz_laenge", 34) + 44, 6, w - 6], "equip_dark", layer=ly))   # Grundplatte
    if pr.get("kopf"):
        t = pr.get("lehne_laenge", 92) + 2
        out.append(_box([px - math.cos(a) * t + math.sin(a) * 4, py + math.sin(a) * t + math.cos(a) * 4, 0], [9, 12, 22],
                        "equip", rot=-pr["winkel"] + 90, layer=ly))
    fp = pr.get("fussplatte")
    if fp:
        out.append(_box([fp[0], fp[1], 0], [3, fp[2], w], "equip", rot=pr.get("fuss_rot", 0), layer=ly))
        out.append(_box([fp[0] + 2, fp[1] / 2, 0], [4, fp[1], 8], "equip_dark", layer=ly))
    return out


def hebelarm(pr):
    """Maschinenhebel: Linie vom festen Drehpunkt (pivot, Welt) zum Koerperpunkt `to` (grip_*, shin_low_*) + Griff/Polster.
    seiten: ['l','r'] -> je Seite ein Hebel; pivot_z = Betrag, wird je Seite gespiegelt."""
    out = []
    ly = pr.get("layer")
    for sd in pr.get("seiten", ["l", "r"]):
        sg = 1 if sd == "l" else -1
        px, py = pr["pivot"][:2]
        pz = sg * pr.get("pivot_z", 30)
        to = pr["to"][:-2] + "_" + sd if pr["to"].endswith("_l") else pr["to"]
        out.append({"type": "cyl", "at": [px, py, pz], "axis": [0, 0, 1], "r": 4.0, "length": 5, "hub": 1.6, "color": "equip_dark",
                    "layer": "under"})
        lev = {"type": "line", "from": [px, py, pz], "to": to, "w": pr.get("w", 3.6), "color": "equip_dark"}
        if ly:
            lev["layer"] = ly
        out.append(lev)
        g = pr.get("griff", "d")
        if g == "d":
            out.append({"type": "cyl", "attach": to, "at": [0, 0, 0], "axis": [0, 0, 1], "r": 1.7, "length": 11, "color": "equip"})
        elif g == "polster":
            out.append({"type": "cyl", "attach": to, "at": [pr.get("polster_dx", 4), 0, 0], "axis": [0, 0, 1], "r": pr.get("polster_r", 5), "length": 20,
                        "color": "equip_light", "hub": 1.5})
    return out


def hackmaschine(pr):
    """Hackenschmidt: geneigtes Ruecken-/Schlittenpolster (winkel ueber der Waagerechten, ~50), Schulterpolster, Fussplattform am Boden.
    pivot = [x, y] Unterkante der Rueckenflaeche; lehne_laenge; platte = [x_mitte, hoehe, laenge]."""
    ly = pr.get("layer", "under")
    w = pr.get("w", 40)
    out = schraegbank({"winkel": pr.get("winkel", 50), "pivot": pr["pivot"], "w": w, "sitz_laenge": 0.1,
                       "lehne_laenge": pr.get("lehne_laenge", 130), "dicke": 9, "layer": ly})[:1]
    a = math.radians(pr.get("winkel", 50))
    px, py = pr["pivot"]
    d = (-math.cos(a), math.sin(a))
    n = (math.sin(a), math.cos(a))
    t = pr.get("schulter_t", 98)
    for sg in (1, -1):    # Schulterpolster
        out.append(_box([px + d[0] * t + n[0] * 5, py + d[1] * t + n[1] * 5, sg * (w / 2 + 3)], [10, 16, 7], "equip_light", rot=-pr.get("winkel", 50) + 90, layer="auto"))
    # Schienen unter dem Schlitten (parallel zur Lehne) + Fuss der Maschine
    L = pr.get("lehne_laenge", 130)
    out.append(_box([px + d[0] * L / 2 - n[0] * 12, py + d[1] * L / 2 - n[1] * 12, 0], [L, 4, w - 14], "equip_dark", rot=-pr.get("winkel", 50), layer=ly))
    pl = pr.get("platte", {})
    hx, hy = pl.get("p", [0, 6])          # Punkt auf der Plattenoberflaeche (z. B. Ferse)
    tl = math.radians(pl.get("tilt", 0))
    Lp = pl.get("laenge", 78)
    th = 8
    cxp = hx + math.cos(tl) * (Lp / 2 - 12) + math.sin(tl) * th / 2
    cyp = hy + math.sin(tl) * (Lp / 2 - 12) - math.cos(tl) * th / 2
    out.append(_box([cxp, cyp, 0], [Lp, th, w + 10], "equip", rot=pl.get("tilt", 0), layer=ly))
    out.append(_box([(px + cxp) / 2, 3, 0], [abs(cxp - px) + 30, 6, w - 10], "equip_dark", layer=ly))
    out.append(_box([cxp - 6, max(cyp - th / 2, 1) / 2, 0], [8, max(cyp - th / 2, 1), w - 14], "equip_dark", layer=ly))
    return out


def assist_maschine(pr):
    """Assist-Klimmzug: Knie-Polster (folgt den Knien, `attach`) auf Teleskopsaeule, Stack-Kulisse, Griffstange (neutral_z/z-Breite)."""
    ly = pr.get("layer", "under")
    kx = pr.get("saeule_x", 4)
    out = [_box([pr.get("stack_x", -42), 100, 0], [26, 200, 44], "equip_dark", layer="under"),
           _box([pr.get("stack_x", -42) + 18, 3, 0], [60, 6, 44], "equip_dark", layer="under")]
    kn = pr.get("knie", "knee_l")
    for sd in ("l", "r"):
        sg = 1 if sd == "l" else -1
        kk = kn[:-2] + "_" + sd
        out.append({"type": "cyl", "attach": kk, "at": [0, -9, 0], "axis": [0, 0, 1], "r": 6.5, "length": 18, "color": "equip_light", "layer": "front"})
        out.append({"type": "line", "from": [kx, 0, sg * 12], "to": kk, "w": 3.5, "color": "equip_dark", "layer": "under"})
    out.append({"type": "box", "at": [kx, 3, 0], "size": [40, 6, 40], "color": "equip_dark", "layer": "under"})
    gy = pr.get("griff_y", 205)
    br = pr.get("breite", 60)
    out.append({"type": "cyl", "at": [pr.get("griff_x", 8), gy, 0], "axis": [0, 0, 1], "r": 1.6, "length": br + 16, "color": "equip", "layer": "under"})
    for sg in (1, -1):
        out.append(_box([pr.get("griff_x", 8), gy / 2 + 10, sg * (br / 2 + 10)], [5, gy - 20, 5], "equip_dark", layer="under"))
    return out


def scottbank(pr):
    """Scott-Bank: Sitz + abfallendes Armpolster (winkel unter der Waagerechten) + Saeule.
    pad_top = [x, y] obere Kante des Polsters (an der Brust); laenge; sitz = [x, y]."""
    ly = pr.get("layer", "under")
    w = pr.get("w", 30)
    ang = pr.get("winkel", 45)
    a = math.radians(ang)
    tx, ty = pr["pad_top"]
    L = pr.get("laenge", 38)
    dr = (math.cos(a), -math.sin(a))
    nm = (math.sin(a), math.cos(a))
    th = 8
    out = [_box([tx + dr[0] * L / 2 - nm[0] * th / 2, ty + dr[1] * L / 2 - nm[1] * th / 2, 0], [L, th, w], "equip_light", rot=-ang, layer=ly)]
    sx, sy = pr["sitz"]
    out.append(_box([sx, sy - 4, 0], [30, 8, 32], layer=ly))
    out.append(_box([sx, (sy - 8) / 2, 0], [8, sy - 8, 14], "equip_dark", layer=ly))
    ex = tx + dr[0] * L
    ey = ty + dr[1] * L - th
    out.append(_box([ex - 5, ey / 2, 0], [8, max(ey, 1), 14], "equip_dark", layer=ly))
    out.append(_box([(sx + ex) / 2, 3, 0], [abs(sx - ex) + 30, 6, 30], "equip_dark", layer=ly))
    return out


def hyperextensionbank(pr):
    """45-Grad-Hyperextension: Polster (geneigt, winkel ueber der Waagerechten) unter Hueft-/Oberschenkelbereich + Fersenplatte.
    pad = [x, y] Mitte der Polsteroberflaeche (Koerper liegt darueber, Front zeigt nach vorn-unten); laenge."""
    ly = pr.get("layer", "under")
    w = pr.get("w", 34)
    ang = pr.get("winkel", 45)
    a = math.radians(ang)
    cx, cy = pr["pad"]
    L = pr.get("laenge", 42)
    th = 9
    nrm = (math.sin(a), -math.cos(a))      # Koerperseite (Bauch) liegt auf der Unterseite? Polster unter dem Koerper -> Normale zur Figur
    out = [_box([cx - nrm[0] * th / 2, cy - nrm[1] * th / 2, 0], [L, th, w], "equip_light", rot=ang, layer=ly)]
    fx, fy = pr.get("platte", [cx - 62, 22])
    out.append(_box([fx, fy, 0], [4, 34, w + 8], "equip", rot=ang, layer=ly))
    out.append(_box([(fx + cx) / 2 - 8, (fy + cy) / 2 - 24, 0], [abs(cx - fx) + 20, 5, 8], "equip_dark", rot=ang, layer=ly))
    out.append(_box([(fx + cx) / 2, 3, 0], [abs(cx - fx) + 70, 6, w + 4], "equip_dark", layer=ly))
    out.append(_box([cx + 4, (cy - 28) / 2, 0], [8, cy - 28, 14], "equip_dark", layer=ly))
    return out


def trapbar(pr):
    """Trap-Bar (Hex-Bar): Sechskant-Rahmen um die Fuesse, Griffe seitlich (z +-26) auf Griffhoehe `griff_y`, Scheiben r 22,5.
    Mitte x = `x` (Rahmenmitte), Laenge `laenge` (Innenmass).  Mit `attach` (z. B. "grip_l") folgt der ganze Rahmen dem Griff
    (Stange wird gehalten, Geometrie relativ zum Griffpunkt; x/griff_y/griff_z bleiben das Mass)."""
    ly = pr.get("layer", "auto")
    x = pr.get("x", 0)
    gy = pr.get("griff_y", 22.5)
    zg = pr.get("griff_z", 26)
    L = pr.get("laenge", 56)
    att = pr.get("attach")
    out = []

    def seg(a, b, w=3.0):
        if not att:
            out.append({"type": "line", "from": list(a), "to": list(b), "w": w, "color": "equip", "layer": ly})
            return
        mid = [(a[i] + b[i]) / 2 for i in range(3)]
        v = [b[i] - a[i] for i in range(3)]
        ln = math.sqrt(sum(c * c for c in v)) or 1.0
        out.append({"type": "cyl", "attach": att, "at": [round(mid[0] - x, 2), round(mid[1] - gy, 2), round(mid[2] - zg, 2)],
                    "axis": [c / ln for c in v], "r": w / 2, "length": round(ln, 2), "color": "equip", "layer": ly})
    for sg in (1, -1):
        seg([x - L / 2, gy, sg * zg], [x + L / 2, gy, sg * zg])
        seg([x + L / 2, gy, sg * zg], [x + L / 2 + 9, gy, sg * (zg + 18)])
        seg([x - L / 2, gy, sg * zg], [x - L / 2 - 9, gy, sg * (zg + 18)])
    for sx in (1, -1):
        for i in range(pr.get("scheiben", 2)):
            cx = x + sx * (L / 2 + 9 + 3 + i * 4.4)
            c = _cyl([x + sx * (L / 2 + 9 + 3 + i * 4.4), gy, 0], [1, 0, 0], 22.5, 4.0, layer=ly, hub=3.0)
            if att:
                c["attach"] = att
                c["at"] = [round(cx - x, 2), 0, -zg]
            out.append(c)
    seg([x + L / 2 + 9, gy, zg + 18], [x + L / 2 + 9, gy, -zg - 18])
    seg([x - L / 2 - 9, gy, zg + 18], [x - L / 2 - 9, gy, -zg - 18])
    return out


def expand(pr):
    t = pr["type"]
    f = {"langhantel": langhantel, "rack": rack, "schraegbank": schraegbank, "pullbar": pullbar,
                                      "dipstation": dipstation, "maschinensitz": maschinensitz, "hebelarm": hebelarm,
                                      "hackmaschine": hackmaschine, "assist_maschine": assist_maschine, "scottbank": scottbank,
                                      "hyperextensionbank": hyperextensionbank, "trapbar": trapbar}.get(t)
    if f is None:
        raise ValueError(f"Unbekannter Requisiten-Typ {t}")
    return f(pr)
