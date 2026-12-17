import { matching } from "./match.js";
import type { Router, Response } from "express";
import { z } from "zod";
import { listing, searchInput } from "@jobpilot/contracts";
import {
  discoveryIndexes,
  discoveryAI,
  discover,
  ingest,
  answer,
  synthetic,
  approvedFeed,
  syncEvidence,
  Gemini,
  embedding,
  settings,
} from "@jobpilot/ai";
import { logger, type services } from "@jobpilot/config";
import { AppError } from "./app.js";

export async function jobs(
  router: Router,
  mongo: ReturnType<typeof services>["mongo"],
  env: NodeJS.ProcessEnv,
  actor: (res: Response) => string,
  ok: (res: Response, data: unknown) => void,
  limit: (key: string, max: number) => Promise<void>,
) {
  const db = mongo.db!;
  await discoveryIndexes(db);
  const rows = db.collection<{
    _id: string;
    owner: string;
    kind: string;
    saved?: boolean;
  }>("discovery");
  const feed = env.APPROVED_JOB_FEED
    ? approvedFeed(JSON.parse(env.APPROVED_JOB_FEED))
    : undefined;
  let ai: ReturnType<typeof discoveryAI> | undefined;
  if (env.DISCOVERY_AI === "true") {
    const provider = new Gemini(env.GEMINI_API_KEY ?? "");
    const config = settings.parse(env);
    try {
      await provider.check(embedding);
      if (config.AI_GENERATION_MODEL)
        await provider.check(config.AI_GENERATION_MODEL);
      ai = discoveryAI(db, provider, config);
    } catch {
      logger("error").error(
        { service: "api", code: "MODEL_CHECK_FAILED" },
        "Discovery AI disabled until restart",
      );
    }
  }
  matching(router, db, ai, env, actor, ok, limit);
  router.get("/jobs", (_, res) =>
    ok(res, {
      semantic: !!ai,
      copilot: !!ai && !!env.AI_GENERATION_MODEL,
      feed: feed?.source,
    }),
  );
  router.post("/jobs/search", async (req, res) => {
    const owner = actor(res),
      input = searchInput.parse(req.body);
    await limit("search:" + owner, 150);
    try {
      ok(res, await discover(db, ai, owner, input));
    } catch {
      throw new AppError("UNAVAILABLE");
    }
  });
  router.post("/jobs/import", async (req, res) => {
    const owner = actor(res);
    await limit("import:" + owner, 24);
    const input = z
      .discriminatedUnion("type", [
        z.strictObject({ type: z.literal("paste"), job: listing }),
        z.strictObject({ type: z.literal("demo") }),
        z.strictObject({ type: z.literal("feed") }),
      ])
      .parse(req.body);
    const source =
      input.type === "paste"
        ? { source: "Personal import", load: async () => [input.job] }
        : input.type === "demo"
          ? synthetic
          : feed;
    if (!source) throw new AppError("UNAVAILABLE");
    ok(res, { inserted: await ingest(mongo, owner, source, false) });
  });
  router.post("/jobs/index", async (req, res) => {
    const { consent } = z
      .strictObject({ consent: z.boolean() })
      .parse(req.body);
    if (consent && !ai) throw new AppError("UNAVAILABLE");
    await limit("index:" + actor(res), 10);
    ok(res, { passages: await syncEvidence(mongo, actor(res), consent) });
  });
  router.post("/jobs/ask", async (req, res) => {
    const { question, jobId } = z
      .strictObject({
        question: z.string().trim().min(3).max(400),
        jobId: z.uuid().optional(),
      })
      .parse(req.body);
    await limit("ask:" + actor(res), 40);
    if (!ai || !env.AI_GENERATION_MODEL) throw new AppError("UNAVAILABLE");
    if (
      jobId &&
      !(await rows.findOne({ _id: jobId, owner: actor(res), kind: "job" }))
    )
      throw new AppError("NOT_FOUND");
    try {
      ok(res, await answer(db, ai, actor(res), question, jobId));
    } catch {
      throw new AppError("UNAVAILABLE");
    }
  });
  router.post("/jobs/:id/save", async (req, res) => {
    const { saved } = z.strictObject({ saved: z.boolean() }).parse(req.body);
    if (
      !(
        await rows.updateOne(
          {
            _id: z.uuid().parse(req.params.id),
            owner: actor(res),
            kind: "job",
          },
          { $set: { saved } },
        )
      ).matchedCount
    )
      throw new AppError("NOT_FOUND");
    ok(res, true);
  });
  router.delete("/jobs/:id", async (req, res) => {
    if (
      !(
        await rows.deleteOne({
          _id: z.uuid().parse(req.params.id),
          owner: actor(res),
          kind: "job",
        })
      ).deletedCount
    )
      throw new AppError("NOT_FOUND");
    ok(res, true);
  });
}
