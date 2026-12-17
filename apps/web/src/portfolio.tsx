import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Link } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@fontsource-variable/inter/index.css";
import "./style.css";
import Demo from "./demo/Shell";
import { Notifications } from "./shared/ui";
function Portfolio() {
  return (
    <main style={{ maxWidth: 960, margin: "auto", padding: "7vh 5vw" }}>
      <title>JobPilot AI · Interactive portfolio</title>
      <img width="42" height="42" alt="" src="/mark.svg" />
      <h1>JobPilot AI</h1>
      <p>Explore a job search from resume review to interview tracking.</p>
      <p>
        Interactive demo with synthetic data. No accounts or live AI calls.
        Please use fictional information only.
      </p>
      <p>
        <Link className="btn primary" to="/demo">
          Open demo
        </Link>{" "}
        <a className="btn" href="https://github.com/iam-riyaz/JobPilot-AI">
          View source
        </a>
      </p>
      <img
        style={{ width: "100%", marginTop: 32 }}
        src="/dashboard.webp"
        alt="Preview of the sample job search dashboard"
      />
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <BrowserRouter>
      <Routes>
        <Route path="/demo/*" element={<Demo />} />
        <Route path="*" element={<Portfolio />} />
      </Routes>
      <Notifications />
    </BrowserRouter>
  </QueryClientProvider>,
);
