import sys, copy
import os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path.insert(0, os.path.join(ROOT, 'render'))
import pose3d as P
from svgutil import load_json
def pose(i): return load_json(os.path.join(ROOT, 'data', 'poses', f'{i}.json'))
d = pose('kh-seitheben'); d['keyframes'][1]['pose']['wrist_l'] = -88; d['keyframes'][1]['pose']['shoulder_rot_l'] = 88
e, w, _ = P.check(d, P.ex_meta_for(d['id'])); print('seitheben wrist -88 + rot 88 explizit:', 'GEFANGEN' if e else 'NICHT GEFANGEN', e[:3], w[:3])
d = pose('kh-rdl'); d['keyframes'][1]['pose']['neck'] = 6; d['keyframes'][1]['pose']['knee_l'] = 18; d['keyframes'][1]['pose']['ankle_l']=-30
d['keyframes'][1]['free'] = [f for f in d['keyframes'][1]['free'] if f!='ankle']
e, w, _ = P.check(d, P.ex_meta_for(d['id'])); print('rdl Zehenstand:', 'GEFANGEN' if e else 'NICHT GEFANGEN', e[:3], w[:3])
