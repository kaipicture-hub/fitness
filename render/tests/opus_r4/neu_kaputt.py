import sys, copy
import os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path.insert(0, os.path.join(ROOT, 'render'))
import pose3d as P
from svgutil import load_json
def pose(i): return load_json(os.path.join(ROOT, 'data', 'poses', f'{i}.json'))
def t_wrist(d):   # Anschlag explizit vorgegeben
    d['keyframes'][1]['pose']['wrist_l'] = -90; return d
def t_tempo(d):   # exzentrisch/konzentrisch vertauscht + exzentrisch schneller
    d['tempo'] = [{'dauer': 0.6, 'typ': 'konzentrisch'}, {'dauer': 1.8, 'typ': 'exzentrisch'}]; return d
def t_cue(d):
    d['cues'][0]['text'] = 'Jetzt bitte ganz langsam und kontrolliert die Hanteln absenken und atmen.'; return d
def t_mirror(d):  # Seitenfehler: mirror aus, rechte Seite bleibt neutral
    d['mirror'] = False; return d
def t_bench(d):   # Bank liegt nicht unter dem Rumpf
    for p in d['props']:
        if p['type'] == 'bench': p['x'] = [40, 150]
    return d
def t_float(d):   # Fuesse schweben (Kontakte entfernt, Becken hoeher)
    for k in d['keyframes']:
        k['fix'] = [f for f in k.get('fix', []) if f.get('point') not in ('heel_l', 'ball_l')]
    d['keyframes'][0]['pose']['root'] = [0, 100]; d['keyframes'][0]['free'] = ['ankle']; return d
def t_dbattach(d):  # Hantel an falschem Punkt (Ellbogen)
    for p in d['props']:
        if p['type'] == 'dumbbell': p['attach'] = p['attach'].replace('grip', 'elbow')
    return d
def t_combo(d):   # unplausible Kombination: Knie 150 + Huefte -30 im Stand (Fersen am Gesaess), explizit vorgegeben
    d['fehler'][0]['keyframes']['unten']['pose'].update({'shoulder_rot_l': 90, 'elbow_l': 150}); return d
def t_hand_side(d): # Fehlermarker auf der rechten Koerperseite, Ansicht zeigt linke
    d['fehler'][0]['marker']['point'] = 'shoulder_blade'; return d
F = [('wrist -90 explizit', 'latzug-breit', t_wrist), ('tempo vertauscht', 'kh-bankdruecken', t_tempo),
     ('cue zu lang', 'kh-bankdruecken', t_cue), ('mirror aus', 'kh-seitheben', t_mirror),
     ('bank verschoben', 'kh-bankdruecken', t_bench), ('schwebt', 'kh-rdl', t_float),
     ('hantel am ellbogen', 'kh-seitheben', t_dbattach), ('rot 90 + elbow 150 im fehler', 'kh-rdl', t_combo)]
for name, base, fn in F:
    d = fn(copy.deepcopy(pose(base)))
    try:
        e, w, _ = P.check(d, P.ex_meta_for(d['id']))
    except Exception as ex:
        print(f'{name:32s} EXCEPTION {type(ex).__name__}: {ex}'); continue
    print(f"{name:32s} {'GEFANGEN' if e else 'NICHT GEFANGEN'}  err={len(e)} warn={len(w)}")
    for x in (e[:2] + w[:2]): print('      ', x[:140])
