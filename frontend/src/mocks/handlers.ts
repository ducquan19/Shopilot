import { authHandlers } from "./auth-handlers";

export { demoMe } from "./session";

/** All MSW handlers, one group per contract area. */
export const handlers = [...authHandlers];
