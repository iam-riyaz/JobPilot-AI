import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  score,
  draft,
  evidence,
  type ResumeRecord,
  type Analysis,
  type ReviewData,
  type Revision,
} from "@jobpilot/contracts";
import { call } from "../public/Access";
import "./report.css";

export default function Report() {
  const { job } = useParams();
  const [session] = useState(() => crypto.randomUUID());
  const [id, choose] = useState("");
  const resumes = useQuery({
    queryKey: [session, "list"],
    queryFn: () => call<ResumeRecord[]>("/resumes"),
    gcTime: 0,
    retry: false,
  });
  const path = "/match/" + job + "/" + id + "/";
  const query = useQuery({
    queryKey: [session, path],
    queryFn: () => call<ReviewData>(path + "open", {}),
    enabled: !!id,
    gcTime: 0,
    retry: false,
    staleTime: Infinity,
  });
  return (
    <div className="wrap analysis">
      <div className="between">
        <Link to="/jobs">← Discover jobs</Link>
        <Link to={"/tracker?job=" + job}>Track application →</Link>
      </div>
      <div className="between flex-wrap gap-4 my-5">
        <h1>Compatibility report</h1>
        <label>
          Resume version{" "}
          <select value={id} onChange={(e) => choose(e.target.value)}>
            <option value="">Choose a resume</option>
            {resumes.data
              ?.filter((r) => ["completed", "failed"].includes(r.state))
              .map((r, i) => (
                <option key={r._id} value={r._id}>
                  {r.title} · {new Date(r.created).toLocaleDateString()} · #
                  {i + 1}
                </option>
              ))}
          </select>
        </label>
      </div>
      {resumes.isError || query.isError ? (
        <p role="alert">
          Unable to open these records. Check your session, job expiry and
          resume text. <Link to="/login">Sign in</Link>
        </p>
      ) : query.isFetching || resumes.isPending ? (
        <p role="status">Reading your records…</p>
      ) : query.data ? (
        <Editor key={path} data={query.data} path={path} />
      ) : (
        <section className="panel">
          <h2>Select a processed resume to compare</h2>
          <p>You can also use readable text from a manual review.</p>
          <Link to="/resumes">Manage resumes</Link>
        </section>
      )}
    </div>
  );
}
const labels = {
  required: "Required skills",
  preferred: "Preferred qualifications",
  experience: "Experience alignment",
  semantic: "Semantic relevance",
  structure: "Structure & readability",
};
function Editor({ data, path }: { data: ReviewData; path: string }) {
  const { job, lines, claims, revision, weights } = data;
  const [history, update] = useState(data.history);
  const [seq, advance] = useState(data.sequence);
  const last = history.at(-1);
  const [confirmed, verify] = useState<number[]>(last?.confirmed ?? []);
  const [accepted, approve] = useState<string[]>(last?.accepted ?? []);
  const [error, fail] = useState("");
  const [priorities, setPriorities] = useState<
    Record<string, "required" | "preferred" | "unclassified">
  >(last?.priorities ?? {});
  const assist = useMutation({
    mutationFn: () =>
      call<Analysis>(path + "assist", { revision, confirmed, consent: true }),
    gcTime: 0,
  });
  const analysis = assist.data;
  const report = useMemo(
    () =>
      score({
        job,
        lines,
        claims,
        confirmed,
        weights,
        priorities,
        ...(analysis?.similarity !== undefined
          ? { similarity: analysis.similarity }
          : {}),
      }),
    [job, lines, claims, confirmed, weights, analysis, priorities],
  );
  const facts = useMemo(() => evidence(lines, claims), [lines, claims]);
  const sources = [
    ...new Set([
      ...facts.map((f) => f.line),
      ...report.durations.map((d) => d.line),
    ]),
  ].sort((a, b) => a - b);
  const preview = draft(job, lines, report, accepted);
  const save = useMutation({
    mutationFn: () =>
      call<{ edit: Revision; sequence: number }>(path + "save", {
        revision,
        sequence: seq,
        confirmed,
        accepted,
        priorities,
        confirm: true,
      }),
    gcTime: 0,
    onSuccess: (r) => {
      advance(r.sequence);
      update([...history, r.edit].slice(-50));
    },
  });
  const dirty =
    !last ||
    JSON.stringify([confirmed, accepted, priorities]) !==
      JSON.stringify([last.confirmed, last.accepted, last.priorities]);
  function restore(v?: Revision) {
    setPriorities(v?.priorities ?? {});
    verify(v?.confirmed ?? []);
    approve(v?.accepted ?? []);
    assist.reset();
    fail("");
  }
  const locked = save.isPending || assist.isPending;
  async function exportFile(
    content: string[],
    name: string,
    format: "pdf" | "docx",
  ) {
    try {
      fail("");
      await (await import("./export")).download(content, name, format);
    } catch {
      fail("Export failed. For characters outside the PDF font, choose DOCX.");
    }
  }
  return (
    <>
      <p>
        {job.company} · {job.title}
      </p>
      <p className="my-3">
        Heuristic compatibility estimate only. Employers use their own ATS rules
        and hiring criteria.
      </p>
      <section className="panel overview">
        <div>
          <h2>Overall estimate</h2>
          <strong className="estimate">
            {report.overall ?? "—"}
            <small> / 100</small>
          </strong>
          <p>{report.confidence} evidence confidence</p>
          <small>{report.version}</small>
          <p>
            {report.matched.length} matched · {report.partial.length} partial ·{" "}
            {report.missing.length} missing
          </p>
          {report.overall === null && (
            <p>No weighted job criteria yet. Review the priorities below.</p>
          )}
        </div>
        <div>
          {report.breakdown.map((b) => (
            <div className="category" key={b.key}>
              <div className="between">
                <strong>{labels[b.key]}</strong>
                <span>
                  {b.value === null ? "—" : Math.round(100 * b.value) + "%"}
                </span>
              </div>
              <div className="rail">
                <div style={{ width: 100 * (b.value ?? 0) + "%" }} />
              </div>
              <small>
                {b.reason} · {b.weight}% configured ·{" "}
                {(b.effective * 100).toFixed(1)}% effective
              </small>
            </div>
          ))}
        </div>
      </section>
      <details className="panel">
        <summary>How the estimate works</summary>
        <p>
          Each confirmed skill earns one point. Limited evidence earns half.
          Missing or unverified evidence earns zero. Unclassified skills need
          your priority choice. Remaining weights are scaled to 100% when a
          category is unavailable. Confidence reflects gaps in the available
          evidence.
        </p>
        <p>
          Only recognized terminology and explicit overall years are assessed.
          This cannot judge proficiency, complex alternatives, actual page
          layout or job-specific tenure. Missing means no recognized evidence.
          Review the full description.
        </p>
        <p className="whitespace-pre-wrap">{job.description}</p>
      </details>
      <section className="panel">
        <h2>Verify your evidence</h2>
        <p>
          Check a line only if every listed qualification is yours and accurate.
          Resume review alone does not confirm proficiency. Changing evidence
          clears draft selections.
        </p>
        {!sources.length && (
          <p>
            No eligible evidence. <Link to="/resumes">Review your resume</Link>
          </p>
        )}
        {sources.map((n) => (
          <label className="source-row" key={n}>
            <input
              type="checkbox"
              disabled={locked}
              checked={confirmed.includes(n)}
              onChange={(e) => {
                verify(
                  e.target.checked
                    ? [...confirmed, n]
                    : confirmed.filter((i) => i !== n),
                );
                approve([]);
                assist.reset();
              }}
            />
            <span>
              <strong>
                Line {n} ·{" "}
                {facts
                  .filter((f) => f.line === n)
                  .map((f) => f.skill)
                  .join(", ") || "Experience"}
              </strong>
              <br />
              {lines[n - 1]}
            </span>
          </label>
        ))}
        {data.assistant ? (
          <button
            className="btn"
            disabled={locked}
            onClick={() => {
              if (
                confirm(
                  "Send recognized job terms and confirmed skill labels to Gemini? This uses AI quota.",
                )
              )
                assist.mutate();
            }}
          >
            {assist.isPending ? "Reviewing…" : "Review with Gemini"}
          </button>
        ) : (
          <small>Gemini is disabled. Semantic relevance is excluded.</small>
        )}
        {assist.isError && (
          <p role="alert">
            AI review unavailable. The evidence review still works.
          </p>
        )}
        <p role="status">{analysis?.notice}</p>
      </section>
      <section className="panel">
        <h2>Requirement evidence</h2>
        {!report.matches.length && (
          <p>
            No recognized requirements. Check the description and review
            manually.
          </p>
        )}
        {report.matches.map((m) => {
          const hint = analysis?.hints.find((h) => h.skill === m.skill);
          return (
            <div key={m.skill} className="requirement">
              <div>
                <strong>{m.skill}</strong>
                <p>
                  Job line {m.line} · {m.raw}
                </p>
                {m.skill in priorities || m.tier === "unclassified" ? (
                  <select
                    aria-label={m.skill + " priority"}
                    value={m.tier}
                    onChange={(e) =>
                      setPriorities({
                        ...priorities,
                        [m.skill]: e.target.value as typeof m.tier,
                      })
                    }
                  >
                    <option value="unclassified">Set priority</option>
                    <option value="required">Required</option>
                    <option value="preferred">Preferred</option>
                  </select>
                ) : (
                  <small>{m.tier}</small>
                )}
              </div>
              <div>
                <strong className={m.status === "matched" ? "positive" : ""}>
                  {m.status}
                </strong>
                {m.ref && (
                  <p>
                    Resume line {m.ref} · {lines[m.ref - 1]}
                  </p>
                )}
                <p>{m.suggestion}</p>
                {hint && (
                  <p>
                    Gemini review · {hint.priority} ·{" "}
                    {hint.reason === "supported"
                      ? "The normalized term appears in confirmed evidence."
                      : hint.reason === "limited"
                        ? "The source indicates introductory exposure."
                        : "No confirmed evidence found."}
                  </p>
                )}
              </div>
            </div>
          );
        })}
        <h2 className="mt-5">Experience and readability</h2>
        <p>
          Minimum years · {report.experience.target ?? "Unspecified"} &nbsp;
          Confirmed overall years · {report.experience.years ?? "Unknown"}{" "}
          {report.experience.line && " · Line " + report.experience.line}
        </p>
        {!!report.experience.target && report.experience.years === null && (
          <p>
            Confirm one explicit overall duration, such as “4 years of
            experience”, only if accurate.
          </p>
        )}
        {report.checks
          .filter((c) => !c.ok)
          .map((c) => (
            <p key={c.tip}>{c.tip}</p>
          ))}
      </section>
      <section className="panel">
        <h2>Tailor this application</h2>
        <p>
          Add a focused qualifications line using verified matches. The original
          wording stays intact.
        </p>
        {!report.matched.length && (
          <p>Verify at least one fully supported match to start.</p>
        )}
        {report.matches
          .filter((m) => m.status === "matched")
          .map((m) => (
            <label key={m.skill} className="source-row">
              <input
                type="checkbox"
                disabled={locked}
                checked={accepted.includes(m.skill)}
                onChange={(e) =>
                  approve(
                    e.target.checked
                      ? [...accepted, m.skill]
                      : accepted.filter((a) => a !== m.skill),
                  )
                }
              />
              Highlight {m.skill} · line {m.ref}
            </label>
          ))}
        <div className="comparison">
          {[lines, preview.resume].map((rows, i) => (
            <div key={i}>
              <strong>{i ? "After" : "Before"}</strong>
              <pre>{rows.join("\n")}</pre>
            </div>
          ))}
        </div>
        {preview.letter.length > 0 && (
          <>
            <h2>Cover letter</h2>
            <pre>{preview.letter.join("\n")}</pre>
          </>
        )}
        <div className="flex gap-3 flex-wrap">
          <button
            className="btn primary"
            disabled={locked || !dirty || (!accepted.length && !last)}
            onClick={() => {
              if (
                confirm(
                  "Confirm these qualifications and save this resume and letter version?",
                )
              )
                save.mutate();
            }}
          >
            Confirm and save
          </button>
          <button
            className="btn"
            disabled={locked || (!dirty && history.length < 1)}
            onClick={() => restore(dirty ? last : history.at(-2))}
          >
            Undo
          </button>
        </div>
        {save.isError && (
          <p role="alert">Could not save. Reload to check for newer changes.</p>
        )}
        <p role="status">
          {dirty
            ? "Review and save before exporting."
            : "Saved version · " + new Date(last!.at).toLocaleString()}
        </p>
        {!dirty &&
          accepted.length > 0 &&
          ["Resume", "Letter"].map((name) => (
            <div className="flex gap-3 flex-wrap my-3" key={name}>
              {(["pdf", "docx"] as const).map((format) => (
                <button
                  className="btn"
                  key={format}
                  onClick={() =>
                    void exportFile(
                      name === "Resume" ? preview.resume : preview.letter,
                      name,
                      format,
                    )
                  }
                >
                  {name} · {format.toUpperCase()}
                </button>
              ))}
            </div>
          ))}
        {error && <p role="alert">{error}</p>}
        <details>
          <summary>Version history ({history.length})</summary>
          {history.map((v, i) => (
            <button
              disabled={locked}
              key={i}
              className="btn my-2"
              onClick={() => restore(v)}
            >
              Restore {new Date(v.at).toLocaleString()} ·{" "}
              {v.accepted.join(", ") || "Original"}
            </button>
          ))}
        </details>
      </section>
    </>
  );
}
