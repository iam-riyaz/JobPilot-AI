import { Link, NavLink, Outlet, useLocation } from "react-router";
import { Brand, ThemeButton, MobileNav } from "../shared/ui";
export default function Public() {
  const { pathname } = useLocation();
  const workspace =
    pathname.startsWith("/match/") ||
    [
      "/resumes",
      "/jobs",
      "/tracker",
      "/analytics",
      "/settings",
      "/operations",
    ].includes(pathname.replace(/\/$/, ""));
  const nav = (
    <nav>
      <NavLink to="/features">Features</NavLink>
      <NavLink to="/how-it-works">How it works</NavLink>
      <NavLink to="/privacy">Privacy</NavLink>
    </nav>
  );
  return (
    <div className="public">
      <header>
        <div className="wrap between">
          <Brand />
          {nav}
          <div className="row">
            <ThemeButton />
            {!workspace && (
              <>
                <Link className="login" to="/login">
                  Log in
                </Link>
                <Link className="btn primary" to="/register">
                  Get started
                </Link>
              </>
            )}
            <MobileNav key={pathname}>
              {nav}
              {workspace ? (
                <Link to="/account">Account security</Link>
              ) : (
                <Link to="/login">Log in</Link>
              )}
            </MobileNav>
          </div>
        </div>
      </header>
      <main id="content" tabIndex={-1}>
        <title>
          {(pathname.slice(1) || "Your job search, simplified").replaceAll(
            "-",
            " ",
          ) + " · JobPilot AI"}
        </title>
        <Outlet />
      </main>
      <footer className="wrap between">
        <Brand />
        <nav>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/status">Service status</Link>
        </nav>
      </footer>
    </div>
  );
}
