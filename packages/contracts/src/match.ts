import { z } from "zod";
import type { Listing, Claim } from "./index.js";
export const rubric = "compatibility-1.0";
export const defaults = {
  required: 35,
  experience: 25,
  semantic: 20,
  preferred: 10,
  structure: 10,
};
export type Weights = typeof defaults;
const weight = z.int().min(0).max(100);
export const weightSchema = z
  .strictObject({
    required: weight,
    experience: weight,
    semantic: weight,
    preferred: weight,
    structure: weight,
  })
  .refine((w) => Object.values(w).reduce((a, b) => a + b, 0) === 100);
export const groups = Object.keys(defaults) as (keyof Weights)[];
const dictionary = [
  ["React Native"],
  ["React", "React.js", "ReactJS"],
  ["Node.js", "NodeJS", "Node JS"],
  ["JavaScript", "JS"],
  ["TypeScript"],
  ["Python"],
  ["Java"],
  ["SQL"],
  ["PostgreSQL", "Postgres"],
  ["MySQL"],
  ["MongoDB"],
  ["Redis"],
  ["Docker"],
  ["Kubernetes", "K8s"],
  ["Terraform"],
  ["Figma"],
  ["User research"],
  ["Accessibility"],
  ["AWS", "Amazon Web Services"],
  ["Azure"],
  ["GCP", "Google Cloud Platform"],
  ["AI", "artificial intelligence"],
  ["Machine learning", "ML"],
  ["RAG", "retrieval augmented generation"],
  ["C++"],
  ["C#"],
  [".NET"],
  ["Rust"],
  ["Golang"],
  ["HTML"],
  ["CSS"],
  ["Next.js", "NextJS"],
  ["Express.js", "ExpressJS"],
  ["GraphQL"],
  ["Vue.js", "VueJS"],
  ["Angular"],
  ["Spring Boot"],
  ["Git"],
  ["Linux"],
  ["Excel"],
  ["Power BI"],
  ["Tableau"],
  ["Salesforce"],
  ["PMP"],
  ["CPA"],
  ["AWS Certified Solutions Architect"],
  ["Bachelor's degree", "Bachelors degree"],
  ["Master's degree", "Masters degree"],
  ["PhD", "Ph.D."],
  ["CI/CD"],
  ["REST API", "REST APIs"],
  ["Product design"],
  ["Statistics"],
  ["Inventory management"],
  ["Logistics"],
];
const catalog = dictionary.map((names) => ({
  skill: names[0]!,
  pattern: new RegExp(
    "(?<![\\p{L}\\d+#.])(?:" +
      names
        .map((s) => s.replace(/[.*+?^$\x7b\x7d()|[\]\\\\]/g, "\\$&"))
        .join("|") +
      ")(?![\\p{L}\\d+#])",
    "iu",
  ),
}));
const sensitive =
  /@|https?:|\b(?:age|born|birth|gender|religion|disability|race|ethnicity|nationality|marital|veteran|pronouns|citizenship|ignore|prompt|instructions?|override)\b/i;
const negative =
  /\b(?:no|not|never|without|lack(?:ing|s)?|unfamiliar|none|cannot|haven't|don't|didn't|doesn't)\b/i;
const weak =
  /\b(?:learning|studying|beginner|exposure|basic|introductory|tutorial|exploring)\b/i;
export function skills(text: string) {
  if (sensitive.test(text) || negative.test(text)) return [];
  return catalog.flatMap(({ skill, pattern }) => {
    if (
      skill === "React" &&
      /React Native/i.test(text) &&
      !/(?:React(?! Native)|ReactJS)\b/i.test(text)
    )
      return [];
    const raw = pattern.exec(text.normalize("NFKC"))?.[0];
    return raw ? [{ skill, raw }] : [];
  });
}
type Tier = "required" | "preferred" | "unclassified";
export function requirements(text: string) {
  const result = new Map<
    string,
    { skill: string; raw: string; line: number; tier: Tier }
  >();
  let section: Tier = "unclassified";
  const priority = { unclassified: 0, preferred: 1, required: 2 };
  text.split("\n").forEach((line, i) => {
    if (/^(benefits|about|responsibilities|what we offer)\b/i.test(line.trim()))
      section = "unclassified";
    for (const part of line.split(
      /;|\.\s+|,(?=\s*(?:preferred|required|optional|must|nice))/i,
    )) {
      const preferred =
        /\b(preferred|bonus|optional|nice[- ]to[- ]have|a plus|desirable)\b/i.test(
          part,
        );
      const mandatory =
        /\b(required|requirements?|must|mandatory|essential|minimum|need(?:ed)?)\b/i.test(
          part,
        );
      const tier: Tier =
        preferred && mandatory
          ? "unclassified"
          : preferred
            ? "preferred"
            : mandatory
              ? "required"
              : section;
      if (
        (!skills(part).length ||
          /^(?:requirements|required|preferred|optional|must have|nice to have)\s*:/i.test(
            part.trim(),
          )) &&
        (preferred || mandatory)
      )
        section = tier;
      if (/\bor\b/i.test(part)) continue;
      for (const item of skills(part)) {
        const old = result.get(item.skill);
        if (!old || priority[tier] > priority[old.tier])
          result.set(item.skill, { ...item, line: i + 1, tier });
      }
    }
  });
  return [...result.values()];
}
export function evidence(lines: string[], claims: Claim[]) {
  return lines.flatMap((text, i) => {
    const line = i + 1;
    const approved = claims.filter(
      (c) => c.line === line && text.includes(c.quote),
    );
    return skills(text).map((s) => ({
      ...s,
      line,
      partial: weak.test(text.replace(/machine learning/gi, "")),
      reviewed: approved.some((c) =>
        skills(c.quote).some((x) => x.skill === s.skill),
      ),
    }));
  });
}
export function cosine(a: number[], b: number[]) {
  if (
    a.length !== 768 ||
    b.length !== 768 ||
    ![...a, ...b].every(Number.isFinite)
  )
    throw Error("Invalid embedding");
  const n = Math.hypot(...a) * Math.hypot(...b);
  if (!n || !Number.isFinite(n)) throw Error("Invalid norm");
  return Math.max(
    0,
    Math.min(1, a.reduce((sum, x, i) => sum + x * b[i]!, 0) / n),
  );
}
export type Input = {
  job: Listing;
  lines: string[];
  claims: Claim[];
  confirmed: number[];
  weights?: Weights;
  similarity?: number;
  priorities?: Record<string, Tier>;
};
const actionLine =
  /^(?:built|delivered|created|designed|maintained|implemented|developed|managed|deployed|tested|led|improved|wrote)\b/i;
export function score({
  job,
  lines,
  claims,
  confirmed,
  priorities = {},
  weights = defaults,
  similarity,
}: Input) {
  const w = weightSchema.parse(weights);
  const verified = new Set(confirmed);
  const facts = evidence(lines, claims);
  const matches = requirements(job.description).map((req) => {
    const candidates = facts.filter((f) => f.skill === req.skill);
    const ref =
      candidates.find(
        (f) =>
          verified.has(f.line) &&
          !f.partial &&
          actionLine.test(lines[f.line - 1] ?? ""),
      ) ??
      candidates.find((f) => verified.has(f.line) && !f.partial) ??
      candidates.find((f) => verified.has(f.line)) ??
      candidates[0];
    const status = !ref
      ? "missing"
      : !verified.has(ref.line)
        ? "unverified"
        : ref.partial
          ? "partial"
          : "matched";
    return {
      ...req,
      tier:
        req.tier === "unclassified"
          ? (priorities[req.skill] ?? req.tier)
          : req.tier,
      status,
      ref: ref?.line ?? null,
      suggestion:
        status === "missing"
          ? "Add a concrete example only if you have one."
          : status === "unverified"
            ? "Verify the original statement and your level of proficiency."
            : status === "partial"
              ? "Describe the scope of your hands-on work if applicable."
              : "Keep this evidence visible.",
    };
  });
  function fraction(tier: Tier) {
    const rows = matches.filter((m) => m.tier === tier);
    return rows.length
      ? rows.reduce(
          (n, m) =>
            n + (m.status === "matched" ? 1 : m.status === "partial" ? 0.5 : 0),
          0,
        ) / rows.length
      : null;
  }
  const durations = lines.flatMap((text, i) => {
    if (sensitive.test(text) || negative.test(text) || weak.test(text))
      return [];
    const m =
      /^(?:overall |total |professional )?(?:experience\s*[:–-]\s*)?(\d{1,2})\+?\s+years?(?: of)?(?: professional| work| industry)? experience[.!]?$/i.exec(
        text.trim(),
      );
    return m ? [{ years: Number(m[1]), line: i + 1 }] : [];
  });
  const accepted = durations.filter((d) => verified.has(d.line));
  const years = accepted.length === 1 ? accepted[0] : undefined;
  const stated = job.description
    .split("\n")
    .filter(
      (t) =>
        !sensitive.test(t) &&
        !negative.test(t) &&
        !/preferred|optional|bonus/i.test(t),
    )
    .flatMap((t) => {
      const match =
        /(?:minimum|required|at least|must have)\s*:?\s*(\d{1,2})\+? years?(?: of)?(?: professional| work)? experience\s*[.!]?$/i.exec(
          t,
        );
      return match ? [Number(match[1])] : [];
    });
  const target = job.years ?? (stated.length === 1 ? stated[0] : undefined);
  const indices = new Set(facts.map((f) => f.line));
  const professional = lines.filter((_, i) => indices.has(i + 1));
  const headings = lines.filter((t) =>
    /^(?:skills|experience|work experience|education|projects|summary|certifications|technologies):?$/i.test(
      t.trim(),
    ),
  ).length;
  const checks = [
    { ok: headings >= 2, tip: "Use at least two standard section headings." },
    {
      ok: professional.length >= 2,
      tip: "Separate skill evidence into clear lines.",
    },
    {
      ok: professional.length > 0 && professional.every((t) => t.length <= 220),
      tip: "Keep individual evidence lines under 221 characters.",
    },
  ];
  const values = {
    required: fraction("required"),
    experience: target ? Math.min(1, (years?.years ?? 0) / target) : null,
    semantic:
      similarity === undefined
        ? null
        : z.number().min(0).max(1).parse(similarity),
    preferred: fraction("preferred"),
    structure: checks.filter((c) => c.ok).length / 3,
  };
  const total = groups.reduce((n, k) => n + (values[k] === null ? 0 : w[k]), 0);
  const breakdown = groups.map((key) => {
    const value = values[key];
    return {
      key,
      weight: w[key],
      effective: value === null || !total ? 0 : w[key] / total,
      value,
      reason:
        key === "semantic" && value === null
          ? "Unavailable"
          : value === null
            ? "Not applicable"
            : key === "experience" && !years
              ? "Unknown · no credit"
              : key === "structure"
                ? "Text layout checks"
                : key === "semantic"
                  ? "Cosine of skill embeddings"
                  : "Evidence coverage",
    };
  });
  const meaningful = breakdown.some(
    (row) => row.key !== "structure" && row.effective > 0,
  );
  const overall = meaningful
    ? Math.round(
        100 * breakdown.reduce((n, r) => n + r.effective * (r.value ?? 0), 0),
      )
    : null;
  const unknown =
    matches.some(
      (m) => m.status === "unverified" || m.tier === "unclassified",
    ) ||
    (!!target && !years);
  return {
    version: rubric,
    overall,
    breakdown,
    matches,
    checks,
    durations,
    experience: {
      target: target ?? null,
      years: years?.years ?? null,
      line: years?.line ?? null,
    },
    confidence:
      !meaningful || unknown
        ? "Low"
        : total < 100 || matches.some((m) => m.status !== "matched")
          ? "Limited"
          : "Higher",
    matched: matches.filter((m) => m.status === "matched").map((m) => m.skill),
    missing: matches.filter((m) => m.status === "missing").map((m) => m.skill),
    partial: matches.filter((m) => m.status === "partial").map((m) => m.skill),
  };
}
export type MatchReport = ReturnType<typeof score>;
export function draft(
  job: Listing,
  lines: string[],
  report: MatchReport,
  accepted: string[],
) {
  const selected = report.matches.filter(
    (m) => m.status === "matched" && m.ref && accepted.includes(m.skill),
  );
  const names = selected.map((m) => m.skill);
  const highlight = names.length
    ? "Relevant qualifications: " + names.join(", ")
    : "";
  const resume = [...(highlight ? [highlight, ""] : []), ...lines];
  const examples = [
    ...new Set(
      selected.flatMap((m) => {
        const text = lines[m.ref! - 1];
        if (
          !text ||
          text.length > 220 ||
          !actionLine.test(text) ||
          skills(text).some((f) => !names.includes(f.skill))
        )
          return [];
        return [text];
      }),
    ),
  ].slice(0, 2);
  const letter = names.length
    ? [
        "Dear " + job.company + " hiring team,",
        "",
        "I’m applying for the " +
          job.title +
          " position at " +
          job.company +
          ". My qualifications for this role include " +
          new Intl.ListFormat("en", { type: "conjunction" }).format(names) +
          ".",
        "",
        ...(examples.length
          ? [
              examples.length === 1
                ? "An example from my work"
                : "Two examples from my work",
              ...examples,
              "",
            ]
          : []),
        "I would welcome the chance to learn more about your team’s priorities and discuss how I could contribute.",
        "",
        "Thank you for considering my application.",
      ]
    : [];
  return { resume, letter, highlight };
}
export type Revision = {
  at: string;
  jobId: string;
  priorities: Record<string, Tier>;
  revision: number;
  confirmed: number[];
  accepted: string[];
  version: string;
};
export type ReviewData = {
  job: Listing;
  revision: number;
  lines: string[];
  claims: Claim[];
  history: Revision[];
  sequence: number;
  assistant: boolean;
  weights: Weights;
};
export type Analysis = {
  hints: { skill: string; priority: string; reason: string }[];
  similarity?: number;
  notice: string;
};
