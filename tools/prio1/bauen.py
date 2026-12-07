#!/usr/bin/env python3
"""Setzt data/poses/normen_prio1_vorschlag.json aus den NF-Modulen zusammen und prueft sie.
Aufruf: python3 tools/prio1/bauen.py [--schreiben]   (ohne Flag nur pruefen). Aendert normen.json NIE."""
import json, os, sys, copy, re
HERE = os.path.dirname(os.path.abspath(__file__)); PROJ = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(PROJ, "render"))
import core
import nf_druecken, nf_ziehen, nf_arme, nf_rumpf, nf_beine, nf_cardio, nf_mob, nf_nachtrag   # noqa: registriert alle NF
import pose3d as P3

NJ = json.load(open(os.path.join(PROJ, "data/poses/normen.json")))
EX = json.load(open(os.path.join(PROJ, "data/exercises.json"))); EX = EX if isinstance(EX, list) else EX["exercises"]
EXD = {e["id"]: e for e in EX}
DONE = {f[:-5] for f in os.listdir(os.path.join(PROJ, "data/poses")) if f.endswith(".json") and f not in ("normen.json", "pose.schema.json")}
TODO = [e["id"] for e in EX if e.get("prioritaet") == 1 and e["id"] not in DONE]
MESS = {"gelenk", "punkt_x", "punkt_y", "punkt_z", "dx", "dy", "dz", "abstand", "abstand_linie", "segment_horizontal", "segment_vertikal",
        "segment_vertikal_seite", "arm_abspreizung", "bild_dx", "bild_dy", "bild_abstand", "bild_winkel", "bild_segment_vertikal", "bild_sichtbar", "kamera_pitch"}
SEGS = {v[0] for v in P3.POINTS.values()} | {"torso_lo", "torso_up", "neck", "head"}
SEGS_BASE = {s[:-2] if s[-2:] in ("_l", "_r") else s for s in SEGS}
ERR, WARN = [], []
CUR_VIEWS = {}


def norm_ids_of(lst):
    return [core._id(m) for m in lst]


def chk_norm(m, where):
    t = m["messung"]
    if t not in MESS: ERR.append(f"{where}: messung {t}")
    if m["kf"] not in ("start", "umkehr", "alle"): ERR.append(f"{where}: kf {m['kf']}")
    if not m.get("kommentar"): ERR.append(f"{where}: kommentar fehlt ({core._id(m)})")
    if m.get("min") is not None and m.get("max") is not None and m["min"] > m["max"]: ERR.append(f"{where}: min>max {core._id(m)}")
    if t == "gelenk":
        gname = m["gelenk"]; base = P3.base_name(gname)
        if gname not in P3.PARAMS and base not in P3.LIMITS: ERR.append(f"{where}: gelenk {gname} unbekannt")
        lim = P3.limit_of(gname)
        if lim and ((m.get("min") is not None and m["min"] < lim[0]) or (m.get("max") is not None and m["max"] > lim[1])):
            ERR.append(f"{where}: {gname} {m.get('min')}..{m.get('max')} ausserhalb Modellgrenze {lim}")
    for k in ("punkt", "bezug", "a", "b", "c"):
        v = m.get(k)
        if v and t not in ("gelenk",):
            for part in v.split("+"):
                if part not in P3.POINTS: ERR.append(f"{where}: punkt {part} unbekannt ({core._id(m)})")
    if m.get("segment"):
        s = m["segment"]; 
        if s not in SEGS and s not in SEGS_BASE: ERR.append(f"{where}: segment {s} unbekannt")
    if t.startswith("bild_") or t == "kamera_pitch":
        if m.get("ansicht") not in (1, 2): ERR.append(f"{where}: ansicht fehlt {core._id(m)}")
    if t == "bild_segment_vertikal" and ((m.get("min") is not None and m["min"] < 0) or (m.get("max") is not None and m["max"] < 0)):
        ERR.append(f"{where}: bild_segment_vertikal ist vorzeichenlos (>=0), Grenze {m.get('min')}/{m.get('max')} unmoeglich ({core._id(m)})")
    if t.startswith("bild_") and CUR_VIEWS.get("v"):
        vn = CUR_VIEWS["v"][0 if m.get("ansicht") == 1 else 1]
        tx = m.get("text", "")
        if ("Seite" in tx[:24]) and vn != "side": ERR.append(f"{where}: Text 'Seite', aber Ansicht {m.get('ansicht')} = {vn} ({core._id(m)})")
        if ("Front" in tx[:24]) and vn not in ("front", "back"): ERR.append(f"{where}: Text 'Front', aber Ansicht {m.get('ansicht')} = {vn} ({core._id(m)})")


def rng(m): return (m.get("min", -1e9), m.get("max", 1e9))


def overlap(a, b):
    ra, rb = rng(a), rng(b)
    return max(ra[0], rb[0]) < min(ra[1], rb[1])


def assemble():
    out = {"_status": "ENTWURF (Prio 1) - nicht freigegeben. Opus prueft; erst nach Freigabe in normen.json uebernehmen. normen.json bleibt unveraendert.",
           "_beschreibung": "Normentwuerfe fuer alle Prio-1-Familien ohne freigegebene Norm. Aufbau wie normen.json (muster/familien: pruefungen, fehler, anpassungen[ersetzt], umkehr_typ, muster_ausnahmen) plus: 'zuordnung' (Uebungs-id -> Norm-Familie, braucht 1 Zeile in posecheck: fam = zuordnung.get(id) or familie), '_meta' je Familie (Ansichten, Startkonvention, Requisiten/Kontaktflaechen, Unsicherheiten, Anpassungen ohne Pose-Spur), 'ergaenzungen' (Zusaetze zu freigegebenen Familien). Jede Norm hat 'kommentar'.",
           "zuordnung": {}, "muster": {}, "familien": {}, "ergaenzungen": {}}
    mu_new = {}
    for name in core.ORDER:
        f = core.NF[name]
        for mid in f["members"]:
            if mid in out["zuordnung"]: ERR.append(f"{mid} doppelt zugeordnet")
            out["zuordnung"][mid] = name
        ent = {}
        ent["pruefungen"] = [copy.deepcopy(m) for m in f["norms"]]
        ent["fehler"] = {}
        for fe in f["fehler"]:
            ent["fehler"][fe["id"]] = {"titel": fe["titel"], "quelle": fe["quelle"],
                                       "marker": {"punkt": fe["marker_punkt"], "ansicht": fe["marker_ansicht"], "kf": fe["marker_kf"]},
                                       "pruefungen": [copy.deepcopy(m) for m in fe["norms"] + fe["sicht"]]}
            if fe["warum"]: ent["fehler"][fe["id"]]["kommentar"] = fe["warum"]
        ent["anpassungen"] = {}
        ohne = {}
        for a in f["anp"]:
            if a["spur"]:
                ent["anpassungen"][a["id"]] = {"titel": a["titel"], "pruefungen": copy.deepcopy(a["norms"]), "ersetzt": list(a["ersetzt"]), "kommentar": a["warum"]}
            else:
                ohne[a["id"]] = {"titel": a["titel"], "grund": a["warum"]}
        if f["umkehr"]: ent["umkehr_typ"] = f["umkehr"]
        ausn = {k: v for k, v in f["ausnahmen"].items() if k not in ("umkehr_typ", "ease")}
        if ausn: ent["muster_ausnahmen"] = ausn
        ent["_meta"] = {"muster": f["muster"], "uebungen": f["members"], "ansichten": f["ansichten"], "startkonvention": f["start"],
                        "requisiten": f["props"], "isometrisch": f["isometrisch"], "erbt": f["erbt"],
                        "anpassungen_ohne_pose_spur": ohne, "unsicherheiten": f["unsicher"],
                        "ease": f["ausnahmen"].get("ease")}
        out["familien"][name] = ent
        if f["muster"] not in NJ["muster"]: mu_new.setdefault(f["muster"], set()).add(f["umkehr"])
    for mu, ts in mu_new.items():
        ts.discard(None)
        out["muster"][mu] = {"_kommentar": f"Muster fehlt in normen.json; keine Muster-Normen vorgeschlagen (nur Familien-Normen). umkehr_typ je Familie: {sorted(ts) or 'keine (zyklisch/isometrisch)'}."}
    out["muster"]["ausfallschritt"] = {"umkehr_typ": "exzentrisch", "_kommentar": "Absenken = exzentrisch (wie kniebeuge). step-up weicht ab (konzentrisch, Familie step-up)."}
    out["muster"]["rumpf-rotation"] = {"umkehr_typ": "konzentrisch", "_kommentar": "Drehung zur Umkehr = konzentrisch (Kabel/Hacker), Russian Twist ebenso."}
    for n, e in core.ERG.items():
        out["ergaenzungen"][n] = {"uebungen": e["members"], "fehler": {fe["id"]: {"titel": fe["titel"], "quelle": fe["quelle"], "marker": {"punkt": fe["marker_punkt"], "ansicht": fe["marker_ansicht"], "kf": fe["marker_kf"]},
                                  "pruefungen": [copy.deepcopy(m) for m in fe["norms"] + fe["sicht"]]} for fe in e["fehler"]},
                                  "anpassungen": {a["id"]: {"titel": a["titel"], "pruefungen": a["norms"], "ersetzt": a["ersetzt"], "kommentar": a["warum"]} for a in e["anp"] if a["spur"]},
                                  "anpassungen_ohne_pose_spur": {a["id"]: {"titel": a["titel"], "grund": a["warum"]} for a in e["anp"] if not a["spur"]},
                                  "unsicherheiten": e["unsicher"]}
        for mid in e["members"]: out["zuordnung"][mid] = n
    return out


def validate(out):
    cov = set(out["zuordnung"])
    for t in TODO:
        if t not in cov: ERR.append(f"Uebung {t} ohne Familie")
    for c in cov - set(TODO): WARN.append(f"{c} zugeordnet, aber nicht in TODO")
    mu_ids = {}
    for mu, v in NJ["muster"].items():
        mu_ids[mu] = {p.get("id"): p for p in v.get("pruefungen", []) if p.get("id")}
    for name, f in out["familien"].items():
        w = f"[{name}]"
        CUR_VIEWS["v"] = (f["_meta"]["ansichten"]["haupt"], f["_meta"]["ansichten"]["zweite"])
        base = f["pruefungen"]
        for m in base: chk_norm(m, w)
        ids = norm_ids_of(base)
        if len(ids) != len(set(ids)): ERR.append(f"{w}: doppelte Norm-ids {sorted({i for i in ids if ids.count(i) > 1})}")
        meta = f["_meta"]; iso = meta["isometrisch"]
        roles = {m["kf"] for m in base}
        if not iso and "umkehr" not in roles: ERR.append(f"{w}: keine Umkehr-Norm")
        if "start" not in roles and "alle" not in roles: ERR.append(f"{w}: keine Start-Norm")
        if not any(m["messung"] == "kamera_pitch" and m.get("ansicht") == 2 for m in base): ERR.append(f"{w}: kamera_pitch Ansicht 2 fehlt")
        if not any(m["messung"].startswith("bild_") and m.get("ansicht") == 2 for m in base): ERR.append(f"{w}: keine Ansicht-2-Norm")
        if not meta["ansichten"].get("haupt") or not meta["ansichten"].get("zweite"): ERR.append(f"{w}: Ansichtspaar fehlt")
        if not f["fehler"]: ERR.append(f"{w}: keine Fehler")
        if not meta["requisiten"]: ERR.append(f"{w}: Requisiten fehlen")
        # umkehr_typ
        mu = meta["muster"]
        ut = f.get("umkehr_typ") or out["muster"].get(mu, {}).get("umkehr_typ") or NJ["muster"].get(mu, {}).get("umkehr_typ")
        if not iso and not ut and not f.get("umkehr_typ"): WARN.append(f"{w}: kein umkehr_typ (Muster {mu}); ok nur wenn zyklisch/Tempo neutral")
        # Muster-Normen (gelten zusaetzlich)
        ausn = f.get("muster_ausnahmen", {})
        for mid, mm in mu_ids.get(mu, {}).items():
            for m in base:
                if core._id(m) == core._id(dict(mm, kf=mm["kf"])) and mid not in ausn and not (rng(m)[0] >= rng(mm)[0] and rng(m)[1] <= rng(mm)[1]):
                    ERR.append(f"{w}: Norm {core._id(m)} {rng(m)} liegt ausserhalb Muster-Norm '{mid}' {rng(mm)} (muster_ausnahmen noetig)")
        for a in ausn:
            if a not in mu_ids.get(mu, {}): ERR.append(f"{w}: muster_ausnahmen '{a}' ist keine Muster-Norm-id von {mu}")
        # Fehler
        for fid, fe in f["fehler"].items():
            ww = f"{w}/fehler:{fid}"
            mk = fe["marker"]
            sicht = [m for m in fe["pruefungen"] if m["messung"] == "bild_sichtbar"]
            if not sicht: ERR.append(f"{ww}: keine Sichtbarkeitsnorm")
            for m in fe["pruefungen"]: chk_norm(m, ww)
            if not any(m["messung"] != "bild_sichtbar" and not m["messung"].startswith("bild_") for m in fe["pruefungen"]): WARN.append(f"{ww}: nur Bildnormen erzwingen")
            for m in sicht:
                if m["ansicht"] != mk["ansicht"]: ERR.append(f"{ww}: Sichtbarkeit in Ansicht {m['ansicht']}, Marker in {mk['ansicht']}")
            for m in fe["pruefungen"]:
                if m["messung"] == "bild_sichtbar": continue
                for b in base:
                    if core._id(b) == core._id(m) and overlap(b, m): ERR.append(f"{ww}: Fehlernorm {core._id(m)} {rng(m)} ueberlappt Basisnorm {rng(b)} (Fehler nicht unterscheidbar)")
            ids2 = norm_ids_of(fe["pruefungen"])
            if len(ids2) != len(set(ids2)): ERR.append(f"{ww}: doppelte Norm-ids")
        # Anpassungen
        allids = set(ids) | {core._id(dict(mm)) for mm in mu_ids.get(mu, {}).values()} | set(mu_ids.get(mu, {}))   # explizite Muster-ids (z. B. 'kopf')
        for aid, a in f["anpassungen"].items():
            for r in a["ersetzt"]:
                if r not in allids: ERR.append(f"{w}/anpassung:{aid}: ersetzt '{r}' existiert nicht")
            for m in a["pruefungen"]: chk_norm(m, f"{w}/anp:{aid}")
            if not a["pruefungen"] and not a["ersetzt"]: WARN.append(f"{w}/anp:{aid}: ohne Normen")
            for m in a["pruefungen"]:
                same = [b for b in base if core._id(b) == core._id(m)]
                if not same and not any(True for _ in []): pass
        # Uebungs-Anpassungen
        spur_ids = set(f["anpassungen"]) | set(meta["anpassungen_ohne_pose_spur"])
        for mid in meta["uebungen"]:
            for a in EXD[mid].get("anpassungen") or []:
                aid = a["id"] if isinstance(a, dict) else a
                if aid not in spur_ids and not (mid in [m2 for e in core.ERG.values() for m2 in e["members"]]):
                    ERR.append(f"{w}: Anpassung {mid}/{aid} nicht abgedeckt")
    for n, e in out["ergaenzungen"].items():
        for mid in e["uebungen"]:
            for a in EXD[mid].get("anpassungen") or []:
                aid = a["id"] if isinstance(a, dict) else a
                if aid not in e["anpassungen"] and aid not in e["anpassungen_ohne_pose_spur"]: ERR.append(f"[erg {n}] Anpassung {mid}/{aid} nicht abgedeckt")
    return out


def main():
    out = validate(assemble())
    s = sum(len(f["pruefungen"]) for f in out["familien"].values()); nf = sum(sum(len(x["pruefungen"]) for x in f["fehler"].values()) for f in out["familien"].values())
    na = sum(len(f["anpassungen"]) for f in out["familien"].values())
    print(f"Familien {len(out['familien'])}, Uebungen {len(out['zuordnung'])}, Basisnormen {s}, Fehlernormen {nf}, Anpassungen mit Spur {na}")
    for w in WARN: print("WARN", w)
    for e in ERR: print("ERR ", e)
    if "--schreiben" in sys.argv and any(k in NJ["familien"] for k in core.NF):
        print("ABBRUCH: Prio-1-Familien stehen bereits in normen.json (Opus-Freigabe 2026-12-07). Der Vorschlag ist Archiv; "
              "Korrekturen nur über tools/prio1/opus_korrekturen.py bzw. Opus direkt in normen.json.")
        sys.exit(2)
    if "--schreiben" in sys.argv and not ERR:
        p = os.path.join(PROJ, "data/poses/normen_prio1_vorschlag.json")
        json.dump(out, open(p, "w"), ensure_ascii=False, indent=1); print("geschrieben", p)
    return out


if __name__ == "__main__":
    main()
