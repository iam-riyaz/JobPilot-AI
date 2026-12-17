import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight } from "lucide-react";
import { Header } from "../shared/ui";
import { useDemo, jobs, score } from "./model";
import { Company, Add, Table } from "./records";
import { Activity, Metrics, Range } from "./Charts";
export default function Dashboard() {
  const { name, entries } = useDemo();
  const [days, set] = useState(30);
  const rows = entries.filter((e) => e.day > 30 - days);
  return (
    <>
      <Header
        title={"Welcome back, " + name.split(" ")[0]}
        subtitle="Here’s your job search overview."
      >
        <div className="row">
          <Range days={days} set={set} />
          <Add />
        </div>
      </Header>
      <Metrics rows={rows} days={days} />
      <div className="grid2">
        <Activity days={days} rows={rows} />
        <section className="panel matches">
          <div className="between">
            <h2>Top job matches</h2>
            <Link className="textlink row" to="/demo/jobs">
              View all <ArrowRight />
            </Link>
          </div>
          {jobs.slice(0, 3).map((j, i) => (
            <Link
              key={j.company}
              to={"/demo/details?job=" + i}
              className="row listing"
            >
              <Company name={j.company} />
              <div>
                <strong>{j.role}</strong>
                <p>
                  {j.company} · {j.mode}
                </p>
              </div>
              <span className="match">{score(j)}%</span>
            </Link>
          ))}
        </section>
      </div>
      <Table rows={rows.slice(0, 5)} preview />
    </>
  );
}
