#!/usr/bin/env python3
"""Prüft data/vorlagen.json gegen Katalog + Equipment: IDs, Equipment je Vorlage (ODER-Gruppen, „ersetzt“), Ort,
Tracking (Wdh/Zeit), Hotel-Tauglichkeit, Blockgruppen. Exit 1 bei Fehlern."""
import json, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = lambda n: json.load(open(os.path.join(ROOT, "data", n), encoding="utf-8"))
kat = {x["id"]: x for x in D("exercises.json")}
eq = {e["id"]: e for e in D("equipment.json")}
vorl = D("vorlagen.json")["vorlagen"]
ZEIT = {"zeit", "zeit_cardio", "zeit_gewicht"}
WDH = {"wdh", "gewicht_wdh", "koerpergewicht_plus", "assistiert"}

def expand(have):
    h = set(have); ch = True
    while ch:
        ch = False
        for i in list(h):
            for r in eq.get(i, {}).get("ersetzt", []):
                if r not in h: h.add(r); ch = True
    return h

fehler = []
ids = set()
for v in vorl:
    vid = v["id"]
    if vid in ids: fehler.append(f"{vid}: doppelte Vorlagen-ID")
    ids.add(vid)
    for g in v["equipment"]:
        if g not in eq: fehler.append(f"{vid}: unbekanntes Equipment {g}")
    have = expand([i for i, e in eq.items() if e.get("standard_vorhanden")] + v["equipment"])
    gebraucht = set()
    if not v["einheiten"]: fehler.append(f"{vid}: keine Einheiten")
    for ein in v["einheiten"]:
        s = f"{vid}/{ein['name']}"
        if not ein["eintraege"]: fehler.append(f"{s}: leer")
        seen = set(); letzte = None; offen = set()
        for en in ein["eintraege"]:
            u = en["uebung_id"]; x = kat.get(u)
            if not x: fehler.append(f"{s}: Übung {u} nicht im Katalog"); continue
            if x.get("entfernt"): fehler.append(f"{s}: {u} entfernt")
            if u in seen: fehler.append(f"{s}: {u} doppelt in der Einheit")
            seen.add(u)
            for grp in x["equipment"]:
                if not any(q in have for q in grp): fehler.append(f"{s}: {u} braucht {grp}, Vorlage liefert es nicht")
                else:
                    for q in grp:
                        if q in v["equipment"]: gebraucht.add(q)
            if v["ort"] not in x["orte"]: fehler.append(f"{s}: {u} nicht am Ort {v['ort']} ({x['orte']})")
            if v["ort"] == "unterwegs":
                um = x["umgebung"]
                if not (um["platz"] == "klein" and um["leise"] and not um["draussen"]): fehler.append(f"{s}: {u} nicht hotel-tauglich")
            tr = x["tracking"]
            hat_z, hat_w = "zeit_s" in en, "wdh_min" in en
            if tr in ZEIT and not hat_z: fehler.append(f"{s}: {u} Tracking {tr} braucht zeit_s")
            if tr in WDH and not hat_w: fehler.append(f"{s}: {u} Tracking {tr} braucht Wdh")
            if tr not in ZEIT | WDH: fehler.append(f"{s}: {u} Tracking {tr} nicht unterstützt")
            if hat_w and en["wdh_min"] > en["wdh_max"]: fehler.append(f"{s}: {u} wdh_min > wdh_max")
            if not (1 <= en["saetze"] <= 8): fehler.append(f"{s}: {u} Satzzahl")
            b = en.get("block")
            if b:
                if b["typ"] not in ("superset", "zirkel"): fehler.append(f"{s}: {u} Blocktyp")
                gr = b["gruppe"]
                if gr != letzte and gr in offen: fehler.append(f"{s}: Gruppe {gr} nicht zusammenhängend")
                offen.add(gr)
            letzte = b["gruppe"] if b else None
        gr_count = {}
        for en in ein["eintraege"]:
            if en.get("block"): gr_count.setdefault(en["block"]["gruppe"], []).append(en)
        for gr, l in gr_count.items():
            if len(l) < 2: fehler.append(f"{s}: Gruppe {gr} hat nur eine Übung")
            if len({json.dumps(en["block"], sort_keys=True) for en in l}) != 1: fehler.append(f"{s}: Gruppe {gr} uneinheitlich")
    ueber = set(v["equipment"]) - gebraucht
    if ueber: fehler.append(f"{vid}: deklariertes Equipment ungenutzt: {sorted(ueber)}")
print(f"{len(vorl)} Vorlagen, {sum(len(e['eintraege']) for v in vorl for e in v['einheiten'])} Einträge")
for f in fehler: print("FEHLER", f)
print("OK" if not fehler else f"{len(fehler)} Fehler")
sys.exit(1 if fehler else 0)
