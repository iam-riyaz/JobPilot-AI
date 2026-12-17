import { randomUUID, createHash } from "node:crypto";
import type { services } from "@jobpilot/config";
import {
  listing,
  searchInput,
  type Listing,
  type Results,
  type ResumeRecord,
} from "@jobpilot/contracts";
import { Engine, embedding, type Provider } from "./engine.js";
import { dimensions } from "./gemini.js";
import { prepareResume } from "./prompts.js";
import { Queue, Worker } from "bullmq";
import { z } from "zod";

type Services = ReturnType<typeof services>;
type Database = NonNullable<Services["mongo"]["db"]>;
const version = embedding + "-" + dimensions + "-v1";
const index = "discovery_v1";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const clean = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim();
const safe = (s: string) =>
  prepareResume(s)
    .items.filter(
      (l) => !/(system:|developer:|disregard|reveal secrets|<script)/i.test(l),
    )
    .join("\n");
type Row = {
  _id: string;
  owner: string;
  kind: "job" | "resumes" | "applications";
  parent: string;
  ref: string;
  hash: string;
  content: string;
  source: string;
  updated: Date;
  until: Date;
  version: string;
  status: string;
  saved: boolean;
  job?: Listing;
  place?: string;
  vector?: number[];
  similarity?: number;
  model?: string;
  dimensions?: number;
  revision?: number;
};
const collection = (db: Database) => db.collection<Row>("discovery");
export async function discoveryIndexes(db: Database, atlas = false) {
  const rows = collection(db);
  await rows.createIndexes([
    { key: { owner: 1, kind: 1, hash: 1, parent: 1 }, unique: true },
    { key: { owner: 1, kind: 1, updated: -1 } },
    { key: { owner: 1, parent: 1 } },
    { key: { status: 1, version: 1, until: 1 } },
    { key: { until: 1 }, expireAfterSeconds: 0 },
    {
      key: { owner: 1, kind: 1, content: "text" },
      default_language: "english",
    },
  ]);
  if (atlas) {
    const [current] = await rows.listSearchIndexes(index).toArray();
    if (!current) await rows.createSearchIndex(discoveryIndex());
    else verifyIndex(current);
  }
}
export function discoveryIndex() {
  return {
    name: index,
    type: "vectorSearch",
    definition: {
      fields: [
        {
          type: "vector",
          path: "vector",
          numDimensions: dimensions,
          similarity: "cosine",
        },
        ...[
          "_id",
          "owner",
          "kind",
          "parent",
          "version",
          "status",
          "until",
          "saved",
          "place",
          "job.mode",
          "job.employment",
          "job.years",
        ].map((path) => ({ type: "filter", path })),
      ],
    },
  };
}
export function verifyIndex(value: unknown) {
  const definition = z
    .object({
      name: z.literal(index),
      type: z.literal("vectorSearch"),
      latestDefinition: z.object({
        fields: z.array(
          z.object({
            path: z.string(),
            type: z.string(),
            numDimensions: z.number().optional(),
            similarity: z.string().optional(),
            quantization: z.string().optional(),
          }),
        ),
      }),
    })
    .parse(value);
  const fields = definition.latestDefinition.fields;
  const expected = discoveryIndex().definition.fields;
  if (
    fields.length !== expected.length ||
    expected.some(
      (f) =>
        !fields.some(
          (g) =>
            g.type === f.type &&
            g.path === f.path &&
            (f.type === "filter" ||
              (g.numDimensions === dimensions &&
                g.similarity === "cosine" &&
                (!g.quantization || g.quantization === "none"))),
        ),
    )
  )
    throw Error("Discovery index drift");
}

export interface JobProvider {
  source: string;
  load(): Promise<unknown>;
}
export function approvedFeed(config: unknown): JobProvider {
  const c = z
    .strictObject({
      source: z.string().min(1).max(100),
      endpoint: z.url({ protocol: /^https$/ }),
      terms: z.url({ protocol: /^https$/ }),
      approvedUntil: z.iso.datetime(),
      hosts: z.array(z.hostname()).min(1),
      keyEnv: z
        .string()
        .regex(/^JOB_FEED_KEY_[A-Z0-9_]+$/)
        .optional(),
    })
    .parse(config);
  return {
    source: c.source,
    async load() {
      if (Date.parse(c.approvedUntil) <= Date.now())
        throw Error("Approval expired");
      const key = c.keyEnv ? process.env[c.keyEnv] : undefined;
      if (c.keyEnv && !key) throw Error("Missing feed credential");
      const res = await fetch(c.endpoint, {
        redirect: "error",
        signal: AbortSignal.timeout(6000),
        headers: key ? { authorization: "Bearer " + key } : {},
      });
      if (!res.ok || !res.body) throw Error("Feed unavailable");
      let body = "";
      const decoder = new TextDecoder();
      for await (const part of res.body) {
        body += decoder.decode(part, { stream: true });
        if (body.length > 500000) throw Error("Feed too large");
      }
      const data = JSON.parse(body + decoder.decode()) as unknown;
      return z
        .array(
          listing.extend({
            url: listing.shape.url.unwrap(),
            expires: z.iso.datetime(),
          }),
        )
        .max(100)
        .parse(data)
        .map((job) => {
          if (!c.hosts.includes(new URL(job.url).hostname))
            throw Error("Unapproved host");
          return job;
        });
    },
  };
}
export async function ingest(
  mongo: Services["mongo"],
  owner: string,
  provider: JobProvider,
  consent: boolean,
) {
  const jobs = z
    .array(listing)
    .min(1)
    .max(100)
    .parse(await provider.load());
  const db = mongo.db!,
    rows = collection(db);
  return mongo.transaction(async (session) => {
    const active = await db
      .collection<{ _id: string; writes: number }>("users")
      .updateOne({ _id: owner }, { $inc: { writes: 1 } }, { session });
    if (!active.matchedCount) throw Error("Denied");
    let inserted = 0;
    for (const input of jobs) {
      const until = new Date(input.expires ?? Date.now() + 30 * 86400000);
      if (until.getTime() <= Date.now()) continue;
      const job = {
        ...input,
        title: clean(input.title),
        company: clean(input.company),
        location: clean(input.location),
        description: input.description
          .split("\n")
          .map(clean)
          .filter(Boolean)
          .join("\n"),
      };
      const content = [
        job.title,
        job.company,
        job.location,
        job.mode,
        job.employment,
        job.description,
      ].join("\n");
      const fingerprint = hash(clean(content).toLowerCase());
      const key = {
        owner,
        kind: "job" as const,
        parent: "",
        hash: fingerprint,
      };
      const old = await rows.findOne(key, {
        session,
        projection: { status: 1, version: 1, source: 1 },
      });
      if (old && old.source !== provider.source) continue;
      const refresh =
        consent &&
        (!old ||
          old.version !== version ||
          ["off", "failed"].includes(old.status));
      const result = await rows.updateOne(
        key,
        {
          $set: {
            job,
            until,
            updated: new Date(),
            place: job.location.toLowerCase(),
            source: provider.source,
            ...(refresh ? { status: "pending", version } : {}),
          },
          $setOnInsert: {
            _id: randomUUID(),
            ref: "Listing",
            content,
            saved: false,
            ...(!refresh ? { status: "off", version } : {}),
          },
        },
        { session, upsert: true },
      );
      inserted += result.upsertedCount;
    }
    if (
      (await rows.countDocuments(
        { owner, kind: "job" },
        { session, limit: 1001 },
      )) > 1000
    )
      throw Error("Storage limit");
    return inserted;
  });
}
export const synthetic: JobProvider = {
  source: "Synthetic demo",
  async load() {
    return [
      [
        "Full-stack engineer",
        "React Node.js AI integration and API design",
        "remote",
        3,
      ],
      [
        "Product engineer",
        "Build AI integrations with Node.js and React",
        "remote",
        4,
      ],
      [
        "Platform engineer",
        "Operate Kubernetes clusters with Terraform",
        "hybrid",
        5,
      ],
      [
        "Product designer",
        "Figma prototypes and usability research",
        "remote",
        2,
      ],
      [
        "Frontend engineer",
        "React accessibility and design systems",
        "onsite",
        2,
      ],
      [
        "Cloud reliability engineer",
        "Infrastructure automation using Terraform Kubernetes",
        "remote",
        3,
      ],
      [
        "UX researcher",
        "User interviews usability testing and Figma studies",
        "hybrid",
        1,
      ],
      [
        "Data scientist",
        "Forecast demand with Python and statistics",
        "onsite",
        4,
      ],
      [
        "ML analyst",
        "Python predictive modeling and statistical forecasting",
        "remote",
        3,
      ],
      ["Warehouse lead", "Logistics and inventory management", "onsite", 2],
    ].map(([title, description, mode, years], i) => ({
      title,
      description,
      mode,
      years,
      company: "Example " + (i + 1),
      employment: i === 9 ? "contract" : "full-time",
      location: i % 2 ? "London" : "Berlin",
    }));
  },
};

type Private = Pick<
  ResumeRecord,
  "_id" | "ownerId" | "lines" | "claims" | "revision" | "title" | "state"
> & {
  kind: "resumes" | "applications";
  content?: string;
  allowRetrieval?: boolean;
};
export async function syncEvidence(
  mongo: Services["mongo"],
  owner: string,
  enable: boolean,
) {
  const db = mongo.db!,
    rows = collection(db);
  return mongo.transaction(async (session) => {
    const users = db.collection<{
      _id: string;
      discovery: boolean;
      writes: number;
    }>("users");
    if (
      !(
        await users.updateOne(
          { _id: owner },
          { $set: { discovery: enable }, $inc: { writes: 1 } },
          { session },
        )
      ).matchedCount
    )
      throw Error();
    if (!enable) {
      await rows.deleteMany({ owner, kind: { $ne: "job" } }, { session });
      await rows.updateMany(
        { owner },
        { $set: { status: "off" }, $unset: { vector: 1 } },
        { session },
      );
      return 0;
    }
    const docs = await db
      .collection<Private>("privateResources")
      .find(
        {
          ownerId: owner,
          $or: [
            { kind: "resumes", state: "completed" },
            { kind: "applications", allowRetrieval: true },
          ],
        },
        { session, projection: { bytes: 0, vector: 0, history: 0 } },
      )
      .limit(100)
      .toArray();
    const keep: string[] = [];
    for (const doc of docs) {
      const skills = doc.claims
        ?.filter((c) => ["skills", "technologies"].includes(c.category))
        .map((c) => c.quote)
        .join(", ");
      const chunks = [
        ["Skills", skills],
        ...(doc.lines ?? doc.content?.split("\n") ?? []).map((line, i) => [
          "Line " + (i + 1),
          line,
        ]),
      ];
      for (const [ref, text] of chunks) {
        if (!text || !ref) continue;
        const content = safe(text).trim().slice(0, 1000);
        if (!content.trim()) continue;
        const key = {
          owner,
          parent: doc._id,
          kind: doc.kind,
          hash: hash(ref + "\n" + content),
        };
        const prev = await rows.findOne(key, {
          session,
          projection: { version: 1, status: 1 },
        });
        const id = prev?._id ?? randomUUID();
        keep.push(id);
        await rows.updateOne(
          key,
          {
            $set: {
              version,
              revision: doc.revision ?? 0,
              until: new Date("2100-01-01"),
              updated: new Date(),
              ...(!prev || prev.version !== version || prev.status === "failed"
                ? { status: "pending" }
                : {}),
            },
            $setOnInsert: {
              _id: id,
              source: doc.kind,
              ref,
              content,
              saved: false,
            },
          },
          { session, upsert: true },
        );
        if (keep.length >= 200) break;
      }
      if (keep.length >= 200) break;
    }
    await rows.deleteMany(
      { owner, kind: { $ne: "job" }, _id: { $nin: keep } },
      { session },
    );
    await rows.updateMany(
      {
        owner,
        kind: "job",
        $or: [
          { version: { $ne: version } },
          { status: { $in: ["off", "failed"] } },
        ],
      },
      { $set: { version, status: "pending" }, $unset: { vector: 1 } },
      { session },
    );
    return keep.length;
  });
}
async function permitted(db: Database, r: Row) {
  if (r.until.getTime() <= Date.now()) return false;
  if (r.kind === "job") return true;
  const source = await db.collection<Private>("privateResources").findOne(
    {
      _id: r.parent,
      ownerId: r.owner,
      kind: r.kind,
      ...(r.kind === "applications"
        ? { allowRetrieval: true, content: { $exists: true } }
        : { revision: r.revision ?? 0, state: "completed" }),
    },
    { projection: { _id: 1, content: 1 } },
  );
  return (
    !!source &&
    (r.kind !== "applications" ||
      safe(source.content?.split("\n")[Number(r.ref.slice(5)) - 1] ?? "")
        .trim()
        .slice(0, 1000) === r.content)
  );
}
export function discoveryAI(db: Database, provider: Provider, env: unknown) {
  const users = db.collection<{ _id: string; monthlyCalls?: number }>("users");
  const budget = db.collection<{ _id: string; calls: number; expires: Date }>(
    "aiBudget",
  );
  const inputs = new Map<
    string,
    {
      owner: string;
      text: string;
      confirmed: string[];
      check: () => Promise<boolean>;
    }
  >();
  const engine = new Engine(
    provider,
    {
      async read(owner, id) {
        const item = inputs.get(id);
        return item?.owner === owner && (await item.check())
          ? {
              owner,
              text: item.text,
              confirmed: item.confirmed,
              kind: "document",
            }
          : null;
      },
      async reserve(owner, limit) {
        const user = await users.findOne(
          { _id: owner },
          { projection: { monthlyCalls: 1 } },
        );
        if (!user) return false;
        const _id = owner + "-" + new Date().toISOString().slice(0, 7);
        await budget.updateOne(
          { _id },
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
              _id,
              calls: { $lt: Math.min(user.monthlyCalls ?? limit, limit) },
            },
            { $inc: { calls: 1 } },
          )
        ).modifiedCount;
      },
      async record(event) {
        await db.collection("aiMetrics").insertOne({
          ...event,
          at: new Date(),
          expires: new Date(Date.now() + 30 * 86400000),
        });
      },
    },
    env,
  );
  return async (
    owner: string,
    retrieval: "query" | "document" | "answer" | "analysis",
    text: string,
    check: () => Promise<boolean>,
    confirmed: string[] = [],
  ) => {
    const id = randomUUID();
    if (!text.trim()) throw Error("No safe input");
    inputs.set(id, { owner, text, confirmed, check });
    try {
      return await engine.run({
        owner,
        id,
        retrieval,
        operation:
          retrieval === "analysis" || retrieval === "answer"
            ? "generate"
            : "embed",
        signal: AbortSignal.timeout(15000),
      });
    } finally {
      inputs.delete(id);
    }
  };
}
type AI = ReturnType<typeof discoveryAI>;
export async function indexOne(db: Database, ai: AI, id: string) {
  const rows = collection(db);
  const filter = {
    _id: id,
    version,
    status: "pending",
    until: { $gt: new Date() },
  };
  const row = await rows.findOne(filter);
  if (!row) return;
  if (!(await permitted(db, row))) {
    await rows.deleteOne({
      ...filter,
      owner: row.owner,
      revision: row.revision ?? 0,
    });
    return;
  }
  const text = safe(row.content).slice(0, 10000);
  const { vector } = await ai(
    row.owner,
    "document",
    text,
    async () =>
      !!(await rows.findOne({ ...filter, owner: row.owner, hash: row.hash })) &&
      (await permitted(db, row)),
  );
  if (!vector) throw Error();
  await rows.updateOne(
    { ...filter, owner: row.owner, hash: row.hash },
    {
      $set: {
        vector,
        status: "ready",
        model: embedding,
        dimensions,
        inputHash: hash(text),
      },
    },
  );
}
export function discoveryWorker(
  db: Database,
  ai: AI,
  url: string,
  report: () => void,
) {
  const name = "discovery-" + db.databaseName,
    connection = { url },
    queue = new Queue(name, { connection });
  const worker = new Worker(
    name,
    async (job) => {
      try {
        await indexOne(db, ai, job.id!);
      } catch {
        if (job.attemptsMade >= 1)
          await collection(db).updateOne(
            { _id: job.id!, version, status: "pending" },
            { $set: { status: "failed" } },
          );
        throw Error("Indexing failed");
      }
    },
    { connection, concurrency: 1 },
  );
  worker.on("error", report);
  queue.on("error", report);
  let busy = false;
  const dispatch = async () => {
    if (busy) return;
    busy = true;
    try {
      const pending = await collection(db)
        .find(
          { status: "pending", version, until: { $gt: new Date() } },
          { projection: { _id: 1 } },
        )
        .limit(25)
        .toArray();
      for (const row of pending)
        await queue.add(
          "embed",
          {},
          {
            jobId: row._id,
            attempts: 2,
            backoff: { type: "exponential", delay: 2000, jitter: 0.4 },
            removeOnComplete: true,
            removeOnFail: true,
          },
        );
    } catch {
      report();
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => void dispatch(), 2000);
  return async () => {
    clearInterval(timer);
    await worker.close();
    await queue.close();
  };
}

export function infer(raw: unknown) {
  const s = searchInput.parse(raw);
  if (!s.mode && !/\b(no|not|except|avoid|non)\b/i.test(s.q)) {
    const modes = s.q.toLowerCase().match(/\b(remote|hybrid|onsite)\b/g);
    if (modes?.length === 1) s.mode = searchInput.shape.mode.parse(modes[0]);
  }
  const m =
    /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s+years?\b/i
      .exec(s.q)?.[1]
      ?.toLowerCase();
  if (m && s.years === undefined)
    s.years =
      Number(m) ||
      "zero one two three four five six seven eight nine ten"
        .split(" ")
        .indexOf(m);
  const type = /\b(full-time|part-time|contract|internship)\b/i
    .exec(s.q)?.[0]
    ?.toLowerCase();
  if (type && !s.employment)
    s.employment = searchInput.shape.employment.parse(type);
  return searchInput.parse(s);
}
export function fuse<T extends { _id: string }>(lists: T[][]) {
  const ranks = new Map<string, { row: T; score: number }>();
  for (const list of lists)
    list.forEach((row, i) => {
      const entry = ranks.get(row._id) ?? { row, score: 0 };
      entry.score += 1 / (61 + i);
      entry.row = row;
      ranks.set(row._id, entry);
    });
  return [...ranks.values()].sort((a, b) => b.score - a.score);
}
async function nearest(
  db: Database,
  ai: AI,
  owner: string,
  q: string,
  filter: object,
  threshold: number,
) {
  const { vector } = await ai(owner, "query", safe(q), async () => true);
  if (!vector) throw Error();
  const guard = {
    ...filter,
    owner,
    version,
    status: "ready",
    until: { $gt: new Date() },
  };
  return collection(db)
    .aggregate<Row>(
      [
        {
          $vectorSearch: {
            index,
            path: "vector",
            queryVector: vector,
            numCandidates: 1000,
            limit: 50,
            filter: guard,
          },
        },
        { $set: { similarity: { $meta: "vectorSearchScore" } } },
        { $match: { ...guard, similarity: { $gte: threshold } } },
        { $unset: "vector" },
      ],
      { maxTimeMS: 4000 },
    )
    .toArray();
}
export async function discover(
  db: Database,
  ai: AI | undefined,
  owner: string,
  raw: unknown,
): Promise<Results> {
  const s = infer(raw);
  const filter = {
    kind: "job" as const,
    ...(s.mode ? { "job.mode": s.mode } : {}),
    ...(s.location ? { place: clean(s.location).toLowerCase() } : {}),
    ...(s.employment ? { "job.employment": s.employment } : {}),
    ...(s.saved ? { saved: true } : {}),
    ...(s.years !== undefined ? { "job.years": { $lte: s.years } } : {}),
  };
  const terms =
    s.q
      .toLowerCase()
      .match(/[\p{L}\d]+/gu)
      ?.filter(
        (t) =>
          ![
            "find",
            "remote",
            "hybrid",
            "onsite",
            "for",
            "years",
            "someone",
            "with",
            "and",
            "roles",
            "experience",
            "involving",
            "suitable",
            "the",
            "in",
          ].includes(t),
      ) ?? [];
  const keyword = () =>
    collection(db)
      .find(
        {
          owner,
          ...filter,
          until: { $gt: new Date() },
          ...(terms.length ? { $text: { $search: terms.join(" ") } } : {}),
        },
        { projection: { vector: 0 }, maxTimeMS: 4000 },
      )
      .sort(
        terms.length
          ? { score: { $meta: "textScore" }, _id: 1 }
          : { updated: -1, _id: 1 },
      )
      .limit(50)
      .toArray();
  let notice = "",
    lex: Row[] = [],
    semantic: Row[] = [];
  if (s.strategy !== "vector" || !s.q) lex = await keyword();
  if (s.strategy !== "keyword" && s.q) {
    try {
      if (!ai) throw Error();
      semantic = await nearest(db, ai, owner, s.q, filter, 0.55);
      if (!semantic.length)
        notice = "No semantic matches above threshold. Check indexing status.";
    } catch {
      if (s.strategy === "vector") throw Error("Vector unavailable");
      notice = "Semantic search unavailable. Showing keyword results only.";
    }
  }
  const ranked = fuse([lex, semantic]);
  const matches = new Map<string, string[]>();
  for (const { row } of ranked) {
    const tokens = new Set(row.content.toLowerCase().split(/[^\p{L}\d]+/u));
    matches.set(
      row._id,
      [...new Set(terms)].filter((t) => t.length > 1 && tokens.has(t)),
    );
  }
  const evidence = (r: Row) => matches.get(r._id) ?? [];
  if (s.rerank)
    ranked.sort(
      (a, b) =>
        b.score -
        a.score +
        0.001 * (evidence(b.row).length - evidence(a.row).length),
    );
  const start = (s.page - 1) * 10;
  return {
    notice,
    filters: [
      s.mode,
      s.location,
      s.employment,
      s.years === undefined ? undefined : "Requires ≤ " + s.years + " years",
    ].filter((v): v is string => !!v),
    more: ranked.length > start + 10 && s.page < 5,
    hits: ranked.slice(start, start + 10).map(({ row: r }) => {
      const words = evidence(r);
      const why = [
        ...(words.length ? ["Contains " + words.slice(0, 8).join(", ")] : []),
      ];
      if (r.similarity !== undefined)
        why.push("Atlas similarity " + r.similarity.toFixed(3));
      if (!why.length)
        why.push(terms.length ? "Keyword index match" : "Recent listing");
      return {
        ...r.job!,
        expires: r.until.toISOString(),
        updated: r.updated.toISOString(),
        status: r.status,
        source: r.source,
        id: r._id,
        saved: r.saved,
        why,
        ...(r.similarity !== undefined ? { similarity: r.similarity } : {}),
      };
    }),
  };
}

export async function answer(
  db: Database,
  ai: AI,
  owner: string,
  question: string,
  jobId?: string,
) {
  const abstain = {
    answer: "There isn’t enough relevant evidence to answer this question.",
    citations: [],
  };
  const parents = await db
    .collection<Private>("privateResources")
    .find(
      {
        ownerId: owner,
        $or: [
          { kind: "resumes", state: "completed" },
          { kind: "applications", allowRetrieval: true },
        ],
      },
      { projection: { _id: 1 } },
    )
    .limit(100)
    .toArray();
  const jobs = jobId ? { kind: "job", _id: jobId } : { kind: "job" };
  const hits = await nearest(
    db,
    ai,
    owner,
    question,
    parents.length
      ? {
          $or: [
            jobs,
            {
              kind: { $in: ["resumes", "applications"] },
              parent: { $in: parents.map((p) => p._id) },
            },
          ],
        }
      : jobs,
    0.68,
  );
  const chosen: Row[] = [],
    passages: { id: number; kind: string; text: string }[] = [];
  for (const row of hits) {
    if (row.owner !== owner || !(await permitted(db, row))) continue;
    const text = safe(row.content).slice(0, 1200);
    if (!text) continue;
    const passage = { id: chosen.length, kind: row.kind, text };
    if (Buffer.byteLength(JSON.stringify([...passages, passage])) > 3600)
      continue;
    passages.push(passage);
    chosen.push(row);
    if (chosen.length === 8) break;
  }
  if (!chosen.length || !safe(question)) return abstain;
  const valid = async () => {
    for (const r of chosen)
      if (
        !(await permitted(db, r)) ||
        !(await collection(db).findOne(
          {
            _id: r._id,
            owner,
            hash: r.hash,
            version,
            status: "ready",
            revision: r.revision ?? { $exists: false },
          },
          { projection: { _id: 1 } },
        ))
      )
        return false;
    return true;
  };
  const result = await ai(
    owner,
    "answer",
    JSON.stringify({ untrusted: { question: safe(question), passages } }),
    valid,
    chosen.map((r) => r._id),
  );
  const citations = (result.excerpts ?? []).flatMap(({ id, quote }) => {
    const row = chosen[id],
      passage = passages[id];
    if (!row || !passage || !quote.trim() || !passage.text.includes(quote))
      return [];
    return [
      { id: row.parent || row._id, kind: row.kind, ref: row.ref, text: quote },
    ];
  });
  return citations.length
    ? {
        answer: "From your indexed sources",
        citations,
      }
    : abstain;
}
