#!/usr/bin/env python3
"""Baut out/review/anim_v6/ (R5: anim_v5, bis R4: anim_v3): Laufzeit-Renderer + Daten + Demo + Doppelbuehnen-Seite + Konsistenztest.

    python3 render/build_demo_v3.py             # kompiliert nicht neu, nutzt data/poses_kompiliert/
    python3 render/build_demo_v3.py --compile   # vorher pose3d --compile-all
"""
import argparse
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from svgutil import PROJECT, load_json  # noqa: E402
from musclemap import render_musclemap, muscles_for_exercise, NAMEN_VORSCHLAG, TIEF  # noqa: E402

OUT = os.path.join(PROJECT, "out", "review", "anim_v6")
IDS = ["liegestuetz", "kh-bankdruecken", "latzug-breit", "kabel-rudern-sitzend", "glute-bridge",
       "kh-rdl", "kh-seitheben", "plank", "beinpresse", "crunch"]
CAT = {"brust": "Brust", "ruecken": "Rücken", "schultern": "Schultern", "bizeps": "Bizeps", "trizeps": "Trizeps",
       "unterarme": "Unterarme", "bauch": "Bauch", "beine": "Beine", "gesaess": "Gesäß", "waden": "Waden",
       "ganzkoerper": "Ganzkörper", "cardio": "Cardio", "mobilitaet": "Mobilität"}


def meta(ex_id):
    exs = {e["id"]: e for e in load_json(os.path.join(PROJECT, "data", "exercises.json"))}
    eq = {e["id"]: e.get("kurzname") or e["name"] for e in load_json(os.path.join(PROJECT, "data", "equipment.json"))}
    e = exs[ex_id]
    groups = e.get("equipment", [])
    geraet = ", ".join(eq.get(g[0], g[0]) if isinstance(g, list) else eq.get(g, g) for g in groups)
    return {"name": e["name"], "kurzname": e.get("kurzname", e["name"]), "kategorie": CAT.get(e["category"], e["category"]),
            "geraet": geraet, "anpassungen_daten": e.get("anpassungen", [])}


def build():
    os.makedirs(OUT, exist_ok=True)
    shutil.copy(os.path.join(HERE, "runtime", "fitfig.js"), os.path.join(OUT, "fitfig.js"))
    assets = load_json(os.path.join(HERE, "runtime", "assets.json"))
    names = load_json(os.path.join(PROJECT, "data", "muscle_names.json"))
    uebungen = []
    for i in IDS:
        d = load_json(os.path.join(PROJECT, "data", "poses_kompiliert", i + ".json"))
        m = meta(i)
        uebungen.append(dict(m, id=i, data=d, muscles=muscles_for_exercise(i)))
    base_map = render_musclemap({"primary": [], "secondary": []}, base_only=True)
    names = dict({k: dict(v, vorschlag=True) for k, v in NAMEN_VORSCHLAG.items()}, **names)
    for k in TIEF:
        if k in names:
            names[k] = dict(names[k], tief=True)
    js = ("window.FF_ASSETS=" + json.dumps(assets, ensure_ascii=False, separators=(",", ":")) + ";\n"
          "window.FF_UEBUNGEN=" + json.dumps(uebungen, ensure_ascii=False, separators=(",", ":")) + ";\n"
          "window.FF_MUSKELKARTE=" + json.dumps(base_map) + ";\n"
          "window.FF_MUSKELNAMEN=" + json.dumps(names, ensure_ascii=False) + ";\n")
    with open(os.path.join(OUT, "daten.js"), "w", encoding="utf-8") as f:
        f.write(js)
    shutil.copy(os.path.join(HERE, "runtime", "demo_template.html"), os.path.join(OUT, "demo.html"))
    # Doppelbuehne fuer GIF-Aufnahme (Zeit wird von aussen gesetzt, kein Autoplay)
    with open(os.path.join(OUT, "doppel.html"), "w", encoding="utf-8") as f:
        f.write("""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#fff;font-family:Inter,Arial}#w{display:flex;gap:8px;padding:8px;width:640px;box-sizing:border-box}
#w.stacked{flex-direction:column}.s{flex:1;background:#F7F8FA;border-radius:10px;position:relative;overflow:hidden}
.s svg{display:block;width:100%;height:auto}.t{position:absolute;left:6px;top:6px;background:#111827;color:#fff;font:700 10px Inter;padding:3px 6px;border-radius:5px}
</style></head><body><div id="w"></div><script src="fitfig.js"></script><script src="daten.js"></script><script>
FitFig.init(FF_ASSETS);
var id=location.hash.slice(1), e=FF_UEBUNGEN.filter(function(x){return x.id===id})[0], w=document.getElementById('w'), svgs=[];
var ars=e.data.views.map(function(v){return v.viewbox[2]/v.viewbox[3]}), q=Math.max.apply(null,ars)/Math.min.apply(null,ars), side=q<=1.6, W=624;
if(!side) w.className='stacked';
var order=ars[0]>=ars[1]?[0,1]:[1,0];
e.data.views.forEach(function(v,i){var d=document.createElement('div');d.className='s';d.innerHTML='<span class="t">'+v.titel.toUpperCase()+'</span>';
 if(side) d.style.flex=ars[i].toFixed(3)+' 1 0'; else {d.style.order=order.indexOf(i);}
 var s=document.createElementNS('http://www.w3.org/2000/svg','svg');
 if(!side && ars[i]<Math.max.apply(null,ars)) s.style.maxHeight=Math.round(W*0.9)+'px';
 d.appendChild(s);w.appendChild(d);svgs.push(s);});
var P=new FitFig.Player(e.data,svgs,{muscles:e.muscles,ghost:false});
window.dur=P.tl.total; window.at=function(t){P.t=t;P.render();};
</script></body></html>""")
    # Konsistenztest Python-FK == JS-FK
    with open(os.path.join(OUT, "konsistenz.html"), "w", encoding="utf-8") as f:
        f.write("""<!DOCTYPE html><html><body><pre id="o"></pre><script src="fitfig.js"></script><script src="daten.js"></script><script>
FitFig.init(FF_ASSETS); var out=[], worst=0;
FF_UEBUNGEN.forEach(function(e){var T=e.data._test, S=FitFig._fk(FitFig._arr2p(T.params));
 Object.keys(T.points).forEach(function(k){var a=FitFig._point(S,k), b=T.points[k], d=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]); worst=Math.max(worst,d);
 out.push(e.id+' '+k+' Abweichung '+d.toFixed(4)+' cm');});});
out.push('MAX '+worst.toFixed(4)); document.getElementById('o').textContent=out.join('\\n'); window.worst=worst;
</script></body></html>""")
    standalone(os.path.join(PROJECT, "out", "review", "fitness_demo_v6.html"))
    print("geschrieben:", OUT)


def standalone(path):
    """Eigenstaendige Demo: fitfig.js + daten.js eingebettet, keine externen Dateien."""
    h = open(os.path.join(OUT, "demo.html"), encoding="utf-8").read()
    fj = open(os.path.join(OUT, "fitfig.js"), encoding="utf-8").read().replace("</script", "<\\/script")
    dj = open(os.path.join(OUT, "daten.js"), encoding="utf-8").read().replace("</script", "<\\/script")
    h = h.replace('<script src="fitfig.js"></script>', "<script>" + fj + "</script>", 1)
    h = h.replace('<script src="daten.js"></script>', "<script>" + dj + "</script>", 1)
    assert 'src="' not in h.split("<body>")[1].replace('src="data:', ""), "externe Datei"
    with open(path, "w", encoding="utf-8") as f:
        f.write(h)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--compile", action="store_true")
    ap.add_argument("--out", default=OUT)
    a = ap.parse_args()
    OUT = os.path.abspath(a.out)
    if a.compile:
        subprocess.run([sys.executable, os.path.join(HERE, "pose3d.py"), "--compile-all"])
    build()
