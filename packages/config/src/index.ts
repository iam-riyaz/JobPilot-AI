import { z } from "zod";
import { existsSync } from "node:fs";
import { pino } from "pino";
export * from "./services.js";
export * from "./storage.js";
const integer = (min: number, max: number, fallback: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);
export const atlasUrl = z
  .url({ protocol: /^mongodb\+srv$/ })
  .refine((value) => {
    const u = URL.parse(value);
    if (!u?.hostname) return false;
    return (
      /^\/[\w-]+$/.test(u.pathname) &&
      ![...u.searchParams].some(
        ([key, v]) =>
          (/^(tls|ssl)$/i.test(key) && v.toLowerCase() !== "true") ||
          (/^(tlsinsecure|tlsallowinvalidcertificates|tlsallowinvalidhostnames)$/i.test(
            key,
          ) &&
            v.toLowerCase() !== "false"),
      )
    );
  });
export const environment = z
  .object({
    NODE_ENV: z
      .enum(["production", "development", "test"])
      .default("development"),
    HOST: z.string().min(1).default("127.0.0.1"),
    PORT: integer(1, 65535, 3000),
    LOG_LEVEL: z
      .enum(["debug", "info", "warn", "error", "fatal", "silent"])
      .default("info"),
    MONGO_URL: z.url({ protocol: /^mongodb(\+srv)?$/ }),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    REQUEST_TIMEOUT_MS: integer(1000, 60000, 10000),
    BODY_LIMIT_BYTES: integer(1024, 1048576, 65536),
  })
  .refine(
    (c) =>
      c.NODE_ENV !== "production" ||
      (c.REDIS_URL.startsWith("rediss://") &&
        atlasUrl.safeParse(c.MONGO_URL).success &&
        !c.REDIS_URL.includes("?")),
    "Production requires Atlas SRV and Redis TLS",
  );
export type Config = z.output<typeof environment>;
export function loadConfig() {
  if (process.env.NODE_ENV !== "production" && existsSync(".env"))
    process.loadEnvFile();
  const result = environment.safeParse(process.env);
  if (!result.success)
    throw Error(
      "Invalid configuration: " +
        result.error.issues
          .map((i) => i.path.join(".") || "TLS policy")
          .join(", "),
    );
  return result.data;
}
const sensitive = [
  "authorization",
  "cookie",
  '["set-cookie"]',
  "password",
  "token",
  "accessToken",
  "refreshToken",
  "apiKey",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "secretAccessKey",
  "GEMINI_API_KEY",
  "GOOGLE_CLIENT_SECRET",
  "RESEND_API_KEY",
  "id_token",
  "access_token",
  "refresh_token",
  "Cookie",
  "Authorization",
  "secret",
  "MONGO_URL",
  "REDIS_URL",
  "body",
  "email",
  "prompt",
  "resume",
];
export function logger(
  level: Config["LOG_LEVEL"],
  stream: NodeJS.WritableStream = process.stdout,
) {
  return pino(
    {
      level,
      redact: {
        paths: sensitive.flatMap((k) =>
          ["", "*.", "*.*."].map(
            (prefix) => prefix.replace(/\.$/, k.startsWith("[") ? "" : ".") + k,
          ),
        ),
        remove: true,
      },
    },
    stream,
  );
}
export function onShutdown(close: () => Promise<void>) {
  let draining = false;
  function stop() {
    if (draining) return;
    draining = true;
    const timer = setTimeout(() => process.exit(1), 15000);
    timer.unref();
    void close().catch(() => {
      process.exitCode = 1;
    });
  }
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
