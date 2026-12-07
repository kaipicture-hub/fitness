#!/usr/bin/env python3
"""Datenschutz-Prüfung vor jedem Commit und in CI: keine Personennamen, lokalen Sperrlisten, Geheimnisse
oder Gesundheits-/Nutzerdaten im Repo.

Aufruf:
  python3 tools/check_repo_privat.py            # alle versionierten + neuen (nicht ignorierten) Dateien
  python3 tools/check_repo_privat.py --staged   # nur den Index (für den pre-commit-Hook)
  python3 tools/check_repo_privat.py --selbsttest

Muster-Quellen (alle optional außer den generischen):
  1. generisch (im Skript): Geheimnisse/Token, Schlüssel- und Datenbankdateien, E-Mail-Adressen, Heimpfade
  2. lokal: tools/lint_personenbezug.local.json  (Schlüssel „muster_lokal“, Regex-Liste; steht in .gitignore)
  3. CI: Umgebungsvariable FITNESS_PRIVAT_PATTERNS (aus GitHub-Secret; JSON-Liste oder ein Regex je Zeile).
     Fehlt sie (z. B. Fork-PR), laufen nur 1. und 2. – CI meldet das als Hinweis.
Ausgabe nennt nur Datei, Zeile und Musternummer – NIE den Treffertext (CI-Logs sind öffentlich).
Exit 0 = sauber, 1 = Treffer, 2 = Aufruffehler.
"""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOKAL = os.path.join(ROOT, "tools", "lint_personenbezug.local.json")
MAX_BYTES = 5_000_000

# Dateien, die nie ins Repo gehören (Pfad-Regex, auf relativen Pfad mit „/“)
VERBOTENE_DATEIEN = [
    r"(^|/)lint_personenbezug\.local\.json$",
    r"\.(jks|keystore|p12|pfx|pem|key)$",
    r"(^|/)\.env(\..*)?$",
    r"(^|/)local\.properties$",
    r"\.(db|sqlite|sqlite3|db-wal|db-shm)$",
    r"(^|/)(keystore|signing)\.properties$",
    r"(^|/)(fitness-backup|export)[^/]*\.json$",
    r"(^|/)(options|secrets)\.json$",
]
# Inhaltsmuster (Name, Regex)
GENERISCH = [
    ("GitHub-Token", r"\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}"),
    ("privater Schlüssel", r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    ("JWT/HA-Langzeit-Token", r"\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}"),
    ("Passwort-Zuweisung", r"(?i)\b(password|passwort|storePassword|keyPassword)\s*[:=]\s*[\"']?(?!\$|\{|<|null|None|env|System|\"\"|''|\s)[^\s\"',;]{6,}"),
    ("Heimverzeichnis", r"/home/(?!runner\b|user\b|app\b)[a-z][a-z0-9_-]+/|C:\\Users\\[^\\]+\\|/Users/[A-Za-z][^/\s]+/"),
]
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+")
EMAIL_ERLAUBT = re.compile(r"(@(example\.(com|org|net)|users\.noreply\.github\.com)$|^(noreply|no-reply)@(anthropic|github)\.com$)", re.I)
# Heimpfad-Treffer in diesen Dateien sind erlaubt (Beispiele/Dokumentation der Prüfung selbst)
AUSNAHMEN_PFAD = {"tools/check_repo_privat.py"}


def git(*a, **kw):
    return subprocess.run(["git", "-C", ROOT, *a], capture_output=True, **kw)


def dateiliste(staged):
    if os.path.isdir(os.path.join(ROOT, ".git")):
        if staged:
            r = git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z")
        else:
            r = git("ls-files", "-z", "--cached", "--others", "--exclude-standard")
        if r.returncode == 0:
            return sorted(p for p in r.stdout.decode("utf-8", "replace").split("\0") if p)
    if staged:
        sys.exit("kein git-Repo für --staged")
    out = []
    for d, ds, fs in os.walk(ROOT):
        ds[:] = [x for x in ds if x not in (".git", "node_modules", "__pycache__", "build", ".gradle")]
        out += [os.path.relpath(os.path.join(d, f), ROOT).replace(os.sep, "/") for f in fs]
    return sorted(out)


def lies(pfad, staged):
    if staged:
        r = git("show", ":" + pfad)
        return r.stdout if r.returncode == 0 else b""
    p = os.path.join(ROOT, pfad)
    if not os.path.isfile(p) or os.path.islink(p) or os.path.getsize(p) > MAX_BYTES:
        return b""
    with open(p, "rb") as f:
        return f.read()


def muster_laden():
    """-> (liste[(name, compiled)], quellen[str])"""
    pm, quellen = [], []
    if os.path.exists(LOKAL):
        try:
            j = json.load(open(LOKAL, encoding="utf-8"))
            for i, m in enumerate(j.get("muster_lokal", [])):
                pm.append((f"lokal#{i}", re.compile(m, re.I)))
            quellen.append(f"lokal ({len(j.get('muster_lokal', []))})")
        except (ValueError, re.error) as e:
            sys.exit(f"Fehler in {LOKAL}: {type(e).__name__}")
    env = os.environ.get("FITNESS_PRIVAT_PATTERNS", "").strip()
    if env:
        try:
            liste = json.loads(env) if env.startswith("[") else [z.strip() for z in env.splitlines() if z.strip() and not z.startswith("#")]
            for i, m in enumerate(liste):
                pm.append((f"env#{i}", re.compile(m, re.I)))
            quellen.append(f"FITNESS_PRIVAT_PATTERNS ({len(liste)})")
        except (ValueError, re.error) as e:
            sys.exit(f"FITNESS_PRIVAT_PATTERNS ungültig: {type(e).__name__}")
    return pm, quellen


def pruefe(staged=False):
    pm, quellen = muster_laden()
    gen = [(n, re.compile(r)) for n, r in GENERISCH]
    verb = [re.compile(r, re.I) for r in VERBOTENE_DATEIEN]
    treffer = []  # (pfad, zeile|0, name)
    dateien = dateiliste(staged)
    for pfad in dateien:
        for i, r in enumerate(verb):
            if r.search(pfad):
                treffer.append((pfad, 0, f"verbotene Datei#{i}"))
        for name, r in pm:  # Dateinamen gegen lokale Muster
            if r.search(pfad):
                treffer.append((pfad, 0, name + " (Dateiname)"))
        roh = lies(pfad, staged)
        if not roh or b"\0" in roh[:8192]:
            continue
        text = roh.decode("utf-8", "replace")
        for z, zeile in enumerate(text.splitlines(), 1):
            for name, r in pm:
                if r.search(zeile):
                    treffer.append((pfad, z, name))
            if pfad in AUSNAHMEN_PFAD:
                continue
            for name, r in gen:
                if r.search(zeile):
                    treffer.append((pfad, z, name))
            for m in EMAIL.finditer(zeile):
                if zeile[max(0, m.start() - 3):m.start()] == "://":
                    continue  # URL mit Userinfo (z. B. https://user@host), keine Adresse
                if not EMAIL_ERLAUBT.search(m.group(0)):
                    treffer.append((pfad, z, "E-Mail-Adresse"))
    return treffer, quellen, len(dateien)


def selbsttest():
    fehler = []
    proben = {"GitHub-Token": "ghp_" + "a" * 36, "privater Schlüssel": "-----BEGIN PRIVATE KEY-----",
              "Heimverzeichnis": "/home/jemand/x", "Passwort-Zuweisung": "password = geheim123",
              "JWT/HA-Langzeit-Token": "eyJ" + "a" * 20 + ".eyJ" + "b" * 20 + "." + "c" * 12}
    for n, r in GENERISCH:
        if not re.search(r, proben[n]):
            fehler.append(n)
    if not any(re.search(r, "a/b.jks") for r in VERBOTENE_DATEIEN):
        fehler.append("jks")
    if not EMAIL.search("a@b.de") or EMAIL_ERLAUBT.search("a@b.de") or not EMAIL_ERLAUBT.search("noreply@anthropic.com"):
        fehler.append("email")
    print("Selbsttest:", "FEHLER " + ", ".join(fehler) if fehler else "ok")
    return 1 if fehler else 0


def main(argv):
    if "--selbsttest" in argv:
        return selbsttest()
    staged = "--staged" in argv
    treffer, quellen, n = pruefe(staged)
    ci = os.environ.get("CI")
    print(f"check_repo_privat: {n} Dateien, Quellen: generisch" + "".join(", " + q for q in quellen))
    if ci and not quellen:
        print("HINWEIS: keine Namens-Sperrliste verfügbar (Secret FITNESS_PRIVAT_PATTERNS fehlt) – nur generische Muster geprüft.")
    if not ci and not quellen:
        print("HINWEIS: tools/lint_personenbezug.local.json fehlt – Namen werden nicht geprüft.")
    for pfad, z, name in treffer:
        print(f"TREFFER {pfad}{':' + str(z) if z else ''}  [{name}]")
    if treffer:
        print(f"{len(treffer)} Treffer – Commit/CI abgebrochen (Treffertext wird absichtlich nicht ausgegeben).")
        return 1
    print("sauber")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
