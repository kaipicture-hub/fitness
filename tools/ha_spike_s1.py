#!/usr/bin/env python3
"""Spike S1 (WP7): Prüft an der echten Home-Assistant-Instanz, ob Sync-Variante A (HA-Login + Ingress) funktioniert.

Aufruf (Token NICHT als Argument, sondern per Umgebung oder Eingabeaufforderung):
    HA_TOKEN=<Long-Lived-Token> python3 tools/ha_spike_s1.py --url https://ha.example.de [--slug xxxxxxxx_fitness]
    (http:// nur mit --http-erlauben; TLS-Zertifikate werden immer geprüft)

Schritte (alles nur lesend, es werden keine Daten verändert):
  1. WebSocket-Login mit Long-Lived-Token
  2. Add-on finden (Slug *_fitness) – falls --slug fehlt
  3. Ingress-Session: neue API (supervisor/ingress/info + /session) und alte API (supervisor/api /ingress/session)
  4. HTTP über Ingress: GET /api/v1/whoami und /api/v1/info (zeigt die erkannten X-Remote-User-*-Header)
Tokens und Sessions werden nie ausgegeben. Nur Python-Standardbibliothek. Exit-Code 0 = Variante A bestätigt.
"""
import argparse
import base64
import getpass
import hashlib
import http.client
import json
import os
import socket
import ssl
import struct
import sys
import urllib.parse

GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


class WsFehler(Exception):
    pass


class WebSocket:
    """Minimaler WebSocket-Client (RFC 6455): Textframes, Ping/Pong, Fragmente."""

    def __init__(self, url, timeout=15):
        u = urllib.parse.urlsplit(url)
        tls = u.scheme in ("wss", "https")
        host, port = u.hostname, u.port or (443 if tls else 80)
        roh = socket.create_connection((host, port), timeout=timeout)
        self.sock = ssl.create_default_context().wrap_socket(roh, server_hostname=host) if tls else roh
        key = base64.b64encode(os.urandom(16)).decode()
        pfad = (u.path or "/") + ("?" + u.query if u.query else "")
        self.sock.sendall(("GET %s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                           "Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n" % (pfad, u.netloc, key)).encode())
        kopf = b""
        while b"\r\n\r\n" not in kopf:
            d = self.sock.recv(4096)
            if not d:
                raise WsFehler("Verbindung beim Handshake geschlossen")
            kopf += d
        kopf, _, self.puffer = kopf.partition(b"\r\n\r\n")
        zeilen = kopf.decode("latin-1").split("\r\n")
        if " 101 " not in zeilen[0]:
            raise WsFehler("WebSocket-Handshake abgelehnt: " + zeilen[0])
        erwartet = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()
        akzept = [z.split(":", 1)[1].strip() for z in zeilen[1:] if z.lower().startswith("sec-websocket-accept:")]
        if akzept != [erwartet]:
            raise WsFehler("Sec-WebSocket-Accept stimmt nicht")

    def _lies(self, n):
        while len(self.puffer) < n:
            d = self.sock.recv(65536)
            if not d:
                raise WsFehler("Verbindung geschlossen")
            self.puffer += d
        r, self.puffer = self.puffer[:n], self.puffer[n:]
        return r

    def sende(self, text, opcode=1):
        daten = text.encode() if isinstance(text, str) else text
        kopf = bytes([0x80 | opcode])
        n = len(daten)
        if n < 126:
            kopf += bytes([0x80 | n])
        elif n < 65536:
            kopf += bytes([0x80 | 126]) + struct.pack(">H", n)
        else:
            kopf += bytes([0x80 | 127]) + struct.pack(">Q", n)
        maske = os.urandom(4)
        self.sock.sendall(kopf + maske + bytes(b ^ maske[i % 4] for i, b in enumerate(daten)))

    def empfange(self):
        nutz, op0 = b"", None
        while True:
            b1, b2 = self._lies(2)
            fin, op, n = b1 & 0x80, b1 & 0x0F, b2 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._lies(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._lies(8))[0]
            if n > 64 * 1024 * 1024:
                raise WsFehler("Frame zu groß")
            daten = self._lies(n)
            if op == 8:
                raise WsFehler("Server hat die Verbindung geschlossen")
            if op == 9:
                self.sende(daten, 10)
                continue
            if op == 10:
                continue
            if op != 0:
                op0 = op
            nutz += daten
            if fin:
                return json.loads(nutz.decode()) if op0 == 1 else nutz

    def schliessen(self):
        try:
            self.sock.close()
        except OSError:
            pass


class HaWs:
    def __init__(self, url, token):
        u = urllib.parse.urlsplit(url)
        schema = "wss" if u.scheme == "https" else "ws"
        self.ws = WebSocket("%s://%s/api/websocket" % (schema, u.netloc))
        self.nr = 0
        m = self.ws.empfange()
        if m.get("type") != "auth_required":
            raise WsFehler("Unerwartete erste Nachricht: %s" % m.get("type"))
        self.ha_version = m.get("ha_version")
        self.ws.sende(json.dumps({"type": "auth", "access_token": token}))
        m = self.ws.empfange()
        if m.get("type") != "auth_ok":
            raise WsFehler("Login abgelehnt (%s) – Token ungültig oder abgelaufen?" % m.get("type"))
        self.ha_version = m.get("ha_version", self.ha_version)

    def befehl(self, typ, **felder):
        """Gibt (ok, result|fehler) zurück."""
        self.nr += 1
        self.ws.sende(json.dumps({"id": self.nr, "type": typ, **felder}))
        while True:
            m = self.ws.empfange()
            if m.get("id") == self.nr and m.get("type") == "result":
                return (True, m.get("result")) if m.get("success") else (False, m.get("error") or {})


def http_get(url, pfad, cookie=None, timeout=15):
    u = urllib.parse.urlsplit(url)
    tls = u.scheme == "https"
    c = (http.client.HTTPSConnection if tls else http.client.HTTPConnection)(u.hostname, u.port or (443 if tls else 80), timeout=timeout)
    h = {"Accept": "application/json"}
    if cookie:
        h["Cookie"] = "ingress_session=" + cookie
    c.request("GET", pfad, headers=h)
    r = c.getresponse()
    body = r.read(1_000_000)
    c.close()
    try:
        return r.status, json.loads(body)
    except ValueError:
        return r.status, None


class Bericht:
    def __init__(self):
        self.ok = {}

    def zeile(self, name, ok, text=""):
        self.ok[name] = ok
        print("[%s] %s%s" % ("OK  " if ok else "FEHL", name, (" – " + text) if text else ""))


def fehlertext(e):
    if isinstance(e, dict):
        return "%s: %s" % (e.get("code", "?"), str(e.get("message", ""))[:160])
    return str(e)[:160]


def lauf(url, token, slug, ausgabe=print):
    b = Bericht()
    url = url.rstrip("/")
    try:
        ha = HaWs(url, token)
    except (WsFehler, OSError, ssl.SSLError, ValueError) as e:
        b.zeile("1 WebSocket-Login", False, fehlertext(e))
        return b, 2
    b.zeile("1 WebSocket-Login", True, "HA-Version %s" % ha.ha_version)
    if not slug:
        ok, r = ha.befehl("supervisor/api", endpoint="/addons", method="get")
        if ok:
            liste = [a["slug"] for a in (r.get("addons") if isinstance(r, dict) else []) or [] if str(a.get("slug", "")).endswith("fitness")]
            slug = liste[0] if liste else None
            b.zeile("2 Add-on finden", bool(slug), "Slug %s" % slug if slug else "kein Add-on mit Slug *_fitness installiert/gefunden (--slug angeben)")
        else:
            b.zeile("2 Add-on finden", False, "supervisor/api /addons: " + fehlertext(r) + " (Token ohne Admin-Rechte? --slug angeben)")
    else:
        b.zeile("2 Add-on finden", True, "Slug vorgegeben")
    if not slug:
        return b, 3
    # 3a neue API
    sess, ingress_url = None, None
    ok, r = ha.befehl("supervisor/ingress/info", slug=slug)
    if ok and isinstance(r, dict) and r.get("ingress_url"):
        ingress_url = r["ingress_url"]
        b.zeile("3a Ingress neue API: info", True, "ingress_url erhalten")
    else:
        b.zeile("3a Ingress neue API: info", False, fehlertext(r))
    ok, r = ha.befehl("supervisor/ingress/session", slug=slug)
    if ok and isinstance(r, dict) and r.get("session"):
        sess = r["session"]
        b.zeile("3b Ingress neue API: session", True, "Session erhalten (nicht angezeigt)")
        ok2, r2 = ha.befehl("supervisor/ingress/validate_session", session=sess)
        b.zeile("3c Ingress neue API: validate_session", ok2, "" if ok2 else fehlertext(r2))
    else:
        b.zeile("3b Ingress neue API: session", False, fehlertext(r))
    # 3d alte API
    ok, r = ha.befehl("supervisor/api", endpoint="/ingress/session", method="post")
    alt_sess = r.get("session") if ok and isinstance(r, dict) else None
    b.zeile("3d Ingress alte API: supervisor/api /ingress/session", bool(alt_sess), "Session erhalten (nicht angezeigt)" if alt_sess else fehlertext(r))
    sess = sess or alt_sess
    if not ingress_url:
        ok, r = ha.befehl("supervisor/api", endpoint="/addons/%s/info" % slug, method="get")
        if ok and isinstance(r, dict) and r.get("ingress_url"):
            ingress_url = r["ingress_url"]
            b.zeile("3e ingress_url über /addons/<slug>/info", True)
        else:
            b.zeile("3e ingress_url über /addons/<slug>/info", False, fehlertext(r))
    ha.ws.schliessen()
    if not (sess and ingress_url):
        return b, 4
    # 4 HTTP über Ingress
    basis = ingress_url.rstrip("/")
    try:
        st, j = http_get(url, basis + "/api/v1/whoami", sess)
    except (OSError, ssl.SSLError) as e:
        b.zeile("4 GET /api/v1/whoami über Ingress", False, fehlertext(e))
        return b, 5
    if st == 200 and isinstance(j, dict):
        hdr = j.get("header", {})
        b.zeile("4 GET /api/v1/whoami über Ingress", True, "HTTP 200")
        ausgabe("      erkannte Header: " + ", ".join("%s=%s" % (k.replace("X-Remote-User-", ""), v) for k, v in hdr.items()))
        b.zeile("4a Nutzer-ID-Header vorhanden", bool(hdr.get("X-Remote-User-Id")), "" if hdr.get("X-Remote-User-Id") else "fehlt → Add-on wäre nur lesend/403 (alte HA-Version?)")
        b.zeile("4b Admin-Gruppe erkannt", "system-admin" in (hdr.get("X-Remote-User-Groups") or ""), "")
        b.zeile("4c Add-on hält Nutzer für freigegeben (besitzer_ok)", j.get("besitzer_ok") is True,
                "besitzer_ok=%s, Besitzerliste konfiguriert: %s" % (j.get("besitzer_ok"), j.get("besitzer_konfiguriert")))
    else:
        b.zeile("4 GET /api/v1/whoami über Ingress", False, "HTTP %s – Add-on-Version mit Sync-API installiert? Session abgelaufen?" % st)
        return b, 5
    st, j = http_get(url, basis + "/api/v1/info", sess)
    b.zeile("4d GET /api/v1/info über Ingress", st == 200 and isinstance(j, dict) and j.get("api") == 1, "HTTP %s%s" % (st, (", Server " + str(j.get("server_version"))) if isinstance(j, dict) else ""))
    st, _ = http_get(url, basis + "/api/v1/whoami", None)
    b.zeile("4e ohne Session wird abgewiesen", st in (401, 403), "HTTP %s" % st)
    return b, 0


def fazit(b, ausgabe=print):
    neu = b.ok.get("3b Ingress neue API: session")
    alt = b.ok.get("3d Ingress alte API: supervisor/api /ingress/session")
    http_ok = b.ok.get("4 GET /api/v1/whoami über Ingress")
    ausgabe("")
    if http_ok and (neu or alt):
        ausgabe("ERGEBNIS: Variante A (HA-Login + Ingress) funktioniert an dieser HA-Instanz (%s API)." % ("neue" if neu else "alte"))
        if not b.ok.get("4a Nutzer-ID-Header vorhanden"):
            ausgabe("HINWEIS: Nutzer-Header fehlen – Admin-Prüfung im Add-on nicht möglich.")
        return 0
    ausgabe("ERGEBNIS: Variante A hier NICHT bestätigt. Fallback: Variante B (eigener Add-on-Port + Geräteschlüssel).")
    return 1


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--url", required=True, help="HA-Adresse, z. B. https://ha.example.de (ohne Pfad)")
    p.add_argument("--slug", help="Add-on-Slug, sonst automatisch (*_fitness)")
    p.add_argument("--http-erlauben", action="store_true",
                   help="unverschlüsseltes http:// zulassen (Token geht im Klartext übers Netz; nur im eigenen LAN/VPN)")
    a = p.parse_args(argv)
    u = urllib.parse.urlsplit(a.url)
    if u.scheme not in ("http", "https") or not u.hostname:
        print("--url muss mit https:// beginnen.", file=sys.stderr)
        return 2
    if u.scheme == "http" and not a.http_erlauben and u.hostname not in ("localhost", "127.0.0.1", "::1"):
        print("Abbruch: http:// würde den Token unverschlüsselt senden. https:// verwenden oder --http-erlauben angeben.", file=sys.stderr)
        return 2
    token = os.environ.get("HA_TOKEN") or getpass.getpass("Long-Lived-Token (Eingabe unsichtbar): ")
    if not token:
        print("Kein Token.", file=sys.stderr)
        return 2
    b, code = lauf(a.url, token.strip(), a.slug)
    if code != 0:
        print("\nAbbruch nach Schritt – siehe FEHL-Zeile oben.")
        return code
    return fazit(b)


if __name__ == "__main__":
    sys.exit(main())
