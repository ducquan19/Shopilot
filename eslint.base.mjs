// Shared ESLint base config for every TypeScript workspace (frontend, backend, packages/*).
// Workspaces import it from their own eslint.config.mjs and add their own rules.
import eslintConfigPrettier from "eslint-config-prettier/flat";
import tseslint from "typescript-eslint";

export const ignores = {
  ignores: [
    "**/node_modules/**",
    "**/.next/**",
    "**/dist/**",
    "**/coverage/**",
    "**/playwright-report/**",
    "**/test-results/**",
    "**/next-env.d.ts",
    "packages/api-types/src/**",
  ],
};

/** TypeScript rules shared by all workspaces (AGENTS.md: strict, no `any`). */
export const typescriptRules = {
  files: ["**/*.{ts,tsx,mts,cts}"],
  rules: {
    "@typescript-eslint/no-explicit-any": "error",
    "@typescript-eslint/no-unused-vars": [
      "error",
      { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
    ],
    "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
  },
};

/** Must stay last: turns off stylistic rules that conflict with Prettier. */
export const prettier = eslintConfigPrettier;

const base = [ignores, ...tseslint.configs.recommended, typescriptRules, prettier];

export default base;
