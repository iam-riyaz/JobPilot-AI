import { identity } from "./identity.js";
import { createServer } from "node:http";
import { once } from "node:events";
import { loadConfig, logger, onShutdown, services } from "@jobpilot/config";
import { createApp } from "./app.js";
const config = loadConfig();
const log = logger(config.LOG_LEVEL).child({ service: "api" });
const dependencies = services(config, log);
let draining = false;
const security = await (async () => {
  try {
    await dependencies.connect();
    return await identity(dependencies, process.env);
  } catch {
    log.fatal("Identity initialization failed");
    await dependencies.close();
    process.exit(1);
  }
})();
const app = createApp(
  config,
  log,
  async () => !draining && (await dependencies.ready()) && !draining,
  security,
);
if (process.env.TRUSTED_PROXY_IP) {
  const { isIP } = await import("node:net");
  if (!isIP(process.env.TRUSTED_PROXY_IP))
    throw Error("Invalid trusted proxy IP");
  app.set("trust proxy", process.env.TRUSTED_PROXY_IP);
}
const server = createServer(
  {
    requestTimeout: config.REQUEST_TIMEOUT_MS,
    headersTimeout: Math.min(5000, config.REQUEST_TIMEOUT_MS),
    connectionsCheckingInterval: 1000,
    keepAliveTimeout: 5000,
  },
  app,
);
async function close() {
  draining = true;
  if (server.listening)
    await new Promise<void>((resolve) => server.close(() => resolve()));
  await dependencies.close();
  log.info("API closed");
}
onShutdown(close);
try {
  server.listen(config.PORT, config.HOST);
  await once(server, "listening");
  log.info({ port: config.PORT }, "Listening");

  log.info("Dependencies connected");
} catch {
  log.error("API startup failed");
  process.exitCode = 1;
  await close();
}
