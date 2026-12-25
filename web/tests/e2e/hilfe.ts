import { expect, type Page } from "@playwright/test";

/** Sammelt Konsolen- und Seitenfehler sowie fehlgeschlagene Antworten. */
export function fehlerSammler(page: Page): string[] {
  const fehler: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") fehler.push(m.text()); });
  page.on("pageerror", (e) => fehler.push(e.message));
  page.on("response", (r) => { if (r.status() >= 400) fehler.push(`HTTP ${r.status()} ${r.url()}`); });
  return fehler;
}

/** Öffnet eine Route und wartet, bis die Seite ihre Daten geladen hat. */
export async function oeffne(page: Page, route: string, seite: string): Promise<void> {
  await page.goto(`./#${route}`);
  await expect(page.locator(`[data-seite="${seite}"]`)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

export const HAUPTSEITEN = [
  { route: "/heute", seite: "heute" },
  { route: "/plaene", seite: "plaene" },
  { route: "/uebungen", seite: "uebungen" },
  { route: "/fortschritt", seite: "fortschritt" },
  { route: "/profil", seite: "profil" },
] as const;
