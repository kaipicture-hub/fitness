// axe-core auf den Hauptseiten (hell und dunkel). Bricht bei „serious“/„critical“ ab; alles Übrige steht im Anhang.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { HAUPTSEITEN, oeffne } from "./hilfe.ts";

const SEITEN = [...HAUPTSEITEN, { route: "/uebungen/liegestuetz", seite: "uebung-detail" }, { route: "/einstellungen", seite: "einstellungen" }, { route: "/start", seite: "start" }];

for (const thema of ["light", "dark"] as const) {
  for (const { route, seite } of SEITEN) {
    test(`axe ${thema} ${route}`, async ({ page }, info) => {
      await page.emulateMedia({ colorScheme: thema, reducedMotion: "reduce" });
      await oeffne(page, route, seite);
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      await info.attach("axe.json", { body: JSON.stringify(r.violations, null, 2), contentType: "application/json" });
      const schwer = r.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 5).join(", ")}`);
      expect(schwer).toEqual([]);
    });
  }
}
