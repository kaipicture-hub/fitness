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
  test: { include: ["tests/unit/**/*.test.ts", "core/tests/**/*.test.ts", "ui/test/**/*.test.ts"], environment: "node" },
});
