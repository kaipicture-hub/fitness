"""HLC-Format (sync.md §3): "<ms 12 hex>-<zähler 4 hex>-<geräte-hash 8 hex>", lexikografisch geordnet."""
import re

HLC_RE = re.compile(r"[0-9a-f]{12}-[0-9a-f]{4}-[0-9a-f]{8}", re.ASCII)
MAX_ZUKUNFT_MS = 24 * 60 * 60 * 1000


def ist_hlc(s):
    return isinstance(s, str) and HLC_RE.fullmatch(s) is not None


def hlc_ms(s):
    return int(s[:12], 16)


def formatiere(ms, zaehler, geraet_hash):
    return "%012x-%04x-%s" % (ms, zaehler, geraet_hash)


class ServerUhr:
    """Monotone HLC-Quelle für servergepflegte Zeilen (`geraete`)."""

    GERAET = "00000000"

    def __init__(self):
        self.ms = 0
        self.zaehler = 0

    def tick(self, jetzt_ms):
        if jetzt_ms > self.ms:
            self.ms, self.zaehler = jetzt_ms, 0
        elif self.zaehler >= 0xFFFF:
            self.ms, self.zaehler = self.ms + 1, 0
        else:
            self.zaehler += 1
        return formatiere(self.ms, self.zaehler, self.GERAET)
