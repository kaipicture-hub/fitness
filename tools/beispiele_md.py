"""Erzeugt eine handytaugliche Stichprobe der Übungsliste als Markdown. Aufruf: python3 tools/beispiele_md.py ZIEL.md id1 id2 ..."""
import json, sys, re, os
P = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ex = {x['id']: x for x in json.load(open(f'{P}/data/exercises.json'))}
eq = {e['id']: e['kurzname'] for e in json.load(open(f'{P}/data/equipment.json'))}
mn = json.load(open(f'{P}/data/muscle_names.json'))
mname = lambda m: mn.get(m, {}).get('kurz', m)
de = lambda v: f"{v:g}".replace('.', ',')
ziel, pick = sys.argv[1], sys.argv[2:]
O = {"zuhause": "Z", "gym": "G", "unterwegs": "U"}
T = {"gewicht_wdh": "kg×Wdh", "wdh": "Wdh", "koerpergewicht_plus": "Wdh (+kg)", "assistiert": "Wdh (−kg)", "zeit": "Sek.",
     "zeit_gewicht": "Sek.×kg", "distanz_zeit": "km+Zeit", "distanz_gewicht": "m×kg", "zeit_cardio": "Dauer"}
L = [f"# Agent 1 – Stichprobe Übungsliste v2 ({len(pick)} von {len(ex)})", "",
     "Orte: **Z** zuhause · **G** Gym · **U** unterwegs (aus dem Equipment berechnet). „(+kg)“ = Zusatzgewicht optional.",
     "Das Feld `belastung` ist absichtlich noch leer; es wird im nächsten Schritt von Batch-Agenten gefüllt.", "",
     "## Überblick", "", "| Übung | Orte | Tracking | Typ |", "|---|---|---|---|"]
for p in pick:
    x = ex[p]
    L.append(f"| {x['kurzname']}{' (je Seite)' if x['unilateral'] else ''} | {''.join(O[o] for o in x['orte'])} | {T[x['tracking']]} | {x['typ']} |")
L += ["", "## Details", ""]
for p in pick:
    x = ex[p]; u = x['umgebung']; m = x['muscles_hint']; pr = x['progression']
    L.append(f"### {x['name']}")
    L.append(f"_{x['name_en']}_ · Kurzname „{x['kurzname']}“  ")
    L.append(f"`{x['id']}` · {x['category']} · Familie `{x['familie']}` · Schwierigkeit {x['schwierigkeit']} ({x['level']}) · Prio {x['prioritaet']}  ")
    L.append("Geräte: " + " + ".join(" oder ".join(eq[q] for q in g) for g in x['equipment'])
             + (f" · optional: {', '.join(eq[q] for q in x['equipment_optional'])}" if x['equipment_optional'] else "") + "  ")
    L.append(f"Umgebung: Platz {u['platz']} · {'leise' if u['leise'] else 'laut'}{' · draußen' if u['draussen'] else ''}"
             f"{' · braucht Befestigung' if u['befestigung'] else ''}  ")
    L.append(f"Hauptmuskel: {', '.join(mname(a) for a in m['primary'])}"
             + (f" · Nebenmuskel: {', '.join(mname(a) for a in m['secondary'])}" if m['secondary'] else "") + "  ")
    L.append(f"Bewegung: {', '.join(x['bewegung'])} · Muster {x['muster']}  ")
    g = []
    if x['gewicht_eingabe']: g.append(f"Eingabe {x['gewicht_eingabe']}")
    if x['stangengewicht_kg']: g.append(f"Stange {de(x['stangengewicht_kg'])} kg")
    if x['gewicht_schritt_kg']: g.append(f"Schritt {de(x['gewicht_schritt_kg'])} kg")
    if x['koerpergewicht_anteil']: g.append(f"KG-Anteil {de(x['koerpergewicht_anteil'])}")
    if x['widerstand_stufe']: g.append("Bandstufe loggen")
    g.append(f"MET {de(x['met'])}")
    if x['sek_pro_wdh']: g.append(f"{x['sek_pro_wdh']} s/Wdh")
    L.append("Tracking-Details: " + " · ".join(g) + "  ")
    if x['griff'] or x['aufsatz'] or x['griffbreite']:
        L.append("Griff: " + " · ".join(v for v in [x['griff'], x['griffbreite'], x['aufsatz']] if v) + "  ")
    if pr['vorher'] or pr['nachher']:
        L.append(f"Progression: leichter {', '.join(ex[i]['kurzname'] for i in pr['vorher']) or '–'} · "
                 f"schwerer {', '.join(ex[i]['kurzname'] for i in pr['nachher']) or '–'}  ")
    for a in x['anpassungen']:
        L.append(f"Anpassung: {a['text']} ({', '.join(f'{k} → {v}' for k, v in a['aendert'].items())})  ")
    L.append(f"Suche findet auch: {', '.join(x['aliases'])}  ")
    if x['wger_id']: L.append(f"wger #{x['wger_id']}  ")
    L.append("")
open(ziel, 'w').write("\n".join(L))
