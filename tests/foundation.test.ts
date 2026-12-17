import { describe, it, expect } from "vitest";
import { PassThrough } from "node:stream";
import request from "supertest";
import { createApp } from "../apps/api/dist/app.js";
import { environment, logger } from "../packages/config/dist/index.js";
import {
  pagination,
  page,
  failure,
  live,
  ready,
} from "../packages/contracts/dist/index.js";
const prefix = "/api/v1";
const limits = { REQUEST_TIMEOUT_MS: 500, BODY_LIMIT_BYTES: 1024 };
const setup = (probe = async () => true) =>
  createApp(limits, logger("silent"), probe);
describe("contracts", () => {
  it("validates bounded cursor pagination", () => {
    expect(pagination.parse({})).toEqual({ limit: 20 });
    expect(pagination.parse({ limit: "100" }).limit).toBe(100);
    for (const limit of ["0", "101", "-1", "1.1"])
      expect(pagination.safeParse({ limit }).success).toBe(false);
    expect(
      page(live).safeParse({
        data: [],
        meta: { requestId: crypto.randomUUID(), nextCursor: "?" },
      }).success,
    ).toBe(false);
  });
  it("requires valid URLs and production TLS", () => {
    const local = {
      MONGO_URL: "mongodb://localhost/db",
      REDIS_URL: "redis://localhost",
    };
    expect(environment.parse(local).PORT).toBe(3000);
    for (const patch of [
      { PORT: 0 },
      { MONGO_URL: "https://localhost" },
      { NODE_ENV: "production" },
      { REDIS_URL: "" },
    ])
      expect(environment.safeParse({ ...local, ...patch }).success).toBe(false);
  });
  it("enforces transport policy at runtime independently of preflight", () => {
    const valid = {
      NODE_ENV: "production",
      MONGO_URL: "mongodb+srv://cluster.example/jobs",
      REDIS_URL: "rediss://cache.example",
    };
    expect(environment.safeParse(valid).success).toBe(true);
    for (const opts of [
      "?tlsInsecure=true",
      "?tlsAllowInvalidHostnames=true",
      "?%74ls=false",
      "?ssl=0",
    ])
      expect(
        environment.safeParse({ ...valid, MONGO_URL: valid.MONGO_URL + opts })
          .success,
      ).toBe(false);
    expect(
      environment.safeParse({
        ...valid,
        REDIS_URL: valid.REDIS_URL + "?tls=false",
      }).success,
    ).toBe(false);
  });
  it("redacts sensitive log fields and excludes request content", async () => {
    const stream = new PassThrough();
    const log = logger("info", stream);
    log.info({
      req: { headers: { authorization: "sensitive", cookie: "sensitive" } },
      GEMINI_API_KEY: "sensitive",
      GOOGLE_CLIENT_SECRET: "sensitive",
      RESEND_API_KEY: "sensitive",
      password: "sensitive",
      token: "sensitive",
      body: "sensitive",
    });
    const response = await request(createApp(limits, log, async () => true))
      .get("/sensitive?token=sensitive")
      .set("authorization", "sensitive");
    const output = String(stream.read());
    expect(output).toContain(response.headers["x-request-id"]);
    expect(output).not.toContain("sensitive");
  });
});
describe("HTTP boundary", () => {
  it("generates independent correlation IDs and ignores spoofed headers", async () => {
    const app = setup();
    const ids = new Set();
    for (const [path, contract] of [
      ["live", live],
      ["ready", ready],
    ] as const) {
      const res = await request(app)
        .get(prefix + "/health/" + path)
        .set("X-Request-ID", "spoof")
        .expect(200);
      const id = contract.parse(res.body).meta.requestId;
      expect(id).toBe(res.headers["x-request-id"]);
      ids.add(id);
    }
    expect(ids.size).toBe(2);
  });
  it("hides dependency failures while remaining live", async () => {
    const app = setup(async () => {
      throw Error("mongodb://private");
    });
    const res = await request(app)
      .get(prefix + "/health/ready")
      .expect(503);
    expect(failure.parse(res.body).error.code).toBe("UNAVAILABLE");
    expect(res.text).not.toContain("private");
    await request(app)
      .get(prefix + "/health/live")
      .expect(200);
  });
  it("bounds a stalled handler", async () => {
    const app = createApp(
      { ...limits, REQUEST_TIMEOUT_MS: 25 },
      logger("silent"),
      () => new Promise(() => {}),
    );
    await request(app)
      .get(prefix + "/health/ready")
      .expect(504);
  });
  it("rejects oversized, malformed and unsupported payloads", async () => {
    const app = setup();
    await request(app)
      .post("/")
      .send({ text: "x".repeat(1025) })
      .expect(413);
    await request(app).post("/").type("json").send("{").expect(400);
    await request(app).post("/").type("text").send("text").expect(415);
  });
  it("only exposes versioned routes and documents readiness", async () => {
    const app = setup();
    const error = await request(app).get("/health/live").expect(404);
    expect(failure.parse(error.body).meta.requestId).toBe(
      error.headers["x-request-id"],
    );
    const spec = await request(app)
      .get(prefix + "/openapi.json")
      .expect(200);
    expect(spec.body.paths["/health/ready"].get.responses["503"]).toBeDefined();
  });
});
