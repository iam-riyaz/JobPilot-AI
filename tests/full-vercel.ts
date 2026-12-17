import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const origin = process.argv[2];
assert.ok(
  origin && /^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin),
  "Expected exact Render HTTPS service origin",
);
const config = JSON.parse(readFileSync("vercel.json", "utf8"));
config.outputDirectory = "apps/web/dist";
config.buildCommand = "pnpm build";
config.rewrites.unshift({
  source: "/api/:path*",
  destination: origin + "/api/:path*",
});
for (const header of config.headers[0].headers)
  if (header.key === "Content-Security-Policy")
    header.value = header.value
      .replace("connect-src 'none'", "connect-src 'self'")
      .replace("form-action 'none'", "form-action 'self'");
writeFileSync(
  "vercel.full.local.json",
  JSON.stringify(config, null, 2) + "\n",
  { flag: "wx" },
);
