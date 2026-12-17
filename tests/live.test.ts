import { test } from "node:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright";

await test(
  "built browser → API → MongoDB and Redis, then graceful shutdown",
  { timeout: 45000 },
  async (t) => {
    const env = {
      ...process.env,
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "3199",
      API_ORIGIN: "http://127.0.0.1:3199",
      MONGO_URL:
        "mongodb://127.0.0.1:27017/jobpilot_test?directConnection=true",
      REDIS_URL: "redis://127.0.0.1:6379",
    };
    const api = spawn(process.execPath, ["apps/api/dist/main.js"], {
      env,
      stdio: "inherit",
    });
    const worker = spawn(process.execPath, ["apps/worker/dist/main.js"], {
      env,
      stdio: "inherit",
    });
    const web = spawn(
      process.execPath,
      [
        "node_modules/vite/bin/vite.js",
        "preview",
        "--host",
        "127.0.0.1",
        "--port",
        "4199",
        "--strictPort",
      ],
      { cwd: "apps/web", env, stdio: "inherit" },
    );
    t.after(() => {
      for (const child of [api, worker, web]) child.kill();
    });
    const origin = "http://127.0.0.1:4199";
    for (let i = 0; i < 50; i++) {
      if (
        await fetch(origin + "/api/v1/health/ready")
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await sleep(200);
    }
    const browser = await chromium.launch(
      existsSync("/usr/bin/chromium")
        ? { executablePath: "/usr/bin/chromium" }
        : {},
    );
    t.after(() => browser.close());
    const tab = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    tab.setDefaultTimeout(6000);
    await tab.goto(origin + "/status");
    await tab.getByText("Service is ready.").waitFor();
    assert.equal(
      await tab.evaluate(() => document.body.scrollWidth <= window.innerWidth),
      true,
    );
    for (const child of [api, worker]) {
      assert.equal(child.exitCode, null);
      const exited = once(child, "exit");
      child.kill("SIGTERM");
      assert.deepEqual(await exited, [0, null]);
    }
    await tab.getByRole("button", { name: "Check again" }).click();
    await tab.getByText(/Service unavailable/).waitFor();
  },
);
