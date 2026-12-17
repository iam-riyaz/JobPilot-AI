/// <reference types="vite/client" />
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Link, useLocation } from "react-router";
import { lazy, Suspense, useEffect, Component, type ReactNode } from "react";
import { Skeleton, Empty } from "@jobpilot/ui";
import { Notifications } from "./shared/ui";
import Public from "./public/Shell";
import "@fontsource-variable/inter/index.css";
import "./style.css";
const Home = lazy(() => import("./public/Home"));
const Info = lazy(() => import("./public/Info"));
const Access = lazy(() => import("./public/Access"));
const Status = lazy(() => import("./public/Status"));
const Match = lazy(() => import("./match/Report"));
const Tracker = lazy(() => import("./tracker/Tracker"));
const Jobs = lazy(() => import("./jobs/Jobs"));
const Resumes = lazy(() => import("./resumes/Workspace"));
const Demo = lazy(() => import("./demo/Shell"));
class Boundary extends Component<{ children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? (
      <Empty title="This page couldn’t load">
        <a href="/">Return home</a>
      </Empty>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    document
      .querySelector<HTMLElement>("#content")
      ?.focus({ preventScroll: true });
  }, [pathname]);
  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <Boundary>
        <Suspense fallback={<Skeleton />}>
          <Routes>
            <Route element={<Public />}>
              <Route path="jobs" element={<Jobs />} />
              {["tracker", "analytics", "settings", "operations"].map(
                (path) => (
                  <Route
                    key={path}
                    path={path}
                    element={<Tracker key={path} />}
                  />
                ),
              )}
              <Route path="match/:job" element={<Match />} />
              <Route path="resumes" element={<Resumes />} />
              <Route index element={<Home />} />
              {["features", "how-it-works", "privacy", "terms"].map((p) => (
                <Route key={p} path={p} element={<Info />} />
              ))}
              {["account", "forgot", "complete"].map((p) => (
                <Route key={p} path={p} element={<Access />} />
              ))}
              <Route path="login" element={<Access />} />
              <Route path="register" element={<Access />} />
              <Route path="status" element={<Status />} />
              <Route
                path="*"
                element={
                  <Empty title="Page not found">
                    <Link to="/">Return home</Link>
                  </Empty>
                }
              />
            </Route>
            <Route path="demo/*" element={<Demo />} />
          </Routes>
        </Suspense>
      </Boundary>
      <Notifications />
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
