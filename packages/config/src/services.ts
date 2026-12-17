import { originals, r2 } from "./storage.js";
import { createConnection } from "mongoose";
import { Redis } from "ioredis";
import type { Logger } from "pino";
import type { Config } from "./index.js";

export function services(config: Config, log: Logger) {
  const mongo = createConnection();
  const storage = originals(
    mongo,
    config.NODE_ENV === "production" ? r2(process.env) : undefined,
  );
  const redis = new Redis(config.REDIS_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    commandTimeout: 1200,
    retryStrategy: (n) => (n <= 6 ? Math.min(250 * 2 ** n, 4000) : null),
  });
  mongo.on("error", () => log.warn("MongoDB connection error"));
  redis.on("error", () => log.warn("Redis connection error"));
  let closing = false;
  let pending: Promise<boolean> | undefined;
  let reconnectAt = 0;
  async function ping() {
    if (!closing && redis.status === "end" && Date.now() >= reconnectAt) {
      reconnectAt = Date.now() + 30000;
      void redis.connect().catch(() => log.warn("Redis reconnect failed"));
    }
    if (
      closing ||
      mongo.readyState !== 1 ||
      !mongo.db ||
      redis.status !== "ready"
    )
      return false;
    try {
      const [db, cache] = await Promise.all([
        mongo.db.command({ ping: 1 }, { timeoutMS: 1200 }),
        redis.ping(),
      ]);
      return !closing && db.ok === 1 && cache === "PONG";
    } catch {
      return false;
    }
  }
  return {
    mongo,
    storage,
    redis,
    async connect() {
      await Promise.all([
        mongo.openUri(config.MONGO_URL, {
          autoIndex: false,
          bufferCommands: false,
          serverSelectionTimeoutMS: 3000,
          connectTimeoutMS: 3000,
          maxPoolSize: 10,
        }),
        redis.connect(),
      ]);
      if (storage.enabled)
        await mongo.db!.collection("originalCleanup").createIndex({ due: 1 });
    },
    ready() {
      pending ??= ping().finally(() => {
        pending = undefined;
      });
      return pending;
    },
    async close() {
      closing = true;
      redis.disconnect();
      await mongo.close();
    },
  };
}
