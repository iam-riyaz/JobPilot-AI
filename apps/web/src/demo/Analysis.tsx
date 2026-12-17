import { Link } from "react-router";
import { Header } from "../shared/ui";
import { facts } from "./model";
export default function Analysis() {
  return (
    <>
      <Header
        title="Resume analysis"
        subtitle="Sample evidence linked to each skill."
      />
      <div className="grid2">
        <section className="panel stack">
          <h2>Skills and evidence</h2>
          {facts.map((f) => (
            <div className="stack rule" key={f.heading}>
              <div className="tags">
                {f.skills.map((s) => (
                  <span key={s}>{s}</span>
                ))}
              </div>
              <p>“{f.original}”</p>
            </div>
          ))}
        </section>
        <section className="panel stack">
          <h2>Next step</h2>
          <p>
            The sample resume shows project scope. Add an outcome only if you
            can verify it.
          </p>
          <Link className="btn primary" to="/demo/jobs">
            Compare with jobs
          </Link>
        </section>
      </div>
    </>
  );
}
