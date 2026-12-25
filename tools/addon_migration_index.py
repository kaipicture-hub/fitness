#!/usr/bin/env python3
"""Erzeugt addon/fitsync/migration_index.json (Zuordnungsgrundlage v0.3 -> v1) aus dist/content und tools/migration.

Aufruf: python3 tools/addon_migration_index.py [--pruefen]
Die Zuordnung der 43 kuratierten v0.3-Übungen steht in KURATIERT (handgepflegt, Opus-Prüfung); der Rest läuft zur Laufzeit
über wger_id und normalisierte Namen/Aliasse (fitsync/migration.py).
"""
import json, os, re, sys, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUS = os.path.join(ROOT, "addon", "fitsync", "migration_index.json")
ALT_KATALOG = os.environ.get("FITNESS_ALT_KATALOG")  # optional: Pfad zu app/katalog.json des alten Add-ons (nur lesen)

# alter kuratierter Name (v0.3) -> neue Katalog-ID; Lücken meldet das Skript.
KURATIERT = json.load(open(os.path.join(ROOT, "tools", "migration", "kuratiert_v03.json"), encoding="utf-8"))["zuordnung"]


def norm(s):
    s = unicodedata.normalize("NFKD", (s or "").lower().replace("ß", "ss"))
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def bauen():
    kat = json.load(open(os.path.join(ROOT, "dist", "content", "katalog.json"), encoding="utf-8"))
    man = json.load(open(os.path.join(ROOT, "dist", "content", "manifest.json"), encoding="utf-8"))
    eq = json.load(open(os.path.join(ROOT, "dist", "content", "equipment.json"), encoding="utf-8"))
    mu = json.load(open(os.path.join(ROOT, "dist", "content", "muskelnamen.json"), encoding="utf-8"))
    ids = {k["id"] for k in kat}
    fehl = [n for n, i in KURATIERT.items() if i is not None and i not in ids]
    if fehl:
        sys.exit("KURATIERT verweist auf unbekannte IDs: %s" % fehl)
    equipment = {}
    for e in eq:
        for n in [e["name"], e.get("kurzname")] + list(e.get("aliases") or []):
            if n:
                equipment.setdefault(norm(n), e["id"])
    muskeln = {}
    for mid, m in mu.items():
        for n in (m.get("name"), m.get("kurz")):
            if n:
                muskeln.setdefault(norm(n), mid)
    return {
        "content_version": man.get("content_version"),
        "uebungen": [{"id": k["id"], "n": k["name"], "en": k.get("name_en"), "al": k.get("aliases") or [],
                      "w": k.get("wger_id"), "t": k.get("tracking"), "typ": k.get("typ")} for k in kat],
        "kuratiert": KURATIERT, "equipment": equipment, "muskeln": muskeln,
    }


def main():
    d = bauen()
    text = json.dumps(d, ensure_ascii=False, indent=0, sort_keys=True) + "\n"
    if "--pruefen" in sys.argv:
        # content_version trägt das Baudatum und wird von der Migration nicht ausgewertet: nicht vergleichen.
        alt = json.load(open(AUS, encoding="utf-8")) if os.path.isfile(AUS) else {}
        neu = json.loads(text)
        alt.pop("content_version", None)
        neu.pop("content_version", None)
        ok = alt == neu
        print("migration_index.json aktuell" if ok else "migration_index.json VERALTET (Skript neu ausführen)")
        sys.exit(0 if ok else 1)
    open(AUS, "w", encoding="utf-8").write(text)
    print("geschrieben:", AUS, len(d["uebungen"]), "Übungen,", len(d["kuratiert"]), "kuratierte Zuordnungen")


if __name__ == "__main__":
    main()
