#!/usr/bin/env python3
"""Vorschau ueber den echten Laufzeit-Renderer (Chromium): beide Ansichten je Zeitpunkt/Spur.

    python3 render/tools/preview3d.py liegestuetz -o /tmp/x.png [--times 0 0.5] [--tracks basis fehler:x] [--kf]
"""
import argparse, json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import pose3d  # noqa
from musclemap import muscles_for_exercise  # noqa
from svgutil import PROJECT, load_json  # noqa

ap = argparse.ArgumentParser()
ap.add_argument("ids", nargs="+")
ap.add_argument("-o", "--out", required=True)
ap.add_argument("--kf", action="store_true", help="alle Keyframes statt Zeiten")
ap.add_argument("--times", nargs="*", type=float, default=None, help="Bruchteile der Wiederholung")
ap.add_argument("--tracks", nargs="*", default=None)
ap.add_argument("--still", action="store_true", help="Standbild mit Geist + Pfeil")
ap.add_argument("--w", type=int, default=300)
ap.add_argument("--dark", action="store_true")
ap.add_argument("--muscles", help='JSON {"primary":[..],"secondary":[..],"art":..} statt data/muscles.json (Darstellungstest)')
ap.add_argument("--title", default="", help="Ueberschrift ueber dem Bogen")
a = ap.parse_args()
assets = pose3d.export_assets()
exs = []
for i in a.ids:
    d = load_json(os.path.join(PROJECT, "data", "poses", i + ".json"))
    meta = pose3d.ex_meta_for(i) or {}
    try:
        mus = json.loads(a.muscles) if a.muscles else muscles_for_exercise(i)
    except KeyError:
        mus = meta.get("muscles_hint", {"primary": [], "secondary": []})
    exs.append({"ex": pose3d.compile_exercise(d), "mus": mus, "name": meta.get("kurzname", i)})
js = open(os.path.join(os.path.dirname(HERE), "runtime", "fitfig.js")).read()
cfg = {"kf": a.kf, "times": a.times, "tracks": a.tracks, "still": a.still, "w": a.w, "dark": a.dark}
html = f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body{{margin:0;font:12px Inter,Arial;background:{'#111827' if a.dark else '#fff'};color:{'#eee' if a.dark else '#111'}}}
.row{{display:flex;gap:6px;padding:4px 8px;align-items:flex-start}} .lab{{width:120px;font-weight:600}}
svg{{background:{'#1F2937' if a.dark else '#F7F8FA'};border-radius:6px}}</style></head><body><div style="font:700 15px Inter,Arial;padding:8px 8px 0">{a.title}</div><div id="o"></div>
<script>{js}</script><script>
var EXS={json.dumps(exs)}, CFG={json.dumps(cfg)};
FitFig.init({json.dumps(assets)});
var o=document.getElementById('o');
EXS.forEach(function(E){{
  var tracks=CFG.tracks||Object.keys(E.ex.spuren);
  tracks.forEach(function(tr){{
    if(!E.ex.spuren[tr]) return;
    var tmp=[document.createElementNS('http://www.w3.org/2000/svg','svg'),document.createElementNS('http://www.w3.org/2000/svg','svg')];
    var P=new FitFig.Player(E.ex,tmp,{{muscles:E.mus,theme:CFG.dark?'dark':'light'}}); P.setTrack(tr);
    var times=[];
    if(CFG.kf) times=P.phaseMarks().map(function(m){{return [m.t+1e-4,m.name]}});
    else if(CFG.still) times=[[0,'Standbild']];
    else (CFG.times||[0,0.5]).forEach(function(f){{times.push([f*P.tl.total, (f*100).toFixed(0)+'%'])}});
    times.forEach(function(tt){{
      var row=document.createElement('div'); row.className='row';
      row.innerHTML='<div class="lab">'+E.name+'<br>'+tr+'<br>'+tt[1]+'</div>';
      E.ex.views.forEach(function(v,vi){{
        var s=document.createElementNS('http://www.w3.org/2000/svg','svg'); var vb=v.viewbox;
        var h=CFG.w*vb[3]/vb[2]; if(h>CFG.w*1.25){{h=CFG.w*1.25}} s.setAttribute('width',CFG.w*vb[2]/vb[3]*h/CFG.w>CFG.w?CFG.w:h*vb[2]/vb[3]); s.setAttribute('height',h);
        row.appendChild(s);
      }});
      o.appendChild(row);
      var svgs=row.querySelectorAll('svg');
      var Q=new FitFig.Player(E.ex,[svgs[0],svgs[1]],{{muscles:E.mus,theme:CFG.dark?'dark':'light',ghost:!!CFG.still}}); Q.setTrack(tr);  // Opus Gate 8: Geist nur im Standbild, nicht in GIF-Frame t=0
      Q.t=tt[0]; Q.render();
    }});
  }});
}});
</script></body></html>"""
import tempfile  # Opus Pilot 08.12.: eindeutiger Pfad (feste Datei /tmp/preview3d.html vermischte parallele Laeufe -> falsche GIF-Frames)
_fd, tmp = tempfile.mkstemp(prefix="preview3d_", suffix=".html")
os.close(_fd)
open(tmp, "w").write(html)
r = subprocess.run(["node", os.path.join(HERE, "shot.js"), tmp, a.out, str(2 * a.w + 160), "1", "200"], capture_output=True, text=True)
print(r.stdout, r.stderr)
try:
    os.remove(tmp)
except OSError:
    pass
