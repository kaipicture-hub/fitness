"""Hilfsfunktionen für den Aufbau von data/conditions.json (nur Entwicklungswerkzeug)."""

ALIAS = {
    "kbt": "knie-beugung-tief", "kl": "knie-last", "st": "stoss", "ksv": "knie-scherkraft", "ksh": "knie-scherkraft-hinten",
    "kr": "knie-rotation", "kn": "knien", "sgb": "sprunggelenk-beugung", "sgs": "sprunggelenk-streckung",
    "zs": "zehen-streckung", "fb": "fuss-belastung", "fs": "fuss-stabilitaet", "fsk": "fuss-seitkippung",
    "hbt": "hueft-beugung-tief", "hir": "hueft-innenrotation", "har": "hueft-aussenrotation",
    "wax": "wirbelsaeule-axial", "wbe": "wirbelsaeule-beugung", "wro": "wirbelsaeule-rotation",
    "wst": "wirbelsaeule-streckung", "sue": "schulter-ueberkopf", "sen": "schulter-endstellung",
    "sha": "schulter-horizontal-adduktion", "sir": "schulter-innenrotation-last", "hgs": "handgelenk-streckung",
    "el": "ellbogen", "gr": "griff", "na": "nacken", "pa": "pressatmung", "bd": "bauchdruck",
    "ina": "intensitaet", "kt": "kopf-tief", "bs": "balance-sturz", "rl": "rueckenlage", "bla": "bauchlage",
    "asz": "arm-stuetz", "bol": "boden-lagewechsel", "sl": "seitlage", "guk": "gewicht-ueber-kopf",
}


def fid(k):
    return ALIAS.get(k, k.replace("_", "-"))


def G(**kw):
    """G(kbt=(2,3), st=(1,None), fb=(None,2,1)) -> {faktor: {vorsicht_ab, ausblenden_ab[, hinweis_ab]}}"""
    out = {}
    for k, t in kw.items():
        d = {"vorsicht_ab": t[0], "ausblenden_ab": t[1]}
        if len(t) > 2 and t[2]:
            d["hinweis_ab"] = t[2]
        out[fid(k)] = d
    return out


def O(*items):
    """O("ja|Ja, tief", "unklar|Weiß ich nicht|u") -> optionen"""
    out = []
    for it in items:
        p = it.split("|")
        d = {"id": p[0], "text": p[1]}
        if len(p) > 2 and p[2]:
            d["unklar"] = True
        out.append(d)
    return out


def Q(id, frage, optionen, standard, hilfe=None, wenn=None, text=None, mehrfach=False):
    d = {"id": id, "frage": frage, "typ": "mehrfach" if mehrfach else "einfach", "optionen": O(*optionen), "standard": standard}
    if hilfe: d["hilfe"] = hilfe
    if wenn: d["zeige_wenn"] = wenn
    if text: d["antwort_aus_text"] = [{"muster": m, "option": o} for (m, o) in text]
    return d


def R(id, wenn, grenzen=None, modus=None, banner=None, sperre=None):
    d = {"id": id, "wenn": wenn}
    if modus: d["modus"] = modus
    if grenzen: d["grenzen"] = grenzen
    if sperre: d["sperre"] = sperre
    if banner: d["hinweis_global"] = {"stufe": banner[0], "text": banner[1]}
    return d


def H(**kw):
    """H(st=("Vorsicht-Text", "Ausblenden-Text")) ; None lässt den Eintrag weg"""
    out = {}
    for k, t in kw.items():
        d = {}
        if t[0]: d["vorsicht"] = t[0]
        if len(t) > 1 and t[1]: d["ausblenden"] = t[1]
        if len(t) > 2 and t[2]: d["hinweis"] = t[2]
        out[fid(k)] = d
    return out


def pick(h, *keys):
    """Teilmenge eines H()-Dicts per Kürzel"""
    return {fid(k): h[fid(k)] for k in keys}


def E(uebung, text, max="vorsicht", nicht_wenn=None):
    d = {"uebung": uebung, "text": text}
    if max != "vorsicht": d["max_status"] = max
    if nicht_wenn: d["nicht_wenn"] = nicht_wenn
    return d


def T(*items):
    """T(("Eingabe", True), ...)"""
    return [{"eingabe": a, "erwartet": b} for a, b in items]


PHYSIO = " Trainingshinweis, keine Diagnose – bei Schmerzen oder Unsicherheit sprich bitte mit deiner Physiotherapie oder Ärztin."


def C(id, name, kurz, kat, region, phrasen, fragen, basis, regeln, hinweise, empf, warn, info, tests,
      seiten=False, kombis=(), umgang=(), nicht=(), antworten=None):
    """Baut eine Beschwerde; antworten = {szenario: {frage: option}} (nur für die Simulation, nicht in conditions.json)."""
    c = {
        "id": id, "name": name, "name_kurz": kurz, "kategorie": kat, "region": list(region), "seitenbezogen": seiten,
        "erkennung": {"phrasen": list(phrasen)},
        "rueckfragen": fragen, "basis_grenzen": basis, "regeln": regeln, "hinweistexte": hinweise,
        "empfohlen": empf, "warnzeichen": warn,
        "info": info if "keine Diagnose" in info else info + PHYSIO,
        "testfaelle": tests,
    }
    if kombis: c["erkennung"]["kombinationen"] = [{"region": r, "art": a} for r, a in kombis]
    if umgang: c["erkennung"]["umgangssprache"] = list(umgang)
    if nicht: c["erkennung"]["nicht_verwechseln_mit"] = list(nicht)
    return c, (antworten or {})
