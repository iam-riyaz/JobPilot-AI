import { csv, type Entry } from "../packages/contracts/dist/index.js";
import { resumeWorker } from "../apps/worker/dist/resumes.js";
import type { Provider } from "../packages/ai/dist/index.js";
import { setTimeout as wait } from "node:timers/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import {
  services,
  originals,
  logger,
  environment,
} from "../packages/config/dist/index.js";
import { identity } from "../apps/api/dist/identity.js";
import { createApp } from "../apps/api/dist/app.js";
await test("account lifecycle and tenant isolation", async (t) => {
  const dbName = "auth_" + crypto.randomUUID().replaceAll("-", "");
  const conf = environment.parse({
    MONGO_URL: "mongodb://127.0.0.1:27017/" + dbName + "?directConnection=true",
    REDIS_URL: "redis://127.0.0.1:6379/14",
  });
  const log = logger("silent");
  const db = services(conf, log);
  await db.connect();
  const stored = new Map<string, Buffer>();
  db.storage = originals(db.mongo, {
    async put(key, bytes) {
      stored.set(key, bytes);
    },
    async get(key) {
      const data = stored.get(key);
      assert.ok(data);
      return data;
    },
    async remove(key) {
      stored.delete(key);
    },
  });
  t.after(async () => {
    await db.mongo.dropDatabase();
    await db.close();
  });
  const origin = "https://test.example";
  let token = "";
  const app = createApp(
    conf,
    log,
    db.ready,
    await identity(db, { PUBLIC_ORIGIN: origin }, async (_, link) => {
      token = link.split("#")[1]!;
    }),
  );
  const api = request(app);
  const base = "/api/v1";
  const headers = { Origin: origin, "X-JobPilot": "1" };
  const post = (path: string, data: object) =>
    api
      .post(base + path)
      .set(headers)
      .send(data);
  const password = crypto.randomUUID();
  async function signup() {
    const email = crypto.randomUUID() + "@example.org";
    await post("/auth/register", { email }).expect(200);
    await post("/auth/complete", { token, password }).expect(200);
    await post("/auth/complete", { token, password }).expect(401);
    const res = await post("/auth/login", { email, password }).expect(200);
    const c = String(res.headers["set-cookie"]);
    assert.match(c, /^__Host-/);
    assert.doesNotMatch(c, /Domain=/i);
    assert.ok(res.headers["strict-transport-security"]);
    assert.ok(res.headers["content-security-policy"]);
    assert.equal(res.headers["cache-control"], "no-store");
    assert.match(c, /HttpOnly; Secure; SameSite=Lax/);
    return { email, cookie: c.split(";")[0]! };
  }
  await api.get(base + "/me").expect(401);
  await api
    .post(base + "/auth/login")
    .send({})
    .expect(403);
  await post("/auth/login", { email: {}, password }).expect(400);
  await post("/auth/register", {
    email: "member@example.org",
    role: "admin",
  }).expect(400);
  await api.get(base + "/auth/google/callback").expect(401);
  const a = await signup(),
    b = await signup();
  const get = (path: string, cookie = a.cookie) =>
    api.get(base + path).set("Cookie", cookie);
  await get("/admin/audit").expect(403);
  await post("/jobs/search", {}).expect(401);
  await post("/jobs/import", { type: "demo" })
    .set("Cookie", a.cookie)
    .expect(200);
  const query = await post("/jobs/search", { q: "remote React" })
    .set("Cookie", a.cookie)
    .expect(200);
  const listingId = String(query.body.data.hits[0].id);
  await post("/jobs/" + listingId + "/save", { saved: true })
    .set("Cookie", b.cookie)
    .expect(404);
  await api
    .delete(base + "/jobs/" + listingId)
    .set(headers)
    .set("Cookie", b.cookie)
    .expect(404);
  await post("/jobs/search", { owner: a.email })
    .set("Cookie", b.cookie)
    .expect(400);
  await post("/jobs/search", { q: "React", strategy: "vector" })
    .set("Cookie", a.cookie)
    .expect(503);
  const me = await get("/me").expect(200);
  await api
    .delete(base + "/sessions/" + me.body.data.current)
    .set(headers)
    .set("Cookie", b.cookie)
    .expect(404);
  const upload = (body: string) =>
    api
      .post(base + "/resumes")
      .set(headers)
      .set("Cookie", a.cookie)
      .type("application/octet-stream")
      .send(Buffer.from(body));
  await upload("plain text").expect(415);
  const file = await upload("%PDF-1.7\n%%EOF").expect(200);
  const original = await get("/resumes/" + file.body.data.id).expect(200);
  assert.equal(original.body.toString(), "%PDF-1.7\n%%EOF");
  assert.equal(stored.size, 1);
  assert.equal(
    await db.mongo
      .db!.collection("privateResources")
      .countDocuments({ bytes: { $exists: true } }),
    0,
  );
  await get("/resumes/" + file.body.data.id, b.cookie).expect(404);
  const model = "gemini-3.5-flash-lite";
  let calls = 0;
  const fake: Provider = {
    async generate(r) {
      if (++calls <= 3) throw { status: 503 };
      assert.ok(!r.input.includes("@"));
      return {
        model,
        value: { claims: [{ line: 1, category: "skills", quote: "React" }] },
        inputTokens: 12,
        outputTokens: 4,
      };
    },
    async embed(r) {
      return {
        model: r.model,
        value: Array(768).fill(1),
        inputTokens: null,
        outputTokens: 0,
      };
    },
  };
  const path = base + "/resumes";
  const mine = { ...headers, Cookie: a.cookie },
    foreign = { ...headers, Cookie: b.cookie };
  const text = "Synthetic developer with React and SQL experience";
  const paste = () =>
    api
      .post(path + "?consent=yes")
      .set(mine)
      .send({ text })
      .expect(200);
  const first = (await paste()).body.data.id as string;
  assert.equal((await paste()).body.data.id, first);
  const endpoint = path + "/" + first;
  await api
    .get(endpoint + "/profile")
    .set(foreign)
    .expect(404);
  await api.delete(endpoint).set(foreign).expect(404);
  await api
    .post(endpoint + "/cancel")
    .set(foreign)
    .send({})
    .expect(404);
  await api
    .post(endpoint + "/cancel")
    .set(mine)
    .send({})
    .expect(200);
  assert.equal(
    (await api.get(endpoint + "/profile").set(mine)).body.data.state,
    "cancelled",
  );
  await api
    .post(endpoint + "/retry")
    .set(mine)
    .send({ consent: true })
    .expect(200);
  const other = await api
    .post(path + "?consent=yes&family=" + first)
    .set(mine)
    .send({ text: text + "\nprivate@example.org" })
    .expect(200);
  const stop = await resumeWorker(
    db,
    conf.REDIS_URL,
    fake,
    { AI_GENERATION_MODEL: model, AI_CONCURRENCY: 1 },
    () => {},
  );
  try {
    for (let i = 0; i < 100; i++) {
      const rows = (await api.get(path).set(mine)).body.data as {
        state: string;
      }[];
      if (rows.every((r) => r.state === "completed" || r.state === "failed"))
        break;
      await wait(200);
    }
    const row = (await api.get(endpoint + "/profile").set(mine)).body.data;
    assert.equal(row.state, "completed", JSON.stringify(row));
    assert.ok(calls >= 5);
    assert.equal(row.claims[0].quote, "React");
    assert.equal(row.vector, undefined);
    assert.equal(
      (await api.get(path + "/" + other.body.data.id + "/profile").set(mine))
        .body.data.family,
      first,
    );
    const correction = {
      revision: 0,
      claims: [{ line: 1, category: "technologies", quote: "SQL" }],
    };
    await api
      .post(endpoint + "/review")
      .set(foreign)
      .send(correction)
      .expect(404);
    await api
      .post(endpoint + "/review")
      .set(mine)
      .send({
        ...correction,
        claims: [{ line: 1, category: "skills", quote: "Invented" }],
      })
      .expect(400);
    await api
      .post(endpoint + "/review")
      .set(mine)
      .send(correction)
      .expect(200);
    await api
      .post(endpoint + "/review")
      .set(mine)
      .send(correction)
      .expect(400);
    assert.equal(
      (await api.get(endpoint + "/profile").set(mine)).body.data.history.length,
      2,
    );
    const matchPath = "/match/" + listingId + "/" + first + "/";
    await post(matchPath + "open", {})
      .set("Cookie", b.cookie)
      .expect(404);
    const opened = await post(matchPath + "open", {})
      .set("Cookie", a.cookie)
      .expect(200);
    const edit = {
      confirmed: [1],
      revision: opened.body.data.revision,
      sequence: 0,
      confirm: true,
      accepted: ["React"],
    };
    await post(matchPath + "score", {
      revision: edit.revision,
      confirmed: [1],
      similarity: 1,
    })
      .set("Cookie", a.cookie)
      .expect(400);
    const scored = await post(matchPath + "score", {
      revision: edit.revision,
      confirmed: [1],
      priorities: { React: "required" },
    })
      .set("Cookie", a.cookie)
      .expect(200);
    assert.deepEqual(scored.body.data.matched, ["React"]);
    await post(matchPath + "save", { ...edit, accepted: ["Java"] })
      .set("Cookie", a.cookie)
      .expect(400);
    await post(matchPath + "save", { ...edit, confirmed: [] })
      .set("Cookie", a.cookie)
      .expect(400);
    await post(matchPath + "save", edit)
      .set("Cookie", b.cookie)
      .expect(404);
    await post(matchPath + "save", edit)
      .set("Cookie", a.cookie)
      .expect(200);
    await post(matchPath + "save", edit)
      .set("Cookie", a.cookie)
      .expect(400);
    const appPath = "/tracker/" + crypto.randomUUID();
    const openedAgain = await post(matchPath + "open", {})
      .set("Cookie", a.cookie)
      .expect(200);
    const record = {
      company: "Example",
      role: "Developer",
      url: "https://example.org",
      stage: "Saved",
      applied: "",
      interview: "",
      followUp: "",
      content: "Confidential note",
      jobId: listingId,
      resumeId: first,
      letter: openedAgain.body.data.history[0].at,
      allowRetrieval: false,
    };
    const change = (
      expected: number | null,
      fields: object,
      cookie = a.cookie,
    ) => post(appPath, { expected, fields }).set("Cookie", cookie);
    assert.equal(
      (await get("/analytics").expect(200)).body.data.conversion,
      null,
    );
    await change(null, record, b.cookie).expect(404);
    await change(null, { ...record, compatibility: 100 }).expect(400);
    await change(null, { ...record, url: "javascript:alert(1)" }).expect(400);
    await change(null, record).expect(200);
    await change(null, record).expect(409);
    await change(0, record, b.cookie).expect(404);
    await api
      .delete(base + appPath)
      .set(foreign)
      .send({ expected: 0 })
      .expect(404);
    assert.equal((await get("/tracker", b.cookie)).body.data.length, 0);
    for (let i = 0; i < 25; i++) {
      const stage = [
        "Preparing",
        "Applied",
        "Screening",
        "Interview",
        "Rejected",
      ][i % 5];
      const update = { ...record, stage, applied: i ? "2025-04-12" : "" };
      const result = await change(i, update).expect(200);
      assert.equal(result.body.data.history.length, i + 2);
      await change(i, update).expect(409);
    }
    const metrics = (await get("/analytics").expect(200)).body.data;
    assert.equal(metrics.total, 1);
    assert.equal(metrics.conversion, 1);
    assert.equal(metrics.submitted, 1);
    assert.equal(metrics.scored, 1);
    assert.equal(metrics.average, 10);
    assert.equal(metrics.skills.length, 2);
    assert.equal(metrics.trends[0]._id, "2025-04");
    assert.equal(metrics.byStage[0]._id, "Rejected");
    const secondApplication = {
      ...record,
      letter: "",
      jobId: "",
      resumeId: "",
      stage: "Applied",
    };
    await post("/tracker/" + crypto.randomUUID(), {
      expected: null,
      fields: secondApplication,
    })
      .set("Cookie", a.cookie)
      .expect(200);
    assert.equal((await get("/analytics")).body.data.conversion, 0.5);
    const prefs = {
      monthlyCalls: 0,
      displayName: "Synthetic",
      hideNotes: true,
      reminders: true,
    };
    await post("/settings", { ...prefs, monthlyCalls: 100001 })
      .set("Cookie", a.cookie)
      .expect(400);
    await post("/settings", prefs).set("Cookie", a.cookie).expect(200);
    assert.equal((await get("/settings")).body.data.monthlyCalls, 0);
    const exported = await get("/settings/export").expect(200);
    assert.match(exported.text, /Confidential note/);
    assert.doesNotMatch(exported.text, /"password"|tokenHash/);
    await get("/admin/operations").expect(403);
    await db.mongo
      .db!.collection("users")
      .updateOne({ email: b.email }, { $set: { role: "admin" } });
    const ops = await get("/admin/operations", b.cookie).expect(200);
    assert.equal(ops.body.data.mongo, true);
    assert.equal(ops.body.data.depths.length, 3);
    assert.ok(ops.body.data.http.requests > 0);
    assert.doesNotMatch(
      ops.text,
      /Confidential note|Synthetic developer|@example.org/,
    );
    await db.mongo
      .db!.collection("users")
      .updateOne({ email: b.email }, { $set: { role: "member" } });
    const collection = db.mongo.db!.collection<{
      _id: string;
      vector: number[];
    }>("privateResources");
    assert.equal(
      (await collection.findOne({ _id: first }))?.vector.length,
      768,
    );
    await api.delete(endpoint).set(mine).expect(200);
    assert.equal(await collection.findOne({ _id: first }), null);
    await api.get(endpoint).set(mine).expect(404);
  } finally {
    await stop();
  }
  const account = await db.mongo
    .db!.collection("users")
    .findOne({ email: a.email });
  for (const kind of ["applications", "conversations", "documents"]) {
    const id = crypto.randomUUID();
    await db.mongo
      .db!.collection<{ _id: string; kind: string; ownerId: string }>(
        "privateResources",
      )
      .insertOne({ _id: id, kind, ownerId: String(account!._id) });
    await get("/" + kind + "/" + id).expect(200);
    await get("/" + kind + "/" + id, b.cookie).expect(404);
  }
  const rotated = await api
    .post(base + "/sessions/rotate")
    .set(headers)
    .set("Cookie", a.cookie)
    .expect(200);
  await get("/me").expect(401);
  const fresh = String(rotated.headers["set-cookie"]).split(";")[0]!;
  await get("/me", fresh).expect(200);
  await post("/auth/forgot", { email: a.email }).expect(200);
  const replacement = crypto.randomUUID();
  await post("/auth/complete", { token, password: replacement }).expect(200);
  await post("/auth/complete", { token, password: replacement }).expect(401);
  await get("/me", fresh).expect(401);
  await post("/auth/login", { email: a.email, password }).expect(401);
  const signed = await post("/auth/login", {
    email: a.email,
    password: replacement,
  }).expect(200);
  await api
    .delete(base + "/me")
    .set(headers)
    .set("Cookie", String(signed.headers["set-cookie"]).split(";")[0]!)
    .send({ confirm: "DELETE" })
    .expect(200);
  assert.equal(
    await db.mongo.db!.collection("privateResources").countDocuments(),
    0,
  );
  for (let i = 0; i < 10 && stored.size; i++) await db.storage.sweep();
  assert.equal(stored.size, 0);
  await api
    .post(base + "/sessions/rotate")
    .set("Cookie", b.cookie)
    .set("Origin", "https://other.example")
    .set("X-JobPilot", "1")
    .expect(403);
  const another = await post("/auth/login", {
    email: b.email,
    password,
  }).expect(200);
  const second = String(another.headers["set-cookie"]).split(";")[0]!;
  const info = await get("/me", second).expect(200);
  await api
    .delete(base + "/sessions/" + info.body.data.current)
    .set(headers)
    .set("Cookie", b.cookie)
    .expect(200);
  await get("/me", second).expect(401);
  await post("/auth/forgot", { email: b.email }).expect(200);
  await db.mongo
    .db!.collection("mailTokens")
    .updateMany({}, { $set: { expires: new Date(0) } });
  await post("/auth/complete", { token, password }).expect(401);
  await post("/auth/forgot", { email: b.email }).expect(200);
  await post("/auth/forgot", { email: b.email }).expect(429);
  await db.mongo
    .db!.collection("sessions")
    .updateMany({}, { $set: { idle: new Date(0) } });
  await get("/me", b.cookie).expect(401);
});

import axe from "axe-core";
async function audit(page: import("playwright").Page) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () =>
    (
      await (window as unknown as { axe: typeof axe }).axe.run({
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      })
    ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  );
  assert.deepEqual(violations, []);
}
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { once } from "node:events";
await test("browser verifies mailbox, signs in and logs out", async (t) => {
  const dbName = "browser_" + crypto.randomUUID().replaceAll("-", "");
  const conf = environment.parse({
    MONGO_URL: "mongodb://127.0.0.1:27017/" + dbName + "?directConnection=true",
    REDIS_URL: "redis://127.0.0.1:6379/14",
  });
  const db = services(conf, logger("silent"));
  await db.connect();
  t.after(async () => {
    await db.mongo.dropDatabase();
    await db.close();
  });
  const origin = "http://127.0.0.1:3971";
  let link = "";
  const router = await identity(
    db,
    { PUBLIC_ORIGIN: origin },
    async (_, url) => {
      link = url;
    },
  );
  const server = createApp(conf, logger("silent"), db.ready, router).listen(
    3971,
    "127.0.0.1",
  );
  await once(server, "listening");
  t.after(() => {
    server.close();
  });
  const browser = await chromium.launch(
    existsSync("/usr/bin/chromium")
      ? { executablePath: "/usr/bin/chromium" }
      : {},
  );
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.route(origin + "/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith("/api/")) return route.continue();
    return route.fulfill({
      path:
        "apps/web/dist" +
        (path.startsWith("/assets/") || path === "/mark.svg"
          ? path
          : "/index.html"),
    });
  });
  const email = crypto.randomUUID() + "@example.org",
    secret = crypto.randomUUID();
  await page.goto(origin + "/register");
  await page.getByLabel("Email").fill(email);
  await page.getByText("Send email link").click();
  await page.getByText(/Check your inbox/).waitFor();
  await page.goto(link);
  await page.getByLabel(/Password ·/).fill(secret);
  await page.getByText("Save password").click();
  await page.waitForURL(origin + "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/Password ·/).fill(secret);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(origin + "/account", { timeout: 20000 });
  await page.getByText(email).waitFor();
  await page.getByRole("link", { name: "Discover jobs" }).click();
  await page.getByRole("button", { name: "Load synthetic demo" }).click();
  await page.getByText("Full-stack engineer", { exact: true }).waitFor();
  await page.getByLabel("Search jobs").fill("remote React");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.locator("p[role=status]").filter({ hasText: "remote" }).waitFor();
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await page.getByRole("button", { name: "Saved", exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.goto(origin + "/account");
  const stopResume = await resumeWorker(
    db,
    conf.REDIS_URL,
    undefined,
    {},
    () => {},
  );
  try {
    await page.getByRole("link", { name: "Resume workspace" }).click();
    await page.getByRole("button", { name: "New resume" }).click();
    await page.getByText("Paste text").click();
    await page
      .getByLabel("Resume text", { exact: true })
      .fill("Synthetic developer skilled in React and SQL");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Upload and analyze" }).click();
    await page
      .getByText("Source text", { exact: true })
      .waitFor({ timeout: 20000 });
    await page
      .getByRole("button", { name: "Line 1", exact: true })
      .first()
      .click();
    await page.getByRole("button", { name: "Save review" }).click();
    await page.getByText(/Manual review/).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    await page.goto(origin + "/jobs");
    await page.getByLabel("Search jobs").fill("remote React");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page
      .locator("p[role=status]")
      .filter({ hasText: "remote" })
      .waitFor();
    await page.getByRole("link", { name: "Analyze resume" }).first().click();
    await page.getByLabel("Resume version").selectOption({ index: 1 });
    await page
      .getByRole("checkbox", { name: /Line 1/ })
      .first()
      .check();
    await page.getByRole("checkbox", { name: /Highlight React/ }).check();
    await page.getByLabel("React priority").selectOption("required");
    page.once("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "Confirm and save" }).click();
    await page.getByText(/Saved version/).waitFor();
    await audit(page);
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    for (const name of ["Resume · PDF", "Letter · DOCX"]) {
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name }).click();
      assert.equal(await (await download).failure(), null);
    }
    await page.getByRole("button", { name: "Undo" }).click();
    assert.equal(await page.getByText("Resume · PDF").count(), 0);
    await page.goto(origin + "/tracker");
    await page.getByRole("button", { name: "+ Add application" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Company").fill("Example Labs");
    await dialog.getByLabel("Role").fill("Product engineer");
    await dialog.getByLabel("Follow-up reminder").fill("2024-02-15");
    await dialog
      .getByLabel("Notes", { exact: true })
      .fill("Private synthetic note");
    await dialog.getByRole("button", { name: "Save application" }).click();
    await page.getByText("Application saved.").waitFor();
    await page.getByText(/1 follow-up due/).waitFor();
    await audit(page);
    const menu = page.getByLabel("Stage for Product engineer at Example Labs");
    await page.setViewportSize({ width: 1366, height: 920 });
    await page
      .getByRole("article")
      .dragTo(page.getByRole("region", { name: "Preparing" }));
    await page
      .getByRole("region", { name: "Preparing" })
      .getByRole("article")
      .waitFor();
    await page.getByText("Application saved.").waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await menu.selectOption("Applied");
    await page.getByText("Application saved.").waitFor();
    await page.reload();
    assert.equal(await menu.inputValue(), "Applied");
    const stale = (
      await (await page.request.get(origin + "/api/v1/tracker")).json()
    ).data[0];
    const change = await page.request.post(
      origin + "/api/v1/tracker/" + stale._id,
      {
        headers: { Origin: origin, "X-JobPilot": "1" },
        data: {
          expected: stale.revision,
          fields: {
            company: stale.company,
            role: stale.role,
            applied: stale.applied,
            interview: "",
            followUp: stale.followUp,
            url: "",
            jobId: "",
            resumeId: "",
            letter: "",
            content: stale.content,
            allowRetrieval: false,
            stage: "Screening",
          },
        },
      },
    );
    assert.ok(change.ok());
    await menu.selectOption("Rejected");
    await page.getByText(/Record changed or was removed/).waitFor();
    await page.waitForFunction(
      () =>
        document.querySelector<HTMLSelectElement>(
          "select[aria-label^='Stage for']",
        )?.value === "Screening",
    );
    assert.equal(await menu.inputValue(), "Screening");
    await page.getByRole("button", { name: "Table", exact: true }).click();
    await menu.selectOption("Interview");
    await page.getByText("Application saved.").waitFor();
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export CSV" }).click();
    assert.equal((await download).suggestedFilename(), "applications.csv");
    await page.getByRole("link", { name: "Analytics", exact: true }).click();
    await page.getByText("100.0%").waitFor();
    await audit(page);
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await page.getByLabel("Monthly AI attempt limit").fill("0");
    await page.getByRole("button", { name: "Save preferences" }).click();
    await page.getByText("Preferences saved.").waitFor();
    await page.goto(origin + "/account");
  } finally {
    await stopResume();
  }
  await page.getByText("Log out").click();
  await page.waitForURL(origin + "/login");
  assert.equal((await page.request.get(origin + "/api/v1/me")).status(), 401);
});
await test("CSV resists spreadsheet formulas and quotes multiline content", () => {
  const output = csv([
    {
      company: " =SUM(A1)",
      role: 'role "1"',
      content: "first,second\nlast",
    } as Entry,
  ]);
  assert.ok(output.includes("' =SUM(A1)"));
  assert.ok(output.includes('role ""1""'));
  assert.ok(output.includes('"first,second\nlast"'));
});
