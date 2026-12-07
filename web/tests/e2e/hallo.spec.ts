import { expect, test } from "@playwright/test";

test("App startet auf „Heute“, Navigation funktioniert, keine Konsolenfehler", async ({ page }, info) => {
  const fehler: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") fehler.push(m.text()); });
  page.on("pageerror", (e) => fehler.push(e.message));
  await page.goto("./");
  const nav = page.getByRole("navigation");
  await expect(nav).toBeVisible();
  for (const tab of ["Pläne", "Übungen", "Fortschritt", "Heute"]) {
    await nav.getByRole("link", { name: tab }).click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  await page.screenshot({ path: info.outputPath("start-390.png") });
  expect(fehler).toEqual([]);
});
