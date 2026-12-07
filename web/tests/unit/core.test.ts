import { describe, expect, it } from "vitest";
import { CONTENT_SCHEMA, istKompatibel, USER_SCHEMA } from "@fitness/core";

describe("core", () => {
  it("Schema-Versionen", () => {
    expect(USER_SCHEMA).toBe(1);
    expect(CONTENT_SCHEMA).toBe(1);
  });
  it("Inhaltspaket mit fremdem Schema wird ignoriert", () => {
    expect(istKompatibel({ content_schema: 1 })).toBe(true);
    expect(istKompatibel({ content_schema: 2 })).toBe(false);
  });
});
