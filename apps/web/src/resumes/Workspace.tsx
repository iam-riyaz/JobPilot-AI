import { useState } from "react";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  categories,
  grounded,
  type Claim,
  type ResumeRecord,
} from "@jobpilot/contracts";
import { Button, Field, Empty, ErrorState, Skeleton } from "@jobpilot/ui";
import { Header, Modal, notify } from "../shared/ui";
import { FileText, Plus, Upload } from "lucide-react";
import { call } from "../public/Access";
import "./workspace.css";
const messages: Record<string, string> = {
  pages: "Over 20 pages. Upload a shorter version.",
  limit:
    "Shorten the source to 24,000 characters, 500 lines and 800 characters per line.",
  unsafe: "Unsupported archive. Export a clean PDF or paste text.",
  malformed:
    "Could not read this file. Remove password protection or paste the text.",
  unreadable:
    "No readable text found. Run OCR on scans, then paste the result.",
  missing: "No supported evidence found. Review the text below.",
  QUOTA: "AI quota exhausted. Retry after the monthly reset.",
  MODEL_DISABLED:
    "AI is unavailable. Review the text manually or retry when enabled.",
  consent:
    "AI analysis requires permission. You can still classify the text manually.",
  INVALID_OUTPUT:
    "The response could not be verified. Review the original text.",
  TIMEOUT: "Processing took too long. Retry or upload a shorter file.",
};
function UploadForm({
  parent,
  close,
  saved,
}: {
  parent: ResumeRecord | undefined;
  close: () => void;
  saved: (id: string) => void;
}) {
  const [paste, mode] = useState(false);
  const [progress, set] = useState<number>();
  const [error, fail] = useState("");
  return (
    <Modal title={parent ? "Add document version" : "New resume"} close={close}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const file = data.get("file");
          if (
            !paste &&
            (!(file instanceof File) || !file.size || file.size > 5242880)
          ) {
            fail("Choose a nonempty PDF or DOCX up to 5 MiB.");
            return;
          }
          const xhr = new XMLHttpRequest();
          const query = new URLSearchParams({ consent: "yes" });
          if (parent) query.set("family", parent.family ?? parent._id);
          xhr.open("POST", "/api/v1/resumes?" + query);
          xhr.setRequestHeader("X-JobPilot", "1");
          xhr.setRequestHeader(
            "X-Resume-Title",
            encodeURIComponent(String(data.get("title"))),
          );
          xhr.setRequestHeader(
            "Content-Type",
            paste ? "application/json" : "application/octet-stream",
          );
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) set(Math.round((100 * e.loaded) / e.total));
          };
          xhr.responseType = "json";
          xhr.timeout = 30000;
          xhr.onloadend = () => {
            set(undefined);
            if (xhr.status === 200 && xhr.response?.data?.id) {
              notify(
                xhr.response.data.duplicate
                  ? "Already uploaded. Opened existing version."
                  : "Resume queued",
              );
              saved(xhr.response.data.id);
            } else
              fail(
                xhr.status === 415
                  ? "Unsupported signature. Select a PDF or DOCX."
                  : xhr.status === 429
                    ? "Upload limit reached. Try again later."
                    : "Upload failed. Check the document and your session.",
              );
          };
          set(0);
          fail("");
          xhr.send(
            paste ? JSON.stringify({ text: data.get("text") }) : (file as File),
          );
        }}
      >
        <Field label="Resume name">
          <input
            required
            maxLength={80}
            name="title"
            defaultValue={parent?.title ?? "My resume"}
          />
        </Field>
        <div className="row">
          <Button aria-pressed={!paste} onClick={() => mode(false)}>
            Upload file
          </Button>
          <Button aria-pressed={paste} onClick={() => mode(true)}>
            Paste text
          </Button>
        </div>
        {paste ? (
          <Field label="Resume text">
            <textarea rows={7} name="text" required maxLength={24000} />
          </Field>
        ) : (
          <Field label="PDF or DOCX · 5 MiB maximum">
            <input required name="file" type="file" accept=".pdf,.docx" />
          </Field>
        )}
        <p>
          Up to 20 pages and 24,000 characters. Use a text-based document. Files
          are private and are not malware scanned.
        </p>
        <label className="consent">
          <input type="checkbox" required />I agree to send filtered resume text
          to Google Gemini for extraction and embeddings. I’ve removed sensitive
          details.
        </label>
        {error && <ErrorState message={error} />}
        {progress !== undefined && (
          <progress aria-label="Upload progress" value={progress} max={100} />
        )}
        <Button
          type="submit"
          disabled={progress !== undefined}
          className="primary"
        >
          <Upload />
          {progress === undefined ? "Upload and analyze" : progress + "%"}
        </Button>
      </form>
    </Modal>
  );
}
function Editor({
  row,
  save,
}: {
  row: ResumeRecord;
  save: (claims: Claim[]) => void;
}) {
  const [claims, set] = useState(row.claims ?? []);
  const lines = row.lines ?? [];
  const [line, focus] = useState(1);
  return (
    <>
      <div className="resume-columns">
        <section className="panel stack">
          <h2>Source text</h2>
          <p>Select a line to use it as evidence.</p>
          <div className="source">
            {lines.map((s, i) => (
              <button
                id={"evidence-" + (i + 1)}
                key={i}
                aria-pressed={i + 1 === line}
                onClick={() => focus(i + 1)}
              >
                <small>{i + 1}</small>
                <span>{s}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="panel stack">
          <h2>Structured profile</h2>
          <p>
            Keep exact excerpts. Correct wording by adding a new document
            version.
          </p>
          {categories.map((category) => (
            <div key={category} className="claim-group">
              <div className="between">
                <h3>{category}</h3>
                <Button
                  disabled={claims.length >= 100}
                  onClick={() =>
                    set([
                      ...claims,
                      { category, line, quote: lines[line - 1]! },
                    ])
                  }
                >
                  <Plus />
                  Line {line}
                </Button>
              </div>
              {!claims.some((c) => c.category === category) && (
                <p>Not recorded</p>
              )}
              {claims.map(
                (c, i) =>
                  c.category === category && (
                    <div key={i}>
                      <textarea
                        rows={2}
                        aria-label={category + " excerpt " + (i + 1)}
                        maxLength={800}
                        value={c.quote}
                        onChange={(e) =>
                          set(
                            claims.map((v, j) =>
                              i === j ? { ...v, quote: e.target.value } : v,
                            ),
                          )
                        }
                      />
                      <div className="between">
                        <a
                          href={"#evidence-" + c.line}
                          onClick={() => focus(c.line)}
                          className="textlink"
                        >
                          Source line {c.line}
                        </a>
                        <Button
                          onClick={() => set(claims.filter((_, j) => i !== j))}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                  ),
              )}
            </div>
          ))}
          {!grounded(claims, lines) && (
            <ErrorState message="Every excerpt must match its source line." />
          )}
          <Button
            className="primary"
            disabled={!grounded(claims, lines) || row.revision >= 20}
            onClick={() => save(claims)}
          >
            Save review
          </Button>
        </section>
      </div>
      <section className="panel stack">
        <h2>Analysis history</h2>
        {!row.history?.length && <p>No saved reviews.</p>}
        {row.history?.map((v, i) => (
          <details key={i}>
            <summary>
              {i === 0 && row.state === "completed"
                ? "Initial extraction"
                : "Manual review"}{" "}
              · {new Date(v.at).toLocaleString()}
            </summary>
            {v.claims.map((c, j) => (
              <p key={j}>
                {c.category} · L{c.line} · {c.quote}
              </p>
            ))}
          </details>
        ))}
      </section>
    </>
  );
}
const active = (r: ResumeRecord) => ["pending", "processing"].includes(r.state);
export default function Workspace() {
  const client = useQueryClient();
  const [selected, select] = useState("");
  const [dialog, show] = useState<"new" | "version">();
  const list = useQuery({
    queryKey: ["resumes"],
    queryFn: () => call<ResumeRecord[]>("/resumes"),
    retry: false,
    gcTime: 0,
    refetchInterval: (q) => (q.state.data?.some(active) ? 2000 : false),
  });
  const rows = list.data ?? [];
  const id = selected || rows[0]?._id;
  const path = "/resumes/" + id;
  const detail = useQuery({
    queryKey: ["resume", id],
    enabled: !!id,
    queryFn: () => call<ResumeRecord>(path + "/profile"),
    gcTime: 0,
    retry: false,
    refetchInterval: (q) =>
      q.state.data && active(q.state.data) ? 1500 : false,
  });
  const row = detail.data;
  async function refresh() {
    await Promise.all(
      ["resumes", "resume"].map((k) =>
        client.invalidateQueries({ queryKey: [k] }),
      ),
    );
  }
  async function action(name: string, body: object = {}) {
    try {
      if (name === "delete") {
        if (
          !confirm(
            "Delete this version, original file, profile, history and embedding permanently?",
          )
        )
          return;
        await call(path, undefined, "DELETE");
        select("");
      } else await call(path + "/" + name, body);
      await refresh();
      notify("Workspace updated");
    } catch {
      notify("Could not save. Refresh and check your session.");
    }
  }
  if (list.isError)
    return (
      <Empty title="Workspace unavailable">
        <Link to="/login" className="textlink">
          Sign in to view your resumes
        </Link>
      </Empty>
    );
  return (
    <div className="wrap stack resumes">
      <Header
        title="Resume workspace"
        subtitle="Private documents and evidence-backed profiles"
      >
        <Button className="primary" onClick={() => show("new")}>
          <Plus />
          New resume
        </Button>
      </Header>
      <Link className="textlink" to="/account">
        Account security
      </Link>
      {list.isLoading ? (
        <Skeleton />
      ) : !rows.length ? (
        <Empty title="Add your first resume">
          <p>Upload a PDF or DOCX, or paste resume text.</p>
        </Empty>
      ) : (
        <>
          <nav className="resume-list" aria-label="Document versions">
            {rows.map((r) => (
              <button
                key={r._id}
                aria-pressed={r._id === id}
                onClick={() => select(r._id)}
              >
                <FileText />
                <span>
                  {r.title ?? r.ext}
                  <small>
                    {r.created
                      ? new Date(r.created).toLocaleDateString()
                      : "Original"}{" "}
                    · {r.state ?? "Stored"}
                  </small>
                </span>
              </button>
            ))}
          </nav>
          {detail.isError ? (
            <ErrorState message="Document unavailable." />
          ) : !row ? (
            <Skeleton />
          ) : (
            <>
              <section className="panel stack">
                <div className="between flex-wrap">
                  <h2>{row.title ?? "Original document"}</h2>
                  <span role="status">
                    {row.state} · {row.stage}
                  </span>
                </div>
                {row.error && (
                  <p>
                    {messages[row.error] ??
                      "Processing unavailable. Retry later."}
                  </p>
                )}
                <div className="row flex-wrap">
                  <a className="btn" href={"/api/v1" + path}>
                    Download original
                  </a>
                  {row.family && (
                    <Button onClick={() => show("version")}>New version</Button>
                  )}
                  {active(row) && (
                    <Button onClick={() => void action("cancel")}>
                      Cancel
                    </Button>
                  )}
                  {["failed", "cancelled"].includes(row.state) &&
                    !row.revision && (
                      <Button
                        onClick={() => {
                          if (
                            confirm(
                              "Send filtered text to Gemini for another analysis?",
                            )
                          )
                            void action("retry", { consent: true });
                        }}
                      >
                        Retry
                      </Button>
                    )}
                  <Button onClick={() => void action("delete")}>
                    Delete version
                  </Button>
                </div>
                {row.family && (
                  <div className="row flex-wrap">
                    Versions{" "}
                    {rows
                      .filter((r) => r.family === row.family)
                      .reverse()
                      .map((r, i) => (
                        <Button
                          key={r._id}
                          aria-pressed={r._id === id}
                          onClick={() => select(r._id)}
                        >
                          v{i + 1}
                        </Button>
                      ))}
                  </div>
                )}
              </section>
              {row.lines && !active(row) && row.state !== "cancelled" && (
                <Editor
                  key={id + "-" + row.revision}
                  row={row}
                  save={(claims) =>
                    void action("review", { revision: row.revision, claims })
                  }
                />
              )}
            </>
          )}
        </>
      )}
      {dialog && (
        <UploadForm
          parent={dialog === "version" ? row : undefined}
          close={() => show(undefined)}
          saved={(key) => {
            select(key);
            show(undefined);
            void refresh();
          }}
        />
      )}
    </div>
  );
}
