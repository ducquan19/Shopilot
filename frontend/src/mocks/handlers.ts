import { authHandlers } from "./auth-handlers";
import { chatHandlers } from "./chat-handlers";
import { dataHandlers } from "./data-handlers";
import { importsHandlers } from "./imports-handlers";
import { overviewHandlers } from "./overview-handlers";
import { recommendationsHandlers } from "./recommendations-handlers";
import { rulesHandlers } from "./rules-handlers";

export { demoMe } from "./session";

/** All MSW handlers, one group per contract area. */
export const handlers = [
  ...authHandlers,
  ...importsHandlers,
  ...dataHandlers,
  ...rulesHandlers,
  ...overviewHandlers,
  ...recommendationsHandlers,
  ...chatHandlers,
];
