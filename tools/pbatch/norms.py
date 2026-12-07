import sys, json, os
n = json.load(open(os.path.join(os.path.dirname(__file__), "..", "..", "data", "poses", "normen.json")))
KEYS = ('min', 'max', 'punkt', 'bezug', 'segment', 'gelenk', 'ansicht', 'a', 'b', 'c')
def pr(m):
    return f"  {m['kf']:7s} {m['messung']:18s} " + " ".join(f"{k}={m[k]}" for k in KEYS if k in m) + "  | " + m['text'][:70]
for f in sys.argv[1:]:
    e = n['familien'][f]
    print('=====', f, '|', e.get('_status', '')[:30], '| umkehr_typ', e.get('umkehr_typ'), '| flug', e.get('flug'))
    mu = (e.get('_meta') or {}).get('muster')
    print('muster', mu, [m['messung']+'@'+m['kf'] for m in n['muster'].get(mu, {}).get('pruefungen', [])])
    for m in e['pruefungen']: print(pr(m))
    for k, v in e['fehler'].items():
        print(' FEHLER', k, v.get('marker'))
        for m in v['pruefungen']: print('  ' + pr(m))
    for k, v in e['anpassungen'].items():
        print(' ANP', k, 'ersetzt', v.get('ersetzt'))
        for m in v['pruefungen']: print('  ' + pr(m))
    mt = e.get('_meta', {})
    print(' ansichten', mt.get('ansichten', {}).get('haupt'), mt.get('ansichten', {}).get('zweite'), mt.get('ansichten', {}).get('pitch'), '|', mt.get('startkonvention'))
    print(' req', [r.get('typ') + ':' + str(r.get('zweck'))[:90] for r in mt.get('requisiten', [])])
