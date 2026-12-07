import { expect, test } from "@playwright/test";

test("Hallo WebView lädt ohne Konsolenfehler", async ({ page }, info) => {
  const fehler: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") fehler.push(m.text()); });
  page.on("pageerror", (e) => fehler.push(e.message));
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Hallo WebView" })).toBeVisible();
  await expect(page.locator("#status")).toContainText("Plattform: web");
  await page.screenshot({ path: info.outputPath("hallo-390.png") });
  expect(fehler).toEqual([]);
});
