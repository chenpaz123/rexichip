import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**", "out/**", "build/**", "next-env.d.ts",
    // shortcut: legacy CJS never linted, lint when P1 ports controllers to TS.
    "public/**", "src/**", "scripts/**",
    // config files and the Pi script are not app code
    "jest.config.js",
  ]),
]);

export default eslintConfig;
