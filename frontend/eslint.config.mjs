// @ts-check
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

import { ignores, prettier, typescriptRules } from "../eslint.base.mjs";

const here = dirname(fileURLToPath(import.meta.url));

/** Every folder in src/features is one feature (ADR-0003). */
const features = readdirSync(join(here, "src/features"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

/**
 * Import boundaries from ADR-0003:
 *   app/ → features/ → components/ and lib/
 *   components/ never imports features/; features never import each other.
 */
const importBoundaries = {
  files: ["src/**/*.{ts,tsx}"],
  rules: {
    "import/no-restricted-paths": [
      "error",
      {
        basePath: here,
        zones: [
          {
            target: "./src/components",
            from: ["./src/features", "./src/app", "./src/mocks"],
            message: "components/ must not import features/, app/ or mocks/ (ADR-0003).",
          },
          {
            target: "./src/lib",
            from: ["./src/features", "./src/components", "./src/app", "./src/mocks"],
            message: "lib/ must not import features/, components/, app/ or mocks/ (ADR-0003).",
          },
          {
            target: "./src/features",
            from: ["./src/app", "./src/mocks"],
            message: "features/ must not import app/ or mocks/ (ADR-0003).",
          },
          ...features.map((feature) => ({
            target: `./src/features/${feature}`,
            from: "./src/features",
            except: [`./${feature}`],
            message:
              "A feature must not import another feature (ADR-0003). Move shared code to components/ or lib/.",
          })),
        ],
      },
    ],
  },
};

const config = [
  ignores,
  { ignores: ["public/mockServiceWorker.js"] },
  ...nextVitals,
  ...nextTypescript,
  typescriptRules,
  importBoundaries,
  prettier,
];

export default config;
