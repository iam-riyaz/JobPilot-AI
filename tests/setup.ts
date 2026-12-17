import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { preflight, atlasUrl } from "../apps/api/dist/preflight.js";
import { discoveryIndex, verifyIndex } from "../packages/ai/dist/index.js";
await test("offline checks reject partial activation and never return credential values", () => {
  const input = { DISCOVERY_AI: "true", VITE_API_KEY: crypto.randomUUID() };
  const errors = preflight(input, "production");
  for (const field of [
    "AI_ENABLED",
    "MONGO_URL",
    "GEMINI_API_KEY",
    "GOOGLE_CLIENT_SECRET",
    "browser-exposed secret",
  ])
    assert.ok(errors.includes(field));
  assert.ok(!JSON.stringify(errors).includes(input.VITE_API_KEY));
  assert.ok(preflight({}, "evaluation").includes("TEST_ATLAS_URL"));
});
await test("Atlas needs a named database and secure transport", () => {
  for (const suffix of ["/", "/jobs?tls=false", "/jobs?tlsInsecure=true"])
    assert.ok(
      !atlasUrl.safeParse("mongodb+srv://cluster.example" + suffix).success,
    );
  assert.ok(atlasUrl.safeParse("mongodb+srv://cluster.example/jobs").success);
});
await test("wrong dimensions and missing authorization filter fail closed", () => {
  const spec = discoveryIndex();
  assert.deepEqual(
    JSON.parse(readFileSync("docs/atlas-discovery.json", "utf8")),
    spec,
  );
  const entry = { ...spec, latestDefinition: spec.definition };
  verifyIndex(entry);
  const fields = entry.latestDefinition.fields;
  const vector = fields.find((f) => f.type === "vector")!;
  Object.assign(vector, { numDimensions: 1 });
  assert.throws(() => verifyIndex(entry));
  Object.assign(vector, { numDimensions: 768 });
  entry.latestDefinition.fields = fields.filter((f) => f.path !== "owner");
  assert.throws(() => verifyIndex(entry));
});
