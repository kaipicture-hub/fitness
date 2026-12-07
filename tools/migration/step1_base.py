"""Schritt 1: v1-Liste + additions_R1/R2 zusammenführen, Dubletten entfernen. Ergebnis: tools/migration/base.json"""
import json, re, os
B = os.path.dirname(os.path.abspath(__file__)); P = os.path.dirname(os.path.dirname(B))
v1 = json.load(open(f"{B}/exercises_v1.json"))
a1 = json.load(open(f"{P}/out/review/additions_R1.json"))
a2 = json.load(open(f"{P}/out/review/additions_R2.json"))
# (Orakel inzwischen textfrei in knie_orakel.json; dieses Skript nicht erneut ausführen)
# R2-ID -> behaltene ID (Dubletten)
DUP = {"kh-kreuzheben": "kh-kreuzheben", "kb-kreuzheben": "kb-kreuzheben", "kabel-innenrotation": "kabel-innenrotation",
       "band-innenrotation": "band-innenrotation", "kabel-trizeps-kickback": "kabel-kickback", "kh-unterarm-rotation": "kh-unterarm-rotation",
       "trap-bar-kreuzheben": "trap-bar-kreuzheben", "reverse-nordic": "reverse-nordic", "schlitten-ziehen-rueckwaerts": "schlitten-ziehen-rueckwaerts",
       "standweitsprung": "standweitsprung", "sprints": "sprints", "wandern": "wandern", "schwimmen-brust": "brustschwimmen",
       "couch-stretch": "couch-stretch", "bws-streckung-rolle": "bws-streckung-rolle", "kinn-einziehen": "kinn-einziehen",
       "hueft-cars": "hueft-cars", "schulter-cars": "schulter-cars", "hueft-airplane": "hip-airplane", "foam-roller-waden": "faszienrolle-waden",
       "einbeinstand": "einbeinstand", "y-balance": "y-balance", "skater-spruenge": "skater-sprung",
       "einbeinstand-balancekissen": "einbeinstand-instabil", "atmung-90-90": "zwerchfellatmung", "air-bike": "airbike",
       "hampelmann-ohne-sprung": "step-jack"}
# v1-Übungen, die entfallen (zusammengeführt) -> Ziel
V1_DROP = {"lh-kniebeuge-tief": "lh-kniebeuge", "dips-stuhl": "dips-bank", "treppen-step-up": "step-up"}
R2_DROP = {"umgekehrtes-rudern-rack": "umgekehrtes-rudern"}
out, src = [], {}
for e in v1:
    if e["id"] in V1_DROP: continue
    e = dict(e); e["_src"] = "v1"; out.append(e)
for e in a1:
    e = dict(e); e["_src"] = "R1"; out.append(e)
idx = {e["id"]: e for e in out}
for e in a2:
    if e["id"] in R2_DROP: continue
    if e["id"] in DUP:
        k = idx[DUP[e["id"]]]
        if e.get("prio"): k["prio"] = min(k.get("prio", 9), e["prio"])
        for a in e.get("aliases", []):
            if a not in k["aliases"]: k["aliases"].append(a)
        continue
    if e["id"] in idx: raise SystemExit("unerwartete Dublette " + e["id"])
    e = dict(e); e["_src"] = "R2"; out.append(e); idx[e["id"]] = e
json.dump(out, open(f"{B}/base.json", "w"), ensure_ascii=False, indent=1)
json.dump({**V1_DROP, **R2_DROP, **{k: v for k, v in DUP.items() if k != v}}, open(f"{B}/id_umleitungen.json", "w"), ensure_ascii=False, indent=1)
print(len(out))
