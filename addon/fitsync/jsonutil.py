"""JSON-Hilfen: kanonische Darstellung (identisch zu `canonical` in web/core/src/util/json.ts), strenges Parsen."""
import json
import math
from decimal import Decimal

MAX_GANZZAHL = 2**53 - 1


class JsonFehler(ValueError):
    pass


def utf16_laenge(s):
    return len(s.encode("utf-16-le", "surrogatepass")) // 2


def utf16_schluessel(s):
    """Sortierschlüssel in UTF-16-Code-Unit-Reihenfolge (wie JavaScript-Stringvergleich)."""
    return s.encode("utf-16-be", "surrogatepass")


def js_zahl(v):
    """Zahl wie JSON.stringify in JavaScript."""
    if isinstance(v, int):
        return str(v)
    if v == 0:
        return "0"
    if v == int(v) and abs(v) < 1e21:
        return str(int(v))
    sign = "-" if v < 0 else ""
    t = Decimal(repr(abs(v))).as_tuple()
    ziffern = "".join(map(str, t.digits)).rstrip("0") or "0"
    # Wert = 0.ziffern * 10^n  (n = Anzahl Stellen vor dem Komma)
    n = len(t.digits) + t.exponent
    k = len(ziffern)
    if k <= n <= 21:
        return sign + ziffern + "0" * (n - k)
    if 0 < n <= 21:
        return sign + ziffern[:n] + "." + ziffern[n:]
    if -6 < n <= 0:
        return sign + "0." + "0" * (-n) + ziffern
    e = n - 1
    es = ("+" if e >= 0 else "-") + str(abs(e))
    if k == 1:
        return sign + ziffern + "e" + es
    return sign + ziffern[0] + "." + ziffern[1:] + "e" + es


def kanonisch(v):
    """Objektschlüssel sortiert, kompakt, Zahlen wie JavaScript."""
    if v is None:
        return "null"
    if v is True:
        return "true"
    if v is False:
        return "false"
    if isinstance(v, (int, float)):
        return js_zahl(v)
    if isinstance(v, str):
        return json.dumps(v, ensure_ascii=False)
    if isinstance(v, (list, tuple)):
        return "[" + ",".join(kanonisch(x) for x in v) + "]"
    if isinstance(v, dict):
        return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + kanonisch(v[k]) for k in sorted(v, key=utf16_schluessel)) + "}"
    raise JsonFehler("nicht serialisierbar")


def kanonisch_ge(a, b):
    """kanonisch(a) >= kanonisch(b) nach JavaScript-Stringvergleich (UTF-16)."""
    return utf16_schluessel(kanonisch(a)) >= utf16_schluessel(kanonisch(b))


def _paare(paare):
    d = {}
    for k, v in paare:
        if k in d:
            raise JsonFehler("doppelter Schlüssel")
        d[k] = v
    return d


def _ganzzahl(s):
    v = int(s)
    if abs(v) > MAX_GANZZAHL:
        raise JsonFehler("Ganzzahl zu groß")
    return v


def _konstante(s):
    raise JsonFehler("NaN/Infinity nicht erlaubt")


def tiefe(v, grenze):
    """Verschachtelungstiefe (Wurzel = 1), iterativ; bricht ab, sobald `grenze` überschritten ist."""
    stapel = [(v, 1)]
    while stapel:
        x, d = stapel.pop()
        if isinstance(x, dict):
            kinder = x.values()
        elif isinstance(x, list):
            kinder = x
        else:
            continue
        if d > grenze:
            return d
        for k in kinder:
            if isinstance(k, (dict, list)):
                stapel.append((k, d + 1))
    return 0


def lade_json(daten, max_tiefe=8):
    """Strenges Parsen: UTF-8, keine doppelten Schlüssel, kein NaN/Infinity, Ganzzahlen ≤ 2^53, Tiefe ≤ max_tiefe."""
    try:
        text = daten.decode("utf-8") if isinstance(daten, (bytes, bytearray)) else daten
        wert = json.loads(text, object_pairs_hook=_paare, parse_int=_ganzzahl, parse_constant=_konstante)
    except (UnicodeDecodeError, json.JSONDecodeError, JsonFehler, RecursionError, ValueError) as e:
        raise JsonFehler("kein gültiges JSON") from e
    if tiefe(wert, max_tiefe):
        raise JsonFehler("JSON zu tief verschachtelt")
    _pruefe_zahlen(wert)
    return wert


def _pruefe_zahlen(wert):
    stapel = [wert]
    while stapel:
        x = stapel.pop()
        if isinstance(x, float):
            if not math.isfinite(x):
                raise JsonFehler("Zahl nicht endlich")
        elif isinstance(x, dict):
            stapel.extend(x.values())
        elif isinstance(x, list):
            stapel.extend(x)
