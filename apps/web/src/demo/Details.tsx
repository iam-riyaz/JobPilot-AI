import { Link } from "react-router";
import { Header } from "../shared/ui";
import { Job, useJob } from "./job";
export default function Details() {
  const { job, id, suffix } = useJob();
  return (
    <>
      <Header title="Job details" />
      <div className="grid2">
        <section className="panel stack">
          <Job id={id} />
          <h2>About this role</h2>
          <p>{job.focus}</p>
          <h2>Required skills</h2>
          <div className="tags">
            {job.skills.map((s) => (
              <span key={s}>{s}</span>
            ))}
          </div>
          <h2>Annual salary</h2>
          <p>{job.pay} · Full time</p>
        </section>
        <section className="panel stack">
          <h2>Prepare for this role</h2>
          <Link className="btn primary" to={"/demo/match" + suffix}>
            View ATS match report
          </Link>
          <Link className="btn" to={"/demo/tailoring" + suffix}>
            Tailor resume
          </Link>
          <Link className="btn" to={"/demo/interview" + suffix}>
            Practice interview
          </Link>
        </section>
      </div>
    </>
  );
}
