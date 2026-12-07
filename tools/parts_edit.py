"""Hilfsfunktion: Änderungen an data/parts/*.json (Quelle) anwenden. Nutzung: from parts_edit import edit; edit({id: {feld: wert}})"""
import json, glob, os
P = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "parts")
def edit(changes, fn=None):
    done = set()
    for f in glob.glob(P + "/*.json"):
        data = json.load(open(f, encoding="utf-8")); mod = False
        for x in data:
            if x["id"] in changes:
                ch = changes[x["id"]]
                if callable(ch): ch(x)
                else: x.update(ch)
                done.add(x["id"]); mod = True
        if mod: json.dump(data, open(f, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    missing = set(changes) - done
    if missing: raise SystemExit(f"nicht gefunden: {missing}")
    return done
