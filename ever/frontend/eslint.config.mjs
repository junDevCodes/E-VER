import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const __dirname = dirname(fileURLToPath(import.meta.url));

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{ts,tsx,mts}"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: __dirname,
      },
    },
    settings: {
      "import/resolver": {
        typescript: {
          project: "./tsconfig.json",
        },
      },
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Static assets and vendored scripts should not be lint targets.
    "public/**",
    // E2E specs are excluded from the app tsconfig and use separate tooling.
    "tests/e2e/**",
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
