#!/usr/bin/env python3
"""Testet den Normenvorschlag gegen posecheck - NUR in einer Kopie unter /tmp (Projekt bleibt unveraendert).
1. Kopie (ohne out/) nach /tmp/fp_merge  2. Vorschlag in die Kopie von normen.json mergen (inkl. zuordnung-Patch in posecheck)
3. --check der 10 vorhandenen Posen: Ausgabe vor/nach Merge identisch  4. norms_for/umkehr_typ fuer alle 121 Uebungen
5. jede Norm auf der Neutralpose auswertbar (kein KeyError / unbekannter Punkt)."""
import json, os, shutil, subprocess, sys, types, importlib
PROJ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TMP = "/tmp/fp_merge"
if os.path.exists(TMP): shutil.rmtree(TMP)
shutil.copytree(PROJ, TMP, ignore=shutil.ignore_patterns("out", "__pycache__", ".git"))
prop = json.load(open(os.path.join(PROJ, "data/poses/normen_prio1_vorschlag.json")))
nj_p = os.path.join(TMP, "data/poses/normen.json"); N = json.load(open(nj_p)); N0 = json.loads(json.dumps(N))
# --- Baseline: --check der vorhandenen Posen
poses = sorted(f[:-5] for f in os.listdir(os.path.join(TMP, "data/poses")) if f.endswith(".json") and f not in ("normen.json", "normen_prio1_vorschlag.json", "pose.schema.json"))
def run_checks():
    out = {}
    for p in poses:
        r = subprocess.run([sys.executable, "render/pose3d.py", f"data/poses/{p}.json", "--check"], cwd=TMP, capture_output=True, text=True)
        out[p] = (r.returncode, r.stdout + r.stderr)
    return out
base = run_checks()
# --- Merge
for k, v in prop["familien"].items():
    assert k not in N["familien"], f"Familie {k} gibt es schon"
    N["familien"][k] = v
for k, v in prop["muster"].items():
    if k in N["muster"]: print("Muster existiert schon:", k)
    N["muster"].setdefault(k, {k2: v2 for k2, v2 in v.items()})
for k, v in prop["ergaenzungen"].items():
    fa = N["familien"][k]
    for fid, fe in v["fehler"].items():
        assert fid not in fa["fehler"]; fa["fehler"][fid] = fe
    for aid, an in v["anpassungen"].items():
        assert aid not in fa.setdefault("anpassungen", {}); fa["anpassungen"][aid] = an
N["zuordnung"] = prop["zuordnung"]
json.dump(N, open(nj_p, "w"), ensure_ascii=False, indent=1)
# --- Patch posecheck: zuordnung (Uebungs-id -> Normfamilie)
pc_p = os.path.join(TMP, "render/posecheck.py"); s = open(pc_p).read()
a1 = '    fa = N.get("familien", {}).get(meta.get("familie") or data.get("familie") or "", {})'
b1 = '    fa = N.get("familien", {}).get(N.get("zuordnung", {}).get(meta.get("id")) or meta.get("familie") or data.get("familie") or "", {})'
a2 = '    mu, fa = (meta or {}).get("muster"), (meta or {}).get("familie") or data.get("familie")'
b2 = '    mu, fa = (meta or {}).get("muster"), nm_raw.get("zuordnung", {}).get((meta or {}).get("id")) or (meta or {}).get("familie") or data.get("familie")'
assert a1 in s and a2 in s
open(pc_p, "w").write(s.replace(a1, b1).replace(a2, b2))
merged = run_checks()
bad = [p for p in poses if base[p] != merged[p]]
print(f"--check vorhandene Posen: {len(poses)}; Ausgabe unveraendert: {len(poses) - len(bad)}; geaendert: {bad}")
# --- norms_for fuer alle Uebungen
sys.path.insert(0, os.path.join(TMP, "render"))
import posecheck as PC, pose3d as P
EX = json.load(open(os.path.join(TMP, "data/exercises.json"))); EX = EX if isinstance(EX, list) else EX["exercises"]
EXD = {e["id"]: e for e in EX}
nm_raw = PC.load_normen()
fails = 0; nex = 0
for ex_id, nf in prop["zuordnung"].items():
    meta = EXD[ex_id]; nex += 1
    nfor = PC.norms_for({}, meta)
    fam = prop["familien"].get(nf)
    if fam:
        want = len(fam["pruefungen"]); mu_n = len([m for m in N["muster"].get(meta["muster"], {}).get("pruefungen", []) if m.get("id") not in fam.get("muster_ausnahmen", {})])
        if len(nfor["pruefungen"]) != want + mu_n: print("FAIL norms_for", ex_id, len(nfor["pruefungen"]), want + mu_n); fails += 1
        if set(fam["fehler"]) - set(nfor["fehler"]): print("FAIL fehler", ex_id); fails += 1
        ut, src = PC._umkehr_typ(meta, {}, nm_raw)
        if fam.get("umkehr_typ") and ut != fam["umkehr_typ"]: print("FAIL umkehr_typ", ex_id, ut, fam["umkehr_typ"]); fails += 1
        if not fam["_meta"]["isometrisch"] and not ut and fam.get("umkehr_typ") is None: pass
    else:
        if not nfor["fehler"]: print("FAIL (erg) keine Fehler", ex_id); fails += 1
print(f"norms_for: {nex} Uebungen, {fails} Fehler")
# --- Auswertbarkeit auf der Neutralpose (alle Normen)
model = P.Model(); params = P.neutral()
views = json.load(open(os.path.join(TMP, "data/poses/kh-bankdruecken.json")))["views"]
tr = types.SimpleNamespace(model=model, props=[])
def all_norms():
    for n, f in prop["familien"].items():
        for m in f["pruefungen"]: yield n, "basis", m
        for fid, fe in f["fehler"].items():
            for m in fe["pruefungen"]: yield n, "fehler:" + fid, m
        for aid, a in f["anpassungen"].items():
            for m in a["pruefungen"]: yield n, "anp:" + aid, m
    for n, e in prop["ergaenzungen"].items():
        for fid, fe in e["fehler"].items():
            for m in fe["pruefungen"]: yield n, "erg-fehler:" + fid, m
        for aid, a in e["anpassungen"].items():
            for m in a["pruefungen"]: yield n, "erg-anp:" + aid, m
cnt = 0; errs = 0
for n, w, m in all_norms():
    cnt += 1
    try:
        mm = dict(m)
        v = PC.measure({}, tr, params, mm, views)
        assert v == v
    except Exception as e:
        errs += 1; print("NICHT AUSWERTBAR", n, w, PC.norm_id(m), type(e).__name__, e)
print(f"Auswertbarkeit: {cnt} Normen, {errs} Fehler")
# norm_id-Uebereinstimmung mit core._id
sys.path.insert(0, os.path.join(PROJ, "tools/prio1"))
import core
dif = [(n, w) for n, w, m in all_norms() if PC.norm_id(m) != core._id(m)]
print("norm_id-Abweichungen core/posecheck:", len(dif))
sys.exit(1 if (bad or fails or errs or dif) else 0)
