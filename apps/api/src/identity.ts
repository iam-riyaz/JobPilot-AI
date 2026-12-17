import { tracker } from "./tracker.js";
import { jobs } from "./jobs.js";
import { review, grounded, type ResumeRecord } from "@jobpilot/contracts";
import express, { type Response } from "express";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { parseCookie } from "cookie";
import * as oidc from "openid-client";
import { fileTypeFromBuffer } from "file-type";
import { z } from "zod";
import type { services } from "@jobpilot/config";
import { AppError } from "./app.js";

const random = () => randomBytes(32).toString("hex");
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(15).max(128);
const passwordHash = (p: string) =>
  hash(p, { algorithm: 2, memoryCost: 65536, timeCost: 3, parallelism: 1 });
const minute = 60000;
type User = {
  _id: string;
  email: string;
  version: string;
  role: "member" | "admin";
  password?: string;
  google?: string;
};
type Session = {
  _id: string;
  ownerId: string;
  version: string;
  key: string;
  created: Date;
  expires: Date;
  idle: Date;
};
type Mail = (to: string, url: string) => Promise<void>;
export async function identity(
  { mongo, redis, storage }: ReturnType<typeof services>,
  env: NodeJS.ProcessEnv,
  deliver?: Mail,
): Promise<express.Router> {
  const production = env.NODE_ENV === "production";
  const origin = z
    .url()
    .parse(env.PUBLIC_ORIGIN ?? (production ? "" : "http://localhost:5173"));
  const secure = origin.startsWith("https://");
  if (
    new URL(origin).origin !== origin ||
    (!secure &&
      (production || !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)))
  )
    throw Error("Invalid public origin");
  const google = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET;
  const mail = env.RESEND_API_KEY && env.MAIL_FROM;
  if (production && (!google || !mail)) throw Error("Missing providers");
  const send: Mail =
    deliver ??
    (async (to, url) => {
      if (!mail) throw new AppError("UNAVAILABLE");
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: "Bearer " + env.RESEND_API_KEY,
          "content-type": "application/json",
        },
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({
          from: env.MAIL_FROM,
          to: [to],
          subject: "JobPilot AI account access",
          text: !url
            ? "This request does not match an available sign-in method. Try signing in or requesting a password reset."
            : "Confirm your email and set your password within 15 minutes. Ignore this message if you did not request it. " +
              url,
        }),
      });
      if (!response.ok) throw new AppError("UNAVAILABLE");
    });
  const cookie = {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
  };
  const sid = secure ? "__Host-jp" : "jp-local";
  const db = mongo.db!;
  const users = db.collection<User>("users");
  const sessions = db.collection<Session>("sessions");
  const tokens = db.collection<{
    _id: string;
    email: string;
    version: string;
    expires: Date;
  }>("mailTokens");
  const events = db.collection("auditEvents");
  const resources = db.collection<{
    _id: string;
    ownerId: string;
    kind: string;
    bytes?: Buffer;
    external?: boolean;
    hash?: string;
    ext?: string;
    content?: string;
  }>("privateResources");
  await Promise.all([
    users.createIndex({ email: 1 }, { unique: true }),
    users.createIndex({ google: 1 }, { unique: true, sparse: true }),
    sessions.createIndex({ key: 1 }, { unique: true }),
    sessions.createIndex({ ownerId: 1, created: -1 }),
    sessions.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    tokens.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    tokens.createIndex({ email: 1 }),
    resources.createIndex({ ownerId: 1, kind: 1 }),
    events.createIndex({ at: 1 }, { expireAfterSeconds: 90 * 86400 }),
  ]);
  const dummy = await passwordHash(random());
  const router = express.Router();
  function audit(res: Response, event: string, actor?: string) {
    return events.insertOne({
      event,
      actor,
      at: new Date(),
      requestId: res.locals.requestId,
    });
  }
  function ok(res: Response, data: unknown = true) {
    res.json({ data, meta: { requestId: res.locals.requestId } });
  }
  async function limit(key: string, max: number) {
    const count = await redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],900) end; return n",
      1,
      "auth:" + db.databaseName + ":" + digest(key),
    );
    if (Number(count) > max) throw new AppError("LIMITED");
  }
  router.use(async (req, res, next) => {
    const source = req.get("origin");
    if (source && source !== origin) throw new AppError("DENIED");
    if (source) {
      res.vary("Origin");
      res.set({
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "Content-Type, X-JobPilot",
        "Access-Control-Allow-Methods": "GET, POST, DELETE",
      });
    }
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    if (
      !["GET", "HEAD"].includes(req.method) &&
      (source !== origin || req.get("x-jobpilot") !== "1")
    )
      throw new AppError("DENIED");
    if (/^\/auth/i.test(req.path) && req.path !== "/auth/options")
      await limit("ip:" + req.ip, 40);
    next();
  });
  async function issue(res: Response, user: User) {
    const secret = random();
    const session = {
      _id: randomUUID(),
      ownerId: user._id,
      version: user.version,
      key: digest(secret),
      created: new Date(),
      expires: new Date(Date.now() + 7 * 86400000),
      idle: new Date(Date.now() + 30 * minute),
    };
    await audit(res, "login", user._id);
    const previous = parseCookie(res.req.headers.cookie ?? "")[sid];
    if (previous)
      await sessions.deleteOne({ key: digest(previous), ownerId: user._id });
    await sessions.insertOne(session);
    res.cookie(sid, secret, { ...cookie, maxAge: 7 * 86400000 });
  }
  router.get("/auth/options", (_, res) =>
    ok(res, { google: !!google, email: !!(mail || deliver) }),
  );
  router.post("/auth/:action", async (req, res) => {
    const action = req.params.action;
    if (action === "complete") {
      const { token, password: p } = z
        .strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/), password })
        .parse(req.body);
      const t = await tokens.findOneAndDelete({
        _id: digest(token),
        expires: { $gt: new Date() },
      });
      if (!t) throw new AppError("INVALID");
      const version = random();
      const encoded = await passwordHash(p);
      if (t.version) {
        const u = await users.findOneAndUpdate(
          { email: t.email, version: t.version, password: { $exists: true } },
          { $set: { password: encoded, version } },
        );
        if (!u) throw new AppError("INVALID");
        await sessions.deleteMany({ ownerId: u._id, version: t.version });
        await audit(res, "password-reset", u._id);
      } else {
        const id = randomUUID();
        await users
          .insertOne({
            _id: id,
            role: "member",
            email: t.email,
            password: encoded,
            version,
          })
          .catch(() => {
            throw new AppError("INVALID");
          });
        await audit(res, "email-verified", id);
      }
      return ok(res);
    }
    if (action === "login") {
      const { email: e, password: p } = z
        .strictObject({ email, password })
        .parse(req.body);
      await limit("login:" + e, 8);
      const u = await users.findOne({ email: e });
      if (!(await verify(u?.password ?? dummy, p)) || !u?.password) {
        await audit(res, "login-failed", u?._id);
        throw new AppError("INVALID");
      }
      await issue(res, u);
      return ok(res);
    }
    if (action !== "register" && action !== "forgot")
      throw new AppError("NOT_FOUND");
    const { email: e } = z.strictObject({ email }).parse(req.body);
    await limit("mail:" + e, 3);
    const u = await users.findOne({ email: e });
    const secret = random();
    const eligible =
      (action === "register" && !u) || (action === "forgot" && u?.password);
    if (eligible) {
      await tokens.insertOne({
        _id: digest(secret),
        expires: new Date(Date.now() + 15 * minute),
        email: e,
        version: u?.version ?? "",
      });
    }
    await send(e, eligible ? origin + "/complete#" + secret : "");
    await audit(res, "email-request", u?._id);
    ok(res);
  });
  const callback = origin + "/api/v1/auth/google/callback";
  const provider = () =>
    oidc.discovery(
      new URL("https://accounts.google.com"),
      env.GOOGLE_CLIENT_ID!,
      undefined,
      oidc.ClientSecretPost(env.GOOGLE_CLIENT_SECRET!),
      { timeout: 4 },
    );
  router.get("/auth/google", async (_, res) => {
    if (!google) throw new AppError("UNAVAILABLE");
    const client = await provider();
    const state = random(),
      nonce = random(),
      verifier = oidc.randomPKCECodeVerifier(),
      binding = random();
    await redis.set(
      "oauth:" + digest(binding),
      JSON.stringify({ state, nonce, verifier }),
      "EX",
      300,
    );
    res.cookie(sid + "-state", binding, { ...cookie, maxAge: 300000 });
    res.redirect(
      oidc.buildAuthorizationUrl(client, {
        redirect_uri: callback,
        scope: "openid email",
        state,
        nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: "S256",
        prompt: "select_account",
      }).href,
    );
  });
  router.get("/auth/google/callback", async (req, res) => {
    const binding = parseCookie(req.headers.cookie ?? "")[sid + "-state"];
    if (!google || !binding) throw new AppError("INVALID");
    const raw = await redis.getdel("oauth:" + digest(binding));
    res.clearCookie(sid + "-state", cookie);
    if (!raw) throw new AppError("INVALID");
    const { state, nonce, verifier } = z
      .object({ state: z.string(), nonce: z.string(), verifier: z.string() })
      .parse(JSON.parse(raw));
    if (req.query.state !== state) throw new AppError("INVALID");
    const url = new URL(callback);
    url.search = new URL(req.originalUrl, origin).search;
    const result = await oidc.authorizationCodeGrant(await provider(), url, {
      expectedNonce: nonce,
      expectedState: state,
      pkceCodeVerifier: verifier,
      idTokenExpected: true,
    });
    const claims = z
      .object({
        sub: z.string().min(1),
        email,
        email_verified: z.literal(true),
      })
      .parse(result.claims());
    let u = await users.findOne({ google: claims.sub });
    if (!u) {
      u = {
        _id: randomUUID(),
        email: claims.email,
        google: claims.sub,
        role: "member",
        version: random(),
      };
      await users.insertOne(u).catch(() => {
        throw new AppError("DENIED");
      });
    }
    await issue(res, u);
    res.redirect(origin + "/account");
  });
  router.use(async (req, res, next) => {
    const key = digest(parseCookie(req.headers.cookie ?? "")[sid] ?? "");
    const now = new Date();
    const session = await sessions.findOneAndUpdate(
      { key, idle: { $gt: now }, expires: { $gt: now } },
      { $set: { idle: new Date(Date.now() + 30 * minute) } },
    );
    if (!session) throw new AppError("INVALID");
    const user = await users.findOne({
      _id: session.ownerId,
      version: session.version,
    });
    if (!user) throw new AppError("INVALID");
    res.locals.identity = { session, user };
    next();
  });
  function current(res: Response) {
    return res.locals.identity as { session: Session; user: User };
  }
  await tracker(
    router,
    { mongo, redis },
    env,
    (res) => current(res).user,
    ok,
    limit,
  );
  await jobs(router, mongo, env, (res) => current(res).user._id, ok, limit);
  router.get("/me", async (_, res) => {
    const { user, session } = current(res);
    const list = await sessions
      .find(
        {
          ownerId: user._id,
          version: user.version,
          idle: { $gt: new Date() },
          expires: { $gt: new Date() },
        },
        { projection: { _id: 1, created: 1 } },
      )
      .sort({ created: -1 })
      .limit(50)
      .toArray();
    const resumes = await resources
      .find(
        { ownerId: user._id, kind: "resumes" },
        { projection: { _id: 1, ext: 1 } },
      )
      .limit(100)
      .toArray();
    ok(res, {
      resumes,
      email: user.email,
      role: user.role,
      current: session._id,
      sessions: list,
    });
  });
  router.post("/sessions/rotate", async (_, res) => {
    const { session, user } = current(res);
    const secret = random();
    if (
      !(
        await sessions.updateOne(
          { _id: session._id, key: session.key },
          { $set: { key: digest(secret) } },
        )
      ).matchedCount
    )
      throw new AppError("INVALID");
    res.cookie(sid, secret, { ...cookie, expires: session.expires });
    await audit(res, "rotated", user._id);
    ok(res);
  });
  router.delete("/sessions/:id", async (req, res) => {
    const { session, user } = current(res);
    const id = z.uuid().parse(req.params.id);
    if (
      !(await sessions.deleteOne({ _id: id, ownerId: user._id })).deletedCount
    )
      throw new AppError("NOT_FOUND");
    if (session._id === id) res.clearCookie(sid, cookie);
    await audit(res, "revoked", user._id);
    ok(res);
  });
  router.delete("/me", async (req, res) => {
    const { session, user } = current(res);
    z.strictObject({ confirm: z.literal("DELETE") }).parse(req.body);
    if (Date.now() - session.created.getTime() > 5 * minute)
      throw new AppError("DENIED");
    await mongo.transaction(async (tx) => {
      const options = { session: tx };
      if (
        !(
          await users.deleteOne(
            { _id: user._id, version: user.version },
            options,
          )
        ).deletedCount
      )
        throw new AppError("INVALID");
      await tokens.deleteMany({ email: user.email }, options);
      await sessions.deleteMany({ ownerId: user._id }, options);
      await storage.retire(user._id, tx);
      await resources.deleteMany({ ownerId: user._id }, options);
      await db
        .collection<{ _id: string }>("aiBudget")
        .deleteMany({ _id: { $regex: "^" + user._id + "-" } }, options);
      for (const name of ["aiTasks", "aiSources", "discovery"])
        await db.collection(name).deleteMany({ owner: user._id }, options);
    });
    res.clearCookie(sid, cookie);
    await audit(res, "deleted", user._id);
    ok(res);
  });
  router.get("/admin/audit", async (_, res) => {
    if (current(res).user.role !== "admin") throw new AppError("DENIED");
    ok(res, await events.find().sort({ at: -1 }).limit(50).toArray());
  });
  const resumes = db.collection<ResumeRecord>("privateResources");
  await resumes.createIndex(
    { ownerId: 1, hash: 1 },
    { unique: true, partialFilterExpression: { hash: { $exists: true } } },
  );
  await resumes.createIndex({ ownerId: 1, kind: 1, created: -1 });
  await resumes.createIndex({ run: 1 }, { sparse: true });
  router.get("/resumes", async (_, res) => {
    const ownerId = current(res).user._id;
    ok(
      res,
      await resumes
        .find(
          { kind: "resumes", ownerId },
          {
            projection: {
              _id: 1,
              title: 1,
              family: 1,
              created: 1,
              ext: 1,
              state: 1,
              stage: 1,
            },
          },
        )
        .sort({ created: -1 })
        .limit(100)
        .toArray(),
    );
  });
  router.get("/resumes/:id/profile", async (req, res) => {
    const row = await resumes.findOne(
      {
        _id: z.uuid().parse(req.params.id),
        ownerId: current(res).user._id,
        kind: "resumes",
      },
      {
        projection: {
          bytes: 0,
          vector: 0,
          ownerId: 0,
          hash: 0,
          tailoring: 0,
          sequence: 0,
        },
      },
    );
    if (!row) throw new AppError("NOT_FOUND");
    ok(res, row);
  });
  router.delete("/resumes/:id", async (req, res) => {
    const ownerId = current(res).user._id;
    const parent = z.uuid().parse(req.params.id);
    await mongo.transaction(async (session) => {
      await db
        .collection<User & { writes: number }>("users")
        .updateOne({ _id: ownerId }, { $inc: { writes: 1 } }, { session });
      await storage.retire(ownerId, session, parent);
      if (
        !(
          await resumes.deleteOne(
            { _id: parent, ownerId, kind: "resumes" },
            { session },
          )
        ).deletedCount
      )
        throw new AppError("NOT_FOUND");
      await db
        .collection("discovery")
        .deleteMany({ owner: ownerId, parent }, { session });
    });
    await audit(res, "resume-deleted", ownerId);
    ok(res);
  });
  router.post("/resumes/:id/:action", async (req, res) => {
    const key = {
      _id: z.uuid().parse(req.params.id),
      ownerId: current(res).user._id,
      kind: "resumes" as const,
    };
    const row = await resumes.findOne(key, {
      projection: { bytes: 0, vector: 0 },
    });
    if (!row) throw new AppError("NOT_FOUND");
    let changed = false;
    if (req.params.action === "review") {
      const data = review.parse(req.body);
      if (!row.lines || !grounded(data.claims, row.lines) || row.revision >= 20)
        throw new AppError("BAD_REQUEST");
      changed = !!(
        await resumes.updateOne(
          {
            ...key,
            state: { $in: ["completed", "failed"] },
            revision: data.revision,
          },
          {
            $set: { claims: data.claims },
            $inc: { revision: 1 },
            $push: { history: { at: new Date(), claims: data.claims } },
          },
        )
      ).matchedCount;
    } else if (req.params.action === "cancel") {
      changed = !!(
        await resumes.updateOne(
          { ...key, state: { $in: ["pending", "processing"] } },
          { $set: { state: "cancelled", stage: "Cancelled", consent: false } },
        )
      ).matchedCount;
    } else if (req.params.action === "retry") {
      z.strictObject({ consent: z.literal(true) }).parse(req.body);
      await limit("retry:" + key.ownerId, 10);
      changed = !!(
        await resumes.updateOne(
          { ...key, state: { $in: ["failed", "cancelled"] }, revision: 0 },
          {
            $set: {
              state: "pending",
              stage: "Queued",
              attempts: 0,
              run: randomUUID(),
              consent: true,
            },
            $unset: { error: 1 },
          },
        )
      ).matchedCount;
    }
    if (!changed) throw new AppError("BAD_REQUEST");
    await db
      .collection("discovery")
      .deleteMany({ owner: key.ownerId, parent: key._id });
    ok(res);
  });
  router.post(
    "/resumes",
    express.raw({
      type: "application/octet-stream",
      limit: "5mb",
      inflate: false,
    }),
    async (req, res) => {
      const { user } = current(res);
      await limit("upload:" + user._id, 10);
      let title: string;
      try {
        title = decodeURIComponent(req.get("X-Resume-Title") ?? "My resume");
      } catch {
        throw new AppError("BAD_REQUEST");
      }
      const meta = z
        .strictObject({
          title: z.string().trim().min(1).max(80).default("My resume"),
          family: z.uuid().optional(),
          consent: z.literal("yes").optional(),
        })
        .parse({ ...req.query, title });
      const pasted = !Buffer.isBuffer(req.body);
      const bytes: Buffer = pasted
        ? Buffer.from(
            z
              .strictObject({ text: z.string().trim().min(1).max(24000) })
              .parse(req.body).text,
          )
        : req.body;
      const ext = pasted
        ? "txt"
        : (await fileTypeFromBuffer(bytes).catch(() => undefined))?.ext;
      if (!ext || (!pasted && !["pdf", "docx"].includes(ext)))
        throw new AppError("UNSUPPORTED");
      const ownerId = user._id;
      const hash = createHash("sha256").update(bytes).digest("hex");
      const id = randomUUID();
      const duplicate = () =>
        resumes.findOne({ ownerId, hash }, { projection: { _id: 1 } });
      const old = await duplicate();
      if (old) return ok(res, { id: old._id, duplicate: true });
      await storage.prepare(id, bytes).catch(() => {
        throw new AppError("UNAVAILABLE");
      });
      try {
        await mongo.transaction(async (session) => {
          if (
            !(
              await users.updateOne(
                { _id: ownerId, version: user.version },
                { $inc: { uploadCount: 1 } },
                { session },
              )
            ).matchedCount
          )
            throw new AppError("INVALID");
          if (
            (await resumes.countDocuments(
              { ownerId, kind: "resumes" },
              { session, limit: 100 },
            )) >= 100
          )
            throw new AppError("LIMITED");
          if (
            meta.family &&
            !(await resumes.findOne(
              { ownerId, kind: "resumes", family: meta.family },
              { session, projection: { _id: 1 } },
            ))
          )
            throw new AppError("NOT_FOUND");
          await storage.commit(id, session);
          await resumes.insertOne(
            {
              _id: id,
              ownerId,
              kind: "resumes",
              title: meta.title,
              created: new Date(),
              family: meta.family ?? id,
              run: randomUUID(),
              hash,
              ...(storage.enabled ? { external: true } : { bytes }),
              ext,
              consent: !!meta.consent,
              state: "pending",
              stage: "Queued",
              history: [],
              revision: 0,
              attempts: 0,
              requestId: String(res.locals.requestId),
            },
            { session },
          );
        });
      } catch (e) {
        const match = await duplicate();
        if (match) return ok(res, { id: match._id, duplicate: true });
        throw e;
      }
      await audit(res, "uploaded", ownerId);
      ok(res, { id });
    },
  );
  router.get("/:kind/:id", async (req, res) => {
    const kind = z
      .enum(["resumes", "applications", "conversations", "documents"])
      .parse(req.params.kind);
    const id = z.uuid().parse(req.params.id);
    const resource = await resources.findOne(
      { _id: id, kind, ownerId: current(res).user._id },
      { promoteBuffers: true },
    );
    if (!resource) throw new AppError("NOT_FOUND");
    if (resource.bytes || resource.external)
      res
        .attachment(id + "." + resource.ext)
        .type("application/octet-stream")
        .send(
          await storage.read(resource).catch(() => {
            throw new AppError("UNAVAILABLE");
          }),
        );
    else ok(res, { id, content: resource.content });
  });
  return router;
}
