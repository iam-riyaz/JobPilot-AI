import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, NavLink, useSearchParams, useLocation } from "react-router";
import {
  stages,
  csv,
  type Fields,
  type Entry,
  type Options,
  type Stage,
  type AccountSettings,
  type Preferences,
  type Stats,
  type Operations,
} from "@jobpilot/contracts";
import { call } from "../public/Access";
import "./tracker.css";

const today = () => new Date().toISOString().slice(0, 10);
const empty: Fields = {
  company: "",
  role: "",
  url: "",
  jobId: "",
  resumeId: "",
  letter: "",
  stage: "Saved",
  applied: "",
  interview: "",
  followUp: "",
  content: "",
  allowRetrieval: false,
};
function fields(row: Entry): Fields {
  return Object.fromEntries(
    Object.keys(empty).map((k) => [k, row[k as keyof Fields]]),
  ) as Fields;
}
function saveCsv(entries: Entry[]) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\uFEFF", csv(entries)], { type: "text/csv;charset=utf-8" }),
  );
  link.download = "applications.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function usePrivate<T>(path: string) {
  const [id] = useState(() => crypto.randomUUID());
  return useQuery({
    queryKey: [path, id],
    queryFn: () => call<T>(path),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}
function Failure() {
  return (
    <p role="alert">
      Couldn’t load this view. <Link to="/login">Sign in</Link> or{" "}
      <button className="btn" onClick={() => location.reload()}>
        Retry
      </button>
    </p>
  );
}
export default function Tracker() {
  const prefs = usePrivate<AccountSettings>("/settings");
  const { pathname } = useLocation();
  return (
    <div className="wrap track">
      <nav aria-label="Application workspace">
        {[
          ["/tracker", "Tracker"],
          ["/analytics", "Analytics"],
          ["/jobs", "Discover jobs"],
          ["/settings", "Settings"],
          ["/account", "Account"],
          ...(prefs.data?.admin ? [["/operations", "Operations"]] : []),
        ].map(([url, label]) => (
          <NavLink key={url} to={url!}>
            {label}
          </NavLink>
        ))}
      </nav>
      {prefs.isError ? (
        <Failure />
      ) : !prefs.data ? (
        <p role="status">Loading workspace…</p>
      ) : pathname === "/tracker" ? (
        <Board prefs={prefs.data} />
      ) : pathname === "/analytics" ? (
        <Analytics />
      ) : pathname === "/operations" ? (
        prefs.data.admin ? (
          <Admin />
        ) : (
          <p>Administrator access required.</p>
        )
      ) : (
        <Settings data={prefs.data} refresh={() => void prefs.refetch()} />
      )}
    </div>
  );
}
type Change = { id: string; before: Entry | null; next: Fields | null };
function Board({ prefs }: { prefs: AccountSettings }) {
  const [params, navigate] = useSearchParams();
  const job = params.get("job");
  const [id] = useState(() => crypto.randomUUID());
  const queryKey = ["tracker", id];
  const client = useQueryClient();
  const list = useQuery({
    queryKey,
    queryFn: () => call<Entry[]>("/tracker"),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [editing, edit] = useState<Entry | null | undefined>(
    job ? null : undefined,
  );
  const [table, toggle] = useState(false),
    [q, search] = useState(""),
    [filter, select] = useState(""),
    [sort, order] = useState("updated"),
    [message, notify] = useState("");
  const [dueOnly, dueFilter] = useState(false);
  function close() {
    edit(undefined);
    if (job) navigate({}, { replace: true });
  }
  const mutation = useMutation({
    mutationFn: ({ id, before, next }: Change) =>
      call<Entry>(
        "/tracker/" + id,
        {
          expected: before?.revision ?? null,
          ...(next ? { fields: next } : {}),
        },
        next ? "POST" : "DELETE",
      ),
    onMutate: async (change: Change) => {
      await client.cancelQueries({ queryKey });
      const previous = client.getQueryData<Entry[]>(queryKey) ?? [];
      const rest = previous.filter((r) => r._id !== change.id);
      const now = new Date().toISOString();
      const optimistic: Entry | null = change.next
        ? {
            created: now,
            history: [],
            compatibility: null,
            missing: [],
            resumeTitle: "",
            revision: 0,
            ...change.before,
            ...change.next,
            _id: change.id,
            updated: now,
          }
        : null;
      client.setQueryData(queryKey, optimistic ? [optimistic, ...rest] : rest);
      notify("Saving…");
      return { previous };
    },
    onSuccess: (row, change) => {
      if (change.next)
        client.setQueryData<Entry[]>(queryKey, (rows) =>
          rows?.map((r) => (r._id === change.id ? row : r)),
        );
      notify(change.next ? "Application saved." : "Application removed.");
      close();
    },
    onError: async (error, _change, context) => {
      client.setQueryData(queryKey, context?.previous);
      const conflict = error.message === "409" || error.message === "404";
      notify(
        conflict
          ? "Record changed or was removed. Your edit was rolled back. Reopen to review the latest version."
          : "Save failed. Changes rolled back. Check fields, dates and connectivity.",
      );
      if (conflict) close();
      await list.refetch();
    },
  });
  const busy = mutation.isPending;
  function move(row: Entry, stage: Stage) {
    if (!busy && row.stage !== stage)
      mutation.mutate({
        id: row._id,
        before: row,
        next: { ...fields(row), stage },
      });
  }
  const all = list.data ?? [];
  const [day, tick] = useState(today);
  useEffect(() => {
    const timer = setInterval(() => tick(today()), 60000);
    return () => clearInterval(timer);
  }, []);
  const due = (r: Entry) =>
    !!r.followUp &&
    r.followUp <= day &&
    !["Rejected", "Withdrawn"].includes(r.stage);
  const visible = all
    .filter(
      (r) =>
        (!filter || r.stage === filter) &&
        (!dueOnly || due(r)) &&
        [r.company, r.role, ...(prefs.hideNotes ? [] : [r.content])]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === "company"
        ? a.company.localeCompare(b.company)
        : sort === "followUp"
          ? (a.followUp || "z").localeCompare(b.followUp || "z")
          : sort === "applied"
            ? b.applied.localeCompare(a.applied)
            : b.updated.localeCompare(a.updated),
    );
  function stageMenu(r: Entry) {
    return (
      <select
        aria-label={"Stage for " + r.role + " at " + r.company}
        disabled={busy}
        value={r.stage}
        onChange={(e) => move(r, e.target.value as Stage)}
      >
        {stages.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    );
  }
  function title(r: Entry) {
    return (
      <button
        className="title"
        disabled={busy}
        onClick={() => {
          notify("");
          edit(r);
        }}
      >
        <strong>{r.role}</strong>
        <span>{r.company}</span>
      </button>
    );
  }
  if (list.isError && !list.data) return <Failure />;
  return (
    <>
      <div className="between flex-wrap gap-3">
        <div>
          <h1>Application tracker</h1>
          <p>
            {prefs.displayName && prefs.displayName + " · "}
            {all.length} tracked ·{" "}
            {all.filter((r) => r.stage === "Interview").length} in interview
          </p>
        </div>
        <button
          className="btn primary"
          disabled={busy || !list.data}
          onClick={() => {
            notify("");
            edit(null);
          }}
        >
          + Add application
        </button>
      </div>
      {prefs.reminders && all.some(due) && (
        <div className="follow">
          <button
            onClick={() => {
              select("");
              search("");
              dueFilter(!dueOnly);
            }}
          >
            {dueOnly
              ? "Show all applications"
              : all.filter(due).length +
                (all.filter(due).length === 1
                  ? " follow-up due · Review"
                  : " follow-ups due · Review")}
          </button>
        </div>
      )}
      <div className="tools">
        <input
          type="search"
          aria-label="Search applications"
          value={q}
          onChange={(e) => search(e.target.value)}
          placeholder="Search roles or companies"
        />
        <select
          aria-label="Filter stage"
          value={filter}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">All stages</option>
          {stages.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Sort applications"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          <option value="updated">Recently updated</option>
          <option value="company">Company A–Z</option>
          <option value="followUp">Next follow-up</option>
          <option value="applied">Latest application</option>
        </select>
        <button
          className="btn"
          aria-pressed={!table}
          onClick={() => toggle(false)}
        >
          Board
        </button>
        <button
          className="btn"
          aria-pressed={table}
          onClick={() => toggle(true)}
        >
          Table
        </button>
        <button
          title="Includes private notes from filtered records"
          className="btn"
          disabled={!visible.length || busy}
          onClick={() => saveCsv(visible)}
        >
          Export CSV
        </button>
      </div>
      {dueOnly && (
        <button className="btn" onClick={() => dueFilter(false)}>
          Clear due filter
        </button>
      )}
      <p role="status">
        {message ||
          (!list.data
            ? "Loading applications…"
            : !all.length
              ? "Add your first role or track one from Discover jobs."
              : !visible.length
                ? "No applications match your filters."
                : "Open a role to edit it. Use its stage menu or drag a card to move it.")}
      </p>
      {table ? (
        <div className="table-scroll" tabIndex={0}>
          <table>
            <thead>
              <tr>
                {[
                  "Role and company",
                  "Stage",
                  "Applied",
                  "Interview",
                  "Follow-up",
                  "Compatibility",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r._id}>
                  <td>{title(r)}</td>
                  <td>{stageMenu(r)}</td>
                  <td>{r.applied || "—"}</td>
                  <td>{r.interview || "—"}</td>
                  <td>{r.followUp || "—"}</td>
                  <td>{r.compatibility ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="lanes" tabIndex={0} aria-label="Application stages">
          {stages
            .filter((s) => !filter || s === filter)
            .map((s) => {
              const rows = visible.filter((r) => r.stage === s);
              return (
                <section
                  key={s}
                  aria-label={s}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const row = all.find(
                      (r) =>
                        r._id ===
                        e.dataTransfer.getData("application/x-jobpilot"),
                    );
                    if (row) move(row, s);
                  }}
                >
                  <h2 className="between">
                    {s}
                    <small>{rows.length}</small>
                  </h2>
                  {!rows.length && <p>No roles</p>}
                  {rows.map((r) => (
                    <article
                      key={r._id}
                      draggable={!busy}
                      onDragStart={(e) =>
                        e.dataTransfer.setData("application/x-jobpilot", r._id)
                      }
                    >
                      {title(r)}
                      {!prefs.hideNotes && r.content && (
                        <p>{r.content.slice(0, 90)}</p>
                      )}
                      {r.interview && <p>Interview · {r.interview}</p>}
                      {r.followUp && (
                        <p className={due(r) ? "late" : ""}>
                          Follow up · {r.followUp}
                        </p>
                      )}
                      {stageMenu(r)}
                    </article>
                  ))}
                </section>
              );
            })}
        </div>
      )}
      {editing !== undefined && (
        <Editor
          entry={editing}
          job={job}
          busy={busy}
          message={message}
          close={close}
          submit={(next) =>
            mutation.mutate({
              id: editing?._id ?? crypto.randomUUID(),
              before: editing,
              next,
            })
          }
        />
      )}
    </>
  );
}
function Editor({
  entry,
  job,
  busy,
  message,
  close,
  submit,
}: {
  entry: Entry | null;
  job: string | null;
  busy: boolean;
  message: string;
  close: () => void;
  submit: (next: Fields | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const options = usePrivate<Options>(
    "/tracker/options" + (job ? "?job=" + encodeURIComponent(job) : ""),
  );
  const [resume, setResume] = useState(entry?.resumeId ?? "");
  const linked = options.data?.job;
  const jobId = entry?.jobId ?? linked?.id ?? "";
  const versions = options.data?.resumes ?? [];
  const letters =
    versions
      .find((r) => r.id === resume)
      ?.letters.filter((l) => l.jobId === jobId) ?? [];
  return (
    <dialog
      ref={ref}
      aria-labelledby="edit-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="between">
        <h2 id="edit-title">
          {entry ? "Application details" : "New application"}
        </h2>
        <button className="btn" disabled={busy} onClick={close}>
          Close
        </button>
      </div>
      {options.isError ? (
        <Failure />
      ) : !options.data ? (
        <p>Loading versions…</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget));
            submit({
              ...empty,
              ...data,
              jobId,
              allowRetrieval: data.allowRetrieval === "on",
            } as Fields);
          }}
        >
          <fieldset disabled={busy} className="form-grid">
            <label>
              Company
              <input
                readOnly={!!jobId}
                name="company"
                required
                maxLength={120}
                defaultValue={entry?.company ?? linked?.company}
              />
            </label>
            <label>
              Role
              <input
                readOnly={!!jobId}
                name="role"
                required
                maxLength={120}
                defaultValue={entry?.role ?? linked?.role}
              />
            </label>
            <label>
              Stage
              <select name="stage" defaultValue={entry?.stage}>
                {stages.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Original job URL
              <input
                type="url"
                pattern="https://.*"
                placeholder="https://"
                name="url"
                defaultValue={entry?.url ?? linked?.url}
              />
              {(entry?.url || linked?.url) && (
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={entry?.url || linked?.url}
                >
                  Open listing ↗
                </a>
              )}
            </label>
            <label>
              Resume version
              <select
                name="resumeId"
                value={resume}
                onChange={(e) => setResume(e.target.value)}
              >
                <option value="">None</option>
                {versions.map((v) => (
                  <option value={v.id} key={v.id}>
                    {v.title}
                  </option>
                ))}
                {entry?.resumeId &&
                  !versions.some((r) => r.id === entry.resumeId) && (
                    <option value={entry.resumeId}>
                      {entry.resumeTitle} · removed
                    </option>
                  )}
              </select>
            </label>
            <label>
              Cover letter version
              <select
                name="letter"
                key={resume}
                defaultValue={entry?.resumeId === resume ? entry.letter : ""}
              >
                <option value="">None</option>
                {letters.map((v) => (
                  <option key={v.at} value={v.at}>
                    {new Date(v.at).toLocaleString()}
                  </option>
                ))}
                {entry?.letter &&
                  resume === entry.resumeId &&
                  !letters.some((l) => l.at === entry.letter) && (
                    <option value={entry.letter}>
                      {entry.letter} · historical
                    </option>
                  )}
              </select>
            </label>
            {jobId && (
              <p className="full">
                <Link to={"/match/" + jobId}>
                  Review compatibility and tailor a letter
                </Link>
              </p>
            )}
            {!letters.length && (
              <p className="full">
                To link a letter and compatibility estimate, track a listing
                from Discover jobs and select its tailored resume version.
              </p>
            )}
            {(["applied", "interview", "followUp"] as const).map((key, i) => (
              <label key={key}>
                {
                  ["Application date", "Interview date", "Follow-up reminder"][
                    i
                  ]
                }
                <input name={key} type="date" defaultValue={entry?.[key]} />
              </label>
            ))}
            <p className="full">
              Entering Applied for the first time defaults to today (UTC).
              Follow-ups appear here on their due date.
            </p>
            <label className="full">
              Notes
              <textarea
                name="content"
                rows={4}
                maxLength={4000}
                defaultValue={entry?.content}
              />
            </label>
            <label className="full">
              <input
                name="allowRetrieval"
                type="checkbox"
                defaultChecked={entry?.allowRetrieval}
              />{" "}
              Allow these notes in the next Gemini discovery index sync
            </label>
          </fieldset>
          {entry && (
            <details>
              <summary>Stage history ({entry.history.length})</summary>
              {entry.history.map((h, i) => (
                <p key={i}>
                  {h.stage} · {new Date(h.at).toLocaleString()}
                </p>
              ))}
            </details>
          )}
          <p role="status">{message}</p>
          <div className="between">
            <button className="btn primary" disabled={busy}>
              Save application
            </button>
            {entry && (
              <button
                className="btn"
                type="button"
                disabled={busy}
                onClick={() => {
                  if (confirm("Delete this application and its history?"))
                    submit(null);
                }}
              >
                Delete application
              </button>
            )}
          </div>
        </form>
      )}
    </dialog>
  );
}
function Bars({
  title,
  items,
}: {
  title: string;
  items: { _id: string; count: number }[];
}) {
  const max = Math.max(1, ...items.map((r) => r.count));
  return (
    <section className="panel">
      <h2>{title}</h2>
      {items.length ? (
        items.map((row) => (
          <div className="statline" key={row._id}>
            <span>{row._id}</span>
            <div>
              <div style={{ width: (100 * row.count) / max + "%" }} />
            </div>
            <strong>{row.count}</strong>
          </div>
        ))
      ) : (
        <p>No recorded data yet.</p>
      )}
    </section>
  );
}
function Analytics() {
  const { data: d, isError } = usePrivate<Stats>("/analytics");
  if (!d) return isError ? <Failure /> : <p>Loading analytics…</p>;
  return (
    <>
      <h1>Application analytics</h1>
      <p>All tracked roles · current records</p>
      <div className="totals">
        {[
          ["Tracked", d.total],
          ["Submitted", d.submitted],
          [
            "Interview conversion",
            d.conversion === null ? "—" : (100 * d.conversion).toFixed(1) + "%",
          ],
          [
            "Mean compatibility",
            d.average === null ? "—" : d.average.toFixed(1) + " / 100",
          ],
          ["AI attempts this month", d.used + " / " + d.cap],
        ].map(([label, value]) => (
          <div className="panel" key={label}>
            <p>{label}</p>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="insights">
        <Bars
          title="Current stage"
          items={stages.map((s) => ({
            _id: s,
            count: d.byStage.find((r) => r._id === s)?.count ?? 0,
          }))}
        />
        <Bars title="Applications by month" items={[...d.trends].reverse()} />
        <Bars title="Frequently missing skills" items={d.skills} />
        <section className="panel">
          <h2>How to read this report</h2>
          <p>
            {d.interviewed} reached Interview out of {d.submitted} submitted. An
            application date or a visit to Applied, Screening, Interview or
            Offer counts as submitted.
          </p>
          <p>
            Trends use the latest twelve months with application dates.
            Compatibility uses {d.scored} linked offline reports. Missing skills
            count once per linked application.
          </p>
          <p>AI attempts include retries. A dash means no eligible records.</p>
        </section>
      </div>
    </>
  );
}
function Settings({
  data,
  refresh,
}: {
  data: AccountSettings;
  refresh: () => void;
}) {
  const save = useMutation({
    mutationFn: (prefs: Preferences) => call("/settings", prefs),
    onSuccess: refresh,
  });
  return (
    <>
      <h1>Settings and privacy</h1>
      <p>{data.email}</p>
      <div className="insights">
        <form
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate({
              displayName: String(f.get("name")),
              hideNotes: f.has("hide"),
              reminders: f.has("remind"),
              monthlyCalls: Number(f.get("quota")),
            });
          }}
        >
          <label>
            Display name
            <input name="name" maxLength={70} defaultValue={data.displayName} />
          </label>
          <label>
            <input
              type="checkbox"
              name="hide"
              defaultChecked={data.hideNotes}
            />{" "}
            Hide notes on cards and exclude them from search
          </label>
          <label>
            <input
              type="checkbox"
              name="remind"
              defaultChecked={data.reminders}
            />{" "}
            Show due reminders when opening the tracker
          </label>
          <label>
            Monthly AI attempt limit
            <input
              type="number"
              required
              name="quota"
              min={0}
              max={data.maximum}
              defaultValue={data.monthlyCalls}
            />
          </label>
          <p>
            {data.used} used this UTC month. Maximum {data.maximum}. Set zero to
            block new provider calls.
          </p>
          <button className="btn primary" disabled={save.isPending}>
            Save preferences
          </button>
          <p role="status">
            {save.isSuccess
              ? "Preferences saved."
              : save.isError
                ? "Save failed. Review your settings and try again."
                : ""}
          </p>
        </form>
        <section className="panel stack">
          <h2>Your data</h2>
          <p>
            Your private download contains account preferences, job listings,
            notes and source files. Store it securely.
          </p>
          <a className="btn" download href="/api/v1/settings/export">
            Download account data
          </a>
          <Link to="/jobs">Manage discovery index</Link>
          <Link to="/account">Sessions and account deletion</Link>
        </section>
      </div>
    </>
  );
}
function Admin() {
  const {
    data: d,
    isError,
    refetch,
  } = usePrivate<Operations>("/admin/operations");
  if (!d) return isError ? <Failure /> : <p>Checking services…</p>;
  return (
    <>
      <div className="between">
        <h1>Operations</h1>
        <button className="btn" onClick={() => void refetch()}>
          Refresh
        </button>
      </div>
      {isError && <p role="alert">Refresh failed. Showing prior snapshot.</p>}
      <div className="insights">
        <section className="panel">
          <h2>Service health</h2>
          <p>MongoDB · {d.mongo ? "Connected" : "Unavailable"}</p>
          <p>Redis · {d.redis ? "Connected" : "Unavailable"}</p>
        </section>
        <section className="panel">
          <h2>Ingestion</h2>
          <p>{d.listings} stored listings</p>
          <p>
            Latest import ·{" "}
            {d.latest ? new Date(d.latest).toLocaleString() : "None"}
          </p>
        </section>
        <Bars title="Processing and failures" items={d.queues} />
        <section className="panel">
          <h2>HTTP · this process</h2>
          <p>
            {d.http.requests} requests · {d.http.errors} server errors ·{" "}
            {d.http.aborted} interrupted
          </p>
          <h2>Live queues</h2>
          {d.depths?.map((q) => (
            <p key={q.name}>
              {q.name} · {q.waiting} waiting · {q.active} active · {q.delayed}{" "}
              delayed · {q.failed} retained failures
            </p>
          )) ?? <p>Queue counts unavailable</p>}
          <h2>AI usage · last 24 hours</h2>
          <p>
            {d.usage.meanMs === null ? "—" : Math.round(d.usage.meanMs) + " ms"}{" "}
            mean latency ·{" "}
            {d.usage.failureRate === null
              ? "—"
              : (100 * d.usage.failureRate).toFixed(1) + "%"}{" "}
            failed
          </p>
          <p>
            {d.usage.priced
              ? "$" + d.usage.estimatedUsd.toFixed(5)
              : "Unavailable"}{" "}
            estimated cost across {d.usage.priced} priced attempts
          </p>
          <p>
            {d.usage.attempts} attempts · {d.usage.failures} failures
          </p>
          <p>
            {d.usage.metered ? d.usage.tokens : "—"} tokens across{" "}
            {d.usage.metered} fully metered requests
          </p>
        </section>
      </div>
    </>
  );
}
