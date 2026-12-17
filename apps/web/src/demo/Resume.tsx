import { useState } from "react";
import { Link } from "react-router";
import { UploadCloud } from "lucide-react";
import { ErrorState } from "@jobpilot/ui";
import { facts, useDemo } from "./model";
import { Header } from "../shared/ui";
function FileUpload() {
  const [file, set] = useState<File>();
  const invalid =
    file &&
    (!/\.(pdf|docx)$/i.test(file.name) ||
      file.size > 5 * 1024 ** 2 ||
      !file.size);
  return (
    <section className="panel stack">
      <h2>Check a file</h2>
      <p>
        Local format and size check only. Files are never uploaded or parsed in
        this demo.
      </p>
      <label className="drop">
        <UploadCloud />
        Choose a sample file
        <input
          type="file"
          accept=".pdf,.docx"
          onChange={(e) => set(e.target.files?.[0])}
        />
        <small>PDF or DOCX · 5 MB max</small>
      </label>
      {invalid ? (
        <ErrorState message="Choose a nonempty PDF or DOCX up to 5 MB." />
      ) : (
        file && <p role="status">{file.name} passes the local check.</p>
      )}
    </section>
  );
}
export default function Resume() {
  const { name } = useDemo();
  return (
    <>
      <Header title="Resume workspace" subtitle="Your sample base resume.">
        <Link to="/demo/analysis" className="btn primary">
          View analysis
        </Link>
      </Header>
      <div className="grid2">
        <article className="panel stack sheet">
          <h2>{name}</h2>
          <p>Product designer · San Francisco</p>
          {facts.map((f) => (
            <div key={f.heading} className="rule">
              <h3>{f.heading}</h3>
              <p>{f.original}</p>
            </div>
          ))}
        </article>
        <FileUpload />
      </div>
    </>
  );
}
