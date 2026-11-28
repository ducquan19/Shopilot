import { setupServer } from "msw/node";

import { handlers } from "./handlers";

/** Request interception for Vitest. */
export const server = setupServer(...handlers);
