import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import axe from "axe-core";
import assert from "node:assert/strict";
const routes = [
  "/",
  "/features",
  "/how-it-works",
  "/privacy",
  "/terms",
  "/login",
  "/register",
  "/status",
  "/demo",
  ...[
    "resume",
    "analysis",
    "jobs",
    "details",
    "match",
    "tailoring",
    "copilot",
    "interview",
    "tracker",
    "analytics",
    "settings",
  ].map((k) => "/demo/" + k),
];
const browser = await chromium.launch(
  existsSync("/usr/bin/chromium")
    ? { executablePath: "/usr/bin/chromium" }
    : {},
);
const baseURL = process.env.UI_ORIGIN ?? "http://localhost:4280";
const reports: string[] = [];
try {
  await Promise.all(
    (
      [
        ["desktop", 1440, 960],
        ["tablet", 820, 1100],
        ["mobile", 390, 844],
        ["dark", 1280, 900],
      ] as const
    ).map(async ([size, width, height]) => {
      const page = await browser.newPage({
        baseURL,
        viewport: { width, height },
        colorScheme: size === "dark" ? "dark" : "light",
        reducedMotion: "reduce",
      });
      page.setDefaultTimeout(10000);
      await page.addInitScript({ content: axe.source });
      page.on("pageerror", (error) => reports.push(String(error)));
      const dir = "work/review/" + size;
      mkdirSync(dir, { recursive: true });
      for (const route of routes) {
        await page.goto(route);
        await page.waitForSelector("h1");
        await page.locator(".skeleton").waitFor({ state: "hidden" });
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all([...document.images].map((i) => i.decode()));
        });
        const name = route.slice(1).replace("/", "-") || "home";
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        if (overflow) reports.push(size + " " + route + " overflow");
        await page.screenshot({
          path: dir + "/" + name + ".png",
          fullPage: true,
        });
        const results = await page.evaluate(async () => {
          const engine = (window as unknown as { axe: typeof axe }).axe;
          return (
            await engine.run({
              runOnly: {
                type: "tag",
                values: [
                  "wcag2a",
                  "wcag2aa",
                  "wcag21a",
                  "wcag21aa",
                  "wcag22aa",
                ],
              },
            })
          ).violations.map((v) => [
            v.id,
            v.nodes.map((n) => [n.target, n.failureSummary]),
          ]);
        });
        if (results.length)
          reports.push(size + " " + route + " " + JSON.stringify(results));
      }
      await page.close();
      console.log(size, routes.length);
    }),
  );
  const p = await browser.newPage({ baseURL });
  p.setDefaultTimeout(5000);
  await p.goto("/demo");
  await p.getByRole("button", { name: "Collapse sidebar" }).click();
  await p.getByRole("button", { name: "Expand sidebar" }).click();
  await p.keyboard.press("Control+k");
  await p.getByRole("searchbox").fill("Applications");
  await p.keyboard.press("Enter");
  await p.waitForURL("**/demo/tracker");
  await p.getByRole("button", { name: "Add application" }).click();
  await p.getByLabel("Job title").fill("Example job");
  await p.getByLabel("Company", { exact: true }).fill("Example company");
  await p.getByRole("button", { name: "Save application" }).click();
  await p.getByText("Example job", { exact: true }).waitFor();
  await p.setViewportSize({ width: 320, height: 700 });
  await p.getByRole("button", { name: "Open navigation" }).click();
  await p.keyboard.press("Escape");
  await p.getByRole("dialog").waitFor({ state: "hidden" });
  await p.getByRole("button", { name: "Open navigation" }).click();
  await p.getByRole("link", { name: "Job discovery" }).click();
  await p.getByRole("searchbox").fill("unknown");
  await p.getByText("No roles found").waitFor();
  assert.deepEqual(reports, []);
} finally {
  console.log(reports.join("\n"));
  await browser.close();
}
