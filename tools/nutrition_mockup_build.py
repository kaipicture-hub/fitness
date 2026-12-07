#!/usr/bin/env python3
import json,os
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rec=json.load(open(R+"/data/nutrition/rezepte.json",encoding="utf-8"))["rezepte"]
t=open(R+"/tools/nutrition_mockup_template.html",encoding="utf-8").read()
t=t.replace("/*RECIPES*/[]",json.dumps(rec,ensure_ascii=False))
open(R+"/out/nutrition/mockup.html","w",encoding="utf-8").write(t)
