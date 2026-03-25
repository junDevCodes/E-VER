import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated vendor assets:
    "public/draco/**/*.js",
    // Experimental harnesses that are not part of the main app surface:
    "app/(main)/fit-test/**",
    "app/vision-harness/**",
    // Legacy vision research modules are out of the current lint gate:
    "lib/vision/**",
    // Test sources are verified via Vitest and do not need app lint gating:
    "tests/**",
    "lib/**/__tests__/**",
  ]),
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
]);

export default eslintConfig;
