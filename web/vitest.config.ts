import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const hier = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@fitness/core": hier("./core/src/index.ts"),
      "@fitness/platform": hier("./platform/src/index.ts"),
      "@fitness/render": hier("./render/src/index.ts"),
    },
  },
  // Dateien mit `node:test` laufen über `npm run test:node` (Vitest meldet sie sonst als „No test suite found“).
  test: {
    include: ["tests/unit/**/*.test.ts", "core/tests/**/*.test.ts"],
    exclude: ["core/tests/store-ux.test.ts", "core/tests/training-steigerung.test.ts"],
    environment: "node",
    testTimeout: 60_000,
  },
});
