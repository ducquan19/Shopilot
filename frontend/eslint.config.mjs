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
const boundaryZones = [
  {
    target: "./src/components",
    from: ["./src/features", "./src/app"],
    message: "components/ must not import features/ or app/ (ADR-0003).",
  },
  {
    target: "./src/lib",
    from: ["./src/features", "./src/components", "./src/app"],
    message: "lib/ must not import features/, components/ or app/ (ADR-0003).",
  },
  {
    target: "./src/features",
    from: "./src/app",
    message: "features/ must not import app/ (ADR-0003).",
  },
  ...features.map((feature) => ({
    target: `./src/features/${feature}`,
    from: "./src/features",
    except: [`./${feature}`],
    message:
      "A feature must not import another feature (ADR-0003). Move shared code to components/ or lib/.",
  })),
];

/** API mocks (MSW) are wired in only by app/providers.tsx; tests may import them. */
const mockZones = ["./src/components", "./src/lib", "./src/features"].map((target) => ({
  target,
  from: "./src/mocks",
  message: "Only app/ and tests may import mocks/ (MSW).",
}));

const restrictedPaths = (zones) => ({
  "import/no-restricted-paths": ["error", { basePath: here, zones }],
});

const importBoundaries = [
  { files: ["src/**/*.{ts,tsx}"], rules: restrictedPaths(boundaryZones) },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}"],
    rules: restrictedPaths([...boundaryZones, ...mockZones]),
  },
];

const config = [
  ignores,
  { ignores: ["public/mockServiceWorker.js"] },
  ...nextVitals,
  ...nextTypescript,
  typescriptRules,
  ...importBoundaries,
  prettier,
];

export default config;
