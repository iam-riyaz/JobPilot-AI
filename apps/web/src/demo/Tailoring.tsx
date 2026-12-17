import { facts, useDemo } from "./model";
import { Header } from "../shared/ui";
import { useJob } from "./job";
export default function Tailoring() {
  const { job } = useJob();
  const { accepted, accept } = useDemo();
  return (
    <>
      <Header
        title="Resume tailoring"
        subtitle={job.role + " · " + job.company}
      />
      <div className="grid2 equal">
        <section className="panel stack">
          <h2>Suggested edits</h2>
          <p>Choose sample edits for one shared practice draft.</p>
          {facts.map((f, i) => (
            <label className="rule choice" key={f.heading}>
              <input
                type="checkbox"
                checked={accepted.includes(i)}
                onChange={(e) =>
                  accept(
                    e.target.checked
                      ? [...accepted, i]
                      : accepted.filter((n) => n !== i),
                  )
                }
              />
              <span>{f.edit}</span>
            </label>
          ))}
        </section>
        <section className="panel stack sheet">
          <h2>Draft preview</h2>
          {facts.map((f, i) => (
            <div key={f.heading}>
              <h3>{f.heading}</h3>
              <p>{accepted.includes(i) ? f.edit : f.original}</p>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
