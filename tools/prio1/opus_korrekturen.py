#!/usr/bin/env python3
"""Opus-Normfreigabe Prio 1 (2026-12-07): Korrekturen am Normenvorschlag + Uebernahme in normen.json.

    python3 tools/prio1/opus_korrekturen.py            # nur pruefen (Vorschlag aus dem Archiv, schreibt nichts)
    python3 tools/prio1/opus_korrekturen.py --schreiben

Quelle: out/review/anim_v6/normen_prio1_vorschlag_agent3.json (unveraenderter Agent-3-Entwurf, Archiv).
Schreibt: data/poses/normen_prio1_vorschlag.json (korrigiert, Status 'uebernommen') und data/poses/normen.json.
Jede Korrektur ist hier mit Grund vermerkt; Liste in out/review/normen_aenderungen.md (Abschnitt Prio-1) und
out/review/normen_prio1_review.md. bauen.py --schreiben darf danach NICHT mehr laufen (ueberschreibt die Korrekturen).
"""
import copy, json, os, shutil, sys
HERE = os.path.dirname(os.path.abspath(__file__)); PROJ = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(PROJ, "render"))
import posecheck as PC  # noqa: E402

DATUM = "2026-12-07"
ST_FREI = f"freigegeben Opus {DATUM}"
ST_VORL = f"vorläufig – Eichung an erster Pose (Opus {DATUM})"
ARCHIV = os.path.join(PROJ, "out/review/anim_v6/normen_prio1_vorschlag_agent3.json")
VORSCHLAG = os.path.join(PROJ, "data/poses/normen_prio1_vorschlag.json")
NORMEN = os.path.join(PROJ, "data/poses/normen.json")
LOG = []          # (familie, aenderung, grund)


def nid(m):
    return PC.norm_id(m)


def N(kf, messung, text, kommentar, **kw):
    d = {"kf": kf, "messung": messung, "text": text}
    d.update({k: v for k, v in kw.items() if v is not None})
    d["kommentar"] = "Opus: " + kommentar
    return d


def find(lst, i):
    hits = [k for k, m in enumerate(lst) if nid(m) == i]
    assert len(hits) == 1, f"Norm {i} nicht eindeutig gefunden ({len(hits)})"
    return hits[0]


def setr(fam, lst, i, mn="x", mx="x", grund="", text=None, kf=None):
    m = lst[find(lst, i)]
    alt = f"{m.get('min', '-')}..{m.get('max', '-')}"
    for k, v in (("min", mn), ("max", mx)):
        if v == "x":
            continue
        if v is None:
            m.pop(k, None)
        else:
            m[k] = v
    if text:
        m["text"] = text
    if kf:
        m["kf"] = kf
    m["kommentar"] = m.get("kommentar", "") + f" | Opus {DATUM}: {alt} -> {m.get('min', '-')}..{m.get('max', '-')} ({grund})"
    LOG.append((fam, f"`{i}` {alt} → {m.get('min', '-')}..{m.get('max', '-')}" + (f", kf {kf}" if kf else ""), grund))


def rm(fam, lst, i, grund):
    m = lst.pop(find(lst, i))
    LOG.append((fam, f"`{i}` ({m.get('min', '-')}..{m.get('max', '-')}) entfernt", grund))


def rep(fam, lst, i, new, grund):
    k = find(lst, i)
    old = lst[k]
    lst[k] = new
    LOG.append((fam, f"`{i}` ({old.get('min', '-')}..{old.get('max', '-')}) ersetzt durch `{nid(new)}` "
                     f"{new.get('min', '-')}..{new.get('max', '-')}", grund))


def add(fam, lst, new, grund):
    lst.append(new)
    LOG.append((fam, f"neu `{nid(new)}` {new.get('min', '-')}..{new.get('max', '-')}", grund))


def meta(fam, F, key, val, grund):
    F["_meta"][key] = val
    LOG.append((fam, f"_meta.{key} korrigiert", grund))


def winkel_knick(kf, a, b, c, mx, grund_text):
    return N(kf, "bild_winkel", f"Seite: Knick in der Körperlinie sichtbar ({a}–{b}–{c} ≤ {mx}°)",
             grund_text, ansicht=1, a=a, b=b, c=c, max=mx)


# ------------------------------------------------------------------------------------------------------------------
def korrigieren(V):
    F = V["familien"]
    B = lambda n: F[n]["pruefungen"]                          # noqa: E731
    E = lambda n, f: F[n]["fehler"][f]["pruefungen"]          # noqa: E731
    A = lambda n, a: F[n]["anpassungen"][a]                   # noqa: E731
    KNICK = ("bild_dy-Norm root|knee setzt eine waagerechte Körperlinie voraus; bei geneigtem Körper liegt die Hüfte "
             "basisch 9–25 cm über dem Knie (FK-Probe), der Fehler wäre so nie sichtbar. Ersatz: Winkel im Bild "
             "(Durchhängen 8 cm = ca. 160–166°, FK-Probe)")

    # ---------------- P1 ----------------
    a = A("bankdruecken-lh", "schraeg-30")
    a["ersetzt"].append("segment_horizontal@umkehr:uarm_l")
    add("bankdruecken-lh", a["pruefungen"], N("umkehr", "segment_horizontal", "Oberarm unter der Waagerechten (Schrägbank, Grad)",
        "Lehne 30°: der Oberarm fällt mit der Lehne ab (FK: -20..-35).", segment="uarm_l", min=-35, max=-5),
        "Basisnorm -18..-5 gilt nur flach; auf 30° fällt der Oberarm um 10–20° zusätzlich ab (ersetzt + Ersatznorm)")
    setr("schraegbankdruecken", B("schraegbankdruecken"), "segment_horizontal@umkehr:uarm_l", -35, -5,
         "geerbte Flachbank-Norm passt nicht zur 30°-Lehne: Oberarm fällt zusätzlich 10–20° ab",
         text="Oberarm unter der Waagerechten (Schrägbank, Grad)")
    sd = "schulterdruecken-kh"
    setr(sd, B(sd), "gelenk@alle:shoulder_plane_l", 40, 75,
         "Unterarm senkrecht verlangt shoulder_rot ≈ −Ebene (FK); Ebene 85 hiesse Außenrotation −86..−88 = Modellanschlag. "
         "40–75 = Schulterblattebene bis knapp vor der Frontalebene (schonend)", text="Ellbogen in der Schulterblattebene bis knapp vor der Frontalebene")
    setr(sd, B(sd), "gelenk@umkehr:elbow_l", 80, 115, "zusammen mit dy-Norm geometrisch konsistent (FK)")
    setr(sd, B(sd), "dy@umkehr:grip_l|shoulder_l", 12, 30,
         "Widerspruch: Ellbogen 75–105° + Unterarm senkrecht ergibt Griff 25–40 cm über dem Schultergelenk (FK), "
         "0–12 wäre unerreichbar. 12–30 = Hantel auf Ohr- bis Scheitelhöhe", text="Unten: Hantel etwa auf Ohrhöhe (cm über dem Schultergelenk)")
    a = A(sd, "neutral-ebene")
    setr(sd, a["pruefungen"], "gelenk@alle:shoulder_plane_l", 20, 38, "Basis jetzt 40–75; Anpassung bleibt disjunkt")
    rm(sd, a["pruefungen"], "gelenk@alle:shoulder_rot_l",
       "Neutralgriff ist Unterarm-Pronation/-Supination, keine Schulterrotation; bei Ebene 20–38 und senkrechtem "
       "Unterarm ist shoulder_rot ≈ −20..−40 nötig – die Norm −25..10 widersprach dem")

    # ---------------- P2 ----------------
    for fam in ("klimmzug", "chin-up", "klimmzug-assist"):
        mx = F[fam].get("muster_ausnahmen", {})
        if "kopf" in mx:
            mx["kopf"] = mx["kopf"].replace("-22..8", "-20..8")
            LOG.append((fam, "muster_ausnahmen.kopf: Text −22 → −20", "Ersatznorm ist −20..8 (A3-Grenze); Text stimmte nicht"))
    setr("dips", E("dips", "schultern-hoch"), "bild_dy@umkehr:ear|shoulder_top_l#2", mx=16.5,
         grund="shoulder_top wandert mit der Armstellung (FK): bei Oberarm hinter dem Körper neutral ≈ 18,8, Hebung 3 cm ≈ 15,8")
    setr("haengen", B("haengen"), "bild_dy@umkehr:ear|shoulder_top_l#2", 27, None,
         "Arme über Kopf: Ohr–Schulterhöhe neutral 28,5–29,4 (FK, nicht 17,5)")
    setr("haengen", E("haengen", "schultern-hoch"), "bild_dy@umkehr:ear|shoulder_top_l#2", mx=26.5,
         grund="mit Armen über Kopf ergibt Hebung 3 cm ≈ 25,5–26,2 (FK); ≤14,5 war unerreichbar")

    # ---------------- P3 ----------------
    setr("brustpresse", E("brustpresse", "schultern-hoch"), "bild_dy@umkehr:ear|shoulder_top_l#2", mx=20.5,
         grund="Arm ~90° gehoben: neutral 23,3, Hebung 3 cm = 20,3 (FK); ≤14,5 unerreichbar")
    setr("rudern-maschine", E("rudern-maschine", "schultern-hoch"), "bild_dy@umkehr:ear|shoulder_top_l#2", mx=16.5,
         grund="Ellbogen hinter dem Körper: neutral ≈ 18,8, Hebung 3 cm ≈ 15,8 (FK)")

    # ---------------- P4: Hyperextension neu (absolute Rumpfneigung war falsch) ----------------
    hy = "hyperextension"
    GR = ("trunk ist die absolute Neigung; auf der 45°-Bank liegt der Körper oben in Linie bei trunk ≈ 45, nicht 0. "
          "Kriterium relativ über die Hüfte (hip_l) formuliert, unabhängig vom Bankwinkel")
    rep(hy, B(hy), "gelenk@start:trunk", N("start", "gelenk", "Unten: Oberkörper zeigt nach unten (Hüftbeugung, Grad)",
        "Dehnstellung der Hüftstrecker; Begrenzung durch die Beinbeuger.", gelenk="hip_l", min=70, max=115), GR)
    rep(hy, B(hy), "gelenk@umkehr:trunk", N("umkehr", "gelenk", "Oben: Rumpf in Linie mit den Beinen (Hüfte, Grad)",
        "Hüfte gestreckt, nicht überstreckt.", gelenk="hip_l", min=-6, max=8), GR)
    add(hy, B(hy), N("umkehr", "gelenk", "45°-Bank: Körperlinie 30–60° vor der Senkrechten (Grad)",
        "Bankwinkel 45° (Standard); Rumpf folgt der Beinlinie.", gelenk="trunk", min=30, max=60), GR)
    rep(hy, B(hy), "bild_segment_vertikal@umkehr:torso_lo#1",
        N("umkehr", "bild_winkel", "Seite: Schulter–Hüfte–Knie in einer Linie (Grad)", "Linie sichtbar, bankunabhängig.",
          ansicht=1, a="shoulder_l", b="hip_l", c="knee_l", min=168), GR)
    fe = E(hy, "ueberstreckt")
    rep(hy, fe, "gelenk@umkehr:trunk", N("umkehr", "gelenk", "Oben: Hüfte über die Linie hinaus gestreckt (Grad)",
        "Hohlkreuz/Überstreckung oben.", gelenk="hip_l", min=-30, max=-14), GR)
    rep(hy, fe, "bild_segment_vertikal@umkehr:torso_lo#1",
        N("umkehr", "bild_winkel", "Seite: Knick nach hinten sichtbar (Grad)", "Basis ≥ 168.", ansicht=1,
          a="shoulder_l", b="hip_l", c="knee_l", max=162), GR)
    F[hy]["_meta"]["startkonvention"] = ("45°-Hyperextension-Bank (Polster an der Hüfte, Fersen an der Platte, Beine gestreckt "
                                         "in 45°-Linie). Start = unten (Hüfte 70–115° gebeugt, Oberkörper zeigt nach unten); "
                                         "Umkehr = oben (Hüfte gestreckt, Körper in einer Linie, trunk ≈ 45).")
    LOG.append((hy, "_meta.startkonvention: 45°-Bank, Kriterien über hip_l", GR))

    # ---------------- P5 ----------------
    ur = "umgekehrtes-rudern"
    fe = E(ur, "huefte-haengt")
    setr(ur, fe, "abstand_linie@umkehr:root|ankle_l-shoulder_l", None, -8,
         "Vorzeichen: Kopf liegt bei −x (Rückenlage, trunk < 0); abstand_linie ist dann für Durchhängen NEGATIV (FK: Hüfte 25° gebeugt = −13,5)")
    rep(ur, fe, "bild_dy@umkehr:root|knee_l#1", winkel_knick("umkehr", "shoulder_l", "root", "knee_l", 168, "Knick sichtbar."), KNICK)
    ab = "ab-rollout"
    setr(ab, B(ab), "gelenk@start:trunk", 40, 72,
         "Hände am Roller am Boden unter den Schultern: bei aufrechtem Rumpf (−5..18) liegt die Hand 28–30 cm über dem Boden (FK). "
         "Erreichbar erst ab Rumpfneigung ≈ 40–70°", text="Start: Rumpf vorgeneigt, Hände am Roller unter den Schultern (Grad)")
    rep(ab, E(ab, "huefte-haengt"), "bild_dy@umkehr:root|knee_l#1", winkel_knick("umkehr", "shoulder_l", "root", "knee_l", 168, "Knick."), KNICK)
    rep(ab, E(ab, "gesaess-hoch"), "bild_dy@umkehr:root|knee_l#1", winkel_knick("umkehr", "shoulder_l", "root", "knee_l", 168, "Pike."),
        "Basis liegt bereits bei root ≈ 11 cm über dem Knie (FK) – Norm unterschied nicht; Winkel im Bild")
    setr(ab, B(ab), "bild_dx@alle:grip_l|shoulder_l#2", -12, 4, "Rollergriffe bei z ±10–12, Schulter z 17: Basis −5..−7 (FK), alte Grenze −6 zu knapp")
    F[ab]["_meta"]["startkonvention"] = ("Start = kniend, Hände am Roller am Boden unter den Schultern, Rumpf 40–72° vorgeneigt; "
                                         "Umkehr = ausgerollt (Körper gestreckt, Arme über Kopf).")

    # ---------------- P6 ----------------
    ge = "gehen"
    F[ge]["_meta"]["startkonvention"] = ("Start = Doppelstützphase: LINKER Fuß vorn (Fersenkontakt), rechter hinten (Ballen); "
        "Umkehr = Gegenschritt (rechts vorn). Normen messen links = vorn (Kamera von links). Standfuß als Linienkontakt "
        "(`on: [[x1,0],[x2,0]]`, Laufband-Prinzip), Körper bleibt am Ort.")
    LOG.append((ge, "_meta.startkonvention: links vorn", "Text sagte 'rechter Fuß vorn', die Normen (hip_l 18..38 am Start) messen links vorn"))
    setr(ge, B(ge), "gelenk@start:elbow_l", 10, 95, "Gehen: entspannte Arme 15–45°, zügiges Gehen bis 90° – 60–100 schloss normales Gehen aus")
    add(ge, B(ge), N("start", "bild_dx", "Ansicht 2 (Front): Knie über dem Fuß (cm im Bild)", "Front zeigt Beinachse/Spur.",
        ansicht=2, punkt="knee_l", bezug="ankle_l", min=-6, max=6), "Ansicht-2-Norm war nur bild_sichtbar; Kriterium Beinachse ergänzt")
    for fam in ("gehen", "laufen", "brustdehnung-tuer", "schulter-querzug", "armkreisen", "tragen"):
        fid = "schulter-hoch" if fam in ("brustdehnung-tuer", "schulter-querzug") else "schultern-hoch"
        setr(fam, E(fam, fid), "bild_dy@alle:shoulder_l|hip_l#1", 49, None,
             "neutral 47,5 (FK, nicht ~52); Hebung 3–6 cm = 50,5–53,5 – ≥ 56 war unerreichbar")
    for fam, kf in (("ergometer", "umkehr"), ("crosstrainer", "start"), ("rudergeraet", "start")):
        add(fam, B(fam), N(kf, "bild_dx", "Ansicht 2 (Front): Knie über dem Fuß (cm im Bild)", "Beinachse in der Front.",
            ansicht=2, punkt="knee_l", bezug="ankle_l", min=-6, max=8), "Ansicht-2-Norm war nur bild_sichtbar; Kriterium Beinachse ergänzt")
    F["ergometer"]["_meta"]["startkonvention"] = ("Start = LINKES Pedal unten (linkes Bein fast gestreckt, Knie 22–40°); "
        "Umkehr = linkes Pedal oben (Knie 95–125°). Normen messen links (Kamera von links).")
    F["crosstrainer"]["_meta"]["startkonvention"] = ("Start = LINKES Pedal vorn (Hüfte 10–28° gebeugt), rechtes hinten; "
        "Umkehr = gespiegelt. Normen messen links (Kamera von links).")
    LOG.append(("ergometer/crosstrainer", "_meta.startkonvention: links", "Text nannte das rechte Bein, die Normen messen knee_l/hip_l"))

    # ---------------- P7 ----------------
    sp = "seilspringen"
    setr(sp, B(sp), "punkt_y@umkehr:ball_l", 2, 6, "Entscheidung 3: kleine Flugphase wird gezeigt (A7-Ausnahme flug ≤ 18 cm)",
         text="Hochpunkt: Ballen 2–6 cm über dem Boden (Seil läuft durch)")
    add(sp, E(sp, "zu-hoch"), N("umkehr", "punkt_y", "Hochpunkt: Ballen 10–18 cm über dem Boden", "Zu hoher Sprung.",
        punkt="ball_l", min=10, max=18), "Fehler 'zu hohe Sprünge' braucht mit Flugphase eine Höhennorm")
    F[sp]["flug"] = {"max_cm": 18, "text": "Flugphase erlaubt: kleine Sprünge 2–6 cm (Basis), Fehlerspur bis 18 cm."}
    F[sp]["_meta"]["startkonvention"] = ("Start = Landung/Stand auf den Ballen (Knie 6–24°); Umkehr = Hochpunkt mit kleiner Flugphase "
                                         "(Ballen 2–6 cm über dem Boden), Seil unter den Füßen.")
    wd = "waden-dehnung"
    rep(wd, B(wd), "dz@alle:toe_r|toe_l", N("alle", "dz", "Hinterer Fuß zeigt nach vorn (Zehe über der Ferse, z)",
        "Fuß gerade.", punkt="toe_r", bezug="heel_r", min=-3, max=3),
        "dz toe_r–toe_l misst die Spurbreite (neutral −28, FK), nicht die Fußstellung; Ersatz Zehe gegen Ferse desselben Fußes")
    add(wd, B(wd), N("alle", "bild_dx", "Ansicht 2 (Front): hinterer Fuß gerade (cm im Bild)", "Front zeigt Fußstellung.",
        ansicht=2, punkt="toe_r", bezug="heel_r", min=-3, max=3), "Ansicht-2-Kriterium (Fuß gerade) ergänzt")
    setr(wd, E(wd, "fuss-aussen"), "bild_dx@alle:toe_r|heel_r#2", None, -4,
         "Vorzeichen: rechter Fuß nach außen = Zehe nach −z = im Frontbild NEGATIV (FK: hip_rot_r −25 → −8,6)")
    bt = "brustdehnung-tuer"
    setr(bt, B(bt), "dx@alle:elbow_l|shoulder_l", -18, -2,
         "Dehnung entsteht nur, wenn der Ellbogen hinter der Schulterlinie bleibt (horizontale Abduktion); +16 wäre keine Dehnung",
         text="Ellbogen hinter der Schulterlinie (cm)")
    add(bt, B(bt), N("alle", "bild_dx", "Ansicht 2 (Seite): Ellbogen hinter der Schulter (cm im Bild)", "Dehnkriterium in der Seitenansicht.",
        ansicht=2, punkt="elbow_l", bezug="shoulder_l", max=-2), "Hauptkriterium der Dehnung war ohne Ansicht-2-Beleg")
    qd = "quadrizeps-dehnung"
    rep(qd, B(qd), "abstand@alle:knee_l|knee_r", N("alle", "dx", "Knie nebeneinander, nicht vor/zurück (cm)", "Kein Schwingen.",
        punkt="knee_l", bezug="knee_r", min=-8, max=8),
        "Knie stehen hüftbreit (neutral 22,9 cm Abstand, FK); ≤ 12 war unerreichbar. Kriterium ist 'nicht vor/zurück'")
    add(qd, B(qd), N("alle", "bild_abstand", "Ansicht 2 (Front): Knie nicht abgespreizt (cm)", "Front zeigt Kniestellung.",
        ansicht=2, punkt="knee_l", bezug="knee_r", max=28), "Ansicht-2-Norm war nur bild_sichtbar")
    sw = "schwimmen"
    F[sw]["_meta"]["startkonvention"] += (" Requisit `wasser` = tragende Ebene in Höhe y_w ≥ 60 cm (kein floor); A7: Rumpfpunkte "
                                         "(chest, belly, pelvis_back …) zwischen y_w−25 und y_w+1,5 gelten als getragen.")

    # ---------------- B1 ----------------
    rep("liegestuetz-erhoeht", E("liegestuetz-erhoeht", "huefte-haengt"), "bild_dy@umkehr:root|knee_l#1",
        winkel_knick("umkehr", "shoulder_l", "root", "knee_l", 168, "Knick."), KNICK)
    bd = "bankdips"
    F[bd]["_meta"]["ansichten"].update({"zweite": "back", "zeigt": "Seite: Gesäß nah an der Bank, Schulter nicht unter Ellbogen. "
        "Rücken: Ellbogen zeigen nach hinten, nicht aufgeflügelt (von vorn verdeckt der Rumpf die Ellbogen)."})
    LOG.append((bd, "Ansichtspaar side/front → side/back (ansichten_begruendung Pflicht)",
                "Ellbogen zeigen nach hinten; in der Frontansicht verdeckt der Rumpf das Kriterium"))
    for m in B(bd):
        if m.get("ansicht") == 2 and m["messung"] == "bild_abstand":
            m["text"] = "Ansicht 2 (Rücken): Ellbogen schmal (cm zwischen den Ellbogen)"
    sl = "schulterdruecken-lh"
    setr(sl, B(sl), "gelenk@alle:shoulder_plane_l", 45, 85, "Front-Rack mit Unterarm senkrecht: Ebene 48–61 (FK); 60 als Untergrenze zu eng")
    setr(sl, A(sl, "schulterblattebene")["pruefungen"], "gelenk@alle:shoulder_plane_l", 25, 44, "disjunkt zur Basis 45–85")
    for fam in ("schulterdruecken-maschine",):
        setr(fam, E(fam, "schultern-hoch"), "bild_dy@umkehr:ear|shoulder_top_l#2", mx=20.5, grund="Arm ~90° abgespreizt: Hebung 3 cm = 20,3 (FK)")
    rk = "rudern-kh-einarmig"
    fe = E(rk, "oberkoerper-dreht")
    rep(rk, fe, "gelenk@umkehr:spine_rot", N("umkehr", "dy", "Zugseite dreht auf: Schulter links höher (cm)", "Aufdrehen des Rumpfs.",
        punkt="shoulder_l", bezug="shoulder_r", min=8, max=22),
        "Vorzeichen von spine_rot war offen; dy der Schultern ist eindeutig (Zugseite links hebt sich)")
    rep(rk, fe, "bild_abstand@umkehr:shoulder_l|shoulder_r#2", N("umkehr", "bild_dy", "Rücken: Schulterlinie kippt (cm im Bild)",
        "Sichtbarkeit.", ansicht=2, punkt="shoulder_l", bezug="shoulder_r", min=6),
        "bei vorgebeugtem Rumpf dreht die Schulterlinie IN der Bildebene der Rückansicht – ihre Länge bleibt 34; sichtbar ist die Neigung")
    tr = "tuerrahmen-rudern"
    setr(tr, E(tr, "huefte-haengt"), "abstand_linie@umkehr:root|ankle_l-shoulder_l", None, -8,
         "Vorzeichen bei Rücklage: Durchhängen ist NEGATIV (FK: −10,9 bei 20° Hüftbeugung)")
    rep(tr, E(tr, "huefte-haengt"), "bild_dy@umkehr:root|knee_l#1", winkel_knick("umkehr", "shoulder_l", "root", "knee_l", 168, "Knick."), KNICK)
    setr(tr, E(tr, "schultern-hoch"), "bild_dy@umkehr:ear|shoulder_top_l#2", mx=16.5, grund="Ellbogen hinter dem Körper: Hebung 3 cm ≈ 15,8 (FK)")
    ss = "seitstuetz"
    rep(ss, E(ss, "huefte-sackt"), "bild_dy@alle:root|knee_l#1", winkel_knick("alle", "shoulder_l", "root", "knee_l", 168, "Knick."), KNICK)
    F[ss]["_meta"]["startkonvention"] = ("Isometrisch. Orientierung trunk 0, roll −90, yaw −90: Körper entlang x, Kopf bei +x, "
        "linke Seite oben, Brust zur Seitenkamera (+z); Stütz auf dem rechten Unterarm. Front = Kopfende.")
    LOG.append((ss, "_meta.startkonvention: Orientierung festgelegt", "Entscheidung 6 (Seitlage-Konventionen, FK geprüft)"))
    setr("bird-dog", B("bird-dog"), "gelenk@alle:wrist_l", 60, 86, "Modellgrenze 90: Handgelenk ±2° am Anschlag = Fehler (A3); 86 lässt Abstand")
    su = "sit-up"
    setr(su, A(su, "crunch-amplitude")["pruefungen"], "gelenk@umkehr:trunk", -108, -88,
         "abgenommene Crunch-Vorlage: trunk −93 (unten) / −104 (oben); das Becken kippt nach hinten, der Rumpf hebt nicht ab")
    setr("knieheben-haengend", E("knieheben-haengend", "schultern-hoch"), "bild_dy@umkehr:ear|shoulder_top_l#2", mx=15.5,
         grund="Stütz mit Oberarm leicht hinter dem Körper: neutral ≈ 18, Hebung 3 cm ≈ 15 (FK)")
    st = "sitz-steh"
    fe = E(st, "plumpsen")
    rep(st, fe, "dy@umkehr:root|knee_l", N("umkehr", "gelenk", "Plumpsen: Oberkörper fällt nach hinten auf den Stuhl (Grad)",
        "Fehlende Vorneigung = unkontrolliertes Hinsetzen.", gelenk="trunk", min=-15, max=5),
        "Hüfte 2–8 cm unter Kniehöhe ist bei gleichem Stuhl (Basis Sitz 40–52) nicht erreichbar; das sichtbare Merkmal des "
        "Plumpsens ist die fehlende Vorneigung/Rücklage beim Absetzen")
    rep(st, fe, "bild_dy@umkehr:root|knee_l#1", N("umkehr", "bild_dx", "Seite: Kopf über/hinter dem Becken (cm im Bild)", "Sichtbar.",
        ansicht=1, punkt="head_top", bezug="root", max=4), "Basis (Rumpf 15–45° vor) liegt bei +13..+37 cm")

    # ---------------- B2 ----------------
    for fam in ("kreuzheben", "kb-swing"):
        add(fam, B(fam), N("start", "bild_dx", "Ansicht 2 (Front): Knie über den Füßen (cm im Bild)", "Kniespur in der Front.",
            ansicht=2, punkt="knee_l", bezug="toe_l", min=-4, max=8), "Ansicht-2-Norm war nur bild_sichtbar bzw. falsch; Kniespur ergänzt")
    k = find(B("kb-swing"), "bild_dx@umkehr:grip_l|shoulder_l#2")
    B("kb-swing")[k]["ansicht"] = 1
    B("kb-swing")[k]["text"] = "Seite: Kugel vor dem Körper (cm im Bild)"
    LOG.append(("kb-swing", "`bild_dx@umkehr:grip_l|shoulder_l#2` → Ansicht 1",
                "Front-Bild-x ist die Seitenrichtung (Kugel mittig: ≈ −13); der Vorwärtsabstand 24–62 ist nur seitlich messbar"))
    bf = "fliegende-butterfly"
    setr(bf, B(bf), "gelenk@alle:elbow_l", 10, 35, "Maschine mit Griffen (descriptions: 'Ellbogen leicht gebeugt'); 85–120 war die Pad-Variante")
    rep(bf, B(bf), "bild_abstand@umkehr:elbow_l|elbow_r#2", N("umkehr", "bild_abstand", "Ansicht 2 (Front): Hände treffen sich vor der Brust (cm)",
        "Endpunkt.", ansicht=2, punkt="grip_l", bezug="grip_r", max=24),
        "bei leicht gebeugten Armen bleiben die Ellbogen ≥ 50 cm auseinander; Endpunkt = Hände zusammen")
    add(bf, B(bf), N("umkehr", "abstand", "Hände zusammen vor der Brust (cm)", "Endpunkt.", punkt="grip_l", bezug="grip_r", max=22),
        "3D-Endpunkt ergänzt")
    setr("band-pull-apart", E("band-pull-apart", "schultern-hoch"), "bild_dy@umkehr:ear|shoulder_top_l#1", mx=20.5,
         grund="Arme auf Schulterhöhe: Hebung 3 cm = 20,3 (FK)")
    ar = "aussenrotation"
    rep(ar, B(ar), "abstand@alle:elbow_l|hip_l", N("alle", "dz", "Ellbogen bleibt am Körper (seitlich, cm)", "Handtuch-Prinzip.",
        punkt="elbow_l", bezug="shoulder_l", min=-4, max=8),
        "Ellbogen–Hüftgelenk ist bei hängendem Arm schon 20 cm (FK); ≤ 16 unerreichbar. Kriterium: Ellbogen seitlich nicht abgespreizt")
    rep(ar, E(ar, "ellbogen-loest-sich"), "abstand@umkehr:elbow_l|hip_l", N("umkehr", "dz", "Ellbogen seitlich abgespreizt (cm)",
        "Supraspinatus statt Rotatoren.", punkt="elbow_l", bezug="shoulder_l", min=12, max=26), "wie Basis: seitlicher Abstand statt Hüftabstand")
    setr(ar, E(ar, "ellbogen-loest-sich"), "bild_dx@umkehr:elbow_l|hip_l#1", 18, None, "neutral 11,6 (FK); Abspreizung 12 cm → ≈ 20")
    setr(ar, B(ar), "gelenk@umkehr:shoulder_rot_l", -55, -30, "≥ 30° Außenrotation, sonst ist die Sichtnorm (Hand ≥ 12 cm seitlich) nicht erreichbar")
    setr(ar, B(ar), "bild_dx@umkehr:grip_l|elbow_l#1", 12, None, "konsistent mit Rotation ≥ 30°")
    setr(ar, E(ar, "rumpf-dreht"), "gelenk@umkehr:spine_rot", 25, 42, "Sichtnorm verlangt ≥ 25° Drehung (34·cos 25 = 30,8)")
    setr(ar, E(ar, "rumpf-dreht"), "bild_abstand@umkehr:shoulder_l|shoulder_r#1", mx=31, grund="konsistent mit 25–42°")
    setr("shrugs", B("shrugs"), "bild_dy@umkehr:ear|shoulder_top_l#2", mx=14.0, grund="Hebung 3,5 cm = 13,9 (FK); 13,8 lag knapp unter der eigenen Gelenknorm")

    # ---------------- B3 ----------------
    al = "abduktion-liegend"
    SEIT = ("Orientierung trunk 0, roll −90, yaw 0: Körper entlang z, Kopf bei −z, linke Seite oben, Brust zeigt +x. "
            "Front = Körpervorderseite in voller Länge, Seite = Blick vom Fußende. Rücken = −x (dx-Normen).")
    setr(al, B(al), "gelenk@start:hip_abd_l", -15, 2, "'oberes Bein liegt auf dem unteren' verlangt Adduktion ≈ −10 (FK: Knöchelabstand 15 cm)")
    setr(al, B(al), "bild_dy@umkehr:ankle_l|ankle_r#1", 55, 88, "FK: Abduktion 25–42° ergibt 63–84 cm Höhenunterschied; 14–30 war die Startstellung")
    setr(al, E(al, "bein-zu-hoch"), "bild_dy@umkehr:ankle_l|ankle_r#1", 90, None, "FK: Abduktion 50° = 91,6")
    F[al]["_meta"]["startkonvention"] = "Start = Bein liegt (Seitlage), Umkehr = Bein 25–42° abgespreizt. " + SEIT
    cs = "clamshell"
    setr(cs, B(cs), "abstand@alle:heel_l|heel_r", None, 14, "Fersenpunkte liegen bei geschlossenen Füßen 9–14 cm auseinander (FK)")
    setr(cs, B(cs), "gelenk@start:hip_abd_l", -22, -10, "Knie aufeinander verlangt Adduktion −12..−20 (FK)")
    setr(cs, B(cs), "gelenk@umkehr:hip_abd_l", -2, 14, "Öffnen bei geschlossenen Fersen: Abduktion 0–12 + Außenrotation 20–35 (FK-Suche); 18–38 trennt die Fersen")
    setr(cs, B(cs), "gelenk@umkehr:hip_rot_l", -35, -18, "A3-Grenze −35; Öffnung kommt aus der Rotation")
    setr(cs, B(cs), "bild_dy@umkehr:knee_l|knee_r#1", 20, 34, "FK: geöffnet 21–32 cm (Start 8–14)")
    setr(cs, E(cs, "knie-zu-weit"), "gelenk@umkehr:hip_abd_l", 28, 60, "disjunkt zur neuen Basis −2..14")
    setr(cs, E(cs, "knie-zu-weit"), "bild_dy@umkehr:knee_l|knee_r#1", 40, None, "FK: Abduktion 25/Rot −25 = 40,8")
    F[cs]["_meta"]["startkonvention"] = ("Start = zu (Seitlage, Hüfte ~45°, Knie ~90°, Knie und Füße aufeinander); Umkehr = oberes Knie "
                                         "öffnet, Fersen bleiben zusammen. " + SEIT)
    ob = "open-book"
    setr(ob, B(ob), "gelenk@umkehr:spine_rot", -44, -28, "FK: bei Brust +x bringt NEGATIVES spine_rot die obere Schulter nach hinten (−x) = Öffnen")
    setr(ob, B(ob), "gelenk@umkehr:neck_rot", -45, -15, "FK: negatives neck_rot dreht das Gesicht zur Decke/zur Hand")
    setr(ob, B(ob), "abstand@alle:knee_l|knee_r", None, 14, "Knie aufeinander: 8–14 cm (FK)")
    rep(ob, B(ob), "bild_dy@umkehr:shoulder_l|shoulder_r#1", N("umkehr", "dx", "Obere Schulter dreht nach hinten (cm)", "BWS-Rotation.",
        punkt="shoulder_l", bezug="shoulder_r", max=-12), "≥ 8 cm Höhendifferenz gilt schon im Start (Schultern übereinander, 26–34)")
    add(ob, B(ob), N("umkehr", "bild_dx", "Ansicht 2 (Fußende): Schulterlinie aufgedreht (cm im Bild)", "Sichtbar.", ansicht=2,
        punkt="shoulder_l", bezug="shoulder_r", max=-10), "Ansicht-2-Kriterium (war nur bild_sichtbar)")
    F[ob]["_meta"]["startkonvention"] = ("Start = zu (Seitlage, Arme gestreckt vor der Brust, Hüfte/Knie ~90°, Knie zusammen); "
                                         "Umkehr = oberer Arm öffnet nach hinten, Blick folgt. " + SEIT)
    for fam in ("katze-kuh", "open-book", "sprunggelenk-mobilisation", "foam-roller"):
        F[fam].pop("umkehr_typ", None)
        LOG.append((fam, "umkehr_typ konzentrisch entfernt (Tempo neutral)", "R5: Mobilität ohne Lastphase hat keinen umkehr_typ"))
    for fam in ("katze-kuh", "herabschauender-hund"):
        k = find(B(fam), "gelenk@alle:elbow_l")
        lo, hi = (2, 10) if fam == "katze-kuh" else (2, 8)
        setr(fam, B(fam), "gelenk@alle:elbow_l", lo, hi, "Ellbogen 0° im Handstütz = A3-Warnung, Abnahme verlangt warnungsfrei")
    hh = "herabschauender-hund"
    fe = E(hh, "schultern-haengen")
    setr(hh, fe, "gelenk@alle:scap_elev_l", 3, 6,
         "descriptions: 'Schultern weg von den Ohren' – der Fehler ist Schulterhebung (zu den Ohren), nicht Senkung")
    rm(hh, fe, "gelenk@alle:shoulder_l", "weniger Schulterflexion ist nicht das Bild 'Schultern hängen'")
    rep(hh, fe, "bild_dy@alle:shoulder_l|root#1", N("alle", "bild_abstand", "Seite: Ohr nah an der Schulter (cm im Bild)", "Sichtbar.",
        ansicht=1, punkt="ear", bezug="shoulder_top_l", max=27), "FK: Arme über Kopf, Hebung 3 cm = 25,5–26,4")
    add(hh, B(hh), N("alle", "gelenk", "Schultern weg von den Ohren (cm)", "Gegenstück zum Fehler.", gelenk="scap_elev_l", max=1),
        "Basis-Gegenstück zum Fehler schultern-haengen")
    add(hh, B(hh), N("alle", "bild_abstand", "Ansicht 2 (Front): Hände schulterbreit (cm)", "Front zeigt Handstellung.",
        ansicht=2, punkt="grip_l", bezug="grip_r", min=30, max=56), "Ansicht-2-Norm war nur bild_sichtbar")
    # Wadenheben: Familie teilen (Boden / Stufe)
    wh = "wadenheben"
    for fam in (wh, "wadenmaschine-stehend"):
        rep(fam, B(fam), "punkt_y@umkehr:heel_l", N("umkehr", "dy", "Oben: Ferse über dem Ballen (cm)", "Plantarflexion −32..−52 = 7,9–11,8 (FK).",
            punkt="heel_l", bezug="ball_l", min=7, max=13), "absolute Fersenhöhe gilt nur am Boden; auf Stufe/Plattform relativ zum Ballen")
    for fam in (wh, "wadenmaschine-stehend", "wadenmaschine-sitzend"):
        setr(fam, E(fam, "nicht-ganz-hoch"), "gelenk@umkehr:ankle_l", -20, -8, "Bildnorm ≤ 7 verlangt ≤ 20° (FK: −26 = 8,8)")
        setr(fam, E(fam, "nicht-ganz-hoch"), "bild_dy@umkehr:heel_l|toe_l#1", mx=7, grund="FK: −8..−20 = 2,6–6,9; Basis ≥ 10,6")
    F["wadenheben-stufe"] = copy.deepcopy(F[wh])
    whs = F["wadenheben-stufe"]
    whs["anpassungen"] = {"eben": {"titel": "Auf ebenem Boden", "pruefungen": [N("start", "gelenk", "Start: Ferse am Boden (Grad)",
        "Ohne Stufe sinkt die Ferse nicht unter den Ballen.", gelenk="ankle_l", min=-4, max=8)], "ersetzt": ["gelenk@start:ankle_l"],
        "kommentar": "Opus: Auflage ändert die Startstellung um ≥ 10° – Pose-Spur nötig."}}
    whs["_meta"]["uebungen"] = ["wadenheben-stufe"]
    whs["_meta"]["anpassungen_ohne_pose_spur"] = {}
    whs["_meta"]["startkonvention"] = "Start = Ferse unter Stufenkante (Ballen auf Box 10–15 cm, Dehnung); Umkehr = Zehenspitzenstand."
    F[wh]["_meta"]["uebungen"] = ["wadenheben"]
    F[wh]["_meta"]["anpassungen_ohne_pose_spur"] = {}
    F[wh]["_meta"]["startkonvention"] = "Start = Stand am Boden (Ferse am Boden); Umkehr = Zehenspitzenstand."
    setr(wh, B(wh), "gelenk@start:ankle_l", -4, 8, "am Boden kann die Ferse nicht unter den Ballen: 6–28 war nur auf der Stufe erreichbar")
    whs["anpassungen"].pop("halt", None)
    V["zuordnung"]["wadenheben-stufe"] = "wadenheben-stufe"
    LOG.append(("wadenheben-stufe", "neue Familie (Kopie wadenheben, Start-Dorsalextension 6–28, Anpassung 'eben' mit Spur)",
                "eine Norm-Familie für Boden und Stufe war widersprüchlich (Startwinkel, absolute Fersenhöhe)"))
    bss = "bulgarian-split-squat"
    F[bss]["_meta"]["requisiten"] = [r for r in F[bss]["_meta"]["requisiten"] if "Rückenauflage" not in r.get("zweck", "")]
    LOG.append((bss, "_meta.requisiten: kopierte 'Rückenauflage'-Zeile entfernt", "Bank trägt nur den hinteren Fuß"))

    # ---------------- B4 ----------------
    wb = "weltbeste-dehnung"
    setr(wb, B(wb), "gelenk@alle:trunk", 55, 88, "Hände am Boden bei tiefer Hüfte (≈ 50 cm) verlangen Rumpfneigung ≥ 55–65° (FK); 25–55 unerreichbar")
    rep(wb, B(wb), "punkt_y@alle:grip_l", N("alle", "punkt_y", "Hand flach am Boden (cm)", "A1-Kontakt.", punkt="palm_l", max=1.5),
        "grip liegt bei flacher Hand 2,6 cm über der Handfläche (FK); Kontaktpunkt ist palm")
    add(wb, B(wb), N("alle", "punkt_y", "Hüfte tief (cm)", "Gegenstück zum Fehler huefte-hoch (62–82).", punkt="root", min=30, max=58),
        "Basisnorm 'Hüfte tief' fehlte (Unsicherheit Agent 3)")
    F[wb]["_meta"]["startkonvention"] = ("Isometrisch. Ausfallschritt LINKS vorn, beide Hände flach am Boden innen neben dem vorderen "
                                         "Fuß, Hüfte tief, hinteres (rechtes) Bein gestreckt.")
    LOG.append((wb, "_meta.startkonvention: links vorn", "Text sagte rechts vorn, Normen messen knee_l vorn"))
    bu = "burpee"
    setr(bu, B(bu), "gelenk@start:elbow_l", 2, 10, "Ellbogen 0° im Handstütz = A3-Warnung")
    rep(bu, B(bu), "punkt_y@start:grip_l", N("start", "punkt_y", "Hand flach am Boden (cm)", "A1.", punkt="palm_l", max=1.5), "Kontaktpunkt palm statt grip (FK +2,6)")
    rep(bu, B(bu), "punkt_y@umkehr:grip_l", N("umkehr", "punkt_y", "Hand flach am Boden (cm)", "A1.", punkt="palm_l", max=1.5), "Kontaktpunkt palm statt grip")
    rm(bu, B(bu), "bild_dy@start:root|shoulder_l#1", "Hochstütz ist geneigt: Hüfte basisch ≈ 17 cm unter der Schulter (FK); −6..6 unerreichbar. Linie prüft abstand_linie")
    rep(bu, E(bu, "huefte-haengt"), "bild_dy@start:root|knee_l#1", winkel_knick("start", "shoulder_l", "root", "knee_l", 168, "Knick."), KNICK)
    F[bu]["flug"] = {"max_cm": 30, "text": "Optionaler Strecksprung zwischen Hocke und Stütz."}
    bs = "bergsteiger"
    setr(bs, B(bs), "gelenk@alle:elbow_l", 2, 10, "Ellbogen 0° im Handstütz = A3-Warnung")
    rm(bs, B(bs), "bild_dy@start:root|shoulder_l#1", "Hochstütz geneigt: Basis ≈ −17 (FK); Linie prüft abstand_linie")
    rep(bs, E(bs, "gesaess-hoch"), "bild_dy@start:root|shoulder_l#1", winkel_knick("start", "shoulder_l", "root", "ankle_r", 168, "Pike."), KNICK)
    rep(bs, E(bs, "huefte-haengt"), "bild_dy@start:root|knee_r#1", winkel_knick("start", "shoulder_l", "root", "ankle_r", 168, "Knick."), KNICK)
    lf = "laufen"
    setr(lf, B(lf), "gelenk@start:hip_l", 15, 55, "Joggen: Hüftbeugung des Schwungbeins in der Stützphase 15–45° (40–80 = Sprint/Kniehebelauf)")
    setr(lf, B(lf), "gelenk@umkehr:hip_r", 15, 55, "wie hip_l")
    F[lf]["flug"] = {"max_cm": 12, "text": "Flugphase des Laufschritts (Joggen 3–8 cm)."}
    F["hampelmann"]["flug"] = {"max_cm": 10, "text": "Kleiner Sprung beim Öffnen/Schließen der Beine."}
    for fam in ("laufen", "hampelmann", "burpee"):
        F[fam]["_meta"]["startkonvention"] = F[fam]["_meta"]["startkonvention"].replace("Flug nicht abgebildet.", "").replace(
            "Flugphase nicht abgebildet (A7).", "") + f" Flugphase erlaubt bis {F[fam]['flug']['max_cm']} cm (A7-Ausnahme flug)."
    F["figur-vier-dehnung"]["pruefungen"].append(N("alle", "bild_dy", "Ansicht 2 (Seite): Becken liegt (cm im Bild über dem Hinterkopf)",
        "Gegenstück zu becken-hebt (≥ 12).", ansicht=2, punkt="root", bezug="head_back", max=8))
    LOG.append(("figur-vier-dehnung", "neu `bild_dy@alle:root|head_back#2` ≤ 8", "Ansicht-2-Norm war nur bild_sichtbar"))

    a = A("reverse-fly-kh", "abstuetzen")
    a["ersetzt"] = ["kopf" if r == "gelenk@alle:neck" else r for r in a["ersetzt"]]
    LOG.append(("reverse-fly-kh", "abstuetzen.ersetzt: 'gelenk@alle:neck' → 'kopf'", "Muster-Kopfnorm hat die explizite id 'kopf'; "
                "posecheck hätte 'unbekannte Norm-id' gemeldet und die Kopfnorm wäre aktiv geblieben"))

    for fam, f in F.items():
        if f["_meta"].get("isometrisch") and not f.get("umkehr_typ"):
            f["umkehr_typ"] = "isometrisch"
            LOG.append((fam, "umkehr_typ = isometrisch gesetzt", "R5-Wert; sonst gälte der Muster-Typ und eine dynamische Pose "
                                                                  "der Familie bliebe unentdeckt (posecheck prüft jetzt isometric: true)"))

    # ---------------- Muster ----------------
    V["muster"]["ausfallschritt"]["pruefungen"] = [{"kf": "alle", "messung": "gelenk", "text": "Kopf neutral (neck)", "min": -5,
                                                    "max": 12, "gelenk": "neck", "id": "kopf"}]
    LOG.append(("Muster ausfallschritt", "Kopfnorm −5..12 (wie kniebeuge) eingetragen", "im Prüflistentext angekündigt, im JSON fehlte sie"))
    return V


# ------------------------------------------------------------------------------------------------------------------
FREI = {"liegestuetz-erhoeht", "bankdruecken-lh"}       # Werte aus abgenommenen Vorlagen bzw. FK bestätigt
GESPERRT_BIS = {"schwimmen": "Requisit `wasser` (tragende Ebene, A7) in propgeom/posecheck + kaputter Fall umgesetzt"}


def uebernehmen(V, NJ):
    for k, f in V["familien"].items():
        assert k not in NJ["familien"], k
        f = copy.deepcopy(f)
        f["_status"] = ST_FREI if k in FREI else ST_VORL
        if k in GESPERRT_BIS:
            f["_status"] = f"gesperrt bis: {GESPERRT_BIS[k]} – danach {ST_VORL}"
        NJ["familien"][k] = f
    for k, v in V["muster"].items():
        if k in NJ["muster"]:
            continue
        e = {kk: vv for kk, vv in v.items() if kk != "_kommentar"}
        e.setdefault("pruefungen", [])
        e["_kommentar"] = v.get("_kommentar", "")
        NJ["muster"][k] = e
    rdl = NJ["familien"]["rdl"]
    for fid, fe in V["ergaenzungen"]["rdl"]["fehler"].items():
        rdl["fehler"][fid] = copy.deepcopy(fe)
    for aid, an in V["ergaenzungen"]["rdl"]["anpassungen"].items():
        rdl.setdefault("anpassungen", {})[aid] = copy.deepcopy(an)
    rdl["_ergaenzung_prio1"] = {"text": f"lh-rdl: Fehler stange-weg, knie-zu-stark, Anpassung teilweise ({ST_FREI})",
                                "anpassungen_ohne_pose_spur": V["ergaenzungen"]["rdl"].get("anpassungen_ohne_pose_spur", {})}
    NJ["zuordnung"] = dict(V["zuordnung"])
    NJ["_status"] = (f"freigegeben Opus 2026-12-04 (10 Vorlagen-Familien, R5) + Prio 1 Opus {DATUM}: 106 Familien, Status je Familie "
                     f"in '_status' (freigegeben / vorläufig – Eichung an erster Pose / gesperrt bis …). Kalibrierregel: "
                     f"out/review/normen_prio1_review.md §3. Änderungen: out/review/normen_aenderungen.md")
    NJ["_beschreibung"] += (" 'zuordnung': Übungs-id -> Norm-Familie (vor 'familie' aus exercises.json). 'flug': A7-Ausnahme "
                            "(Flugphase bis max_cm). Familien-'_meta': Ansichten, Startkonvention, Requisiten (Information für Batch-Agenten).")
    return NJ


def main():
    src = ARCHIV if os.path.exists(ARCHIV) else VORSCHLAG
    V = korrigieren(json.load(open(src)))
    import bauen
    bauen.ERR.clear(); bauen.WARN.clear()
    out = bauen.validate(V)
    for e in bauen.ERR:
        print("ERR ", e)
    print(f"Korrekturen: {len(LOG)}; Validierung: {len(bauen.ERR)} Fehler, {len(bauen.WARN)} Warnungen")
    if bauen.ERR:
        sys.exit(1)
    json.dump(LOG, open("/tmp/opus/log.json", "w"), ensure_ascii=False, indent=1)
    if "--schreiben" in sys.argv:
        if not os.path.exists(ARCHIV):
            shutil.copy(VORSCHLAG, ARCHIV)
        NJ = json.load(open(NORMEN))
        NJ = uebernehmen(V, NJ)
        V["_status"] = (f"ÜBERNOMMEN in normen.json (Opus {DATUM}) mit Korrekturen (tools/prio1/opus_korrekturen.py). Nur noch Archiv – "
                        f"gültig ist allein normen.json. Original Agent 3: out/review/anim_v6/normen_prio1_vorschlag_agent3.json")
        json.dump(V, open(VORSCHLAG, "w"), ensure_ascii=False, indent=1)
        json.dump(NJ, open(NORMEN, "w"), ensure_ascii=False, indent=1)
        print("geschrieben:", VORSCHLAG, NORMEN)


if __name__ == "__main__":
    main()
