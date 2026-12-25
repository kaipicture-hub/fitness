import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

// Ziel: echte Fehler brechen CI ab; Stilfragen nur als Warnung (vorhandenen Code nicht massenhaft umformatieren).
export default tseslint.config(
  { ignores: ["dist/", "dist-check/", "check-screens/", "coverage/", "playwright-report/", "test-results/", "node_modules/", "**/*.js"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: "warn" },
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/no-unused-expressions": "warn",
      "@typescript-eslint/ban-ts-comment": ["error", { "ts-ignore": "allow-with-description" }],
      "prefer-const": "warn",
      "no-useless-escape": "warn",
      "no-setter-return": "warn",
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
  {
    // Prüfskripte: Node-Skripte, deren page.evaluate-Funktionen im Browser laufen.
    files: ["**/*.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: { "no-unused-vars": "off", "@typescript-eslint/no-unused-vars": "warn" },
  },
);
