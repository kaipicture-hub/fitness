import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const hier = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

// base "./": das Bundle läuft unter beliebigem Präfix (Ingress-Pfad, appassets.androidplatform.net/assets/web/).
export default defineConfig({
  root: hier("."),
  base: "./",
  resolve: {
    alias: {
      "@fitness/core": hier("../core/src/index.ts"),
      "@fitness/platform": hier("../platform/src/index.ts"),
      "@fitness/render": hier("../render/src/index.ts"),
    },
  },
  build: {
    outDir: hier("../dist"),
    emptyOutDir: true,
    target: "es2022", // Chromium >= 120 (architektur.md §5.5)
    sourcemap: false,
  },
});
