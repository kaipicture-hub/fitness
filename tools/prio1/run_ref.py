import sys, os, importlib
sys.path.insert(0, os.path.dirname(__file__))
import core, refcheck
mods = [m for m in sys.argv[1:] if not m.startswith("-")] or ["nf_druecken"]
for m in mods:
    importlib.import_module(m)
verbose = "-v" in sys.argv
for name in core.ORDER:
    nf = core.NF[name]
    mu = core._NJ["muster"].get(nf["muster"], {}).get("pruefungen", [])
    bef, log = refcheck.run(nf, mu)
    print(f"== {name}: {len(bef)} Befunde")
    for b in bef:
        print("   ", b)
    if verbose:
        for l in log:
            print("      ", l)
