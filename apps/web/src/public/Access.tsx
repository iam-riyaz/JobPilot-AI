import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Button, Field, ErrorState } from "@jobpilot/ui";

export async function call<T>(
  path: string,
  body?: object,
  method = body ? "POST" : "GET",
): Promise<T> {
  const response = await fetch("/api/v1" + path, {
    method,
    headers: { "X-JobPilot": "1", "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw Error(String(response.status));
  return (await response.json()).data;
}
type Account = {
  resumes: { _id: string; ext: string }[];
  email: string;
  current: string;
  sessions: { _id: string; created: string }[];
};
const titles: Record<string, string> = {
  login: "Welcome back",
  register: "Create your account",
  forgot: "Reset password",
  complete: "Set your password",
  account: "Account security",
};
export default function Access() {
  const { pathname } = useLocation();
  return <Screen key={pathname} mode={pathname.slice(1)} />;
}
function Screen({ mode }: { mode: string }) {
  const [token] = useState(() => location.hash.slice(1));
  useEffect(() => {
    if (token) history.replaceState(history.state, "", location.pathname);
  }, [token]);
  const [error, fail] = useState("");
  const [busy, set] = useState(false);
  const [sent, done] = useState(false);
  const options = useQuery({
    queryKey: ["auth-options"],
    queryFn: () => call<{ google: boolean; email: boolean }>("/auth/options"),
    retry: false,
  });
  const me = useQuery({
    queryKey: ["account"],
    queryFn: () => call<Account>("/me"),
    enabled: mode === "account",
    retry: false,
    gcTime: 0,
  });
  async function run(action: () => Promise<void>) {
    set(true);
    fail("");
    try {
      await action();
    } catch (e) {
      fail(
        String(e).includes("429")
          ? "Too many attempts. Try again in 15 minutes."
          : "Request failed. Check your details or sign in again.",
      );
    } finally {
      set(false);
    }
  }
  const login = mode === "login",
    complete = mode === "complete";
  const account = me.data;
  return (
    <section className="panel narrow stack">
      <h1>{titles[mode]}</h1>
      {error && <ErrorState message={error} />}
      {mode === "account" ? (
        account && !me.error ? (
          <>
            <p>{account.email}</p>
            <Link to="/tracker" className="btn">
              Application tracker
            </Link>
            <Link to="/settings">Settings and privacy</Link>
            <h2>Active sessions</h2>
            {account.sessions.map((s) => (
              <div className="between" key={s._id}>
                <span>{new Date(s.created).toLocaleString()}</span>
                <Button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await call("/sessions/" + s._id, undefined, "DELETE");
                      if (s._id === account.current) location.assign("/login");
                      else await me.refetch();
                    })
                  }
                >
                  {s._id === account.current ? "Log out" : "Revoke"}
                </Button>
              </div>
            ))}
            <Button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await call("/sessions/rotate", {});
                  done(true);
                })
              }
            >
              Rotate session
            </Button>
            {sent && <p role="status">Session rotated.</p>}
            <Link className="btn" to="/jobs">
              Discover jobs
            </Link>
            <Link className="btn primary" to="/resumes">
              Resume workspace
            </Link>
            <p>Deletion requires a sign-in within five minutes.</p>
            <Button
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    "Permanently delete your account and all private records?",
                  )
                )
                  void run(async () => {
                    await call("/me", { confirm: "DELETE" }, "DELETE");
                    location.assign("/");
                  });
              }}
            >
              Delete account
            </Button>
          </>
        ) : (
          <Link to="/login">Sign in to manage your account</Link>
        )
      ) : sent ? (
        <p role="status">
          Check your inbox for next steps. Links expire after 15 minutes.
        </p>
      ) : (
        <>
          {options.data?.email || complete ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const data = Object.fromEntries(new FormData(e.currentTarget));
                void run(async () => {
                  await call(
                    "/auth/" + mode,
                    complete ? { ...data, token } : data,
                  );
                  if (login) location.assign("/account");
                  else if (complete) location.assign("/login");
                  else done(true);
                });
              }}
            >
              {!complete && (
                <Field label="Email">
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                  />
                </Field>
              )}
              {(login || complete) && (
                <Field label="Password · 15–128 characters">
                  <input
                    name="password"
                    type="password"
                    minLength={15}
                    maxLength={128}
                    autoComplete={login ? "current-password" : "new-password"}
                    required
                  />
                </Field>
              )}
              <Button disabled={busy} type="submit" className="primary">
                {login
                  ? "Log in"
                  : complete
                    ? "Save password"
                    : "Send email link"}
              </Button>
            </form>
          ) : (
            <p>
              {options.isLoading
                ? "Checking availability…"
                : "Email access is unavailable."}
            </p>
          )}
          {options.data?.google && (
            <a className="btn" href="/api/v1/auth/google">
              Continue with Google
            </a>
          )}
          {login && (
            <Link to="/forgot" className="textlink">
              Forgot password?
            </Link>
          )}
        </>
      )}
      <Link className="textlink" to={login ? "/register" : "/login"}>
        {login ? "Create an account" : "Log in"}
      </Link>
      <Link to="/demo">Explore demo</Link>
    </section>
  );
}
