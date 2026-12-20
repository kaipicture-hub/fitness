import { test } from "node:test";
import assert from "node:assert/strict";
import { steigerungErlaubt } from "../src/index.ts";

test("L1: Steigerungsvorschläge nur ohne PEM-Risiko bei Long Covid", () => {
  assert.equal(steigerungErlaubt([]), true);
  assert.equal(steigerungErlaubt([{ condition_id: "ruecken", antworten: {} }]), true);
  assert.equal(steigerungErlaubt([{ condition_id: "long-covid", antworten: { pem: "nein" } }]), true);
  for (const pem of ["manchmal", "oft", "unklar"]) assert.equal(steigerungErlaubt([{ condition_id: "long-covid", antworten: { pem } }]), false, pem);
  assert.equal(steigerungErlaubt([{ condition_id: "long-covid", antworten: {} }]), false, "fehlende Antwort = streng");
  assert.equal(steigerungErlaubt([{ condition_id: "long-covid", aktiv: false, antworten: { pem: "oft" } }]), true, "inaktive Beschwerde zählt nicht");
});
