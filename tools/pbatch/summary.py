import sys, os, subprocess
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
for i in sys.argv[1:]:
    o = subprocess.run([sys.executable, os.path.join(ROOT, "render", "pose3d.py"), os.path.join(ROOT, "data", "poses", i + ".json"), "--check"], capture_output=True, text=True).stdout.splitlines()
    fe = [l for l in o if l.startswith("FEHLER:")]; wa = [l for l in o if l.startswith("WARNUNG:")]; nf = [l for l in o if l.startswith("FEHL ")]
    print(f"## {i}: {len(fe)} Fehler, {len(wa)} Warnungen, {len(nf)} Normverfehlungen")
    for l in nf: print("   ", l[:170])
    for l in wa: print("   W", l[:170])
    for l in fe:
        if "Normwert verfehlt" not in l and "Basisnorm verfehlt" not in l: print("   E", l[:170])
