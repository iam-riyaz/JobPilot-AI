import { useState } from "react";
import { Header } from "../shared/ui";
import { Button, Field } from "@jobpilot/ui";
import { useJob } from "./job";
export default function Interview() {
  const { job } = useJob();
  const [i, set] = useState(0);
  const [notes, write] = useState<Record<number, string>>({});
  return (
    <>
      <Header
        title="Interview prep"
        subtitle={job.role + " · " + job.company}
      />
      <div className="grid2">
        <section className="panel stack">
          <p>
            Question {i + 1} of {job.skills.length}
          </p>
          <h2>How have you applied {job.skills[i]} in a recent project?</h2>
          <Field label="Practice notes">
            <textarea
              rows={6}
              placeholder="Use fictional examples only"
              value={notes[i] ?? ""}
              onChange={(e) => write({ ...notes, [i]: e.target.value })}
            />
          </Field>
          <p>Notes clear when you leave this screen.</p>
          <div className="between">
            <Button disabled={!i} onClick={() => set(i - 1)}>
              Previous
            </Button>
            <Button
              className="primary"
              onClick={() => set((i + 1) % job.skills.length)}
            >
              {i === job.skills.length - 1 ? "Start again" : "Next question"}
            </Button>
          </div>
        </section>
        <section className="panel stack">
          <h2>Review checklist</h2>
          <p>Describe the problem and your role.</p>
          <p>Explain one decision and the trade-off behind it.</p>
          <p>
            Share a result you can verify. If you lack experience, discuss how
            you would learn.
          </p>
        </section>
      </div>
    </>
  );
}
