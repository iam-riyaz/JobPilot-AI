import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { preflight } from "./preflight.js";
import { discoveryIndex } from "@jobpilot/ai";
const mode = process.argv[2];
if (mode === "index") console.log(JSON.stringify(discoveryIndex(), null, 2));
else {
  const issues = preflight(
    mode === "template"
      ? parseEnv(readFileSync(".env.example", "utf8"))
      : process.env,
    mode === "template" ? "local" : (mode ?? "local"),
  );
  if (issues.length) {
    console.error("Configuration checks failed for " + issues.join(", "));
    process.exitCode = 1;
  } else
    console.log(
      "Offline configuration checks passed. No external access verified.",
    );
}
