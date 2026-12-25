// Smoke gegen den echten Vite-Build (mit Inhaltspaket unter dist/content): Start, Navigation, Übungsliste mit Inhalten.
import { expect, test } from "@playwright/test";
import { fehlerSammler, HAUPTSEITEN, oeffne } from "./hilfe.ts";

test("Erster Start führt zur Einrichtung", async ({ page }) => {
  const fehler = fehlerSammler(page);
  await page.goto("./");
  await expect(page.locator('[data-seite="start"][data-bereit]')).toBeVisible();
  expect(fehler).toEqual([]);
});

test("Hauptseiten laden ohne Fehler, Navigation funktioniert", async ({ page }, info) => {
  const fehler = fehlerSammler(page);
  for (const { route, seite } of HAUPTSEITEN) await oeffne(page, route, seite);
  await oeffne(page, "/heute", "heute");
  const nav = page.getByRole("navigation");
  for (const [tab, seite] of [["Pläne", "plaene"], ["Übungen", "uebungen"], ["Fortschritt", "fortschritt"], ["Heute", "heute"]] as const) {
    await nav.getByRole("link", { name: tab }).click();
    await expect(page.locator(`[data-seite="${seite}"]`)).toBeVisible();
  }
  await page.screenshot({ path: info.outputPath("start-390.png") });
  expect(fehler).toEqual([]);
});

test("Inhaltspaket ist da: Übungsliste und Detail", async ({ page }) => {
  const fehler = fehlerSammler(page);
  await oeffne(page, "/uebungen", "uebungen");
  await expect(page.locator(".seite-liste[data-bereit]")).toBeVisible();
  await oeffne(page, "/uebungen/liegestuetz", "uebung-detail");
  await expect(page.locator(".seite-detail[data-bereit]")).toBeVisible();
  expect(fehler).toEqual([]);
});
