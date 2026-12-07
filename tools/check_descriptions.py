#!/usr/bin/env python3
"""Prüft data/descriptions/*.json gegen SCHEMA.md. Aufruf: python3 tools/check_descriptions.py [--ohne-posen] [datei ...] (Standard: data/descriptions/descriptions.json inkl. Vollständigkeit)"""
import json, re, sys, glob, os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ex = {e['id']: e for e in json.load(open(f'{R}/data/exercises.json'))}
bs = json.load(open(f'{R}/data/descriptions/bausteine.json'))['sicherheit']
sperr = []
for f in glob.glob(f'{R}/tools/lint_personenbezug*.json'):
    j = json.load(open(f))
    for k, v in j.items():
        if isinstance(v, list) and k.startswith('muster'): sperr += [str(x) for x in v]
VERBOT = [r'\bman\b', r'\bsollte', r'!', r'[\U0001F300-\U0001FAFF]', r'\bArthrose', r'\bKreuzband', r'\bBandscheibe', r'\bDiagnose', r'\bheilt\b', r'\bRep\b', r'\bCore\b']
fehler = []
def W(s): return len(s.split())
def err(i, m): fehler.append(f'{i}: {m}')
def texte(d):
    out = [d['kurz'], d['ausgangsposition'], d['atmung'], d['tempo'].get('text', '')]
    out += [s['text'] for s in d['schritte']] + d['cues']
    out += [f['titel'] + ' ' + f['korrektur'] for f in d['fehler']]
    for t in (d.get('tipps') or {}).values():
        if t: out.append(t['text'])
    return out

ARTEN = ('wdh', 'halten', 'intervall', 'explosiv', 'strecke', 'dauer', 'frei')
# Zeitangaben im Tempo-Text: "3 s", "20–30 s", "1–2 Min."
ZEIT = re.compile(r'(\d+)(?:\s*[–-]\s*(\d+))?\s*(s|Min\.)(?!\w)')
# eindeutige Richtungswörter (Maschinen-/Rückweg-Wörter wie „zurück“, „öffnen“, „strecken“ sind mehrdeutig und zählen nicht)
EXZ_W = re.compile(r'\b(ab|absenken|senken|runter|ablassen|nachgeben|hinunter)\b|senk|ablass', re.I)
KON_W = re.compile(r'\bhoch|ziehen|drück|heben|aufricht|werf|heranzieh', re.I)
HALT_W = re.compile(r'halt|(?<!nach )unten|(?<!nach )oben|Pause|Spannung', re.I)
def zeiten(text):
    """Liste (min, max) in Sekunden aller Zeitangaben im Text."""
    out = []
    for m in ZEIT.finditer(text):
        a = int(m.group(1)); b = int(m.group(2) or a)
        f = 60 if m.group(3).startswith('Min') else 1
        out.append((a * f, b * f))
    return out
def als_paar(v):
    if isinstance(v, bool) or v is None: return None
    if isinstance(v, int): return (v, v)
    if isinstance(v, list) and len(v) == 2 and all(isinstance(x, int) for x in v) and v[0] <= v[1]: return tuple(v)
    return None
def pruefe_tempo(i, e, t):
    a = t.get('art'); tr = e.get('tracking'); typ = e.get('typ'); text = t.get('text', '')
    if a not in ARTEN: return err(i, f'tempo.art ungültig: {a}')
    if not text.strip(): err(i, 'tempo.text leer')
    erlaubt = {'wdh': {'exz', 'halt_exz', 'kon', 'halt_kon'}, 'halten': {'halten_s', 'seiten'},
               'intervall': {'arbeit_s', 'wdh', 'pause_s', 'runden'}, 'explosiv': {'exz', 'pause_wdh_s'},
               'strecke': {'strecke_m', 'pause_s', 'gaenge'}, 'dauer': set(), 'frei': set()}[a]
    extra = set(t) - {'art', 'text'} - erlaubt
    if extra: err(i, f'tempo {a}: unzulässige Felder {sorted(extra)}')
    ist = zeiten(text)
    if a == 'halten':
        if tr not in ('zeit', 'zeit_gewicht'): err(i, 'tempo halten nur bei tracking zeit/zeit_gewicht')
        h = als_paar(t.get('halten_s'))
        if not h: err(i, 'halten_s [min, max] fehlt/ungültig')
        if t.get('seiten') not in (1, 2): err(i, 'seiten 1 oder 2')
        if h and set(ist) != {h}: err(i, f'tempo-Text {ist} passt nicht zu halten_s {h}: {text}')
    elif a == 'dauer':
        if typ != 'cardio' and tr not in ('zeit_cardio', 'distanz_zeit'): err(i, 'tempo dauer nur Cardio/zeit_cardio/distanz_zeit')
    elif a == 'wdh':
        if tr in ('zeit', 'zeit_gewicht'): err(i, 'tempo wdh bei Haltetracking: halten verwenden')
        if not all(isinstance(t.get(k), int) and t[k] >= 0 for k in ('exz', 'halt_exz', 'kon', 'halt_kon')):
            return err(i, 'tempo wdh unvollständig')
        if t['exz'] == 0 and t['kon'] == 0: err(i, 'tempo wdh ohne Bewegungsphase (exz/kon 0): explosiv/intervall/strecke/frei verwenden')
        if re.search(r'explosiv', text, re.I): err(i, f'tempo wdh mit „explosiv“: art explosiv verwenden: {text}')
        werte = [t[k] for k in ('exz', 'halt_exz', 'kon', 'halt_kon') if t[k]]
        sek = [x for x in ist if x[0] == x[1]]
        if len(sek) != len(ist) or sorted(x[0] for x in ist) != sorted(werte):
            if not (len(ist) == 1 and re.search(r'\b(je|pro)\b', text) and set(werte) == {ist[0][0]}):
                err(i, f'tempo-Text {[x[0] for x in ist]} passt nicht zu {werte} (exz,halt_exz,kon,halt_kon): {text}')
        for seg in re.split(r'[,·;]', text):
            z = zeiten(seg)
            if len(z) != 1 or z[0][0] != z[0][1]: continue
            n = z[0][0]
            if HALT_W.search(seg): ok = n in (t['halt_exz'], t['halt_kon'])
            elif EXZ_W.search(seg) and not KON_W.search(seg): ok = n == t['exz']
            elif KON_W.search(seg) and not EXZ_W.search(seg): ok = n == t['kon']
            else: continue
            if not ok: err(i, f'tempo-Segment „{seg.strip()}“ widerspricht Struktur {werte}')
    elif a == 'intervall':
        if not (typ in ('cardio', 'hiit', 'aufwaermen') or tr in ('zeit_cardio', 'distanz_zeit')): err(i, 'tempo intervall nur Cardio/HIIT')
        if 'arbeit_s' not in t and 'wdh' not in t: err(i, 'intervall: arbeit_s oder wdh nötig')
        soll = set()
        for k in ('arbeit_s', 'pause_s'):
            if k in t:
                p = als_paar(t[k])
                if not p: err(i, f'{k} ungültig')
                else: soll.add(p)
        for k in ('wdh', 'runden'):
            if k in t and not als_paar(t[k]): err(i, f'{k} ungültig')
            elif k in t:
                p = als_paar(t[k]); tok = f'{p[0]}–{p[1]}' if p[0] != p[1] else str(p[0])
                if tok not in text: err(i, f'intervall: {k} {tok} fehlt im Text: {text}')
        if set(ist) != soll: err(i, f'tempo-Text {ist} passt nicht zu {sorted(soll)}: {text}')
    elif a == 'explosiv':
        if tr in ('zeit', 'zeit_gewicht'): err(i, 'tempo explosiv nicht bei Haltetracking')
        soll = set()
        if 'exz' in t:
            if not isinstance(t['exz'], int) or t['exz'] <= 0: err(i, 'explosiv: exz positiv')
            else: soll.add((t['exz'], t['exz']))
        if 'pause_wdh_s' in t:
            p = als_paar(t['pause_wdh_s'])
            if not p: err(i, 'pause_wdh_s ungültig')
            else: soll.add(p)
        if set(ist) != soll: err(i, f'tempo-Text {ist} passt nicht zu {sorted(soll)}: {text}')
    elif a == 'strecke':
        if tr not in ('distanz_gewicht', 'distanz_zeit'): err(i, 'tempo strecke nur bei distanz-Tracking')
        sm = als_paar(t.get('strecke_m'))
        if not sm: err(i, 'strecke_m fehlt/ungültig')
        elif (f'{sm[0]}–{sm[1]} m' if sm[0] != sm[1] else f'{sm[0]} m') not in text: err(i, f'strecke_m fehlt im Text: {text}')
        soll = set()
        if 'pause_s' in t:
            p = als_paar(t['pause_s'])
            if not p: err(i, 'pause_s ungültig')
            else: soll.add(p)
        if 'gaenge' in t:
            p = als_paar(t['gaenge'])
            if not p: err(i, 'gaenge ungültig')
            elif (f'{p[0]}–{p[1]}' if p[0] != p[1] else str(p[0])) not in text: err(i, f'gaenge fehlt im Text: {text}')
        if set(ist) != soll: err(i, f'tempo-Text {ist} passt nicht zu {sorted(soll)}: {text}')
def pruefe(d):
    i = d['id']; e = ex.get(i)
    if not e: return err(i, 'ID unbekannt')
    for k in ['kurz', 'ausgangsposition', 'schritte', 'cues', 'fehler', 'atmung', 'tempo', 'sicherheit']:
        if k not in d: return err(i, f'Feld {k} fehlt')
    if W(d['kurz']) > 20: err(i, 'kurz > 20 Wörter')
    if W(d['ausgangsposition']) > 30: err(i, 'ausgangsposition > 30 Wörter')
    if not 3 <= len(d['schritte']) <= 6: err(i, 'Schritte 3–6')
    for s in d['schritte']:
        if W(s['text']) > 15: err(i, f"Schritt > 15 Wörter: {s['text']}")
    if not 2 <= len(d['cues']) <= 3: err(i, 'Cues 2–3')
    for c in d['cues']:
        if W(c) > 6: err(i, f'Cue > 6 Wörter: {c}')
    if not 2 <= len(d['fehler']) <= 3: err(i, 'Fehler 2–3')
    for f in d['fehler']:
        if W(f['titel']) > 5: err(i, f"Fehlertitel > 5: {f['titel']}")
        if W(f['korrektur']) > 15: err(i, f"Korrektur > 15: {f['korrektur']}")
    if W(d['atmung']) > 12: err(i, 'atmung > 12 Wörter')
    pruefe_tempo(i, e, d['tempo'])
    if d['sicherheit'] not in bs: err(i, 'sicherheit-Schlüssel unbekannt')
    ap = {x['id'] for x in e.get('anpassungen', [])}
    for rolle, key in (('einsteiger', 'vorher'), ('profi', 'nachher')):
        tp = (d.get('tipps') or {}).get(rolle)
        if tp:
            if W(tp['text']) > 20: err(i, f'Tipp {rolle} > 20 Wörter')
            for p in tp.get('progression', []):
                if p not in ex: err(i, f'{rolle}: Verweis {p} existiert nicht in exercises.json')
                if p not in e['progression'][key]: err(i, f'{rolle}: {p} nicht in progression.{key}')
            for p in tp.get('anpassungen', []):
                if p not in ap: err(i, f'{rolle}: Anpassung {p} unbekannt')
    for x in texte(d):
        for v in VERBOT:
            if re.search(v, x): err(i, f'verboten {v}: {x}')
        for s in sperr:
            if re.search(s, x, re.I): err(i, f'Sperrliste {s}: {x}')
    pf = f'{R}/data/poses/{i}.json'
    if os.path.exists(pf) and not OHNE_POSEN:
        p = json.load(open(pf)); kfs = [k['name'] for k in p['keyframes']]
        ph = [s.get('phase') for s in d['schritte']]
        if any(x not in kfs for x in ph if x): err(i, 'ungültige Phase')
        pz = [x for x in ph if x]
        if len(pz) > 1 and pz[-1] == pz[0] and len(set(pz)) > 1: pz = pz[:-1]  # Rückkehr zum Start erlaubt
        if pz != sorted(pz, key=kfs.index): err(i, 'Phasenreihenfolge')
        for k in kfs:
            if k not in ph: err(i, f'Keyframe {k} ohne Schritt')
        pc = [c['text'] for c in p.get('cues', [])]
        for c in pc:
            if c not in d['cues']: err(i, f'Pose-Cue fehlt: {c}')
        pids = {f['id'] for f in p.get('fehler', [])}
        got = {f.get('pose_fehler') for f in d['fehler']} - {None}
        if got - pids: err(i, f'pose_fehler ungültig {got - pids}')
        if pids - got: err(i, f'Pose-Fehler fehlen {pids - got}')
    return None
OHNE_POSEN = '--ohne-posen' in sys.argv  # Pose-Abgleich (Keyframes/Cues/Fehler) aus; er zeigt noch offene Nacharbeit an den Beschreibungen
files = [a for a in sys.argv[1:] if not a.startswith('--')] or [f'{R}/data/descriptions/descriptions.json']
n = 0; seen = set()
for f in files:
    if f.endswith('bausteine.json'): continue
    for d in json.load(open(f))['beschreibungen']:
        if d['id'] in seen: err(d['id'], 'doppelt')
        seen.add(d['id']); pruefe(d); n += 1
if any(os.path.basename(f) == 'descriptions.json' for f in files):
    fehl = set(ex) - seen; uez = seen - set(ex)
    if fehl: err('descriptions.json', f'fehlende IDs: {sorted(fehl)}')
    if uez: err('descriptions.json', f'überzählige IDs: {sorted(uez)}')
print(f'{n} Beschreibungen, {len(fehler)} Fehler'); print('\n'.join(fehler)); sys.exit(1 if fehler else 0)
