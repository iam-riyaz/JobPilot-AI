import { useState } from "react";
import { Button, Field } from "@jobpilot/ui";
import { Header, useUI, toggleTheme, notify } from "../shared/ui";
import { useDemo } from "./model";
export default function Settings() {
  const { name, rename } = useDemo();
  const [value, set] = useState(name);
  const dark = useUI((s) => s.dark);
  return (
    <>
      <Header title="Profile & settings" />
      <div className="grid2">
        <form
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault();
            rename(value.trim());
            notify("Demo profile updated");
          }}
        >
          <h2>Demo profile</h2>
          <Field label="Display name">
            <input
              value={value}
              onChange={(e) => set(e.target.value)}
              required
              maxLength={32}
            />
          </Field>
          <p>Use a fictional name. Workspace changes reset on reload.</p>
          <Button
            className="primary"
            type="submit"
            disabled={!value.trim() || name === value.trim()}
          >
            Save changes
          </Button>
        </form>
        <section className="panel stack">
          <h2>Appearance</h2>
          <p>Saved in this browser.</p>
          <Button onClick={toggleTheme}>
            Use {dark ? "light" : "dark"} theme
          </Button>
          <h2>Privacy</h2>
          <p>
            No AI calls, account storage or application submissions in demo
            mode.
          </p>
          <a className="textlink" href="/demo">
            Reset demo workspace
          </a>
        </section>
      </div>
    </>
  );
}
