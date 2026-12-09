"""Hilfsskript Opus: beliebige Messung auf Spur/Keyframe einer Pose auswerten.
python3 mess.py <pose-id> '<json-norm>' [spur ...]"""
import sys, json, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'render'))
import pose3d as P, posecheck as C
from svgutil import PROJECT, load_json
pid = sys.argv[1]; m = json.loads(sys.argv[2]); want = sys.argv[3:]
d = load_json(os.path.join(PROJECT, 'data', 'poses', pid + '.json'))
ex = P.Exercise(d)
for lbl, tr in ex.tracks():
    if want and lbl not in want: continue
    for kn in C.kf_names(d, m.get('kf', 'alle'), tr):
        v = C.measure(d, tr, tr.kf(kn)['params'], m, d['views'])
        print(f"{lbl:28s} {kn:10s} {v:8.2f}")
