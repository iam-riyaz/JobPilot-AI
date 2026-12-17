import { useState } from "react";
import { Header } from "../shared/ui";
import { useDemo, stages, date } from "./model";
import { Activity, Metrics, Range } from "./Charts";
export default function Analytics() {
  const { entries } = useDemo();
  const [days, set] = useState(30);
  const rows = entries.filter((e) => e.day > 30 - days);
  return (
    <>
      <Header
        title="Analytics"
        subtitle={"Demo records added " + date(31 - days) + " – May 30, 2026"}
      >
        <Range days={days} set={set} />
      </Header>
      <Metrics rows={rows} days={days} />
      <div className="grid2">
        <Activity rows={rows} days={days} />
        <section className="panel stack">
          <h2>Current stages</h2>
          {stages.map((stage) => (
            <div key={stage}>
              <div className="between">
                {stage}
                <strong>{rows.filter((r) => r.stage === stage).length}</strong>
              </div>
              <progress
                aria-label={stage}
                max={rows.length}
                value={rows.filter((r) => r.stage === stage).length}
              />
            </div>
          ))}
        </section>
      </div>
      <p>
        Applications include interviews and offers. Interviews include offers.
        The small charts show cumulative counts by date added.
      </p>
    </>
  );
}
