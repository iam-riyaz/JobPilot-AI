import { settings, approvedFeed } from "@jobpilot/ai";
import { environment } from "@jobpilot/config";
import { z } from "zod";

export const atlasUrl = z
  .url({ protocol: /^mongodb\+srv$/ })
  .refine((value) => {
    const u = new URL(value);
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
export function preflight(env: NodeJS.ProcessEnv, mode: string) {
  const problems = new Set<string>();
  function check(schema: z.ZodType) {
    const result = schema.safeParse(env);
    if (!result.success)
      for (const error of result.error.issues)
        problems.add(String(error.path[0] ?? "transport security"));
  }
  const required = z.string().trim().min(1);
  for (const key of Object.keys(env))
    if (
      /^VITE_.*(SECRET|PASSWORD|TOKEN|API_KEY|MONGO|REDIS|FEED_KEY)/i.test(
        key,
      ) &&
      env[key]
    )
      problems.add("browser-exposed secret");
  check(settings);
  if (mode === "evaluation") {
    check(
      z.object({
        TEST_ATLAS_URL: atlasUrl,
        GEMINI_API_KEY: required,
        AI_GENERATION_MODEL: required,
      }),
    );
  } else if (mode === "local" || mode === "production") {
    check(environment);
    const flag = z.enum(["true", "false"]).optional();
    check(z.object({ AI_ENABLED: flag, DISCOVERY_AI: flag }));
    if (mode === "production") {
      check(
        z.object({
          NODE_ENV: z.literal("production"),
          MONGO_URL: atlasUrl,
          PUBLIC_ORIGIN: z
            .url({ protocol: /^https$/ })
            .refine((s) => new URL(s).origin === s),
          GOOGLE_CLIENT_ID: required,
          GOOGLE_CLIENT_SECRET: required,
          RESEND_API_KEY: required,
          MAIL_FROM: required,
        }),
      );
    }
    if (env.DISCOVERY_AI === "true" || env.AI_ENABLED === "true")
      check(z.object({ GEMINI_API_KEY: required }));
    if (env.DISCOVERY_AI === "true") {
      check(
        z.object({
          AI_ENABLED: z.literal("true"),
          MONGO_URL: atlasUrl,
          REQUEST_TIMEOUT_MS: z.coerce.number().min(45000),
        }),
      );
    }
    if (env.APPROVED_JOB_FEED) {
      try {
        const feed = JSON.parse(env.APPROVED_JOB_FEED);
        approvedFeed(feed);
        if (
          Date.parse(feed.approvedUntil) <= Date.now() ||
          (feed.keyEnv && !env[feed.keyEnv])
        )
          problems.add("feed approval or credential");
      } catch {
        problems.add("APPROVED_JOB_FEED");
      }
    }
  } else problems.add("unknown check mode");
  return [...problems];
}
