import {
  defaults,
  cosine,
  evidence,
  requirements,
  score,
  weightSchema,
  rubric,
  type Listing,
  type ResumeRecord,
  type Revision,
  type Analysis,
} from "@jobpilot/contracts";
import type { discoveryAI } from "@jobpilot/ai";
import type { services } from "@jobpilot/config";
import { z } from "zod";
import type { Router, Response } from "express";
import { AppError } from "./app.js";

type AI = ReturnType<typeof discoveryAI>;
type Db = NonNullable<ReturnType<typeof services>["mongo"]["db"]>;
const selection = z.strictObject({
  revision: z.int().nonnegative(),
  confirmed: z.array(z.int().positive().max(500)).max(500),
});
const priorities = z
  .record(z.string().max(80), z.enum(["required", "preferred", "unclassified"]))
  .default({});
const commit = selection.extend({
  priorities,
  accepted: z.array(z.string().min(1).max(80)).max(80),
  sequence: z.int().nonnegative(),
  confirm: z.literal(true),
});
export function matching(
  router: Router,
  db: Db,
  ai: AI | undefined,
  env: NodeJS.ProcessEnv,
  actor: (r: Response) => string,
  ok: (r: Response, value: unknown) => void,
  limit: (key: string, n: number) => Promise<void>,
) {
  const weights = weightSchema.parse(
    env.MATCH_WEIGHTS ? JSON.parse(env.MATCH_WEIGHTS) : defaults,
  );
  const resumes = db.collection<
    ResumeRecord & { tailoring?: Revision[]; sequence?: number }
  >("privateResources");
  const listings = db.collection<{
    _id: string;
    owner: string;
    kind: string;
    job: Listing;
    until: Date;
    hash: string;
  }>("discovery");
  router.post("/match/:job/:resume/:action", async (req, res) => {
    const owner = actor(res);
    const action = z
      .enum(["open", "assist", "save", "score"])
      .parse(req.params.action);
    const id = z.uuid().parse(req.params.job);
    const key = {
      _id: z.uuid().parse(req.params.resume),
      kind: "resumes" as const,
      ownerId: owner,
    };
    const listing = () => ({
      _id: id,
      owner,
      kind: "job",
      until: { $gt: new Date() },
    });
    const [job, row] = await Promise.all([
      listings.findOne(listing(), { projection: { job: 1, hash: 1 } }),
      resumes.findOne(key, {
        projection: {
          lines: 1,
          claims: 1,
          revision: 1,
          tailoring: 1,
          sequence: 1,
          state: 1,
        },
      }),
    ]);
    if (!job || !row) throw new AppError("NOT_FOUND");
    if (!row.lines?.length || !["completed", "failed"].includes(row.state))
      throw new AppError("BAD_REQUEST");
    const { lines, revision } = row,
      claims = row.claims ?? [];
    const history = (row.tailoring ?? []).filter(
      (v) => v.jobId === id && v.revision === revision && v.version === rubric,
    );
    const sequence = row.sequence ?? 0;
    if (action === "open") {
      z.strictObject({}).parse(req.body);
      return ok(res, {
        job: job.job,
        revision,
        lines,
        claims,
        weights,
        history,
        sequence,
        assistant: !!ai,
      });
    }
    const input =
      action === "save"
        ? commit.parse(req.body)
        : action === "score"
          ? selection.extend({ priorities }).parse(req.body)
          : selection.extend({ consent: z.literal(true) }).parse(req.body);
    if (
      input.revision !== revision ||
      input.confirmed.some((n) => n > lines.length)
    )
      throw new AppError("BAD_REQUEST");
    const confirmed = [...new Set(input.confirmed)];
    const choices = "priorities" in input ? input.priorities : {};
    const roles = requirements(job.job.description);
    if (
      Object.keys(choices).some(
        (k) => !roles.some((r) => r.skill === k && r.tier === "unclassified"),
      )
    )
      throw new AppError("BAD_REQUEST");
    const report = score({
      job: job.job,
      lines,
      claims,
      confirmed,
      weights,
      priorities: choices,
    });
    if (action === "score") return ok(res, report);
    if (action === "save") {
      const saved = commit.parse(input);
      if (
        saved.sequence !== sequence ||
        saved.accepted.some((s) => !report.matched.includes(s)) ||
        new Set(saved.accepted).size !== saved.accepted.length
      )
        throw new AppError("BAD_REQUEST");
      const edit = {
        jobId: id,
        priorities: choices,
        revision,
        version: rubric,
        confirmed,
        accepted: saved.accepted,
        at: new Date().toISOString(),
      };
      const result = await resumes.updateOne(
        { ...key, revision, sequence: sequence || { $exists: false } },
        {
          $inc: { sequence: 1 },
          $push: { tailoring: { $each: [edit], $slice: -50 } },
        },
      );
      if (!result.modifiedCount) throw new AppError("BAD_REQUEST");
      return ok(res, { edit, sequence: sequence + 1 });
    }
    if (!ai) throw new AppError("UNAVAILABLE");
    await limit("match:" + owner, 20);
    const current = async () =>
      !res.headersSent &&
      !!(await resumes.findOne(
        { ...key, revision },
        { projection: { _id: 1 } },
      )) &&
      !!(await listings.findOne(
        { ...listing(), hash: job.hash },
        { projection: { _id: 1 } },
      ));
    const facts = evidence(lines, claims).filter((f) =>
      confirmed.includes(f.line),
    );

    const result: Analysis = { hints: [], notice: "" };
    if (!roles.length)
      return ok(res, { ...result, notice: "No supported requirements found." });
    const brief = (values: string[]) => [...new Set(values)].sort().join(", ");
    const candidate = brief(
      facts.filter((f) => !f.partial).map((f) => f.skill),
    );
    const notices: string[] = [];
    if (candidate) {
      try {
        const [a, b] = await Promise.all([
          ai(owner, "document", candidate, current),
          ai(owner, "query", brief(roles.map((r) => r.skill)), current),
        ]);
        if (a.vector && b.vector)
          result.similarity = cosine(a.vector, b.vector);
      } catch {
        notices.push("Semantic comparison unavailable.");
      }
    } else notices.push("Confirm skill evidence for a semantic comparison.");
    if (env.AI_GENERATION_MODEL && (await current())) {
      try {
        const descriptionLines = job.job.description.split("\n");
        const jobTokens = roles.map((r) => ({
          raw: r.raw,
          line: r.line,
          cues:
            descriptionLines[r.line - 1]?.match(
              /\b(?:must|required|preferred|optional|essential|bonus|minimum|plus|desirable)\b/gi,
            ) ?? [],
        }));
        const response = await ai(
          owner,
          "analysis",
          JSON.stringify({
            untrusted: {
              jobTokens,
              canonicalSkills: roles.map((r) => r.skill).sort(),
              facts: facts
                .slice(0, 100)
                .map(({ raw, line, partial }) => ({ raw, line, partial })),
            },
          }),
          current,
        );
        for (const item of response.analysis?.items ?? []) {
          const m = report.matches.find(
            (m) => m.skill === item.skill && m.line === item.line,
          );
          if (
            !m ||
            result.hints.some((h) => h.skill === item.skill) ||
            (m.tier !== "unclassified" && m.tier !== item.priority)
          )
            continue;
          const supported = m.status === "matched" || m.status === "partial";
          if (
            item.evidence !== (supported ? m.ref : 0) ||
            item.reason !==
              (m.status === "matched"
                ? "supported"
                : m.status === "partial"
                  ? "limited"
                  : "absent")
          )
            continue;
          result.hints.push({
            skill: m.skill,
            priority: item.priority,
            reason: item.reason,
          });
        }
      } catch {
        notices.push("AI review unavailable.");
      }
    } else notices.push("Generation disabled.");
    if (!(await current())) throw new AppError("NOT_FOUND");
    result.notice = notices.join(" ");
    ok(res, result);
  });
}
