#!/usr/bin/env python3
"""Python <-> JS gleich: Anker und Achse gehaltener Requisit-Primitive (Requisit-Batch Hantelachse, 27.12.2026).

    python3 render/tests/test_prim_achse.py [ids ...]      (Standard: hammercurl + alle Posen mit Hantel/Kabelgriff)

Je Pose, Spur und Stuetzpunkt: pose3d.prim_world (Python) gegen FitFig._primWorld (render/runtime/fitfig.js, node) fuer jedes
Primitiv mit `attach`; Abweichung <= 1e-6 cm bzw. 1e-9 (Achse).  Prueft ausserdem, dass ein Primitiv mit `frame` seine Achse
mit dem Segment dreht (hammercurl: Griff quer zum Unterarm, Winkel 90 Grad in jedem Stuetzpunkt).
"""
import json, math, os, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
RENDER = os.path.dirname(HERE)
sys.path.insert(0, RENDER)
import pose3d as P  # noqa: E402
from svgutil import PROJECT, load_json  # noqa: E402

ids = sys.argv[1:]
if not ids:
    pdir = os.path.join(PROJECT, "data", "poses")
    for fn in sorted(os.listdir(pdir)):
        if fn.endswith(".json") and not fn.startswith(("pose", "normen")):
            d = load_json(os.path.join(pdir, fn))
            if d.get("version") == 2 and any(p.get("type") in ("dumbbell", "kettlebell", "cable", "trapbar") for p in d["props"]):
                ids.append(d["id"])
assets = P.export_assets()
faelle = []      # (pid, spur, prim, params)
py = []
frame_winkel = []
for pid in ids:
    d = load_json(os.path.join(PROJECT, "data", "poses", pid + ".json"))
    comp = P.compile_exercise(d, P.ex_meta_for(pid))
    for name, sp in comp["spuren"].items():
        prims = [q for q in sp["props"] if q.get("attach")]
        for t in sp["trans"]:
            for arr in t["s"]:
                prm = dict(zip(P.PARAMS, arr))
                S = P.fk(prm)
                for q in prims:
                    c, ax = P.prim_world(S, q)
                    faelle.append({"prim": q, "s": arr})
                    py.append([list(c), list(ax) if ax else None])
                    if q.get("frame"):
                        sd = q["frame"][-1]
                        fa = P.seg_axis(f"farm_{sd}", S[f"farm_{sd}"][1])
                        frame_winkel.append(math.degrees(math.acos(min(1, abs(sum(a * b for a, b in zip(ax, fa))) / math.sqrt(sum(x * x for x in fa))))))
js = """
global.window = global; require(process.argv[2]);
var A = JSON.parse(require('fs').readFileSync(process.argv[3], 'utf8')), F = JSON.parse(require('fs').readFileSync(process.argv[4], 'utf8'));
FitFig.init(A);
var out = F.map(function (f) { var w = FitFig._primWorld(FitFig._fk(FitFig._arr2p(f.s)), f.prim); return [w.c, w.axis]; });
require('fs').writeFileSync(process.argv[5], JSON.stringify(out));
"""
with tempfile.TemporaryDirectory() as tmp:
    pa, pf, po, pj = (os.path.join(tmp, n) for n in ("a.json", "f.json", "o.json", "t.js"))
    json.dump(assets, open(pa, "w"))
    json.dump(faelle, open(pf, "w"))
    open(pj, "w").write(js)
    r = subprocess.run(["node", pj, os.path.join(RENDER, "runtime", "fitfig.js"), pa, pf, po], capture_output=True, text=True)
    if r.returncode:
        print(r.stderr[-800:])
        sys.exit(1)
    jo = json.load(open(po))
dc = max((math.dist(a[0], b[0]) for a, b in zip(py, jo)), default=0.0)
da = max((math.dist(a[1], b[1]) for a, b in zip(py, jo) if a[1] or b[1]), default=0.0)
n_frame = sum(1 for f in faelle if f["prim"].get("frame"))
ok = dc <= 1e-6 and da <= 1e-9 and len(py) == len(jo)
print(f"Posen {len(ids)}, Primitiv-Stuetzpunkte {len(py)} (davon mit frame {n_frame}): max Abweichung Anker {dc:.2e} cm, Achse {da:.2e}")
if frame_winkel:
    lo, hi = min(frame_winkel), max(frame_winkel)
    print(f"frame-Primitive: Winkel Griff-Unterarm {lo:.2f} .. {hi:.2f} Grad")
    ok &= lo >= 89.0
if "hammercurl" in ids and not n_frame:
    print("hammercurl ohne frame-Primitiv")
    ok = False
print("GRUEN" if ok else "ROT")
sys.exit(0 if ok else 1)
