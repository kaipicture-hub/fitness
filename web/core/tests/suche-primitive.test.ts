import { describe, expect, it } from "./harness.ts";
import { ladeGolden } from "./suche-daten.ts";
import { dl, norm, stem } from "../src/suche/index.ts";

const P = ladeGolden<{
  dl: { a: string; b: string; d: number; max: number }[];
  norm: { in: string; norm: string }[];
  stem: { in: string; stem: string }[];
}>("primitive.json");

describe("Golden: Primitive (norm/stem/dl)", () => {
  it(`norm (${P.norm.length})`, () => {
    expect(P.norm.length).toBe(902);
    for (const f of P.norm) expect(norm(f.in)).toBe(f.norm);
  });
  it(`stem (${P.stem.length})`, () => {
    expect(P.stem.length).toBe(1417);
    for (const f of P.stem) expect(stem(f.in)).toBe(f.stem);
  });
  it(`dl (${P.dl.length})`, () => {
    expect(P.dl.length).toBe(9748);
    for (const f of P.dl) expect(dl(f.a, f.b, f.max)).toBe(f.d);
  });
});
