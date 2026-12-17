import { createHash } from "node:crypto";
import { prepare, prompts } from "./prompts.js";
import { embedding } from "./gemini.js";
import { Queue, Worker } from "bullmq";
import type { services } from "@jobpilot/config";
import { z } from "zod";
import {
  Engine,
  settings,
  operation,
  type Source,
  type Provider,
} from "./engine.js";

type TaskRow = {
  _id: string;
  owner: string;
  sourceId: string;
  operation: z.infer<typeof operation>;
  expires: Date;
  state: string;
  fingerprint: string;
  result?: unknown;
};
type Member = { _id: string; aiEnabled: boolean; monthlyCalls?: number };
type Budget = { _id: string; calls: number; expires: Date };
const queueName = "jobpilot-ai-v1";
export async function startQueue(
  deps: ReturnType<typeof services>,
  redisUrl: string,
  provider: Provider,
  env: unknown,
) {
  const cfg = settings.parse(env);
  const db = deps.mongo.db!;
  const tasks = db.collection<TaskRow>("aiTasks");
  const users = db.collection<Member>("users");
  const sources = db.collection<Source & { _id: string }>("aiSources");
  const budget = db.collection<Budget>("aiBudget");
  const metrics = db.collection("aiMetrics");
  await Promise.all(
    [tasks, sources, budget, metrics].map((c) =>
      c.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    ),
  );
  await Promise.all([tasks, sources].map((c) => c.createIndex({ owner: 1 })));
  const connection = { url: redisUrl };
  const queue = new Queue(queueName, { connection });
  const shutdown = new AbortController();
  const member = (owner: string) =>
    users.findOne(
      { _id: owner, aiEnabled: true },
      { projection: { monthlyCalls: 1 } },
    );
  const read = async (owner: string, id: string) => {
    if (!(await member(owner))) return null;
    return sources.findOne(
      { _id: id, owner, expires: { $gt: new Date() } },
      { projection: { _id: 0, expires: 0 } },
    );
  };
  function fingerprint(source: Source, op: TaskRow["operation"]) {
    const model = op === "embed" ? embedding : cfg.AI_GENERATION_MODEL;
    return createHash("sha256")
      .update(
        JSON.stringify([
          source.owner,
          model,
          prompts[op].version,
          prepare(source.owner, source, op).input,
        ]),
      )
      .digest("hex");
  }
  const worker = new Worker(
    queueName,
    async (job) => {
      const _id = z.uuid().parse(job.id);
      const task = await tasks.findOneAndUpdate(
        { _id, state: "queued", expires: { $gt: new Date() } },
        { $set: { state: "running" } },
      );
      if (!task) return;
      const { owner, sourceId: id } = task;
      try {
        const engine = new Engine(
          provider,
          {
            async read(actor, key) {
              const record = await read(actor, key);
              return record &&
                fingerprint(record, task.operation) === task.fingerprint
                ? record
                : null;
            },
            async reserve(actor, limit) {
              const user = await member(actor);
              if (!user) return false;
              const cap = z
                .number()
                .int()
                .nonnegative()
                .parse(Math.min(user.monthlyCalls ?? limit, limit));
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
                  { _id: key, calls: { $lt: cap } },
                  { $inc: { calls: 1 } },
                )
              ).modifiedCount;
            },
            async record(event) {
              await metrics.insertOne({
                ...event,
                operationId: _id,
                at: new Date(),
                expires: new Date(Date.now() + 30 * 86400000),
              });
            },
          },
          cfg,
        );
        const result = await engine.run({
          owner,
          id,
          operation: task.operation,
          signal: shutdown.signal,
        });
        await tasks.updateOne(
          { _id, owner, state: "running", expires: { $gt: new Date() } },
          { $set: { state: "done", result } },
        );
      } catch {
        await tasks.updateOne(
          { _id, owner, state: "running" },
          { $set: { state: "failed" } },
        );
      }
    },
    { connection, concurrency: cfg.AI_CONCURRENCY },
  );
  worker.on("error", () => {
    console.error("AI queue unavailable");
  });
  return {
    async submit(
      owner: string,
      sourceId: string,
      op: z.infer<typeof operation>,
      operationId: string,
    ) {
      const _id = z.uuid().parse(operationId);
      const id = z.uuid().parse(sourceId);
      const record = await read(z.uuid().parse(owner), id);
      if (!record) throw Error("DENIED");
      await tasks.updateOne(
        {
          _id,
          owner,
          sourceId: id,
          operation: operation.parse(op),
          fingerprint: fingerprint(record, op),
        },
        {
          $setOnInsert: {
            state: "queued",
            expires: new Date(Date.now() + 3600000),
          },
        },
        { upsert: true },
      );
      await queue.add(
        "process",
        {},
        { jobId: _id, removeOnComplete: true, removeOnFail: true, attempts: 1 },
      );
    },
    async result(owner: string, id: string) {
      const task = await tasks.findOne({
        _id: z.uuid().parse(id),
        owner: z.uuid().parse(owner),
        expires: { $gt: new Date() },
      });
      const record = task && (await read(owner, task.sourceId));
      if (
        !task ||
        !record ||
        fingerprint(record, task.operation) !== task.fingerprint
      )
        throw Error("DENIED");
      return { state: task.state, result: task.result };
    },
    async close() {
      shutdown.abort();
      await worker.close();
      await queue.close();
    },
  };
}
