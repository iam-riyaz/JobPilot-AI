import { discoveryAI, discoveryWorker } from "@jobpilot/ai";
let stopDiscovery: (() => Promise<void>) | undefined;
import { resumeWorker } from "./resumes.js";
let stopResumes: (() => Promise<void>) | undefined;
import { Gemini, settings, embedding, startQueue } from "@jobpilot/ai";
let ai: Awaited<ReturnType<typeof startQueue>> | undefined;
import { loadConfig, logger, services, onShutdown } from "@jobpilot/config";
const config = loadConfig();
const log = logger(config.LOG_LEVEL).child({ service: "worker" });
const dependencies = services(config, log);
let monitor: NodeJS.Timeout | undefined;
let stopped = false;
async function close() {
  stopped = true;
  clearInterval(monitor);
  await stopDiscovery?.();
  await stopResumes?.();
  await ai?.close();
  await dependencies.close();
}
onShutdown(close);
try {
  await dependencies.connect();
  if (!stopped) {
    let client: Gemini | undefined;
    if (process.env.AI_ENABLED === "true") {
      const cfg = settings.parse(process.env);
      client = new Gemini(process.env.GEMINI_API_KEY ?? "");
      await client.check(embedding);
      if (cfg.AI_GENERATION_MODEL) await client.check(cfg.AI_GENERATION_MODEL);
      ai = await startQueue(dependencies, config.REDIS_URL, client, cfg);
      if (process.env.DISCOVERY_AI === "true")
        stopDiscovery = discoveryWorker(
          dependencies.mongo.db!,
          discoveryAI(dependencies.mongo.db!, client, cfg),
          config.REDIS_URL,
          () => log.error("Discovery queue unavailable"),
        );
    }
    stopResumes = await resumeWorker(
      dependencies,
      config.REDIS_URL,
      client,
      process.env,
      () => log.error("Resume queue unavailable"),
    );
    log.info({ aiEnabled: !!ai }, "Worker connected");
    monitor = setInterval(() => {
      void dependencies
        .ready()
        .then((ok) => {
          if (!ok && !stopped) {
            log.error("Worker dependencies unavailable");
            process.exitCode = 1;
            return close();
          }
        })
        .catch(() => {
          process.exitCode = 1;
        });
    }, 15000);
  }
} catch {
  log.error("Worker startup failed");
  process.exitCode = 1;
  await close();
}
