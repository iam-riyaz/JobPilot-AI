import { chromium } from "playwright";
import { existsSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
const browser = await chromium.launch(
  existsSync("/usr/bin/chromium")
    ? { executablePath: "/usr/bin/chromium" }
    : {},
);
try {
  const origin = "https://portfolio.invalid";
  const page = await browser.newPage({ baseURL: origin });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.name));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("browser error");
  });
  const config = JSON.parse(readFileSync("vercel.json", "utf8"));
  const headers = Object.fromEntries(
    config.headers[0].headers.map((h: { key: string; value: string }) => [
      h.key,
      h.value,
    ]),
  );
  await page.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (
      url.origin !== origin ||
      url.pathname.startsWith("/api") ||
      ["fetch", "xhr"].includes(request.resourceType())
    ) {
      errors.push("Unexpected network request");
      return route.abort();
    }
    const path =
      config.outputDirectory +
      (request.resourceType() === "document" ? "/index.html" : url.pathname);
    await route.fulfill({ path, headers });
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Open demo" }).click();
  await page.getByRole("button", { name: "Demo mode" }).waitFor();
  for (const route of [
    "jobs",
    "resume",
    "tracker",
    "analytics",
    "copilot",
    "match",
    "settings",
  ]) {
    await page.goto("/demo/" + route);
    await page.waitForSelector("h1");
    await page.locator(".skeleton").waitFor({ state: "hidden" });
  }
  assert.deepEqual(errors, []);
  console.log("Static demo passed with deployment headers and no API access");
} finally {
  await browser.close();
}
