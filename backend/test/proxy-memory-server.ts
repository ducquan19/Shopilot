import Fastify from "fastify";

import { createAiServicesProxyClient } from "../src/clients/ai-services.ts";
import { registerDataProxyRoutes } from "../src/routes/data-proxy.ts";

const aiServicesUrl = process.argv[2];
if (!aiServicesUrl) throw new Error("Expected fake ai-services URL as the first argument");

const config = {
  PORT: 0,
  HOST: "127.0.0.1",
  DATABASE_URL: "postgresql://unused:unused@localhost/unused",
  AI_SERVICES_URL: aiServicesUrl,
  INTERNAL_TOKEN: "test-internal-token-that-is-long-enough",
  NODE_ENV: "development" as const,
};
const app = Fastify({ logger: false });
let baselineRss = 0;
let peakRss = 0;
let measuring = false;
const monitor = setInterval(() => {
  if (measuring) peakRss = Math.max(peakRss, process.memoryUsage().rss);
}, 2);
await registerDataProxyRoutes(app, {
  config,
  aiServices: createAiServicesProxyClient(config.AI_SERVICES_URL, config.INTERNAL_TOKEN),
});
app.get("/__test/memory/arm", async () => {
  baselineRss = process.memoryUsage().rss;
  peakRss = baselineRss;
  measuring = true;
  return { baselineRss };
});
app.get("/__test/memory", async () => ({ baselineRss, peakRss }));
app.addHook("onClose", async () => clearInterval(monitor));
await app.listen({ host: config.HOST, port: config.PORT });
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
