import { ZodError } from "zod";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { live, ready, type Failure } from "@jobpilot/contracts";
import type { Config, logger } from "@jobpilot/config";
import { document } from "./openapi.js";

const errors = {
  CONFLICT: [409, "Record changed. Reload and try again."],
  INVALID: [401, "Invalid credentials or expired session"],
  DENIED: [403, "Access denied"],
  LIMITED: [429, "Too many requests"],
  BAD_REQUEST: [400, "Invalid request"],
  NOT_FOUND: [404, "Resource not found"],
  TIMEOUT: [504, "Request deadline exceeded"],
  TOO_LARGE: [413, "Payload too large"],
  UNSUPPORTED: [415, "Unsupported media type"],
  UNAVAILABLE: [503, "Service unavailable"],
  INTERNAL: [500, "Internal server error"],
} as const;
export class AppError extends Error {
  constructor(readonly code: keyof typeof errors) {
    super(code);
  }
}
function classify(error: unknown): keyof typeof errors {
  if (error instanceof ZodError) return "BAD_REQUEST";
  if (error instanceof AppError) return error.code;
  if (
    error instanceof SyntaxError &&
    "type" in error &&
    error.type === "entity.parse.failed"
  )
    return "BAD_REQUEST";
  if (error && typeof error === "object" && "status" in error) {
    if (error.status === 413) return "TOO_LARGE";
    if (error.status === 415) return "UNSUPPORTED";
    if (error.status === 400) return "BAD_REQUEST";
  }
  return "INTERNAL";
}
export function createApp(
  config: Pick<Config, "BODY_LIMIT_BYTES" | "REQUEST_TIMEOUT_MS">,
  log: ReturnType<typeof logger>,
  isReady: () => Promise<boolean>,
  security?: express.Router,
): express.Express {
  const app = express();
  const counters = { requests: 0, errors: 0, aborted: 0 };
  app.locals.counters = counters;
  app.disable("x-powered-by");
  app.use(helmet());
  app.use((req, res, next) => {
    const requestId = randomUUID();
    const start = performance.now();
    res.locals.requestId = requestId;
    res.set({ "X-Request-ID": requestId, "Cache-Control": "no-store" });
    const controller = new AbortController();
    res.locals.signal = controller.signal;
    const timeout = setTimeout(() => {
      controller.abort();
      if (!res.headersSent) {
        res.set("Connection", "close");
        next(new AppError("TIMEOUT"));
      } else res.destroy();
    }, config.REQUEST_TIMEOUT_MS);
    res.once("close", () => {
      clearTimeout(timeout);
      controller.abort();
      counters.requests++;
      if (!res.writableFinished) counters.aborted++;
      else if (res.statusCode >= 500) counters.errors++;
      log.info(
        {
          requestId,
          method: req.method,
          status: res.writableFinished ? res.statusCode : 499,
          durationMs: Math.round(performance.now() - start),
        },
        "Request completed",
      );
    });
    if (
      security &&
      req.path === "/api/v1/resumes" &&
      req.method === "POST" &&
      req.is("application/octet-stream")
    )
      return next();
    if (Number(req.headers["content-length"]) > config.BODY_LIMIT_BYTES)
      return next(new AppError("TOO_LARGE"));
    if (
      (req.headers["transfer-encoding"] ||
        Number(req.headers["content-length"]) > 0) &&
      !req.is("application/json")
    )
      return next(new AppError("UNSUPPORTED"));
    next();
  });
  app.use(express.json({ limit: config.BODY_LIMIT_BYTES, inflate: false }));
  const api = express.Router();
  api.get("/health/live", (_req, res) =>
    res.json(
      live.parse({
        data: { status: "alive" },
        meta: { requestId: res.locals.requestId },
      }),
    ),
  );
  api.get("/health/ready", async (_req, res) => {
    const available = await isReady().catch(() => false);
    if (res.headersSent || res.destroyed) return;
    if (!available) throw new AppError("UNAVAILABLE");
    res.json(
      ready.parse({
        data: { status: "ready" },
        meta: { requestId: res.locals.requestId },
      }),
    );
  });
  api.get("/openapi.json", (_req, res) => res.json(document));
  if (security)
    api.use(async (_req, res, next) => {
      const available = await isReady().catch(() => false);
      if (res.destroyed || res.headersSent) return;
      if (!available) throw new AppError("UNAVAILABLE");
      next();
    }, security);
  app.use("/api/v1", api);
  app.use((_req, _res, next) => next(new AppError("NOT_FOUND")));
  const handle: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (res.headersSent) return _next(new Error("Response already started"));
    const code = classify(error);
    const [status, message] = errors[code];
    const requestId = String(res.locals.requestId);
    if (status >= 500) log.error({ code, requestId }, "Request failed");
    res.status(status).json({
      error: { code, message },
      meta: { requestId },
    } satisfies Failure);
  };
  app.use(handle);
  return app;
}
