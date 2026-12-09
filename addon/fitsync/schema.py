"""Validierung gegen schema/tables.json (aus web/core generiert): Tabellen, ID-Regeln, Feldschemas, Einstellungs-Register.

Der Server prüft **feldweise** (Änderungen sind Teil-Zeilen). Unbekannte Felder bleiben erlaubt (Vorwärtskompatibilität,
datenmodell.md §2) – außer in STRIKTE_TABELLEN: dort sind nur die im Schema benannten Felder zulässig (A3.4: kein
Freitext im Beschwerden-Profil). Die Regeln entsprechen web/core/src/model/{jsonschema,tables}.ts.
"""
import functools
import json
import math
import re

from .jsonutil import kanonisch, utf16_laenge

# Tabellen, in denen unbekannte Felder abgelehnt werden (Datenschutz: kein Freitext).
STRIKTE_TABELLEN = frozenset({"beschwerden"})
UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", re.ASCII)
FELD_RE = re.compile(r"[A-Za-z][A-Za-z0-9_]{0,63}", re.ASCII)
TABELLEN_RE = re.compile(r"[a-z][a-z0-9_]{0,63}", re.ASCII)
VERBOTENE_FELDER = frozenset({"__proto__", "constructor", "prototype"})
MAX_FELDWERT_BYTES = 256 * 1024


def _js_muster(muster):
    """JavaScript-Regex → Python: `$` ist Textende (nicht vor Zeilenumbruch), `.` schließt \\n \\r U+2028/9 aus."""
    aus = []
    i = 0
    in_klasse = False
    while i < len(muster):
        c = muster[i]
        if c == "\\" and i + 1 < len(muster):
            aus.append(muster[i:i + 2])
            i += 2
            continue
        if in_klasse:
            if c == "]":
                in_klasse = False
            aus.append(c)
        elif c == "[":
            in_klasse = True
            aus.append(c)
        elif c == "$":
            aus.append(r"\Z")
        elif c == ".":
            aus.append("[^\\n\\r\\u2028\\u2029]")
        else:
            aus.append(c)
        i += 1
    return "".join(aus)


@functools.lru_cache(maxsize=512)
def _muster(muster):
    return re.compile(_js_muster(muster), re.ASCII)


def _zahl(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _typ_ok(t, v):
    if t == "string":
        return isinstance(v, str)
    if t == "number":
        return _zahl(v)
    if t == "integer":
        return _zahl(v) and (isinstance(v, int) or v.is_integer())
    if t == "boolean":
        return isinstance(v, bool)
    if t == "null":
        return v is None
    if t == "array":
        return isinstance(v, list)
    if t == "object":
        return isinstance(v, dict)
    return False


def _gleich(a, b):
    if isinstance(a, bool) or isinstance(b, bool):
        return isinstance(a, bool) and isinstance(b, bool) and a == b
    if _zahl(a) and _zahl(b):
        return a == b
    return type(a) is type(b) and a == b


def validiere(schema, wert, pfad="", aus=None):
    """JSON-Schema-Teilmenge wie in jsonschema.ts. Liefert Liste (pfad, meldung)."""
    if aus is None:
        aus = []
    p = pfad or "/"
    if "type" in schema:
        ts = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
        if not any(_typ_ok(t, wert) for t in ts):
            aus.append((p, "Typ erwartet: " + "|".join(ts)))
            return aus
    if "const" in schema and kanonisch(schema["const"]) != kanonisch(wert):
        aus.append((p, "const verletzt"))
    if "enum" in schema and not any(_gleich(e, wert) for e in schema["enum"]):
        aus.append((p, "nicht in Aufzählung"))
    if _zahl(wert):
        if "minimum" in schema and wert < schema["minimum"]:
            aus.append((p, "zu klein"))
        if "maximum" in schema and wert > schema["maximum"]:
            aus.append((p, "zu groß"))
    if isinstance(wert, str):
        n = utf16_laenge(wert)
        if "minLength" in schema and n < schema["minLength"]:
            aus.append((p, "zu kurz"))
        if "maxLength" in schema and n > schema["maxLength"]:
            aus.append((p, "zu lang"))
        if "pattern" in schema and not _muster(schema["pattern"]).search(wert):
            aus.append((p, "Muster verletzt"))
    if isinstance(wert, list):
        if "minItems" in schema and len(wert) < schema["minItems"]:
            aus.append((p, "zu wenige Einträge"))
        if "maxItems" in schema and len(wert) > schema["maxItems"]:
            aus.append((p, "zu viele Einträge"))
        if "items" in schema:
            for i, w in enumerate(wert):
                validiere(schema["items"], w, "%s/%d" % (pfad, i), aus)
    if isinstance(wert, dict):
        for r in schema.get("required", []):
            if r not in wert:
                aus.append(("%s/%s" % (pfad, r), "Pflichtfeld fehlt"))
        props = schema.get("properties", {})
        pn = schema.get("propertyNames")
        if pn:
            for k in wert:
                kurz = k[:20]
                if "minLength" in pn and utf16_laenge(k) < pn["minLength"]:
                    aus.append(("%s/%s" % (pfad, kurz), "Schlüssel zu kurz"))
                if "maxLength" in pn and utf16_laenge(k) > pn["maxLength"]:
                    aus.append(("%s/%s" % (pfad, kurz), "Schlüssel zu lang"))
                if "pattern" in pn and not _muster(pn["pattern"]).search(k):
                    aus.append(("%s/%s" % (pfad, kurz), "Schlüssel verletzt Muster"))
        ap = schema.get("additionalProperties")
        for k, v in wert.items():
            sub = props.get(k) if k in props else None
            if sub is not None:
                validiere(sub, v, "%s/%s" % (pfad, k[:20]), aus)
            elif isinstance(ap, dict):
                validiere(ap, v, "%s/%s" % (pfad, k[:20]), aus)
    return aus


class Tabellen:
    """Geladene `schema/tables.json`."""

    def __init__(self, daten):
        self.user_schema = int(daten["user_schema"])
        # Jede user_schema-Erhöhung gilt als brechend und hebt min_client_schema (abnahme_core.md, Regel zu Change.v),
        # außer tables.json nennt ausdrücklich einen kleineren Wert.
        self.min_client_schema = int(daten.get("min_client_schema", self.user_schema))
        self.settings = daten.get("settings", {})
        self.tabellen = daten["tabellen"]

    @classmethod
    def lade(cls, pfad):
        with open(pfad, encoding="utf-8") as f:
            return cls(json.load(f))

    def kennt(self, tbl):
        return tbl in self.tabellen

    def nur_server(self, tbl):
        return bool(self.tabellen[tbl].get("nur_server"))

    def id_ok(self, tbl, id_):
        if tbl == "settings" and id_ not in self.settings:
            return False
        regel = self.tabellen[tbl]["id_regel"]
        if regel["art"] == "uuid":
            return UUID_RE.fullmatch(id_) is not None
        return _muster(regel["muster"]).search(id_) is not None

    def pruefe_feld(self, tbl, id_, feld, wert):
        """Liefert (code, grund) bei Verstoß, sonst None. `feld` ist bereits als Name geprüft."""
        schema = self.tabellen[tbl]["schema"]
        props = schema.get("properties", {})
        if feld in VERBOTENE_FELDER or not FELD_RE.fullmatch(feld):
            return ("feldname", "Feldname ungültig: " + feld[:20])
        if tbl in STRIKTE_TABELLEN and feld not in props:
            return ("unbekanntes_feld", "Feld in dieser Tabelle nicht zulässig: " + feld[:20])
        if len(json.dumps(wert, ensure_ascii=False)) > MAX_FELDWERT_BYTES:
            return ("zu_gross", "Feldwert zu groß: " + feld)
        sub = props.get(feld)
        if sub is not None:
            # null = „Feld geleert“: erlaubt für optionale Felder (wie pruefeZeile in tables.ts)
            if wert is None and feld not in schema.get("required", []) and "type" in sub and not _erlaubt_null(sub):
                return None
            v = validiere(sub, wert, "/" + feld)
            if v:
                return ("schema", "%s: %s" % (v[0][0], v[0][1]))
        if tbl == "settings" and feld == "wert":
            d = self.settings.get(id_)
            if d is None:
                return ("schluessel", "Unbekannter Einstellungsschlüssel")
            if not (d.get("standard") is None and wert is None):
                v = validiere(d["schema"], wert, "/wert")
                if v:
                    return ("schema", "%s: %s" % (v[0][0], v[0][1]))
        return None


def _erlaubt_null(sub):
    t = sub["type"]
    return "null" in t if isinstance(t, list) else t == "null"
