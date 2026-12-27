#!/usr/bin/env python3
"""Rig-Paket Zehengelenk + pelvis_rot (Opus-Normenrunde 3 §3a, 27.12.2026): Gelenkketten Python <-> JS und Rig-Eigenschaften.

    python3 render/tests/test_rig_gelenke.py

1. Default 0 ist bitgleich: toes_<s> == foot_<s> (Ursprung und Matrix), R0 ohne pelvis_rot unveraendert.
2. Vorzeichen: toe > 0 haelt die Zehen flach, wenn die Ferse steigt (ankle -35, toe +35 -> Zehenachse waagerecht nach vorn).
3. Drehpunkt Ballen: ball_<s> bleibt bei jeder Zehenstellung, toe/toe_tip behalten ihren Abstand zum Ballen.
4. pelvis_rot dreht das Becken um die eigene Laengsachse (Rumpfachse und root bleiben, Hueftachse dreht um genau den Winkel).
5. Python-FK == JS-FK (render/runtime/fitfig.js) fuer 400 Zufallsparameter inkl. toe/pelvis_rot: alle Punkte und
   Segmente, Abweichung <= 1e-9 cm (Plan: < 0,01 cm).  Dazu alte Kompilat-Zeilen (nur PARAMS_ALT, neue Spalten fehlen)
   -> JS rechnet fehlende Werte als 0.
6. Kompilat: Spur ohne neue Parameter -> Spalten PARAMS_ALT (byte-gleich zu vorher), mit toe -> PARAMS.
"""
import json
import math
import os
import random
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
RENDER = os.path.dirname(HERE)
sys.path.insert(0, RENDER)
import pose3d as P  # noqa: E402

fehler = []


def pruefe(ok, text):
    print(("OK   " if ok else "FEHL ") + text)
    if not ok:
        fehler.append(text)


def zufall(rng, neu=True):
    p = P.neutral()
    for q in P.PARAMS:
        lim = P.limit_of(q)
        if q.startswith("root"):
            p[q] = rng.uniform(-40, 120)
        elif lim:
            p[q] = rng.uniform(*lim)
    if not neu:
        for q in P.PARAMS_NEU:
            p[q] = 0.0
    return p


rng = random.Random(20261227)

# 1. bitgleich bei 0 ------------------------------------------------------------------------------------------
gleich = True
for _ in range(200):
    p = zufall(rng, neu=False)
    S = P.fk(p)
    alt = dict(p)
    for q in P.PARAMS_NEU:
        alt.pop(q)                  # wie ein altes Kompilat: Schluessel fehlen
    S2 = P.fk(alt)
    for sd in P.SIDES:
        gleich &= S[f"toes_{sd}"][0] == S[f"foot_{sd}"][0] and S[f"toes_{sd}"][1] == S[f"foot_{sd}"][1]
    R0 = P.chain(P._ry(p["yaw"]), P._rz(-p["trunk"]), P._rx(p["roll"]))
    gleich &= S["torso_lo"][1] == R0 and all(S[k] == S2[k] for k in S)
pruefe(gleich, "toe = pelvis_rot = 0 (oder fehlend): toes == foot, R0 unveraendert (bitgleich), 200 Zufallsposen")

# 2. Vorzeichen -----------------------------------------------------------------------------------------------
p = P.neutral()
p.update({"ankle_l": -35.0, "toe_l": 35.0})
S = P.fk(p)
ax = P.seg_axis("toes_l", S["toes_l"][1])
pruefe(abs(ax[0] - 1) < 1e-9 and abs(ax[1]) < 1e-9, f"ankle -35 / toe +35: Zehenachse {tuple(round(c, 6) for c in ax)} = waagerecht vorn")
fz = P.seg_axis("foot_l", S["foot_l"][1])
pruefe(fz[1] < -0.5, f"ankle -35: Fussachse zeigt nach unten (Ferse oben), y {fz[1]:.3f}")

# 3. Drehpunkt Ballen ----------------------------------------------------------------------------------------
ok3 = True
for _ in range(100):
    p = zufall(rng)
    a = p["toe_l"]
    S1 = P.fk(p)
    p0 = dict(p, toe_l=0.0)
    S0 = P.fk(p0)
    ok3 &= math.dist(P.point(S1, "ball_l"), P.point(S0, "ball_l")) < 1e-9
    for pn in ("toe_l", "toe_tip_l"):
        ok3 &= abs(math.dist(P.point(S1, pn), P.point(S1, "ball_l")) - math.dist(P.point(S0, pn), P.point(S0, "ball_l"))) < 1e-9
    # Winkel zwischen Fuss- und Zehenachse = toe
    w = math.degrees(math.acos(max(-1, min(1, sum(x * y for x, y in zip(P.seg_axis("foot_l", S1["foot_l"][1]),
                                                                       P.seg_axis("toes_l", S1["toes_l"][1])))))))
    ok3 &= abs(w - abs(a)) < 1e-6
pruefe(ok3, "Zehen drehen um den Ballen (ball fest, Abstaende gleich, Winkel Fuss/Zehen = |toe|), 100 Zufallsposen")

# 4. pelvis_rot -------------------------------------------------------------------------------------------------
ok4 = True
for _ in range(100):
    p = zufall(rng)
    pr = p["pelvis_rot"]
    S1 = P.fk(p)
    S0 = P.fk(dict(p, pelvis_rot=0.0))
    a1 = P.seg_axis("torso_lo", S1["torso_lo"][1])
    a0 = P.seg_axis("torso_lo", S0["torso_lo"][1])
    ok4 &= math.dist(a1, a0) < 1e-9 and S1["torso_lo"][0] == S0["torso_lo"][0]
    h1 = [x - y for x, y in zip(P.point(S1, "hip_l"), P.point(S1, "hip_r"))]
    h0 = [x - y for x, y in zip(P.point(S0, "hip_l"), P.point(S0, "hip_r"))]
    c = sum(x * y for x, y in zip(h1, h0)) / (math.hypot(*h1) * math.hypot(*h0))
    ok4 &= abs(math.degrees(math.acos(max(-1, min(1, c)))) - abs(pr)) < 1e-6
pruefe(ok4, "pelvis_rot: Rumpfachse und root fest, Hueftachse dreht um |pelvis_rot|, 100 Zufallsposen")

# 5. Python == JS ---------------------------------------------------------------------------------------------
assets = P.export_assets()
faelle = []
for i in range(400):
    p = zufall(rng, neu=(i % 4 != 0))
    cols = P.PARAMS if i % 4 else P.PARAMS_ALT          # jede 4. Zeile wie ein altes Kompilat
    faelle.append([p[q] for q in cols])
punkte = sorted(P.POINTS)
segs = sorted(P.fk(P.neutral()))
py = []
for arr in faelle:
    S = P.fk(dict(zip(P.PARAMS, arr)))
    py.append({"p": [list(P.point(S, n)) for n in punkte], "s": [[list(S[k][0]), [list(r) for r in S[k][1]]] for k in segs]})
js = """
global.window = global; require(process.argv[2]);
var fs = require('fs'), A = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')), F = JSON.parse(fs.readFileSync(process.argv[4], 'utf8'));
var N = JSON.parse(fs.readFileSync(process.argv[5], 'utf8'));
FitFig.init(A);
var out = F.map(function (arr) { var S = FitFig._fk(FitFig._arr2p(arr));
  return {p: N.p.map(function (n) { return FitFig._point(S, n); }), s: N.s.map(function (k) { return [S[k][0], S[k][1]]; })}; });
fs.writeFileSync(process.argv[6], JSON.stringify(out));
"""
with tempfile.TemporaryDirectory() as tmp:
    pa, pf, pn_, po, pj = (os.path.join(tmp, n) for n in ("a.json", "f.json", "n.json", "o.json", "t.js"))
    json.dump(assets, open(pa, "w"))
    json.dump(faelle, open(pf, "w"))
    json.dump({"p": punkte, "s": segs}, open(pn_, "w"))
    open(pj, "w").write(js)
    r = subprocess.run(["node", pj, os.path.join(RENDER, "runtime", "fitfig.js"), pa, pf, pn_, po], capture_output=True, text=True)
    if r.returncode:
        print(r.stderr[-1500:])
        sys.exit(1)
    jo = json.load(open(po))
dp = max(math.dist(a, b) for x, y in zip(py, jo) for a, b in zip(x["p"], y["p"]))
dr = max(abs(u - v) for x, y in zip(py, jo) for a, b in zip(x["s"], y["s"])
         for u, v in zip(a[0] + sum(a[1], []), b[0] + sum(b[1], [])))
nan = any(c is None or (isinstance(c, float) and math.isnan(c)) for y in jo for a in y["p"] for c in a)
pruefe(dp <= 1e-9 and dr <= 1e-9 and not nan and len(jo) == len(py),
       f"Python == JS: {len(py)} Parametersaetze (davon {len(py) // 4} alte Zeilen ohne neue Spalten), {len(punkte)} Punkte, "
       f"{len(segs)} Segmente: max Abweichung Punkte {dp:.1e} cm, Segmente {dr:.1e}")

# 6. Kompilat-Spalten -----------------------------------------------------------------------------------------
def mini(toe):
    kf = {"name": "a", "pose": {"ankle_l": -20, "toe_l": toe}, "fix": [{"point": "ball_l", "on": "floor"}], "free": ["root"]}
    return {"id": "t", "version": 2, "keyframes": [kf, dict(kf, name="b")], "views": [{"id": "s", "cam": "side"}, {"id": "f", "cam": "front"}],
            "props": [{"type": "floor"}]}


c0 = P.compile_exercise(mini(0))
c1 = P.compile_exercise(mini(20))
n0 = len(c0["spuren"]["basis"]["trans"][0]["s"][0])
n1 = len(c1["spuren"]["basis"]["trans"][0]["s"][0])
pruefe(n0 == len(P.PARAMS_ALT) and len(c0["_test"]["params"]) == n0, f"Kompilat ohne toe: {n0} Spalten (PARAMS_ALT)")
pruefe(n1 == len(P.PARAMS) and len(c1["_test"]["params"]) == n1, f"Kompilat mit toe: {n1} Spalten (PARAMS)")
pruefe(P.PARAMS[:len(P.PARAMS_ALT)] == P.PARAMS_ALT, "PARAMS_ALT ist Praefix von PARAMS (Spaltenreihenfolge alter Kompilate)")

print("GRUEN" if not fehler else f"ROT ({len(fehler)})")
sys.exit(1 if fehler else 0)
