import assert from "node:assert/strict";
import { test } from "node:test";
import { passe, pfadAusHash, type Route } from "../src/lib/pfad.ts";

const r = (pfad: string): Route => ({ pfad, titel: "seite.heute.titel", render: () => ({}) as HTMLElement });

test("pfadAusHash", () => {
  assert.equal(pfadAusHash(""), "/");
  assert.equal(pfadAusHash("#/heute"), "/heute");
  assert.equal(pfadAusHash("#heute"), "/heute");
  assert.equal(pfadAusHash("#/uebungen?q=bank"), "/uebungen");
});

test("passe: feste Pfade, Parameter, kein Treffer", () => {
  const routen = [r("/heute"), r("/uebungen/:id")];
  assert.equal(passe(routen, "/heute")?.route.pfad, "/heute");
  assert.deepEqual(passe(routen, "/uebungen/bankdruecken%20flach")?.params, { id: "bankdruecken flach" });
  assert.equal(passe(routen, "/uebungen"), null);
  assert.equal(passe(routen, "/heute/x"), null);
});
