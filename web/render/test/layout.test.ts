import assert from "node:assert/strict";
import { test } from "node:test";
import { berechneBuehne, maxHoehe, pruefeLayout, quotient, type AnsichtMass } from "../src/layout.ts";
import { muskelModell, farbeFuerFlaeche, tiefeMuskeln, MUSKEL_FARBE, DEHNUNG_SCHRAFFUR_CSS } from "../src/muskeln.ts";

// viewBoxen aus den Posen-Dateien
const BEINPRESSE: AnsichtMass[] = [{ id: "seite", breite: 252.7, hoehe: 148.5 }, { id: "ruecken", breite: 130.5, hoehe: 174 }];
const LIEGESTUETZ: AnsichtMass[] = [{ id: "seite", breite: 216.9, hoehe: 149 }, { id: "front", breite: 142, hoehe: 186.9 }];
const LATZUG: AnsichtMass[] = [{ id: "a", breite: 100, hoehe: 100 }, { id: "b", breite: 120, hoehe: 100 }];

test("q ≤ 1,6 → nebeneinander, gleiche Höhe (flex = Seitenverhältnis)", () => {
  const l = berechneBuehne({ ansichten: LATZUG, breite: 358 });
  assert.equal(l.modus, "nebeneinander");
  assert.equal(l.grund, null);
  assert.deepEqual(l.felder.map((f) => f.flex), [1, 1.2]);
  assert.ok(l.felder.every((f) => f.maxHoehe === null));
  assert.deepEqual(pruefeLayout(l), []);
});

test("q > 1,6 → gestapelt, breite Ansicht oben, hohe ≤ 0,9 × Breite", () => {
  for (const a of [BEINPRESSE, LIEGESTUETZ]) {
    assert.ok(quotient(a) > 1.6);
    const l = berechneBuehne({ ansichten: a, breite: 358 });
    assert.equal(l.modus, "gestapelt");
    assert.equal(l.grund, "q");
    assert.equal(l.felder[0]?.reihenfolge, 0, "breite Ansicht zuerst");
    assert.equal(l.felder[1]?.reihenfolge, 1);
    assert.equal(l.felder[0]?.maxHoehe, null);
    assert.ok((l.felder[1]?.maxHoehe ?? 1e9) <= Math.round(358 * 0.9));
  }
});

test("Reihenfolge: breite Ansicht oben auch wenn sie an zweiter Stelle steht", () => {
  const l = berechneBuehne({ ansichten: [...BEINPRESSE].reverse(), breite: 358 });
  assert.equal(l.modus, "gestapelt");
  assert.equal(l.felder.find((f) => f.id === "seite")?.reihenfolge, 0);
});

test("Grenze: q = 1,6 nebeneinander, knapp darüber gestapelt", () => {
  const a: AnsichtMass[] = [{ id: "a", breite: 160, hoehe: 100 }, { id: "b", breite: 100, hoehe: 100 }];
  assert.equal(berechneBuehne({ ansichten: a, breite: 300 }).modus, "nebeneinander");
  const b: AnsichtMass[] = [{ id: "a", breite: 161, hoehe: 100 }, { id: "b", breite: 100, hoehe: 100 }];
  assert.equal(berechneBuehne({ ansichten: b, breite: 300 }).modus, "gestapelt");
});

test("Marker-Ansicht < 45 % Breite erzwingt Stapeln trotz q ≤ 1,6", () => {
  // q = 1,5; schmale Ansicht hat nur 0,4 Anteil
  const a: AnsichtMass[] = [{ id: "breit", breite: 150, hoehe: 100 }, { id: "schmal", breite: 100, hoehe: 100 }];
  assert.equal(berechneBuehne({ ansichten: a, breite: 300 }).modus, "nebeneinander");
  const l = berechneBuehne({ ansichten: a, breite: 300, markerAnsichten: ["schmal"] });
  assert.equal(l.modus, "gestapelt");
  assert.equal(l.grund, "marker");
  assert.ok((l.felder.find((f) => f.id === "schmal")?.figurAnteil ?? 0) >= 0.45);
});

test("Marker-Ansicht bekommt nie weniger als 45 % Breite (auch sehr hohe Ansicht)", () => {
  const hoch: AnsichtMass[] = [{ id: "breit", breite: 300, hoehe: 100 }, { id: "hoch", breite: 100, hoehe: 250 }]; // ar 0,4
  const l = berechneBuehne({ ansichten: hoch, breite: 358, markerAnsichten: ["hoch"] });
  assert.equal(l.modus, "gestapelt");
  assert.ok((l.felder.find((f) => f.id === "hoch")?.figurAnteil ?? 0) >= 0.45 - 1e-9);
  assert.deepEqual(pruefeLayout(l), []);
});

test("Beinpresse/Liegestütz mit Marker in der hohen Ansicht: ≥ 45 % bei 390 px", () => {
  for (const [a, m] of [[BEINPRESSE, "ruecken"], [LIEGESTUETZ, "front"]] as const) {
    const l = berechneBuehne({ ansichten: a, breite: 358, markerAnsichten: [m] });
    const f = l.felder.find((x) => x.id === m);
    assert.ok((f?.figurAnteil ?? 0) >= 0.45, `${m}: ${f?.figurAnteil}`);
    assert.ok((f?.maxHoehe ?? 0) <= 358 * 0.9 + 1);
  }
});

test("maxHoehe: 0,9 × Breite, nie über der Höhe bei voller Breite", () => {
  assert.equal(maxHoehe(358, 0.75, false), Math.round(358 * 0.9));
  assert.equal(maxHoehe(358, 2, false), Math.round(358 / 2)); // breite Ansicht: volle Breite ist niedriger
  assert.equal(maxHoehe(400, 0.4, true), Math.round(400 * 0.45 / 0.4));
});

test("Einzelansicht (Umschalter): volle Breite, hohe Ansicht begrenzt", () => {
  const l = berechneBuehne({ ansichten: BEINPRESSE, breite: 358, nurIndex: 1 });
  assert.equal(l.modus, "einzeln");
  assert.equal(l.felder.length, 1);
  assert.equal(l.felder[0]?.id, "ruecken");
  assert.ok((l.felder[0]?.maxHoehe ?? 1e9) <= 322);
  assert.equal(berechneBuehne({ ansichten: BEINPRESSE, breite: 358, nurIndex: 0 }).felder[0]?.maxHoehe, null);
  assert.equal(berechneBuehne({ ansichten: [BEINPRESSE[0] as AnsichtMass], breite: 358 }).modus, "einzeln");
});

test("pruefeLayout meldet Regelverstöße", () => {
  const l = berechneBuehne({ ansichten: BEINPRESSE, breite: 358 });
  const kaputt = { ...l, modus: "nebeneinander" as const };
  assert.ok(pruefeLayout(kaputt).length > 0);
});

// ------------------------------------------------------------------ Muskelmodell
const NAMEN = { brust: { name: "Brust", kurz: "Brust" }, quad: { name: "Quadrizeps", kurz: "Quadrizeps" }, rot: { name: "Rotatoren außen", kurz: "Rotatoren außen" }, bizeps: { name: "Bizeps" } };

test("Farben: Haupt #E53935, Neben #1E88E5, Dehnung #43A047", () => {
  assert.deepEqual(MUSKEL_FARBE, { haupt: "#E53935", neben: "#1E88E5", dehnung: "#43A047" });
});

test("Kraft: Haupt rot, Neben blau, keine Schraffur", () => {
  const m = muskelModell({ primary: ["brust"], secondary: ["bizeps"], art: "kraft" }, NAMEN);
  assert.deepEqual(m.gruppen.map((g) => g.rolle), ["haupt", "neben"]);
  assert.equal(m.gruppen[0]?.eintraege[0]?.farbe, "#E53935");
  assert.equal(m.gruppen[1]?.eintraege[0]?.farbe, "#1E88E5");
  assert.ok(m.gruppen.flatMap((g) => g.eintraege).every((e) => !e.schraffur));
});

test("Dehnung: gedehnte Muskeln IMMER schraffiert (Legende/Chips), beteiligte blau ohne", () => {
  const m = muskelModell({ primary: ["quad"], secondary: ["bizeps"], art: "dehnung" }, NAMEN);
  assert.deepEqual(m.gruppen.map((g) => g.rolle), ["gedehnt", "beteiligt"]);
  const g = m.gruppen[0]?.eintraege[0];
  assert.equal(g?.schraffur, true);
  assert.equal(g?.farbe, "#43A047");
  assert.equal(m.gruppen[1]?.eintraege[0]?.schraffur, false);
  assert.match(DEHNUNG_SCHRAFFUR_CSS, /repeating-linear-gradient\(45deg/);
});

test("Karte: Dehnung füllt mit Muster, nie mit Volltonfarbe", () => {
  const d = { primary: ["quad"], secondary: [], art: "dehnung" as const };
  assert.equal(farbeFuerFlaeche(d, "quad", false)?.fill, "url(#ffDehnung)");
  assert.equal(farbeFuerFlaeche({ ...d, art: "kraft" }, "quad", false)?.fill, "#E53935");
});

test("Tiefe Muskeln: nur sichtbar und gestrichelt, wenn aktiv", () => {
  const m = { primary: ["rot"], secondary: [], art: "kraft" as const };
  assert.deepEqual(farbeFuerFlaeche(m, "rot", true), { fill: "#E53935", gestrichelt: true, sichtbar: true });
  assert.equal(farbeFuerFlaeche(m, "andere", true)?.sichtbar, false);
  assert.equal(farbeFuerFlaeche(m, "andere", false), null);
});

test("tiefeMuskeln erkennt data-tief unabhängig von der Attributreihenfolge; Legende markiert (tief)", () => {
  const svg = '<svg><path data-m="rot" data-tief="1" d=""/><path data-tief="1" d="" data-m="zwerch"/><path data-m="brust" d=""/></svg>';
  const tief = tiefeMuskeln(svg);
  assert.deepEqual([...tief].sort(), ["rot", "zwerch"]);
  const m = muskelModell({ primary: ["rot"], secondary: ["brust"] }, NAMEN, tief);
  assert.equal(m.gruppen[0]?.eintraege[0]?.tief, true);
  assert.equal(m.gruppen[1]?.eintraege[0]?.tief, false);
});

test("Unbekannte Muskel-ID: Anzeige mit ID, in unbekannt gemeldet", () => {
  const m = muskelModell({ primary: ["xyz"], secondary: [] }, NAMEN);
  assert.deepEqual(m.unbekannt, ["xyz"]);
  assert.equal(m.gruppen[0]?.eintraege[0]?.name, "xyz");
  assert.equal(muskelModell({ primary: [], secondary: [] }, NAMEN).leer, true);
});
