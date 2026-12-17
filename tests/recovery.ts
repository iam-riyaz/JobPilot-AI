import { createServer, connect, type Socket } from "node:net";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import {
  services,
  environment,
  logger,
} from "../packages/config/dist/index.js";
import { createApp } from "../apps/api/dist/app.js";
import { identity } from "../apps/api/dist/identity.js";

async function bridge(port: number) {
  const sockets = new Set<Socket>();
  let blocked = false;
  const server = createServer((client) => {
    if (blocked) {
      client.destroy();
      return;
    }
    const backend = connect(port, "127.0.0.1");
    sockets.add(client);
    const close = () => {
      client.destroy();
      backend.destroy();
      sockets.delete(client);
    };
    for (const socket of [client, backend])
      socket.on("error", close).on("close", close);
    client.pipe(backend).pipe(client);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  return {
    port: addr.port,
    cut() {
      blocked = true;
      for (const s of sockets) s.destroy();
    },
    restore() {
      blocked = false;
    },
    close() {
      server.close();
      for (const s of sockets) s.destroy();
    },
  };
}
await test(
  "isolated dependency loss and recovery on one API instance",
  { timeout: 60000 },
  async (t) => {
    const mongo = await bridge(27017),
      redis = await bridge(6379);
    const name = "recovery_" + crypto.randomUUID().replaceAll("-", "");
    const config = environment.parse({
      MONGO_URL:
        "mongodb://127.0.0.1:" +
        mongo.port +
        "/" +
        name +
        "?directConnection=true",
      REDIS_URL: "redis://127.0.0.1:" + redis.port + "/13",
    });
    const log = logger("silent"),
      deps = services(config, log);
    t.after(async () => {
      mongo.restore();
      redis.restore();
      try {
        if (deps.mongo.name === name) await deps.mongo.dropDatabase();
      } finally {
        await deps.close();
        mongo.close();
        redis.close();
      }
    });
    await deps.connect();
    const origin = "https://test.example";
    const env = {
      NODE_ENV: "production",
      PUBLIC_ORIGIN: origin,
      GOOGLE_CLIENT_ID: crypto.randomUUID(),
      GOOGLE_CLIENT_SECRET: crypto.randomUUID(),
      MAIL_FROM: "qa@example.org",
      RESEND_API_KEY: crypto.randomUUID(),
    };
    await assert.rejects(
      identity(deps, { ...env, PUBLIC_ORIGIN: "http://test.example" }),
    );
    const fetchOriginal = globalThis.fetch;
    try {
      globalThis.fetch = async () => {
        throw Error("test provider unavailable");
      };
      const degraded = request(
        createApp(
          config,
          log,
          deps.ready,
          await identity(deps, {
            ...env,
            DISCOVERY_AI: "true",
            GEMINI_API_KEY: crypto.randomUUID(),
          }),
        ),
      );
      await degraded.get("/api/v1/auth/options").expect(200);
    } finally {
      globalThis.fetch = fetchOriginal;
    }
    const api = request(
      createApp(config, log, deps.ready, await identity(deps, env)),
    );
    const ready = "/api/v1/health/ready";
    await api
      .options("/api/v1/me")
      .set("Origin", origin)
      .expect("Access-Control-Allow-Origin", origin)
      .expect(204);
    await api
      .options("/api/v1/me")
      .set("Origin", origin + ".invalid")
      .expect(403);
    await api.get(ready).expect(200);
    for (const dependency of [redis, mongo]) {
      dependency.cut();
      await sleep(100);
      const response = await api.get(ready).expect(503);
      assert.doesNotMatch(response.text, /redis|mongo|127\.0\.0\.1/i);
      await api.get("/api/v1/health/live").expect(200);
      await api.get("/api/v1/me").expect(503);
      dependency.restore();
      if (dependency === redis) {
        deps.redis.disconnect();
        await sleep(100);
      }
      const end = Date.now() + 20000;
      while (!(await deps.ready()) && Date.now() < end) await sleep(250);
      await api.get(ready).expect(200);
      await api.get("/api/v1/me").expect(401);
    }
  },
);
