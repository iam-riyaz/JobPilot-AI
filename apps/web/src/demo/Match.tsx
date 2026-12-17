import { Link } from "react-router";
import { useJob } from "./job";
import { score, evidence } from "./model";
import { Header } from "../shared/ui";
export default function Match() {
  const { job, suffix } = useJob();
  return (
    <>
      <Header
        title="ATS match report"
        subtitle={job.role + " · " + job.company}
      />
      <div className="grid2">
        <section className="panel stack">
          <h2>Requirement evidence</h2>
          {job.skills.map((s) => (
            <div key={s} className="between rule">
              <strong>{s}</strong>
              <p>{evidence(s)?.heading ?? "No supporting evidence"}</p>
            </div>
          ))}
        </section>
        <section className="panel stack">
          <h2>Skill coverage</h2>
          <b className="score">{score(job)}%</b>
          <p>
            {job.skills.filter(evidence).length} of {job.skills.length} listed
            skills appear in the sample resume. Each counts equally. This demo
            score does not predict a hiring decision.
          </p>
          <Link className="btn primary" to={"/demo/tailoring" + suffix}>
            Tailor resume
          </Link>
        </section>
      </div>
    </>
  );
}
