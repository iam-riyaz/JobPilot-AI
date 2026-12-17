import { Link, useSearchParams } from "react-router";
import { Button } from "@jobpilot/ui";
import { Bookmark } from "lucide-react";
import { jobs, score, useDemo } from "./model";
import { Company } from "./records";
import { notify } from "../shared/ui";
export function useJob() {
  const [params] = useSearchParams();
  const id = jobs[Number(params.get("job"))] ? Number(params.get("job")) : 0;
  return { job: jobs[id]!, id, suffix: "?job=" + id };
}
export function Job({ id }: { id: number }) {
  const j = jobs[id]!;
  const { entries, set } = useDemo();
  const record = entries.find(
    (r) => r.company === j.company && r.role === j.role,
  );
  return (
    <div className="row job">
      <Company name={j.company} />
      <div className="grow">
        <Link to={"/demo/details?job=" + id}>
          <strong>{j.role}</strong>
        </Link>
        <p>
          {j.company} · {j.location} · {j.mode}
        </p>
      </div>
      <Link className="match" to={"/demo/match?job=" + id}>
        {score(j)}% match
      </Link>
      {record ? (
        <Link className="textlink" to="/demo/tracker">
          {record.stage}
        </Link>
      ) : (
        <Button
          className="icon"
          aria-label={"Save " + j.role + " at " + j.company}
          onClick={() => {
            set((list) => [
              {
                id: crypto.randomUUID(),
                role: j.role,
                company: j.company,
                stage: "Saved",
                day: 30,
              },
              ...list,
            ]);
            notify("Job saved to applications");
          }}
        >
          <Bookmark />
        </Button>
      )}
    </div>
  );
}
