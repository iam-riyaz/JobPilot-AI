import { z } from "zod";
const cursor = z.string().regex(/^[A-Za-z0-9_-]{1,512}$/);
export const pagination = z.strictObject({
  limit: z
    .string()
    .regex(/^[1-9]\d?$|^100$/)
    .transform(Number)
    .default(20),
  cursor: cursor.optional(),
});
export type Pagination = z.output<typeof pagination>;
const meta = z.strictObject({ requestId: z.uuid() });
export const success = <T extends z.ZodType>(data: T) =>
  z.strictObject({ data, meta });
export const page = <T extends z.ZodType>(item: T) =>
  success(z.array(item)).extend({
    meta: meta.extend({ nextCursor: cursor.optional() }),
  });
export const failure = z.strictObject({
  error: z.strictObject({ code: z.string(), message: z.string() }),
  meta,
});
export const live = success(z.strictObject({ status: z.literal("alive") }));
export const ready = success(z.strictObject({ status: z.literal("ready") }));
export type Failure = z.infer<typeof failure>;
export function schema(value: z.ZodType) {
  return z.toJSONSchema(value, { target: "draft-2020-12" });
}

export const categories = [
  "summary",
  "skills",
  "employment",
  "education",
  "projects",
  "certifications",
  "experience duration",
  "technologies",
  "achievements",
] as const;
export const claim = z.strictObject({
  category: z.enum(categories),
  line: z.int().min(1).max(500),
  quote: z.string().min(1).max(800),
});
export const profile = z.strictObject({ claims: z.array(claim).max(100) });
export type Claim = z.infer<typeof claim>;
export const review = z.strictObject({
  revision: z.int().nonnegative(),
  claims: z.array(claim).max(100),
});
export const states = [
  "pending",
  "processing",
  "completed",
  "failed",
  "cancelled",
] as const;
export type ResumeRecord = {
  _id: string;
  ownerId: string;
  kind: "resumes";
  title: string;
  family: string;
  created: Date;
  ext: string;
  bytes?: Uint8Array;
  external?: boolean;
  hash: string;
  consent: boolean;
  state: (typeof states)[number];
  run: string;
  lease?: Date;
  lines?: string[];
  claims?: Claim[];
  vector?: number[];
  error?: string;
  revision: number;
  history: { at: Date; claims: Claim[] }[];
  stage?: string;
  attempts: number;
  requestId: string;
};
export function grounded(claims: Claim[], lines: string[]) {
  return claims.every(
    (c) => c.quote.trim() && lines[c.line - 1]?.includes(c.quote),
  );
}

export const workModes = ["remote", "hybrid", "onsite"] as const;
export const employment = [
  "full-time",
  "part-time",
  "contract",
  "internship",
] as const;
const label = z.string().normalize("NFKC").trim().min(1).max(120);
export const listing = z.strictObject({
  title: label,
  company: label,
  location: label,
  mode: z.enum(workModes),
  employment: z.enum(employment),
  years: z.int().min(0).max(60).optional(),
  description: z.string().normalize("NFKC").trim().min(15).max(10000),
  url: z
    .url({ protocol: /^https$/ })
    .max(1500)
    .refine((s) => {
      const u = new URL(s);
      return (
        !u.username &&
        !u.password &&
        s.startsWith("https://") &&
        !/[\\\s]/.test(s)
      );
    })
    .optional(),
  expires: z.iso.datetime().optional(),
});
export const searchInput = z.strictObject({
  q: z.string().trim().max(400).default(""),
  strategy: z.enum(["keyword", "vector", "hybrid"]).default("keyword"),
  mode: z.enum(workModes).optional(),
  employment: z.enum(employment).optional(),
  years: z.int().min(0).max(60).optional(),
  location: label.optional(),
  saved: z.boolean().default(false),
  page: z.int().min(1).max(5).default(1),
  rerank: z.boolean().default(false),
});
export type Listing = z.infer<typeof listing>;
export type Hit = Listing & {
  id: string;
  source: string;
  updated: string;
  saved: boolean;
  why: string[];
  similarity?: number;
  status: string;
};
export type Results = {
  hits: Hit[];
  more: boolean;
  notice: string;
  filters: string[];
};
export * from "./match.js";
export * from "./tracker.js";
