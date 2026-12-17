import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { employment, workModes, type Results } from "@jobpilot/contracts";
import { Bookmark, Search } from "lucide-react";
import { call } from "../public/Access";
import "./jobs.css";
function values(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget).entries());
  return Object.fromEntries(
    Object.entries(data)
      .filter(([, v]) => v !== "")
      .map(([k, v]) => [k, k === "years" ? Number(v) : v]),
  );
}
function Filters({ required = false }) {
  return (
    <div className="job-fields">
      <label>
        Location
        <input
          name="location"
          placeholder="City or region"
          required={required}
          maxLength={120}
        />
      </label>
      <label>
        Work setting
        <select name="mode" required={required}>
          <option value="">{required ? "Choose" : "Any"}</option>
          {workModes.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <label>
        Employment
        <select name="employment" required={required}>
          <option value="">{required ? "Choose" : "Any"}</option>
          {employment.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <label>
        {required ? "Years required" : "Years available"}
        <input
          type="number"
          min="0"
          max="60"
          name="years"
          placeholder="Optional"
        />
      </label>
    </div>
  );
}
type Answer = {
  answer: string;
  citations: { kind: string; ref: string; id: string; text: string }[];
};
export default function Jobs() {
  const [key] = useState(() => crypto.randomUUID());
  const client = useQueryClient();
  const [params, set] = useState<Record<string, unknown>>({ page: 1 });
  const [message, notify] = useState("");
  const options = useQuery({
    queryKey: [key, "config"],
    queryFn: () =>
      call<{ semantic: boolean; copilot: boolean; feed?: string }>("/jobs"),
    retry: false,
    gcTime: 0,
  });
  const queryKey = [key, "search", params];
  const results = useQuery({
    queryKey,
    queryFn: () => call<Results>("/jobs/search", params),
    enabled: !!options.data,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  const action = useMutation({
    mutationFn: async ({
      path,
      body,
      remove,
    }: {
      path: string;
      body?: Record<string, unknown>;
      remove?: boolean;
    }) => {
      const data = await call<{ inserted?: number }>(
        "/jobs/" + path,
        body,
        remove ? "DELETE" : "POST",
      );
      if (path === "import")
        notify(
          data.inserted + " new jobs added. Clear filters to see all listings.",
        );
      else if (path === "index")
        notify(
          body?.consent
            ? "Indexing requested. Refresh to check progress."
            : "Discovery vectors and private excerpts removed.",
        );
      else notify(remove ? "Job deleted." : "Saved list updated.");
      if (remove || path.endsWith("/save")) {
        client.setQueryData<Results>(
          queryKey,
          (old) =>
            old && {
              ...old,
              hits: old.hits
                .filter(
                  (h) =>
                    h.id !== path.split("/")[0] ||
                    (!remove && (!params.saved || body?.saved)),
                )
                .map((h) =>
                  h.id === path.split("/")[0]
                    ? { ...h, saved: Boolean(body?.saved) }
                    : h,
                ),
            },
        );
      } else void client.invalidateQueries({ queryKey: [key, "search"] });
    },
    onError: () =>
      notify("Could not complete that action. Check the fields and try again."),
  });
  const ask = useMutation({
    mutationFn: (question: string) => call<Answer>("/jobs/ask", { question }),
    gcTime: 0,
  });
  const cfg = options.data,
    r = results.data,
    page = Number(params.page);
  if (options.isError)
    return (
      <div className="wrap py-12">
        Workspace unavailable. <Link to="/login">Sign in</Link> or retry later.
      </div>
    );
  if (!cfg)
    return (
      <p role="status" className="wrap py-12">
        Opening your workspace…
      </p>
    );
  return (
    <div className="jobs wrap">
      <Link to="/account">← Account</Link>
      <Link to="/tracker">Application tracker →</Link>
      <h1>Discover jobs</h1>
      <p>Search your private collection and keep a shortlist.</p>
      <form
        className="panel"
        onSubmit={(e) => {
          const v = values(e);
          set({ ...v, saved: !!v.saved, rerank: !!v.rerank, page: 1 });
          notify("");
        }}
      >
        <div className="flex flex-wrap gap-3">
          <input
            aria-label="Search jobs"
            className="flex-1 basis-64"
            name="q"
            maxLength={400}
            placeholder="Remote React roles for someone with four years of experience"
          />
          <select name="strategy" aria-label="Search method">
            <option value="keyword">Keyword</option>
            {cfg.semantic && (
              <>
                <option value="hybrid">Hybrid</option>
                <option value="vector">Semantic</option>
              </>
            )}
          </select>
          <button className="btn primary" disabled={results.isFetching}>
            <Search size={16} />
            Search
          </button>
        </div>
        <Filters />
        <div className="flex flex-wrap gap-5">
          <label>
            <input name="saved" type="checkbox" /> Saved only
          </label>
          <label>
            <input type="checkbox" name="rerank" /> Boost exact terms
          </label>
          <button
            className="link"
            type="reset"
            onClick={() => set({ page: 1 })}
          >
            Clear filters
          </button>
        </div>
        <p>
          {cfg.semantic
            ? "Semantic and hybrid queries are sent to Gemini. Similarity measures retrieval relevance only."
            : "Keyword search active. Semantic search requires Gemini and Atlas configuration."}
        </p>
      </form>
      <div className="job-layout">
        <aside>
          <details className="panel">
            <summary>Add a job description</summary>
            <form
              onSubmit={(e) => {
                const job = values(e);
                action.mutate({ path: "import", body: { type: "paste", job } });
              }}
            >
              <label>
                Role
                <input name="title" maxLength={120} required />
              </label>
              <label>
                Company
                <input name="company" required maxLength={120} />
              </label>
              <Filters required />
              <label>
                Description
                <textarea
                  name="description"
                  required
                  rows={6}
                  minLength={15}
                  maxLength={10000}
                />
              </label>
              <label>
                Application URL
                <input
                  type="url"
                  pattern="https://.*"
                  name="url"
                  placeholder="https://"
                />
              </label>
              <button className="btn primary" disabled={action.isPending}>
                Add listing
              </button>
            </form>
          </details>
          <section className="panel">
            <h2>Sources</h2>
            {cfg.feed && (
              <button
                className="btn"
                disabled={action.isPending}
                onClick={() =>
                  action.mutate({ path: "import", body: { type: "feed" } })
                }
              >
                Import {cfg.feed}
              </button>
            )}
            <p>
              Explore ten fictional roles. Demo jobs have no application links.
            </p>
            <button
              className="btn"
              disabled={action.isPending}
              onClick={() =>
                action.mutate({ path: "import", body: { type: "demo" } })
              }
            >
              Load synthetic demo
            </button>
          </section>
          <details className="panel">
            <summary>Discovery privacy</summary>
            <p>
              Indexing sends filtered jobs, completed resume evidence and
              permitted application notes to Gemini. This uses your monthly
              quota. Repeat after updates.
            </p>
            {cfg.semantic && (
              <button
                className="btn"
                disabled={action.isPending}
                onClick={() => {
                  if (confirm("Send these records to Gemini for indexing?"))
                    action.mutate({ path: "index", body: { consent: true } });
                }}
              >
                Consent and index
              </button>
            )}
            <button
              className="btn"
              disabled={action.isPending}
              onClick={() => {
                if (confirm("Clear discovery vectors and excerpts?")) {
                  ask.reset();
                  action.mutate({ path: "index", body: { consent: false } });
                }
              }}
            >
              Clear discovery index
            </button>
          </details>
          {cfg.copilot && (
            <section className="panel">
              <h2>Ask your copilot</h2>
              <p>Gemini selects cited excerpts from indexed evidence.</p>
              <form onSubmit={(e) => ask.mutate(String(values(e).question))}>
                <textarea
                  aria-label="Question"
                  name="question"
                  required
                  minLength={3}
                  maxLength={400}
                />
                <button className="btn" disabled={ask.isPending}>
                  Ask Gemini
                </button>
              </form>
              {ask.isError && (
                <p role="alert">
                  Copilot unavailable. Check quota and indexing.
                </p>
              )}
              <p>{ask.data?.answer}</p>
              {ask.data?.citations.map((c) => (
                <blockquote key={c.id + c.ref}>
                  <strong>
                    {c.kind} · {c.ref}
                  </strong>
                  <p>{c.text}</p>
                  <small>{c.id}</small>
                </blockquote>
              ))}
            </section>
          )}
        </aside>
        <section aria-label="Search results">
          <div className="between">
            <h2>{params.saved ? "Saved jobs" : "Your collection"}</h2>
            <button
              className="link"
              disabled={results.isFetching}
              onClick={() => void results.refetch()}
            >
              Refresh
            </button>
          </div>
          <p role="status">
            {message} {r?.notice} {r?.filters.join(" · ")}
          </p>
          {results.isFetching && <p>Searching…</p>}
          {results.isError && (
            <p role="alert">
              Search unavailable. Try keyword search or refresh.
            </p>
          )}
          {r && !r.hits.length && (
            <div className="panel">
              <h2>No listings here yet</h2>
              <p>Add a job, load the synthetic demo or broaden your filters.</p>
            </div>
          )}
          {r?.hits.map((h) => (
            <article key={h.id} className="panel">
              <div className="between">
                <h2>{h.title}</h2>
                <button
                  className="btn"
                  disabled={action.isPending}
                  aria-pressed={h.saved}
                  onClick={() =>
                    action.mutate({
                      path: h.id + "/save",
                      body: { saved: !h.saved },
                    })
                  }
                >
                  <Bookmark
                    size={15}
                    fill={h.saved ? "currentColor" : "none"}
                  />
                  {h.saved ? "Saved" : "Save"}
                </button>
              </div>
              <strong>{h.company}</strong>
              <p>
                {[
                  h.location,
                  h.mode,
                  h.employment,
                  h.years === undefined ? null : h.years + "+ years",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <details>
                <summary>View description</summary>
                <p className="whitespace-pre-wrap">{h.description}</p>
                {h.url && (
                  <a href={h.url} rel="noreferrer noopener" target="_blank">
                    {h.source === "Personal import"
                      ? "User-provided link"
                      : "Approved feed link"}{" "}
                    · {new URL(h.url).hostname} ↗
                  </a>
                )}
                <p>Expires {new Date(h.expires!).toLocaleDateString()}</p>
                <button
                  className="link"
                  disabled={action.isPending}
                  onClick={() => {
                    if (confirm("Delete this job?")) {
                      ask.reset();
                      action.mutate({ path: h.id, remove: true });
                    }
                  }}
                >
                  Delete listing
                </button>
              </details>
              <Link className="btn" to={"/match/" + h.id}>
                Analyze resume
              </Link>
              <Link className="btn" to={"/tracker?job=" + h.id}>
                Track application
              </Link>
              <p className="reason">{h.why.join(" · ")}</p>
              <small>
                {h.source} · Updated {new Date(h.updated).toLocaleDateString()}{" "}
                · Index {h.status}
              </small>
            </article>
          ))}
          {r && (page > 1 || r.more) && (
            <div className="between">
              <button
                className="btn"
                disabled={page === 1}
                onClick={() => set({ ...params, page: page - 1 })}
              >
                Previous
              </button>
              Page {page}
              <button
                className="btn"
                disabled={!r.more}
                onClick={() => set({ ...params, page: page + 1 })}
              >
                Next
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
