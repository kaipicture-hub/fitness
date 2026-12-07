"""Hilfen fuer die Pilot-Batches P1-P7 (Posen als Python-Dict bauen, schreiben, pruefen)."""
import copy, json, os, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "render"))
import pose3d as P  # noqa


def write(d, outdir=None):
    p = os.path.join(outdir or os.path.join(ROOT, "data", "poses"), d["id"] + ".json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=2)
    return p


def check(i, show_ok=False):
    r = subprocess.run([sys.executable, os.path.join(ROOT, "render", "pose3d.py"),
                        os.path.join(ROOT, "data", "poses", i + ".json"), "--check"], capture_output=True, text=True)
    out = r.stdout + r.stderr
    lines = out.splitlines()
    keep = [l for l in lines if show_ok or not l.startswith("OK")]
    print("\n".join(keep))
    return out


def report(i):
    r = subprocess.run([sys.executable, os.path.join(ROOT, "render", "pose3d.py"),
                        os.path.join(ROOT, "data", "poses", i + ".json"), "--report"], capture_output=True, text=True)
    return r.stdout + r.stderr


def fx(point, **kw):
    d = {"point": point}
    d.update(kw)
    return d


def contact_fix(extra=None, keep=False):
    return list(extra or [])


def pts(d, names, track="basis"):
    """Punktkoordinaten je Keyframe (Loesung) fuer die Geometrie-Planung."""
    ex = P.Exercise(d)
    tr = dict(ex.tracks())[track]
    out = {}
    for k in tr.kfs:
        S = tr.model.fk(k["params"])
        out[k["name"]] = {n: tuple(round(c, 1) for c in P.point(S, n)) for n in names}
    return out
