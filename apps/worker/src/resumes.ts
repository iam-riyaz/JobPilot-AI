import { Worker, Queue } from "bullmq";
import { randomUUID } from "node:crypto";
import { Engine, settings, embedding, type Provider } from "@jobpilot/ai";
import { profile, type ResumeRecord } from "@jobpilot/contracts";
import type { services } from "@jobpilot/config";
import { extract } from "./extract.js";
type Services = ReturnType<typeof services>;
export async function resumeWorker(
  deps: Services,
  url: string,
  provider: Provider | undefined,
  env: unknown,
  report: () => void,
) {
  const cfg = settings.parse(env);
  const db = deps.mongo.db!;
  const docs = db.collection<
    ResumeRecord & { fence?: string; model?: string; embeddingModel?: string }
  >("privateResources");
  const users = db.collection<{ _id: string; monthlyCalls?: number }>("users");
  const budget = db.collection<{ _id: string; calls: number; expires: Date }>(
    "aiBudget",
  );
  const metrics = db.collection("aiMetrics");
  await docs.createIndex({ kind: 1, state: 1, lease: 1 });
  const name = "resume-v1-" + db.databaseName;
  const connection = { url };
  const queue = new Queue(name, { connection });
  const shutdown = new AbortController();
  const worker = new Worker(
    name,
    async (job) => {
      const run = job.id!;
      const fence = randomUUID();
      const row = await docs.findOneAndUpdate(
        { kind: "resumes", run, state: "pending" },
        {
          $set: {
            state: "processing",
            stage: "Reading text",
            fence,
            lease: new Date(Date.now() + 120000),
          },
          $inc: { attempts: 1 },
        },
        { returnDocument: "after", promoteBuffers: true },
      );
      if (!row) return;
      const { _id, ownerId: owner } = row;
      const active = {
        _id,
        ownerId: owner,
        run,
        fence,
        state: "processing" as const,
      };
      const abort = new AbortController();
      const signal = AbortSignal.any([
        shutdown.signal,
        abort.signal,
        AbortSignal.timeout(100000),
      ]);
      const check = setInterval(() => {
        void docs
          .findOne(active, { projection: { _id: 1 } })
          .then((r) => {
            if (!r) abort.abort();
          })
          .catch(() => abort.abort());
      }, 1000);
      try {
        if (!(await users.findOne({ _id: owner }, { projection: { _id: 1 } })))
          throw Error("DENIED");
        const lines =
          row.lines ?? (await extract(await deps.storage.read(row), row.ext));
        if (
          !(
            await docs.updateOne(active, {
              $set: { lines, stage: "Extracting evidence" },
            })
          ).matchedCount
        )
          return;
        if (!row.consent) throw Error("consent");
        if (!provider || !cfg.AI_GENERATION_MODEL)
          throw Error("MODEL_DISABLED");
        const engine = new Engine(
          provider,
          {
            async read(actor, id) {
              if (
                actor !== owner ||
                id !== _id ||
                !(await docs.findOne(
                  { ...active, consent: true },
                  { projection: { _id: 1 } },
                ))
              )
                return null;
              return {
                owner,
                kind: "resume",
                confirmed: [],
                text: lines.join("\n"),
              };
            },
            async reserve(actor, limit) {
              const user = await users.findOne(
                { _id: actor },
                { projection: { monthlyCalls: 1 } },
              );
              if (!user) return false;
              const key = actor + "-" + new Date().toISOString().slice(0, 7);
              await budget.updateOne(
                { _id: key },
                {
                  $setOnInsert: {
                    calls: 0,
                    expires: new Date(Date.now() + 40 * 86400000),
                  },
                },
                { upsert: true },
              );
              return !!(
                await budget.updateOne(
                  {
                    _id: key,
                    calls: { $lt: Math.min(user.monthlyCalls ?? limit, limit) },
                  },
                  { $inc: { calls: 1 } },
                )
              ).modifiedCount;
            },
            async record(event) {
              await metrics.insertOne({
                ...event,
                operationId: run,
                requestId: row.requestId,
                at: new Date(),
                expires: new Date(Date.now() + 30 * 86400000),
              });
            },
          },
          cfg,
        );
        const task = { owner, id: _id, resume: true, signal };
        const result = await engine.run({ ...task, operation: "extract" });
        const claims = profile.parse({
          claims: "claims" in result ? result.claims : [],
        }).claims;
        if (!claims.length) throw Error("missing");
        if (
          !(
            await docs.updateOne(active, {
              $set: { stage: "Generating embedding" },
            })
          ).matchedCount
        )
          return;
        const embedded = await engine.run({ ...task, operation: "embed" });
        if (!("vector" in embedded) || !Array.isArray(embedded.vector))
          throw Error("missing");
        await docs.updateOne(active, {
          $set: {
            claims,
            vector: embedded.vector,
            model: cfg.AI_GENERATION_MODEL,
            embeddingModel: embedding,
            state: "completed",
            stage: "Ready for review",
            history: [{ at: new Date(), claims }],
          },
          $unset: { lease: 1, fence: 1, error: 1 },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        const code = [
          "pages",
          "limit",
          "unsafe",
          "malformed",
          "unreadable",
          "missing",
          "QUOTA",
          "DENIED",
          "consent",
          "MODEL_DISABLED",
          "INVALID_OUTPUT",
          "TIMEOUT",
          "UNAVAILABLE",
        ].includes(message)
          ? message
          : "malformed";
        const retry = code === "UNAVAILABLE" && row.attempts < 3;
        await docs.updateOne(active, {
          $set: {
            state: retry ? "pending" : "failed",
            stage: retry ? "Retry scheduled" : "Needs attention",
            error: code,
          },
          $unset: { lease: 1, fence: 1 },
        });
        if (retry) throw err;
      } finally {
        clearInterval(check);
      }
    },
    { connection, concurrency: cfg.AI_CONCURRENCY },
  );
  worker.on("error", report);
  queue.on("error", report);
  let dispatching = false;
  async function dispatch() {
    if (dispatching) return;
    dispatching = true;
    try {
      await docs.updateMany(
        { kind: "resumes", state: "processing", lease: { $lte: new Date() } },
        { $set: { state: "failed", error: "TIMEOUT", stage: "Interrupted" } },
      );
      const pending = await docs
        .find({ kind: "resumes", state: "pending" }, { projection: { run: 1 } })
        .limit(50)
        .toArray();
      for (const { run } of pending)
        await queue.add(
          "resume",
          {},
          {
            jobId: run,
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.3 },
            removeOnComplete: true,
            removeOnFail: true,
          },
        );
    } catch {
      report();
    } finally {
      dispatching = false;
    }
  }
  let cleaning = false;
  const cleanup = setInterval(() => {
    if (!cleaning) {
      cleaning = true;
      void deps.storage
        .sweep()
        .catch(report)
        .finally(() => {
          cleaning = false;
        });
    }
  }, 2000);
  const timer = setInterval(() => void dispatch(), 1000);
  return async () => {
    clearInterval(timer);
    clearInterval(cleanup);
    shutdown.abort();
    await worker.close();
    await queue.close();
  };
}
