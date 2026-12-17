import { z } from "zod";
export const stages = [
  "Saved",
  "Preparing",
  "Applied",
  "Screening",
  "Interview",
  "Offer",
  "Rejected",
  "Withdrawn",
] as const;
export type Stage = (typeof stages)[number];
const date = z.union([z.iso.date(), z.literal("")]);
const label = z.string().trim().min(1).max(120);
const ref = z.union([z.uuid(), z.literal("")]);
export const application = z.strictObject({
  company: label,
  role: label,
  stage: z.enum(stages),
  url: z.union([
    z.literal(""),
    z
      .url({ protocol: /^https$/ })
      .max(1500)
      .refine(
        (s) =>
          s.startsWith("https://") &&
          !new URL(s).username &&
          !new URL(s).password &&
          !/[\\\s]/.test(s),
      ),
  ]),
  content: z.string().max(4000),
  applied: date,
  interview: date,
  followUp: date,
  jobId: ref,
  resumeId: ref,
  letter: z.union([z.iso.datetime(), z.literal("")]),
  allowRetrieval: z.boolean(),
});
export type Fields = z.infer<typeof application>;
export type Entry = Fields & {
  _id: string;
  revision: number;
  created: string;
  updated: string;
  history: { stage: Stage; at: string }[];
  resumeTitle: string;
  compatibility: number | null;
  missing: string[];
};
export type Options = {
  resumes: {
    id: string;
    title: string;
    letters: { at: string; jobId: string }[];
  }[];
  job?: { id: string; role: string; company: string; url: string };
};
export type Preferences = {
  displayName: string;
  monthlyCalls: number;
  hideNotes: boolean;
  reminders: boolean;
};
export type AccountSettings = Preferences & {
  maximum: number;
  used: number;
  email: string;
  admin: boolean;
};
export type Stats = {
  total: number;
  submitted: number;
  interviewed: number;
  conversion: number | null;
  average: number | null;
  scored: number;
  byStage: { _id: Stage; count: number }[];
  trends: { _id: string; count: number }[];
  skills: { _id: string; count: number }[];
  used: number;
  cap: number;
};
export type Operations = {
  mongo: boolean;
  redis: boolean;
  listings: number;
  latest: string | null;
  queues: { _id: string; count: number }[];
  http: { requests: number; errors: number; aborted: number };
  depths:
    | {
        name: string;
        waiting: number;
        active: number;
        delayed: number;
        failed: number;
      }[]
    | null;
  usage: {
    meanMs: number | null;
    estimatedUsd: number;
    priced: number;
    failureRate: number | null;
    attempts: number;
    failures: number;
    tokens: number;
    metered: number;
  };
};
export function csv(entries: Entry[]) {
  const keys = [
    "company",
    "role",
    "stage",
    "url",
    "applied",
    "interview",
    "followUp",
    "resumeId",
    "resumeTitle",
    "letter",
    "compatibility",
    "content",
  ] as const;
  const cell = (v: unknown) => {
    const s = String(v ?? "");
    return (
      '"' +
      (/^[\s\p{Cc}\p{Cf}]*[=+@-]|^[\t\r\n]/u.test(s) ? "'" : "") +
      s.replaceAll('"', '""') +
      '"'
    );
  };
  return [
    keys.join(","),
    ...entries.map((row) => keys.map((k) => cell(row[k])).join(",")),
  ].join("\r\n");
}
