"""Erzeugt data/muscles.json aus exercises.json (muscles_hint) + fachlichen Korrekturen.
Aufruf: python3 tools/muskel_build.py   (schreibt nur data/muscles.json; liest exercises.json nur)."""
import json, os
P = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ex = json.load(open(f'{P}/data/exercises.json'))
A = dict(sV='schulter-vorne', sS='schulter-seite', sH='schulter-hinten', bG='bauch-gerade', bS='bauch-seitlich',
         nk='nacken-trapez', oR='oberer-ruecken', uR='unterer-ruecken', gS='gesaess-seite', ges='gesaess', hb='hueftbeuger',
         quad='quadrizeps', bb='beinbeuger', add='adduktoren', schb='schienbein', sae='saegemuskel', ua='unterarme',
         lat='latissimus', bod='beckenboden', fuss='fussmuskeln', brust='brust', bizeps='bizeps', trizeps='trizeps', waden='waden',
         rma='rotatorenmanschette-aussen', rmi='rotatorenmanschette-innen', hr='hueftrotatoren', bt='bauch-tief', zw='zwerchfell',
         hals='halsbeuger', wb='wadenbeinmuskeln')
def L(s): return [A[x] for x in s.split(',') if x]

# id: (primary|None, secondary|None, Grund)   -- None = Hint beibehalten
OV = {}
def o(ids, p, s, grund):
    for i in ids.split():
        OV[i] = (L(p) if p is not None else None, L(s) if s is not None else None, grund)

# Schrägbank / Füße erhöht: Gewichtung nach oben/vorn
o('kh-schraegbankdruecken lh-schraegbankdruecken mp-schraegbankdruecken', 'brust,sV', 'trizeps', 'Schrägbank: vordere Schulter gleichwertig zur Brust')
o('liegestuetz-fuesse-erhoeht', 'brust,sV', 'trizeps,bG', 'Füße erhöht: Last verlagert zur vorderen Schulter')
# Floor Press: Trizeps stärker
o('kh-bodendruecken', 'brust,trizeps', 'sV', 'Bodendrücken: verkürzter Weg, Trizeps gleichwertig')
o('kb-bodendruecken', 'brust,trizeps', 'sV,bS', 'Bodendrücken: verkürzter Weg, Trizeps gleichwertig')
# Enger Griff
o('kh-bankdruecken-eng lh-bankdruecken-eng mp-bankdruecken-eng', 'trizeps,brust', 'sV', 'Enger Griff: Trizeps und Brust beide Hauptmuskel')
# Dips
o('dips-brust', 'brust,trizeps', 'sV', 'Dips: Brust und Trizeps beide Hauptmuskel (wie Assistiert/Ringe)')
# Klimmzug mit Absprung
o('klimmzug-springend', None, 'bizeps,oR,ua', 'Beinabdruck ist kein relevanter Synergist')
o('renegade-row', None, 'bizeps,bG,bS,trizeps', 'Stabilisatoren auf 4 gekürzt')
o('trx-power-pull', 'oR,lat', 'bizeps,sH,bS', 'Rückenzug; Bauch seitlich nur Stabilisator')
o('hyperextension-ball', 'uR,ges', 'bb', 'wie Hyperextension (gleiche Familie)')
o('liegestuetz-diamant', 'trizeps,brust', 'sV', 'Diamant-Liegestütz: Brust bleibt Hauptmuskel (Familie), Trizeps zuerst')
o('kh-sumo-kniebeuge', 'quad,add,ges', '', 'Reihenfolge wie Sumo-Kniebeuge (Körpergewicht)')
# Schulter
o('kh-y-heben-schraegbank trx-y-heben kabel-y-heben', 'sS,oR', 'sH,nk', 'Y-Heben: unterer Trapez (oberer Rücken) trägt die Bewegung, nicht der Nacken')
o('kh-aussenrotation-seitlage kabel-aussenrotation band-aussenrotation', 'rma,sH', 'oR', 'Außenrotation: Außenrotatoren der Rotatorenmanschette (Infraspinatus/Teres minor) sind Hauptmuskel, hintere Schulter und Rückenmitte helfen')
o('kabel-innenrotation band-innenrotation', 'rmi,sV', 'brust,lat', 'Innenrotation: Subscapularis (Rotatorenmanschette innen) ist Hauptmuskel, Brust/Latissimus als Synergisten')
o('kh-cuban-press', 'rma,sH', 'oR,sS,sV', 'Cuban Press: Außenrotatoren der Rotatorenmanschette sind Hauptarbeit')
o('seitheben-isometrisch-wand', None, 'nk', 'Isometrie: Nacken als Mitspieler ergänzt')
o('kabel-rudern-einarmig', None, 'bizeps,sH,bS', 'wie die übrigen einarmigen Ruderübungen (Familie rudern): hintere Schulter als Nebenmuskel ergänzt')
# Neue Muskel-IDs (Runde 5, nur wo der Muskel gezielt arbeitet oder gedehnt wird)
o('taube figur-vier-dehnung gesaess-dehnung-sitzend', 'ges,hr', 'gS', 'Dehnung der tiefen Hüftrotatoren (Piriformis) neben dem Gesäß; Familie gesaess-dehnung einheitlich')
o('90-90-hueftwechsel', 'ges,hr', 'gS,add,hb', 'Hüftwechsel: Außen-/Innenrotation, Hüftrotatoren und Gesäß werden gedehnt')
o('stomach-vacuum', 'bt', 'bS,zw,bod', 'Vakuum: Querer Bauchmuskel ist Hauptmuskel, Zwerchfell hebt mit; ersetzt Näherung über schräge Bauchmuskeln')
o('zwerchfellatmung', 'zw', 'bt,bS,bod', 'Zwerchfellatmung: Zwerchfell ist Hauptmuskel, querer Bauchmuskel spannt gegen')
o('beckenboden-training', None, 'bt', 'Beckenbodentraining: querer Bauchmuskel spannt mit (ersetzt schräge Bauchmuskeln)')
o('kinn-einziehen', 'hals,nk', 'oR', 'Kinn einziehen: tiefe Halsbeuger arbeiten, Nackenstrecker werden gedehnt (nicht oberer Trapez als Hauptmuskel)')
o('band-eversion', 'wb', 'waden', 'Eversion: Wadenbeinmuskeln (Peroneus) statt Schienbeinmuskel (Tibialis anterior ist Inversor)')
# Curl-Familie einheitlich
o('konzentrationscurl spider-curl kh-scottcurl sz-scottcurl bayesian-curl bizeps-maschine', None, 'ua', 'Curl-Familie: Unterarm als Synergist einheitlich')
o('bizepscurl-selbstwiderstand', None, 'ua', 'Unterarm statt Trizeps (Trizeps ist hier nur Gegenspieler)')
o('trx-bizepscurl', None, 'ua,bG', 'Curl-Familie: Unterarm ergänzt')
o('kh-scottcurl-schraegbank', None, 'ua', '')
# Bauch / Rumpf
o('kb-around-the-world', 'bS', 'bG,ua,sV', 'Anti-Rotation: seitliche Bauchmuskeln, Unterarm nur Griff')
# Beine
o('kh-frontkniebeuge kb-frontkniebeuge', 'quad', 'ges,bG,oR', 'Frontkniebeuge: Quadrizeps dominant (wie Langhantel-Variante)')
o('wadenheben-gebeugt', None, '', 'Soleus-Heben: Quadrizeps kein Synergist')
# Ganzkörper
o('lh-hang-power-clean', 'ges,bb,nk', 'quad,ua', 'wie Power Clean (gleiche Familie)')
o('kh-thruster kb-thruster lh-thruster landmine-kniebeuge-press wall-balls', 'quad,ges,sV', 'trizeps,bG', 'Thruster: Gesäß ist Hauptantrieb der Kniebeuge')
# Cardio
o('burpee', None, 'ges,sV,trizeps,bG', 'Nebenmuskeln auf 4 gekürzt (Waden nur Sprung)')
o('rudergeraet', None, 'ges,bb,oR,bizeps', 'Nebenmuskeln auf 4 gekürzt')
o('hampelmann', 'sS,gS', 'waden,quad', 'wie Step Jack (gleiche Familie)')
# Mobilität / Dehnung
o('open-book', 'brust,bS', 'oR', 'Dehnung: gedehnt werden Brust und seitliche Rumpfmuskeln')
o('thread-the-needle', 'oR,sH', 'bS', 'Dehnung: hintere Schulter und oberer Rücken')
o('sleeper-stretch', 'sH,rma', '', 'Dehnung: hintere Schulter und Außenrotatoren der Rotatorenmanschette werden gedehnt')
o('schulter-dislokation', 'brust,sV', 'sH,oR', 'Dehnung/Mobilität: Brust und vordere Schulter werden gedehnt')

ADD = {}
def zus(ids, mid, grund):
    for i in ids.split(): ADD[i] = (A[mid], grund)
zus('face-pull band-face-pull trx-face-pull', 'rma', 'Face Pull: Außenrotatoren der Rotatorenmanschette arbeiten mit')
zus('clamshell clamshell-miniband seitstuetz-clamshell hip-airplane hueft-cars', 'hr', 'Hüftaußenrotation: Hüftrotatoren arbeiten mit')
zus('nacken-isometrie', 'hals', 'Nackenisometrie nach vorn: Halsbeuger arbeiten mit')
zus('fusskreisen', 'wb', 'Fußkreisen: Wadenbeinmuskeln bewegen den Fuß nach außen')
for _i in list(OV) + list(ADD):
    assert _i in {e['id'] for e in ex}, _i
# ---- art ----
def art(e):
    if e['muskel_rolle'] == 'dehnung': return 'dehnung'
    if e['typ'] in ('cardio', 'hiit') or e['tracking'] == 'zeit_cardio': return 'cardio'
    if e['typ'] == 'balance' or e['tracking'] == 'zeit' or 'isometr' in e['id'] or e['id'] in STAB: return 'stabilisation'
    return 'kraft'
STAB = set('pallof-press pallof-press-band dead-bug bird-dog'.split())

if __name__ == '__main__':
    out = {}
    for e in ex:
        h = e['muscles_hint']; p, s, g = OV.get(e['id'], (None, None, ''))
        P_ = list(p if p is not None else h['primary']); S_ = list(s if s is not None else h['secondary'])
        if e['id'] in ADD and ADD[e['id']][0] not in S_ + P_: S_.append(ADD[e['id']][0])
        S_ = [m for m in S_ if m not in P_]
        if e['id'] in ADD and not g: g = ADD[e['id']][1]
        ch = (P_ != h['primary'] or S_ != h['secondary'])
        r = {'primary': P_, 'secondary': S_, 'art': art(e), 'geaendert': ch}
        if ch: r['grund'] = g or 'Familienkonsistenz'
        # Dehnung mit Nebenmuskeln: ausdrücklich festlegen, welche davon mitgedehnt werden (auch „keiner“ = [])
        gd = h.get('gedehnt')
        if r['art'] == 'dehnung' and S_:
            assert gd is not None, f"{e['id']}: muscles_hint.gedehnt fehlt (data/parts)"
            assert set(gd) <= set(S_), f"{e['id']}: gedehnt {gd} nicht in den Nebenmuskeln {S_}"
            r['gedehnt'] = [m for m in S_ if m in gd]
        else:
            assert not gd, f"{e['id']}: gedehnt ohne Dehnung/Nebenmuskeln"
        out[e['id']] = r
    json.dump(out, open(f'{P}/data/muscles.json', 'w'), ensure_ascii=False, indent=1)
    print(len(out), 'geschrieben;', sum(v['geaendert'] for v in out.values()), 'geändert')
