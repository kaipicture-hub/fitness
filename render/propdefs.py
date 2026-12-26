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
    out.append(_box([ex - 4, ey / 2, 0], [6, max(ey, 1), w - 8], "equip_dark", layer=ly))   # S7: Strebe 2 cm weiter hinter die Lehne (steckte bei steiler Lehne im Ruecken)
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
        # S7 (Opus-Gate 2, 09.12.): Kopfstuetze lag mit +4 cm Normalversatz (Vorderflaeche 8,5 cm vor der Lehne) IM Kopf; jetzt buendig
        # hinter der Lehnenflaeche (Vorderflaeche 0), so wie die Fixpunkte head_back sie belegen.
        out.append(_box([px - math.cos(a) * t - math.sin(a) * 4.5, py + math.sin(a) * t - math.cos(a) * 4.5, 0], [9, 12, 22],
                        "equip", rot=-pr["winkel"] + 90, layer=ly))
    gr = pr.get("griffe")      # Seitengriffe am Sitz: {"x", "y", "z" (Betrag, je Seite gespiegelt), "laenge" (Griffachse = x)}
    if gr:
        gl = gr.get("laenge", 12)
        for sg in (-1, 1):
            out.append(_cyl([gr["x"], gr["y"], sg * gr["z"]], [1, 0, 0], 1.8, gl, color="equip", hub=1.0))
            out.append(_box([gr["x"] - gl / 2 + 1.5, (gr["y"] - 2) / 2 + 2, sg * gr["z"]], [3, gr["y"] - 2, 3], "equip_dark", layer=ly))   # Stuetze zum Rahmen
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
        out.append(_box([pr.get("griff_x", 8), gy / 2 + 10, sg * (br / 2 + 16)], [5, gy - 20, 5], "equip_dark", layer="under"))   # S7: Pfosten 6 cm weiter aussen (Ellbogen der Schwung-Spur lag im Pfosten)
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
    nrm = (math.sin(a), -math.cos(a))      # Normale vom Koerper weg (Polster liegt vorn-unten unter Huefte/Oberschenkel)
    # Opus-Gate 2 (09.12.): Polster lag mit -nrm IN der Figur (Seitenansicht unsichtbar, Figur schwebte); jetzt +nrm.
    out = [_box([cx + nrm[0] * th / 2, cy + nrm[1] * th / 2, 0], [L, th, w], "equip_light", rot=ang, layer=ly)]
    fx, fy = pr.get("platte", [cx - 62, 22])
    out.append(_box([fx, fy, 0], [4, 34, w + 8], "equip", rot=ang, layer=ly))
    out.append(_box([(fx + cx) / 2 - 8, (fy + cy) / 2 - 24, 0], [abs(cx - fx) + 20, 5, 8], "equip_dark", rot=ang, layer=ly))
    out.append(_box([(fx + cx) / 2, 3, 0], [abs(cx - fx) + 70, 6, w + 4], "equip_dark", layer=ly))
    out.append(_box([cx + 4, (cy - 9) / 2, 0], [8, cy - 9, 14], "equip_dark", layer=ly))   # Pfosten bis an die Polsterunterseite (vorher cy-28: Luecke ~19 cm)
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
    # Huelsen (real: Stangenenden) links/rechts des Laeufers entlang z, ab den Griffmitten nach aussen; Scheiben-Achse z.
    # In der Seitenansicht ist die nahe Scheibe durchscheinend (verdeckt sonst Knie/Schienbein).
    for sg in (1, -1):
        z0, z1 = sg * zg, sg * (zg + 30 + pr.get("scheiben", 2) * 4.4 + 4)
        if att:
            out.append({"type": "cyl", "attach": att, "at": [0, 0, round((z0 + z1) / 2 - zg, 2)], "axis": [0, 0, 1],
                        "r": 1.8, "length": round(abs(z1 - z0), 2), "color": "equip", "layer": ly})
        else:
            out.append({"type": "line", "from": [x, gy, z0], "to": [x, gy, z1], "w": 3.6, "color": "equip", "layer": ly})
        for i in range(pr.get("scheiben", 2)):
            cz = sg * (zg + 30 + i * 4.4)
            c = _cyl([x, gy, cz], [0, 0, 1], 22.5, 4.0, layer=ly, hub=3.0)
            if sg > 0:
                c["opacity_by_view"] = {"seite": 0.3}
            if att:
                c["attach"] = att
                c["at"] = [0, 0, round(cz - zg, 2)]
            out.append(c)
    return out


def wand_tuerrahmen(pr):
    """Wand (variante 'wand': Flaeche bei x = `x`, Dicke 12, Breite 2*zb, Hoehe h) oder Tuerrahmen (variante 'tuer': zwei Pfosten
    bei z +-zb (Breite 8, in x-Richtung 10, Hoehe h) + Sturz).  Kontaktflaeche = Vorderkante bei x (zeigt zur Figur, Figur steht bei kleinerem x)."""
    x = pr["x"]
    zb = pr.get("zb", 45)
    h = pr.get("height", 210)
    ly = pr.get("layer", "under")
    if pr.get("variante", "wand") == "wand":
        return [_box([x + 6, h / 2, 0], [12, h, 2 * zb + 40], "equip_light", layer=ly)]
    out = []
    pov = pr.get("pfosten_opacity_by_view")   # Opus-Normfreigabe 26.12.2026 (tuerrahmen-rudern): Pfosten vor der Figur durchscheinend
    for sg in (-1, 1):
        out.append(_box([x + 5, h / 2, sg * (zb + 4)], [10, h, 8], "equip_light", layer=ly,
                        **({"opacity_by_view": dict(pov)} if pov else {})))
    out.append(_box([x + 5, h + 2, 0], [10, 4, 2 * zb + 16], "equip_light", layer=ly))
    return out


# ----------------------------------------------------------------------------------------------------------
# P5 (Zubehoer) und P6 (Cardio-Geraete)
# ----------------------------------------------------------------------------------------------------------
BAND_FARBE = "#D97706"


def ab_roller(pr):
    """Bauchroller: Rad (r 6, Achse z) an der Griffmitte `grip_l+grip_r`, Achse + Griffe an den Haenden.
    Das Rad rollt auf dem Boden: grip-Hoehe = Radradius (posecheck prueft `Rad auf dem Boden`)."""
    r = pr.get("r", 6.0)
    out = [{"type": "line", "from": "grip_l", "to": "grip_r", "w": 1.8, "extend": 4, "color": "equip_dark", "layer": "auto"},
           _cyl([0, 0, 0], [0, 0, 1], r, pr.get("breite", 7.0), attach="grip_l+grip_r", hub=2.2, color="equip", layer="auto")]
    for sd in ("l", "r"):
        out.append(_cyl([0, 0, 0], [0, 0, 1], 1.7, 10.0, attach="grip_" + sd, color="equip_light", layer="auto"))
    return out


def kabel_griffe(pr):
    """Kabelzug mit Seil (`seil`) oder V-Griff (`v`): Umlenkrolle `pulley` [x, y, z] am Turm, Kabel zur Griffmitte, zwei Seilenden an
    grip_l / grip_r.  `to` = 'grip_l+grip_r' (A1: muss an grip_* enden)."""
    px = pr["pulley"]
    h = pr.get("turm_hoehe", px[1] + 12)
    to = pr.get("to", "grip_l+grip_r")
    out = [{"type": "line", "from": px, "to": to, "w": 0.9, "color": "equip_dark", "layer": pr.get("cable_layer", "under")},
           _cyl(px, [0, 0, 1], 4.6, 2.6, hub=1.6, layer="under"),
           _box([px[0] + 7, h / 2, px[2]], [12, h, 18], "equip_dark", layer="under"),
           _box([px[0] + 16, 2, px[2]], [44, 4, 40], "equip_dark", layer="under")]
    if pr.get("griff", "seil") == "seil":
        for sd in ("grip_l", "grip_r"):
            out.append({"type": "line", "from": to, "to": sd, "w": 1.7, "color": "equip_light", "layer": "auto"})
            out.append({"type": "sphere", "attach": sd, "at": [0, 0, 0], "r": 2.0, "color": "equip"})
    else:
        out.append({"type": "box", "attach": to, "at": [1.5, 0, 0], "size": [5, 3, 14], "color": "equip", "layer": "auto"})
    return out


def trx(pr):
    """Schlingentrainer: Deckenanker `anker` [x, y] (z = 0), zwei Gurte vom Anker zu grip_l / grip_r, Griffe an den Haenden."""
    ax, ay = pr["anker"]
    out = [_box([ax, ay + 2, 0], [10, 5, 16], "equip_dark", layer="under"),
           _box([ax, ay + 7, 0], [4, 6, 6], "equip_dark", layer="under")]
    for sd, sg in (("grip_l", 1), ("grip_r", -1)):
        out.append({"type": "line", "from": [ax, ay - 1, sg * 4], "to": sd, "w": 2.4, "color": pr.get("gurt_farbe", "equip_light"),
                    "layer": "auto"})
        out.append(_cyl([0, 0, 0], [0, 0, 1], 1.6, 12, attach=sd, color="equip", layer="auto"))
    return out


def tisch(pr):
    """Stabiler Tisch zum Rudern von unten: abgerundete Kante (kopfseitig, bei x) als greifbarer Zylinder r 2 (S7/S8), Platte nach +x,
    4 Beine.  x = Kante, hoehe = Oberseite, laenge (x), breite (z).  Alles hinter der Figur (layer under)."""
    x, h = pr["x"], pr["hoehe"]
    l, b, t = pr.get("laenge", 120), pr.get("breite", 92), pr.get("dicke", 4)
    out = [_cyl([x + t / 2, h - t / 2, 0], [0, 0, 1], t / 2, b, color="equip", hub=0.8, layer="under"),
           _box([x + t + (l - t) / 2, h - t / 2, 0], [l - t, t, b], "equip_light", layer="under")]
    if pr.get("platte_opacity_by_view"):   # Opus-Gate 6: Platte in der Kopfend-/Rueckansicht durchscheinend (wirkt sonst wie eine Wand)
        out[1]["opacity_by_view"] = dict(pr["platte_opacity_by_view"])
    for lx in (x + pr.get("bein_einzug", 8), x + l - 5):
        for sg in (-1, 1):
            out.append(_box([lx, (h - t) / 2, sg * (b / 2 - 4)], [5, h - t, 5], "equip_dark", layer="under"))
    return out


def band(pr):
    """Widerstandsband / Miniband als gespannte Linien zwischen Koerperpunkten oder Koordinaten.
    segmente: [[a, b], ...]; w = Bandbreite im Bild (Standard 2.2, Miniband 3.4).  Haende nur an grip_*, sonst Fuss/Knoechel/
    Unterschenkel (posecheck A1: Band haengt nicht an Ellbogen & Co.)."""
    w = pr.get("w", 2.2)
    out = [{"type": "line", "from": a, "to": b, "w": w, "color": pr.get("color", BAND_FARBE), "layer": pr.get("layer", "auto")}
           for a, b in pr["segmente"]]
    for pt in pr.get("ringe", []):       # Schlaufe um einen Koerperteil (kleiner Ring, Achse z)
        out.append(_cyl([0, 0, 0], [0, 0, 1], pr.get("ring_r", 3.4), w + 0.6, attach=pt, color=pr.get("color", BAND_FARBE), layer="auto"))
    return out


def laufband(pr):
    """Laufband: Deck (Oberflaeche y = `hoehe`, Mitte x, Laenge `laenge`, Breite `w`), Seitenflaechen, Motorverkleidung, Stuetzen vorn,
    Handlaeufe (Achse x, y 95) und Konsole.  Kontaktflaeche = Deckoberflaeche (A1/A7: Fuesse tragen)."""
    x = pr.get("x", 0)
    L, W, h = pr.get("laenge", 150), pr.get("w", 52), pr.get("hoehe", 18)
    ly = pr.get("layer", "under")
    xf = x + L / 2 - 6
    out = [_box([x, h - 4.5, 0], [L, 9, W], "equip_dark", layer="auto"),                       # Deck / Band
           _box([x, (h - 9) / 2, 0], [L - 14, max(h - 9, 1), W - 12], "equip_dark", layer=ly),    # Rahmen
           _box([x + L / 2 - 14, h / 2 + 1, 0], [34, h + 2, W + 6], "equip", layer=ly)]          # Motorverkleidung
    for sg in (-1, 1):
        out.append(_box([x - 4, h - 3.0, sg * (W / 2 + 3.5)], [L - 26, 6, 7], "equip_light", layer=ly))   # Seitenflaechen
        out.append(_box([xf, (h + 100) / 2, sg * (W / 2 + 6)], [5, 100 - h, 5], "equip_dark", layer=ly))  # Stuetze
        out.append(_cyl([xf - 30, 98, sg * (W / 2 + 6)], [1, 0, 0], 1.8, 64, color="equip", layer=ly))     # Handlauf
    out.append(_box([xf - 3, 118, 0], [8, 20, W + 14], "equip", rot=-18, layer=ly))                  # Konsole
    out.append(_cyl([xf, 98, 0], [0, 0, 1], 1.6, W + 12, color="equip", layer=ly))                   # Querholm
    return out


def ergometer(pr):
    """Heimergometer (aufrecht): Sattel (Oberkante `sattel` [x, y]), Kurbel `kurbel` [x, y] (Radius `kurbel_r`, Standard 17), Lenker
    `lenker` [x, y] (Oberkante, Griffe bei z +-17).  Pedale haengen an ball_l / ball_r (`attach`), Kurbelarme laufen vom Tretlager zum
    Ballen.  posecheck prueft: Ballen liegt auf dem Kurbelkreis."""
    sx, sy = pr["sattel"]
    kx, ky = pr["kurbel"]
    lx, ly_ = pr["lenker"]
    kr = pr.get("kurbel_r", 17)
    ly = pr.get("layer", "under")
    out = [_box([(sx + lx) / 2, 2, 0], [abs(lx - sx) + 20, 4, 8], "equip_dark", layer=ly),
           _box([sx, 2, 0], [8, 4, 50], "equip_dark", layer=ly), _box([lx, 2, 0], [8, 4, 50], "equip_dark", layer=ly),
           _box([sx - 2, (sy - 6 + 4) / 2, 0], [5, sy - 10, 6], "equip_dark", layer=ly),                      # Sattelstuetze
           {"type": "box", "at": [sx, sy - 2.6, 0], "size": [pr.get("sattel_l", 26), 5.2, 17], "color": "equip", "layer": "auto"},   # Sattel
           {"type": "line", "from": [sx - 2, 14, 0], "to": [kx, ky, 0], "w": 5, "color": "equip_dark", "layer": ly},
           {"type": "line", "from": [kx, ky, 0], "to": [lx, max(ly_ - 38, 30), 0], "w": 5, "color": "equip_dark", "layer": ly},
           _box([lx, (ly_ - 2 + 4) / 2, 0], [5, ly_ - 6, 6], "equip_dark", layer=ly),                         # Lenkersaeule
           _cyl([lx, ly_ - 1.6, 0], [0, 0, 1], 1.6, 46, color="equip", layer="auto"),                         # Lenkerstange
           _cyl([kx, ky, 0], [0, 0, 1], 3.6, 22, hub=1.4, color="equip_dark", layer=ly)]                      # Tretlager
    for sd, sg in (("ball_l", 1), ("ball_r", -1)):
        out.append({"type": "line", "from": [kx, ky, sg * 9], "to": sd, "w": 3.2, "color": "equip_dark", "layer": "auto"})
        out.append(_box([0, -2.4, 0], [11, 2.6, 9], "equip", attach=sd, layer="auto"))                       # Pedal unter dem Ballen
    return out


def crosstrainer(pr):
    """Crosstrainer: Pedalplatten haengen an den Ballen (`attach` ball_l/ball_r, Oberkante = Sohle), Pedalarme zum hinteren Drehpunkt
    `hinten` [x, y], bewegliche Griffarme von `schulter_pivot` [x, y] zu grip_l / grip_r, Saeule vorn, Grundrahmen + Schwungradgehaeuse."""
    hx, hy = pr.get("hinten", [-52, 22])
    px, py = pr.get("pivot", [38, 125])
    ly = pr.get("layer", "under")
    out = [_box([(hx + px) / 2 - 4, 4, 0], [abs(px - hx) + 60, 8, 56], "equip_dark", layer=ly),             # Grundrahmen
           _box([hx - 14, 24, 0], [38, 40, 40], "equip", layer=ly),                                         # Schwungradgehaeuse hinten
           _box([px + 12, (py + 8) / 2, 0], [9, py - 8, 16], "equip_dark", layer=ly),                         # Saeule vorn
           _box([px + 10, py + 10, 0], [10, 20, 34], "equip", rot=-15, layer=ly)]                            # Konsole
    for sd, sg in (("ball_l", 1), ("ball_r", -1)):
        out.append(_box([-6, -1.6, 0], [32, 3.2, 11], "equip", attach=sd, layer="auto"))                      # Pedalplatte, Oberkante = Ballen
        out.append({"type": "line", "from": [hx, hy, sg * 18], "to": sd, "w": 3.4, "color": "equip_dark", "layer": "auto"})
        g = "grip_l" if sg > 0 else "grip_r"
        out.append({"type": "line", "from": [px, py, sg * 17], "to": g, "w": 3.2, "color": "equip_dark", "layer": "auto"})
        out.append(_cyl([0, 0, 0], [0, 0, 1], 1.7, 11, attach=g, color="equip", layer="auto"))
    return out


def rudergeraet(pr):
    """Rudergeraet: Schiene (Oberkante `schiene_y`, von x_hinten bis x_vorn), Sitz haengt an `seat` (Schlitten), Fussplatten bei
    `fuss` [x, y, tilt] (Plattenmitte, Neigung gegen die Senkrechte), Schwungrad vorn, Kette/Griff-Linie vom Schwungrad zu `to`
    (Griffmitte grip_l+grip_r) mit Griffstange zwischen den Haenden."""
    y0 = pr.get("schiene_y", 14)
    xb, xv = pr.get("x_hinten", -110), pr.get("x_vorn", 105)
    fx, fy = pr["fuss"][:2]
    tilt = pr["fuss"][2] if len(pr["fuss"]) > 2 else 40
    ly = pr.get("layer", "under")
    fw = pr.get("rad", [xv + 8, 38])
    out = [_box([(xb + xv) / 2, y0 - 3, 0], [xv - xb, 6, 8], "equip_dark", layer=ly),                    # Schiene
           _box([xb + 6, 2.5, 0], [10, 5, 54], "equip_dark", layer=ly),
           _box([xv - 12, 2.5, 0], [12, 5, 54], "equip_dark", layer=ly),
           _box([xb + 6, (y0 - 6) / 2, 0], [6, y0 - 6, 14], "equip_dark", layer=ly),
           _box([xv - 12, (y0 - 6) / 2, 0], [6, y0 - 6, 14], "equip_dark", layer=ly),
           _cyl([fw[0], fw[1], 0], [0, 0, 1], 20, 16, hub=2.4, color="equip", layer=ly),                 # Schwungrad
           _box([fx + 2, (fy - 4) / 2 + 3, 0], [8, fy, 10], "equip_dark", layer=ly)]                    # Fussplatten-Staender
    for sg in (-1, 1):
        out.append({"type": "box", "at": [fx, fy, sg * 11], "size": [3.4, 34, 15], "color": "equip", "rot_z": -tilt, "layer": "auto"})
    out.append({"type": "line", "from": [fw[0] - 8, fw[1] + 6, 0], "to": pr.get("to", "grip_l+grip_r"), "w": 1.0,
                "color": "equip_dark", "layer": "under"})
    out.append({"type": "line", "from": "grip_l", "to": "grip_r", "w": 2.2, "extend": 5, "color": "equip", "layer": "auto"})
    out.append(_box([0, -2.2, 0], [26, 4.4, 20], "equip", attach="seat", layer="auto"))                    # Sitz auf dem Schlitten
    out.append(_box([0, -9.5, 0], [22, 10, 12], "equip_dark", attach="seat", layer=ly))                    # Schlitten + Raeder
    return out


def expand(pr):
    t = pr["type"]
    f = {"langhantel": langhantel, "rack": rack, "schraegbank": schraegbank, "pullbar": pullbar,
                                      "dipstation": dipstation, "maschinensitz": maschinensitz, "hebelarm": hebelarm,
                                      "hackmaschine": hackmaschine, "assist_maschine": assist_maschine, "scottbank": scottbank,
                                      "hyperextensionbank": hyperextensionbank, "trapbar": trapbar, "wand_tuerrahmen": wand_tuerrahmen,
                                      "tisch": tisch, "ab_roller": ab_roller, "kabel_griffe": kabel_griffe, "trx": trx, "band": band, "laufband": laufband,
                                      "ergometer": ergometer, "crosstrainer": crosstrainer, "rudergeraet": rudergeraet}.get(t)
    if f is None:
        raise ValueError(f"Unbekannter Requisiten-Typ {t}")
    return f(pr)
