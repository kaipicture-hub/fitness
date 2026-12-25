"""Prüft data/muscles.json (Agent 2). Aufruf: python3 tools/muskel_check.py  -> Exit 0 = fehlerfrei.
Prüft: IDs (SPEC/muscle_names.json), Anzahlen, Überschneidung, art, Pflichtfelder, Vollständigkeit,
Kategorie-Regel (erster Hauptmuskel passt zur Kategorie wie in merge.py), Familienkonsistenz,
Dehnung/Cardio-Zuordnung; meldet Abweichungen zu muscles_hint (müssen begründet sein)."""
import json, os, sys, collections
P = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda f: json.load(open(f'{P}/{f}', encoding='utf-8'))
ex = {e['id']: e for e in J('data/exercises.json')}
mus = J('data/muscles.json'); names = J('data/muscle_names.json'); voc = J('data/vokabular.json')
MIDS = set(names); ARTEN = {'kraft', 'dehnung', 'cardio', 'stabilisation'}
K2M = voc['kategorie_nach_muskel']; FREI = set(voc['kategorie_frei'])
# Familien, die bewusst gemischte Bewegungen bündeln (Hauptmuskeln dürfen sich unterscheiden, kein gemeinsamer Hauptmuskel nötig)
GEMISCHT = set('''bws-rotation arm-dehnung beinpendel bergsteiger boxen burpee einbeinstand faszienrolle fuss-stabilisation gangschule gehen haengen
hampelmann hueft-mobilisation inchworm knie-zur-brust kniebeuge-misch kriechen laufen-stelle schulter-mobilisation schwimmen
sprung sprunggelenk-mobilisation tragen umsetzen weltbeste-dehnung y-heben knie-streckung-reha radfahren plank scheibenwischer
seitlicher-ausfallschritt atmung ab-rollout step-down step-up crunch sit-up kreuzheben hackenschmidt rdl hyperextension beinbeuger-boden'''.split())
E=[]; W=[]; I=[]
def err(m): E.append(m)
def warn(m): W.append(m)
if set(mus) != set(ex): err(f'ID-Menge abweichend: fehlt {sorted(set(ex)-set(mus))[:5]}, zuviel {sorted(set(mus)-set(ex))[:5]}')
n_aend = 0; abw = collections.Counter(); arten = collections.Counter()
for i, m in mus.items():
    e = ex.get(i)
    if not e: continue
    p, s = m.get('primary'), m.get('secondary')
    if not isinstance(p, list) or not isinstance(s, list): err(f'{i}: primary/secondary keine Listen'); continue
    for x in p + s:
        if x not in MIDS: err(f'{i}: unbekannte Muskel-ID {x}')
    if len(set(p)) != len(p) or len(set(s)) != len(s): err(f'{i}: doppelte Einträge')
    if set(p) & set(s): err(f'{i}: Muskel in Haupt und Neben: {set(p)&set(s)}')
    if not 1 <= len(p) <= 3: err(f'{i}: {len(p)} Hauptmuskeln (1–3 erlaubt)')
    if len(s) > 5: err(f'{i}: {len(s)} Nebenmuskeln (max. 5)')
    if len(s) > 4: warn(f'{i}: 5 Nebenmuskeln')
    if m.get('art') not in ARTEN: err(f'{i}: art {m.get("art")}'); 
    arten[m.get('art')] += 1
    if not isinstance(m.get('geaendert'), bool): err(f'{i}: geaendert muss bool sein')
    # Kategorie-Regel (wie merge.py)
    if e['category'] not in FREI and e['typ'] != 'balance' and e['category'] not in {c for c, ms in K2M.items() if p and p[0] in ms}:
        err(f'{i}: Kategorie {e["category"]} passt nicht zum ersten Hauptmuskel {p[0] if p else "?"}')
    if e['category'] not in FREI and e['typ'] != 'balance' and not any(x in K2M.get(e['category'], []) for x in p):
        err(f'{i}: kein Hauptmuskel passt zur Kategorie {e["category"]}')
    # art-Regeln
    if e['muskel_rolle'] == 'dehnung' and m.get('art') != 'dehnung': err(f'{i}: muskel_rolle dehnung, art {m.get("art")}')
    if e['muskel_rolle'] != 'dehnung' and m.get('art') == 'dehnung': err(f'{i}: art dehnung ohne muskel_rolle dehnung')
    if e['typ'] in ('cardio', 'hiit') and m.get('art') != 'cardio': err(f'{i}: typ {e["typ"]}, art {m.get("art")}')
    # Dehnung: mitgedehnte Nebenmuskeln
    if m.get('art') == 'dehnung' and s:
        gd = m.get('gedehnt')
        if not isinstance(gd, list) or not set(gd) <= set(s): err(f'{i}: gedehnt fehlt oder ist keine Teilmenge der Nebenmuskeln: {gd}')
        elif set(gd) != set(e['muscles_hint'].get('gedehnt', [])): err(f'{i}: gedehnt weicht von data/parts ab')
    elif 'gedehnt' in m: err(f'{i}: gedehnt ohne Dehnung/Nebenmuskeln')
    # Abweichung zum Hint
    h = e['muscles_hint']; diff = (p != h['primary'] or s != h['secondary'])
    if diff != bool(m.get('geaendert')): err(f'{i}: geaendert={m.get("geaendert")} passt nicht zum Vergleich mit muscles_hint')
    if diff:
        n_aend += 1
        if not m.get('grund'): err(f'{i}: geändert ohne grund')
        if set(p) != set(h['primary']): abw['Hauptmuskel'] += 1
        if set(s) != set(h['secondary']): abw['Nebenmuskel'] += 1
    elif m.get('grund'): warn(f'{i}: grund ohne Änderung')
    if len(p) == 0 or (e['typ'] == 'kraft' and e['mechanik'] == 'isolation' and len(p) > 2): warn(f'{i}: Isolation mit {len(p)} Hauptmuskeln')
# Familienkonsistenz
fam = collections.defaultdict(list)
for i, e in ex.items(): fam[e['familie']].append(i)
for f, ids in sorted(fam.items()):
    if len(ids) < 2 or f in GEMISCHT: continue
    common = set.intersection(*[set(mus[i]['primary']) for i in ids])
    if not common: err(f'Familie {f}: kein gemeinsamer Hauptmuskel {[(i, mus[i]["primary"]) for i in ids]}')
    allp = collections.Counter(m for i in ids for m in mus[i]['primary'])
    for i in ids:
        if mus[i]['primary'][0] not in {m for m, c in allp.items() if c >= len(ids)/2}:
            warn(f'Familie {f}: {i} weicht im ersten Hauptmuskel ab ({mus[i]["primary"]})')
I.append(f'{len(mus)} Übungen, {n_aend} geändert gegenüber muscles_hint; art: {dict(arten)}; Abweichungsart: {dict(abw)}')
for g in (E, W, I): pass
print('\n'.join(['INFO  ' + x for x in I] + ['WARN  ' + x for x in W] + ['FEHLER ' + x for x in E]))
print(f'\n{len(E)} Fehler, {len(W)} Warnungen'); sys.exit(1 if E else 0)
