import { createHash, randomUUID } from "node:crypto";
import { availableParallelism, arch, release } from "node:os";
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";
import request from "supertest";
import {
  services,
  environment,
  logger,
} from "../packages/config/dist/index.js";
import { createApp } from "../apps/api/dist/app.js";
import { identity } from "../apps/api/dist/identity.js";
const name = "perf_" + randomUUID().replaceAll("-", "");
const config = environment.parse({
  MONGO_URL: "mongodb://127.0.0.1:27017/" + name + "?directConnection=true",
  REDIS_URL: "redis://127.0.0.1:6379/12",
});
const log = logger("silent"),
  svc = services(config, log);
await svc.connect();
try {
  const db = svc.mongo.db!;
  assert.equal(db.databaseName, name);
  console.log({
    node: process.version,
    arch: arch(),
    kernel: release(),
    cpus: availableParallelism(),
    mongo: (await db.command({ buildInfo: 1 })).version,
    redis: (await svc.redis.info("server")).match(
      /redis_version:([\d.]+)/,
    )?.[1],
  });
  const dir = "apps/web/dist/assets/";
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    const data = readFileSync(dir + f);
    console.log(f, data.length, gzipSync(data).length);
  }
  const api = request(
    createApp(config, log, svc.ready, await identity(svc, {})),
  );
  const ownerId = randomUUID(),
    version = randomUUID(),
    secret = randomUUID(),
    expires = new Date(Date.now() + 600000);
  await db
    .collection<{ _id: string; version: string; email: string }>("users")
    .insertOne({ _id: ownerId, version, email: "load@example.org" });
  await db.collection("sessions").insertOne({
    ownerId,
    version,
    key: createHash("sha256").update(secret).digest("hex"),
    expires,
    idle: expires,
  });
  const rows = db.collection("privateResources");
  await rows.insertMany(
    Array.from({ length: 1000 }, (_, i) => ({
      ownerId: i < 250 ? ownerId : "outside",
      kind: "applications",
      updated: new Date(Date.now() - i * 1000),
      company: "Example",
      role: "Engineer",
      stage: "Saved",
      history: [],
      missing: [],
    })),
  );
  const plan = await rows
    .find({ ownerId, kind: "applications", history: { $exists: true } })
    .sort({ updated: -1 })
    .limit(500)
    .explain("executionStats");
  const { nReturned, totalKeysExamined, totalDocsExamined } =
    plan.executionStats;
  console.log(JSON.stringify(plan.queryPlanner.winningPlan), {
    nReturned,
    totalKeysExamined,
    totalDocsExamined,
  });
  assert.equal(nReturned, 250);
  for (const path of ["health/live", "health/ready", "tracker", "analytics"]) {
    const samples: number[] = [];
    for (let i = 0; i < 110; i++) {
      const start = performance.now();
      const response = await api
        .get("/api/v1/" + path)
        .set("Cookie", "jp-local=" + secret)
        .expect(200);
      if (i >= 10) samples.push(performance.now() - start);
      if (path === "tracker") assert.equal(response.body.data.length, 250);
    }
    samples.sort((a, b) => a - b);
    console.log({ path, p50: samples[49], p95: samples[94] });
  }
} finally {
  if (svc.mongo.name === name) await svc.mongo.dropDatabase();
  await svc.close();
}
