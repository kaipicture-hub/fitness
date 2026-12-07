import { defineConfig } from "@playwright/test";

// Pixel-9-ähnlicher Viewport (architektur.md §5 / umsetzungsplan §2: 390 × 844). Vorschau-Server auf dem gebauten Bundle.
export default defineConfig({
  testDir: "./e2e",
  outputDir: "../test-results",
  reporter: [["list"], ["html", { outputFolder: "../playwright-report", open: "never" }]],
  use: { baseURL: "http://127.0.0.1:4173/", viewport: { width: 390, height: 844 } },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: {
    command: "npm run preview",
    cwd: "..",
    url: "http://127.0.0.1:4173/",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
