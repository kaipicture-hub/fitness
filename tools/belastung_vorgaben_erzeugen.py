"""Erzeugt data/belastung_vorgaben.json aus data/exercises.json + data/factors.json (vorher: python3 data/merge.py)."""
import json, os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ex = json.load(open(os.path.join(R, "data/exercises.json"), encoding="utf-8"))
F = json.load(open(os.path.join(R, "data/factors.json"), encoding="utf-8"))
anker = {}
for f in F["faktoren"]:
    for st, ids in f["anker_ids"].items():
        for i in ids: anker.setdefault(i, {})[f["id"]] = int(st)
ref = F["referenzprofile"]["profile"]
out = {"_beschreibung": "Vorgaben je Übung für die Belastungs-Befüllung (erzeugt von tools/belastung_vorgaben_erzeugen.py). "
       "mindestwerte: Profilwert muss >= Wert sein (max(aendert)+1 aus allen Anpassungen). anker: Profilwert = Stufe. "
       "referenzprofil: gilt genau.", "uebungen": {}}
for x in ex:
    mw = {}
    for a in x["anpassungen"]:
        for k, v in a["aendert"].items(): mw[k] = max(mw.get(k, 0), v + 1)
    d = {"mindestwerte": mw}
    if x["id"] in anker: d["anker"] = anker[x["id"]]
    if x["id"] in ref: d["referenzprofil"] = ref[x["id"]]
    d.update(familie=x["familie"], muster=x["muster"], bewegung=x["bewegung"], typ=x["typ"], equipment=x["equipment"], kategorie=x["category"])
    out["uebungen"][x["id"]] = d
json.dump(out, open(os.path.join(R, "data/belastung_vorgaben.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(out["uebungen"]), "Übungen")
