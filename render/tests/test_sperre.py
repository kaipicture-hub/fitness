#!/usr/bin/env python3
"""Pose-Gate (Requisit-Batch Hantelachse 27.12.2026): normen.json `posen_abgenommen` (id -> "angenommen Opus …") und
`gesperrt` (id -> Grund, gilt vor der Abnahme).  Nur einzeln abgenommene, nicht gesperrte Posen werden kompiliert/ausgeliefert.

    python3 render/tests/test_sperre.py

Nachweis (alles in einem Temp-Projekt, das Repo wird nicht beschrieben):
  1. pose3d --compile-all: gesperrte (auch wenn abgenommen) und nicht abgenommene Posen bekommen keine kompilierte Datei
     (veraltete werden entfernt), abgenommene werden kompiliert.
  2. pose3d --compile <gesperrt|nicht abgenommen>: Exit 1, keine Datei.
  3. content_build: kompilierte Datei einer gesperrten oder nicht abgenommenen Pose -> BuildFehler (nie ausliefern).
  4. Repo-Stand: jede Datei in data/poses_kompiliert ist abgenommen und nicht gesperrt.
"""
import importlib.util, json, os, shutil, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
RENDER = os.path.dirname(HERE)
ROOT = os.path.dirname(RENDER)
sys.path.insert(0, RENDER)
import pose3d as P  # noqa: E402

FREI, GESPERRT, OFFEN = "kh-curl", "hammercurl", "kh-hip-thrust"
fehler = []


def ok(bed, text):
    print(("ok    " if bed else "FEHLT ") + text)
    if not bed:
        fehler.append(text)


def main_mit(argv):
    alt = sys.argv
    sys.argv = ["pose3d.py"] + argv
    try:
        P.main()
    except SystemExit as e:
        return e.code or 0
    finally:
        sys.argv = alt
    return 0


tmp = tempfile.mkdtemp(prefix="sperre_")
try:
    proj = os.path.join(tmp, "proj")
    os.makedirs(os.path.join(proj, "data", "poses"))
    shutil.copy(os.path.join(ROOT, "data", "exercises.json"), os.path.join(proj, "data", "exercises.json"))
    normen = json.load(open(os.path.join(ROOT, "data", "poses", "normen.json"), encoding="utf-8"))
    normen["gesperrt"] = {GESPERRT: "Test"}
    normen["posen_abgenommen"] = {FREI: "angenommen Opus Test", GESPERRT: "angenommen Opus Test"}
    json.dump(normen, open(os.path.join(proj, "data", "poses", "normen.json"), "w", encoding="utf-8"), ensure_ascii=False)
    for pid in (FREI, GESPERRT, OFFEN):
        shutil.copy(os.path.join(ROOT, "data", "poses", pid + ".json"), os.path.join(proj, "data", "poses", pid + ".json"))
    komp = os.path.join(tmp, "komp")
    os.makedirs(komp)
    for pid in (GESPERRT, OFFEN):
        open(os.path.join(komp, pid + ".json"), "w").write("{}")      # veraltete Dateien
    P.PROJECT, P.COMPILED, P.export_assets = proj, komp, (lambda: None)

    ok(P.gesperrte_posen() == {GESPERRT: "Test"}, "gesperrte_posen liest normen.json")
    main_mit(["--compile-all"])
    ok(os.path.exists(os.path.join(komp, FREI + ".json")), "--compile-all kompiliert ungesperrte Pose")
    ok(not os.path.exists(os.path.join(komp, GESPERRT + ".json")), "--compile-all: gesperrte Pose ohne Datei (veraltete entfernt)")
    ok(not os.path.exists(os.path.join(komp, OFFEN + ".json")), "--compile-all: nicht abgenommene Pose ohne Datei (veraltete entfernt)")
    for pid in (GESPERRT, OFFEN):
        rc = main_mit(["--compile", pid])
        ok(rc == 1 and not os.path.exists(os.path.join(komp, pid + ".json")), f"--compile {pid}: Exit 1, keine Datei")

    spec = importlib.util.spec_from_file_location("content_build", os.path.join(ROOT, "tools", "content_build.py"))
    CB = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(CB)
    ok(CB.gesperrt_pruefen(normen, komp) == {GESPERRT: "Test"}, "content_build: ohne Datei durch")
    open(os.path.join(komp, GESPERRT + ".json"), "w").write("{}")
    try:
        CB.gesperrt_pruefen(normen, komp)
        ok(False, "content_build: gesperrt + Datei -> BuildFehler")
    except CB.BuildFehler:
        ok(True, "content_build: gesperrt + Datei -> BuildFehler")
    os.remove(os.path.join(komp, GESPERRT + ".json"))
    open(os.path.join(komp, OFFEN + ".json"), "w").write("{}")
    try:
        CB.gesperrt_pruefen(normen, komp)
        ok(False, "content_build: nicht abgenommen + Datei -> BuildFehler")
    except CB.BuildFehler as e:
        ok("Einzelabnahme" in str(e), "content_build: nicht abgenommen + Datei -> BuildFehler")
    open(os.path.join(komp, GESPERRT + ".json"), "w").write("{}")
    # posen_sammeln ruft die Prüfung auf (Temp-DATA)
    CB.DATA = os.path.join(proj, "data")
    shutil.copytree(komp, os.path.join(proj, "data", "poses_kompiliert"))
    try:
        CB.posen_sammeln({FREI: {}, GESPERRT: {}})
        ok(False, "content_build.posen_sammeln bricht bei gesperrter Pose ab")
    except CB.BuildFehler as e:
        ok("gesperrt" in str(e), "content_build.posen_sammeln bricht bei gesperrter Pose ab")
finally:
    shutil.rmtree(tmp)

nr = json.load(open(os.path.join(ROOT, "data", "poses", "normen.json"), encoding="utf-8"))
echt = nr.get("gesperrt") or {}
abg = {k for k, v in (nr.get("posen_abgenommen") or {}).items() if str(v).startswith("angenommen")}
vorh = {f[:-5] for f in os.listdir(os.path.join(ROOT, "data", "poses_kompiliert")) if f.endswith(".json")}
ok(not (vorh & set(echt)), f"Repo: gesperrte Posen {sorted(echt)} ohne kompilierte Datei")
ok(not (vorh - abg), f"Repo: alle {len(vorh)} kompilierten Posen einzeln abgenommen (ohne: {sorted(vorh - abg)})")
print("GRUEN" if not fehler else f"ROT: {len(fehler)}")
sys.exit(1 if fehler else 0)
