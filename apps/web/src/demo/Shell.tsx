import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type LazyExoticComponent,
} from "react";
import {
  Link,
  NavLink,
  Navigate,
  Routes,
  Route,
  useLocation,
  useNavigate,
} from "react-router";
import {
  LayoutDashboard,
  FileText,
  BriefcaseBusiness,
  Kanban,
  ChartNoAxesCombined,
  MessagesSquare,
  AudioLines,
  Settings,
  Search,
  PanelLeft,
  ChevronRight,
  ArrowLeft,
  Sparkles,
  ScanText,
  FilePenLine,
  type LucideIcon,
} from "lucide-react";
import { Button, Skeleton } from "@jobpilot/ui";
import {
  Brand,
  MobileNav,
  Modal,
  SearchBox,
  ThemeButton,
  useUI,
} from "../shared/ui";
import { Workspace, useDemo } from "./model";
import "./workspace.css";
type Page = [
  string,
  string,
  LucideIcon,
  LazyExoticComponent<ComponentType>,
  string?,
];
const pages: Page[] = [
  ["", "Dashboard", LayoutDashboard, lazy(() => import("./Dashboard"))],
  ["resume", "Resume workspace", FileText, lazy(() => import("./Resume"))],
  ["jobs", "Job discovery", BriefcaseBusiness, lazy(() => import("./Jobs"))],
  ["tracker", "Applications", Kanban, lazy(() => import("./Tracker"))],
  [
    "analytics",
    "Analytics",
    ChartNoAxesCombined,
    lazy(() => import("./Analytics")),
  ],
  ["copilot", "AI Copilot", Sparkles, lazy(() => import("./Copilot"))],
  [
    "tailoring",
    "Resume tailoring",
    FilePenLine,
    lazy(() => import("./Tailoring")),
  ],
  [
    "interview",
    "Interview prep",
    AudioLines,
    lazy(() => import("./Interview")),
  ],
  [
    "settings",
    "Profile & settings",
    Settings,
    lazy(() => import("./Settings")),
  ],
  [
    "analysis",
    "Resume analysis",
    ScanText,
    lazy(() => import("./Analysis")),
    "resume",
  ],
  [
    "details",
    "Job details",
    BriefcaseBusiness,
    lazy(() => import("./Details")),
    "jobs",
  ],
  [
    "match",
    "ATS match report",
    MessagesSquare,
    lazy(() => import("./Match")),
    "jobs",
  ],
];
function Commands({ close }: { close: () => void }) {
  const [q, set] = useState("");
  const results = pages.filter(([, name]) =>
    name.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <Modal title="Go to page" close={close}>
      <div
        className="commands"
        onKeyDown={(e) => {
          const nodes = Array.from(
            e.currentTarget.querySelectorAll<HTMLElement>("input,a"),
          );
          const i = nodes.indexOf(document.activeElement as HTMLElement);
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            nodes[
              (i + (e.key === "ArrowUp" ? -1 : 1) + nodes.length) % nodes.length
            ]?.focus();
          }
          if (e.key === "Enter" && i === 0) nodes[1]?.click();
        }}
      >
        <SearchBox label="Search pages" value={q} change={set} />
        {results.map(([key, title, Icon]) => (
          <Link
            className="side-link"
            key={key}
            to={"/demo/" + key}
            onClick={close}
          >
            <Icon />
            {title}
          </Link>
        ))}
        {!results.length && <p>No matching pages</p>}
      </div>
    </Modal>
  );
}
function Shell() {
  const location = useLocation();
  const navigate = useNavigate();
  const current = location.pathname.split("/")[2] ?? "";
  const page = pages.find(([p]) => p === current) ?? pages[0]!;
  const parent = pages.find(([p]) => p === page[4]);
  const [open, set] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const collapsed = useUI((s) => s.collapsed);
  const { name } = useDemo();
  const initials = name
    .split(/\s+/)
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector("[role=dialog]")) set(true);
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  const item = ([key, title, Icon]: Page) => (
    <NavLink
      key={key}
      end
      to={key ? "/demo/" + key : "/demo"}
      aria-label={title}
      title={title}
      className={
        "side-link " + ((page[4] ?? current) === key ? "selected" : "")
      }
    >
      <Icon />
      <span>{title}</span>
    </NavLink>
  );
  const nav = (
    <nav aria-label="Workspace">
      <div className="group-label">Workspace</div>
      {pages.slice(0, 5).map(item)}
      <div className="group-label">AI tools</div>
      {pages.slice(5, 8).map(item)}
      <div className="side-bottom">
        {item(pages[8]!)}
        <Link
          to="/"
          className="side-link"
          title="Exit demo"
          aria-label="Exit demo"
        >
          <ArrowLeft />
          <span>Exit demo</span>
        </Link>
      </div>
    </nav>
  );
  return (
    <div className={"workspace " + (collapsed ? "compact" : "")}>
      <title>{page[1] + " · JobPilot AI demo"}</title>
      <aside className="sidebar">
        <Brand />
        {nav}
      </aside>
      <div className="body">
        <header className="appbar between">
          <div className="row">
            <MobileNav key={location.key}>{nav}</MobileNav>
            <Button
              className="icon rail-toggle"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!collapsed}
              onClick={() => useUI.setState({ collapsed: !collapsed })}
            >
              <PanelLeft />
            </Button>
            <nav aria-label="Breadcrumb" className="crumb row">
              {parent && (
                <>
                  <Link to={"/demo/" + parent[0]}>{parent[1]}</Link>
                  <ChevronRight />
                </>
              )}
              <span aria-current="page">{page[1]}</span>
            </nav>
          </div>
          <div className="row tools">
            <button
              className="command"
              ref={trigger}
              onClick={() => set(true)}
              aria-label="Search… ⌘ K — go to page"
              aria-keyshortcuts="Control+k Meta+k"
            >
              <Search />
              <span>Search…</span>
              <kbd>⌘ K</kbd>
            </button>
            <button
              className="demo-label"
              onClick={() => void navigate("/demo/settings")}
            >
              Demo mode
            </button>
            <ThemeButton />
            <Link
              to="/demo/settings"
              className="avatar"
              aria-label={initials + " — open profile"}
            >
              {initials}
            </Link>
          </div>
        </header>
        <main id="content" tabIndex={-1} className="canvas">
          <Suspense fallback={<Skeleton />}>
            <Routes>
              {pages.map(([key, , , View]) => (
                <Route key={key} path={key || "/"} element={<View />} />
              ))}
              <Route path="*" element={<Navigate replace to="/demo" />} />
            </Routes>
          </Suspense>
        </main>
      </div>
      {open && (
        <Commands
          close={() => {
            set(false);
            trigger.current?.focus();
          }}
        />
      )}
    </div>
  );
}
export default function Demo() {
  return (
    <Workspace>
      <Shell />
    </Workspace>
  );
}
