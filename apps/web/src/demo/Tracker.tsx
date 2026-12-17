import { useState } from "react";
import { Button } from "@jobpilot/ui";
import { useDemo, stages } from "./model";
import { Table, Add } from "./records";
import { Header, SearchBox, Filter } from "../shared/ui";
export default function Tracker() {
  const { entries } = useDemo();
  const [stage, set] = useState("All stages");
  const [query, search] = useState("");
  const [limit, more] = useState(10);
  const rows = entries.filter(
    (e) =>
      (stage === "All stages" || e.stage === stage) &&
      (e.company + " " + e.role).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <Header title="Applications" subtitle="Manage your application pipeline.">
        <Add />
      </Header>
      <div className="between wrap-row">
        <SearchBox
          label="Search roles or companies"
          value={query}
          change={search}
        />
        <Filter
          label="Filter by stage"
          options={["All stages", ...stages]}
          value={stage}
          change={set}
        />
      </div>
      <Table rows={rows.slice(0, limit)} />
      {rows.length > limit && (
        <Button onClick={() => more(limit + 10)}>
          Show more ({rows.length - limit} remaining)
        </Button>
      )}
    </>
  );
}
