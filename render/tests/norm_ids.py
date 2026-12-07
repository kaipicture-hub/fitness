#!/usr/bin/env python3
"""Norm-ids je Familie/Muster auflisten (fuer 'ersetzt' in Anpassungen, Auflage A6).

    python3 render/tests/norm_ids.py [familie ...]
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import posecheck as C  # noqa: E402

N = C.load_normen()
wanted = set(sys.argv[1:])
for kind in ("muster", "familien"):
    for name, v in N.get(kind, {}).items():
        if wanted and name not in wanted:
            continue
        print(f"## {kind[:-1] if kind == 'muster' else 'familie'}: {name}")
        for m in v.get("pruefungen", []):
            print(f"  {C.norm_id(m):55s} {m.get('text', '')}")
