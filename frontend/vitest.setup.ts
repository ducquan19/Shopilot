import * as matchers from "@testing-library/jest-dom/matchers";
import { cleanup } from "@testing-library/react";
import { afterEach, expect } from "vitest";

// Register jest-dom matchers on this file's `expect`. Importing "@testing-library/jest-dom/vitest"
// lets jest-dom resolve its own copy of vitest, which intermittently extends a different instance.
expect.extend(matchers);

afterEach(() => {
  cleanup();
});
