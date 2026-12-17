import { z } from "zod";
import type { Router, Response } from "express";
import type { services } from "@jobpilot/config";
import { settings } from "@jobpilot/ai";
import {
  application,
  score,
  weightSchema,
  defaults,
  rubric,
  type Entry,
  type ResumeRecord,
  type Revision,
  type Listing,
  type Preferences,
  type Stats,
} from "@jobpilot/contracts";
import { AppError } from "./app.js";

type Dependencies = Pick<ReturnType<typeof services>, "mongo" | "redis">;
type Account = { _id: string; role: string; email: string };
type RecordRow = Entry & {
  ownerId: string;
  kind: "applications";
  submitted: boolean;
  interviewed: boolean;
};
const revision = z.int().min(0);
const count = [{ $group: { _id: "$stage", count: { $sum: 1 } } }];
export async function tracker(
  router: Router,
  { mongo, redis }: Dependencies,
  env: NodeJS.ProcessEnv,
  current: (r: Response) => Account,
  ok: (r: Response, v: unknown) => void,
  limit: (key: string, n: number) => Promise<void>,
) {
  const db = mongo.db!;
  const rows = db.collection<RecordRow>("privateResources");
  const resumes = db.collection<ResumeRecord & { tailoring?: Revision[] }>(
    "privateResources",
  );
  const jobs = db.collection<{
    _id: string;
    owner: string;
    job: Listing;
    kind: string;
    until: Date;
  }>("discovery");
  const users = db.collection<
    Account & Partial<Preferences> & { writes: number }
  >("users");
  const budget = db.collection<{ _id: string; calls: number }>("aiBudget");
  const maximum = settings.parse(env).AI_MONTHLY_CALLS;
  const weights = env.MATCH_WEIGHTS
    ? weightSchema.parse(JSON.parse(env.MATCH_WEIGHTS))
    : defaults;
  await Promise.all([
    rows.createIndex({ ownerId: 1, kind: 1, updated: -1 }),
    rows.createIndex({ ownerId: 1, kind: 1, stage: 1, applied: 1 }),
    rows.createIndex({ kind: 1, state: 1 }),
    db.collection("aiMetrics").createIndex({ at: -1 }),
    jobs.createIndex({ kind: 1, updated: -1 }),
  ]);
  const scope = (ownerId: string) => ({
    ownerId,
    kind: "applications" as const,
  });
  async function preferences(owner: string) {
    const [u, b] = await Promise.all([
      users.findOne({ _id: owner }, { projection: { password: 0, google: 0 } }),
      budget.findOne({
        _id: owner + "-" + new Date().toISOString().slice(0, 7),
      }),
    ]);
    if (!u) throw new AppError("INVALID");
    return {
      email: u.email,
      admin: u.role === "admin",
      displayName: u.displayName ?? "",
      monthlyCalls: Math.min(maximum, u.monthlyCalls ?? maximum),
      maximum,
      used: b?.calls ?? 0,
      hideNotes: u.hideNotes ?? true,
      reminders: u.reminders ?? true,
    };
  }
  router.get("/settings", async (_, res) =>
    ok(res, await preferences(current(res)._id)),
  );
  router.post("/settings", async (req, res) => {
    const owner = current(res)._id;
    const input = z
      .strictObject({
        displayName: z.string().trim().max(70),
        hideNotes: z.boolean(),
        reminders: z.boolean(),
        monthlyCalls: z.int().min(0).max(maximum),
      })
      .parse(req.body);
    await users.updateOne({ _id: owner }, { $set: input });
    ok(res, await preferences(owner));
  });
  router.get("/tracker/options", async (req, res) => {
    const owner = current(res)._id;
    const id = z.uuid().optional().parse(req.query.job);
    const job = id
      ? await jobs.findOne(
          { _id: id, kind: "job", owner, until: { $gt: new Date() } },
          { projection: { job: 1 } },
        )
      : null;
    if (id && !job) throw new AppError("NOT_FOUND");
    const versions = await resumes
      .find(
        { ownerId: owner, kind: "resumes" },
        { projection: { title: 1, tailoring: 1, revision: 1, created: 1 } },
      )
      .sort({ created: -1 })
      .limit(100)
      .toArray();
    ok(res, {
      resumes: versions.map((r) => ({
        id: r._id,
        title:
          r.title +
          " · " +
          r.created.toISOString().slice(0, 10) +
          " · " +
          r._id.slice(0, 6),
        letters: (r.tailoring ?? [])
          .filter(
            (v) =>
              v.accepted.length &&
              v.revision === r.revision &&
              v.version === rubric,
          )
          .map(({ at, jobId }) => ({ at, jobId })),
      })),
      ...(job
        ? {
            job: {
              id: job._id,
              role: job.job.title,
              company: job.job.company,
              url: job.job.url ?? "",
            },
          }
        : {}),
    });
  });
  router.get("/tracker", async (_, res) =>
    ok(
      res,
      await rows
        .find(
          { ...scope(current(res)._id), history: { $exists: true } },
          { projection: { ownerId: 0, kind: 0, submitted: 0, interviewed: 0 } },
        )
        .sort({ updated: -1 })
        .limit(500)
        .toArray(),
    ),
  );
  router.post("/tracker/:id", async (req, res) => {
    const owner = current(res)._id,
      _id = z.uuid().parse(req.params.id);
    const { expected, fields } = z
      .strictObject({ expected: revision.nullable(), fields: application })
      .parse(req.body);
    await limit("tracker:" + owner, 400);
    const selector = { ...scope(owner), _id, history: { $exists: true } };
    const now = new Date().toISOString();
    const result = await mongo.transaction(async (session) => {
      const old = await rows.findOne(selector, { session });
      if (expected !== null && !old) throw new AppError("NOT_FOUND");
      if ((old?.revision ?? null) !== expected) throw new AppError("CONFLICT");
      if (
        !old ||
        old.content !== fields.content ||
        old.allowRetrieval !== fields.allowRetrieval
      ) {
        if (
          !(
            await users.updateOne(
              { _id: owner },
              { $inc: { writes: 1 } },
              { session },
            )
          ).matchedCount
        )
          throw new AppError("INVALID");
        if (
          !old &&
          (await rows.countDocuments(scope(owner), { session, limit: 500 })) >=
            500
        )
          throw new AppError("LIMITED");
      }
      let resumeTitle = old?.resumeTitle ?? "",
        compatibility = old?.compatibility ?? null,
        missing = old?.missing ?? [];
      if (
        !old ||
        old.resumeId !== fields.resumeId ||
        old.jobId !== fields.jobId ||
        old.letter !== fields.letter
      ) {
        const resume = fields.resumeId
          ? await resumes.findOne(
              { _id: fields.resumeId, kind: "resumes", ownerId: owner },
              {
                session,
                projection: {
                  lines: 1,
                  title: 1,
                  claims: 1,
                  revision: 1,
                  tailoring: 1,
                },
              },
            )
          : null;
        const listing = fields.jobId
          ? await jobs.findOne(
              {
                _id: fields.jobId,
                owner,
                kind: "job",
                until: { $gt: new Date() },
              },
              { session, projection: { job: 1 } },
            )
          : null;
        if ((fields.resumeId && !resume) || (fields.jobId && !listing))
          throw new AppError("NOT_FOUND");
        const version = resume?.tailoring?.find(
          (v) =>
            v.jobId === fields.jobId &&
            v.at === fields.letter &&
            v.revision === resume.revision &&
            v.version === rubric &&
            v.accepted.length,
        );
        if (fields.letter && !version) throw new AppError("BAD_REQUEST");
        resumeTitle = resume?.title ?? "";
        const report =
          listing && resume?.lines && version
            ? score({
                job: listing.job,
                claims: resume.claims ?? [],
                lines: resume.lines,
                confirmed: version.confirmed,
                priorities: version.priorities,
                weights,
              })
            : null;
        compatibility = report?.overall ?? null;
        missing = report?.missing ?? [];
      }
      const history = old?.history ?? [];
      if (old?.stage !== fields.stage)
        history.push({ stage: fields.stage, at: now });
      if (history.length > 200) throw new AppError("LIMITED");
      const applied =
        fields.applied ||
        (!old?.submitted && fields.stage === "Applied" ? now.slice(0, 10) : "");
      const entry: Entry = {
        ...fields,
        applied,
        _id,
        created: old?.created ?? now,
        updated: now,
        history,
        revision: (expected ?? -1) + 1,
        resumeTitle,
        compatibility,
        missing,
      };
      const row = {
        ...entry,
        ...scope(owner),
        submitted:
          !!applied ||
          history.some((h) =>
            ["Applied", "Screening", "Interview", "Offer"].includes(h.stage),
          ),
        interviewed: history.some((h) => h.stage === "Interview"),
      };
      if (old) {
        if (
          !(
            await rows.replaceOne(
              { ...selector, revision: old.revision },
              row,
              { session },
            )
          ).matchedCount
        )
          throw new AppError("CONFLICT");
        if (old.content !== row.content || !row.allowRetrieval)
          await db
            .collection("discovery")
            .deleteMany({ owner, parent: _id }, { session });
      } else {
        try {
          await rows.insertOne(row, { session });
        } catch (e) {
          if ((e as { code?: number }).code === 11000)
            throw new AppError("CONFLICT");
          throw e;
        }
      }
      return entry;
    });
    ok(res, result);
  });
  router.delete("/tracker/:id", async (req, res) => {
    const owner = current(res)._id,
      _id = z.uuid().parse(req.params.id);
    const input = z.strictObject({ expected: revision }).parse(req.body);
    await mongo.transaction(async (session) => {
      await users.updateOne(
        { _id: owner },
        { $inc: { writes: 1 } },
        { session },
      );
      const key = { ...scope(owner), _id, history: { $exists: true } };
      if (
        !(
          await rows.deleteOne(
            { ...key, revision: input.expected },
            { session },
          )
        ).deletedCount
      )
        throw new AppError(
          (await rows.findOne(key, { session })) ? "CONFLICT" : "NOT_FOUND",
        );
      await db
        .collection("discovery")
        .deleteMany({ owner, parent: _id }, { session });
    });
    ok(res, true);
  });
  router.get("/analytics", async (_, res) => {
    const owner = current(res)._id;
    const [data] = await rows
      .aggregate<
        Pick<Stats, "byStage" | "skills" | "trends"> & { summary: Stats[] }
      >(
        [
          { $match: { ...scope(owner), history: { $exists: true } } },
          {
            $facet: {
              summary: [
                {
                  $group: {
                    _id: null,
                    total: { $sum: 1 },
                    submitted: { $sum: { $cond: ["$submitted", 1, 0] } },
                    interviewed: { $sum: { $cond: ["$interviewed", 1, 0] } },
                    average: { $avg: "$compatibility" },
                    scored: {
                      $sum: { $cond: [{ $isNumber: "$compatibility" }, 1, 0] },
                    },
                  },
                },
              ],
              byStage: count,
              trends: [
                { $match: { applied: { $gt: "" } } },
                {
                  $group: {
                    _id: { $substrBytes: ["$applied", 0, 7] },
                    count: { $sum: 1 },
                  },
                },
                { $sort: { _id: -1 } },
                { $limit: 12 },
              ],
              skills: [
                { $unwind: "$missing" },
                { $group: { _id: "$missing", count: { $sum: 1 } } },
                { $sort: { count: -1, _id: 1 } },
                { $limit: 10 },
              ],
            },
          },
        ],
        { maxTimeMS: 4000 },
      )
      .toArray();
    const summary = data?.summary[0],
      prefs = await preferences(owner);
    ok(res, {
      total: summary?.total ?? 0,
      submitted: summary?.submitted ?? 0,
      interviewed: summary?.interviewed ?? 0,
      conversion: summary?.submitted
        ? summary.interviewed / summary.submitted
        : null,
      average: summary?.average ?? null,
      scored: summary?.scored ?? 0,
      byStage: data?.byStage ?? [],
      trends: data?.trends ?? [],
      skills: data?.skills ?? [],
      used: prefs.used,
      cap: prefs.monthlyCalls,
    });
  });
  router.get("/settings/export", async (_, res) => {
    const owner = current(res)._id;
    await limit("export:" + owner, 5);
    const account = await preferences(owner);
    res.attachment("jobpilot.ndjson").type("application/x-ndjson");
    res.write(JSON.stringify({ account }) + "\n");
    for (const cursor of [
      rows
        .find(
          { ownerId: owner },
          { projection: { vector: 0 }, promoteBuffers: true },
        )
        .limit(1000),
      jobs
        .find({ owner, kind: "job" }, { projection: { vector: 0 } })
        .limit(1000),
    ]) {
      for await (const item of cursor.batchSize(1)) {
        if (res.destroyed) return;
        if (!res.write(JSON.stringify(item) + "\n"))
          await new Promise<void>((resolve) => {
            const done = () => {
              res.off("close", done);
              res.off("drain", done);
              resolve();
            };
            res.once("close", done);
            res.once("drain", done);
          });
      }
    }
    res.end(JSON.stringify({ complete: true }) + "\n");
  });
  router.get("/admin/operations", async (_, res) => {
    if (current(res).role !== "admin") throw new AppError("DENIED");
    const [mongoOk, redisOk] = await Promise.all([
      db.command({ ping: 1 }).then(
        () => true,
        () => false,
      ),
      redis.ping().then(
        (v) => v === "PONG",
        () => false,
      ),
    ]);
    const [listing] = await jobs
      .aggregate(
        [
          { $match: { kind: "job" } },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              latest: { $max: "$updated" },
            },
          },
        ],
        { maxTimeMS: 4000 },
      )
      .toArray();
    const queues = await rows
      .aggregate(
        [
          { $match: { kind: "resumes" } },
          {
            $group: {
              _id: { $concat: ["Resume · ", "$state"] },
              count: { $sum: 1 },
            },
          },
          {
            $unionWith: {
              coll: "discovery",
              pipeline: [
                {
                  $group: {
                    _id: { $concat: ["Index · ", "$status"] },
                    count: { $sum: 1 },
                  },
                },
              ],
            },
          },
          {
            $unionWith: {
              coll: "aiTasks",
              pipeline: [
                {
                  $group: {
                    _id: { $concat: ["AI · ", "$state"] },
                    count: { $sum: 1 },
                  },
                },
              ],
            },
          },
        ],
        { maxTimeMS: 4000 },
      )
      .toArray();
    const depths = await Promise.all(
      [
        "resume-v1-" + db.databaseName,
        "discovery-" + db.databaseName,
        "jobpilot-ai-v1",
      ].map(async (queue, i) => {
        const key = "bull:" + queue + ":";
        const [waiting, active, delayed, failed] = await Promise.all([
          redis.llen(key + "wait"),
          redis.llen(key + "active"),
          redis.zcard(key + "delayed"),
          redis.zcard(key + "failed"),
        ]);
        return {
          name: ["Resume", "Discovery", "AI"][i],
          waiting,
          active,
          delayed,
          failed,
        };
      }),
    ).catch(() => null);
    const [usage] = await db
      .collection("aiMetrics")
      .aggregate(
        [
          { $match: { at: { $gte: new Date(Date.now() - 86400000) } } },
          {
            $group: {
              _id: null,
              attempts: { $sum: 1 },
              meanMs: { $avg: "$ms" },
              estimatedUsd: { $sum: "$usd" },
              priced: { $sum: { $cond: [{ $isNumber: "$usd" }, 1, 0] } },
              failures: { $sum: { $cond: [{ $eq: ["$status", "OK"] }, 0, 1] } },
              tokens: { $sum: { $add: ["$inputTokens", "$outputTokens"] } },
              metered: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $isNumber: "$inputTokens" },
                        { $isNumber: "$outputTokens" },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ],
        { maxTimeMS: 4000 },
      )
      .toArray();
    ok(res, {
      mongo: mongoOk,
      redis: redisOk,
      listings: listing?.count ?? 0,
      latest: listing?.latest ?? null,
      queues,
      depths,
      http: res.app.locals.counters,
      usage: usage
        ? { ...usage, failureRate: usage.failures / usage.attempts }
        : {
            attempts: 0,
            failures: 0,
            tokens: 0,
            metered: 0,
            failureRate: null,
            meanMs: null,
            estimatedUsd: 0,
            priced: 0,
          },
    });
  });
}
