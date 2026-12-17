import { useSearchParams } from "react-router";
import { Empty } from "@jobpilot/ui";
import { Header, SearchBox, Filter } from "../shared/ui";
import { jobs } from "./model";
import { Job } from "./job";
export default function Jobs() {
  const [params, set] = useSearchParams();
  const mode = params.get("mode") ?? "All locations";
  const q = params.get("q") ?? "";
  const results = jobs.filter(
    (j) =>
      (mode === "All locations" || j.mode === mode) &&
      [j.company, j.role, j.location, ...j.skills]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  return (
    <>
      <Header
        title="Job discovery"
        subtitle="Sample roles ranked by resume skill coverage."
      />
      <div className="between wrap-row">
        <SearchBox
          label="Role, company or skill"
          value={q}
          change={(q) => void set({ q, mode }, { replace: true })}
        />
        <Filter
          label="Work location"
          options={["All locations", "Remote", "Hybrid", "On-site"]}
          value={mode}
          change={(mode) => void set({ q, mode })}
        />
      </div>
      <section className="panel">
        {results.length ? (
          results.map((j) => <Job key={j.company} id={jobs.indexOf(j)} />)
        ) : (
          <Empty title="No roles found">
            <p>Try a different skill or work location.</p>
          </Empty>
        )}
      </section>
    </>
  );
}
