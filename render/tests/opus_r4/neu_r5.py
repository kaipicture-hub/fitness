import sys, copy
import os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path.insert(0, os.path.join(ROOT, 'render'))
import pose3d as P
from svgutil import load_json
def pose(i): return load_json(os.path.join(ROOT, 'data', 'poses', f'{i}.json'))
def run(name, d):
    e, w, _ = P.check(d, P.ex_meta_for(d['id'])); print(f'{name:45s}', 'GEFANGEN' if e else 'NICHT GEFANGEN', e[:2], w[:2])
# 1) implizites Ersetzen ueber Keyframe-Rollen hinweg: rom-knie hat eigene spine-Norm nur an der Umkehr
d = pose('kh-rdl'); a = [x for x in d['anpassungen'] if x['id']=='rom-knie'][0]
a.setdefault('keyframes', {}).setdefault('stand', {}).setdefault('pose', {})['spine'] = 25
run('rdl rom-knie: Rundruecken im Stand (spine 25)', d)
# 2) Liegestuetz erhoeht: Brust taucht in die Bank (Brust unter Auflage)
d = pose('liegestuetz'); a = [x for x in d['anpassungen'] if x['id']=='erhoeht'][0]
a['keyframes']['unten']['fix'] = [f if f.get('point')!='chest_mid' else {'point':'chest_mid','on':{'y':44}} for f in a['keyframes']['unten']['fix']]
run('liegestuetz erhoeht: Brust auf Bankhoehe (1 cm)', d)
# 3) Liegestuetz erhoeht: Haende weit hinten auf der Bank (x 25)
d = pose('liegestuetz'); a = [x for x in d['anpassungen'] if x['id']=='erhoeht'][0]
a['keyframes']['oben']['fix'] = [f if f.get('point')!='palm_l' else {'point':'palm_l','at':[25,43,24]} for f in a['keyframes']['oben']['fix']]
run('liegestuetz erhoeht: Haende 14 cm weiter vorn', d)
# 4) wie 1), aber Umkehr ausdruecklich gerade: prueft, ob die Basisnorm spine@alle im Stand noch greift (A6-Rollen)
d = pose('kh-rdl'); a = [x for x in d['anpassungen'] if x['id']=='rom-knie'][0]
a['keyframes'].setdefault('stand', {}).setdefault('pose', {})['spine'] = 12
a['keyframes']['unten']['pose']['spine'] = 0
run('rdl rom-knie: spine 12 nur im Stand', d)
