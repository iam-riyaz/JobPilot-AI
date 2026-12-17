import { useState } from "react";
import { Link } from "react-router";
import { Button, Field, Empty } from "@jobpilot/ui";
import { Plus, Pencil, ArrowRight } from "lucide-react";
import { Modal, notify } from "../shared/ui";
import { useDemo, date, stages, type Stage, type Entry } from "./model";
export function Company({ name }: { name: string }) {
  const index = ["Orbit", "Forma", "Layers", "Luma", "Mosaic"].indexOf(name);
  return (
    <span aria-hidden="true" className={"company c" + index}>
      {index < 0 ? (
        name.slice(0, 1).toUpperCase()
      ) : (
        <svg viewBox="0 0 32 32">
          {index === 0 ? (
            <>
              <circle
                cx="16"
                cy="16"
                r="10"
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path d="M3 24 29 8" stroke="currentColor" strokeWidth="3" />
            </>
          ) : index === 1 ? (
            <path d="M4 7h24l-5 6H4zm0 8h16l-5 6h-5v6H4z" />
          ) : index === 2 ? (
            <path d="M2 11 16 4l14 7-14 7zm0 6 4-2 10 5 10-5 4 2-14 7zm0 6 4-2 10 5 10-5 4 2-14 7Z" />
          ) : (
            <circle cx="16" cy="16" r="10" />
          )}
        </svg>
      )}
    </span>
  );
}
function Editor({
  initial,
  close,
}: {
  initial?: Entry | undefined;
  close: () => void;
}) {
  const { set } = useDemo();
  const [role, setRole] = useState(initial?.role ?? "");
  const [company, setCompany] = useState(initial?.company ?? "");
  const [stage, setStage] = useState<Stage>(initial?.stage ?? "Applied");
  return (
    <Modal
      title={initial ? "Edit application" : "Add application"}
      close={close}
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const entry = {
            role: role.trim(),
            company: company.trim(),
            stage,
            id: initial?.id ?? crypto.randomUUID(),
            day: initial?.day ?? 30,
          };
          set((list) =>
            initial
              ? list.map((x) => (x.id === initial.id ? entry : x))
              : [entry, ...list],
          );
          close();
          notify("Demo application saved");
        }}
      >
        <p>Use fictional details. Changes reset on reload.</p>
        <Field label="Job title">
          <input
            required
            maxLength={64}
            pattern=".*\S.*"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          />
        </Field>
        <Field label="Company">
          <input
            required
            maxLength={48}
            pattern=".*\S.*"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
          />
        </Field>
        <Field label="Stage">
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value as Stage)}
          >
            {stages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Button className="primary" type="submit">
          Save application
        </Button>
      </form>
    </Modal>
  );
}
export function Add() {
  const [open, set] = useState(false);
  return (
    <>
      <Button className="primary" onClick={() => set(true)}>
        <Plus />
        Add application
      </Button>
      {open && <Editor close={() => set(false)} />}
    </>
  );
}
export function Table({
  rows,
  preview = false,
}: {
  rows: Entry[];
  preview?: boolean;
}) {
  const [edit, setEdit] = useState<Entry>();
  return (
    <section className="panel flush">
      {preview && (
        <div className="between inset">
          <h2>Recent applications</h2>
          <Link className="textlink row" to="/demo/tracker">
            View all <ArrowRight />
          </Link>
        </div>
      )}
      {rows.length ? (
        <table>
          <thead>
            <tr>
              <th>Position</th>
              <th>Stage</th>
              <th>Added</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <div className="row">
                    <Company name={row.company} />
                    <div>
                      <strong>{row.role}</strong>
                      <p>{row.company}</p>
                    </div>
                  </div>
                </td>
                <td>
                  <span className={"stage " + row.stage}>{row.stage}</span>
                </td>
                <td>{date(row.day)}</td>
                <td>
                  <Button
                    className="icon"
                    aria-label={"Edit " + row.role + " at " + row.company}
                    onClick={() => setEdit(row)}
                  >
                    <Pencil />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Empty title="No applications found">
          <p>Try a different search or stage.</p>
        </Empty>
      )}
      {edit && <Editor initial={edit} close={() => setEdit(undefined)} />}
    </section>
  );
}
