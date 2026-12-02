import Fastify from "fastify";

import { createAiServicesProxyClient } from "../src/clients/ai-services.ts";
import { RateLimiter } from "../src/lib/rate-limit.ts";
import { registerDataProxyRoutes } from "../src/routes/data-proxy.ts";

const aiServicesUrl = process.argv[2];
if (!aiServicesUrl) throw new Error("Expected fake ai-services URL as the first argument");

const host = "127.0.0.1";
const internalToken = "test-internal-token-that-is-long-enough";
const session = {
  userId: "26f78f6c-4c0a-48a8-93a4-d9e82c315fb7",
  workspaceId: "1c8d7461-84ee-421c-884c-fc7bdf7c7f77",
  role: "owner" as const,
};
const app = Fastify({ logger: false });
app.decorateRequest("session", null);
app.addHook("onRequest", async (request) => {
  request.session = session;
});
let baselineRss = 0;
let peakRss = 0;
let measuring = false;
const monitor = setInterval(() => {
  if (measuring) peakRss = Math.max(peakRss, process.memoryUsage().rss);
}, 2);
await registerDataProxyRoutes(app, {
  aiServices: createAiServicesProxyClient(aiServicesUrl, internalToken),
  rateLimiter: new RateLimiter(),
});
app.get("/__test/memory/arm", async () => {
  baselineRss = process.memoryUsage().rss;
  peakRss = baselineRss;
  measuring = true;
  return { baselineRss };
});
app.get("/__test/memory", async () => ({ baselineRss, peakRss }));
app.addHook("onClose", async () => clearInterval(monitor));
await app.listen({ host, port: 0 });
const address = app.server.address();
if (!address || typeof address === "string")
  throw new Error("Proxy test server did not bind a TCP port");
process.stdout.write(`${address.port}\n`);

const close = async () => {
  await app.close();
  process.exit(0);
};
process.on("SIGTERM", () => {
  void close();
});
process.on("SIGINT", () => {
  void close();
});
