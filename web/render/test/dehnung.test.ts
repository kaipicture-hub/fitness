// Dauerprüfung über die echten Daten: bei Dehnung/Mobilität ist alles Gedehnte (auch sekundär) grün schraffiert.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { muskelModell, alleEintraege, farbeFuerFlaeche, zeichenMuskeln, MUSKEL_FARBE } from "../src/muskeln.ts";
import type { Muskeln } from "../src/fitfig.ts";

const lies = <T>(n: string): T => JSON.parse(readFileSync(new URL(`../../../data/${n}`, import.meta.url), "utf8")) as T;
const muskeln = lies<Record<string, Muskeln>>("muscles.json");
const katalog = lies<{ id: string; category: string; muskel_rolle: string }[]>("exercises.json");
const faelle = katalog.filter((x) => x.category === "mobilitaet" || x.muskel_rolle === "dehnung");

test("Jede Dehnung/Mobilität: gedehnte Muskeln schraffiert grün, übrige Nebenmuskeln blau", () => {
  assert.ok(faelle.length >= 60, `${faelle.length} Fälle`);
  for (const x of faelle) {
    const m = muskeln[x.id];
    assert.ok(m, `${x.id}: fehlt in muscles.json`);
    const dehnung = x.muskel_rolle === "dehnung";
    assert.equal(m.art === "dehnung", dehnung, `${x.id}: art ${m.art}`);
    // jede Dehnung mit Nebenmuskeln muss ausdrücklich entschieden sein (auch „keiner“ = [])
    if (dehnung && m.secondary.length) assert.ok(Array.isArray(m.gedehnt), `${x.id}: gedehnt fehlt`);
    const gedehnt = new Set(dehnung ? [...m.primary, ...(m.gedehnt ?? [])] : []);
    const eintraege = alleEintraege(muskelModell(m, {}));
    assert.equal(eintraege.length, m.primary.length + m.secondary.length, x.id);
    for (const e of eintraege) {
      const fill = farbeFuerFlaeche(m, e.id, false)?.fill;
      if (gedehnt.has(e.id)) {
        assert.deepEqual([e.schraffur, e.farbe, e.rolle, fill], [true, MUSKEL_FARBE.dehnung, "gedehnt", "url(#ffDehnung)"], `${x.id}/${e.id}`);
      } else {
        const soll = !dehnung && m.primary.includes(e.id) ? MUSKEL_FARBE.haupt : MUSKEL_FARBE.neben;
        assert.deepEqual([e.schraffur, e.farbe, fill], [false, soll, soll], `${x.id}/${e.id}`);
      }
    }
  }
});

test("Fachliche Stichproben: mitgedehnt schraffiert, arbeitend blau", () => {
  const soll: [string, string, boolean][] = [
    ["brustdehnung-tuer", "schulter-vorne", true],
    ["hueftbeuger-dehnung-kniend", "quadrizeps", true],
    ["vorbeuge-sitzend", "waden", true],
    ["herabschauender-hund", "latissimus", true],
    ["herabschauender-hund", "schulter-vorne", false],
    ["inchworm", "trizeps", false],
    ["hueft-cars", "gesaess-seite", false],
    ["inchworm", "schulter-vorne", false],
    ["froschdehnung", "gesaess", true],
    ["thread-the-needle", "bauch-seitlich", true],
    ["lat-dehnung-stehend", "saegemuskel", false],
  ];
  for (const [id, muskel, schraffiert] of soll) {
    const z = zeichenMuskeln(muskeln[id]!);
    assert.equal(z.primary.includes(muskel), schraffiert, `${id}/${muskel}`);
    assert.equal(z.secondary.includes(muskel), !schraffiert, `${id}/${muskel}`);
  }
});

test("Kraftübung: Zeichensicht unverändert (gedehnt wird ignoriert)", () => {
  const m: Muskeln = { primary: ["a"], secondary: ["b"], gedehnt: ["b"], art: "kraft" };
  assert.equal(zeichenMuskeln(m), m);
});

test("Aktive Mobilisation (CARs, Kreisen, Wand-Engel): Muskeln arbeiten, keine Dehnungsschraffur", () => {
  for (const id of ["schulter-cars", "hueft-cars", "armkreisen", "hueftkreisen", "fusskreisen", "wand-engel"]) {
    const m = muskeln[id]!;
    assert.notEqual(m.art, "dehnung", id);
    assert.ok(alleEintraege(muskelModell(m, {})).every((e) => !e.schraffur), id);
  }
});
