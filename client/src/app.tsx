import { Suspense } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useRoutes,
} from "react-router-dom";
import {
  Activity,
  Bug,
  ChevronRight,
  Gauge,
  Globe,
  LayoutDashboard,
  MousePointerClick,
} from "lucide-react";

import { routes } from "./generated/routes";
import { LogsProvider } from "@/lib/logs-context";
import { useLogs } from "@/lib/use-logs";
import { LogControls } from "@/components/log-controls";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

const navItems = [
  {
    to: "/",
    label: "Overview",
    title: "Monitoring overview",
    icon: LayoutDashboard,
  },
  {
    to: "/errors",
    label: "Errors",
    title: "Error monitoring",
    description:
      "Inspect exceptions and stack traces across Browser and Node.js.",
    icon: Bug,
  },
  {
    to: "/network",
    label: "Network",
    title: "Network requests",
    description: "Track request latency, status codes, and transport failures.",
    icon: Globe,
  },
  {
    to: "/performance",
    label: "Performance",
    title: "Performance",
    description:
      "Explore Web Vitals, navigation timings, and resource loading.",
    icon: Gauge,
  },
  {
    to: "/behavior",
    label: "Behavior",
    title: "User behavior",
    description:
      "See how users navigate, interact with, and spend time on your pages.",
    icon: MousePointerClick,
  },
];

function Sidebar() {
  return (
    <aside className="workspace-sidebar">
      <Link
        to="/"
        className="workspace-brand"
        aria-label="Yukino Sentry overview"
      >
        <span className="workspace-mark">
          <Activity size={21} strokeWidth={2.4} />
        </span>
        <span className="workspace-brand-title">
          Yukino <strong>Sentry</strong>
          <small>Monitoring workspace</small>
        </span>
      </Link>
      <nav className="workspace-navigation" aria-label="Monitoring">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            aria-label={label}
            yukino-sentry-ev={`nav-${to === "/" ? "overview" : to.slice(1)}`}
            yukino-sentry-msg={`Navigate to ${label}`}
            className={({ isActive }) =>
              cn("workspace-link", isActive && "workspace-link-active")
            }
          >
            <Icon size={17} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="workspace-sidebar-foot">
        <Activity size={15} />
        <span>Browser &amp; Node.js</span>
      </div>
    </aside>
  );
}

function NotFound() {
  return (
    <section className="rounded-xl border bg-card py-24 text-center">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <Button className="mt-5" render={<Link to="/" />}>
        Back to overview
      </Button>
    </section>
  );
}

function PageFallback() {
  return (
    <div
      className="flex justify-center py-24"
      role="status"
      aria-label="Loading page"
    >
      <Spinner className="size-6" />
    </div>
  );
}

function Workspace() {
  const { pathname } = useLocation();
  const { error, lastUpdated, truncated } = useLogs();
  const page = navItems.find((item) => item.to === pathname);
  return (
    <div className="workspace-shell">
      <Sidebar />
      <div className="workspace-main">
        <header className="workspace-header">
          <div className="workspace-crumb">
            <span>Monitoring</span>
            <ChevronRight size={14} aria-hidden="true" />
            <strong>{page?.label ?? "Page"}</strong>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-4">
            <span
              className={cn("collector-status", error && "collector-error")}
              role="status"
              title={error ?? undefined}
            >
              <i />
              {error
                ? "Collector unavailable"
                : lastUpdated
                  ? "Collector connected"
                  : "Connecting"}
            </span>
            <ThemeToggle />
          </div>
        </header>
        <main className="workspace-content">
          {page?.description ? (
            <div className="workspace-page-title">
              <h1>{page.title}</h1>
              <p>{page.description}</p>
            </div>
          ) : null}
          <LogControls />
          {truncated && (
            <p role="status" className="text-sm text-muted-foreground">
              Showing recent uploads only (up to 10,000 events or 8 MiB). Select
              an older log file to inspect it.
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm wrap-anywhere text-destructive">
              {error}
            </p>
          )}
          <Suspense fallback={<PageFallback />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}

function Layout() {
  return (
    <LogsProvider>
      <Workspace />
    </LogsProvider>
  );
}

export default function App() {
  return useRoutes([
    {
      element: <Layout />,
      children: [...routes, { path: "*", element: <NotFound /> }],
    },
  ]);
}
