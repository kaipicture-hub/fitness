import assert from "node:assert/strict";
import { test } from "node:test";
import { formatZahl, klemmen, parseZahl, schrittWeiter } from "../src/lib/zahl.ts";

test("formatZahl: Komma, keine überflüssigen Nullen", () => {
  assert.equal(formatZahl(47.5), "47,5");
  assert.equal(formatZahl(45), "45");
  assert.equal(formatZahl(0.1 + 0.2), "0,3");
  assert.equal(formatZahl(-0.0001), "0");
  assert.equal(formatZahl(12.345, 2), "12,35");
});

test("parseZahl: Komma/Punkt, Müll → null", () => {
  assert.equal(parseZahl("47,5"), 47.5);
  assert.equal(parseZahl(" 12 "), 12);
  assert.equal(parseZahl("67,"), 67);
  assert.equal(parseZahl(""), null);
  assert.equal(parseZahl("abc"), null);
  assert.equal(parseZahl("1,2,3"), null);
});

test("schrittWeiter: kein Einrasten, Grenzen, keine Gleitkommafehler", () => {
  assert.equal(schrittWeiter(67, 1, 2.5, 0, 500), 69.5);
  assert.equal(schrittWeiter(0.1, 1, 0.2, 0, 10), 0.3);
  assert.equal(schrittWeiter(1, -1, 2.5, 0, 10), 0);
  assert.equal(schrittWeiter(499, 1, 2.5, 0, 500), 500);
});

test("klemmen: Raster und Grenzen", () => {
  assert.equal(klemmen(46.1, 0, 500, 2.5), 45);
  assert.equal(klemmen(-3, 0, 500, 1), 0);
  assert.equal(klemmen(900, 0, 500, 1), 500);
});
