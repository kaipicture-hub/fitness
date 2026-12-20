#!/usr/bin/env python3
"""Referenz-Engine für data/conditions.json (Beschwerden-System, Schema v1.1+).

Zwei Teile:
  1. erkenne(text)   – Freitext -> Beschwerden (Fachbegriffe, Umgangssprache, Tippfehler, Verneinung, Seite, Vorbelegung)
  2. bewerte_alle()  – aktive Beschwerden + Antworten -> Status je Übung (ok / vorsicht / ausblenden)

Nur Referenzlogik für Tests und Simulation (tools/ wird nie ausgeliefert). Die App implementiert dasselbe nach
data/conditions_SCHEMA.md.
"""
import functools, json, os, re, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(os.path.dirname(HERE), "data")
RANG = {"ok": 0, "vorsicht": 1, "ausblenden": 2}
NAME = {0: "ok", 1: "vorsicht", 2: "ausblenden"}
INF = 99
MAX_EINGABE = 200       # Freitext-Erkennung: Eingabe wird auf diese Zeichenzahl (Unicode-Codepoints) abgeschnitten (A4.1)
MAX_FUZZY_TOKEN = 40    # Tippfehler-Suche (dl, Kompositum-Fenster) nur für Wörter bis zu dieser Länge (A4.1)


def norm(s):
    s = s.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


@functools.lru_cache(maxsize=None)
def _norm_lex(s):
    """norm() für Lexikon-Begriffe (immer dieselben Strings, je Abschnitt neu -> zwischenspeichern; A4.1)."""
    return norm(s)


def norm_keep(s):
    """Wie norm, aber Trenner (, ; . Zeilenumbruch / + &) bleiben für die Abschnittsbildung erhalten."""
    s = s.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    s = re.sub(r"[:()\"'!?]", " ", s).replace("-", " ")
    return s


def dl(a, b, maxd):
    """Damerau-Levenshtein (OSA), bricht bei > maxd ab."""
    if abs(len(a) - len(b)) > maxd:
        return maxd + 1
    d = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in range(len(a) + 1): d[i][0] = i
    for j in range(len(b) + 1): d[0][j] = j
    for i in range(1, len(a) + 1):
        best = maxd + 1
        for j in range(1, len(b) + 1):
            c = 0 if a[i - 1] == b[j - 1] else 1
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c)
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                d[i][j] = min(d[i][j], d[i - 2][j - 2] + 1)
            best = min(best, d[i][j])
        if best > maxd:
            return maxd + 1
    return d[-1][-1]


def _innerhalb_1(a, b):
    """Exakt `dl(a, b, 1) <= 1`, aber ohne Matrix (A4.1: Kompositum-Fenster)."""
    la, lb = len(a), len(b)
    if abs(la - lb) > 1:
        return False
    m = min(la, lb)
    i = 0
    while i < m and a[i] == b[i]:
        i += 1
    if i == m:
        return True
    if la == lb:
        return a[i + 1:] == b[i + 1:] or (i + 1 < la and a[i] == b[i + 1] and a[i + 1] == b[i] and a[i + 2:] == b[i + 2:])
    return a[i + 1:] == b[i:] if la > lb else a[i:] == b[i + 1:]


def _drittel_fehlt(tok, t):
    """True, wenn kein Drittel von t in tok vorkommt -> dann kann kein Fenster mit höchstens 1 Fehler passen
    (ein Fehler berührt höchstens zwei benachbarte Zeichen, also bleibt mindestens ein Drittel intakt)."""
    n = len(t)
    a, b = n // 3, 2 * n // 3
    return not (t[:a] in tok or t[a:b] in tok or t[b:] in tok)


def laden(pfad=None):
    pfad = pfad or os.path.join(DATA, "conditions.json")
    db = json.load(open(pfad, encoding="utf-8"))
    db["_cond"] = {c["id"]: c for c in db["conditions"]}
    db["_reg"] = {r["id"]: r for r in db["regionen"]}
    return db


def lade_uebungen():
    return json.load(open(os.path.join(DATA, "exercises.json"), encoding="utf-8"))


# ----------------------------------------------------------------------------------------------------------------
# 1. Erkennung
# ----------------------------------------------------------------------------------------------------------------
SUFFIX_OK = ("schmerz", "schmerzen", "gelenk", "gelenks", "probleme", "problem", "verletzung", "beschwerden", "arthrose",
             "op", "bruch", "riss", "prothese", "tep", "schaden", "weh", "ziehen", "stechen", "entzuendung", "instabil")


def _fehler(n):
    return 2 if n >= 9 else (1 if n >= 5 else 0)


def _term_treffer(tokens, term, fuzzy, lex):
    """Alle Fundstellen (start, ende_exklusiv, fuzzy_flag) eines normalisierten Begriffs in der Tokenliste."""
    tt = term.split()
    n = len(tt)
    out = []
    if n == 1:
        t = tt[0]
        rel = [x for x in lex["fuzzy"].get("kompositum_ausnahmen", []) if t in x]   # nur Ausnahmen, die den Begriff enthalten
        for i, tok in enumerate(tokens):
            if tok != t and any(x in tok for x in rel):
                continue                                   # z. B. "bankdruecken" enthält nicht "ruecken"
            if tok == t:
                out.append((i, i + 1, False))
            elif len(t) >= lex["fuzzy"]["kompositum_min_laenge"] + 2 and t in tok and len(t) >= 6 and not any(x in tok for x in rel):
                out.append((i, i + 1, False))              # Kompositum: Teilstring
            elif len(t) >= 4 and tok.endswith(t) and len(tok) > len(t) and not any(tok.endswith(x) for x in rel):
                out.append((i, i + 1, False))              # Grundwort hinten (kreuzbandriss, knoechelbruch)
            elif len(t) >= 4 and tok.startswith(t) and tok[len(t):] in SUFFIX_OK:
                out.append((i, i + 1, False))              # knieschmerzen, kniegelenk
            elif fuzzy and len(t) >= lex["fuzzy"]["min_laenge_1_fehler"] and 4 <= len(tok) <= MAX_FUZZY_TOKEN and t not in lex["fuzzy"].get("ausnahmen", []):
                if dl(tok, t, _fehler(len(t))) <= _fehler(len(t)):
                    out.append((i, i + 1, True))
                elif len(tok) > len(t) + 2 and len(t) >= 6:
                    # Tippfehler im Kompositum: Teilstring-Fenster gleicher Länge ± 1
                    for L in (() if _drittel_fehlt(tok, t) else (len(t) - 1, len(t), len(t) + 1)):
                        for s in range(0, len(tok) - L + 1):
                            if _innerhalb_1(tok[s:s + L], t):
                                out.append((i, i + 1, True)); break
                        else:
                            continue
                        break
    else:
        for i in range(0, len(tokens) - n + 1):
            win = tokens[i:i + n]
            if win == tt:
                out.append((i, i + n, False))
            elif fuzzy:
                a, b = " ".join(win), term
                k = _fehler(len(b))
                if k and dl(a, b, k) <= k:
                    out.append((i, i + n, True))
    return out


def _abschnitte(text, lex):
    t = " " + norm_keep(text) + " "
    for x in lex["trenner"]:
        k = norm_keep(x)
        if k.strip().isalpha():
            t = re.sub(r"\s%s\s" % re.escape(k.strip()), " | ", t)
        elif k.strip():
            t = t.replace(k.strip(), "|")
        elif "\n" in x:
            t = t.replace("\n", "|")
    res = []
    for p in t.split("|"):
        n = norm(p)
        if n:
            res.append(n)
    return res


def _seite_final(c, sd):
    """Seitenmenge -> ('links'|'rechts'|'beide'|'unklar'|None, Rückfrage nötig). Beschwerden ohne Seitenbezug: Seite None, nie Rückfrage."""
    if "links" in sd and "rechts" in sd or "beide" in sd:
        w = "beide"
    elif sd:
        w = next(iter(sd))
    else:
        w = "unklar"
    if not c.get("seitenbezogen"):
        return (w if w != "unklar" else None), False
    return w, w == "unklar"


def erkenne(text, db, fuzzy=True):
    """Gibt {'treffer': [...], 'rueckfragen_region': [...], 'abschnitte': [...]} zurück.
    treffer: {id, score, seite('links'|'rechts'|'beide'|'unklar'|None), rueckfrage_seite(bool), sicherheit('hoch'|'mittel'|'niedrig'), vorbelegung{frage:option}, quelle}"""
    lex = db["lexikon"]
    text = text[:MAX_EINGABE]   # A4.1: Eingabe auf 200 Zeichen abgeschnitten (Rest wird ignoriert)
    abschn = _abschnitte(text, lex)
    neg = set(norm(x) for x in lex["negationen"])
    neg_nach = set(norm(x) for x in lex.get("negationen_nach", ["nein", "ausgeschlossen", "negativ"]))
    fueller = {"ist", "sind", "war", "waren", "wieder", "alles", "komplett", "voellig", "ganz", "total", "sehr"}
    fenster = lex.get("negation_fenster", 2)
    alle = {}
    region_ohne = []
    letzte_art = None
    letzte_treffer = None
    for sec in abschn:
        tokens = sec.split()
        hits = []   # (score, cid, start, ende, quelle, sicher)

        def add(score, cid, s, e, q, sicher):
            hits.append((score, cid, s, e, q, sicher))

        # Begriffe sammeln (exakt zuerst, dann Tippfehler für nicht abgedeckte Stellen)
        max_tok = max((len(x) for x in tokens), default=0)

        def finde(term, fz):
            # Abkürzung (A4.1, Ergebnis identisch): Einwort-Begriff, der im Abschnitt nicht vorkommt, kann nur noch per
            # Tippfehler-Suche treffen, und die braucht ein Wort mit >= 4 Zeichen
            if " " not in term and term not in sec and (not fz or max_tok < 4):
                return []
            return _term_treffer(tokens, term, fz, lex)

        reg_hits, art_hits = {}, {}
        for fz in (False, True):
            if fz and not fuzzy:
                break
            for rid, r in db["_reg"].items():
                for b in r["begriffe"]:
                    for (s, e, f) in finde(_norm_lex(b), fz):
                        if f and any(h[0] <= s < h[1] for h in reg_hits.get(rid, [])):
                            continue
                        reg_hits.setdefault(rid, []).append((s, e, f))
            for aid, a in lex["arten"].items():
                for b in a["begriffe"]:
                    for (s, e, f) in finde(_norm_lex(b), fz):
                        if f and any(h[0] <= s < h[1] for h in art_hits.get(aid, [])):
                            continue
                        art_hits.setdefault(aid, []).append((s, e, f))
            for c in db["conditions"]:
                er = c["erkennung"]
                for ph in er["phrasen"] + er.get("umgangssprache", []):
                    p = _norm_lex(ph)
                    for (s, e, f) in finde(p, fz):
                        if f and any(h[4] == "phrase" and h[1] == c["id"] and h[2] <= s < h[3] for h in hits):
                            continue
                        if not f or not any(h[4] == "phrase" and h[2] < e and s < h[3] for h in hits):
                            sc = 10 + 2 * len(p.split()) - (2 if f else 0)
                            add(sc, c["id"], s, e, "phrase", "hoch" if not f else "mittel")
                for k in er.get("kombinationen", []):
                    R, A = reg_hits.get(k["region"], []), art_hits.get(k["art"], [])
                    best = None
                    for (rs, re_, rf) in R:
                        for (as_, ae, af) in A:
                            d = max(rs, as_) - min(re_, ae)
                            if d <= 3:
                                span = (min(rs, as_), max(re_, ae))
                                if best is None or d < best[0]:
                                    best = (d, span, rf or af)
                    if best:
                        add(6 - (1 if best[2] else 0), c["id"], best[1][0], best[1][1], "kombi", "mittel")

        # Region + Schmerz -> Auffang-Beschwerde; reine Region -> Auffang (niedrig)
        schmerz = art_hits.get("schmerz", [])
        for rid, hs in reg_hits.items():
            gen = db["_reg"][rid].get("generisch_condition")
            if not gen:
                continue
            for (s, e, f) in hs:
                near = [a for a in schmerz if max(s, a[0]) - min(e, a[1]) <= 4]
                if near:
                    add(5, gen, min(s, near[0][0]), max(e, near[0][1]), "generisch", "mittel")
                elif len(tokens) <= 4 and not any(a for a in art_hits if art_hits[a] and a != "schmerz"):
                    add(3, gen, s, e, "region", "niedrig")

        # Überlappung: niedrigerer Score fällt weg, wenn höherer Score denselben Bereich belegt (anderes Condition-ID)
        hits.sort(key=lambda h: -h[0])
        keep = []
        for h in hits:
            drop = False
            for k in keep:
                if k[1] != h[1] and k[2] < h[3] and h[2] < k[3] and k[0] > h[0]:
                    drop = True; break
                if k[1] == h[1]:
                    drop = True; break      # eine Beschwerde nur einmal je Abschnitt
            if not drop:
                keep.append(h)

        # Verneinung
        final = []
        for h in keep:
            s, e = h[2], h[3]
            vor = tokens[max(0, s - fenster):s]
            nach = [t for t in tokens[e:e + 3] if t not in fueller][:1]
            innen = tokens[s:e] if h[5] != "hoch" else []
            if any(t in neg for t in vor) or any(t in neg_nach for t in nach) or any(t in neg for t in innen):
                continue
            final.append(h)

        # Art ohne Region (Frage "Wo?")
        if not final:
            for aid, hs in art_hits.items():
                if aid in ("schmerz",) or not hs:
                    continue
                if not reg_hits and lex["arten"][aid].get("ohne_region_optionen"):
                    s, e = hs[0][0], hs[0][1]
                    vor = tokens[max(0, s - fenster):s]
                    if not any(t in neg for t in vor):
                        region_ohne.append({"art": aid, "frage": lex["arten"][aid].get("ohne_region_fragen"),
                                            "optionen": lex["arten"][aid]["ohne_region_optionen"]})
            # Übernahme der Art aus dem vorigen Abschnitt, wenn nur die Region genannt wird ("Arthrose Knie und Hüfte")
        if letzte_art and not final and reg_hits and not any(art_hits.values()):
            for rid, hs in reg_hits.items():
                for c in db["conditions"]:
                    for k in c["erkennung"].get("kombinationen", []):
                        if k["region"] == rid and k["art"] == letzte_art:
                            final.append((4, c["id"], hs[0][0], hs[0][1], "uebernahme", "niedrig"))
        if any(art_hits.get(a) for a in ("arthrose", "bruch", "riss", "op")):
            for a in ("arthrose", "bruch", "riss", "op"):
                if art_hits.get(a):
                    letzte_art = a

        # Seite: je Treffer das nächstliegende Seitenwort (<= 3 Wörter Abstand); sonst die einzige Seite des Abschnitts;
        # Abschnitt nur aus Seitenwörtern ("... rechts und links") ergänzt den letzten Treffer davor.
        seiten_pos = {}
        for sd, ws in lex["seiten"].items():
            wset = set(map(norm, ws))
            seiten_pos[sd] = [i for i, t in enumerate(tokens) if t in wset or (sd in ("links", "rechts") and re.fullmatch(sd + r"seitig\w*", t))]
        vorhanden = {sd for sd, ps in seiten_pos.items() if ps}
        if not final and vorhanden and letzte_treffer is not None and all(
                t in fueller or any(t in map(norm, ws) for ws in lex["seiten"].values()) for t in tokens):
            alle[letzte_treffer].setdefault("_seiten", set()).update(vorhanden)
        for (score, cid, s, e, q, sich) in final:
            c = db["_cond"][cid]
            best = None
            for sd, ps in seiten_pos.items():
                for p_ in ps:
                    d = (s - p_ - 1) if p_ < s else (p_ - e)
                    if d <= 3 and (best is None or d < best[0]):
                        best = (d, sd)
            if best:
                sd_hit = {best[1]}
            elif len(vorhanden) == 1:
                sd_hit = set(vorhanden)
            elif vorhanden:
                sd_hit = {"beide"}
            else:
                sd_hit = set()
            vor = {}
            for fr in c["rueckfragen"]:
                for am in fr.get("antwort_aus_text", []):
                    if re.search(am["muster"], sec) or re.search(am["muster"], " ".join(abschn)):
                        vor[fr["id"]] = am["option"]
            old = alle.get(cid)
            if old is None or score > old["score"]:
                alle[cid] = {"id": cid, "score": score, "_seiten": (old or {}).get("_seiten", set()) | sd_hit,
                             "sicherheit": sich, "quelle": q, "vorbelegung": vor}
            else:
                old.setdefault("_seiten", set()).update(sd_hit)
            letzte_treffer = cid

    for t in alle.values():
        t["seite"], t["rueckfrage_seite"] = _seite_final(db["_cond"][t["id"]], t.pop("_seiten", set()))
    treffer = sorted(alle.values(), key=lambda t: -t["score"])
    # Mehrdeutigkeit
    for t in treffer:
        c = db["_cond"][t["id"]]
        amb = [o for o in c["erkennung"].get("nicht_verwechseln_mit", []) if o in alle and alle[o]["score"] >= t["score"] - 1]
        if amb:
            t["meinst_du"] = amb
    return {"treffer": treffer, "rueckfragen_region": region_ohne, "abschnitte": abschn}


# ----------------------------------------------------------------------------------------------------------------
# 2. Bewertung
# ----------------------------------------------------------------------------------------------------------------
def antworten_komplett(c, ant=None):
    """Antworten je Frage in Reihenfolge. Sichtbare Frage: gegebene Antwort, sonst 'standard'
    (Inhaltsregel A4.2: bei Herz-, Schwangerschafts- und OP-Fragen die strengste Option ohne Stopp-Zustand bzw. „unklar“;
    sonst nicht zwingend die strengste – die UI lässt sicherheitsrelevante Fragen nicht unbeantwortet).
    Versteckte Frage (zeige_wenn nicht erfüllt): keine Antwort (None) -> Regeln auf dieser Frage greifen nicht."""
    out = {}
    for fr in c["rueckfragen"]:
        zw = fr.get("zeige_wenn")
        if zw and not all(out.get(q) in opts for q, opts in zw.items()):
            out[fr["id"]] = None
            continue
        a = (ant or {}).get(fr["id"])
        if not isinstance(a, str) or a not in [o["id"] for o in fr["optionen"]]:
            a = None                                   # unbekannte Option (Inhaltsupdate, fremde Daten) = unbeantwortet
        out[fr["id"]] = a or fr.get("standard") or fr["optionen"][-1]["id"]
    return out


def _passt(wenn, ant):
    return all(ant.get(q) in opts for q, opts in wenn.items())


def grenzen_berechnen(c, ant):
    ant = antworten_komplett(c, ant)
    g = {f: dict(v) for f, v in c["basis_grenzen"].items()}
    for r in c["regeln"]:
        if r.get("modus") == "ersetzen" and _passt(r["wenn"], ant):
            for f, v in r["grenzen"].items():
                g[f] = dict(v)
    for r in c["regeln"]:
        if r.get("modus", "verschaerfen") == "verschaerfen" and _passt(r["wenn"], ant):
            for f, v in r.get("grenzen", {}).items():
                cur = g.get(f, {"vorsicht_ab": None, "ausblenden_ab": None})
                new = {}
                for key in ("vorsicht_ab", "ausblenden_ab", "hinweis_ab"):
                    a = cur.get(key)
                    b = v.get(key)
                    vals = [x for x in (a, b) if x is not None]
                    new[key] = min(vals) if vals else None
                g[f] = new
    banner = [r["hinweis_global"] for r in c["regeln"] if r.get("hinweis_global") and _passt(r["wenn"], ant)]
    sperren = [sp for r in c["regeln"] if _passt(r["wenn"], ant) for sp in r.get("sperre", [])]
    return g, banner, sperren


def sperre_trifft(sp, x):
    """sperre: {typ:[...], muskel:[...], status:'ausblenden'|'vorsicht'} - trifft, wenn Typ passt UND ein Haupt-/Nebenmuskel passt."""
    if sp.get("typ") and x["typ"] not in sp["typ"]:
        return False
    mh = x.get("muscles_hint", {})
    musk = set(mh.get("primary", [])) | set(mh.get("secondary", []))
    return bool(musk & set(sp.get("muskel", [])))


def status_mit(c_grenzen, belastung):
    """-> (rang, [(faktor, wert, rang)]) ; ein Faktor ergibt 'hinweis' (rang -1) wenn nur hinweis_ab greift."""
    worst = 0
    gruende = []
    for f, g in c_grenzen.items():
        w = belastung.get(f, 0)
        if not w:
            continue
        a, v, h = g.get("ausblenden_ab"), g.get("vorsicht_ab"), g.get("hinweis_ab")
        r = None
        if a is not None and w >= a: r = 2
        elif v is not None and w >= v: r = 1
        elif h is not None and w >= h: r = -1
        if r is not None:
            gruende.append((f, w, r))
            worst = max(worst, r)
    return worst, gruende


def lade_seitenmodell():
    """data/seitenmodell.json -> {uebung_id: {glied, gegenseite}} (leer, wenn die Datei fehlt)."""
    pfad = os.path.join(DATA, "seitenmodell.json")
    if not os.path.exists(pfad):
        return {}
    return json.load(open(pfad, encoding="utf-8")).get("uebungen", {})


def lade_stuetzfaktoren():
    """data/seitenmodell.json -> {glied: [faktor, …]}: Faktoren, die bei `traegt` die Stütz-/Tragelast der Gegenseite
    beschreiben und deshalb NICHT auf „Vorsicht“ gedeckelt werden (Opus-Prüfung 04.12.2026)."""
    pfad = os.path.join(DATA, "seitenmodell.json")
    if not os.path.exists(pfad):
        return {}
    return json.load(open(pfad, encoding="utf-8")).get("stuetzfaktoren", {})


def seiten_wirkung(c, seite, modell_x, arbeitsseite):
    """Wirkt die Beschwerde c (betroffene `seite`) auf die einseitige Übung, die mit `arbeitsseite` ausgeführt wird?
    -> 'voll' | 'max-vorsicht' | 'keine'.  Ohne Seitenmodell, bei beide/unklar/None oder anderer Gliedmaße: 'voll'."""
    if arbeitsseite is None or not modell_x or seite not in ("links", "rechts") or not c.get("seitenbezogen"):
        return "voll"
    if c.get("glied") != modell_x["glied"] or arbeitsseite == seite:
        return "voll"
    return {"frei": "keine", "traegt": "max-vorsicht", "steht": "voll"}[modell_x["gegenseite"]]


def bewerte_alle(db, aktiv, uebungen=None, modell=None, stuetz=None):
    """aktiv: Liste (condition_id, antworten_dict[, seite]) – seite = links|rechts|beide|unklar|None (None/beide/unklar: beide Seiten, konservativ).
    -> Liste Ergebnisse je Übung:
    {id, status, status_ohne_anpassung, anpassung, hinweis(bool), gruende[(cond,faktor,wert,rang)], empfohlen(bool)}
    Bei einseitigen Übungen (data/seitenmodell.json) und einseitiger Beschwerde zusätzlich
    `seiten`: {links:{status, status_ohne_anpassung, anpassung, hinweis}, rechts:{…}}; `status` ist dann der BESTE Seitenstatus
    (Übung bleibt sichtbar, App zeigt den Status je Seite), `status_schlechteste` der schlechteste (= Wertung ohne Seitenmodell)."""
    uebungen = uebungen or lade_uebungen()
    modell = lade_seitenmodell() if modell is None else modell
    stuetz = lade_stuetzfaktoren() if stuetz is None else stuetz
    pre = []
    for eintrag in aktiv:
        cid, ant = eintrag[0], eintrag[1]
        seite = eintrag[2] if len(eintrag) > 2 else None
        c = db["_cond"][cid]
        g, banner, sperren = grenzen_berechnen(c, ant)
        empf = {e["uebung"]: e for e in c.get("empfohlen", [])}
        a_full = antworten_komplett(c, ant)
        pre.append((c, g, empf, a_full, sperren, seite))
    res = []
    for x in uebungen:
        mx = modell.get(x["id"]) if x.get("unilateral") else None

        def bew(bel, ws):
            gesamt, gr, hint = 0, [], False
            for (c, g, empf, a_full, sperren, seite) in pre:
                wirk = seiten_wirkung(c, seite, mx, ws)
                if wirk == "keine":
                    continue
                r, gg = status_mit(g, bel)
                e = empf.get(x["id"])
                if e and not (e.get("nicht_wenn") and _passt(e["nicht_wenn"], a_full)):
                    r = min(r, RANG[e.get("max_status", "vorsicht")])
                if r == -1 or any(q[2] == -1 for q in gg):
                    hint = True
                for sp in sperren:                       # Sperren gelten immer, auch für empfohlene Übungen
                    if sperre_trifft(sp, x):
                        rr = RANG[sp.get("status", "ausblenden")]
                        r = max(r, rr)
                        gg = gg + [("@sperre", 0, rr)]
                if wirk == "max-vorsicht":
                    # Gegenseite trägt mit: höchstens „Vorsicht“ – AUSSER bei den Stützfaktoren der Gliedmaße
                    # (Bein: Gewicht auf dem Fuß, Knien, Seitenlage; Arm: Stütz, Handgelenk, Seitenlage). Die tragen die
                    # betroffene Seite selbst, z. B. hinterer Fuß im Split Squat bei Entlastung, Stützhand beim Rudern nach Schulter-OP.
                    sf = {f: g[f] for f in stuetz.get(mx["glied"], []) if f in g}
                    rs, _ = status_mit(sf, bel)
                    r = max(min(r, 1), rs)
                gesamt = max(gesamt, r)
                gr += [(c["id"], f, w, rr) for (f, w, rr) in gg]
            return gesamt, gr, hint

        def auswerten(ws):
            s0, gr0, h0 = bew(x["belastung"], ws)
            s, gr, h, anp = s0, gr0, h0, None
            if s0 > 0:
                best = None
                for a in x.get("anpassungen", []):
                    b2 = dict(x["belastung"])
                    for f, v in a["aendert"].items():
                        if v == 0: b2.pop(f, None)
                        else: b2[f] = v
                    s2, gr2, h2 = bew(b2, ws)
                    if s2 < s0 and (best is None or s2 < best[0]):
                        best = (s2, gr2, h2, a["id"])
                if best:                                    # mit Anpassung: mindestens "Vorsicht + So geht's", nie "ok"
                    s, gr, h, anp = max(best[0], 1), best[1], best[2], best[3]
            return {"s": s, "s0": s0, "anp": anp, "gr": gr, "h": h and s == 0}

        geteilt = mx is not None and any(seiten_wirkung(c, seite, mx, "links") != seiten_wirkung(c, seite, mx, "rechts")
                                         for (c, g, empf, a, sp_, seite) in pre)
        em = any(e.get("uebung") == x["id"] for (c, g, empf, a, sp_, seite) in pre for e in c.get("empfohlen", []))
        if not geteilt:
            r_ = auswerten(None)
            res.append({"id": x["id"], "status": NAME[r_["s"]], "status_ohne_anpassung": NAME[r_["s0"]], "anpassung": r_["anp"],
                        "hinweis": r_["h"], "gruende": r_["gr"], "empfohlen": em})
            continue
        je = {w: auswerten(w) for w in ("links", "rechts")}
        beste = min(je.values(), key=lambda r_: (r_["s"], r_["s0"]))
        schlecht = max(r_["s"] for r_ in je.values())
        res.append({"id": x["id"], "status": NAME[beste["s"]], "status_ohne_anpassung": NAME[beste["s0"]], "anpassung": beste["anp"],
                    "hinweis": beste["h"], "gruende": beste["gr"], "empfohlen": em, "status_schlechteste": NAME[schlecht],
                    "seiten": {w: {"status": NAME[r_["s"]], "status_ohne_anpassung": NAME[r_["s0"]], "anpassung": r_["anp"], "hinweis": r_["h"],
                                   "gruende": r_["gr"]} for w, r_ in je.items()}})
    return res


def standard_aktiv(db, ids, seite=None):
    return [(i, {}, seite) for i in ids]
