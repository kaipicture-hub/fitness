#!/usr/bin/env python3
# HINWEIS: v1-Werkzeug (2D, eine Ansicht). Aktuell ist v2: render/pose3d.py + render/runtime/fitfig.js + render/build_demo_v3.py
"""Erzeugt Beispiele + Uebersichten.

    python3 render/build_samples.py              # out/samples/* (SVG, PNG, index.html, overview.png)
    python3 render/build_samples.py --review     # zusaetzlich out/review/stil_*.png (Gestaltungsvarianten)
    python3 render/build_samples.py --ids crunch latzug
"""
import argparse
import html
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from svgutil import PROJECT, load_json  # noqa: E402
from figure import render_exercise, check  # noqa: E402
from musclemap import render_musclemap, muscles_for_exercise  # noqa: E402

SAMPLE_IDS = ["liegestuetz", "kh-bankdruecken", "latzug-breit", "kabel-rudern-sitzend", "glute-bridge",
              "kh-rdl", "kh-seitheben", "plank", "beinpresse", "crunch"]
OUT = os.path.join(PROJECT, "out", "samples")
REVIEW = os.path.join(PROJECT, "out", "review")
FONT = "Inter,Arial,sans-serif"


def write(path, text):
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def png(svg_path, png_path, width=None, height=None, bg=None):
    cmd = ["rsvg-convert", svg_path, "-o", png_path]
    if width:
        cmd += ["-w", str(width)]
    if height:
        cmd += ["-h", str(height)]
    if bg:
        cmd += ["-b", bg]
    subprocess.run(cmd, check=True)


def nest(svg, x, y, w, h):
    """Fremdes SVG als verschachteltes <svg> an Position x,y mit Groesse w x h einsetzen."""
    m = re.match(r"<svg([^>]*)>", svg)
    attrs = re.sub(r'\s(width|height)="[^"]*"', "", m.group(1))
    return f'<svg x="{x}" y="{y}" width="{w}" height="{h}"{attrs}>' + svg[m.end():]


def text(x, y, s, size=22, weight=600, fill="#111827", anchor="start"):
    return (f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" font-weight="{weight}" '
            f'fill="{fill}" text-anchor="{anchor}">{html.escape(s)}</text>')


def sheet(width, height, body, bg="#FFFFFF"):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
            f'viewBox="0 0 {width} {height}"><rect width="100%" height="100%" fill="{bg}"/>{body}</svg>')


def compose_card(res, mus, width=600, strip_h=210, bg="#FFFFFF", duration=None, legend_color="#374151"):
    """Clip-Karte (Entscheidung C): animierte Figur oben, Muskelkarte C (vorne + hinten + Legende) darunter.
    Liefert ein eigenstaendiges SVG; data-duration = Laenge einer Wiederholung (s)."""
    vb = res["viewbox"]
    clip_h = round(width * vb[3] / vb[2])
    mp = render_musclemap(mus, legend=True, legend_pos="right", legend_size=44, legend_color=legend_color, short=True)
    h = clip_h + strip_h
    dur = duration or res["duration"]
    body = (f'<rect width="{width}" height="{h}" fill="{bg}"/>' + nest(res["anim"], 0, 0, width, clip_h)
            + f'<line x1="16" y1="{clip_h + 0.5}" x2="{width - 16}" y2="{clip_h + 0.5}" stroke="#E5E7EB"/>'
            + nest(mp, 12, clip_h + 8, width - 24, strip_h - 16))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{h}" viewBox="0 0 {width} {h}" '
            f'data-duration="{dur:.3f}">{body}</svg>')


def compose_clip(anim_svg, map_svg, clip_w=480, clip_h=360, map_w=150):
    """Clip + kleine Muskelkarte rechts daneben (Variante 'Clip mit Karte')."""
    w = clip_w + map_w + 10
    return sheet(w, clip_h, nest(anim_svg, 0, 0, clip_w, clip_h) +
                 nest(map_svg, clip_w + 10, 20, map_w, clip_h - 40), bg="none").replace(
        '<rect width="100%" height="100%" fill="none"/>', "")


# --------------------------------------------------------------------------
def build_samples(ids):
    os.makedirs(OUT, exist_ok=True)
    results = {}
    for ex_id in ids:
        data = load_json(os.path.join(PROJECT, "data", "poses_v1", f"{ex_id}.json"))  # v1 (2D, eine Ansicht) - Altbestand
        errs, warns = check(data)
        if errs:
            raise SystemExit(f"{ex_id}: {errs}")
        mus = muscles_for_exercise(ex_id)
        res = render_exercise(data, muscles=mus)
        base = os.path.join(OUT, ex_id)
        write(base + ".svg", res["anim"])
        write(base + "_start.svg", res["start"])
        write(base + "_ende.svg", res["end"])
        write(base + "_muskeln.svg", render_musclemap(mus, title=f"{data['name']} - Muskeln", labels=True,
                                                      legend=True))
        png(base + "_start.svg", base + "_start.png", width=720)
        png(base + "_ende.svg", base + "_ende.png", width=720)
        png(base + "_muskeln.svg", base + "_muskeln.png", width=420)
        results[ex_id] = {"name": data["name"], "duration": res["duration"], "warnings": warns + res["warnings"],
                          "muscles": mus, "res": res}
        print(f"{ex_id:30s} {res['duration']:.2f} s  {'; '.join(dict.fromkeys(warns + res['warnings'])) or 'ok'}")
    return results


def build_overview(results):
    """Kontaktbogen: eine Zeile pro Uebung (Start | Ende | Muskelkarte), 1080 px breit."""
    W, row_h, cw, ch = 1080, 330, 370, 290
    body = []
    y = 0
    for i, (ex_id, r) in enumerate(results.items()):
        body.append(f'<rect x="0" y="{y}" width="{W}" height="{row_h}" fill="#F3F4F6"/>')
        body.append(f'<line x1="0" y1="{y + row_h - 0.5}" x2="{W}" y2="{y + row_h - 0.5}" stroke="#E5E7EB"/>')
        body.append(text(20, y + 28, f"{i + 1}. {r['name']}", 21))
        body.append(text(W - 20, y + 28, f"{r['duration']:.1f} s / Wdh.", 15, 400, "#6B7280", "end"))
        body.append(f'<rect x="10" y="{y + 36}" width="{cw}" height="{ch}" rx="10" fill="#FFFFFF"/>')
        body.append(f'<rect x="{16 + cw}" y="{y + 36}" width="{cw}" height="{ch}" rx="10" fill="#FFFFFF"/>')
        body.append(nest(r["res"]["start"], 10, y + 36, cw, ch))
        body.append(nest(r["res"]["end"], 16 + cw, y + 36, cw, ch))
        body.append(nest(render_musclemap(r["muscles"], legend=True, legend_size=30, short=True), 10 + 2 * cw + 24, y + 36,
                         W - (2 * cw + 44), ch))
        body.append(text(20, y + 54, "Start", 13, 600, "#9AA1AB"))
        body.append(text(26 + cw, y + 54, "Ende", 13, 600, "#9AA1AB"))
        y += row_h
    svg = sheet(W, y, "".join(body))
    path = os.path.join(OUT, "overview.svg")
    write(path, svg)
    png(path, os.path.join(OUT, "overview.png"))
    os.remove(path)


INDEX_CSS = """
*{box-sizing:border-box}body{margin:0;font-family:Inter,Roboto,Arial,sans-serif}
header{padding:20px 24px}h1{margin:0;font-size:22px}header p{margin:6px 0 0;color:#6B7280;font-size:14px}
.theme{padding:20px 24px 32px}.light{background:#FFFFFF;color:#111827}.dark{background:#111827;color:#F3F4F6}
.theme h2{font-size:16px;margin:0 0 16px;opacity:.7;font-weight:600}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:16px}
.card{border-radius:14px;padding:14px}.light .card{background:#F7F8FA}.dark .card{background:#1F2937}
.card h3{margin:0 0 8px;font-size:16px}.row{display:flex;gap:8px;align-items:flex-start}
.anim{flex:1 1 auto;min-width:0}.anim img{width:100%;height:auto;display:block}
.map img{width:150px;height:auto}.stills{display:flex;gap:6px;margin-top:8px}
.stills figure{margin:0;flex:1}.stills img{width:100%;display:block;border-radius:8px}
.light .stills img{background:#fff}.dark .stills img{background:#111827}
figcaption{font-size:11px;opacity:.6;text-align:center;margin-top:2px}
.meta{font-size:12px;opacity:.65;margin-top:6px}.dot{display:inline-block;width:9px;height:9px;border-radius:50%;
margin:0 4px 0 8px}.p{background:#E53935}.s{background:#1E88E5}
"""


def build_index(results):
    names = load_json(os.path.join(PROJECT, "data", "muscle_names.json"))

    def nm(m):
        return names.get(m, {}).get("name", m)

    cards = []
    for ex_id, r in results.items():
        mus = r["muscles"]
        meta = ('<span class="dot p"></span>' + ", ".join(nm(m) for m in mus.get("primary", []))
                + ('<span class="dot s"></span>' + ", ".join(nm(m) for m in mus.get("secondary", []))
                   if mus.get("secondary") else ""))
        cards.append(f"""<div class="card"><h3>{html.escape(r['name'])}</h3>
<div class="row"><div class="anim"><img src="{ex_id}.svg" alt="{html.escape(r['name'])} Animation"></div>
<div class="map"><img src="{ex_id}_muskeln.svg" alt="Muskelkarte"></div></div>
<div class="stills"><figure><img src="{ex_id}_start.svg" alt="Start"><figcaption>Start</figcaption></figure>
<figure><img src="{ex_id}_ende.svg" alt="Ende"><figcaption>Ende</figcaption></figure></div>
<div class="meta">{meta} &middot; {r['duration']:.1f} s pro Wdh.</div></div>""")
    grid = "\n".join(cards)
    page = f"""<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Übungsgrafiken – Beispiele</title>
<style>{INDEX_CSS}</style></head><body>
<header class="light"><h1>Übungsgrafiken – 10 Beispiele zur Abnahme</h1>
<p>Animiertes SVG (Loop) + Muskelkarte, darunter Start-/Endbild. Rot = Hauptmuskel, Blau = Nebenmuskel.</p></header>
<section class="theme light"><h2>Heller Hintergrund</h2><div class="grid">{grid}</div></section>
<section class="theme dark"><h2>Dunkler Hintergrund</h2><div class="grid">{grid}</div></section>
</body></html>"""
    write(os.path.join(OUT, "index.html"), page)


# --------------------------------------------------------------------------
# Gestaltungsvarianten zur Freigabe
# --------------------------------------------------------------------------
def _label(x, y, letter, title, sub=None, rec=False):
    out = (f'<rect x="{x}" y="{y - 30}" width="40" height="40" rx="10" fill="{"#111827" if not rec else "#E53935"}"/>'
           + text(x + 20, y - 2, letter, 26, 700, "#FFFFFF", "middle") + text(x + 52, y - 4, title, 22, 650))
    if sub:
        out += text(x + 52, y + 20, sub, 15, 400, "#6B7280")
    return out


def build_review():
    os.makedirs(REVIEW, exist_ok=True)
    W = 1080
    # (a) Figurstil ---------------------------------------------------------
    rows = ["kh-rdl", "liegestuetz", "latzug-breit"]
    styles = [("A", "Strichfigur", "Linien + Gelenkpunkte", "stick"),
              ("B", "Silhouette", "gefüllte Flächen, ohne Muskeln", "silhouette"),
              ("C", "Silhouette + Muskeln", "Empfehlung: Clip = Karte", "muscle")]
    cw, ch = 340, 255
    body = [text(24, 46, "Figurstil – welche Darstellung für die Lernclips?", 28, 700)]
    y = 100
    for i, (letter, title, sub, _st) in enumerate(styles):
        body.append(_label(24 + i * (cw + 12), y, letter, title, sub, rec=(letter == "C")))
    y += 40
    for ex_id in rows:
        data = load_json(os.path.join(PROJECT, "data", "poses_v1", f"{ex_id}.json"))  # v1 (2D, eine Ansicht) - Altbestand
        mus = muscles_for_exercise(ex_id)
        for i, (letter, _t, _s, st) in enumerate(styles):
            res = render_exercise(data, muscles=mus, style=st, hints=False, prefix=f"r{st[:2]}{ex_id[:6]}")
            body.append(f'<rect x="{18 + i * (cw + 12)}" y="{y}" width="{cw}" height="{ch}" rx="12" fill="#F7F8FA"/>')
            body.append(nest(res["end"], 18 + i * (cw + 12), y, cw, ch))
        y += ch + 12
    svg = sheet(W, y + 10, "".join(body))
    p = os.path.join(REVIEW, "stil_figur.svg")
    write(p, svg)
    png(p, os.path.join(REVIEW, "stil_figur.png"))

    # (b) Muskelkarte --------------------------------------------------------
    ex_id = "latzug-breit"
    mus = muscles_for_exercise(ex_id)
    body = [text(24, 46, "Muskelkarte – Aufbau (Beispiel: Latzug)", 28, 700)]
    y = 110
    body.append(_label(24, y, "A", "Vorder- + Rückansicht", "immer beide Seiten"))
    body.append(_label(560, y, "B", "Nur relevante Seite", "kompakt, gut als 64-px-Icon"))
    full = render_musclemap(mus)
    body.append(nest(full, 24, y + 30, 500, 530))
    comp = render_musclemap(mus, compact=True)
    body.append(nest(comp, 600, y + 40, 280, 280))
    # Thumbnail-Groesse (64 px) zum Vergleich
    body.append(text(910, y + 60, "64 px:", 15, 500, "#6B7280"))
    body.append(nest(comp, 910, y + 72, 64, 64))
    body.append(nest(full, 990, y + 72, 64, 64))
    body.append(text(942, y + 156, "B", 13, 600, "#6B7280", "middle"))
    body.append(text(1022, y + 156, "A", 13, 600, "#6B7280", "middle"))
    y2 = y + 600
    body.append(_label(24, y2, "C", "Mit Beschriftung", "Ansichten benannt + Legende der aktiven Muskeln", rec=True))
    lab = render_musclemap(mus, labels=True, legend=True)
    body.append(nest(lab, 24, y2 + 30, 500, 700))
    body.append(text(560, y2 + 90, "Empfehlung:", 20, 700))
    for k, line in enumerate(["• Übungsdetail: C (beide Seiten + Legende)",
                              "• Listen / Kacheln: B (64-px-Icon)",
                              "• A nur, wenn kein Platz für Legende ist"]):
        body.append(text(560, y2 + 124 + k * 30, line, 18, 400, "#374151"))
    svg = sheet(W, y2 + 740, "".join(body))
    p = os.path.join(REVIEW, "stil_muskelkarte.svg")
    write(p, svg)
    png(p, os.path.join(REVIEW, "stil_muskelkarte.png"))

    # (c) Clip-Ansicht -------------------------------------------------------
    ex_id = "kh-bankdruecken"
    data = load_json(os.path.join(PROJECT, "data", "poses_v1", f"{ex_id}.json"))  # v1 (2D, eine Ansicht) - Altbestand
    mus = muscles_for_exercise(ex_id)
    body = [text(24, 46, "Clip-Ansicht (Beispiel: Kurzhantel-Bankdrücken, Endbild)", 28, 700)]
    plain = render_exercise(data, muscles=mus, hints=False, prefix="rcA")
    arrows = render_exercise(data, muscles=mus, hints=True, prefix="rcB")
    y = 100
    variants = [("A", "Nur Figur", "ohne Pfeile, ohne Karte", plain["end"], None),
                ("B", "Figur + Bewegungspfeil", "Pfeil zeigt Bahn der Hantel", arrows["end"], None),
                ("C", "Figur + Pfeil + kleine Muskelkarte", "Empfehlung", arrows["end"], render_musclemap(mus))]
    for letter, title, sub, clip, mp in variants:
        body.append(_label(24, y, letter, title, sub, rec=(letter == "C")))
        body.append(f'<rect x="18" y="{y + 30}" width="{W - 36}" height="330" rx="12" fill="#F7F8FA"/>')
        body.append(nest(clip, 24, y + 36, 440, 318))
        if mp:
            body.append(nest(mp, 480, y + 44, 300, 300))
        y += 410
    svg = sheet(W, y - 30, "".join(body))
    p = os.path.join(REVIEW, "stil_clip.svg")
    write(p, svg)
    png(p, os.path.join(REVIEW, "stil_clip.png"))
    for f in ("stil_figur.svg", "stil_muskelkarte.svg", "stil_clip.svg"):
        if os.path.exists(os.path.join(REVIEW, f)):
            os.remove(os.path.join(REVIEW, f))


# --------------------------------------------------------------------------
# Animationsvorschau: Clip-Karten (SVG), GIFs, Tipp-Demo
# --------------------------------------------------------------------------
ANIM = os.path.join(REVIEW, "anim")


def build_anim(results, gif=True, fps=20):
    os.makedirs(ANIM, exist_ok=True)
    cards = {}
    for ex_id, r in results.items():
        data = load_json(os.path.join(PROJECT, "data", "poses_v1", f"{ex_id}.json"))  # v1 (2D, eine Ansicht) - Altbestand
        dur = 3.2 if data.get("isometric") else r["duration"]
        card = compose_card(r["res"], r["muscles"], duration=dur)
        write(os.path.join(ANIM, f"{ex_id}.svg"), card)
        cards[ex_id] = card
    if gif:
        subprocess.run(["node", os.path.join(PROJECT, "render", "make_gifs.js"), ANIM, ANIM, str(fps)] + list(results),
                       check=True)
    build_tap_demo(results, cards)
    return cards


TAP_CSS = """
*{box-sizing:border-box}body{margin:0;font-family:Inter,Roboto,Arial,sans-serif;background:#F3F4F6;color:#111827}
header{padding:18px 18px 6px}h1{font-size:20px;margin:0}header p{margin:6px 0 0;color:#6B7280;font-size:14px;line-height:1.4}
.list{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px;padding:14px}
.card{background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.card h2{font-size:16px;margin:12px 14px 4px}.card .sub{font-size:12px;color:#6B7280;margin:0 14px 8px}
.tap{position:relative;cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none}
.tap svg{display:block;width:100%;height:auto}
.btn{position:absolute;left:12px;top:12px;width:44px;height:44px;border-radius:50%;background:rgba(17,24,39,.78);
display:flex;align-items:center;justify-content:center;transition:opacity .2s}
.btn svg{width:18px;height:18px}.tap .pause-i{display:none}.tap.playing .pause-i{display:block}.tap.playing .play-i{display:none}
.tap.playing .btn{opacity:.35}
.state{position:absolute;right:12px;top:16px;font-size:12px;font-weight:600;color:#6B7280;background:rgba(255,255,255,.85);
padding:3px 8px;border-radius:10px}
.links{font-size:12px;margin:8px 14px 12px}.links a{color:#1E88E5}
"""

TAP_JS = """
// Standbild -> Antippen -> Animation (Loop) -> Antippen -> Pause.  Funktioniert fuer CSS-animierte SVGs.
document.querySelectorAll('.tap').forEach(function (el) {
  function anims() {   // nur die Keyframe-Animationen der Figur, nicht UI-Uebergaenge
    return el.getAnimations({subtree: true}).filter(function (a) { return a instanceof CSSAnimation; });
  }
  anims().forEach(function (a) { a.pause(); a.currentTime = 0; });      // Startbild
  var state = el.querySelector('.state');
  el.addEventListener('click', function () {
    var playing = el.classList.toggle('playing');
    anims().forEach(function (a) { playing ? a.play() : a.pause(); });
    state.textContent = playing ? 'läuft' : 'Pause';
  });
});
"""

PLAY_ICON = ('<svg class="play-i" viewBox="0 0 18 18"><path d="M4 2 L16 9 L4 16 Z" fill="#fff"/></svg>'
             '<svg class="pause-i" viewBox="0 0 18 18"><rect x="3" y="2" width="4" height="14" fill="#fff"/>'
             '<rect x="11" y="2" width="4" height="14" fill="#fff"/></svg>')


def build_tap_demo(results, cards):
    items = []
    for ex_id, r in results.items():
        svg = cards[ex_id]
        items.append(f"""<div class="card"><h2>{html.escape(r['name'])}</h2>
<div class="sub">{r['duration']:.1f} s pro Wiederholung · antippen zum Abspielen</div>
<div class="tap" role="button" aria-label="Animation abspielen oder pausieren">{svg}
<div class="btn">{PLAY_ICON}</div><div class="state">Standbild</div></div>
<div class="links">GIF: <a href="{ex_id}.gif">{ex_id}.gif</a></div></div>""")
    page = f"""<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Übungsclips – Antippen zum Abspielen</title>
<style>{TAP_CSS}</style></head><body>
<header><h1>Übungsclips – Antippen zum Abspielen</h1>
<p>Jede Karte zeigt zuerst das Startbild. Antippen startet die Bewegung als Endlosschleife, erneutes Antippen pausiert.
Die Animation ist ein Vektor-SVG (CSS), also gestochen scharf und klein; GIFs nur zur Vorschau/zum Teilen.</p></header>
<div class="list">{''.join(items)}</div>
<script>{TAP_JS}</script></body></html>"""
    write(os.path.join(ANIM, "tap_demo.html"), page)


# --------------------------------------------------------------------------
# Listen-Mockups (1080 px breit, Muskelkarte C in jedem Eintrag)
# --------------------------------------------------------------------------
CAT_NAMES = {"brust": "Brust", "ruecken": "Rücken", "schultern": "Schultern", "bizeps": "Bizeps", "trizeps": "Trizeps",
             "unterarme": "Unterarme", "bauch": "Bauch", "beine": "Beine", "gesaess": "Gesäß", "waden": "Waden",
             "ganzkoerper": "Ganzkörper", "cardio": "Cardio", "mobilitaet": "Mobilität"}


def _ex_meta(ex_id):
    ex = next((e for e in load_json(os.path.join(PROJECT, "data", "exercises.json")) if e["id"] == ex_id), {})
    eq = {e["id"]: e["name"] for e in load_json(os.path.join(PROJECT, "data", "equipment.json"))}
    cat = CAT_NAMES.get(ex.get("category"), ex.get("category", ""))
    equip = ", ".join(eq.get(e, e).split(" (")[0] for e in ex.get("equipment", []))
    return cat, equip


def build_list_mocks(results, ids):
    names = load_json(os.path.join(PROJECT, "data", "muscle_names.json"))
    W = 1080

    def appbar(title, sub):
        return ('<rect width="1080" height="150" fill="#FFFFFF"/>' + text(48, 82, title, 46, 700)
                + text(48, 124, sub, 26, 400, "#6B7280")
                + '<line x1="0" y1="150" x2="1080" y2="150" stroke="#E5E7EB" stroke-width="2"/>')

    # Variante A: grosse Karte (Bild links, Muskelkarte C rechts)
    body = [appbar("Übungen", "Variante A – große Karte: Standbild + Muskelkarte C")]
    y = 176
    for ex_id in ids:
        r = results[ex_id]
        cat, equip = _ex_meta(ex_id)
        ch = 560
        body.append(f'<rect x="24" y="{y}" width="1032" height="{ch}" rx="28" fill="#FFFFFF" '
                    f'stroke="#E5E7EB" stroke-width="2"/>')
        body.append(text(56, y + 64, r["name"], 40, 700))
        body.append(text(56, y + 108, f"{cat} · {equip}", 27, 400, "#6B7280"))
        body.append(f'<rect x="48" y="{y + 136}" width="560" height="392" rx="20" fill="#F7F8FA"/>')
        body.append(nest(r["res"]["end"], 52, y + 140, 552, 384))
        body.append(f'<circle cx="104" cy="{y + 192}" r="34" fill="#111827" opacity="0.78"/>'
                    f'<path d="M94 {y + 174} L120 {y + 192} L94 {y + 210} Z" fill="#fff"/>')
        body.append(nest(render_musclemap(r["muscles"], legend=True, legend_size=36, short=True), 628, y + 132, 408, 410))
        y += ch + 24
    svg = sheet(W, y + 8, "".join(body), bg="#F3F4F6")
    pth = os.path.join(REVIEW, "liste_mock_a.svg")
    write(pth, svg)
    png(pth, os.path.join(REVIEW, "liste_mock_a.png"))
    os.remove(pth)

    # Variante B: kompakte Zeile (Bild, Text + Legende, Muskelkarte vorne/hinten)
    body = [appbar("Übungen", "Variante B – kompakte Zeile: Bild · Name + Legende · Muskelkarte")]
    y = 176
    for ex_id in ids:
        r = results[ex_id]
        cat, equip = _ex_meta(ex_id)
        rh = 330
        mus = r["muscles"]
        body.append(f'<rect x="24" y="{y}" width="1032" height="{rh}" rx="28" fill="#FFFFFF" '
                    f'stroke="#E5E7EB" stroke-width="2"/>')
        body.append(f'<rect x="44" y="{y + 20}" width="380" height="290" rx="18" fill="#F7F8FA"/>')
        body.append(nest(r["res"]["end"], 48, y + 24, 372, 282))
        tx = 448
        words, lines = r["name"].split(), [""]
        for wd in words:
            if len(lines[-1]) + len(wd) + 1 > 17 and lines[-1]:
                lines.append(wd)
            else:
                lines[-1] = (lines[-1] + " " + wd).strip()
        lines = lines[:2] if len(lines) <= 2 else [lines[0], " ".join(lines[1:])[:16] + "…"]
        fsz = 32 if max(len(q) for q in lines) <= 18 else 28
        for k, ln in enumerate(lines):
            body.append(text(tx, y + 58 + k * 38, ln, fsz, 700))
        ty = y + 58 + len(lines) * 38
        body.append(text(tx, ty, cat, 24, 400, "#6B7280"))
        ly = ty + 46
        rows = [(m, "#E53935") for m in mus.get("primary", [])] + [(m, "#1E88E5") for m in mus.get("secondary", [])]
        for mid, col in rows[:4]:
            label = names.get(mid, {}).get("kurz", mid)
            body.append(f'<circle cx="{tx + 10}" cy="{ly - 8}" r="9" fill="{col}"/>' + text(tx + 28, ly, label, 25, 500,
                                                                                         "#374151"))
            ly += 36
        body.append(nest(render_musclemap(mus), 790, y + 18, 250, 296))
        y += rh + 20
    svg = sheet(W, y + 8, "".join(body), bg="#F3F4F6")
    pth = os.path.join(REVIEW, "liste_mock_b.svg")
    write(pth, svg)
    png(pth, os.path.join(REVIEW, "liste_mock_b.png"))
    os.remove(pth)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ids", nargs="*", default=SAMPLE_IDS)
    ap.add_argument("--review", action="store_true")
    ap.add_argument("--no-samples", action="store_true")
    ap.add_argument("--anim", action="store_true", help="Clip-Karten, GIFs und tap_demo.html unter out/review/anim/")
    ap.add_argument("--no-gif", action="store_true")
    ap.add_argument("--lists", action="store_true", help="Listen-Mockups out/review/liste_mock_[ab].png")
    a = ap.parse_args()
    res = None
    if not a.no_samples:
        res = build_samples(a.ids)
        build_overview(res)
        build_index(res)
    if a.review:
        build_review()
    if a.anim or a.lists:
        res = res or build_samples(a.ids)
        if a.anim:
            build_anim(res, gif=not a.no_gif)
        if a.lists:
            build_list_mocks(res, ["kh-bankdruecken", "latzug-breit", "kh-rdl", "plank"])


if __name__ == "__main__":
    main()
